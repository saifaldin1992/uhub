// Phase 3 test T8: record numbers issued at the same moment from several signed-in sessions never repeat.
// Opens N browser sessions of the test institution's admin and fires M issue_record_number calls in parallel from each,
// then checks every number is distinct, Damm-valid and consecutive, and cancels the test numbers (they are never reused).
// Usage: node tests/sis-concurrency.js <accounts.json> [sessions=10] [callsPerSession=20]
// Uses category 4 (external lecturer): since 0035 a person can hold only one open STUDENT record per programme.
const { chromium } = require('playwright');
const PW = require(require('path').resolve(process.argv[2]));
const SESSIONS = Number(process.argv[3]) || 10;
const CALLS = Number(process.argv[4]) || 20;
const BASE = process.env.BASE || 'http://127.0.0.1:8787';
const ADMIN = '101000120263000012';
const TEST_PERSON = '8ea854fc-0437-4d5f-a8d5-456728f2a1ec';   // «شخص اختبار الترقيم 022»

(async () => {
  const proxy = process.env.HTTPS_PROXY ? { server: process.env.HTTPS_PROXY, bypass: '127.0.0.1,localhost' } : undefined;
  const browser = await chromium.launch({ proxy });
  const pages = [];
  for (let i = 0; i < SESSIONS; i++) {
    const page = await (await browser.newContext()).newPage();
    await page.goto(BASE); await page.waitForSelector('#uid');
    await page.fill('#uid', ADMIN); await page.fill('#pw', PW.admin); await page.click('#loginForm button[type=submit]');
    await page.waitForSelector('#sidebar .nav-item', { state: 'attached', timeout: 30000 });
    pages.push(page);
  }
  const fire = (page) => page.evaluate(async ({ person, calls }) => {
    const { db } = await import('/js/data/client.js');
    const one = () => db.rpc('issue_record_number', { p_inst: '022', p_person: person, p_category: 4, p_reason: 'CONTRACT_EXTERNAL' });
    const res = await Promise.all(Array.from({ length: calls }, one));
    return res.map((r) => (r.error ? { error: r.error.message } : r.data[0]));
  }, { person: TEST_PERSON, calls: CALLS });
  const started = Date.now();
  const all = (await Promise.all(pages.map(fire))).flat();
  const ms = Date.now() - started;
  const errors = all.filter((r) => r.error);
  const numbers = all.filter((r) => !r.error).map((r) => String(r.full_number));
  const { dammValid } = await import('../public/js/core/damm.js');
  const seqs = numbers.map((n) => Number(n.slice(12, 17))).sort((a, b) => a - b);
  const consecutive = seqs.every((s, i) => i === 0 || s === seqs[i - 1] + 1);
  const results = [
    [`T8 ${SESSIONS * CALLS} parallel requests from ${SESSIONS} sessions answered (${ms} ms)`, errors.length === 0, errors[0]?.error],
    ['every issued number is distinct', new Set(numbers).size === numbers.length && numbers.length === SESSIONS * CALLS],
    ['every number has a valid Damm check digit', numbers.every(dammValid)],
    ['sequences are consecutive (no gaps, no repeats)', consecutive, `${seqs[0]}..${seqs[seqs.length - 1]}`],
  ].map(([name, ok, extra]) => `${ok ? 'PASS' : 'FAIL'}  ${name}${extra ? '  — ' + extra : ''}`);
  // clean up: the test numbers are cancelled (never deleted, never reused)
  const cancelled = await pages[0].evaluate(async (ids) => {
    const { db } = await import('/js/data/client.js');
    let n = 0;
    for (const id of ids) if (!(await db.rpc('cancel_record_number', { p_record: id, p_reason: 'ISSUED_IN_ERROR' })).error) n++;
    return n;
  }, all.filter((r) => !r.error).map((r) => r.record_id));
  results.push(`${cancelled === numbers.length ? 'PASS' : 'FAIL'}  the ${numbers.length} test numbers are cancelled afterwards (${cancelled})`);
  await browser.close();
  console.log(results.join('\n'));
  console.log(results.every((r) => r.startsWith('PASS')) ? '\nALL PASSED' : '\nSOME FAILED');
})().catch((e) => { console.error('ERROR', e.message); process.exit(1); });
