// End-to-end test of the student dashboard against the local app (npm run dev) and the STAGING database.
// Usage: node tests/e2e-student.js <accounts.json> <screenshot-dir>
const { chromium } = require('playwright');
const nav = require('./nav');
const PW = require(require('path').resolve(process.argv[2]));
const OUT = process.argv[3] || '.';
const BASE = process.env.BASE || 'http://127.0.0.1:8787';
const STUDENT = '101000120261002012';
const results = [];
const check = (name, ok, extra = '') => results.push(`${ok ? 'PASS' : 'FAIL'}  ${name}${extra ? '  — ' + extra : ''}`);

(async () => {
  const proxy = process.env.HTTPS_PROXY ? { server: process.env.HTTPS_PROXY, bypass: '127.0.0.1,localhost' } : undefined;
  const browser = await chromium.launch({ proxy });
  const text = async (page) => (await page.textContent('main')).replace(/\s+/g, ' ');

  for (const [mode, viewport] of [['desktop', { width: 1280, height: 900 }], ['mobile', { width: 390, height: 844 }]]) {
    const ctx = await browser.newContext({ ignoreHTTPSErrors: true, viewport });
    const page = await ctx.newPage();
    const errs = []; page.on('pageerror', (e) => errs.push(e.message));
    await page.goto(BASE); await page.waitForSelector('#uid', { timeout: 20000 });
    await page.fill('#uid', STUDENT); await page.fill('#pw', PW.student); await page.click('#loginForm button[type=submit]');
    await page.waitForFunction(() => !document.querySelector('#loginForm'), null, { timeout: 20000 });
    await nav.loaded(page);

    const home = await text(page);
    check(`${mode}: student lands on the dashboard with a greeting`, home.includes('أهلاً') && home.includes('أحمد علي'));
    check(`${mode}: dashboard shows courses, average, absence and next exam`,
      ['مقرراتي', 'المعدل', 'نسبة الغياب', 'أقرب امتحان'].every((w) => home.includes(w)));
    check(`${mode}: dashboard shows the classes of the day or the next teaching day`, /محاضرات اليوم|أقرب محاضرات/.test(home));
    check(`${mode}: dashboard lists the upcoming exam`, home.includes('الامتحانات القادمة') && home.includes('هياكل البيانات'));
    await page.screenshot({ path: `${OUT}/student-${mode}-home.png`, fullPage: true });

    await nav.go(page, 'المقررات والخطة الدراسية');
    const courses = await text(page);
    check(`${mode}: registered courses show teacher, timetable and attendance`,
      courses.includes('هياكل البيانات') && courses.includes('د. سامر') && courses.includes('المحاضرات') && courses.includes('غياب من'));

    await nav.go(page, 'النتائج والسجل الأكاديمي');
    const grades = await text(page);
    check(`${mode}: transcript shows the study system, the average and rating`, grades.includes('كشف الدرجات') && grades.includes('النظام الدراسي') && grades.includes('المعدل'));

    await nav.go(page, 'الغيابات');
    check(`${mode}: attendance shows the per-course summary and the record`,
      (await text(page)).includes('ملخص الحضور') && (await text(page)).includes('سجل الحضور'));

    await nav.go(page, 'الامتحانات');
    check(`${mode}: exams show a countdown`, /بعد \d+ يوم|اليوم|غداً/.test(await text(page)));

    // a stat card opens its screen
    await nav.go(page, 'الرئيسية');
    await page.click('[data-go="myattendance"]'); await nav.loaded(page);
    check(`${mode}: tapping the absence card opens attendance`, (await text(page)).includes('ملخص الحضور'));
    check(`${mode}: no browser errors`, errs.length === 0, errs.join(' | '));
    await ctx.close();
  }

  await browser.close();
  console.log(results.join('\n'));
  console.log(results.every((r) => r.startsWith('PASS')) ? '\nALL PASSED' : '\nSOME FAILED');
})().catch((e) => { console.log(results.join('\n')); console.error('ERROR', e.message); process.exit(1); });
