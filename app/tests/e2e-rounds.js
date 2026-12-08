// Exam rounds and promotion (migration 0076, docs/sis/rounds-promotion.md), on four new students of stage 5 in three new subjects:
//   A 70 80 60 → promoted | B 40 45 90, round 2: 55 (capped to 50) and 30 → carries one subject |
//   C 30 30 30, round 2: 30 30 30 → repeats the three | D absent with an excuse, 70 70, round 2: 75 (first attempt, not capped) → promoted.
// The admin sets the rules; the teacher marks the absence and enters round 2 on the course page; the office previews and applies
// the promotion (stages move, the carried subject is kept, a second apply changes nothing); the owner opens the third round and the
// teacher sees only C in it; the owner closes it. Local app + STAGING. Usage: node tests/e2e-rounds.js <accounts.json> <dir>
const { chromium } = require('playwright');
const path = require('path');
const nav = require('./nav');
const PW = require(path.resolve(process.argv[2]));
const BASE = process.env.BASE || 'http://127.0.0.1:8787';
const ADMIN = '101000120263000012';
const TEACHER = '101000120262000018';
const RUN = Date.now().toString(36).slice(-5);
const SEM = `R-${RUN}`;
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
  const settle = async (p) => { await p.waitForTimeout(1200); await nav.loaded(p); };
  const text = async (p, sel = 'main') => (await p.textContent(sel)).replace(/\s+/g, ' ');
  const db = (p, fn, arg) => p.evaluate(fn, arg);

  // ---- the admin: rules, four new students of stage 5, three subjects of stage 5 and one of stage 6 ----
  const a = await open(ADMIN, PW.admin);
  await nav.go(a.page, 'القواعد الدراسية');
  await a.page.selectOption('#arCapMode', 'cap'); await a.page.fill('#arCap', '50'); await a.page.fill('#arCarry', '2');
  await a.page.click('#arSave'); await a.page.waitForSelector('#arMsg .ok', { timeout: 15000 }).catch(() => {});
  check('the admin saves the rules (cap 50, two carried subjects)', (await text(a.page, '#arMsg')).includes('حُفظت'));

  const names = ['أ', 'ب', 'ج', 'د'].map((l) => `طالب أدوار ${l} ${RUN}`);
  for (const n of names) {
    await nav.go(a.page, 'الطلاب'); await a.page.fill('#nsName', n); await a.page.selectOption('#nsFac', '12');
    await a.page.fill('#nsLevel', '5'); await a.page.click('#nsSave'); await a.page.waitForSelector('#tmpPw', { timeout: 30000 });
  }
  const setup = await db(a.page, async ([names, sem, run, teacherUid]) => {
    const { db } = window.appTest;
    const st = [];
    for (const n of names) st.push((await db.from('persons').select('id').eq('full_name', n).single()).data.id);
    const tch = (await db.from('persons').select('id').eq('uid', teacherUid).single()).data.id;
    const courses = [];
    for (const [i, stage] of [[1, 5], [2, 5], [3, 5], [4, 6]]) {
      const { data, error } = await db.from('courses').insert({ institution_code: '022', faculty_code: '12', code: `RD${run}${i}`,
        name: `مادة أدوار ${i} ${run}`, credits: 3, teacher_id: tch, stage }).select('id').single();
      if (error) return { error: error.message };
      courses.push(data.id);
    }
    const rows = st.flatMap((s) => courses.slice(0, 3).map((c) => ({ student_id: s, course_id: c, semester: sem })));
    const { error } = await db.from('enrollments').insert(rows);
    return { st, courses, error: error?.message };
  }, [names, SEM, RUN, TEACHER]);
  check('four students of stage 5 and the subjects are ready', !setup.error && setup.st.length === 4, setup.error || '');
  const [A, B, C, D] = setup.st; const [c1, c2, c3] = setup.courses;

  // ---- the teacher: round 1 (published), D absent with an excuse from the page, round 2 on the page ----
  const t = await open(TEACHER, PW.teacher);
  const r1 = await db(t.page, async ([sem, A, B, C, D, c1, c2, c3]) => {
    const g = (s, c, score) => ({ student_id: s, course_id: c, semester: sem, score, published: true });
    const { error } = await window.appTest.db.from('grades').upsert([g(A, c1, 70), g(A, c2, 80), g(A, c3, 60), g(B, c1, 40), g(B, c2, 45),
      g(B, c3, 90), g(C, c1, 30), g(C, c2, 30), g(C, c3, 30), g(D, c1, null), g(D, c2, 70), g(D, c3, 70)]);
    return error?.message;
  }, [SEM, A, B, C, D, c1, c2, c3]);
  check('the teacher publishes round 1', !r1, r1 || '');
  const course = async (id) => { await t.page.evaluate((x) => window.appTest.navigate('tcourse', x), id); await settle(t.page); };
  await course(c1);
  await t.page.selectOption(`[data-abs="${D}|${SEM}"]`, 'excused'); await t.page.waitForSelector('#absMsg .ok', { timeout: 15000 }).catch(() => {});
  await settle(t.page);
  const sitting = await t.page.$$eval('[data-rs2]', (els) => els.map((e) => e.dataset.rs2.split('|')[0]));
  check('round 2 lists the failed and the excused only (B, C, D)', sitting.length === 3 && !sitting.includes(A)
    && [B, C, D].every((x) => sitting.includes(x)), `${sitting.length} listed`);
  await t.page.fill(`[data-rs2="${B}|${SEM}"]`, '55'); await t.page.fill(`[data-rs2="${C}|${SEM}"]`, '30');
  await t.page.fill(`[data-rs2="${D}|${SEM}"]`, '75');
  await t.page.click('[data-rpub="2"]'); await t.page.waitForSelector('#rMsg2 .ok', { timeout: 15000 }).catch(() => {});
  check('the teacher saves and publishes round 2 on the course page', (await text(t.page, '#rMsg2')).includes('نُشرت'));
  const more = await db(t.page, async ([sem, B, C, c2, c3]) => {
    const r = (s, score) => ({ student_id: s, semester: sem, score });
    const x = await window.appTest.db.rpc('resit_grade_save', { p_course: c2, p_round: 2, p_rows: [r(B, 30), r(C, 30)], p_publish: true });
    const y = await window.appTest.db.rpc('resit_grade_save', { p_course: c3, p_round: 2, p_rows: [r(C, 30)], p_publish: true });
    return x.error?.message || y.error?.message;
  }, [SEM, B, C, c2, c3]);
  check('round 2 of the other subjects', !more, more || '');

  // ---- the office: preview and apply ----
  await nav.go(a.page, 'الترحيل بين المراحل');
  await a.page.selectOption('#pFac', '12'); await a.page.fill('#pStage', '5');
  await a.page.check(`[data-psem="${SEM}"]`); await a.page.click('#pShow');
  await a.page.waitForSelector('#pApply', { timeout: 30000 }); await settle(a.page);
  const decision = async (id) => (await a.page.locator('tr', { has: a.page.locator(`[data-pick="${id}"]`) }).textContent()).replace(/\s+/g, ' ');
  const dA = await decision(A); const dB = await decision(B); const dC = await decision(C); const dD = await decision(D);
  check('preview: A promoted, B carries one, C repeats, D promoted', dA.includes('ناجح') && !dA.includes('تحميل')
    && dB.includes('تحميل') && dC.includes('راسب') && dD.includes('ناجح') && !dD.includes('تحميل'), `${dA} | ${dB} | ${dC} | ${dD}`);
  // only these four are applied
  await a.page.$$eval('[data-pick]', (els, ids) => els.forEach((e) => { e.checked = ids.includes(e.dataset.pick); }), [A, B, C, D]);
  await a.page.fill('#pNum', `R-${RUN}`);
  await a.page.click('#pApply'); await a.page.click('#pApply');
  await a.page.waitForSelector('#pMsg .ok', { timeout: 30000 }).catch(() => {});
  check('the office applies the decisions of the four', (await text(a.page, '#pMsg')).includes('طُبّق قرار 4'), await text(a.page, '#pMsg'));
  const after = await db(a.page, async ([st, B]) => {
    const { db } = window.appTest;
    const lv = (await db.from('students').select('person_id,level').in('person_id', st)).data;
    const carried = (await db.from('carried_courses').select('course_id').eq('student_id', B)).data;
    return { levels: st.map((s) => lv.find((x) => x.person_id === s)?.level), carried: carried.length };
  }, [setup.st, B]);
  check('stages after promotion: A 6, B 6, C 5, D 6', after.levels.join(',') === '6,6,5,6', after.levels.join(','));
  check('B carries one subject', after.carried === 1, String(after.carried));
  const again = await db(a.page, async ([sem, st]) => (await window.appTest.db.rpc('promotion_apply', {
    p_inst: '022', p_faculty: '12', p_stage: 5, p_semesters: [sem], p_people: st })).data, [SEM, setup.st]);
  check('applying again changes nothing (C is already decided)', again?.applied === 0, JSON.stringify(again));

  // ---- the owner opens the third round; the teacher sees only C; the owner closes it ----
  const o = await open(PW.owner_uid, PW.owner);
  await nav.go(o.page, 'إعدادات المنصة');
  if (await o.page.$('#r3Close')) { await o.page.click('#r3Close'); await o.page.click('#r3Close'); await settle(o.page); }
  await o.page.fill('#r3Decision', `قرار تجريبي ${RUN}`); await o.page.click('#r3Open'); await settle(o.page);
  check('the owner opens the third round', (await text(o.page)).includes('مفتوح'));
  await course(c1);
  const third = await t.page.$$eval('[data-rs3]', (els) => els.map((e) => e.dataset.rs3.split('|')[0]));
  check('the third round lists C only', third.length === 1 && third[0] === C, `${third.length} listed`);
  await nav.go(o.page, 'إعدادات المنصة'); await o.page.click('#r3Close'); await o.page.click('#r3Close'); await settle(o.page);
  check('the owner closes the third round', (await text(o.page)).includes('مغلق'));
  // tidy up: the test teacher stops teaching the new subjects (nothing is deleted), so other tests find only their own courses
  const freed = await db(a.page, async (ids) => (await window.appTest.db.from('courses').update({ teacher_id: null }).in('id', ids)
    .select('id')).data?.length, setup.courses);
  check('the new subjects are released from the test teacher', freed === 4, String(freed));
  check('no browser errors', !a.errs.length && !t.errs.length && !o.errs.length, [...a.errs, ...t.errs, ...o.errs].join(' | '));

  await browser.close();
  console.log(results.join('\n'));
  console.log(results.every((r) => r.startsWith('PASS')) ? '\nALL PASSED' : '\nSOME FAILED');
})().catch((e) => { console.log(results.join('\n')); console.log('ERROR', e.message); process.exit(1); });
