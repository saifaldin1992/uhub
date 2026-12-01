// Phase 6 test (docs/sis/10, T6-T7): employment records. An employee moves to another unit and gets a position with the
// same number; leave and return; a graduate is appointed with a NEW number of the staff category while the student record
// stays; the end of service closes the record and its number no longer signs in. Local app + STAGING database.
// Usage: node tests/e2e-sis-employment.js <accounts.json> <screenshot-dir>
const { chromium } = require('playwright');
const nav = require('./nav');
const PW = require(require('path').resolve(process.argv[2]));
const OUT = process.argv[3] || '.';
const BASE = process.env.BASE || 'http://127.0.0.1:8787';
const ADMIN = '101000120263000012';
const SLUG = 'test-uni';
const RUN = Date.now().toString(36);
const results = [];
const check = (name, ok, extra = '') => results.push(`${ok ? 'PASS' : 'FAIL'}  ${name}${extra ? '  — ' + extra : ''}`);

(async () => {
  const proxy = process.env.HTTPS_PROXY ? { server: process.env.HTTPS_PROXY, bypass: '127.0.0.1,localhost' } : undefined;
  const browser = await chromium.launch({ proxy });
  const ctx = await browser.newContext({ ignoreHTTPSErrors: true, viewport: { width: 1280, height: 900 } });
  const page = await ctx.newPage();
  const errs = []; page.on('pageerror', (e) => errs.push(e.message));
  const text = async () => (await page.textContent('main')).replace(/\s+/g, ' ');
  const after = async (part, selector) => {   // click, wait for the server, then for the page to draw again
    await Promise.all([page.waitForResponse((x) => x.url().includes(part) && x.request().method() === 'POST', { timeout: 30000 }),
      page.click(selector)]);
    await page.waitForTimeout(300); await nav.loaded(page); await page.waitForTimeout(300); await nav.loaded(page);
  };
  await page.goto(BASE); await page.waitForSelector('#uid');
  await page.fill('#uid', ADMIN); await page.fill('#pw', PW.admin); await page.click('#loginForm button[type=submit]');
  await page.waitForSelector('#sidebar .nav-item', { state: 'attached', timeout: 25000 }); await nav.loaded(page);
  const openFile = async (name) => {
    await nav.go(page, 'إدارة الأرقام');
    await page.fill('#recSearch', name); await page.dispatchEvent('#recSearch', 'change'); await page.waitForTimeout(600); await nav.loaded(page);
    await page.locator('tr', { hasText: name }).first().locator('[data-openfile]').click(); await nav.loaded(page);
  };

  // ---- T7: an employee moves between units and gets a position; the number stays ----
  await nav.go(page, 'الكادر الإداري');
  await page.fill('#nsfName', `موظف الملاك ${RUN}`);
  const [r] = await Promise.all([page.waitForResponse((x) => x.url().includes('/functions/v1/sis-accounts'), { timeout: 30000 }), page.click('#nsfSave')]);
  const emp = await r.json();
  await page.waitForTimeout(600);
  await openFile(`موظف الملاك ${RUN}`);
  const card = page.locator('.card', { has: page.locator('h3.id') }).first();
  const id = await card.locator('[data-schange]').getAttribute('data-schange');
  await page.selectOption(`#cu-${id}`, '12'); await page.fill(`#cj-${id}`, 'مسؤول شعبة التسجيل'); await page.fill(`#dn-${id}`, `ن/${RUN}`);
  await after('/rpc/sis_staff_change', `[data-schange="${id}"]`);
  let t = await text();
  check('T7 moving to another unit keeps the number; the transfer and order are in the history', t.includes('كلية الصيدلة')
    && t.includes('نقل وظيفي داخلي') && t.includes(`ن/${RUN}`) && t.includes(emp.uid.slice(12, 17)),
    ['كلية الصيدلة', 'نقل وظيفي داخلي', `ن/${RUN}`, emp.uid.slice(12, 17)].filter((w) => !t.includes(w)).join(' | '));
  await page.fill(`#cp-${id}`, 'مقرر القسم'); await after('/rpc/sis_staff_change', `[data-schange="${id}"]`);
  check('a new position is recorded as a position change, same number', (await text()).includes('تغيير منصب') && (await text()).includes('مقرر القسم'));
  await page.selectOption(`#se-${id}`, 'ON_LEAVE'); await after('/rpc/sis_staff_event', `[data-sevent="${id}"]`);
  check('leave suspends the record', (await text()).includes('موقوف مؤقتاً'));
  await after('/rpc/sis_staff_event', `[data-sevent="${id}"][data-event="RESUMED"]`);
  check('the return from leave makes it active again', (await card.textContent()).includes('نشط'));
  await page.screenshot({ path: OUT + '/employee.png', fullPage: true });

  // ---- T6: a graduate is appointed as staff with a new number of category 3 ----
  await nav.go(page, 'الطلاب');
  await page.fill('#nsName', `خريج يُعيَّن ${RUN}`); await page.selectOption('#nsFac', '12');
  const [r2] = await Promise.all([page.waitForResponse((x) => x.url().includes('/functions/v1/sis-accounts'), { timeout: 30000 }), page.click('#nsSave')]);
  const grad = await r2.json();
  await page.waitForTimeout(600);
  await openFile(`خريج يُعيَّن ${RUN}`);
  const sid = await page.locator('[data-step]').first().getAttribute('data-step');
  await page.selectOption(`#ev-${sid}`, 'GRADUATED'); await after('/rpc/sis_student_event', `[data-step="${sid}"]`);
  check('the student graduates (record ended)', (await text()).includes('تخرج') && (await text()).includes('منتهٍ'));
  await nav.go(page, 'إدارة الأرقام');
  await page.fill('#recSearch', `خريج يُعيَّن ${RUN}`); await page.dispatchEvent('#recSearch', 'change'); await page.waitForTimeout(600); await nav.loaded(page);
  await page.locator('tr', { hasText: `خريج يُعيَّن ${RUN}` }).first().locator('[data-newrec]').click();
  await page.selectOption('#nrCat', '3'); await page.selectOption('#nrWhy', 'APPOINTMENT_STAFF'); await page.selectOption('#nrUnit', '00');
  await page.fill('#nrJob', 'موظف حسابات');
  const [r3] = await Promise.all([page.waitForResponse((x) => x.url().includes('/functions/v1/sis-accounts'), { timeout: 30000 }), page.click('#nrSave')]);
  const staffRec = await r3.json();
  check('T6 the graduate is appointed with a NEW number of the staff category (3)', /^\d{11}3\d{6}$/.test(staffRec.full_number || '')
    && staffRec.full_number !== grad.uid, staffRec.full_number || JSON.stringify(staffRec));
  await page.waitForTimeout(600); await nav.loaded(page);
  check('the institution still sees both numbers of the person: the ended student record and the new staff record',
    (await page.locator('tr', { hasText: `خريج يُعيَّن ${RUN}` }).count()) === 2);

  // ---- the end of service closes the record and its number no longer signs in ----
  await openFile(`موظف الملاك ${RUN}`);
  await page.selectOption(`#se-${id}`, 'RESIGNED');
  await page.click(`[data-sevent="${id}"]`);   // first click asks for confirmation
  await after('/rpc/sis_staff_event', `[data-sevent="${id}"]`);
  check('a resignation ends the service', (await text()).includes('انتهت الخدمة') && (await text()).includes('استقالة'), (await text()).slice(0, 300));
  check('no browser errors', errs.length === 0, errs.join(' | '));
  await ctx.close();

  { const c2 = await browser.newContext(); const p2 = await c2.newPage();
    await p2.goto(`${BASE}/${SLUG}`); await p2.waitForSelector('#uid');
    await p2.fill('#uid', emp.uid.slice(7)); await p2.fill('#pw', emp.temporary_password); await p2.click('#loginForm button[type=submit]');
    await p2.waitForSelector('#loginMsg:not(:empty), #sidebar .nav-item, #pwForm', { state: 'attached', timeout: 25000 });
    check('the number of an ended service no longer signs in', !(await p2.$('#sidebar .nav-item')) && !(await p2.$('#pwForm')));
    await p2.goto(`${BASE}/${SLUG}`); await p2.waitForSelector('#uid');
    await p2.fill('#uid', staffRec.full_number.slice(7)); await p2.fill('#pw', grad.temporary_password); await p2.click('#loginForm button[type=submit]');
    await p2.waitForSelector('#loginMsg:not(:empty), #pwForm, #sidebar .nav-item', { state: 'attached', timeout: 25000 }).catch(() => {});
    check('the student password does NOT open the new staff number (decision 11: separate accounts)',
      !(await p2.$('#pwForm')) && !(await p2.$('#sidebar .nav-item')));
    await p2.goto(`${BASE}/${SLUG}`); await p2.waitForSelector('#uid');
    await p2.fill('#uid', staffRec.full_number.slice(7)); await p2.fill('#pw', staffRec.temporary_password || ''); await p2.click('#loginForm button[type=submit]');
    await p2.waitForSelector('#pwForm, #sidebar .nav-item', { state: 'attached', timeout: 25000 }).catch(() => {});
    check('the staff number opens its own new account with its own temporary password', !!(await p2.$('#pwForm')));
    await c2.close(); }

  await browser.close();
  console.log(results.join('\n'));
  console.log(results.every((x) => x.startsWith('PASS')) ? '\nALL PASSED' : '\nSOME FAILED');
})().catch((e) => { console.log(results.join('\n')); console.error('ERROR', e.message); process.exit(1); });
