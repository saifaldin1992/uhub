// Cards phase 2 (docs/cards 7–8, C8): the printed card's signed QR code, public verification without sign-in, NFC binding,
// renewing the code, the cardholder's digital card with a code that changes every minute, and a lost card failing
// verification. Local app + STAGING database. Usage: node tests/e2e-cards-phase2.js <accounts.json> <screenshot-dir>
const { chromium } = require('playwright');
const nav = require('./nav');
const PW = require(require('path').resolve(process.argv[2]));
const OUT = process.argv[3] || '.';
const BASE = process.env.BASE || 'http://127.0.0.1:8787';
const ADMIN = '101000120263000012';
const SLUG = 'test-uni';
const RUN = Date.now().toString(36);
const results = [];
const check = (name, ok, extra = '') => results.push(`${ok ? 'PASS' : 'FAIL'}  ${name}${extra ? '  — ' + extra : ''}`);

(async () => {
  const proxy = process.env.HTTPS_PROXY ? { server: process.env.HTTPS_PROXY, bypass: '127.0.0.1,localhost' } : undefined;
  const browser = await chromium.launch({ proxy });
  const ctx = await browser.newContext({ ignoreHTTPSErrors: true, viewport: { width: 1280, height: 900 } });
  const page = await ctx.newPage(); const errs = []; page.on('pageerror', (e) => errs.push(e.message));
  const text = async () => (await page.textContent('main')).replace(/\s+/g, ' ');
  const settle = async () => { await page.waitForTimeout(600); await nav.loaded(page); await page.waitForTimeout(300); await nav.loaded(page); };
  const rpc = async (name, action) => {
    const [r] = await Promise.all([page.waitForResponse((x) => x.url().includes(`/rpc/${name}`), { timeout: 30000 }), action()]);
    await settle(); return r;
  };
  let shot = false;
  const verify = async (token) => {
    const c = await browser.newContext({ ignoreHTTPSErrors: true }); const p = await c.newPage();
    await p.goto(`${BASE}/?verify=${encodeURIComponent(token)}`); await p.waitForSelector('.verify', { timeout: 30000 });
    const t = (await p.textContent('main')).replace(/\s+/g, ' ');
    const img = await p.waitForFunction(() => { const i = document.querySelector('.verify-photo'); return i && i.complete && i.naturalWidth > 0; },
      null, { timeout: 10000 }).then(() => true).catch(() => false);
    if (!shot) { await p.screenshot({ path: OUT + '/verify.png' }); shot = true; }
    await c.close(); return { t, img };
  };
  const printToken = async () => {
    const [qr] = await Promise.all([page.waitForResponse((x) => x.url().includes('/rpc/card_qr_token'), { timeout: 30000 }),
      page.click('[data-cardprint]')]);
    const token = await qr.json(); await page.waitForSelector('#cprBack'); await settle(); return token;
  };
  const backToFile = async () => { await page.click('#cprBack'); await page.waitForSelector('#cpBack'); await settle(); };

  await page.goto(BASE); await page.waitForSelector('#uid');
  await page.fill('#uid', ADMIN); await page.fill('#pw', PW.admin); await page.click('#loginForm button[type=submit]');
  await page.waitForSelector('#sidebar .nav-item', { state: 'attached', timeout: 25000 }); await nav.loaded(page);

  // a student with photo and English name, and a printed + digital card
  const name = `طالب الرمز ${RUN}`;
  await nav.go(page, 'الطلاب'); await page.fill('#nsName', name); await page.selectOption('#nsFac', '12');
  const [cr] = await Promise.all([page.waitForResponse((x) => x.url().includes('/functions/v1/sis-accounts'), { timeout: 30000 }),
    page.click('#nsSave')]);
  const acc = await cr.json(); await page.waitForTimeout(600);
  await nav.go(page, 'إدارة الأرقام'); await page.fill('#recSearch', name); await page.dispatchEvent('#recSearch', 'change');
  await page.waitForTimeout(600); await nav.loaded(page);
  await page.locator('tr', { hasText: name }).first().locator('[data-openfile]').click();
  await page.waitForSelector('#idFile', { timeout: 30000 }); await settle();
  const png = Buffer.from(await page.evaluate(() => {
    const cv = Object.assign(document.createElement('canvas'), { width: 300, height: 400 });
    const g = cv.getContext('2d'); g.fillStyle = '#975'; g.fillRect(0, 0, 300, 400); return cv.toDataURL('image/png').split(',')[1];
  }), 'base64');
  await rpc('set_person_photo', () => page.setInputFiles('#idFile', { name: 'p.png', mimeType: 'image/png', buffer: png }));
  await page.fill('#idNameEn', 'Code Student'); await rpc('set_person_name_en', () => page.click('#idSave'));
  await nav.go(page, 'إصدار البطاقات'); await page.fill('#csText', name); await page.click('#csGo'); await settle();
  await page.locator('tr', { hasText: name }).first().locator('[data-cardfile]').click(); await page.waitForSelector('#cpBack'); await settle();
  await page.check('[data-kind="digital"]'); await rpc('card_issue', () => page.click('#cpIssue'));
  const cardId = await page.locator('[data-cardact]').first().getAttribute('data-cardact');
  await rpc('card_set_status', () => page.click(`[data-cardact="${cardId}"][data-to="active"]`));

  // ---- the printed card's QR code and the public page ----
  const printed = await printToken();
  check('the printed card carries a QR code with a signed reference (no personal data in it)',
    !!(await page.$('.idcard.back .idc-qr svg')) && /^[0-9a-f]{32}\.\d+\.P0\.[0-9a-f]{24}$/.test(printed), printed);
  await page.screenshot({ path: OUT + '/card-qr.png' });
  let v = await verify(printed);
  check('scanning it opens the public page: valid, with photo, name, role and institution', v.t.includes('بطاقة صالحة')
    && v.t.includes(name) && v.t.includes('Code Student') && v.t.includes('طالب') && v.img);
  check('the public page shows no number at all', !v.t.includes(acc.uid.slice(7)) && !/\d{8,}/.test(v.t));
  v = await verify(printed.slice(0, -1) + (printed.endsWith('a') ? 'b' : 'a'));
  check('a forged code is invalid and reveals nothing', v.t.includes('بطاقة غير صالحة') && !v.t.includes(name));

  // ---- NFC ----
  await backToFile();
  const chip = `04:${parseInt(RUN.slice(-4), 36).toString(16).padStart(4, '0').slice(-4)}:C3:D4:E5:F6`;
  await page.fill(`#nfc-${cardId}`, chip); await rpc('card_bind_nfc', () => page.click(`[data-nfcbind="${cardId}"]`));
  check('an NFC chip is bound; only its last 4 characters are shown', (await text()).includes('شريحة NFC …E5F6'), chip);
  await page.click(`[data-nfcfree="${cardId}"]`); await page.waitForTimeout(1500);
  check('releasing the chip needs a reason', (await page.textContent(`#cmsg-${cardId}`)).includes('السبب'));
  await page.fill(`#why-${cardId}`, 'شريحة تالفة'); await rpc('card_release_nfc', () => page.click(`[data-nfcfree="${cardId}"]`));
  check('the chip is released', !!(await page.$(`#nfc-${cardId}`)));

  // ---- renewing the code invalidates the printed one ----
  await page.fill(`#why-${cardId}`, 'انتشرت صورة البطاقة'); await rpc('card_renew_qr', () => page.click(`[data-qrnew="${cardId}"]`));
  check('after renewing, the old printed code is invalid', (await verify(printed)).t.includes('بطاقة غير صالحة'));
  const renewed = await printToken();
  check('the new printed code is valid', renewed !== printed && (await verify(renewed)).t.includes('بطاقة صالحة'));
  await backToFile();

  // ---- the cardholder's digital card ----
  { const c = await browser.newContext({ ignoreHTTPSErrors: true, viewport: { width: 420, height: 900 } }); const p = await c.newPage();
    await p.goto(`${BASE}/${SLUG}`); await p.waitForSelector('#uid');
    await p.fill('#uid', acc.uid.slice(7)); await p.fill('#pw', acc.temporary_password); await p.click('#loginForm button[type=submit]');
    await p.waitForSelector('#pwForm', { timeout: 25000 });
    const pw = 'Card-' + Math.random().toString(36).slice(2, 12) + 'Q7';
    await p.fill('#pw1', pw); await p.fill('#pw2', pw); await p.click('#pwForm button[type=submit]');
    await p.waitForSelector('#sidebar .nav-item', { state: 'attached', timeout: 25000 }); await nav.loaded(p);
    const [dr] = await Promise.all([p.waitForResponse((x) => x.url().includes('/rpc/my_digital_cards'), { timeout: 30000 }),
      nav.go(p, 'بطاقتي')]);
    const digital = (await dr.json())[0]?.token || '';
    await p.waitForSelector('#myQr svg', { timeout: 15000 }).catch(() => {});
    const pic = await p.waitForFunction(() => { const i = document.querySelector('.idc-photo img'); return i && i.complete && i.naturalWidth > 0; },
      null, { timeout: 10000 }).then(() => true).catch(() => false);
    check('the digital card shows the holder\'s photo', pic);
    check('the cardholder sees the digital card with a QR code', !!(await p.$('#myQr svg')) && (await p.$$('.idcard')).length === 2
      && /\.D\d+\./.test(digital), digital.slice(0, 50));
    await p.screenshot({ path: OUT + '/my-card.png', fullPage: true });
    v = await verify(digital);
    check('the digital code verifies as a digital card', v.t.includes('بطاقة صالحة') && v.t.includes('بطاقة رقمية'));
    await c.close(); }

  // ---- a lost card fails verification ----
  await page.fill(`#why-${cardId}`, 'فُقدت'); await rpc('card_set_status', () => page.click(`[data-cardact="${cardId}"][data-to="lost"]`));
  v = await verify(renewed);
  check('after reporting the loss, its code is invalid ("not active")', v.t.includes('بطاقة غير صالحة') && v.t.includes('غير فعالة'));
  check('no browser errors (card office)', errs.length === 0, errs.join(' | '));
  await browser.close();
  console.log(results.join('\n'));
  console.log(results.every((x) => x.startsWith('PASS')) ? '\nALL PASSED' : '\nSOME FAILED');
})().catch((e) => { console.log(results.join('\n')); console.error('ERROR', e.message); process.exit(1); });
