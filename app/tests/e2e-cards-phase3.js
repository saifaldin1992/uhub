// Cards phase 3 (docs/cards 04–05): zones and access points, a registered device (token shown once), entry policies, a
// student's NFC card, and a DEVICE SIMULATOR speaking the device interface (access-devices): sync snapshot, online decision,
// events stored once, acknowledgement; an exception opens a zone; suspending the card is denied and shown as not yet applied
// until the device acknowledges. Local app + STAGING database. Usage: node tests/e2e-cards-phase3.js <accounts.json> <dir>
const { chromium } = require('playwright');
const crypto = require('crypto');
const nav = require('./nav');
const PW = require(require('path').resolve(process.argv[2]));
const OUT = process.argv[3] || '.';
const BASE = process.env.BASE || 'http://127.0.0.1:8787';
const ADMIN = '101000120263000012';
const RUN = Date.now().toString(36);
const TAG = RUN.slice(-5).toUpperCase();
const UID = `04${crypto.randomBytes(5).toString('hex').toUpperCase()}`;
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

  // ---- zones and a device ----
  await nav.go(page, 'المناطق ونقاط الوصول');
  const zone = async (parentLabel, kind, code, name) => {
    if (parentLabel) await page.selectOption('#zParent', { label: parentLabel });
    await page.selectOption('#zKind', kind); await page.fill('#zCode', code); await page.fill('#zName', name);
    await rpc('access_zone_save', () => page.click('#zSave'));
  };
  await zone(null, 'campus', `C${TAG}`, `حرم ${TAG}`);
  await zone(`حرم ${TAG}`, 'building', `B${TAG}`, `مبنى ${TAG}`);
  await zone(`حرم ${TAG}`, 'area', `A${TAG}`, `منطقة خاصة ${TAG}`);
  check('zones are created as a tree', (await text()).includes(`— مبنى ${TAG}`) && (await text()).includes(`— منطقة خاصة ${TAG}`));
  await nav.go(page, 'الأجهزة والمزامنة');
  await page.fill('#dName', `قارئ ${TAG}`); await rpc('device_register', () => page.click('#dSave'));
  const token = (await page.textContent('#devToken').catch(() => '')).trim();
  check('registering a device shows its secret token once', /^[0-9a-f]{48}$/.test(token));
  await nav.go(page, 'الأجهزة والمزامنة');
  check('the token is not shown again', !(await page.$('#devToken')));
  await nav.go(page, 'المناطق ونقاط الوصول');
  const point = async (zoneLabel, name, dir) => {
    await page.selectOption('#pZone', { label: zoneLabel }); await page.fill('#pName', name); await page.selectOption('#pDev', { label: `قارئ ${TAG}` });
    if (dir) await page.check('#pDir');
    await rpc('access_point_save', () => page.click('#pSave'));
  };
  await point(`— مبنى ${TAG}`, `باب ${TAG}`, true);
  await point(`— منطقة خاصة ${TAG}`, `باب خاص ${TAG}`, false);
  check('access points are added with their device', (await text()).includes(`باب ${TAG}`) && (await text()).includes('يحدد الدخول والخروج'));

  // ---- a policy: students may enter the building at any time (for a test independent of the clock) ----
  await nav.go(page, 'سياسات الدخول');
  await page.selectOption('#rCat', '1'); await page.selectOption('#rZone', { label: `مبنى ${TAG} (مبنى)` });
  await page.fill('#rFrom', '00:00'); await page.fill('#rTo', '23:59');
  for (const d of ['5', '6']) await page.check(`[data-rday="${d}"]`);
  await rpc('access_rule_add', () => page.click('#rSave'));
  check('the admin adds an entry rule for students', (await text()).includes(`مبنى ${TAG}`) && (await text()).includes('كل الأيام'));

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
  await page.check('[data-kind="nfc"]'); await rpc('card_issue', () => page.click('#cpIssue'));
  const cardId = await page.locator('[data-cardact]').first().getAttribute('data-cardact');
  await rpc('card_set_status', () => page.click(`[data-cardact="${cardId}"][data-to="active"]`));
  await page.fill(`#nfc-${cardId}`, UID); await rpc('card_bind_nfc', () => page.click(`[data-nfcbind="${cardId}"]`));

  // ---- the device simulator ----
  const device = async (body, tok = token) => {
    const r = await ctx.request.post(fnUrl, { headers: { 'x-device-token': tok, 'content-type': 'application/json' }, data: body });
    return { status: r.status(), body: await r.json().catch(() => ({})) };
  };
  const hash = crypto.createHash('sha256').update(`022:${UID}`).digest('hex');
  let res = await device({ action: 'sync' });
  const door = (res.body.points || []).find((p) => p.name === `باب ${TAG}`);
  const special = (res.body.points || []).find((p) => p.name === `باب خاص ${TAG}`);
  check('the device downloads its snapshot: its points and the allowed chip (as a hash)', res.status === 200 && door
    && door.allowed.some((a) => a.uid_hash === hash) && !special?.allowed.some((a) => a.uid_hash === hash), `version ${res.body.version}`);
  check('the snapshot carries no names or numbers', !JSON.stringify(res.body).includes(name) && !JSON.stringify(res.body).includes(acc.uid));
  res = await device({ action: 'check', point_id: door.id, uid: UID.match(/../g).join(':') });
  check('online decision at the building door → allowed', res.body.result === 'allow', JSON.stringify(res.body));
  res = await device({ action: 'check', point_id: special.id, uid: UID });
  check('the private area without permission → refused (no permission)', res.body.result === 'deny' && res.body.reason === 'NO_PERMISSION');
  res = await device({ action: 'events', events: [
    { event_id: `${RUN}-1`, point_id: door.id, uid: UID, direction: 'in' },
    { event_id: `${RUN}-1`, point_id: door.id, uid: UID, direction: 'in' },
    { event_id: `${RUN}-2`, point_id: special.id, uid: UID, direction: 'in' }] });
  check('events are stored, a resent event only once', res.body.stored === 2 && res.body.duplicates === 1, JSON.stringify(res.body));
  check('an unknown device token is refused', (await device({ action: 'sync' }, 'f'.repeat(48))).status === 401);

  // ---- an exception opens the private area ----
  await nav.go(page, 'الاستثناءات'); await page.fill('#gFind', name); await page.click('#gFindGo'); await settle();
  await page.selectOption('#gPerson', { index: 1 }); await page.selectOption('#gZone', { label: `منطقة خاصة ${TAG} (منطقة)` });
  await page.fill('#gTo', new Date(Date.now() + 7 * 864e5).toISOString().slice(0, 10)); await page.selectOption('#gReason', 'MOBILITY');
  await page.fill('#gBy', 'معاون العميد'); await page.fill('#gRef', `م/${TAG}`);
  await rpc('access_grant_add', () => page.click('#gSave'));
  check('the exception is recorded with a reason code and the approver', (await text()).includes('ظرف حركي') && (await text()).includes('معاون العميد'));
  res = await device({ action: 'check', point_id: special.id, uid: UID });
  check('with the exception, the private area → allowed', res.body.result === 'allow', JSON.stringify(res.body));

  // ---- synchronisation status ----
  res = await device({ action: 'sync' }); await device({ action: 'ack', version: res.body.version });
  await nav.go(page, 'الأجهزة والمزامنة');
  check('after acknowledging, the device shows as synchronised', (await page.locator('tr', { hasText: `قارئ ${TAG}` }).textContent()).includes('متزامن'));
  await openCardFile();
  await page.fill(`#why-${cardId}`, 'مخالفة'); await rpc('card_set_status', () => page.click(`[data-cardact="${cardId}"][data-to="suspended"]`));
  check('suspending the card shows it has not reached every device yet', (await text()).includes('الباقي لم يطبقه بعد'));
  res = await device({ action: 'check', point_id: door.id, uid: UID });
  check('the suspended card is refused at the door', res.body.result === 'deny' && res.body.reason === 'CARD_NOT_ACTIVE');
  res = await device({ action: 'sync' });
  check('the new snapshot no longer contains the chip', !(res.body.points || []).some((p) => p.allowed.some((a) => a.uid_hash === hash)));

  // ---- events screen ----
  await nav.go(page, 'أحداث الدخول'); await page.fill('#evText', name); await page.click('#evGo'); await settle();
  check('the events screen shows the allowed and refused entries', (await text()).includes('مسموح') && (await text()).includes('مرفوض')
    && (await text()).includes('لا صلاحية للمنطقة') && (await text()).includes('دخول'));
  await page.screenshot({ path: OUT + '/access-events.png', fullPage: true });
  // tidy up: switch the simulated device off so it does not count as a device that never synchronises
  await nav.go(page, 'الأجهزة والمزامنة');
  await rpc('device_set_active', () => page.locator('tr', { hasText: `قارئ ${TAG}` }).locator('[data-devact]').click());
  check('no browser errors', errs.length === 0, errs.join(' | '));
  await browser.close();
  console.log(results.join('\n'));
  console.log(results.every((x) => x.startsWith('PASS')) ? '\nALL PASSED' : '\nSOME FAILED');
})().catch((e) => { console.log(results.join('\n')); console.error('ERROR', e.message); process.exit(1); });
