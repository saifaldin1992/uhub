// Phase 5 test (docs/sis/10, T2-T5): the life of a student record on the student page. Failing keeps the number, passing
// moves to the next stage, an internal transfer keeps the number, postponement and resumption, withdrawal ends the record
// and a return is a new admission with a new number linked to the old one; dismissal then readmission is a separate record.
// Usage: node tests/e2e-sis-lifecycle.js <accounts.json> <screenshot-dir>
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
  const text = async () => (await page.textContent('main')).replace(/\s+/g, ' ');
  const settle = async () => { await page.waitForTimeout(900); await nav.loaded(page); };
  const rpcClick = async (part, selector) => {   // click, wait for the server, then for the page to draw again
    await Promise.all([page.waitForResponse((x) => x.url().includes(part) && x.request().method() === 'POST', { timeout: 30000 }),
      page.click(selector)]);
    await page.waitForTimeout(300); await nav.loaded(page); await page.waitForTimeout(300); await nav.loaded(page);
  };
  await page.goto(BASE); await page.waitForSelector('#uid');
  await page.fill('#uid', ADMIN); await page.fill('#pw', PW.admin); await page.click('#loginForm button[type=submit]');
  await page.waitForSelector('#sidebar .nav-item', { state: 'attached', timeout: 25000 }); await nav.loaded(page);

  async function newStudent(name) {
    await nav.go(page, 'الطلاب');
    await page.fill('#nsName', name); await page.selectOption('#nsFac', '12');
    await page.selectOption('#nsChannel', 'central'); await page.fill('#nsDecision', `ق/${RUN}`);
    const [r] = await Promise.all([page.waitForResponse((x) => x.url().includes('/functions/v1/sis-accounts')
      && x.request().method() === 'POST', { timeout: 30000 }), page.click('#nsSave')]);
    const acc = await r.json();
    await settle();
    await nav.go(page, 'إدارة الأرقام'); await nav.go(page, 'الطلاب');   // reload the list
    await page.fill('#sSearch', name); await page.waitForTimeout(300);
    await page.click(`[data-openstudent="${acc.person_id}"]`); await nav.loaded(page);
    return acc;
  }
  // the card of one record, found by its 11-digit number
  const card = (rec) => page.locator('.card', { hasText: rec.slice(0, 4) }).filter({ has: page.locator('h3.id') })
    .filter({ hasText: rec.slice(5, 10) });
  async function step(rec, event, number = '') {
    const c = card(rec).first();
    const id = await c.locator('[data-step]').first().getAttribute('data-step');
    if (await page.$(`#ev-${id}`)) await page.selectOption(`#ev-${id}`, event);
    if (number) await page.fill(`#dn-${id}`, number);
    await rpcClick('/rpc/sis_student_event', `[data-step="${id}"]`);
    return id;
  }

  // ---- student A: results, transfer, postponement, withdrawal, readmission ----
  const a = await newStudent(`طالب الحالات أ ${RUN}`);
  const recA = a.uid.slice(7);
  check('the student page shows the record with its admission and current affiliation', (await text()).includes('السجلات الدراسية')
    && (await text()).includes('كلية الصيدلة') && (await text()).includes('المرحلة 1'));
  await step(recA, 'FAILED', `ر/${RUN}`);
  let t = await text();
  check('T2 failing keeps the same number and stage; the event and order number are in the history',
    t.includes(recA.slice(5, 10)) && t.includes('رسوب') && t.includes(`ر/${RUN}`) && t.includes('المرحلة 1'));
  await step(recA, 'PASSED');
  check('passing moves the student to stage 2 with the same number', (await text()).includes('المرحلة 2'));
  const idA = await card(recA).first().locator('[data-transfer]').getAttribute('data-transfer');
  await page.selectOption(`#tu-${idA}`, '22'); await page.fill(`#dn-${idA}`, `ن/${RUN}`); await rpcClick('/rpc/sis_internal_transfer', `[data-transfer="${idA}"]`);
  t = await text();
  check('T3 an internal transfer to another college keeps the number', t.includes('كلية الهندسة') && t.includes('انتقال داخلي')
    && t.includes(recA.slice(5, 10)));
  await step(recA, 'POSTPONED');
  check('postponement suspends the record', (await text()).includes('موقوف مؤقتاً'));
  await rpcClick('/rpc/sis_student_event', `[data-step="${idA}"][data-event="RESUMED"]`);
  check('resumption makes it active again', (await card(recA).first().textContent()).includes('نشط'));
  await step(recA, 'WITHDRAWN', `س/${RUN}`);
  t = await text();
  check('withdrawal ends the record and leaves no actions on it', t.includes('انسحاب') && t.includes('منتهٍ')
    && (await card(recA).first().locator('[data-step]').count()) === 0);
  await rpcClick('/functions/v1/sis-accounts', `[data-readmit="${idA}"]`);
  t = await text();
  const newNumber = /صدر رقم جديد/.test(t);
  check('T4 the return is a new admission with a NEW number (a separate, linked account); the old record stays, ended', newNumber
    && t.includes('منتهٍ') && t.includes('أرقام أخرى للشخص نفسه'), t.slice(0, 200));
  await page.screenshot({ path: OUT + '/student-lifecycle.png', fullPage: true });

  // ---- student B: dismissal then readmission ----
  const b = await newStudent(`طالب الحالات ب ${RUN}`);
  const recB = b.uid.slice(7);
  await step(recB, 'DISMISSED_ACADEMIC', `ف/${RUN}`);
  const idB = await card(recB).first().locator('[data-readmit]').getAttribute('data-readmit');
  check('dismissal offers readmission after dismissal', (await card(recB).first().locator('[data-readmit]').getAttribute('data-reason'))
    === 'READMISSION_AFTER_DISMISSAL');
  await rpcClick('/functions/v1/sis-accounts', `[data-readmit="${idB}"]`);
  check('T5 after dismissal the student is admitted again in a separate record (linked account)',
    (await text()).includes('أرقام أخرى للشخص نفسه'));

  // ---- the database refuses what the rules forbid ----
  const refused = await page.evaluate(async ({ person }) => {
    const { db } = await import('/js/data/client.js');
    const { data: me } = await db.from('persons').select('link_group').eq('id', person).single();
    const { data: ids } = await db.from('persons').select('id').eq('link_group', me.link_group);
    const { data: recs } = await db.from('person_records').select('id,status').in('person_id', ids.map((x) => x.id)).order('issued_at');
    const ended = recs.find((r) => r.status === 'ended');
    const active = recs.find((r) => r.status === 'active');
    const again = await db.rpc('sis_student_event', { p_record: ended.id, p_event: 'RESUMED' });
    const readmitActive = await db.rpc('sis_create_member', { p_inst: '022', p_category: 1, p_full_name: 'x', p_unit: '12',
      p_person: person, p_previous: active.id, p_reason: 'READMISSION_AFTER_WITHDRAWAL' });
    return { again: !!again.error, readmitActive: !!readmitActive.error };
  }, { person: b.person_id });
  check('an ended record can never become active again (D14)', refused.again);
  check('a readmission cannot follow a record that is still active', refused.readmitActive);
  check('no browser errors', errs.length === 0, errs.join(' | '));

  await browser.close();
  console.log(results.join('\n'));
  console.log(results.every((r) => r.startsWith('PASS')) ? '\nALL PASSED' : '\nSOME FAILED');
})().catch((e) => { console.log(results.join('\n')); console.error('ERROR', e.message); process.exit(1); });
