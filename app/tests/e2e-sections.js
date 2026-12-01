// The section per course (migration 0061): the admin enrols a second student in section «أ» of a course and moves the test
// student to section «ب» of the same course; the teacher picks a section and sees only its students; the student sees his
// section of that course. The enrolment and the section are restored at the end.
// Local app + STAGING database. Usage: node tests/e2e-sections.js <accounts.json> <dir>
const { chromium } = require('playwright');
const nav = require('./nav');
const PW = require(require('path').resolve(process.argv[2]));
const BASE = process.env.BASE || 'http://127.0.0.1:8787';
const ADMIN = '101000120263000012';
const TEACHER = '101000120262000018';
const STUDENT = '101000120261002012';
const OTHER = '101000120261002020';
const OTHER_NO = OTHER.slice(-11);   // the course page shows the 11-digit university number
const STUDENT_ID = 'e6ccdf88-40ef-42ef-b565-a3d7116ff0ec';
const COURSE = 'f5e83e52-8de5-4923-8d05-b63c531fc019';   // «هياكل البيانات», taught by the test teacher
const results = [];
const check = (name, ok, extra = '') => results.push(`${ok ? 'PASS' : 'FAIL'}  ${name}${extra ? '  — ' + extra : ''}`);

(async () => {
  const proxy = process.env.HTTPS_PROXY ? { server: process.env.HTTPS_PROXY, bypass: '127.0.0.1,localhost' } : undefined;
  const browser = await chromium.launch({ proxy });
  const open = async (uid, pw) => {
    const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 } });
    const page = await ctx.newPage(); const errs = []; page.on('pageerror', (e) => errs.push(e.message));
    await page.goto(BASE); await page.waitForSelector('#uid');
    await page.fill('#uid', uid); await page.fill('#pw', pw); await page.click('#loginForm button[type=submit]');
    await page.waitForSelector('#sidebar .nav-item', { state: 'attached', timeout: 25000 }); await nav.loaded(page);
    return { ctx, page, errs };
  };
  const go = async (p, view, id, sel) => {
    await p.evaluate(async ([v, i]) => (await import('/js/app/router.js')).navigate(v, i), [view, id]);
    await p.waitForSelector(sel, { timeout: 25000 }); await p.waitForTimeout(500); await nav.loaded(p);
  };
  const text = async (p) => (await p.textContent('main')).replace(/\s+/g, ' ');
  const flat = async (p) => (await p.textContent('main')).replace(/\s+/g, '');   // numbers are shown in groups
  const secInput = (p) => p.locator(`[data-esec^="${STUDENT_ID}|"]`);

  // ---- the admin: a second student in section أ, the test student moved to section ب ----
  const a = await open(ADMIN, PW.admin);
  await go(a.page, 'course', COURSE, '#eAdd');
  if (!(await flat(a.page)).includes(OTHER_NO)) {
    await a.page.fill('#eUid', OTHER); await a.page.fill('#eSec', 'أ'); await a.page.click('#eAdd');
    await a.page.waitForTimeout(1500); await nav.loaded(a.page);
  }
  check('a student is enrolled in a chosen section of this course', (await text(a.page)).includes('أ: 1'));
  await secInput(a.page).fill('ب'); await secInput(a.page).dispatchEvent('change'); await a.page.waitForTimeout(1500);
  check('the office moves a student to another section of this course', (await a.page.textContent('#courseMsg')).includes('حُفظت الشعبة'));
  await go(a.page, 'course', COURSE, '#eAdd');
  check('the section is kept', (await secInput(a.page).inputValue()) === 'ب' && (await text(a.page)).includes('ب: 1'));
  check('no browser errors (admin)', a.errs.length === 0, a.errs.join(' | '));

  // ---- the teacher picks a section ----
  const t = await open(TEACHER, PW.teacher);
  await go(t.page, 'tcourse', COURSE, '#secPick');
  const opts = await t.page.$$eval('#secPick option', (o) => o.map((x) => x.textContent));
  check('the teacher sees the sections of his course', opts.some((x) => x.includes('الشعبة أ')) && opts.some((x) => x.includes('الشعبة ب')), opts.join(' | '));
  await t.page.selectOption('#secPick', 'ب'); await t.page.waitForTimeout(1200); await nav.loaded(t.page);
  const tt = await text(t.page);
  check('section ب shows only its students', tt.includes('أحمد علي') && !(await flat(t.page)).includes(OTHER_NO));
  check('no browser errors (teacher)', t.errs.length === 0, t.errs.join(' | '));
  await t.ctx.close();

  // ---- the student ----
  const s = await open(STUDENT, PW.student);
  await nav.go(s.page, 'المقررات والخطة الدراسية');
  const st = await text(s.page);
  check('the student sees his section of the course', st.includes('الشعبة في هذه المادة') && /هياكل البيانات.*الشعبة في هذه المادة ?ب/.test(st));
  await s.ctx.close();

  // ---- tidy: the second enrolment removed, the section cleared ----
  await go(a.page, 'course', COURSE, '#eAdd');
  const rm = await a.page.$$eval('[data-unenroll]', (b) => b.map((x) => x.dataset.unenroll));
  const otherId = await a.page.$$eval('tbody tr, table tr', (trs, uid) => {
    const tr = trs.find((r) => r.textContent.replace(/\s+/g, '').includes(uid));
    return tr?.querySelector('[data-unenroll]')?.dataset.unenroll;
  }, OTHER_NO);
  const otherRow = a.page.locator(`[data-unenroll="${otherId}"]`);
  if (await otherRow.count()) { await otherRow.first().click(); await a.page.waitForTimeout(1500); await nav.loaded(a.page); }
  await secInput(a.page).fill(''); await secInput(a.page).dispatchEvent('change'); await a.page.waitForTimeout(1200);
  check('tidy: back to one student without a section', Boolean(otherId) && !(await flat(a.page)).includes(OTHER_NO) && rm.length >= 1);
  await a.ctx.close();
  await browser.close();
  console.log(results.join('\n'));
  console.log(results.every((x) => x.startsWith('PASS')) ? '\nALL PASSED' : '\nSOME FAILED');
})().catch((e) => { console.log(results.join('\n')); console.error('ERROR', e.message); process.exit(1); });
