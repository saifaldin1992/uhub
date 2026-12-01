// End-to-end test of the student services adapted to Iraqi institutions: menus, requests and official letters,
// discipline, custody / clearance, academic advisor and notes, tuition for private institutions, study plan,
// expected average, assignments, appearance. Local app + STAGING database.
// Usage: node tests/e2e-services.js <accounts.json> <screenshot-dir>
const { chromium } = require('playwright');
const nav = require('./nav');
const PW = require(require('path').resolve(process.argv[2]));
const OUT = process.argv[3] || '.';
const BASE = process.env.BASE || 'http://127.0.0.1:8787';
const ADMIN = '101000120263000012';
const TEACHER = '101000120262000018';
const TEACHER_ID = '3e15e85c-793c-46ea-909b-e28587769d64';
const STUDENT = '101000120261002012';
const STUDENT_ID = 'e6ccdf88-40ef-42ef-b565-a3d7116ff0ec';
const RUN = Date.now().toString(36);
const results = [];
const check = (name, ok, extra = '') => results.push(`${ok ? 'PASS' : 'FAIL'}  ${name}${extra ? '  — ' + extra : ''}`);

(async () => {
  const proxy = process.env.HTTPS_PROXY ? { server: process.env.HTTPS_PROXY, bypass: '127.0.0.1,localhost' } : undefined;
  const browser = await chromium.launch({ proxy });
  const text = async (page) => (await page.textContent('main')).replace(/\s+/g, ' ');
  const settle = async (page) => { await page.waitForTimeout(700); await nav.loaded(page); };
  async function open(uid, pw, viewport = { width: 1280, height: 900 }) {
    const ctx = await browser.newContext({ ignoreHTTPSErrors: true, viewport });
    const page = await ctx.newPage();
    const errs = []; page.on('pageerror', (e) => errs.push(e.message));
    await page.goto(BASE); await page.waitForSelector('#uid', { timeout: 20000 });
    await page.fill('#uid', uid); await page.fill('#pw', pw); await page.click('#loginForm button[type=submit]');
    await page.waitForSelector('#sidebar .nav-item', { state: 'attached', timeout: 20000 }); await nav.loaded(page);
    return { ctx, page, errs };
  }
  const studentPage = async (page) => {
    await nav.go(page, 'الطلاب'); await page.fill('#sSearch', STUDENT); await page.waitForTimeout(300);
    await page.click(`[data-openstudent="${STUDENT_ID}"]`); await nav.loaded(page);
  };

  // ---- admin: private institution, advisor, file records, tuition ----
  { const { ctx, page, errs } = await open(ADMIN, PW.admin);
    await nav.go(page, 'النظام الدراسي والفترات');
    await page.selectOption('#instOwn', 'private'); await page.click('#instOwnSave'); await settle(page);
    check('admin sets the institution as private (أهلية)', (await page.$eval('#instOwn', (e) => e.value)) === 'private');
    await studentPage(page);
    await page.selectOption('#advSel', TEACHER_ID); await page.click('#advSave'); await settle(page);
    for (const [cat, title, extra] of [['discipline', `إنذار أول ${RUN}`, 'تأخر متكرر'], ['custody', `كتاب مكتبة ${RUN}`, '']]) {
      await page.selectOption('#recCat', cat); await page.fill('#recTitle', title); await page.fill('#recDetails', extra);
      await page.click('#recAdd'); await settle(page);
    }
    await page.selectOption('#feeKind', 'fee'); await page.fill('#feeAmount', '1000000'); await page.fill('#feeDue', '2026-01-15');
    await page.fill('#feeDesc', `القسط الأول ${RUN}`); await page.click('#feeAdd'); await settle(page);
    await page.selectOption('#feeKind', 'payment'); await page.fill('#feeAmount', '400000'); await page.fill('#feeRef', `R-${RUN}`);
    await page.click('#feeAdd'); await settle(page);
    const t = await text(page);
    check('student file: advisor, discipline, custody and tuition recorded', (await page.$eval('#advSel', (e) => e.value)) === TEACHER_ID
      && t.includes(`إنذار أول ${RUN}`) && t.includes(`كتاب مكتبة ${RUN}`) && t.includes('600,000'), t.slice(0, 0));
    check('admin: no browser errors', errs.length === 0, errs.join(' | '));
    await ctx.close(); }

  // ---- student: menus and every service ----
  let reqOk = false;
  { const { ctx, page, errs } = await open(STUDENT, PW.student);
    const menu = await nav.menuText(page);
    check('student menu: أكاديمي، شؤوني، الطلبات والوثائق، الأقساط الدراسية',
      ['أكاديمي', 'شؤوني', 'الطلبات والوثائق', 'الأقساط الدراسية', 'المقررات والخطة الدراسية', 'براءة الذمة'].every((w) => menu.includes(w))
      && !menu.includes('المعدل المتوقع'));
    check('home shows the e-services tiles', (await text(page)).includes('الخدمات الإلكترونية'));
    await nav.go(page, 'الطلبات والوثائق');
    await page.selectOption('#reqKind', 'continuation'); await page.fill('#reqDetails', `لدائرة التقاعد ${RUN}`);
    await Promise.all([page.waitForResponse((x) => x.url().includes('/rpc/submit_student_request'), { timeout: 30000 }),
      page.click('#reqSend')]);
    await settle(page); await settle(page);
    reqOk = (await text(page)).includes(`لدائرة التقاعد ${RUN}`);
    check('student submits a request for «تأييد استمرارية بالدوام»', reqOk);
    await nav.go(page, 'الانضباط');
    check('discipline page shows the warning as in force', (await text(page)).includes(`إنذار أول ${RUN}`) && (await text(page)).includes('نافذة'));
    await nav.go(page, 'العهد وبراءة الذمة');
    check('clearance is incomplete while a book is not returned', (await text(page)).includes('غير مكتملة'));
    await nav.go(page, 'الأقساط الدراسية');
    const f = await text(page);
    check('tuition: balance 600,000 and overdue shown', f.includes('600,000') && f.includes('متأخر السداد'));
    await page.screenshot({ path: OUT + '/fees.png', fullPage: true });
    await nav.go(page, 'المرشد الأكاديمي');
    check('student sees the academic advisor', (await text(page)).includes('سامر'));
    await nav.go(page, 'المقررات والخطة الدراسية');
    const plan = await text(page);
    check('registered courses on top, the study plan for every stage below', plan.indexOf('المقررات المسجلة') < plan.indexOf('الخطة الدراسية')
      && (plan.includes('الخطة الدراسية لكل المراحل') || plan.includes('لم تُدخل')), plan.slice(0, 120));
    await nav.go(page, 'النتائج والسجل الأكاديمي');
    const avg = await text(page);
    check('the average is calculated automatically on the results page', avg.includes('يُحسب المعدل تلقائياً') || avg.includes('لا توجد علامات'));
    await nav.go(page, 'الواجبات الدراسية');
    check('assignments page loads', (await text(page)).includes('الواجبات القادمة'));
    await nav.go(page, 'المظهر');
    await page.click('[data-theme-pick="dark"]'); await settle(page);
    const theme = await page.evaluate(() => document.documentElement.dataset.theme);
    await page.click('[data-theme-pick="auto"]'); await settle(page);
    check('appearance: night mode can be switched on and back', theme === 'dark'
      && (await page.evaluate(() => !document.documentElement.dataset.theme)));
    check('student: no browser errors', errs.length === 0, errs.join(' | '));
    await ctx.close(); }

  // ---- teacher as advisor: add a note ----
  { const { ctx, page, errs } = await open(TEACHER, PW.teacher);
    await nav.go(page, 'الإرشاد الأكاديمي');
    await page.click(`[data-advisee="${STUDENT_ID}"]`); await settle(page);
    await page.fill('#noteTitle', `متابعة المعدل ${RUN}`); await page.fill('#noteBody', 'راجع مكتب الإرشاد الأسبوع القادم');
    await page.click('#noteAdd'); await settle(page);
    check('advisor sees the student and adds a note', (await text(page)).includes(`متابعة المعدل ${RUN}`));
    check('teacher: no browser errors', errs.length === 0, errs.join(' | '));
    await ctx.close(); }

  // ---- office: process the request ----
  { const { ctx, page, errs } = await open(ADMIN, PW.admin);
    await nav.go(page, 'طلبات الطلاب');
    const row = page.locator('tr', { hasText: `لدائرة التقاعد ${RUN}` });
    check('the request reaches the students-requests inbox', reqOk && (await row.count()) === 1);
    const id = await row.locator('[data-reqsave]').getAttribute('data-reqsave');
    await page.selectOption(`[data-reqstatus="${id}"]`, 'ready'); await page.fill(`[data-reqresp="${id}"]`, 'راجع شعبة التسجيل غداً');
    await page.click(`[data-reqsave="${id}"]`); await settle(page);
    check('the office marks it «جاهز للاستلام»', (await page.locator('tr', { hasText: `لدائرة التقاعد ${RUN}` }).textContent()).includes('جاهز'));
    check('office: no browser errors', errs.length === 0, errs.join(' | '));
    await ctx.close(); }

  // ---- student sees the result and the advisor's note ----
  { const { ctx, page } = await open(STUDENT, PW.student);
    await nav.go(page, 'الطلبات والوثائق');
    check('student sees the request is ready, with the office note', (await text(page)).includes('جاهز للاستلام') && (await text(page)).includes('شعبة التسجيل'));
    await nav.go(page, 'المرشد الأكاديمي');
    check('student reads the advisor note', (await text(page)).includes(`متابعة المعدل ${RUN}`));
    await ctx.close(); }

  // ---- clean up: records, tuition, advisor, institution type ----
  { const { ctx, page } = await open(ADMIN, PW.admin);
    await studentPage(page);
    // tidy as an office would (0064: file entries and fees are never deleted): close the open entries, and a discount
    // that brings the balance back to zero
    while (await page.$('[data-recflip][data-open="1"]')) { await page.click('[data-recflip][data-open="1"]'); await settle(page); }
    await page.selectOption('#feeKind', 'discount'); await page.fill('#feeAmount', '600000');
    await page.fill('#feeDesc', `تسوية الاختبار ${RUN}`); await page.click('#feeAdd'); await settle(page);
    await page.selectOption('#advSel', ''); await page.click('#advSave'); await settle(page);
    await nav.go(page, 'النظام الدراسي والفترات');
    await page.selectOption('#instOwn', 'public'); await page.click('#instOwnSave'); await settle(page);
    await ctx.close(); }

  await browser.close();
  console.log(results.join('\n'));
  console.log(results.every((r) => r.startsWith('PASS')) ? '\nALL PASSED' : '\nSOME FAILED');
})().catch((e) => { console.log(results.join('\n')); console.error('ERROR', e.message); process.exit(1); });
