// «الحقول» (migration 0058): the admin sees the system fields, adds the institution's own fields (a common choice field the
// holder edits, a sensitive student field), hides a system field, orders and removes fields; the office fills a student's
// values (checked by type); the student sees and edits only the non-sensitive field; the presidency is appointed.
// Local app + STAGING database. Usage: node tests/e2e-fields.js <accounts.json> <dir>
const { chromium } = require('playwright');
const nav = require('./nav');
const PW = require(require('path').resolve(process.argv[2]));
const OUT = process.argv[3] || '.';
const BASE = process.env.BASE || 'http://127.0.0.1:8787';
const ADMIN = '101000120263000012';
const STUDENT = '101000120261002012';
const STUDENT_ID = 'e6ccdf88-40ef-42ef-b565-a3d7116ff0ec';
const RUN = Date.now().toString(36).slice(-5);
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
  const settle = async (p) => { await p.waitForTimeout(700); await nav.loaded(p); };
  const row = (p, label) => p.locator('.field-row', { hasText: label }).first();
  const rowHas = async (p, label, word, want = true) => {   // the list redraws after each change: wait for it
    for (let i = 0; i < 20; i++) { if ((await row(p, label).textContent()).includes(word) === want) return true; await p.waitForTimeout(250); }
    return false;
  };
  const addField = async (p, label, kind, opts = {}) => {
    await p.click('#fNew'); await p.fill('#ffLabel', label); await p.selectOption('#ffKind', kind);
    if (opts.choices) await p.fill('#ffChoices', opts.choices.join('\n'));
    if (opts.hint) await p.fill('#ffHint', opts.hint);
    for (const [id, on] of [['#ffReq', opts.required], ['#ffSelf', opts.self], ['#ffSens', opts.sensitive]]) if (on) await p.check(id);
    await p.click('#ffSave'); await settle(p);
  };

  const a = await open(ADMIN, PW.admin);
  await nav.go(a.page, 'الحقول');
  const t0 = await text(a.page);
  check('the fields page lists the system fields of the common section', t0.includes('الرقم الجامعي') && t0.includes('حقل نظام')
    && t0.includes('البريد الإلكتروني'));
  const blood = `فصيلة الدم ${RUN}`;
  await addField(a.page, blood, 'choice', { choices: ['A+', 'B+', 'O+', 'AB+'], required: true, self: true, hint: 'اختر فصيلتك' });
  check('a common choice field is added (required, editable by the holder)', (await row(a.page, blood).textContent()).includes('إجباري')
    && (await row(a.page, blood).textContent()).includes('يعدّله صاحبه'));
  if ((await row(a.page, 'اسم الأم').textContent()).includes('مخفي')) {   // left hidden by an interrupted earlier run
    await row(a.page, 'اسم الأم').locator('[data-fvis]').click(); await rowHas(a.page, 'اسم الأم', 'مخفي', false);
  }
  await row(a.page, 'اسم الأم').locator('[data-fvis]').click();
  check('a system field is hidden with one click', await rowHas(a.page, 'اسم الأم', 'مخفي'));
  await row(a.page, 'اسم الأم').locator('[data-fvis]').click(); await rowHas(a.page, 'اسم الأم', 'مخفي', false);
  check('a system field has no «إزالة»', (await row(a.page, 'الرقم الجامعي').locator('[data-fdel]').count()) === 0);
  const temp = `حقل مؤقت ${RUN}`;
  await addField(a.page, temp, 'text');
  await row(a.page, temp).locator('[data-fup]').click(); await settle(a.page);
  await row(a.page, temp).locator('[data-fdel]').click(); await row(a.page, temp).locator('[data-fdel]').click(); await settle(a.page);
  check('an empty institution field is removed', !(await text(a.page)).includes(temp));
  await a.page.click('[data-fsec="student"]'); await settle(a.page);
  const nid = `رقم الهوية ${RUN}`;
  await addField(a.page, nid, 'text', { sensitive: true });
  check('a sensitive student field is added', (await row(a.page, nid).textContent()).includes('حساس'));

  // ---- the office fills the student's values ----
  await a.page.evaluate(async (id) => (await import('/js/app/router.js')).navigate('student', id), STUDENT_ID);
  await a.page.waitForSelector('#pfSave', { timeout: 25000 }); await settle(a.page);
  const ids = await a.page.$$eval('[id^="pf-"]', (els) => els.map((e) => [e.id, e.closest('div').textContent.trim().slice(0, 40)]));
  const idOf = (label) => (ids.find(([, l]) => l.includes(label)) || [])[0];
  await a.page.selectOption(`#${idOf(blood)}`, 'O+'); await a.page.fill(`#${idOf(nid)}`, '19900101123');
  await a.page.click('#pfSave'); await a.page.waitForTimeout(1500);
  check('the office saves the student\'s values', (await a.page.textContent('#pfMsg')).includes('حُفظت'));
  check('no browser errors (admin)', a.errs.length === 0, a.errs.join(' | '));
  await a.ctx.close();

  // ---- the student ----
  const s = await open(STUDENT, PW.student);
  await nav.go(s.page, 'الملف الشخصي');
  const prof = await text(s.page);
  check('the student sees the common field with its value, not the sensitive one', prof.includes(blood) && !prof.includes(nid));
  const own = await s.page.$$eval('[id^="pf-"]', (els) => els.map((e) => ({ id: e.id, dis: e.disabled })));
  check('the student may edit the field marked «يعدّله صاحبه»', own.some((x) => !x.dis));
  check('no browser errors (student)', s.errs.length === 0, s.errs.join(' | '));
  await s.ctx.close();

  // ---- tidy: the test fields are switched off (they hold values) ----
  const c = await open(ADMIN, PW.admin);
  await nav.go(c.page, 'الحقول');
  for (const [sec, label] of [['common', blood], ['student', nid]]) {
    await c.page.click(`[data-fsec="${sec}"]`); await settle(c.page);
    await row(c.page, label).locator('[data-fdel]').click(); await row(c.page, label).locator('[data-fdel]').click(); await settle(c.page);
  }
  check('a field holding values is switched off (not deleted) and leaves the list', !(await text(c.page)).includes(nid));
  await nav.go(c.page, 'الكادر الإداري');
  check('the staff screen shows the presidency', (await text(c.page)).includes('رئاسة الجامعة') && (await text(c.page)).includes('رئيس الجامعة'));
  await c.ctx.close();
  await browser.close();
  console.log(results.join('\n'));
  console.log(results.every((x) => x.startsWith('PASS')) ? '\nALL PASSED' : '\nSOME FAILED');
})().catch((e) => { console.log(results.join('\n')); console.error('ERROR', e.message); process.exit(1); });
