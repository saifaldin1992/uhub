// End-to-end test of the teaching staff and administrative staff panels (local app + STAGING database).
// Usage: node tests/e2e-staff.js <accounts.json> <screenshot-dir>
const { chromium } = require('playwright');
const nav = require('./nav');
const PW = require(require('path').resolve(process.argv[2]));
const OUT = process.argv[3] || '.';
const BASE = process.env.BASE || 'http://127.0.0.1:8787';
const ADMIN = '101000120263000012';
const TEACHER = '101000120262000018';
const RUN = Date.now().toString(36);
const results = [];
const check = (name, ok, extra = '') => results.push(`${ok ? 'PASS' : 'FAIL'}  ${name}${extra ? '  — ' + extra : ''}`);

(async () => {
  const proxy = process.env.HTTPS_PROXY ? { server: process.env.HTTPS_PROXY, bypass: '127.0.0.1,localhost' } : undefined;
  const browser = await chromium.launch({ proxy });
  const text = async (page) => (await page.textContent('main')).replace(/\s+/g, ' ');
  const waitFor = (page, part) => page.waitForResponse((r) => r.url().includes(part) && r.request().method() !== 'OPTIONS', { timeout: 30000 });
  async function login(uid, pw, viewport = { width: 1280, height: 900 }) {
    const ctx = await browser.newContext({ ignoreHTTPSErrors: true, viewport });
    const page = await ctx.newPage();
    const errs = []; page.on('pageerror', (e) => errs.push(e.message));
    await page.goto(BASE); await page.waitForSelector('#uid', { timeout: 20000 });
    await page.fill('#uid', uid); await page.fill('#pw', pw); await page.click('#loginForm button[type=submit]');
    await page.waitForFunction(() => !document.querySelector('#loginForm'), null, { timeout: 20000 });
    await nav.loaded(page);
    return { ctx, page, errs };
  }

  // ---- teaching staff ----
  { const { ctx, page, errs } = await login(TEACHER, PW.teacher, { width: 390, height: 844 });
    const t = await text(page);
    check('teacher lands on the teacher dashboard', t.includes('أهلاً') && t.includes('صلاحياتك') && t.includes('علامات غير منشورة'));
    await page.screenshot({ path: OUT + '/teacher-mobile-home.png', fullPage: true });
    await nav.go(page, 'مقرراتي');
    check('teacher course cards show students and grading progress', (await text(page)).includes('العلامات المنشورة'));
    await page.click('[data-opentcourse]'); await nav.loaded(page);
    const w = await text(page);
    check('course workspace shows the attendance sheet and the grade book', w.includes('الحضور') && w.includes('معدل الشعبة'));
    await page.screenshot({ path: OUT + '/teacher-mobile-course.png', fullPage: true });
    check('teacher: no browser errors', errs.length === 0, errs.join(' | '));
    await ctx.close(); }

  // ---- administrative staff: the admin creates an employee and grants the role to the teacher ----
  let employee;
  { const { ctx, page, errs } = await login(ADMIN, PW.admin);
    await nav.go(page, 'الكادر الإداري');
    await page.fill('#nsfName', `موظف تسجيل ${RUN}`);
    const [rc] = await Promise.all([waitFor(page, '/functions/v1/sis-accounts'), page.click('#nsfSave')]);
    employee = await rc.json().catch(() => ({}));
    await page.waitForSelector('#tmpPw', { timeout: 20000 }).catch(() => {});
    check('admin creates an administrative employee (staff number)', rc.status() === 200 && /^1010001\d{4}3\d{6}$/.test(employee.uid || ''),
      `HTTP ${rc.status()} ${employee.error || ''}`);
    check('the employee is listed with the registration role', (await text(page)).includes(`موظف تسجيل ${RUN}`) && (await text(page)).includes('التسجيل وشؤون الطلبة'));
    await page.selectOption('#grantTeacher', { label: 'د. سامر (تجريبي)' }).catch(() => {});
    const [rg] = await Promise.all([waitFor(page, '/rpc/admin_set_staff_role'), page.click('#grantSave')]);
    await nav.loaded(page);
    check('admin grants the registration role to a teacher', rg.status() < 300 && (await text(page)).includes('مدرّس أيضاً'));
    check('admin staff screen: no browser errors', errs.length === 0, errs.join(' | '));
    await ctx.close(); }

  // the new employee: forced password change, then the office screens with limited powers
  if (employee?.temporary_password) {
    const ctx = await browser.newContext({ ignoreHTTPSErrors: true, viewport: { width: 1280, height: 900 } });
    const page = await ctx.newPage();
    const errs = []; page.on('pageerror', (e) => errs.push(e.message));
    await page.goto(BASE); await page.waitForSelector('#uid');
    await page.fill('#uid', employee.uid); await page.fill('#pw', employee.temporary_password); await page.click('#loginForm button[type=submit]');
    await page.waitForSelector('#pwForm', { timeout: 20000 }).catch(() => {});
    check('employee must change the password first', !!(await page.$('#pwForm')));
    const pw = 'Emp-' + Math.random().toString(36).slice(2, 12) + 'X9';
    await page.fill('#pw1', pw); await page.fill('#pw2', pw); await page.click('#pwForm button[type=submit]');
    await page.waitForSelector('#sidebar .nav-item', { state: 'attached', timeout: 20000 }); await nav.loaded(page);
    check('employee lands on the office dashboard', (await text(page)).includes('التسجيل وشؤون الطلبة') && (await text(page)).includes('مهامك'));
    const menu = await nav.menuText(page);
    check('employee menu has the office screens only', menu.includes('الشؤون الإدارية') && !menu.includes('الكادر الإداري')
      && !menu.includes('سجل المؤسسة') && !menu.includes('الاعتراضات'));
    await nav.go(page, 'الطلاب');
    check('employee sees students but cannot create accounts', (await text(page)).includes('أحمد علي') && !(await page.$('#nsSave')));
    await page.fill('#sSearch', '101000120261002012'); await nav.loaded(page); await page.click('#sList [data-openstudent]'); await nav.loaded(page);
    check('employee opens a student file without restriction or password powers',
      (await text(page)).includes('البيانات الدراسية') && !(await page.$('[data-restrict]')) && !(await page.$('[data-secpw]')));
    await nav.go(page, 'المقررات والجداول');
    await page.click('#cList [data-opencourse]'); await nav.loaded(page);
    check('employee manages the course timetable', !!(await page.$('#mAdd')) && !!(await page.$('#eAdd')));
    await nav.go(page, 'الكليات والأقسام');
    check('faculties are read-only for the employee', (await text(page)).includes('كلية الهندسة') && !(await page.$('#nfSave')));
    check('employee: no browser errors', errs.length === 0, errs.join(' | '));
    await ctx.close();
  }

  // the teacher who also holds the role sees both sets of screens; then the admin withdraws the role
  { const { ctx, page } = await login(TEACHER, PW.teacher);
    const menu = await nav.menuText(page);
    check('teacher with the role sees teaching and office screens', menu.includes('التدريس') && menu.includes('الشؤون الإدارية'));
    await ctx.close(); }
  { const { ctx, page } = await login(ADMIN, PW.admin);
    await nav.go(page, 'الكادر الإداري');
    for (const name of ['د. سامر (تجريبي)', `موظف تسجيل ${RUN}`]) {
      const row = page.locator('tr', { hasText: name });
      await row.locator('[data-staffoff]').click();
      await Promise.all([waitFor(page, '/rpc/admin_set_staff_role'), row.locator('[data-staffoff]').click()]);
      await page.waitForTimeout(400); await nav.loaded(page);
    }
    check('admin withdraws the role from both', !(await text(page)).includes('مدرّس أيضاً') && !(await text(page)).includes(`موظف تسجيل ${RUN}`));
    await ctx.close(); }
  { const { ctx, page } = await login(TEACHER, PW.teacher);
    check('teacher no longer sees office screens', !(await nav.menuText(page)).includes('الشؤون الإدارية'));
    await ctx.close(); }

  await browser.close();
  console.log(results.join('\n'));
  console.log(results.every((r) => r.startsWith('PASS')) ? '\nALL PASSED' : '\nSOME FAILED');
})().catch((e) => { console.log(results.join('\n')); console.error('ERROR', e.message); process.exit(1); });
