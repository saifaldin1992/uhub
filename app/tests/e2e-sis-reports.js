// Phase 7 test (docs/sis/10, T12 and T14): statistics. A new person with two records counts once among people and twice among
// records; current-year figures move, the previous academic year's do not; downloads keep all 18 digits; the owner sees counts
// only. Local app + STAGING database. Usage: node tests/e2e-sis-reports.js <accounts.json> <screenshot-dir>
const { chromium } = require('playwright');
const fs = require('fs');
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
  const ctx = await browser.newContext({ ignoreHTTPSErrors: true, viewport: { width: 1280, height: 900 }, acceptDownloads: true });
  const page = await ctx.newPage();
  const errs = []; page.on('pageerror', (e) => errs.push(e.message));
  const text = async () => (await page.textContent('main')).replace(/\s+/g, ' ');
  const after = async (part, selector) => {
    await Promise.all([page.waitForResponse((x) => x.url().includes(part) && x.request().method() === 'POST', { timeout: 30000 }),
      page.click(selector)]);
    await page.waitForTimeout(300); await nav.loaded(page); await page.waitForTimeout(300); await nav.loaded(page);
  };
  const kpis = async (prev = false) => {
    await nav.go(page, 'الإحصائيات والتقارير'); await page.waitForSelector('[data-kpi]');
    if (prev) {
      const v = await page.$eval('#repYear option:nth-child(2)', (o) => o.value);
      await page.selectOption('#repYear', v); await page.waitForTimeout(500); await nav.loaded(page); await page.waitForSelector('[data-kpi]');
    }
    const out = await page.$$eval('[data-kpi]', (els) => Object.fromEntries(els.map((e) => [e.dataset.kpi.replace(/ \d{4}\/\d{4}$/, ''),
      Number(e.textContent.replace(/,/g, ''))])));
    if (prev) { await page.selectOption('#repYear', await page.$eval('#repYear option:first-child', (o) => o.value)); await nav.loaded(page); }
    return out;
  };
  await page.goto(BASE); await page.waitForSelector('#uid');
  await page.fill('#uid', ADMIN); await page.fill('#pw', PW.admin); await page.click('#loginForm button[type=submit]');
  await page.waitForSelector('#sidebar .nav-item', { state: 'attached', timeout: 25000 }); await nav.loaded(page);

  const before = await kpis(); const prevBefore = await kpis(true);
  check('the report shows the five separate measures', ['الأشخاص', 'السجلات الصادرة', 'الطلاب المسجلون الآن', 'طلاب سنة',
    'القبول الجديد'].every((k) => Number.isFinite(before[k])), JSON.stringify(before));

  // ---- a new student: one person, one record ----
  const name = `طالب الإحصاء ${RUN}`;
  await nav.go(page, 'الطلاب'); await page.fill('#nsName', name); await page.selectOption('#nsFac', '12');
  const [r] = await Promise.all([page.waitForResponse((x) => x.url().includes('/functions/v1/sis-accounts'), { timeout: 30000 }), page.click('#nsSave')]);
  const st = await r.json(); await page.waitForTimeout(600);
  const mid = await kpis();
  check('T12 a new admission adds one person, one record, one student now and in the year, one new admission',
    mid['الأشخاص'] === before['الأشخاص'] + 1 && mid['السجلات الصادرة'] === before['السجلات الصادرة'] + 1
    && mid['الطلاب المسجلون الآن'] === before['الطلاب المسجلون الآن'] + 1 && mid['طلاب سنة'] === before['طلاب سنة'] + 1
    && mid['القبول الجديد'] === before['القبول الجديد'] + 1, `${JSON.stringify(before)} → ${JSON.stringify(mid)}`);

  // ---- the student graduates and is appointed as staff: a second record of the same person ----
  await nav.go(page, 'إدارة الأرقام');
  await page.fill('#recSearch', name); await page.dispatchEvent('#recSearch', 'change'); await page.waitForTimeout(600); await nav.loaded(page);
  await page.locator('tr', { hasText: name }).first().locator('[data-openfile]').click(); await nav.loaded(page);
  const sid = await page.locator('[data-step]').first().getAttribute('data-step');
  await page.selectOption(`#ev-${sid}`, 'GRADUATED'); await after('/rpc/sis_student_event', `[data-step="${sid}"]`);
  await nav.go(page, 'إدارة الأرقام');
  await page.fill('#recSearch', name); await page.dispatchEvent('#recSearch', 'change'); await page.waitForTimeout(600); await nav.loaded(page);
  await page.locator('tr', { hasText: name }).first().locator('[data-newrec]').click();
  await page.selectOption('#nrCat', '3'); await page.selectOption('#nrWhy', 'APPOINTMENT_STAFF'); await page.selectOption('#nrUnit', '00');
  const [r2] = await Promise.all([page.waitForResponse((x) => x.url().includes('/functions/v1/sis-accounts'), { timeout: 30000 }), page.click('#nrSave')]);
  const staff = await r2.json(); await page.waitForTimeout(600);
  const end = await kpis();
  check('T14 the same person with two records counts once among people and twice among records',
    end['الأشخاص'] === mid['الأشخاص'] && end['السجلات الصادرة'] === mid['السجلات الصادرة'] + 1
    && end['أشخاص لهم أكثر من سجل'] === before['أشخاص لهم أكثر من سجل'] + 1, `${JSON.stringify(mid)} → ${JSON.stringify(end)}`);
  check('the graduate leaves "students now" but stays among the students of the year; staff +1',
    end['الطلاب المسجلون الآن'] === before['الطلاب المسجلون الآن'] && end['طلاب سنة'] === mid['طلاب سنة']
    && end['الموظفون الإداريون الآن'] === before['الموظفون الإداريون الآن'] + 1);
  const prevAfter = await kpis(true);
  check('T12 the previous academic year is unchanged', ['طلاب سنة', 'القبول الجديد', 'إعادة القبول']
    .every((k) => prevAfter[k] === prevBefore[k]), `${JSON.stringify(prevBefore)} → ${JSON.stringify(prevAfter)}`);
  check('the list of people with several records shows both numbers', (await text()).includes(st.uid) && (await text()).includes(staff.full_number));

  // ---- downloads keep the 18 digits ----
  const grab = async (sel) => { const [d] = await Promise.all([page.waitForEvent('download'), page.click(sel)]);
    return fs.readFileSync(await d.path()); };
  const xl = await grab('[data-xlsx="multi"]');
  check('Excel download: a real xlsx that keeps both 18-digit numbers as text', xl.subarray(0, 2).toString() === 'PK'
    && xl.includes(st.uid) && xl.includes(staff.full_number) && xl.includes('rightToLeft="1"'));
  const csv = (await grab('[data-csv="numbers"]')).toString('utf8');
  check('CSV download of the numbers table', csv.includes('سنة الإصدار') && csv.includes('2026'));
  await page.screenshot({ path: OUT + '/reports.png', fullPage: true });
  check('no browser errors', errs.length === 0, errs.join(' | '));
  await ctx.close();

  // ---- the owner: counts only ----
  { const c2 = await browser.newContext({ ignoreHTTPSErrors: true, viewport: { width: 1280, height: 900 } }); const p2 = await c2.newPage();
    await p2.goto(BASE); await p2.waitForSelector('#uid');
    await p2.fill('#uid', PW.owner_uid); await p2.fill('#pw', PW.owner); await p2.click('#loginForm button[type=submit]');
    await p2.waitForSelector('#sidebar .nav-item, #mfaCode', { state: 'attached', timeout: 25000 });
    if (await p2.$('#sidebar .nav-item')) {
      await nav.loaded(p2); await nav.go(p2, 'أرقام المؤسسات وروابطها'); await p2.waitForSelector('#platformStats', { timeout: 20000 });
      const t = (await p2.textContent('#platformStats')).replace(/\s+/g, ' ');
      check('R10 the owner sees platform counts by type and governorate, no names', t.includes('بغداد') && !t.includes(name));
    } else check('R10 owner card (skipped: the owner account asks for a second factor)', true);
    await c2.close(); }

  await browser.close();
  console.log(results.join('\n'));
  console.log(results.every((x) => x.startsWith('PASS')) ? '\nALL PASSED' : '\nSOME FAILED');
})().catch((e) => { console.log(results.join('\n')); console.error('ERROR', e.message); process.exit(1); });
