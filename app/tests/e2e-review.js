// Platform review items (docs/review-2026-12): a course's stage and the student's plan by stage, zones switched off and on
// (never deleted), and browser errors reported automatically and shown to the platform owner.
// Local app + STAGING database. Usage: node tests/e2e-review.js <accounts.json> <dir>
const { chromium } = require('playwright');
const nav = require('./nav');
const PW = require(require('path').resolve(process.argv[2]));
const OUT = process.argv[3] || '.';
const BASE = process.env.BASE || 'http://127.0.0.1:8787';
const ADMIN = '101000120263000012';
const STUDENT = '101000120261002012';
const RUN = Date.now().toString(36);
const TAG = RUN.slice(-5).toUpperCase();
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
  const text = async (p) => (await p.textContent('main')).replace(/\s+/g, ' ');
  const settle = async (p) => { await p.waitForTimeout(800); await nav.loaded(p); };

  // ---- the admin: a course's stage, zones switched off and on ----
  const a = await open(ADMIN, PW.admin);
  await nav.go(a.page, 'المقررات');
  await a.page.locator('tr', { hasText: 'CS201' }).first().locator('[data-opencourse]').click(); await a.page.waitForSelector('#ciStage');
  await a.page.selectOption('#ciStage', '2'); await a.page.click('#ciSave'); await settle(a.page);
  await nav.go(a.page, 'المقررات');
  check('the admin sets a course\'s stage and the list shows it', (await a.page.locator('tr', { hasText: 'CS201' }).first().textContent()).includes('الثانية'));
  await nav.go(a.page, 'المناطق ونقاط الوصول');
  const zone = async (parent, code, name) => {
    if (parent) await a.page.selectOption('#zParent', { label: parent });
    await a.page.selectOption('#zKind', 'area'); await a.page.fill('#zCode', code); await a.page.fill('#zName', name);
    await a.page.click('#zSave'); await settle(a.page);
  };
  await zone(null, `R${TAG}`, `منطقة المراجعة ${TAG}`);
  await zone(`منطقة المراجعة ${TAG}`, `RI${TAG}`, `داخلية ${TAG}`);
  const zrow = (n) => a.page.locator('tr', { hasText: n }).first();
  await zrow(`منطقة المراجعة ${TAG}`).locator('[data-zact]').click(); await settle(a.page);
  check('a zone with an active zone inside cannot be switched off', (await a.page.textContent('#zMsg')).includes('عطّل أولاً'));
  await zrow(`داخلية ${TAG}`).locator('[data-zact]').click(); await settle(a.page);
  await zrow(`منطقة المراجعة ${TAG}`).locator('[data-zact]').click(); await settle(a.page);
  check('switched-off zones stay listed as «معطلة» (nothing deleted)', (await zrow(`منطقة المراجعة ${TAG}`).textContent()).includes('معطلة')
    && (await zrow(`داخلية ${TAG}`).textContent()).includes('معطلة'));
  check('switched-off zones are no longer offered for new points', !(await a.page.$eval('#pZone', (s) => s.textContent)).includes(`منطقة المراجعة ${TAG}`));
  await zrow(`داخلية ${TAG}`).locator('[data-zact]').click(); await settle(a.page);
  check('a zone inside a switched-off zone cannot be switched on first', (await a.page.textContent('#zMsg')).includes('فعّل أولاً'));
  await nav.go(a.page, 'أحداث الدخول');
  await a.page.fill('#evFrom', '2026-12-10'); await a.page.fill('#evTo', '2026-12-01'); await a.page.click('#evGo'); await settle(a.page);
  check('the events search refuses a reversed date range', (await text(a.page)).includes('اختر مدة صحيحة'));
  await a.ctx.close();

  // ---- the student: plan by stage; a browser error is reported ----
  const s = await open(STUDENT, PW.student);
  await nav.go(s.page, 'المقررات والخطة الدراسية');
  const plan = await text(s.page);
  check('the student sees registered courses, then the plan stage by stage', plan.indexOf('المقررات المسجلة') < plan.indexOf('الخطة الدراسية لكل المراحل')
    && plan.includes('المرحلة الثانية') && plan.includes('هياكل البيانات'));
  await s.page.screenshot({ path: OUT + '/student-plan.png', fullPage: true });
  const marker = `uhub test error ${RUN}`;
  const [rep] = await Promise.all([s.page.waitForResponse((x) => x.url().includes('/rpc/log_client_error'), { timeout: 15000 }),
    s.page.evaluate((m) => setTimeout(() => { throw new Error(m); }), marker)]);
  check('a browser error is reported automatically', rep.ok(), String(rep.status()));
  await s.ctx.close();

  // ---- the platform owner sees it ----
  const o = await open(PW.owner_uid, PW.owner);
  await nav.go(o.page, 'أخطاء المنصة');
  const errs = await text(o.page);
  check('the platform owner sees the error, its screen and count — with no name or account', errs.includes(marker) && errs.includes('mycourses')
    && !errs.includes(STUDENT) && !errs.includes('أحمد'), errs.slice(0, 300));
  check('no browser errors (admin, owner)', a.errs.length === 0 && o.errs.length === 0, [...a.errs, ...o.errs].join(' | '));
  await o.ctx.close();
  await browser.close();
  console.log(results.join('\n'));
  console.log(results.every((x) => x.startsWith('PASS')) ? '\nALL PASSED' : '\nSOME FAILED');
})().catch((e) => { console.log(results.join('\n')); console.error('ERROR', e.message); process.exit(1); });
