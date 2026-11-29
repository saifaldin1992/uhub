// End-to-end test of the platform owner dashboard against a running app (npm run dev) and the staging database.
// Usage: node tests/e2e-owner.js <accounts.json> <screenshot-dir>
// accounts.json: {"owner":"...","owner_uid":"...","student":"..."} STAGING test passwords. Never commit that file.
const { chromium } = require('playwright');
const PW = require(require('path').resolve(process.argv[2]));
const OUT = process.argv[3] || '.';
const BASE = 'http://127.0.0.1:8787';
const NEW_CODE = String(100 + Math.floor(Math.random() * 800)); // fresh institution code for each run
const results = [];
const check = (name, ok, extra = '') => results.push(`${ok ? 'PASS' : 'FAIL'}  ${name}${extra ? '  — ' + extra : ''}`);

(async () => {
  const proxy = process.env.HTTPS_PROXY ? { server: process.env.HTTPS_PROXY, bypass: '127.0.0.1,localhost' } : undefined;
  const browser = await chromium.launch({ proxy });
  const loaded = (page) => page.waitForFunction(() => !document.querySelector('main').textContent.includes('جارٍ التحميل'), null, { timeout: 20000 });
  async function login(uid, pw) {
    const ctx = await browser.newContext({ ignoreHTTPSErrors: true, viewport: { width: 1024, height: 900 } });
    const page = await ctx.newPage();
    const errs = []; page.on('pageerror', (e) => errs.push(e.message));
    await page.goto(BASE); await page.waitForSelector('#uid', { timeout: 20000 });
    await page.fill('#uid', uid); await page.fill('#pw', pw); await page.click('#loginForm button[type=submit]');
    await page.waitForFunction(() => !document.querySelector('#loginForm'), null, { timeout: 20000 });
    await loaded(page);
    return { ctx, page, errs };
  }
  const tab = async (page, label) => { await page.click(`#tabs button:has-text("${label}")`); await loaded(page); };
  const text = async (page) => (await page.textContent('main')).replace(/\s+/g, ' ');

  // owner: overview
  let newAdmin;
  { const { ctx, page, errs } = await login(PW.owner_uid, PW.owner);
    const t = await text(page);
    check('owner lands on the dashboard', t.includes('إجمالي الطلاب') && t.includes('المؤسسات'));
    check('owner sees aggregate counts, no names of people', !t.includes('أحمد علي') && !t.includes('د. سامر'));
    const tabs = await page.textContent('#tabs');
    check('owner has owner tabs and no institution-internal tabs', tabs.includes('لوحة المالك') && tabs.includes('سجل المنصة') && !tabs.includes('الأشخاص') && !tabs.includes('مقرراتي'));
    await page.screenshot({ path: OUT + '/e2e-owner-dashboard.png', fullPage: true });

    // create an institution
    await tab(page, 'المؤسسات');
    await page.fill('#niCode', NEW_CODE); await page.fill('#niName', `مؤسسة اختبار ${NEW_CODE}`);
    await page.selectOption('#niGov', '02'); await page.selectOption('#niType', 'institute');
    const [r1] = await Promise.all([page.waitForResponse((r) => r.url().includes('/rpc/create_institution')), page.click('#niSave')]);
    await loaded(page);
    check('owner creates an institution', r1.status() < 300 && (await text(page)).includes(`مؤسسة اختبار ${NEW_CODE}`), `HTTP ${r1.status()}`);

    // duplicate code is refused
    await page.fill('#niCode', NEW_CODE); await page.fill('#niName', 'مكرر');
    const [r2] = await Promise.all([page.waitForResponse((r) => r.url().includes('/rpc/create_institution')), page.click('#niSave')]);
    check('duplicate institution code is refused', r2.status() >= 400);

    // create the institution admin through the edge function
    await page.fill(`[data-adname="${NEW_CODE}"]`, 'مسؤول اختبار المالك');
    const [r3] = await Promise.all([
      page.waitForResponse((r) => r.url().includes('/functions/v1/owner-create-admin') && r.request().method() === 'POST', { timeout: 30000 }),
      page.click(`[data-adcreate="${NEW_CODE}"]`),
    ]);
    await page.waitForSelector('#adminResult .notice, #instMsg .bad', { timeout: 20000 });
    const body = await r3.json().catch(() => ({}));
    newAdmin = body;
    check('owner creates the institution admin account', r3.status() === 200 && /^9\d{15}$/.test(body.uid || '') && (body.temporary_password || '').length >= 12,
      `HTTP ${r3.status()} ${body.error || ''}`);
    check('temporary password shown once on screen', (await page.textContent('#adminResult')).includes(body.temporary_password || '###'));

    // restrict the new institution, then the log shows it
    await page.selectOption(`[data-st="${NEW_CODE}"]`, 'restricted');
    await page.fill(`[data-streason="${NEW_CODE}"]`, 'اختبار التقييد من لوحة المالك');
    const [r4] = await Promise.all([page.waitForResponse((r) => r.url().includes('/rpc/set_institution_status')), page.click(`[data-stsave="${NEW_CODE}"]`)]);
    await loaded(page);
    check('owner restricts the institution', r4.status() < 300);
    await tab(page, 'سجل المنصة');
    const log = await text(page);
    check('platform log shows creation, admin and status change', log.includes('إنشاء مؤسسة') && log.includes('إنشاء مسؤول مؤسسة') && log.includes('تغيير حالة مؤسسة'));
    check('platform log shows no per-person events', !log.includes('student.profile_viewed') && !log.includes('person.'));
    check('owner: no browser errors', errs.length === 0, errs.join(' | '));
    // put the institution back to active for the admin test
    await tab(page, 'المؤسسات');
    await page.selectOption(`[data-st="${NEW_CODE}"]`, 'active');
    await page.fill(`[data-streason="${NEW_CODE}"]`, 'إعادة التفعيل بعد الاختبار');
    await Promise.all([page.waitForResponse((r) => r.url().includes('/rpc/set_institution_status')), page.click(`[data-stsave="${NEW_CODE}"]`)]);
    await ctx.close(); }

  // the new admin signs in and must change the password first
  if (newAdmin?.uid) {
    const ctx = await browser.newContext({ ignoreHTTPSErrors: true });
    const page = await ctx.newPage();
    await page.goto(BASE); await page.waitForSelector('#uid');
    await page.fill('#uid', newAdmin.uid); await page.fill('#pw', newAdmin.temporary_password); await page.click('#loginForm button[type=submit]');
    await page.waitForSelector('#pwForm', { timeout: 20000 }).catch(() => {});
    check('new admin is forced to change the password', !!(await page.$('#pwForm')));
    const newPw = 'Admin-' + Math.random().toString(36).slice(2, 12) + 'X9';
    await page.fill('#pw1', newPw); await page.fill('#pw2', newPw); await page.click('#pwForm button[type=submit]');
    await page.waitForSelector('#tabs button', { timeout: 20000 }).catch(() => {});
    const tabs = (await page.textContent('#tabs').catch(() => '')) || '';
    check('new admin reaches the admin screens after changing the password', tabs.includes('الأشخاص'), tabs.replace(/\s+/g, ' '));
    check('new admin has no owner tabs', !tabs.includes('لوحة المالك'));
    await ctx.close();
  }

  await browser.close();
  console.log(results.join('\n'));
  console.log(results.every((r) => r.startsWith('PASS')) ? '\nALL PASSED' : '\nSOME FAILED');
  console.log(`(institution created for this run: ${NEW_CODE})`);
})().catch((e) => { console.log(results.join('\n')); console.error('ERROR', e.message); process.exit(1); });
