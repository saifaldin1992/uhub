// Card fees (decision 12, migration 0057): the first card is free; the admin sets the fees; a lost student card is replaced
// and the fine goes to the student's financial record (الأقساط الدراسية); a replacement for the institution's own reason is
// free. Local app + STAGING database. Usage: node tests/e2e-card-fees.js <accounts.json> <dir>
const { chromium } = require('playwright');
const nav = require('./nav');
const PW = require(require('path').resolve(process.argv[2]));
const OUT = process.argv[3] || '.';
const BASE = process.env.BASE || 'http://127.0.0.1:8787';
const ADMIN = '101000120263000012';
const RUN = Date.now().toString(36);
const TAG = RUN.slice(-5).toUpperCase();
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
  await page.goto(BASE); await page.waitForSelector('#uid');
  const fnUrl = `${await page.evaluate(() => window.UHUB_CONFIG.supabaseUrl)}/functions/v1/access-devices`;
  await page.fill('#uid', ADMIN); await page.fill('#pw', PW.admin); await page.click('#loginForm button[type=submit]');
  await page.waitForSelector('#sidebar .nav-item', { state: 'attached', timeout: 25000 }); await nav.loaded(page);

  await nav.go(page, 'إعدادات البطاقات');
  await page.fill('#cfReplace', '5000'); await page.fill('#cfPhoto', '2500');
  await rpc('card_fees_save', () => page.click('#cfSave'));
  check('the admin sets the card fees', (await page.inputValue('#cfReplace')) === '5000' && (await page.inputValue('#cfPhoto')) === '2500');

  // ---- a student with an NFC card ----
  const name = `طالب الدخول ${RUN}`;
  await nav.go(page, 'الطلاب'); await page.fill('#nsName', name); await page.selectOption('#nsFac', '12');
  const [cr] = await Promise.all([page.waitForResponse((x) => x.url().includes('/functions/v1/sis-accounts'), { timeout: 30000 }),
    page.click('#nsSave')]);
  const acc = await cr.json(); await page.waitForTimeout(600);
  await nav.go(page, 'إدارة الأرقام'); await page.fill('#recSearch', name); await page.dispatchEvent('#recSearch', 'change');
  await page.waitForTimeout(600); await nav.loaded(page);
  await page.locator('tr', { hasText: name }).first().locator('[data-openfile]').click(); await page.waitForSelector('#idFile', { timeout: 30000 });
  await settle();
  const png = Buffer.from(await page.evaluate(() => {
    const cv = Object.assign(document.createElement('canvas'), { width: 300, height: 400 });
    const g = cv.getContext('2d'); g.fillStyle = '#597'; g.fillRect(0, 0, 300, 400); return cv.toDataURL('image/png').split(',')[1];
  }), 'base64');
  await rpc('set_person_photo', () => page.setInputFiles('#idFile', { name: 'p.png', mimeType: 'image/png', buffer: png }));
  await page.fill('#idNameEn', 'Access Student'); await rpc('set_person_name_en', () => page.click('#idSave'));
  const openCardFile = async () => {
    await nav.go(page, 'إصدار البطاقات'); await page.fill('#csText', name); await page.click('#csGo'); await settle();
    await page.locator('tr', { hasText: name }).first().locator('[data-cardfile]').click(); await page.waitForSelector('#cpBack'); await settle();
  };
  await openCardFile();
  await rpc('card_issue', () => page.click('#cpIssue'));
  const cardId = await page.locator('[data-cardact]').first().getAttribute('data-cardact');
  await rpc('card_set_status', () => page.click(`[data-cardact="${cardId}"][data-to="active"]`));

  const feesOf = () => page.evaluate(async (pid) => {
    const { db } = await import('/js/data/client.js');
    const { data } = await db.from('student_fees').select('amount_iqd,description').eq('student_id', pid);
    return data || [];
  }, acc.person_id);
  check('the first card is issued free', (await feesOf()).length === 0);
  await page.fill(`#why-${cardId}`, 'أبلغ الطالب بفقدانها'); await rpc('card_set_status', () => page.click(`[data-cardact="${cardId}"][data-to="lost"]`));
  await page.fill(`#why-${cardId}`, 'بدل فاقد بطلب الطالب');
  check('replacing a lost card proposes «بدل فاقد»', (await page.inputValue(`#cause-${cardId}`)) === 'lost');
  await rpc('card_replace', () => page.click(`[data-cardact="${cardId}"][data-to="replace"]`));
  const newId = await page.locator('[data-cardact]').first().getAttribute('data-cardact');
  check('the replacement card is issued and the fine is noted in the card history', newId !== cardId
    && (await text()).includes('5000 د.ع أُضيفت إلى السجل المالي'));
  await rpc('card_set_status', () => page.click(`[data-cardact="${newId}"][data-to="active"]`));
  await page.fill(`#why-${newId}`, 'خطأ في بيانات الطباعة من الشعبة'); await page.selectOption(`#cause-${newId}`, 'other');
  await rpc('card_replace', () => page.click(`[data-cardact="${newId}"][data-to="replace"]`));
  const fees = await feesOf();
  check('exactly one fine in the student record (the institution\'s own reason is free)', fees.length === 1
    && Number(fees[0].amount_iqd) === 5000 && fees[0].description.includes('بدل فاقد'), JSON.stringify(fees));
  await nav.go(page, 'إعدادات البطاقات');
  await page.fill('#cfReplace', '0'); await page.fill('#cfPhoto', '0'); await rpc('card_fees_save', () => page.click('#cfSave'));
  check('no browser errors', errs.length === 0, errs.join(' | '));
  await browser.close();
  console.log(results.join('\n'));
  console.log(results.every((x) => x.startsWith('PASS')) ? '\nALL PASSED' : '\nSOME FAILED');
})().catch((e) => { console.log(results.join('\n')); console.error('ERROR', e.message); process.exit(1); });
