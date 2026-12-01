// End-to-end test of the platform features: owner charts and invoice, two-step verification (TOTP),
// installable app (manifest + service worker). Local app + STAGING database.
// Usage: node tests/e2e-platform.js <accounts.json> <screenshot-dir>
const crypto = require('crypto');
const { chromium } = require('playwright');
const nav = require('./nav');
const PW = require(require('path').resolve(process.argv[2]));
const OUT = process.argv[3] || '.';
const BASE = process.env.BASE || 'http://127.0.0.1:8787';
const ADMIN = '101000120263000012';
const RUN = Date.now().toString(36);
const results = [];
const check = (name, ok, extra = '') => results.push(`${ok ? 'PASS' : 'FAIL'}  ${name}${extra ? '  — ' + extra : ''}`);

/** RFC 6238 time-based code, the same as an authenticator app shows. */
function totp(secret, offset = 0) {
  const alphabet = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';
  let bits = '';
  for (const c of secret.replace(/=+$/, '').toUpperCase()) bits += alphabet.indexOf(c).toString(2).padStart(5, '0');
  const key = Buffer.from(bits.match(/.{8}/g).map((b) => parseInt(b, 2)));
  const counter = Buffer.alloc(8);
  counter.writeBigUInt64BE(BigInt(Math.floor(Date.now() / 30000) + offset));
  const h = crypto.createHmac('sha1', key).update(counter).digest();
  const o = h[h.length - 1] & 15;
  return String(((h.readUInt32BE(o) & 0x7fffffff) % 1e6)).padStart(6, '0');
}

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
  async function open(uid, pw) {
    const ctx = await browser.newContext({ ignoreHTTPSErrors: true, viewport: { width: 1280, height: 900 } });
    const page = await ctx.newPage();
    const errs = []; page.on('pageerror', (e) => errs.push(e.message));
    await page.goto(BASE); await page.waitForSelector('#uid', { timeout: 20000 });
    await page.fill('#uid', uid); await page.fill('#pw', pw); await page.click('#loginForm button[type=submit]');
    await page.waitForFunction(() => !document.querySelector('#loginForm'), null, { timeout: 20000 });
    return { ctx, page, errs };
  }

  // ---- owner: charts and an invoice ----
  { const { ctx, page, errs } = await open(PW.owner_uid, PW.owner); await nav.loaded(page);
    check('owner dashboard shows the revenue and growth charts', (await page.$$('svg.chart')).length >= 2);
    await nav.go(page, 'المدفوعات');
    await page.selectOption('#payInst', '022'); await page.fill('#payAmount', '1500000'); await page.fill('#payNotes', `فاتورة اختبار ${RUN}`);
    await act(page, '/rpc/owner_record_payment', '#paySave');
    await page.click(`tr:has-text("فاتورة اختبار ${RUN}") [data-invoice]`); await nav.loaded(page);
    const inv = await text(page);
    check('owner opens a printable invoice for a payment', inv.includes('إيصال دفع') && inv.includes('1,500,000') && !!(await page.$('[data-print]')));
    await page.screenshot({ path: OUT + '/invoice.png', fullPage: true });
    await nav.go(page, 'المدفوعات');
    const row = `tr:has-text("فاتورة اختبار ${RUN}")`;
    await page.fill(`${row} [data-voidreason]`, 'دفعة اختبار آلي');
    await act(page, '/rpc/owner_void_payment', `${row} [data-void]`);
    check('owner: no browser errors', errs.length === 0, errs.join(' | '));
    await ctx.close(); }

  // ---- two-step verification on a temporary account ----
  let emp;
  { const { ctx, page } = await open(ADMIN, PW.admin); await nav.loaded(page);
    await nav.go(page, 'الكادر الإداري');
    await page.fill('#nsfName', `موظف تحقق ${RUN}`);
    const [r] = await Promise.all([waitFor(page, '/functions/v1/sis-accounts'), page.click('#nsfSave')]);
    emp = await r.json();
    await page.waitForTimeout(600);
    await ctx.close(); }
  const pw = 'Mfa-' + Math.random().toString(36).slice(2, 12) + 'X9';
  { const { ctx, page, errs } = await open(emp.uid, emp.temporary_password);
    await page.waitForSelector('#pwForm'); await page.fill('#pw1', pw); await page.fill('#pw2', pw); await page.click('#pwForm button[type=submit]');
    await page.waitForSelector('#sidebar .nav-item', { state: 'attached', timeout: 20000 }); await nav.loaded(page);
    await nav.go(page, 'التحقق بخطوتين');
    await page.click('#mfaStart'); await page.waitForSelector('#mfaConfirm', { timeout: 20000 });
    const secret = (await page.textContent('#mfaSetup b.id')).trim();
    check('enrolment shows a QR code and the secret', !!(await page.$('img.qr')) && secret.length >= 16);
    await page.fill('#mfaCode', totp(secret));
    for (let i = 0; i < 4 && !(await page.$('#mfaOff')); i++) {   // this test network changes address between requests: retry
      await page.click('#mfaConfirm');
      await page.waitForSelector('#mfaOff', { timeout: 8000 }).catch(() => {});
    }
    const enabled = await text(page);
    check('two-step verification is enabled with a code from the app', enabled.includes('مفعّل'), enabled.includes('مفعّل') ? '' : enabled.slice(0, 300));
    await nav.go(page, 'التحقق بخطوتين');
    await ctx.close();

    const second = await open(emp.uid, pw);
    await second.page.waitForSelector('#mfaForm', { timeout: 20000 }).catch(() => {});
    check('sign-in now asks for the code after the password', !!(await second.page.$('#mfaForm')));
    await second.page.fill('#mfaLoginCode', '000000'); await second.page.click('#mfaForm button[type=submit]');
    await second.page.waitForSelector('#mfaLoginMsg .bad', { timeout: 15000 }).catch(() => {});
    check('a wrong code is refused', (await second.page.textContent('#mfaLoginMsg')).includes('غير صحيح'));
    const used = totp(secret);   // a code is accepted once: wait for the next 30-second window
    while (totp(secret) === used) await second.page.waitForTimeout(1000);
    await second.page.fill('#mfaLoginCode', totp(secret));
    for (let i = 0; i < 4 && !(await second.page.$('#sidebar .nav-item')); i++) {
      await second.page.click('#mfaForm button[type=submit]');
      await second.page.waitForSelector('#sidebar .nav-item', { state: 'attached', timeout: 8000 }).catch(() => {});
    }
    const inside = !!(await second.page.$('#sidebar .nav-item'));
    check('the right code lets the person in', inside, inside ? '' : (await text(second.page)).slice(0, 200));
    await nav.loaded(second.page);
    await nav.go(second.page, 'التحقق بخطوتين');
    await second.page.click('#mfaOff'); await second.page.click('#mfaOff'); await second.page.waitForTimeout(800); await nav.loaded(second.page);
    check('two-step verification can be turned off again', (await text(second.page)).includes('متوقف'));
    check('two-step verification: no browser errors', errs.length === 0 && second.errs.length === 0, [...errs, ...second.errs].join(' | '));
    await second.ctx.close(); }
  { const { ctx, page } = await open(ADMIN, PW.admin); await nav.loaded(page);
    await nav.go(page, 'الكادر الإداري');
    const row = page.locator('tr', { hasText: `موظف تحقق ${RUN}` });
    await row.locator('[data-staffoff]').click();
    await Promise.all([waitFor(page, '/rpc/admin_set_staff_role'), row.locator('[data-staffoff]').click()]);
    await ctx.close(); }

  // ---- installable app ----
  { const ctx = await browser.newContext({ ignoreHTTPSErrors: true });
    const page = await ctx.newPage();
    await page.goto(BASE); await page.waitForSelector('#uid');
    const pwa = await page.evaluate(async () => {
      const m = await (await fetch(document.querySelector('link[rel=manifest]').href)).json();
      const reg = await navigator.serviceWorker.getRegistration();
      return { name: m.name, icons: m.icons.length, sw: !!reg };
    });
    check('the app is installable (manifest with icons, service worker registered)', pwa.icons >= 2 && pwa.sw && !!pwa.name);
    await ctx.close(); }

  await browser.close();
  console.log(results.join('\n'));
  console.log(results.every((r) => r.startsWith('PASS')) ? '\nALL PASSED' : '\nSOME FAILED');
})().catch((e) => { console.log(results.join('\n')); console.error('ERROR', e.message); process.exit(1); });
