// Cards phase 1 (docs/cards): numbering set by the institution, search, checks, preview, issue, activation, print, loss,
// replacement (new card number, same person number), automatic suspension when the record ends, the list, the history, and
// the card-office role. Local app + STAGING database. Usage: node tests/e2e-cards-phase1.js <accounts.json> <dir>
const { chromium } = require('playwright');
const nav = require('./nav');
const PW = require(require('path').resolve(process.argv[2]));
const OUT = process.argv[3] || '.';
const BASE = process.env.BASE || 'http://127.0.0.1:8787';
const ADMIN = '101000120263000012';
const TEACHER = '101000120262000018';
const TEACHER_ID = '3e15e85c-793c-46ea-909b-e28587769d64';
const RUN = Date.now().toString(36);
const results = [];
const check = (name, ok, extra = '') => results.push(`${ok ? 'PASS' : 'FAIL'}  ${name}${extra ? '  — ' + extra : ''}`);

(async () => {
  const proxy = process.env.HTTPS_PROXY ? { server: process.env.HTTPS_PROXY, bypass: '127.0.0.1,localhost' } : undefined;
  const browser = await chromium.launch({ proxy });
  const open = async (uid, pw) => {
    const ctx = await browser.newContext({ ignoreHTTPSErrors: true, viewport: { width: 1280, height: 900 } });
    const page = await ctx.newPage(); const errs = []; page.on('pageerror', (e) => errs.push(e.message));
    await page.goto(BASE); await page.waitForSelector('#uid');
    await page.fill('#uid', uid); await page.fill('#pw', pw); await page.click('#loginForm button[type=submit]');
    await page.waitForSelector('#sidebar .nav-item', { state: 'attached', timeout: 25000 }); await nav.loaded(page);
    return { ctx, page, errs };
  };
  const { ctx, page, errs } = await open(ADMIN, PW.admin);
  const text = async () => (await page.textContent('main')).replace(/\s+/g, ' ');
  const settle = async () => { await page.waitForTimeout(600); await nav.loaded(page); await page.waitForTimeout(300); await nav.loaded(page); };
  const rpc = async (name, action) => { await Promise.all([page.waitForResponse((x) => x.url().includes(`/rpc/${name}`), { timeout: 30000 }), action()]); await settle(); };
  const png = async () => Buffer.from(await page.evaluate(() => {
    const cv = Object.assign(document.createElement('canvas'), { width: 300, height: 400 }); const g = cv.getContext('2d');
    g.fillStyle = '#579'; g.fillRect(0, 0, 300, 400); return cv.toDataURL('image/png').split(',')[1]; }), 'base64');

  // ---- numbering: the institution's own sequence ----
  await nav.go(page, 'إعدادات البطاقات'); await page.waitForSelector('#csSave');
  if (!(await page.isDisabled('#csPrefix'))) {
    await page.fill('#csPrefix', 'TU-'); await page.fill('#csStart', '1'); await page.fill('#csDigits', '6');
    await rpc('card_settings_save', () => page.click('#csSave'));
  }
  const sample = (await page.textContent('#csSample')).trim();
  check('the institution sets its own card numbering (prefix + sequence)', /^TU-\d{6}$/.test(sample), sample);

  // ---- a student with a photo and an English name ----
  const name = `طالب البطاقة ${RUN}`;
  await nav.go(page, 'الطلاب'); await page.fill('#nsName', name); await page.selectOption('#nsFac', '12');
  await Promise.all([page.waitForResponse((x) => x.url().includes('/functions/v1/sis-accounts'), { timeout: 30000 }), page.click('#nsSave')]);
  await page.waitForTimeout(600);
  await nav.go(page, 'إدارة الأرقام');
  await page.fill('#recSearch', name); await page.dispatchEvent('#recSearch', 'change'); await page.waitForTimeout(600); await nav.loaded(page);
  await page.locator('tr', { hasText: name }).first().locator('[data-openfile]').click(); await page.waitForSelector('#stSave', { timeout: 30000 });
  await settle();
  await nav.go(page, 'إصدار البطاقات'); await page.fill('#csText', name); await page.click('#csGo'); await settle();
  check('search finds the person; no photo yet, no card', (await text()).includes(name) && (await text()).includes('بلا صورة')
    && (await text()).includes('لا بطاقة'));
  await page.locator('tr', { hasText: name }).first().locator('[data-cardfile]').click(); await page.waitForSelector('#cpBack'); await settle();
  check('the checks stop the issue without a photo and an English name', (await text()).includes('لا توجد صورة معتمدة')
    && (await text()).includes('الاسم بالإنجليزية ناقص') && !(await page.$('#cpIssue')));

  // complete the file in the person's own file (registration office side)
  const openStudentFile = async (selector) => {
    await nav.go(page, 'إدارة الأرقام'); await page.fill('#recSearch', name); await page.dispatchEvent('#recSearch', 'change');
    await page.waitForTimeout(600); await nav.loaded(page);
    await page.locator('tr', { hasText: name }).first().locator('[data-openfile]').click(); await page.waitForSelector(selector, { timeout: 30000 });
    await settle();
  };
  const openCardFile = async () => {
    await nav.go(page, 'إصدار البطاقات'); await page.fill('#csText', name); await page.click('#csGo'); await settle();
    await page.locator('tr', { hasText: name }).first().locator('[data-cardfile]').click(); await page.waitForSelector('#cpBack'); await settle();
  };
  await openStudentFile('#idFile');
  await rpc('set_person_photo', async () => page.setInputFiles('#idFile', { name: 'p.png', mimeType: 'image/png', buffer: await png() }));
  await page.fill('#idNameEn', 'Card Student'); await rpc('set_person_name_en', () => page.click('#idSave'));

  // ---- issue ----
  await openCardFile();
  check('all checks pass and a live preview of both faces is shown', !!(await page.$('#cpIssue')) && (await page.$$('.idcard')).length === 2
    && (await text()).includes('Card Student'));
  await page.check('[data-kind="nfc"]');
  await rpc('card_issue', () => page.click('#cpIssue'));
  const first = (await page.locator('.card h3.id').first().textContent()).trim();
  check('the card is issued with the next number of the sequence, pending', /^TU-\d{6}$/.test(first) && (await text()).includes('قيد الإصدار')
    && (await text()).includes('NFC'), first);
  check('a second card cannot be issued while one is open', !(await page.$('#cpIssue')) && (await text()).includes('للسجل بطاقة مفتوحة'));
  const act = async (to, why) => {
    const id = await page.locator('[data-cardact]').first().getAttribute('data-cardact');
    if (why) await page.fill(`#why-${id}`, why);
    const btn = `[data-cardact="${id}"][data-to="${to}"]`;
    if (to === 'cancelled') await page.click(btn);
    await rpc(to === 'replace' || to === 'renew' ? 'card_replace' : 'card_set_status', () => page.click(btn));
  };
  await act('active');
  check('the card is activated', (await text()).includes('فعالة'));

  // ---- print ----
  await page.click('[data-cardprint]'); await page.waitForSelector('#cprBack'); await settle();
  const faces = await page.textContent('.idcards');
  check('the print view shows both faces with the name, English name, card number and student number', faces.includes(name)
    && faces.includes('Card Student') && faces.includes(first) && faces.includes('صالحة حتى'));
  const size = await page.$eval('.idcard', (e) => [e.getBoundingClientRect().width, e.getBoundingClientRect().height]);
  check('the card has the ID-1 proportions (85.6 × 54 mm)', Math.abs(size[0] / size[1] - 85.6 / 54) < 0.02, size.join('×'));
  await page.screenshot({ path: OUT + '/card-print.png' });
  await page.click('#cprBack'); await page.waitForSelector('#cpBack'); await settle();

  // ---- loss and replacement ----
  await act('lost', 'فقدها الطالب');
  check('reporting the loss closes the card', (await text()).includes('مفقودة'));
  await act('replace', 'بدل ضائع');
  const second = (await page.locator('.card h3.id').first().textContent()).trim();
  check('the replacement has a new card number, issue 2; the old card is kept as replaced', /^TU-\d{6}$/.test(second) && second !== first
    && (await text()).includes('الإصدار 2') && (await text()).includes('مستبدلة'), `${first} → ${second}`);
  const hist = await text();
  check('the history lists every step', ['إصدار', 'تفعيل', 'إبلاغ فقدان', 'استبدال'].every((w) => hist.includes(w)));
  await act('active');

  // ---- list and history ----
  await nav.go(page, 'كل البطاقات'); await page.selectOption('#clStatus', 'replaced'); await settle();
  check('the list filters by status (the replaced card is there)', (await text()).includes(first));
  await nav.go(page, 'سجل البطاقات'); await page.fill('#lgText', name); await page.click('#lgGo'); await settle();
  check('the card history is searchable', (await text()).includes(second) && (await text()).includes('إبلاغ فقدان'));
  await nav.go(page, 'لوحة البطاقات');
  check('the dashboard shows the counts and the next number', (await text()).includes('بطاقات فعالة') && (await text()).includes('رقم البطاقة التالي'));

  // ---- the record ends: the card is suspended automatically (C3) ----
  await openStudentFile('[data-step]');
  const sid = await page.locator('[data-step]').first().getAttribute('data-step');
  await page.selectOption(`#ev-${sid}`, 'GRADUATED'); await rpc('sis_student_event', () => page.click(`[data-step="${sid}"]`));
  await openCardFile();
  check('when the record ends (graduation) the card is suspended automatically', (await text()).includes('إيقاف تلقائي')
    && (await text()).includes('موقوفة'));

  // ---- the card-office role ----
  await nav.go(page, 'الكادر الإداري');
  await page.selectOption('#grantTeacher', TEACHER_ID); await page.selectOption('#grantRole', 'card_officer'); await page.click('#grantSave'); await settle();
  check('the admin grants the card-office role', (await text()).includes('الهويات والبطاقات'));
  check('no browser errors (admin)', errs.length === 0, errs.join(' | '));
  await ctx.close();
  { const t = await open(TEACHER, PW.teacher);
    const menu = await nav.menuText(t.page);
    check('the card officer sees the cards section but not the numbering settings', menu.includes('إصدار البطاقات') && !menu.includes('إعدادات البطاقات'));
    await nav.go(t.page, 'إصدار البطاقات'); await t.page.fill('#csText', name); await t.page.click('#csGo');
    await t.page.waitForTimeout(1200); await nav.loaded(t.page);
    check('the card officer finds people', (await t.page.textContent('main')).includes(name));
    await t.ctx.close(); }
  { const a = await open(ADMIN, PW.admin);   // clean up: revoke the role again
    await nav.go(a.page, 'الكادر الإداري');
    const row = a.page.locator('tr', { hasText: 'الهويات والبطاقات' }).first();
    if (await row.count()) { await row.locator('[data-staffoff]').click(); await row.locator('[data-staffoff]').click(); await a.page.waitForTimeout(1500); }
    await a.ctx.close(); }

  await browser.close();
  console.log(results.join('\n'));
  console.log(results.every((x) => x.startsWith('PASS')) ? '\nALL PASSED' : '\nSOME FAILED');
})().catch((e) => { console.log(results.join('\n')); console.error('ERROR', e.message); process.exit(1); });
