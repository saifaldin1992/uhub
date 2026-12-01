// Cards phase 4 (docs/cards 11): elevators — an elevator with floors and a reader on an elevator controller, a policy for
// faculty, a student's permission on ONE floor (reason code, approver, reference); an ELEVATOR SIMULATOR asks per floor:
// the allowed floor opens, the others and the elevator as a whole are refused; the event keeps the floor. The exception is
// counted on the dashboard while it ends within 14 days, is renewed, gets a private document, and is cancelled.
// Local app + STAGING database. Usage: node tests/e2e-cards-phase4.js <accounts.json> <dir>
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
const day = (n) => new Date(Date.now() + n * 864e5).toISOString().slice(0, 10);
const results = [];
const check = (name, ok, extra = '') => results.push(`${ok ? 'PASS' : 'FAIL'}  ${name}${extra ? '  — ' + extra : ''}`);

(async () => {
  const proxy = process.env.HTTPS_PROXY ? { server: process.env.HTTPS_PROXY, bypass: '127.0.0.1,localhost' } : undefined;
  const browser = await chromium.launch({ proxy });
  const ctx = await browser.newContext({ ignoreHTTPSErrors: true, viewport: { width: 1280, height: 900 } });
  const page = await ctx.newPage(); global.pg = page; const errs = []; page.on('pageerror', (e) => errs.push(e.message));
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

  // ---- an elevator with three floors, its controller and reader ----
  await nav.go(page, 'الأجهزة والمزامنة');
  await page.fill('#dName', `تحكم مصاعد ${TAG}`); await page.selectOption('#dKind', 'elevator_controller');
  await rpc('device_register', () => page.click('#dSave'));
  const token = (await page.textContent('#devToken').catch(() => '')).trim();
  check('an elevator controller is registered (token shown once)', /^[0-9a-f]{48}$/.test(token));
  await nav.go(page, 'المناطق ونقاط الوصول');
  const zone = async (parentLabel, kind, code, name) => {
    if (parentLabel) await page.selectOption('#zParent', { label: parentLabel });
    await page.selectOption('#zKind', kind); await page.fill('#zCode', code); await page.fill('#zName', name);
    await rpc('access_zone_save', () => page.click('#zSave'));
  };
  await zone(null, 'campus', `C${TAG}`, `حرم ${TAG}`);
  await zone(`حرم ${TAG}`, 'elevator', `E${TAG}`, `مصعد ${TAG}`);
  for (const n of [1, 2, 3]) await zone(`— مصعد ${TAG}`, 'floor', `F${n}${TAG}`, `الطابق ${n} ${TAG}`);
  await page.selectOption('#pZone', { label: `— مصعد ${TAG}` }); await page.fill('#pName', `قارئ مصعد ${TAG}`);
  await page.selectOption('#pKind', 'elevator_reader'); await page.selectOption('#pDev', { label: `تحكم مصاعد ${TAG}` });
  await rpc('access_point_save', () => page.click('#pSave'));
  await nav.go(page, 'سياسات الدخول');
  await page.selectOption('#rCat', '2'); await page.selectOption('#rZone', { label: `مصعد ${TAG} (مصعد)` });
  await page.fill('#rFrom', '00:00'); await page.fill('#rTo', '23:59');
  for (const d of ['5', '6']) await page.check(`[data-rday="${d}"]`);
  await rpc('access_rule_add', () => page.click('#rSave'));
  await nav.go(page, 'المصاعد');
  const t0 = await text();
  check('the elevators screen shows the elevator, its floors, reader and policy', t0.includes(`مصعد ${TAG}`) && t0.includes(`الطابق 2 ${TAG}`)
    && t0.includes(`قارئ مصعد ${TAG}`) && t0.includes('هيئة تدريسية'));

  // ---- a student with an NFC card ----
  const name = `طالب المصعد ${RUN}`;
  await nav.go(page, 'الطلاب'); await page.fill('#nsName', name); await page.selectOption('#nsFac', '12');
  await Promise.all([page.waitForResponse((x) => x.url().includes('/functions/v1/sis-accounts'), { timeout: 30000 }), page.click('#nsSave')]);
  await page.waitForTimeout(600);
  await nav.go(page, 'إدارة الأرقام'); await page.fill('#recSearch', name); await page.dispatchEvent('#recSearch', 'change');
  await page.waitForTimeout(600); await nav.loaded(page);
  await page.locator('tr', { hasText: name }).first().locator('[data-openfile]').click(); await page.waitForSelector('#idFile', { timeout: 30000 });
  await settle();
  const png = Buffer.from(await page.evaluate(() => {
    const cv = Object.assign(document.createElement('canvas'), { width: 300, height: 400 });
    const g = cv.getContext('2d'); g.fillStyle = '#579'; g.fillRect(0, 0, 300, 400); return cv.toDataURL('image/png').split(',')[1];
  }), 'base64');
  await rpc('set_person_photo', () => page.setInputFiles('#idFile', { name: 'p.png', mimeType: 'image/png', buffer: png }));
  await page.fill('#idNameEn', 'Elevator Student'); await rpc('set_person_name_en', () => page.click('#idSave'));
  await nav.go(page, 'إصدار البطاقات'); await page.fill('#csText', name); await page.click('#csGo'); await settle();
  await page.locator('tr', { hasText: name }).first().locator('[data-cardfile]').click(); await page.waitForSelector('#cpBack'); await settle();
  await page.check('[data-kind="nfc"]'); await rpc('card_issue', () => page.click('#cpIssue'));
  const cardId = await page.locator('[data-cardact]').first().getAttribute('data-cardact');
  await rpc('card_set_status', () => page.click(`[data-cardact="${cardId}"][data-to="active"]`));
  await page.fill(`#nfc-${cardId}`, UID); await rpc('card_bind_nfc', () => page.click(`[data-nfcbind="${cardId}"]`));

  // ---- the simulator before any permission ----
  const device = async (body) => {
    const r = await ctx.request.post(fnUrl, { headers: { 'x-device-token': token, 'content-type': 'application/json' }, data: body });
    return { status: r.status(), body: await r.json().catch(() => ({})) };
  };
  const hash = crypto.createHash('sha256').update(`022:${UID}`).digest('hex');
  let res = await device({ action: 'sync' });
  const reader = (res.body.points || []).find((p) => p.name === `قارئ مصعد ${TAG}`);
  check('the reader\'s snapshot lists its three floors', reader?.floors?.length === 3, JSON.stringify(reader?.floors?.map((f) => f.code)));
  res = await device({ action: 'check', point_id: reader.id, uid: UID, floor: `F2${TAG}` });
  check('a student without permission → refused at floor 2', res.body.result === 'deny' && res.body.reason === 'NO_PERMISSION');

  // ---- a permission for floor 2 only, ending within 14 days ----
  await nav.go(page, 'المصاعد'); await page.fill('#elFind', name); await page.click('#elFindGo'); await settle();
  await page.selectOption('#elLift', { label: `مصعد ${TAG}` }); await settle();
  await page.selectOption('#elPerson', { index: 1 }); await page.fill('#elTo', day(10)); await page.selectOption('#elReason', 'MOBILITY');
  await page.fill('#elBy', 'معاون العميد'); await page.fill('#elRef', `م/${TAG}`);
  await page.locator('label', { hasText: `الطابق 2 ${TAG}` }).locator('input').check();
  await rpc('access_grant_add', () => page.click('#elSave'));
  const row = () => page.locator('tr', { hasText: name }).first();
  check('the floor permission is listed with reason code and approver, marked as ending soon',
    (await row().textContent()).includes(`الطابق 2 ${TAG}`) && (await row().textContent()).includes('ظرف حركي')
    && (await row().textContent()).includes('معاون العميد') && (await row().textContent()).includes('ينتهي قريباً'));
  const grantId = await row().locator('[data-grantrenew]').getAttribute('data-grantrenew');
  res = await device({ action: 'sync' });
  const floors = (res.body.points || []).find((p) => p.id === reader.id)?.floors || [];
  const has = (code) => floors.find((f) => f.code === code)?.allowed.some((a) => a.uid_hash === hash);
  check('the snapshot allows the chip on floor 2 only', has(`F2${TAG}`) && !has(`F1${TAG}`) && !has(`F3${TAG}`));
  check('the snapshot carries no names, reasons or approvers', !JSON.stringify(res.body).includes(name)
    && !JSON.stringify(res.body).includes('MOBILITY') && !JSON.stringify(res.body).includes('معاون'));
  res = await device({ action: 'check', point_id: reader.id, uid: UID, floor: `F2${TAG}` });
  check('choosing floor 2 → allowed', res.body.result === 'allow', JSON.stringify(res.body));
  res = await device({ action: 'check', point_id: reader.id, uid: UID, floor: `F3${TAG}` });
  check('choosing floor 3 → refused', res.body.result === 'deny' && res.body.reason === 'NO_PERMISSION');
  res = await device({ action: 'check', point_id: reader.id, uid: UID });
  check('the elevator as a whole (no floor) → refused', res.body.result === 'deny');
  res = await device({ action: 'events', events: [
    { event_id: `${RUN}-1`, point_id: reader.id, uid: UID, floor: `F2${TAG}`, direction: 'unknown' },
    { event_id: `${RUN}-2`, point_id: reader.id, uid: UID, floor: `F3${TAG}`, direction: 'unknown' }] });
  check('elevator events are stored with the floor', res.body.stored === 2, JSON.stringify(res.body));

  // ---- dashboard, renewal, document ----
  await nav.go(page, 'لوحة البطاقات');
  const tile = await page.locator('.stat', { hasText: 'استثناءات تنتهي خلال 14 يوماً' }).locator('.n').textContent();
  check('the dashboard counts exceptions ending within 14 days', Number(tile) >= 1, tile);
  await nav.go(page, 'المصاعد');
  await page.fill(`#rn-${grantId}`, day(3)); await page.fill(`#rb-${grantId}`, 'العميد');
  await rpc('access_grant_renew', () => page.click(`[data-grantrenew="${grantId}"]`));
  check('renewing to an earlier date is refused', (await page.textContent(`#gm-${grantId}`)).includes('بعد الحالي'));
  await page.fill(`#rn-${grantId}`, day(120)); await page.fill(`#rb-${grantId}`, 'العميد');
  await rpc('access_grant_renew', () => page.click(`[data-grantrenew="${grantId}"]`));
  check('renewing records the count and clears «ending soon»', (await row().textContent()).includes('جُدِّد 1 مرة')
    && !(await row().textContent()).includes('ينتهي قريباً'));
  const pdf = Buffer.from('%PDF-1.4\n1 0 obj<</Type/Catalog>>endobj\ntrailer<</Root 1 0 R>>\n%%EOF\n');
  await page.setInputFiles(`#gd-${grantId}`, { name: 'approval.pdf', mimeType: 'application/pdf', buffer: pdf });
  await rpc('access_grant_set_doc', () => page.click(`[data-grantattach="${grantId}"]`));
  check('a supporting document is attached (opened on demand only)', await row().locator('[data-grantdoc]').count() === 1);
  // headless Chromium downloads a PDF instead of showing it, so the check is the request the new tab makes
  const [tab] = await Promise.all([page.waitForEvent('popup'), row().locator('[data-grantdoc]').click()]);
  const asked = await tab.waitForRequest(/\/object\/sign\/access-docs\//, { timeout: 20000 }).catch(() => null);
  check('the document opens in a new tab by a short-lived private link', !!asked);
  await tab.close().catch(() => {});
  await page.screenshot({ path: OUT + '/access-elevators.png', fullPage: true });

  // ---- events screen, cancel ----
  await nav.go(page, 'أحداث الدخول'); await page.fill('#evText', name); await page.click('#evGo'); await settle();
  check('the events screen shows the floor', (await text()).includes(`طابق F2${TAG}`) && (await text()).includes(`طابق F3${TAG}`));
  await nav.go(page, 'المصاعد');
  await rpc('access_grant_revoke', () => page.click(`[data-grantoff="${grantId}"]`));
  res = await device({ action: 'check', point_id: reader.id, uid: UID, floor: `F2${TAG}` });
  check('after cancelling, floor 2 → refused', res.body.result === 'deny');
  await nav.go(page, 'الأجهزة والمزامنة');
  await rpc('device_set_active', () => page.locator('tr', { hasText: `تحكم مصاعد ${TAG}` }).locator('[data-devact]').click());
  check('no browser errors', errs.length === 0, errs.join(' | '));
  await browser.close();
  console.log(results.join('\n'));
  console.log(results.every((x) => x.startsWith('PASS')) ? '\nALL PASSED' : '\nSOME FAILED');
})().catch(async (e) => { console.log(results.join('\n')); await (global.pg?.screenshot({ path: OUT + '/p4-fail.png', fullPage: true }) || 0); console.error('ERROR', e.message); process.exit(1); });
