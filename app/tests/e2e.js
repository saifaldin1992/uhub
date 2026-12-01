// End-to-end test against a running app (npm run dev) and the staging database.
// Usage: node tests/e2e.js <accounts.json> <screenshot-dir>
// accounts.json holds {"student":"...","teacher":"...","admin":"..."} passwords of STAGING test accounts.
// Never commit that file.
const { chromium } = require('playwright');
const nav = require('./nav');
const PW = require(process.argv[2]);
const OUT = process.argv[3];
const BASE = process.env.BASE || 'http://127.0.0.1:8787';
const U = { student: '101000120261002012', teacher: '101000120262000018', admin: '101000120263000012' };
const results = [];
const NEW_SCORE = String(60 + Math.floor(Math.random() * 39)); // a fresh grade for each run
const check = (name, ok, extra = '') => { results.push(`${ok ? 'PASS' : 'FAIL'}  ${name}${extra ? '  — ' + extra : ''}`); };

(async () => {
  const proxy = process.env.HTTPS_PROXY ? { server: process.env.HTTPS_PROXY, bypass: '127.0.0.1,localhost' } : undefined;
  const browser = await chromium.launch({ proxy });
  async function session(role) {
    const ctx = await browser.newContext({ ignoreHTTPSErrors: true, viewport: { width: 390, height: 844 } });
    const page = await ctx.newPage();
    const errs = []; page.on('pageerror', e => errs.push(e.message));
    page.on('console', m => { if (m.type() === 'error') errs.push(m.text()); });
    await page.goto(BASE);
    await page.waitForSelector('#uid', { timeout: 20000 });
    if (role) {
      await page.fill('#uid', U[role]); await page.fill('#pw', PW[role]);
      await page.click('#loginForm button[type=submit]');
      await page.waitForFunction(() => !document.querySelector('#loginForm'), null, { timeout: 20000 });
      await page.waitForFunction(() => !document.querySelector('main').textContent.includes('جارٍ التحميل'), null, { timeout: 20000 });
    }
    return { ctx, page, errs };
  }
  const tab = nav.go;
  const text = async (page) => (await page.textContent('main')).replace(/\s+/g, ' ');

  { const { ctx, page } = await session(null);
    await page.fill('#uid', '1234'); await page.fill('#pw', 'x'); await page.click('#loginForm button[type=submit]');
    check('invalid unified number rejected', (await page.textContent('#loginMsg')).includes('غير صالح'));
    await page.fill('#uid', U.student); await page.fill('#pw', 'wrong-password'); await page.click('#loginForm button[type=submit]');
    await page.waitForFunction(() => document.querySelector('#loginMsg').textContent.includes('غير صحيحة'), null, { timeout: 15000 }).catch(() => {});
    check('wrong password rejected', (await page.textContent('#loginMsg')).includes('غير صحيحة'));
    await ctx.close(); }

  { const { ctx, page, errs } = await session('student');
    check('student signs in', (await text(page)).includes('أحمد علي'));
    await tab(page, 'النتائج والسجل الأكاديمي'); check('student sees a published grade', (await page.$$('main table tr')).length >= 2);
    await tab(page, 'الجدول'); check('student sees 2 class meetings', (await page.$$('main table tr')).length === 3);
    await tab(page, 'الامتحانات'); check('student sees exam', (await text(page)).includes('2026-12-10'));
    const tabs = await nav.menuText(page);
    check('student has no admin or teacher tabs', !tabs.includes('الأشخاص') && !tabs.includes('مقرراتي'));
    await tab(page, 'الرئيسية');
    await page.screenshot({ path: OUT + '/e2e-student.png' });
    check('student: no browser errors', errs.length === 0, errs.join(' | '));
    await ctx.close(); }

  { const { ctx, page, errs } = await session('teacher');
    await tab(page, 'مقرراتي');
    await page.click('[data-opentcourse]'); await nav.loaded(page);
    check('teacher sees enrolled student', (await text(page)).includes('أحمد علي'));
    await page.fill('[data-score]', NEW_SCORE); await page.click('#gradesSave');
    await page.waitForSelector('#gradesMsg .ok, #gradesMsg .bad', { timeout: 15000 });
    check('teacher saves grade', (await page.textContent('#gradesMsg')).includes('تم حفظ'));
    // attendance on a day that has no record yet (attendance is append-only)
    for (let i = 0; i < 6; i++) {   // a random day; another one if it already has a record
      const day = new Date(Date.UTC(2025, 0, 1) + Math.floor(Math.random() * 300) * 86400000).toISOString().slice(0, 10);
      await page.$eval('#attDate', (el, d) => { el.value = d; el.dispatchEvent(new Event('change')); }, day);
      await page.waitForFunction((d) => document.querySelector('#attDate')?.value === d, day, { timeout: 15000 });
      await page.waitForTimeout(800); await nav.loaded(page);
      if (await page.$('.seg')) break;
    }
    await page.click('.seg label:has-text("غائب")'); await page.click('#attSave');
    await page.waitForSelector('#attMsg .ok, #attMsg .bad', { timeout: 15000 });
    check('teacher records attendance', (await page.textContent('#attMsg')).includes('تم تسجيل') && (await text(page)).includes('غائب'));
    check('teacher: no browser errors', errs.length === 0, errs.join(' | '));
    await ctx.close(); }

  { const { ctx, page, errs } = await session('admin');
    await tab(page, 'الطلاب');
    check('admin sees the institution students', (await text(page)).includes('أحمد علي'));
    await page.click('[data-openstudent]');
    await page.waitForFunction(() => !document.querySelector('main').textContent.includes('جارٍ التحميل'), null, { timeout: 15000 });
    const sid = await page.$eval('[data-restrict]', b => b.dataset.restrict);
    await page.selectOption(`[data-level="${sid}"]`, 'blocked'); await page.fill(`[data-reason="${sid}"]`, 'اختبار الحظر');
    const [resp] = await Promise.all([
      page.waitForResponse((r) => r.url().includes('/rpc/set_person_restriction'), { timeout: 15000 }),
      page.click(`[data-restrict="${sid}"]`),
    ]);
    await page.waitForSelector(`[data-level="${sid}"]`, { timeout: 15000 });
    const level = await page.$eval(`[data-level="${sid}"]`, (s) => s.value);
    check('admin blocks student', resp.status() < 300 && level === 'blocked', `HTTP ${resp.status()}, level=${level}`);
    check('admin: no browser errors', errs.length === 0, errs.join(' | '));
    await ctx.close(); }

  { const { ctx, page } = await session('student');
    check('blocked student sees notice', (await text(page)).includes('موقوف'));
    await page.fill('#ap', 'أطلب مراجعة قرار الإيقاف لأنه غير صحيح'); await page.click('#apSend');
    await page.waitForSelector('#apMsg .ok, #apMsg .bad', { timeout: 15000 });
    check('blocked student submits appeal', (await page.textContent('#apMsg')).includes('تم إرسال'));
    await ctx.close(); }

  { const { ctx, page } = await session('admin');
    await tab(page, 'الاعتراضات');
    const [resp] = await Promise.all([
      page.waitForResponse((r) => r.url().includes('/rpc/decide_appeal'), { timeout: 15000 }),
      page.click('[data-decide$="|1"]'),
    ]);
    await page.waitForFunction(() => document.querySelector('main').textContent.includes('مقبول'), null, { timeout: 15000 }).catch(() => {});
    check('admin accepts appeal', resp.status() < 300 && (await text(page)).includes('مقبول'), `HTTP ${resp.status()}`);
    await ctx.close(); }

  { const { ctx, page } = await session('student');
    await tab(page, 'النتائج والسجل الأكاديمي'); check(`student restored and sees the teacher's new grade ${NEW_SCORE}`, (await text(page)).includes(NEW_SCORE));
    await ctx.close(); }

  await browser.close();
  console.log(results.join('\n'));
  console.log(results.every(r => r.startsWith('PASS')) ? '\nALL PASSED' : '\nSOME FAILED');
})().catch(e => { console.log(results.join('\n')); console.error('ERROR', e.message); process.exit(1); });
