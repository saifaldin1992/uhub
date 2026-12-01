// Platform review: every screen in the menu of the platform owner, the admin, a teacher and a student, at phone width (390 px). Each screen
// must load, raise no browser error and not scroll sideways (wide tables scroll inside their own box).
// Usage: node tests/e2e-mobile.js <accounts.json> <dir>
const { chromium } = require('playwright');
const nav = require('./nav');
const PW = require(require('path').resolve(process.argv[2]));
const OUT = process.argv[3] || '.';
const BASE = process.env.BASE || 'http://127.0.0.1:8787';
const USERS = [['admin', '101000120263000012'], ['teacher', '101000120262000018'], ['student', '101000120261002012'], ['owner', PW.owner_uid]];
const results = [];
const check = (name, ok, extra = '') => results.push(`${ok ? 'PASS' : 'FAIL'}  ${name}${extra ? '  — ' + extra : ''}`);

(async () => {
  const proxy = process.env.HTTPS_PROXY ? { server: process.env.HTTPS_PROXY, bypass: '127.0.0.1,localhost' } : undefined;
  const browser = await chromium.launch({ proxy });
  for (const [who, uid] of USERS) {
    const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
    const page = await ctx.newPage(); const errs = []; page.on('pageerror', (e) => errs.push(e.message));
    await page.goto(BASE); await page.waitForSelector('#uid');
    await page.fill('#uid', uid); await page.fill('#pw', PW[who]); await page.click('#loginForm button[type=submit]');
    await page.waitForSelector('#sidebar .nav-item', { state: 'attached', timeout: 25000 }); await nav.loaded(page);
    const labels = await page.evaluate(() => [...document.querySelectorAll('#sidebar .nav-item[data-view], #sidebar .nav-sub')]
      .map((e) => e.textContent.trim()).filter(Boolean));
    const wide = []; const broken = [];
    for (const label of labels) {
      const before = errs.length;
      try { await nav.go(page, label); await page.waitForTimeout(400); } catch (e) { broken.push(`${label} (${e.message.slice(0, 60)})`); continue; }
      if (errs.length > before) broken.push(`${label}: ${errs[errs.length - 1].slice(0, 80)}`);
      const over = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
      if (over > 2) {
        wide.push(`${label} (+${over}px)`);
        await page.screenshot({ path: `${OUT}/mobile-${who}-${wide.length}.png`, fullPage: false });
      }
    }
    check(`${who}: ${labels.length} screens load with no browser error`, broken.length === 0, broken.join(' | '));
    check(`${who}: no screen scrolls sideways at 390 px`, wide.length === 0, wide.join(' | '));
    await ctx.close();
  }
  await browser.close();
  console.log(results.join('\n'));
  console.log(results.every((x) => x.startsWith('PASS')) ? '\nALL PASSED' : '\nSOME FAILED');
})().catch((e) => { console.log(results.join('\n')); console.error('ERROR', e.message); process.exit(1); });
