// Phase 4 test (docs/sis/10): numbers issued from the screens by the standard. T1 issue a student number, T11 the check digit
// stops a typo at sign-in, T13 a second record keeps the first and is a SEPARATE account (decision 11), cancelling
// (admin only), the audit trail, and the human-resources role. Local app + STAGING database.
// Usage: node tests/e2e-sis-numbers.js <accounts.json> <screenshot-dir>
const { chromium } = require('playwright');
const nav = require('./nav');
const PW = require(require('path').resolve(process.argv[2]));
const OUT = process.argv[3] || '.';
const BASE = process.env.BASE || 'http://127.0.0.1:8787';
const ADMIN = '101000120263000012';
const TEACHER = '101000120262000018';
const TEACHER_ID = '3e15e85c-793c-46ea-909b-e28587769d64';
const SLUG = 'test-uni';
const RUN = Date.now().toString(36);
const results = [];
const check = (name, ok, extra = '') => results.push(`${ok ? 'PASS' : 'FAIL'}  ${name}${extra ? '  — ' + extra : ''}`);

(async () => {
  const proxy = process.env.HTTPS_PROXY ? { server: process.env.HTTPS_PROXY, bypass: '127.0.0.1,localhost' } : undefined;
  const browser = await chromium.launch({ proxy });
  const text = async (page) => (await page.textContent('main')).replace(/\s+/g, ' ');
  const settle = async (page) => { await page.waitForTimeout(800); await nav.loaded(page); };
  async function openAt(path, uid, pw) {
    const ctx = await browser.newContext({ ignoreHTTPSErrors: true, viewport: { width: 1280, height: 900 } });
    const page = await ctx.newPage();
    const errs = []; page.on('pageerror', (e) => errs.push(e.message));
    await page.goto(BASE + path); await page.waitForSelector('#uid', { timeout: 20000 });
    await page.fill('#uid', uid); await page.fill('#pw', pw); await page.click('#loginForm button[type=submit]');
    await page.waitForSelector('#sidebar .nav-item, #pwForm, #loginMsg:not(:empty)', { state: 'attached', timeout: 25000 });
    await nav.loaded(page).catch(() => {});
    return { ctx, page, errs };
  }

  // ---- T1: the admin issues a student number from the screen ----
  let acc;
  { const { ctx, page, errs } = await openAt('/', ADMIN, PW.admin);
    await nav.go(page, 'الطلاب');
    await page.fill('#nsName', `طالب المعيار ${RUN}`);
    const [r] = await Promise.all([page.waitForResponse((x) => x.url().includes('/functions/v1/sis-accounts')
      && x.request().method() === 'POST', { timeout: 30000 }), page.click('#nsSave')]);
    acc = await r.json();
    const y = String(new Date().getFullYear());
    check('T1 a student number by the standard: 1010001 + year + category 1 + sequence + Damm', new RegExp(`^1010001${y}1\\d{6}$`).test(acc.uid || ''),
      acc.uid || JSON.stringify(acc));
    await nav.go(page, 'إدارة الأرقام');
    const t = await text(page);
    check('numbers screen shows the sequence capacity and the new number', t.includes('سعة التسلسل') && t.includes(`طالب المعيار ${RUN}`));
    await page.screenshot({ path: OUT + '/numbers.png', fullPage: true });
    // T13: a second record for the same person (readmission keeps the first)
    const row = page.locator('tr', { hasText: `طالب المعيار ${RUN}` }).first();
    await row.locator('[data-newrec]').click();
    await page.selectOption('#nrWhy', 'NEW_PROGRAM');   // a separate program (D5); readmission needs an ended record
    const [r2] = await Promise.all([page.waitForResponse((x) => x.url().includes('/functions/v1/sis-accounts'), { timeout: 30000 }),
      page.click('#nrSave')]);
    acc.second = await r2.json();
    check('T13 a second number for the same person is a separate account with its own temporary password (decision 11)',
      /^\d{18}$/.test(acc.second.full_number || '') && acc.second.full_number !== acc.uid && acc.second.person_id !== acc.person_id
      && (acc.second.temporary_password || '').length >= 12, JSON.stringify(acc.second).slice(0, 120));
    await settle(page);
    check('both records of the person are listed', (await page.locator('tr', { hasText: `طالب المعيار ${RUN}` }).count()) === 2);
    await nav.go(page, 'سجل التدقيق');
    check('the audit trail records the issued numbers', (await text(page)).includes('أرقام السجلات'));
    check('admin: no browser errors', errs.length === 0, errs.join(' | '));
    await ctx.close(); }

  // ---- T11 and sign-in by either record number ----
  const first = acc.uid.slice(7);
  const typo = first.slice(0, 9) + ((Number(first[9]) + 1) % 10) + first[10];
  { const ctx = await browser.newContext(); const page = await ctx.newPage();
    await page.goto(`${BASE}/${SLUG}`); await page.waitForSelector('#uid');
    await page.fill('#uid', typo); await page.fill('#pw', 'whatever-1'); await page.click('#loginForm button[type=submit]');
    check('T11 a mistyped record number is stopped by the check digit', (await page.textContent('#loginMsg')).includes('غير صالح'));
    await ctx.close(); }
  const pw = 'Sis-' + Math.random().toString(36).slice(2, 12) + 'Q7';
  { const { ctx, page } = await openAt(`/${SLUG}`, first, acc.temporary_password);
    await page.fill('#pw1', pw); await page.fill('#pw2', pw); await page.click('#pwForm button[type=submit]');
    await page.waitForSelector('#sidebar .nav-item', { state: 'attached', timeout: 25000 }); await nav.loaded(page);
    await nav.go(page, 'الملف الشخصي');
    const prof = await text(page);
    check('T13 the first account shows only its own number, not the second', prof.includes('أرقامي في المؤسسة')
      && !prof.includes(acc.second.record_number.slice(5, 10)));
    await ctx.close(); }
  { const { ctx, page } = await openAt(`/${SLUG}`, acc.second.full_number.slice(7), pw);
    check('the first account\'s password does NOT open the second number', !(await page.$('#sidebar .nav-item')) && !(await page.$('#pwForm')));
    await ctx.close(); }
  { const { ctx, page } = await openAt(`/${SLUG}`, acc.second.full_number.slice(7), acc.second.temporary_password);
    check('the second number opens its own account with its own temporary password', !!(await page.$('#pwForm')));
    await ctx.close(); }

  // ---- cancelling (admin only) and the human-resources role ----
  { const { ctx, page } = await openAt('/', ADMIN, PW.admin);
    await nav.go(page, 'إدارة الأرقام');
    const row = page.locator('tr', { hasText: acc.second.full_number.slice(7, 11) }).filter({ hasText: `طالب المعيار ${RUN}` }).first();
    await row.locator('[data-cancelrec]').click(); await row.locator('[data-cancelrec]').click(); await settle(page);
    check('the admin cancels a number (it stays listed as cancelled)', (await text(page)).includes('ملغى'));
    await nav.go(page, 'الكادر الإداري');
    await page.selectOption('#grantTeacher', TEACHER_ID); await page.selectOption('#grantRole', 'hr'); await page.click('#grantSave'); await settle(page);
    check('the admin grants the human-resources role', (await text(page)).includes('الموارد البشرية'));
    await ctx.close(); }
  { const { ctx, page } = await openAt('/', TEACHER, PW.teacher);
    const menu = await nav.menuText(page);
    check('a teacher with the HR role sees the numbers screen', menu.includes('الموارد البشرية') || menu.includes('إدارة الأرقام'));
    await ctx.close(); }
  { const { ctx, page } = await openAt('/', ADMIN, PW.admin);   // clean up: withdraw the role
    await nav.go(page, 'الكادر الإداري');
    const row = page.locator('tr', { hasText: 'د. سامر' });
    await row.locator('[data-staffoff]').click(); await row.locator('[data-staffoff]').click(); await settle(page);
    await ctx.close(); }

  await browser.close();
  console.log(results.join('\n'));
  console.log(results.every((r) => r.startsWith('PASS')) ? '\nALL PASSED' : '\nSOME FAILED');
})().catch((e) => { console.log(results.join('\n')); console.error('ERROR', e.message); process.exit(1); });
