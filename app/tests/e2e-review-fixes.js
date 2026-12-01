// The fixes of the migrations review (0064): the student file has no delete button for file entries or fees, and the
// database refuses those deletions even when asked directly; a student with a grade is not removed from a course; a visitor
// (not signed in) reads nothing but the public reference tables. Local app + STAGING. Usage: node tests/e2e-review-fixes.js <accounts.json> <dir>
const { chromium } = require('playwright');
const nav = require('./nav');
const PW = require(require('path').resolve(process.argv[2]));
const BASE = process.env.BASE || 'http://127.0.0.1:8787';
const ADMIN = '101000120263000012';
const STUDENT_ID = 'e6ccdf88-40ef-42ef-b565-a3d7116ff0ec';
const COURSE = 'f5e83e52-8de5-4923-8d05-b63c531fc019';   // «هياكل البيانات»: the test student has a grade in it
const results = [];
const check = (name, ok, extra = '') => results.push(`${ok ? 'PASS' : 'FAIL'}  ${name}${extra ? '  — ' + extra : ''}`);

(async () => {
  const proxy = process.env.HTTPS_PROXY ? { server: process.env.HTTPS_PROXY, bypass: '127.0.0.1,localhost' } : undefined;
  const browser = await chromium.launch({ proxy });
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 } });
  const page = await ctx.newPage(); const errs = []; page.on('pageerror', (e) => errs.push(e.message));
  // a visitor first: the API with the public key only
  await page.goto(BASE); await page.waitForSelector('#uid');
  const anon = await page.evaluate(async () => {
    const { db } = await import('/js/data/client.js');
    const read = async (t) => { const { data, error } = await db.from(t).select('*').limit(1); return error ? 'refused' : String(data.length); };
    return { persons: await read('persons'), fees: await read('student_fees'), tenant: await read('tenant_tables'),
      types: await read('institution_types') };
  });
  check('a visitor reads no person, fee or internal table', ['persons', 'fees', 'tenant'].every((k) => anon[k] === 'refused' || anon[k] === '0'),
    JSON.stringify(anon));
  check('a visitor still reads the public reference tables', anon.types === '1', anon.types);

  await page.fill('#uid', ADMIN); await page.fill('#pw', PW.admin); await page.click('#loginForm button[type=submit]');
  await page.waitForSelector('#sidebar .nav-item', { state: 'attached', timeout: 25000 }); await nav.loaded(page);
  await page.evaluate(async (id) => (await import('/js/app/router.js')).navigate('student', id), STUDENT_ID);
  await page.waitForSelector('#feeAdd', { timeout: 25000 }); await nav.loaded(page);
  check('the student file has no delete button for entries or fees', !(await page.$('[data-recdel], [data-feedel]'))
    && (await page.textContent('main')).includes('القيود المالية لا تُحذف'));

  const direct = await page.evaluate(async (sid) => {
    const { db } = await import('/js/data/client.js');
    const fee = await db.from('student_fees').select('id').eq('student_id', sid).limit(1);
    const rec = await db.from('student_records').select('id').eq('student_id', sid).neq('category', 'advisor_note').limit(1);
    const delFee = fee.data?.[0] ? await db.from('student_fees').delete().eq('id', fee.data[0].id).select() : { skipped: true };
    const delRec = rec.data?.[0] ? await db.from('student_records').delete().eq('id', rec.data[0].id).select() : { skipped: true };
    const gone = (r) => (r.skipped ? 'none to try' : r.error ? 'refused' : r.data.length ? 'DELETED' : 'refused');
    return { fee: gone(delFee), rec: gone(delRec) };
  }, STUDENT_ID);
  check('the database refuses deleting a fee entry, even asked directly', direct.fee === 'refused', direct.fee);
  check('the database refuses deleting a file entry, even asked directly', direct.rec === 'refused', direct.rec);

  await page.evaluate(async (id) => (await import('/js/app/router.js')).navigate('course', id), COURSE);
  await page.waitForSelector('#eAdd', { timeout: 25000 }); await nav.loaded(page);
  await page.click(`[data-unenroll^="${STUDENT_ID}|"]`); await page.waitForTimeout(1500);
  check('a student with a grade is not removed from the course', (await page.textContent('#courseMsg')).includes('للطالب درجة')
    && !!(await page.$(`[data-unenroll^="${STUDENT_ID}|"]`)));
  check('no browser errors', errs.length === 0, errs.join(' | '));
  await browser.close();
  console.log(results.join('\n'));
  console.log(results.every((x) => x.startsWith('PASS')) ? '\nALL PASSED' : '\nSOME FAILED');
})().catch((e) => { console.log(results.join('\n')); console.error('ERROR', e.message); process.exit(1); });
