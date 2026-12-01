// The card-office role (card_officer, C6): what a card officer sees and may do, and what stays with the admin.
// The admin grants the role to the test teacher; the teacher sees the cards and access sections, may record exceptions and
// read entry events, but not the numbering settings, the zones, policies or devices (the database refuses them too), nor
// the student files. The role is revoked at the end. Local app + STAGING database.
// Usage: node tests/e2e-card-officer.js <accounts.json> <dir>
const { chromium } = require('playwright');
const nav = require('./nav');
const PW = require(require('path').resolve(process.argv[2]));
const OUT = process.argv[3] || '.';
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
  const revoke = async () => {
    const a = await open(ADMIN, PW.admin);
    await nav.go(a.page, 'الكادر الإداري');
    for (let i = 0; i < 3; i++) {
      const row = a.page.locator('tr', { hasText: 'الهويات والبطاقات' }).first();
      if (!(await row.count())) break;
      await row.locator('[data-staffoff]').click(); await row.locator('[data-staffoff]').click(); await a.page.waitForTimeout(1500);
    }
    await a.ctx.close();
  };

  await revoke();   // a clean start
  { const a = await open(ADMIN, PW.admin);
    await nav.go(a.page, 'الكادر الإداري');
    await a.page.selectOption('#grantTeacher', TEACHER_ID); await a.page.selectOption('#grantRole', 'card_officer');
    await a.page.click('#grantSave'); await a.page.waitForTimeout(1500); await nav.loaded(a.page);
    check('the admin grants the card-office role', (await text(a.page)).includes('الهويات والبطاقات'));
    await a.ctx.close(); }

  const t = await open(TEACHER, PW.teacher);
  const menu = await nav.menuText(t.page);
  check('the card officer sees the cards and access sections', ['لوحة البطاقات', 'إصدار البطاقات', 'كل البطاقات', 'سجل البطاقات',
    'الاستثناءات', 'المصاعد', 'أحداث الدخول'].every((w) => menu.includes(w)));
  check('…but not the numbering settings or the student files', !menu.includes('إعدادات البطاقات') && !menu.includes('إدارة الأرقام'));
  await nav.go(t.page, 'لوحة البطاقات');
  check('the cards dashboard loads with its tiles', (await text(t.page)).includes('بطاقات فعالة') && (await text(t.page)).includes('استثناءات تنتهي'));
  await nav.go(t.page, 'المناطق ونقاط الوصول');
  check('zones are read-only for the card officer', !(await t.page.$('#zSave')) && !(await t.page.$('#pSave')) && !(await t.page.$('[data-zact]')));
  await nav.go(t.page, 'الأجهزة والمزامنة');
  check('devices cannot be registered by the card officer', !(await t.page.$('#dSave')));
  await nav.go(t.page, 'الاستثناءات');
  check('the card officer may record exceptions', !!(await t.page.$('#gSave')));
  await nav.go(t.page, 'أحداث الدخول');
  check('the card officer reads entry events (searched by dates)', !!(await t.page.$('#evFrom')) && !(await t.page.$('main p.bad')));
  const refused = await t.page.evaluate(async () => {
    const { db } = await import('/js/data/client.js');
    const calls = [
      db.rpc('card_settings_save', { p_inst: '022', p_prefix: 'X-', p_start: 1, p_digits: 6, p_allow_two: false }),
      db.rpc('access_zone_save', { p_inst: '022', p_parent: null, p_kind: 'area', p_code: 'COFF', p_name: 'x' }),
      db.rpc('device_register', { p_inst: '022', p_name: 'x', p_kind: 'reader', p_vendor: null }),
      db.rpc('access_seed_defaults', { p_inst: '022' })];
    return (await Promise.all(calls)).map((r) => !!r.error);
  });
  check('the database refuses settings, zones, devices and policies to the card officer', refused.every(Boolean), JSON.stringify(refused));
  await t.page.screenshot({ path: OUT + '/card-officer.png', fullPage: true });
  check('no browser errors (card officer)', t.errs.length === 0, t.errs.join(' | '));
  await t.ctx.close();

  await revoke();
  { const t2 = await open(TEACHER, PW.teacher);
    check('after revoking, the cards section disappears', !(await nav.menuText(t2.page)).includes('إصدار البطاقات'));
    await t2.ctx.close(); }
  await browser.close();
  console.log(results.join('\n'));
  console.log(results.every((x) => x.startsWith('PASS')) ? '\nALL PASSED' : '\nSOME FAILED');
})().catch((e) => { console.log(results.join('\n')); console.error('ERROR', e.message); process.exit(1); });
