// End-to-end test of the owner operations: institution details, admins (reset / revoke), payments, settings,
// notice removal, search. Runs against the local app (npm run dev) and the STAGING database.
// Usage: node tests/e2e-owner-ops.js <accounts.json> <screenshot-dir>
const { chromium } = require('playwright');
const nav = require('./nav');
const PW = require(require('path').resolve(process.argv[2]));
const OUT = process.argv[3] || '.';
const BASE = process.env.BASE || 'http://127.0.0.1:8787';
const CODE = String(100 + Math.floor(Math.random() * 800));
const RUN = Date.now().toString(36);
const results = [];
const check = (name, ok, extra = '') => results.push(`${ok ? 'PASS' : 'FAIL'}  ${name}${extra ? '  — ' + extra : ''}`);

(async () => {
  const proxy = process.env.HTTPS_PROXY ? { server: process.env.HTTPS_PROXY, bypass: '127.0.0.1,localhost' } : undefined;
  const browser = await chromium.launch({ proxy });
  const loaded = nav.loaded;
  const text = async (page) => (await page.textContent('main')).replace(/\s+/g, ' ');
  const waitRpc = (page, name) => page.waitForResponse((r) => r.url().includes(name), { timeout: 30000 });
  async function login(uid, pw) {
    const ctx = await browser.newContext({ ignoreHTTPSErrors: true, viewport: { width: 1280, height: 900 } });
    const page = await ctx.newPage();
    const errs = []; page.on('pageerror', (e) => errs.push(e.message));
    await page.goto(BASE); await page.waitForSelector('#uid', { timeout: 20000 });
    await page.fill('#uid', uid); await page.fill('#pw', pw); await page.click('#loginForm button[type=submit]');
    await page.waitForFunction(() => !document.querySelector('#loginForm'), null, { timeout: 20000 });
    await loaded(page);
    return { ctx, page, errs };
  }
  async function signInExpectingPasswordChange(uid, pw) {
    const ctx = await browser.newContext({ ignoreHTTPSErrors: true });
    const page = await ctx.newPage();
    await page.goto(BASE); await page.waitForSelector('#uid');
    await page.fill('#uid', uid); await page.fill('#pw', pw); await page.click('#loginForm button[type=submit]');
    await page.waitForSelector('#pwForm, #loginMsg:not(:empty)', { timeout: 20000 }).catch(() => {});
    return { ctx, page, forced: !!(await page.$('#pwForm')) };
  }

  let admin;
  { const { ctx, page, errs } = await login(PW.owner_uid, PW.owner);
    // create an institution: lands on its details page
    await nav.go(page, 'كل المؤسسات');
    await page.fill('#niCode', CODE); await page.fill('#niName', `مؤسسة عمليات ${RUN}`);
    await Promise.all([waitRpc(page, '/rpc/create_institution'), page.click('#niSave')]);
    await loaded(page); await page.waitForSelector('#isSave');
    check('creating an institution opens its details page', (await text(page)).includes(`مؤسسة عمليات ${RUN}`) && !!(await page.$('#isSave')));

    // admin: create, then reset the password
    await page.fill('#newAdmin', 'مسؤول العمليات');
    const [rc] = await Promise.all([waitRpc(page, '/functions/v1/owner-create-admin'), page.click(`[data-adcreate="${CODE}"]`)]);
    admin = await rc.json().catch(() => ({}));
    check('owner creates an admin from the details page', rc.status() === 200 && /^[1-5]\d{10}3\d{6}$/.test(admin.uid || ''), `HTTP ${rc.status()}`);
    await nav.go(page, 'كل المؤسسات'); await page.click(`[data-open="${CODE}"]`); await loaded(page);
    check('details page lists the admin', (await text(page)).includes('مسؤول العمليات'));
    const [rr] = await Promise.all([waitRpc(page, '/functions/v1/owner-reset-admin'), page.click('[data-adreset]')]);
    const reset = await rr.json().catch(() => ({}));
    await page.waitForSelector('#tmpPw', { timeout: 15000 }).catch(() => {});
    check('owner resets the admin password', rr.status() === 200 && (reset.temporary_password || '').length >= 12 &&
      (await page.textContent('#adminResult')).includes(reset.temporary_password), `HTTP ${rr.status()} ${reset.error || ''}`);
    admin.temporary_password = reset.temporary_password;

    // payment on the details page, then void it
    await page.fill('#payAmount', '250000'); await page.fill('#payRef', `REF-${RUN}`);
    const [rp] = await Promise.all([waitRpc(page, '/rpc/owner_record_payment'), page.click('#paySave')]);
    await loaded(page);
    check('owner records a payment', rp.status() < 300 && (await text(page)).includes('250,000 د.ع'), `HTTP ${rp.status()}`);
    const [rv1] = await Promise.all([waitRpc(page, '/rpc/owner_void_payment'), page.click('[data-void]')]);
    check('voiding a payment without a reason is refused', rv1.status() >= 400);
    await page.fill('[data-voidreason]', 'إدخال تجريبي خاطئ');
    const [rv2] = await Promise.all([waitRpc(page, '/rpc/owner_void_payment'), page.click('[data-void]')]);
    await loaded(page);
    check('owner voids a payment with a reason', rv2.status() < 300 && (await text(page)).includes('ملغاة'));
    check('institution history shows payment and admin events',
      (await text(page)).includes('تسجيل دفعة') && (await text(page)).includes('إعادة تعيين كلمة مرور مسؤول'));
    await page.screenshot({ path: OUT + '/e2e-institution-details.png', fullPage: true });

    // payments screen and search
    await nav.go(page, 'المدفوعات');
    check('payments screen shows revenue and the record form', (await text(page)).includes('إيرادات هذه السنة') && !!(await page.$('#payInst')));
    await nav.go(page, 'كل المؤسسات');
    await page.fill('#fSearch', `عمليات ${RUN}`);
    const shown = await page.$$eval('#instList tr', (trs) => trs.length - 1);
    check('search filters the institutions list', shown === 1, `${shown} rows`);
    check('owner ops: no browser errors', errs.length === 0, errs.join(' | '));
    await ctx.close(); }

  // the admin signs in with the reset password and must change it
  if (admin?.temporary_password) {
    const { ctx, forced } = await signInExpectingPasswordChange(admin.uid, admin.temporary_password);
    check('admin signs in with the reset password and must change it', forced);
    await ctx.close();
  }

  // revoke the admin; the account no longer has admin screens
  { const { ctx, page } = await login(PW.owner_uid, PW.owner);
    await nav.go(page, 'كل المؤسسات'); await page.click(`[data-open="${CODE}"]`); await loaded(page);
    await page.fill('[data-adrevreason]', 'انتهاء تكليف المسؤول');
    const [rr] = await Promise.all([waitRpc(page, '/rpc/owner_revoke_admin'), page.click('[data-adrevoke]')]);
    await loaded(page);
    check('owner revokes the admin role', rr.status() < 300 && !(await text(page)).includes('مسؤول العمليات'), `HTTP ${rr.status()}`);

    // settings: close join requests, maintenance message, support contact
    await nav.go(page, 'إعدادات المنصة');
    await page.uncheck('#stJoin'); await page.fill('#stMaint', `صيانة مجدولة ${RUN}`); await page.fill('#stEmail', 'support@example.org');
    const [rs] = await Promise.all([waitRpc(page, '/rpc/owner_update_settings'), page.click('#stSave')]);
    await loaded(page);
    check('owner saves platform settings', rs.status() < 300, `HTTP ${rs.status()}`);
    const [rpol] = await Promise.all([waitRpc(page, '/rpc/owner_apply_subscription_policy'), page.click('#stRun')]);
    check('owner can run the subscription policy (off: nothing restricted)', rpol.status() < 300);
    await ctx.close(); }

  { const ctx = await browser.newContext({ ignoreHTTPSErrors: true });
    const page = await ctx.newPage();
    await page.goto(BASE); await page.waitForSelector('#uid');
    const t = await text(page);
    check('sign-in page shows the maintenance message and support contact', t.includes(`صيانة مجدولة ${RUN}`) && t.includes('support@example.org'));
    await page.click('#toRequest'); await page.waitForSelector('#rqBack');
    check('join form is closed while requests are off', (await text(page)).includes('متوقفة مؤقتاً') && !(await page.$('#reqForm')));
    const r = await page.evaluate(async () => {
      const c = window.UHUB_CONFIG;
      const res = await fetch(`${c.supabaseUrl}/rest/v1/institution_requests`, { method: 'POST',
        headers: { apikey: c.supabaseKey, 'content-type': 'application/json' },
        body: JSON.stringify({ institution_name: 'محاولة مباشرة', type: 'school', gov: '01', contact_name: 'زائر',
          contact_email: 'x@example.org', contact_phone: '07700000000' }) });
      return res.status;
    });
    check('database refuses a join request while closed', r >= 400, `HTTP ${r}`);
    await ctx.close(); }

  // restore settings, delete a notice
  { const { ctx, page } = await login(PW.owner_uid, PW.owner);
    await nav.go(page, 'إعدادات المنصة');
    await page.check('#stJoin'); await page.fill('#stMaint', ''); await page.fill('#stEmail', '');
    await Promise.all([waitRpc(page, '/rpc/owner_update_settings'), page.click('#stSave')]);
    await nav.go(page, 'إشعارات المنصة');
    await page.fill('#ntTitle', `للحذف ${RUN}`); await page.fill('#ntBody', 'إشعار سيُحذف'); await page.selectOption('#ntAud', 'admins');
    await Promise.all([waitRpc(page, '/rpc/owner_post_notice'), page.click('#ntSend')]);
    await loaded(page);
    const row = page.locator('tr', { hasText: `للحذف ${RUN}` });
    await row.locator('[data-ntdel]').click();
    const [rd] = await Promise.all([waitRpc(page, '/rpc/owner_delete_notice'), row.locator('[data-ntdel]').click()]);
    await loaded(page);
    check('owner deletes a notice after confirming', rd.status() < 300 && !(await text(page)).includes(`للحذف ${RUN}`));
    await ctx.close(); }

  await browser.close();
  console.log(results.join('\n'));
  console.log(results.every((r) => r.startsWith('PASS')) ? '\nALL PASSED' : '\nSOME FAILED');
  console.log(`(institution created for this run: ${CODE})`);
})().catch((e) => { console.log(results.join('\n')); console.error('ERROR', e.message); process.exit(1); });
