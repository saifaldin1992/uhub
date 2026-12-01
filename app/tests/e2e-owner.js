// End-to-end test of the platform owner dashboard against a running app (npm run dev) and the staging database.
// Usage: node tests/e2e-owner.js <accounts.json> <screenshot-dir>
// accounts.json: {"owner":"...","owner_uid":"...","student":"..."} STAGING test passwords. Never commit that file.
const { chromium } = require('playwright');
const nav = require('./nav');
const PW = require(require('path').resolve(process.argv[2]));
const OUT = process.argv[3] || '.';
const BASE = process.env.BASE || 'http://127.0.0.1:8787';
let NEW_CODE; // a free code from the range 900-999 kept for this test (chosen after reading the list of institutions)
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
  const tab = nav.go;
  const openInst = async (page, code) => { await tab(page, 'كل المؤسسات'); await page.click(`[data-open="${code}"]`); await loaded(page); };
  const text = async (page) => (await page.textContent('main')).replace(/\s+/g, ' ');

  // owner: overview
  let newAdmin;
  { const { ctx, page, errs } = await login(PW.owner_uid, PW.owner);
    const t = await text(page);
    check('owner lands on the dashboard', t.includes('إجمالي الطلاب') && t.includes('المؤسسات'));
    check('owner sees aggregate counts, no names of people', !t.includes('أحمد علي') && !t.includes('د. سامر'));
    const tabs = await nav.menuText(page);
    check('owner has owner tabs and no institution-internal tabs', tabs.includes('لوحة المالك') && tabs.includes('سجل المنصة') && !tabs.includes('الأشخاص') && !tabs.includes('مقرراتي'));
    await page.screenshot({ path: OUT + '/e2e-owner-dashboard.png', fullPage: true });

    // create an institution (opens its details page)
    await tab(page, 'كل المؤسسات');
    const used = await page.$$eval('[data-open]', (els) => els.map((e) => e.dataset.open));
    const free = Array.from({ length: 100 }, (_, i) => String(900 + i)).filter((c) => !used.includes(c));
    NEW_CODE = free[Math.floor(Math.random() * free.length)];
    await page.fill('#niCode', NEW_CODE); await page.fill('#niName', `مؤسسة اختبار ${NEW_CODE}`);
    await page.selectOption('#niGov', '02'); await page.selectOption('#niType', 'institute');
    const [r1] = await Promise.all([page.waitForResponse((r) => r.url().includes('/rpc/create_institution')), page.click('#niSave')]);
    await loaded(page);
    const createdName = await page.inputValue(`[data-edname="${NEW_CODE}"]`).catch(() => '');
    check('owner creates an institution', r1.status() < 300 && createdName === `مؤسسة اختبار ${NEW_CODE}`, `HTTP ${r1.status()}`);

    // duplicate code is refused
    await tab(page, 'كل المؤسسات');
    await page.fill('#niCode', NEW_CODE); await page.fill('#niName', 'مكرر');
    const [r2] = await Promise.all([page.waitForResponse((r) => r.url().includes('/rpc/create_institution')), page.click('#niSave')]);
    check('duplicate institution code is refused', r2.status() >= 400);

    // create the institution admin through the edge function, from the details page
    await openInst(page, NEW_CODE);
    await page.fill(`[data-adname="${NEW_CODE}"]`, 'مسؤول اختبار المالك');
    const [r3] = await Promise.all([
      page.waitForResponse((r) => r.url().includes('/functions/v1/owner-create-admin') && r.request().method() === 'POST', { timeout: 30000 }),
      page.click(`[data-adcreate="${NEW_CODE}"]`),
    ]);
    await page.waitForSelector('#adminResult .notice, #instMsg .bad', { timeout: 20000 });
    const body = await r3.json().catch(() => ({}));
    newAdmin = body;
    check('owner creates the institution admin account', r3.status() === 200 && /^[1-5]\d{10}3\d{6}$/.test(body.uid || '') && (body.temporary_password || '').length >= 12,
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
    await openInst(page, NEW_CODE);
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
    await page.waitForSelector('#sidebar .nav-item', { timeout: 20000 }).catch(() => {});
    const tabs = (await nav.menuText(page).catch(() => '')) || '';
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
    await page.waitForSelector('#nextStep', { timeout: 20000 }).catch(() => {}); await loaded(page);
    check('approving opens the new institution with the next step (create its admin)',
      ra.status() < 300 && (await text(page)).includes(reqA) && !!(await page.$('#nextStep')), `HTTP ${ra.status()} code ${codeA}`);
    check('the admin name is prefilled from the request', (await page.inputValue('#newAdmin')) === 'مقدّم طلب تجريبي');
    // create the admin right there
    const [rc] = await Promise.all([
      page.waitForResponse((r) => r.url().includes('/functions/v1/owner-create-admin') && r.request().method() === 'POST', { timeout: 30000 }),
      page.click(`[data-adcreate="${codeA}"]`),
    ]);
    await page.waitForFunction(() => !document.querySelector('#nextStep') && document.querySelector('#tmpPw'), null, { timeout: 20000 }).catch(() => {});
    const created = await rc.json().catch(() => ({}));
    check('owner creates the admin and sees the number and temporary password',
      rc.status() === 200 && (await page.textContent('#adminResult')).replace(/\s+/g, '').includes(created.uid || '###')
      && (await page.textContent('#adminResult')).includes(created.temporary_password || '###'), `HTTP ${rc.status()}`);
    check('the next-step card disappears and the admin is listed', !(await page.$('#nextStep')) && (await text(page)).includes('مقدّم طلب تجريبي'));
    await tab(page, 'طلبات الانضمام');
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

  // ---- plans, subscriptions, notices ----
  const NOTICE = `إشعار اختبار ${RUN}`;
  { const { ctx, page, errs } = await login(PW.owner_uid, PW.owner);
    await tab(page, 'خطط الاشتراك');
    const pcode = `t${RUN}`.slice(0, 20).toLowerCase();
    await page.fill('[data-plcode="new"]', pcode); await page.fill('[data-plname="new"]', 'خطة اختبار');
    await page.fill('[data-plstu="new"]', '5'); await page.fill('[data-pltea="new"]', '2'); await page.fill('[data-plprice="new"]', '1000');
    const [rp] = await Promise.all([page.waitForResponse((r) => r.url().includes('/rpc/owner_upsert_plan')), page.click('[data-plsave="new"]')]);
    await loaded(page);
    check('owner adds a plan', rp.status() < 300 && (await text(page)).includes(pcode));

    await tab(page, 'الاشتراكات');
    const soon = new Date(Date.now() + 10 * 86400000).toISOString().slice(0, 10);
    await page.selectOption('[data-sbplan="022"]', 'basic'); await page.selectOption('[data-sbstatus="022"]', 'active');
    await page.fill('[data-sbend="022"]', soon); await page.fill('[data-sbnotes="022"]', `عقد اختبار ${RUN}`);
    const [rs] = await Promise.all([page.waitForResponse((r) => r.url().includes('/rpc/owner_set_subscription')), page.click('[data-sbsave="022"]')]);
    await page.waitForSelector('#subMsg .ok, #subMsg .bad', { timeout: 15000 });
    check('owner sets an institution subscription', rs.status() < 300, `HTTP ${rs.status()}`);

    await tab(page, 'لوحة المالك');
    const dash = await text(page);
    check('dashboard warns about a subscription ending soon', dash.includes('ينتهي الاشتراك خلال'));
    check('dashboard shows plan and usage against the limit', dash.includes('أساسية') && dash.includes('/ 2000'));

    await tab(page, 'إشعارات المنصة');
    await page.fill('#ntTitle', NOTICE); await page.fill('#ntBody', 'هذا إشعار تجريبي من مالك المنصة.'); await page.selectOption('#ntAud', 'admins');
    const [rn] = await Promise.all([page.waitForResponse((r) => r.url().includes('/rpc/owner_post_notice')), page.click('#ntSend')]);
    await loaded(page);
    check('owner posts a notice to institution admins', rn.status() < 300 && (await text(page)).includes(NOTICE));

    await openInst(page, '022');
    await page.fill('[data-edcname="022"]', 'جهة تواصل تجريبية'); await page.fill('[data-edemail="022"]', `contact-${RUN}@example.org`);
    const [re] = await Promise.all([page.waitForResponse((r) => r.url().includes('/rpc/owner_update_institution')), page.click('[data-edsave="022"]')]);
    await loaded(page);
    check('owner edits institution contact details', re.status() < 300 && (await page.inputValue('[data-edemail="022"]')) === `contact-${RUN}@example.org`);
    check('owner (plans/subscriptions/notices): no browser errors', errs.length === 0, errs.join(' | '));
    await ctx.close(); }

  { const { ctx, page } = await login('101000120263000012', PW.admin);
    const t = await text(page);
    check('institution admin sees the platform notice', t.includes(NOTICE));
    check('institution admin sees own subscription', t.includes('اشتراك مؤسستك') && t.includes('أساسية'));
    await ctx.close(); }

  { const { ctx, page } = await login('101000120261002012', PW.student);
    check('student does not see an admins-only notice', !(await text(page)).includes(NOTICE));
    await ctx.close(); }

  await browser.close();
  console.log(results.join('\n'));
  console.log(results.every((r) => r.startsWith('PASS')) ? '\nALL PASSED' : '\nSOME FAILED');
  console.log(`(institution created for this run: ${NEW_CODE})`);
})().catch((e) => { console.log(results.join('\n')); console.error('ERROR', e.message); process.exit(1); });
