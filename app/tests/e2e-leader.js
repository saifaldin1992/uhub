// End-to-end test of the dean and head of department panels (local app + STAGING database).
// Usage: node tests/e2e-leader.js <accounts.json> <screenshot-dir>
const { chromium } = require('playwright');
const nav = require('./nav');
const PW = require(require('path').resolve(process.argv[2]));
const OUT = process.argv[3] || '.';
const BASE = process.env.BASE || 'http://127.0.0.1:8787';
const ADMIN = '101000120263000012';
const TEACHER = '101000120262000018';
const STUDENT = '101000120261002012';
const DEPT = `قسم اختبار ${Date.now().toString(36)}`;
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
  const openFaculty = async (page) => { await nav.go(page, 'الكليات والأقسام'); await page.click('[data-openfac="22"]'); await nav.loaded(page); };

  // ---- the admin appoints the dean, creates a department with its head, and links people to it ----
  { const { ctx, page, errs } = await login(ADMIN, PW.admin);
    await openFaculty(page);
    await page.selectOption('#deanPick', { label: 'د. سامر (تجريبي)' });
    const rd = await act(page, '/rpc/admin_set_leader', '#deanSave');
    check('admin appoints the dean of the faculty', rd.status() < 300 && (await page.inputValue('#deanPick')) !== '');
    await page.fill('#ndName', DEPT);
    await act(page, '/rest/v1/departments', '#ndSave');
    const row = page.locator('tr', { has: page.locator(`input[value="${DEPT}"]`) });
    const deptId = await row.locator('[data-dhead]').getAttribute('data-dhead');
    await row.locator('[data-dhead]').selectOption({ label: 'د. سامر (تجريبي)' });
    const rh = await act(page, '/rpc/admin_set_leader', `[data-dsave="${deptId}"]`);
    check('admin adds a department and appoints its head', rh.status() < 300 && !!deptId);
    await page.screenshot({ path: OUT + '/admin-faculty.png', fullPage: true });

    await nav.go(page, 'الطلاب'); await page.fill('#sSearch', STUDENT); await nav.loaded(page); await page.click('#sList [data-openstudent]'); await nav.loaded(page);
    await page.selectOption('#stDept', deptId);
    const rs = await act(page, '/rest/v1/students', '#stSave');
    check('admin puts the student in the department', rs.status() < 300 && (await page.inputValue('#stDept')) === deptId);
    await nav.go(page, 'المقررات والجداول'); await page.fill('#cSearch', 'CS201'); await page.click('#cList [data-opencourse]'); await nav.loaded(page);
    await page.selectOption('#ciDept', deptId);
    const rc = await act(page, '/rest/v1/courses', '#ciSave');
    check('admin puts the course in the department', rc.status() < 300 && (await page.inputValue('#ciDept')) === deptId);
    check('admin: no browser errors', errs.length === 0, errs.join(' | '));
    await ctx.close(); }

  // ---- the teacher now leads the faculty and the department ----
  { const { ctx, page, errs } = await login(TEACHER, PW.teacher);
    const menu = await nav.menuText(page);
    check('the dean sees the leadership menu next to teaching', menu.includes('العمادة') && menu.includes('التدريس'));
    await nav.go(page, 'لوحة الكلية');
    const d = await text(page);
    check('faculty dashboard shows the faculty and its numbers', d.includes('عمادة كلية الهندسة') && d.includes('المعدل العام') && d.includes('يحتاج متابعة'));
    check('a leader of two posts can switch between them', !!(await page.$('#leadPick')));
    await page.screenshot({ path: OUT + '/dean-dashboard.png', fullPage: true });
    await nav.go(page, 'الطلاب');
    check('the dean sees the faculty students with results', (await text(page)).includes('أحمد علي') && (await text(page)).includes('الغياب'));
    await page.fill('#lsSearch', STUDENT); await page.click('[data-openlead]'); await nav.loaded(page);
    check('the dean opens a student record (read-only)', (await text(page)).includes('هياكل البيانات') && !(await page.$('[data-restrict]')));
    await nav.go(page, 'المدرّسون');
    check('the dean sees teachers and grading progress', (await text(page)).includes('علامات منشورة') && (await text(page)).includes('د. سامر'));
    await nav.go(page, 'المقررات');
    const ra = await act(page, '/rpc/leader_assign_teacher', '[data-lassign]');
    check('the dean assigns the course teacher', ra.status() < 300);
    await nav.go(page, 'الإعلانات');
    await page.fill('#laTitle', `إعلان العمادة ${DEPT}`); await page.fill('#laBody', 'نص'); await page.selectOption('#laAud', 'students');
    const rp = await act(page, '/rpc/leader_post_announcement', '#laSend');
    check('the dean posts an announcement to the faculty students', rp.status() < 300 && (await text(page)).includes(`إعلان العمادة ${DEPT}`));

    // switch to the department
    await nav.go(page, 'لوحة الكلية');
    await page.selectOption('#leadPick', '1'); await nav.loaded(page);
    check('switching shows the department dashboard', (await text(page)).includes(`رئاسة قسم ${DEPT}`) && (await nav.menuText(page)).includes('رئاسة القسم'));
    await nav.go(page, 'الطلاب');
    check('the head sees the department students', (await text(page)).includes('أحمد علي'));
    check('leader: no browser errors', errs.length === 0, errs.join(' | '));
    await ctx.close(); }

  { const { ctx, page } = await login(STUDENT, PW.student);
    check('the faculty student sees the dean announcement', (await text(page)).includes(`إعلان العمادة ${DEPT}`));
    await ctx.close(); }

  // ---- clean up: delete the announcement, remove the posts and the department ----
  { const { ctx, page } = await login(TEACHER, PW.teacher);
    await nav.go(page, 'الإعلانات');
    const row = page.locator('tr', { hasText: `إعلان العمادة ${DEPT}` });
    await row.locator('[data-ladel]').click();
    await Promise.all([waitFor(page, '/rpc/leader_delete_announcement'), row.locator('[data-ladel]').click()]);
    await ctx.close(); }
  { const { ctx, page } = await login(ADMIN, PW.admin);
    await nav.go(page, 'المقررات والجداول'); await page.fill('#cSearch', 'CS201'); await page.click('#cList [data-opencourse]'); await nav.loaded(page);
    await page.selectOption('#ciDept', ''); await act(page, '/rest/v1/courses', '#ciSave');
    await nav.go(page, 'الطلاب'); await page.fill('#sSearch', STUDENT); await nav.loaded(page); await page.click('#sList [data-openstudent]'); await nav.loaded(page);
    await page.selectOption('#stDept', ''); await act(page, '/rest/v1/students', '#stSave');
    await openFaculty(page);
    await page.selectOption('#deanPick', ''); await act(page, '/rpc/admin_set_leader', '#deanSave');
    const row = page.locator('tr', { has: page.locator(`input[value="${DEPT}"]`) });
    const id = await row.locator('[data-ddel]').getAttribute('data-ddel');
    await row.locator('[data-dhead]').selectOption(''); await act(page, '/rpc/admin_set_leader', `[data-dsave="${id}"]`);
    await page.click(`[data-ddel="${id}"]`);
    const rx = await act(page, '/rest/v1/departments', `[data-ddel="${id}"]`);
    check('admin removes the posts and deletes the department', rx.status() < 300 && !(await text(page)).includes(DEPT));
    await ctx.close(); }
  { const { ctx, page } = await login(TEACHER, PW.teacher);
    check('without the posts the teacher has no leadership menu', !(await nav.menuText(page)).includes('العمادة'));
    await ctx.close(); }

  await browser.close();
  console.log(results.join('\n'));
  console.log(results.every((r) => r.startsWith('PASS')) ? '\nALL PASSED' : '\nSOME FAILED');
})().catch((e) => { console.log(results.join('\n')); console.error('ERROR', e.message); process.exit(1); });
