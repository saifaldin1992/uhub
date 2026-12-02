// End-to-end test of the institution admin panel against the local app (npm run dev) and the STAGING database.
// Usage: node tests/e2e-admin.js <accounts.json> <screenshot-dir>
const { chromium } = require('playwright');
const nav = require('./nav');
const PW = require(require('path').resolve(process.argv[2]));
const OUT = process.argv[3] || '.';
const BASE = process.env.BASE || 'http://127.0.0.1:8787';
const ADMIN = '101000120263000012';
const RUN = Date.now().toString(36);
const FAC = String(90 + Math.floor(Math.random() * 10));
const COURSE = `T${RUN.slice(-5).toUpperCase()}`;
const results = [];
const check = (name, ok, extra = '') => results.push(`${ok ? 'PASS' : 'FAIL'}  ${name}${extra ? '  — ' + extra : ''}`);

(async () => {
  const proxy = process.env.HTTPS_PROXY ? { server: process.env.HTTPS_PROXY, bypass: '127.0.0.1,localhost' } : undefined;
  const browser = await chromium.launch({ proxy });
  const text = async (page) => (await page.textContent('main')).replace(/\s+/g, ' ');
  const waitFor = (page, part) => page.waitForResponse((r) => r.url().includes(part) && r.request().method() !== 'OPTIONS', { timeout: 30000 });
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
  // after a save the screen re-renders: give it a moment to start, then wait until it has finished loading
  const act = async (page, part, click) => {
    const [r] = await Promise.all([waitFor(page, part), page.click(click)]);
    await page.waitForTimeout(400); await nav.loaded(page);
    return r;
  };

  let newStudent;
  { const { ctx, page, errs } = await login(ADMIN, PW.admin);
    const t = await text(page);
    check('admin lands on the institution dashboard', t.includes('طلاب مستمرون') && t.includes('اشتراك مؤسستك'));
    const menu = await nav.menuText(page);
    check('admin menu has the institution sections and no owner sections', menu.includes('الطلاب') && menu.includes('المقررات والجداول')
      && menu.includes('الإعلانات') && !menu.includes('لوحة المالك'));
    await page.screenshot({ path: OUT + '/e2e-admin-dashboard.png', fullPage: true });

    // faculties
    await nav.go(page, 'الكليات والأقسام');
    await page.fill('#nfCode', FAC); await page.fill('#nfName', `كلية اختبار ${RUN}`);
    await act(page, '/rest/v1/faculties', '#nfSave');
    check('admin adds a faculty', (await page.inputValue(`[data-facname="${FAC}"]`).catch(() => '')) === `كلية اختبار ${RUN}`);

    // create a student account
    await nav.go(page, 'الطلاب');
    await page.fill('#nsName', `طالب اختبار ${RUN}`); await page.selectOption('#nsFac', '22'); await page.fill('#nsLevel', '2');
    const rc = await (async () => { const [r] = await Promise.all([waitFor(page, '/functions/v1/sis-accounts'), page.click('#nsSave')]); return r; })();
    newStudent = await rc.json().catch(() => ({}));
    await page.waitForSelector('#tmpPw', { timeout: 15000 }).catch(() => {});
    check('admin creates a student account with a unified number', rc.status() === 200 && /^1010001\d{4}1\d{6}$/.test(newStudent.uid || '')
      && (await page.textContent('#accountResult')).includes(newStudent.temporary_password || '###'), `HTTP ${rc.status()} ${newStudent.error || ''}`);

    // search and open the student's file
    await nav.go(page, 'الطلاب');
    await page.fill('#sSearch', newStudent.uid || 'x'); await nav.loaded(page);
    check('search finds the new student by number', (await page.$$('#sList [data-openstudent]')).length === 1);
    await page.click('#sList [data-openstudent]'); await nav.loaded(page);
    check('student file opens with study data and record', (await text(page)).includes('البيانات الدراسية') && (await text(page)).includes('الحضور والغياب'));
    await page.fill('#stLevel', '3');
    const ru = await act(page, '/rest/v1/students', '#stSave');
    check('admin updates the study data', ru.status() < 300 && (await page.inputValue('#stLevel')) === '3');
    await page.fill('#pPhone', '07801234567');
    const rp = await act(page, '/rpc/admin_update_person', '#pSave');
    check('admin edits personal data', rp.status() < 300 && (await page.inputValue('#pPhone')) === '07801234567');
    await page.fill('#capReason', 'اختبار إيقاف خدمة');
    const rcap = await act(page, '/rpc/set_capability_denial', '[data-capset="view_grades|1"]');
    check('admin stops one service for the student', rcap.status() < 300 && !!(await page.$('[data-capset="view_grades|0"]')));
    await page.fill('#secWhy-p', 'نسي كلمة المرور'); await page.check('#secId-p');
    const [rr] = await Promise.all([waitFor(page, '/functions/v1/institution-accounts'), page.click('[data-secpw="p"]')]);
    const reset = await rr.json().catch(() => ({}));
    await page.waitForSelector('#tmpPw', { timeout: 15000 }).catch(() => {});
    check('admin resets the student password', rr.status() === 200 && (reset.temporary_password || '').length >= 12);
    if (reset.temporary_password) newStudent.temporary_password = reset.temporary_password;

    // teacher account and permissions
    await nav.go(page, 'المدرّسون');
    await page.fill('#ntName', `مدرّس اختبار ${RUN}`); await page.selectOption('#ntFac', '22');
    const [rt] = await Promise.all([waitFor(page, '/functions/v1/sis-accounts'), page.click('#ntSave')]);
    const teacher = await rt.json().catch(() => ({}));
    check('admin creates a teacher account (staff number)', rt.status() === 200 && /^1010001\d{4}2\d{6}$/.test(teacher.uid || ''), `HTTP ${rt.status()}`);
    await nav.go(page, 'المدرّسون');
    await page.fill('#tSearch', teacher.uid || 'x'); await nav.loaded(page); await page.click('#tList [data-openteacher]'); await nav.loaded(page);
    await page.check('[data-perm="exams"]');
    const rperm = await act(page, '/rest/v1/teachers', '#permSave');
    check('admin raises a teacher permission', rperm.status() < 300 && (await page.isChecked('[data-perm="exams"]')));

    // course with timetable, exam and enrollment
    await nav.go(page, 'المقررات والجداول');
    await page.fill('#ncCode', COURSE); await page.fill('#ncName', `مقرر اختبار ${RUN}`); await page.selectOption('#ncFac', '22');
    await act(page, '/rest/v1/courses', '#ncSave');
    await page.waitForSelector('#mAdd', { timeout: 15000 }).catch(() => {});
    check('admin creates a course and opens its page', !!(await page.$('#mAdd')));
    await page.selectOption('#mDay', '1'); await page.fill('#mRoom', 'قاعة 7');
    await act(page, '/rest/v1/class_meetings', '#mAdd');
    await page.fill('#xRoom', 'قاعة الامتحان');
    await act(page, '/rest/v1/exams', '#xAdd');
    check('admin adds a class meeting and an exam', (await text(page)).includes('قاعة 7') && (await text(page)).includes('قاعة الامتحان'));
    await page.fill('#eUid', newStudent.uid || '');
    await act(page, '/rest/v1/enrollments', '#eAdd');
    check('admin enrolls the student by unified number', (await text(page)).includes(`طالب اختبار ${RUN}`));

    // announcement for students only
    await nav.go(page, 'الإعلانات');
    await page.fill('#anTitle', `إعلان للطلاب ${RUN}`); await page.fill('#anBody', 'نص الإعلان'); await page.selectOption('#anAud', 'students');
    const ra = await act(page, '/rpc/admin_post_announcement', '#anSend');
    check('admin posts an announcement to students', ra.status() < 300 && (await text(page)).includes(`إعلان للطلاب ${RUN}`));

    // institution log
    await nav.go(page, 'سجل المؤسسة');
    const log = await text(page);
    check('institution log records account creation and profile views', log.includes('إنشاء حساب') && log.includes('اطلاع على ملف طالب'));
    check('admin panel: no browser errors', errs.length === 0, errs.join(' | '));
    await ctx.close(); }

  // the new student must change the password, then sees the announcement and the timetable
  if (newStudent?.temporary_password) {
    const ctx = await browser.newContext({ ignoreHTTPSErrors: true });
    const page = await ctx.newPage();
    await page.goto(BASE); await page.waitForSelector('#uid');
    await page.fill('#uid', newStudent.uid); await page.fill('#pw', newStudent.temporary_password); await page.click('#loginForm button[type=submit]');
    await page.waitForSelector('#pwForm', { timeout: 20000 }).catch(() => {});
    check('new student must change the password first', !!(await page.$('#pwForm')));
    const pw = 'Std-' + Math.random().toString(36).slice(2, 12) + 'X9';
    await page.fill('#pw1', pw); await page.fill('#pw2', pw); await page.click('#pwForm button[type=submit]');
    await page.waitForSelector('#sidebar .nav-item', { state: 'attached', timeout: 20000 }).catch(() => {});
    await nav.loaded(page);
    check('student sees the students-only announcement', (await text(page)).includes(`إعلان للطلاب ${RUN}`));
    await nav.go(page, 'الجدول');
    check('student sees the new course in the timetable', (await text(page)).includes(`مقرر اختبار ${RUN}`));
    await ctx.close();
  }

  { const { ctx, page } = await login('101000120262000018', PW.teacher);
    check('teacher does not see the students-only announcement', !(await text(page)).includes(`إعلان للطلاب ${RUN}`));
    await ctx.close(); }

  { const { ctx, page } = await login(PW.owner_uid, PW.owner);
    await nav.go(page, 'سجل المنصة');
    const t = await text(page);
    check('platform owner does not see institution-internal events', !t.includes('إنشاء حساب') && !t.includes('اطلاع على ملف طالب'));
    await ctx.close(); }

  // clean up what can be removed from the panel (accounts stay: only the platform can delete people)
  { const { ctx, page } = await login(ADMIN, PW.admin);
    await nav.go(page, 'الإعلانات');
    const row = page.locator('tr', { hasText: `إعلان للطلاب ${RUN}` });
    await row.locator('[data-andel]').click();
    const [rd] = await Promise.all([waitFor(page, '/rpc/admin_delete_announcement'), row.locator('[data-andel]').click()]);
    check('admin deletes the announcement after confirming', rd.status() < 300);
    await nav.go(page, 'المقررات والجداول');
    await page.fill('#cSearch', COURSE); await page.click('#cList [data-opencourse]'); await nav.loaded(page);
    await page.click('#ciDelete');
    const [rdc] = await Promise.all([waitFor(page, '/rest/v1/courses'), page.click('#ciDelete')]);
    await page.waitForTimeout(500);
    check('a course with student records is not deleted (0049): the records stay and the reason is shown',
      rdc.status() >= 400 && (await page.textContent('main')).includes('للمقرر سجلات طلاب'));
    // the course stays (it has records): go on from the course page
    await nav.go(page, 'الكليات والأقسام');
    await page.click(`[data-facdel="${FAC}"]`);
    const [rf] = await Promise.all([waitFor(page, '/rest/v1/faculties'), page.click(`[data-facdel="${FAC}"]`)]);
    check('admin deletes an empty faculty', rf.status() < 300);
    await ctx.close(); }

  await browser.close();
  console.log(results.join('\n'));
  console.log(results.every((r) => r.startsWith('PASS')) ? '\nALL PASSED' : '\nSOME FAILED');
})().catch((e) => { console.log(results.join('\n')); console.error('ERROR', e.message); process.exit(1); });
