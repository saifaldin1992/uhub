// The presidency (0058, 0059): the admin appoints the test teacher president of the university; he then reads every college
// (as a dean reads his own), switching between them, including a college he does not teach in; the appointment is cleared.
// Local app + STAGING database. Usage: node tests/e2e-presidency.js <accounts.json> <dir>
const { chromium } = require('playwright');
const nav = require('./nav');
const PW = require(require('path').resolve(process.argv[2]));
const BASE = process.env.BASE || 'http://127.0.0.1:8787';
const ADMIN = '101000120263000012';
const TEACHER = '101000120262000018';
const TEACHER_ID = '3e15e85c-793c-46ea-909b-e28587769d64';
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
  const appoint = async (person) => {
    const a = await open(ADMIN, PW.admin);
    await nav.go(a.page, 'الكادر الإداري');
    await a.page.selectOption('#pr-president', person); await a.page.click('[data-prsave="president"]');
    await a.page.waitForTimeout(1500); await nav.loaded(a.page);
    const v = await a.page.inputValue('#pr-president');
    await a.ctx.close(); return v;
  };

  check('the admin appoints the president', (await appoint(TEACHER_ID)) === TEACHER_ID);
  const t = await open(TEACHER, PW.teacher);
  const menu = await nav.menuText(t.page);
  check('the president gets the leadership section', menu.includes('رئاسة الجامعة'), menu.slice(0, 160));
  const leadItem = await t.page.evaluate(() => [...document.querySelectorAll('#sidebar .nav-sub, #sidebar .nav-item')]
    .map((e) => e.textContent.trim()).find((x) => x.includes('الطلاب')));
  if (leadItem) await nav.go(t.page, leadItem);
  const picks = await t.page.$$eval('#leadPick option', (o) => o.map((x) => x.textContent.trim())).catch(() => []);
  check('he reads every college, one at a time', picks.filter((x) => x.startsWith('رئاسة الجامعة')).length >= 2, picks.join(' | '));
  const pharmacy = picks.findIndex((x) => x.includes('الصيدلة'));
  if (pharmacy >= 0) { await t.page.selectOption('#leadPick', String(pharmacy)); await t.page.waitForTimeout(1500); await nav.loaded(t.page); }
  check('including a college he does not teach in', (await text(t.page)).includes('الصيدلة') && !(await text(t.page)).includes('غير مسموح'));
  check('no browser errors (president)', t.errs.length === 0, t.errs.join(' | '));
  await t.ctx.close();

  check('the appointment is cleared', (await appoint('')) === '');
  const t2 = await open(TEACHER, PW.teacher);
  check('after clearing, the presidency section is gone', !(await nav.menuText(t2.page)).includes('رئاسة الجامعة'));
  await t2.ctx.close();
  await browser.close();
  console.log(results.join('\n'));
  console.log(results.every((x) => x.startsWith('PASS')) ? '\nALL PASSED' : '\nSOME FAILED');
})().catch((e) => { console.log(results.join('\n')); console.error('ERROR', e.message); process.exit(1); });
