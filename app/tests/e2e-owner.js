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

  // ---- join requests: a visitor applies, the owner decides ----
  const RUN = Date.now().toString(36);
  async function submitRequest(name, email) {
    const ctx = await browser.newContext({ ignoreHTTPSErrors: true });
    const page = await ctx.newPage();
    await page.goto(BASE); await page.waitForSelector('#toRequest');
    await page.click('#toRequest');
    await page.fill('#rqName', name); await page.selectOption('#rqType', 'university'); await page.selectOption('#rqGov', '05');
    await page.fill('#rqContact', 'مقدّم طلب تجريبي'); await page.fill('#rqEmail', email); await page.fill('#rqPhone', '07700000000');
    await page.fill('#rqMsg', 'طلب تجريبي من الاختبار الآلي');
    const [resp] = await Promise.all([page.waitForResponse((r) => r.url().includes('/rest/v1/institution_requests')), page.click('#reqForm button[type=submit]')]);
    await page.waitForSelector('#rqResult .notice, #rqResult .bad', { timeout: 15000 });
    const ok = resp.status() < 300 && (await page.textContent('#rqResult')).includes('تم استلام');
    await ctx.close();
    return ok;
  }
  const reqA = `جامعة الطلب ${RUN}`, reqB = `معهد مرفوض ${RUN}`;
  check('visitor submits a join request without an account', await submitRequest(reqA, `a-${RUN}@example.org`));
  check('second request submitted', await submitRequest(reqB, `b-${RUN}@example.org`));

  // a visitor (anon key, no session) cannot read requests
  { const ctx = await browser.newContext({ ignoreHTTPSErrors: true });
    const page = await ctx.newPage();
    await page.goto(BASE); await page.waitForSelector('#uid');
    const r = await page.evaluate(async () => {
      const c = window.UHUB_CONFIG;
      const res = await fetch(`${c.supabaseUrl}/rest/v1/institution_requests?select=contact_email`, { headers: { apikey: c.supabaseKey } });
      return { status: res.status, body: await res.text() };
    });
    check('visitor cannot read join requests', r.status >= 400 || r.body.trim() === '[]', `HTTP ${r.status} ${r.body.slice(0, 80)}`);
    await ctx.close(); }

  { const { ctx, page, errs } = await login(PW.owner_uid, PW.owner);
    check('owner dashboard shows pending requests', (await text(page)).includes('طلب انضمام بانتظار قرارك'));
    await tab(page, 'طلبات الانضمام');
    check('owner sees both requests with contact details', (await text(page)).includes(reqA) && (await text(page)).includes(`a-${RUN}@example.org`));
    // approve A
    const rowA = page.locator('tr', { hasText: reqA });
    const codeA = await rowA.locator('[data-rqcode]').inputValue();
    const [ra] = await Promise.all([page.waitForResponse((r) => r.url().includes('/rpc/approve_institution_request')), rowA.locator('[data-approve]').click()]);
    await loaded(page);
    check('owner approves a request and the institution is created', ra.status() < 300 && (await page.locator('tr', { hasText: reqA }).textContent()).includes(codeA), `HTTP ${ra.status()} code ${codeA}`);
    // create the admin from the approved request
    const rowA2 = page.locator('tr', { hasText: reqA });
    const [rc] = await Promise.all([
      page.waitForResponse((r) => r.url().includes('/functions/v1/owner-create-admin') && r.request().method() === 'POST', { timeout: 30000 }),
      rowA2.locator('[data-rqadmin]').click(),
    ]);
    await page.waitForSelector('#adminResult .notice, #reqMsg .bad', { timeout: 20000 });
    check('owner creates the admin of the approved institution', rc.status() === 200 && (await page.textContent('#adminResult')).includes('كلمة المرور المؤقتة'), `HTTP ${rc.status()}`);
    // reject B without a reason, then with a reason
    const rowB = page.locator('tr', { hasText: reqB });
    const [rb1] = await Promise.all([page.waitForResponse((r) => r.url().includes('/rpc/reject_institution_request')), rowB.locator('[data-reject]').click()]);
    check('rejecting without a reason is refused', rb1.status() >= 400);
    await rowB.locator('[data-rqreason]').fill('البيانات غير مكتملة');
    const [rb2] = await Promise.all([page.waitForResponse((r) => r.url().includes('/rpc/reject_institution_request')), rowB.locator('[data-reject]').click()]);
    await loaded(page);
    check('owner rejects a request with a reason', rb2.status() < 300 && (await page.locator('tr', { hasText: reqB }).textContent()).includes('مرفوض'));
    await tab(page, 'سجل المنصة');
    const log = await text(page);
    check('platform log shows the approval and the rejection', log.includes('قبول طلب انضمام') && log.includes('رفض طلب انضمام'));
    check('owner (requests): no browser errors', errs.length === 0, errs.join(' | '));
    await page.screenshot({ path: OUT + '/e2e-owner-log.png', fullPage: true });
    await ctx.close(); }

  await browser.close();
  console.log(results.join('\n'));
  console.log(results.every((r) => r.startsWith('PASS')) ? '\nALL PASSED' : '\nSOME FAILED');
  console.log(`(institution created for this run: ${NEW_CODE})`);
})().catch((e) => { console.log(results.join('\n')); console.error('ERROR', e.message); process.exit(1); });
