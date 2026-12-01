// The institution's sections (migration 0066): the admin chooses numbers, adds three sections (1، 2، 3), switches to letters
// (أ، ب، ج) and saves; the section fields become choices from that list; a section outside it is refused by the database; the
// list is emptied at the end and the fields are free text again. Local app + STAGING. Usage: node tests/e2e-section-names.js <accounts.json> <dir>
const { chromium } = require('playwright');
const nav = require('./nav');
const PW = require(require('path').resolve(process.argv[2]));
const BASE = process.env.BASE || 'http://127.0.0.1:8787';
const ADMIN = '101000120263000012';
const STUDENT_ID = 'e6ccdf88-40ef-42ef-b565-a3d7116ff0ec';
const COURSE = 'f5e83e52-8de5-4923-8d05-b63c531fc019';
const results = [];
const check = (name, ok, extra = '') => results.push(`${ok ? 'PASS' : 'FAIL'}  ${name}${extra ? '  — ' + extra : ''}`);

(async () => {
  const proxy = process.env.HTTPS_PROXY ? { server: process.env.HTTPS_PROXY, bypass: '127.0.0.1,localhost' } : undefined;
  const browser = await chromium.launch({ proxy });
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 } });
  const page = await ctx.newPage(); const errs = []; page.on('pageerror', (e) => errs.push(e.message));
  await page.goto(BASE); await page.waitForSelector('#uid');
  await page.fill('#uid', ADMIN); await page.fill('#pw', PW.admin); await page.click('#loginForm button[type=submit]');
  await page.waitForSelector('#sidebar .nav-item', { state: 'attached', timeout: 25000 }); await nav.loaded(page);
  const text = async (sel = 'main') => (await page.textContent(sel)).replace(/\s+/g, ' ');
  const pills = async () => page.$$eval('main .pill', (p) => p.map((x) => x.textContent.replace('×', '').trim()));
  const openCourse = async () => {
    await page.evaluate(async (id) => (await import('/js/app/router.js')).navigate('course', id), COURSE);
    await page.waitForSelector('#eAdd', { timeout: 25000 }); await nav.loaded(page);
  };
  const emptyList = async () => {
    await nav.go(page, 'الشعب');
    while (await page.$('[data-secdel]')) { await page.click('[data-secdel]'); await page.waitForTimeout(200); }
    await page.click('#secSave');
    await page.waitForFunction(() => (document.querySelector('#secMsg')?.textContent || '').includes('حُفظت'), null, { timeout: 15000 });
  };

  await emptyList();   // a clean start (an interrupted earlier run)
  check('with no list the section is free text', (await text()).includes('الكتابة حرة'));
  await page.check('[name="secStyle"][value="numbers"]'); await page.waitForTimeout(300);
  for (let i = 0; i < 3; i++) { await page.click('#secAdd'); await page.waitForTimeout(200); }
  check('numbers: the institution adds 1، 2، 3', JSON.stringify(await pills()) === '["1","2","3"]', JSON.stringify(await pills()));
  await page.check('[name="secStyle"][value="letters"]'); await page.waitForTimeout(300);
  check('letters: the same sections become أ، ب، ج', JSON.stringify(await pills()) === '["أ","ب","ج"]', JSON.stringify(await pills()));
  await page.click('#secSave');
  await page.waitForFunction(() => (document.querySelector('#secMsg')?.textContent || '').includes('حُفظت'), null, { timeout: 15000 });
  check('the list is saved', (await text('#secMsg')).includes('حُفظت'));

  await openCourse();
  const opts = await page.$$eval('#eSec option', (o) => o.map((x) => x.value));
  check('the course page offers the institution\'s sections', JSON.stringify(opts) === '["","أ","ب","ج"]', JSON.stringify(opts));
  const row = page.locator(`[data-esec^="${STUDENT_ID}|"]`);
  await row.selectOption('ب'); await page.waitForTimeout(1500);
  check('a student\'s section in the course is chosen from the list', (await text('#courseMsg')).includes('حُفظت الشعبة'));
  const refused = await page.evaluate(async ([sid, cid]) => {
    const st = await import('/js/data/structure.js');
    const { data } = await st.enrollments(cid);
    const e = data.find((x) => x.student_id === sid);
    const r = await st.setEnrollmentSection(sid, cid, e.semester, 'ز');
    return r.error ? r.error.message : 'ACCEPTED';
  }, [STUDENT_ID, COURSE]);
  check('a section outside the list is refused by the database', refused.includes('list of sections'), refused);
  await row.selectOption(''); await page.waitForTimeout(1200);

  await page.evaluate(async (id) => (await import('/js/app/router.js')).navigate('student', id), STUDENT_ID);
  await page.waitForSelector('#stSection', { timeout: 25000 }); await nav.loaded(page);
  check('the student\'s class section is a choice too', (await page.$eval('#stSection', (e) => e.tagName)) === 'SELECT');

  await emptyList();
  await openCourse();
  check('with the list emptied, the field is free text again', (await page.$eval('#eSec', (e) => e.tagName)) === 'INPUT');
  check('no browser errors', errs.length === 0, errs.join(' | '));
  await browser.close();
  console.log(results.join('\n'));
  console.log(results.every((x) => x.startsWith('PASS')) ? '\nALL PASSED' : '\nSOME FAILED');
})().catch((e) => { console.log(results.join('\n')); console.error('ERROR', e.message); process.exit(1); });
