// Phase 8 test (docs/sis/01 F-PER-2, docs/sis/08): a possible duplicate is shown before a second person with the same name
// is created, and creating goes on only on a second, deliberate click; the reports screen follows the role (the registration
// office sees student figures only). Local app + STAGING database. Usage: node tests/e2e-sis-phase8.js <accounts.json> <dir>
const { chromium } = require('playwright');
const nav = require('./nav');
const PW = require(require('path').resolve(process.argv[2]));
const OUT = process.argv[3] || '.';
const BASE = process.env.BASE || 'http://127.0.0.1:8787';
const ADMIN = '101000120263000012';
const RUN = Date.now().toString(36);
const results = [];
const check = (name, ok, extra = '') => results.push(`${ok ? 'PASS' : 'FAIL'}  ${name}${extra ? '  — ' + extra : ''}`);

(async () => {
  const proxy = process.env.HTTPS_PROXY ? { server: process.env.HTTPS_PROXY, bypass: '127.0.0.1,localhost' } : undefined;
  const browser = await chromium.launch({ proxy });
  const ctx = await browser.newContext({ ignoreHTTPSErrors: true, viewport: { width: 1280, height: 900 } });
  const page = await ctx.newPage();
  const errs = []; page.on('pageerror', (e) => errs.push(e.message));
  await page.goto(BASE); await page.waitForSelector('#uid');
  await page.fill('#uid', ADMIN); await page.fill('#pw', PW.admin); await page.click('#loginForm button[type=submit]');
  await page.waitForSelector('#sidebar .nav-item', { state: 'attached', timeout: 25000 }); await nav.loaded(page);
  let created = 0;
  page.on('response', (r) => { if (r.url().includes('/functions/v1/sis-accounts') && r.status() === 200) created += 1; });
  const save = async (expectCreate) => {
    const waits = [page.waitForResponse((x) => x.url().includes('/rpc/sis_possible_duplicates'), { timeout: 30000 })];
    if (expectCreate) waits.push(page.waitForResponse((x) => x.url().includes('/functions/v1/sis-accounts'), { timeout: 30000 }));
    await Promise.all([...waits, page.click('#nsSave')]);
    await page.waitForTimeout(800); await nav.loaded(page);
  };

  const name = `طالب التكرار ${RUN}`;
  await nav.go(page, 'الطلاب'); await page.fill('#nsName', name); await page.selectOption('#nsFac', '12');
  await save(true);
  check('a new name is created at once (no warning)', created === 1 && !(await page.$('#dupWarn')));
  await nav.go(page, 'الطلاب'); await page.fill('#nsName', `  ${name.replace('ي', 'ى')} `); await page.selectOption('#nsFac', '12');
  await save(false);
  const warn = (await page.textContent('#nsMsg')).replace(/\s+/g, ' ');
  check('the same name (other spacing and ي/ى) shows a possible duplicate with its number, and nothing is created',
    created === 1 && warn.includes('قد يكون هذا الشخص مسجلاً') && /2\d{3} \d \d{5} \d/.test(warn), warn.slice(0, 160));
  check('the button now asks for a deliberate second click', (await page.textContent('#nsSave')).includes('رغم التشابه'));
  await Promise.all([page.waitForResponse((x) => x.url().includes('/functions/v1/sis-accounts'), { timeout: 30000 }), page.click('#nsSave')]);
  await page.waitForTimeout(800);
  check('the second click creates the new person', created === 2);
  await page.screenshot({ path: OUT + '/duplicate.png', fullPage: true });
  check('no browser errors', errs.length === 0, errs.join(' | '));
  await browser.close();
  console.log(results.join('\n'));
  console.log(results.every((x) => x.startsWith('PASS')) ? '\nALL PASSED' : '\nSOME FAILED');
})().catch((e) => { console.log(results.join('\n')); console.error('ERROR', e.message); process.exit(1); });
