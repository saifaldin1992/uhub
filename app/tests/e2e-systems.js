// End-to-end test of study systems, academic terms and moving people between teaching and administration.
// Usage: node tests/e2e-systems.js <accounts.json> <screenshot-dir>
const { chromium } = require('playwright');
const nav = require('./nav');
const PW = require(require('path').resolve(process.argv[2]));
const OUT = process.argv[3] || '.';
const BASE = process.env.BASE || 'http://127.0.0.1:8787';
const ADMIN = '101000120263000012';
const STUDENT = '101000120261002012';
const RUN = Date.now().toString(36);
const TERM = `t-${RUN}`;
const results = [];
const check = (name, ok, extra = '') => results.push(`${ok ? 'PASS' : 'FAIL'}  ${name}${extra ? '  — ' + extra : ''}`);

(async () => {
  const proxy = process.env.HTTPS_PROXY ? { server: process.env.HTTPS_PROXY, bypass: '127.0.0.1,localhost' } : undefined;
  const browser = await chromium.launch({ proxy });
  const text = async (page) => (await page.textContent('main')).replace(/\s+/g, ' ');
  const waitFor = (page, part) => page.waitForResponse((r) => r.url().includes(part) && r.request().method() !== 'OPTIONS', { timeout: 30000 });
  const act = async (page, part, click) => {
    const [r] = await Promise.all([waitFor(page, part), page.click(click)]);
    await page.waitForTimeout(400); await nav.loaded(page);
    return r;
  };
  async function login(uid, pw) {
    const ctx = await browser.newContext({ ignoreHTTPSErrors: true, viewport: { width: 1280, height: 900 } });
    const page = await ctx.newPage();
    const errs = []; page.on('pageerror', (e) => errs.push(e.message));
    await page.goto(BASE); await page.waitForSelector('#uid', { timeout: 20000 });
    await page.fill('#uid', uid); await page.fill('#pw', pw); await page.click('#loginForm button[type=submit]');
    await page.waitForFunction(() => !document.querySelector('#loginForm'), null, { timeout: 20000 });
    await nav.loaded(page);
    return { ctx, page, errs };
  }

  // ---- study system and terms ----
  { const { ctx, page, errs } = await login(ADMIN, PW.admin);
    await nav.go(page, 'النظام الدراسي والفترات');
    check('the study system screen shows the institution system', (await text(page)).includes('نظام المؤسسة'));
    await page.fill('#ntCode', TERM); await page.fill('#ntName', `فترة اختبار ${RUN}`);
    await act(page, '/rest/v1/academic_terms', '#ntSave');
    const row = page.locator('tr', { hasText: TERM });
    await Promise.all([waitFor(page, '/rpc/set_current_term'), row.locator('[data-termcur]').click()]);
    await page.waitForTimeout(400); await nav.loaded(page);
    check('admin adds a term and makes it current', (await page.locator('tr', { hasText: TERM }).textContent()).includes('الحالية'));
    await page.selectOption('[data-facsys="22"]', 'credit');
    const rs = await act(page, '/rpc/admin_set_study_system', '[data-facsyssave="22"]');
    check('admin sets a faculty to the credit-hours system', rs.status() < 300 && (await page.inputValue('[data-facsys="22"]')) === 'credit');
    await page.screenshot({ path: OUT + '/study-system.png', fullPage: true });
    await nav.go(page, 'المقررات والجداول'); await page.fill('#cSearch', 'CS201'); await page.click('#cList [data-opencourse]'); await nav.loaded(page);
    check('enrolment picks the current term by default', (await page.inputValue('#eSem')) === TERM);
    check('admin systems: no browser errors', errs.length === 0, errs.join(' | '));
    await ctx.close(); }

  { const { ctx, page } = await login(STUDENT, PW.student);
    check('credit system: the student home shows a GPA out of 4', (await text(page)).includes('المعدل من 4'));
    await nav.go(page, 'النتائج والسجل الأكاديمي');
    const t = await text(page);
    check('credit system: the transcript shows GPA and earned credits', t.includes('من 4') && t.includes('الوحدات المنجزة') && t.includes('مقررات (ساعات معتمدة)'));
    await ctx.close(); }

  // ---- moving a person between administration and teaching (same number) ----
  let emp;
  { const { ctx, page, errs } = await login(ADMIN, PW.admin);
    await nav.go(page, 'الكادر الإداري');
    await page.fill('#nsfName', `موظف للنقل ${RUN}`);
    const [rc] = await Promise.all([waitFor(page, '/functions/v1/sis-accounts'), page.click('#nsfSave')]);
    emp = await rc.json().catch(() => ({}));
    await page.waitForTimeout(600); await nav.loaded(page);
    const row = page.locator('tr', { hasText: `موظف للنقل ${RUN}` });
    await row.locator('[data-posfac]').selectOption('22');
    await Promise.all([waitFor(page, '/rpc/admin_change_position'), row.locator('[data-toteach]').click()]);
    await page.waitForSelector('#toStaff', { timeout: 20000 }).catch(() => {}); await nav.loaded(page);
    const tpage = await text(page);
    check('admin moves an employee to teaching and the number stays', tpage.includes('صلاحيات المدرّس') && tpage.replace(/\s/g, '').includes((emp.uid || '###').slice(7)));
    await page.click('#toStaff');
    const rb = await act(page, '/rpc/admin_change_position', '#toStaff');
    const back = await text(page);
    check('admin moves the teacher back to administration (same number)', rb.status() < 300 && back.includes(`موظف للنقل ${RUN}`)
      && back.replace(/\s/g, '').includes((emp.uid || '###').slice(7)));
    await nav.go(page, 'المدرّسون'); await page.fill('#tSearch', '101000120262000018'); await nav.loaded(page); await page.click('#tList [data-openteacher]'); await nav.loaded(page);
    check('a teacher with courses cannot be moved before reassigning them', await page.isDisabled('#toStaff'));
    await nav.go(page, 'سجل المؤسسة');
    check('position changes are in the institution log', (await text(page)).includes('staff.position_changed') || (await text(page)).includes('تغيير الموقع الوظيفي'));
    check('admin positions: no browser errors', errs.length === 0, errs.join(' | '));

    // clean up: withdraw the employee's role, restore the faculty system, delete the term
    await nav.go(page, 'الكادر الإداري');
    const r2 = page.locator('tr', { hasText: `موظف للنقل ${RUN}` });
    await r2.locator('[data-staffoff]').click();
    await Promise.all([waitFor(page, '/rpc/admin_set_staff_role'), r2.locator('[data-staffoff]').click()]);
    await page.waitForTimeout(600); await nav.loaded(page);   // let the staff list re-render before leaving it
    await nav.go(page, 'النظام الدراسي والفترات');
    await page.selectOption('[data-facsys="22"]', '');
    await act(page, '/rpc/admin_set_study_system', '[data-facsyssave="22"]');
    const tr = page.locator('tr', { hasText: TERM });
    await tr.locator('[data-termdel]').click();
    await Promise.all([waitFor(page, '/rest/v1/academic_terms'), tr.locator('[data-termdel]').click()]);
    await page.waitForTimeout(400); await nav.loaded(page);
    check('clean-up: faculty back to the institution system, term deleted',
      (await page.inputValue('[data-facsys="22"]')) === '' && !(await text(page)).includes(TERM));
    await ctx.close(); }

  await browser.close();
  console.log(results.join('\n'));
  console.log(results.every((r) => r.startsWith('PASS')) ? '\nALL PASSED' : '\nSOME FAILED');
})().catch((e) => { console.log(results.join('\n')); console.error('ERROR', e.message); process.exit(1); });
