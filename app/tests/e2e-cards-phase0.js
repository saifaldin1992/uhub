// Cards phase 0 (docs/cards, C1): the person's photo and English name in the person's own file. The admin uploads a
// photo (shrunk to JPEG in the browser, stored privately, read through a short-lived link), replaces it (the first stays
// in the history), and sets the English name (an Arabic name is refused). Local app + STAGING database.
// Usage: node tests/e2e-cards-phase0.js <accounts.json> <screenshot-dir>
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
  const settle = async () => { await page.waitForTimeout(500); await nav.loaded(page); await page.waitForTimeout(300); await nav.loaded(page); };
  // a test image drawn in the browser (PNG, larger than the 600 × 800 limit, so the shrinking is exercised)
  const png = async (color) => Buffer.from(await page.evaluate((c) => {
    const cv = Object.assign(document.createElement('canvas'), { width: 1200, height: 1600 });
    const g = cv.getContext('2d'); g.fillStyle = c; g.fillRect(0, 0, 1200, 1600);
    return cv.toDataURL('image/png').split(',')[1];
  }, color), 'base64');

  await page.goto(BASE); await page.waitForSelector('#uid');
  await page.fill('#uid', ADMIN); await page.fill('#pw', PW.admin); await page.click('#loginForm button[type=submit]');
  await page.waitForSelector('#sidebar .nav-item', { state: 'attached', timeout: 25000 }); await nav.loaded(page);

  const name = `طالب الصورة ${RUN}`;
  await nav.go(page, 'الطلاب'); await page.fill('#nsName', name); await page.selectOption('#nsFac', '12');
  const [r] = await Promise.all([page.waitForResponse((x) => x.url().includes('/functions/v1/sis-accounts'), { timeout: 30000 }),
    page.click('#nsSave')]);
  const acc = await r.json(); await page.waitForTimeout(600);
  await nav.go(page, 'إدارة الأرقام');
  await page.fill('#recSearch', name); await page.dispatchEvent('#recSearch', 'change'); await page.waitForTimeout(600); await nav.loaded(page);
  await page.locator('tr', { hasText: name }).first().locator('[data-openfile]').click();
  await page.waitForSelector('#stSave', { timeout: 30000 }); await settle();
  check('the student file shows the identity card with no photo yet', (await page.textContent('main')).includes('لا توجد صورة معتمدة بعد')
    && !!(await page.$('#idFile')), (await page.textContent('main')).replace(/\s+/g, ' ').slice(0, 120));

  const upload = async (color) => {
    const [res] = await Promise.all([page.waitForResponse((x) => x.url().includes('/storage/v1/object/'), { timeout: 30000 }),
      page.setInputFiles('#idFile', { name: 'photo.png', mimeType: 'image/png', buffer: await png(color) })]);
    if (!res.ok()) console.log('UPLOAD', res.status(), await res.text());
    await page.waitForTimeout(1500); await settle();
  };
  await upload('#3a6');
  const src1 = await page.getAttribute('img#idPhoto', 'src').catch(() => null);
  const img = src1 ? await page.evaluate(async (u) => {
    const res = await fetch(u); const b = await res.blob();
    const bmp = await createImageBitmap(b); return { status: res.status, type: b.type, w: bmp.width, h: bmp.height };
  }, src1) : null;
  check('the photo is stored privately and shown through a signed, short-lived link', !!src1 && /token=/.test(src1) && img?.status === 200,
    JSON.stringify(img));
  check('the photo was shrunk to a JPEG of at most 600 × 800', img?.type === 'image/jpeg' && img.w <= 600 && img.h <= 800);
  await upload('#a36');
  const src2 = await page.getAttribute('img#idPhoto', 'src').catch(() => null);
  check('a new photo replaces the current one', !!src2 && src2.split('?')[0] !== src1.split('?')[0]);
  const shown = await page.waitForFunction(() => { const i = document.getElementById('idPhoto'); return i && i.complete && i.naturalWidth > 0; },
    null, { timeout: 15000 }).then(() => true).catch(() => false);
  check('the photo is displayed in the page', shown);

  await page.fill('#idNameEn', 'علي حسن'); await page.click('#idSave'); await page.waitForTimeout(1200);
  check('an Arabic text is refused as the English name', (await page.textContent('#idMsg')).includes('الاسم بالإنجليزية'));
  await Promise.all([page.waitForResponse((x) => x.url().includes('/rpc/set_person_name_en'), { timeout: 30000 }),
    page.fill('#idNameEn', `Ali  Hasan ${RUN.replace(/\d/g, 'x')}`).then(() => page.click('#idSave'))]);
  await settle();
  check('the English name is saved (extra spaces removed)', (await page.inputValue('#idNameEn')) === `Ali Hasan ${RUN.replace(/\d/g, 'x')}`);
  await page.screenshot({ path: OUT + '/identity.png', fullPage: false });
  check('no browser errors', errs.length === 0, errs.join(' | '));
  await browser.close();
  console.log(results.join('\n'));
  console.log(`PERSON ${acc.person_id}`);
  console.log(results.every((x) => x.startsWith('PASS')) ? '\nALL PASSED' : '\nSOME FAILED');
})().catch((e) => { console.log(results.join('\n')); console.error('ERROR', e.message); process.exit(1); });
