// End-to-end test of the student / teacher experience: calendar, assignments, course announcements,
// role-based notifications, printing and phone cards. Local app + STAGING database.
// Usage: node tests/e2e-experience.js <accounts.json> <screenshot-dir>
const { chromium } = require('playwright');
const nav = require('./nav');
const PW = require(require('path').resolve(process.argv[2]));
const OUT = process.argv[3] || '.';
const BASE = process.env.BASE || 'http://127.0.0.1:8787';
const ADMIN = '101000120263000012';
const TEACHER = '101000120262000018';
const STUDENT = '101000120261002012';
const RUN = Date.now().toString(36);
const soon = (days) => new Date(Date.now() + days * 86400000).toISOString().slice(0, 10);
const COURSE = 'f5e83e52-8de5-4923-8d05-b63c531fc019';   // «هياكل البيانات»: taught by the test teacher, the test student enrolled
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

  // the administration adds a calendar event
  { const { ctx, page, errs } = await login(ADMIN, PW.admin);
    await nav.go(page, 'التقويم الأكاديمي');
    await page.fill('#evTitle', `امتحانات ${RUN}`); await page.selectOption('#evKind', 'exams');
    await page.fill('#evStart', soon(5)); await page.fill('#evEnd', soon(12));
    const r = await act(page, '/rest/v1/calendar_events', '#evAdd');
    check('admin adds a calendar event', r.status() < 300 && (await text(page)).includes(`امتحانات ${RUN}`));
    check('calendar: no browser errors', errs.length === 0, errs.join(' | '));
    await ctx.close(); }

  // the teacher adds an assignment and a course announcement, and publishes a grade
  { const { ctx, page, errs } = await login(TEACHER, PW.teacher);
    check('teacher home shows the calendar event', (await text(page)).includes(`امتحانات ${RUN}`));
    await nav.go(page, 'مقرراتي'); await page.click(`[data-opentcourse="${COURSE}"]`); await nav.loaded(page);   // the student's course
    check('the workspace shows the attendance summary for the whole period', (await text(page)).includes('سجل الحضور طوال الفترة'));
    await page.fill('#asTitle', `واجب ${RUN}`); await page.fill('#asDesc', 'حل التمارين 1-5');
    await page.$eval('#asDue', (el, v) => { el.value = v; }, `${soon(2)}T12:00`);
    const ra = await act(page, '/rest/v1/assignments', '#asAdd');
    check('teacher adds an assignment', ra.status() < 300 && (await text(page)).includes(`واجب ${RUN}`));
    await page.fill('#caTitle', `إعلان المقرر ${RUN}`); await page.fill('#caBody', 'المحاضرة القادمة في القاعة 3');
    const rc = await act(page, '/rpc/teacher_post_course_announcement', '#caSend');
    check('teacher posts a course announcement', rc.status() < 300 && (await text(page)).includes(`إعلان المقرر ${RUN}`));
    await page.fill('[data-score]', String(60 + Math.floor(Math.random() * 39)));
    await Promise.all([waitFor(page, '/rest/v1/grades'), page.click('#gradesPublish')]);
    check('teacher: no browser errors', errs.length === 0, errs.join(' | '));
    await ctx.close(); }

  // the student sees everything, on a phone
  { const { ctx, page, errs } = await login(STUDENT, PW.student, { width: 390, height: 844 });
    const t = await text(page);
    check('student home shows the assignment, the event and the course announcement',
      t.includes(`واجب ${RUN}`) && t.includes(`امتحانات ${RUN}`) && t.includes(`إعلان المقرر ${RUN}`));
    await page.click('#bellBtn'); await page.waitForSelector('#bellPanel:not([hidden])');
    const bell = (await page.textContent('#bellPanel')).replace(/\s+/g, ' ');
    check('the bell tells the student about the new grade and the assignment due soon', bell.includes('نُشرت علامتك') && bell.includes(`واجب قريب: واجب ${RUN}`));
    await page.screenshot({ path: OUT + '/student-bell.png' });
    await page.click('#bellBtn');
    await nav.go(page, 'النتائج والسجل الأكاديمي');
    check('the transcript can be printed', !!(await page.$('[data-print]')));
    check('tables turn into labelled cards on a phone', await page.$$eval('table.stack td[data-label]', (tds) => tds.length > 0));
    await page.screenshot({ path: OUT + '/student-transcript-phone.png', fullPage: true });
    check('student: no browser errors', errs.length === 0, errs.join(' | '));
    await ctx.close(); }

  // clean up
  { const { ctx, page } = await login(TEACHER, PW.teacher);
    await nav.go(page, 'مقرراتي'); await page.click(`[data-opentcourse="${COURSE}"]`); await nav.loaded(page);   // the student's course
    await act(page, '/rest/v1/assignments', `tr:has-text("واجب ${RUN}") [data-asdel]`);
    await act(page, '/rpc/teacher_delete_course_announcement', `tr:has-text("إعلان المقرر ${RUN}") [data-cadel]`);
    await ctx.close(); }
  { const { ctx, page } = await login(ADMIN, PW.admin);
    await nav.go(page, 'التقويم الأكاديمي');
    const row = `tr:has-text("امتحانات ${RUN}") [data-evdel]`;
    await page.click(row);
    const r = await act(page, '/rest/v1/calendar_events', row);
    check('clean-up done', r.status() < 300 && !(await text(page)).includes(`امتحانات ${RUN}`));
    await ctx.close(); }

  await browser.close();
  console.log(results.join('\n'));
  console.log(results.every((r) => r.startsWith('PASS')) ? '\nALL PASSED' : '\nSOME FAILED');
})().catch((e) => { console.log(results.join('\n')); console.error('ERROR', e.message); process.exit(1); });
