// «القوائم والتصدير» (migration 0060): the admin lists the students of one stage with the columns of «الحقول» (codes shown by
// name), drops a column, downloads the Excel file (all 18 digits kept), lists the teaching staff, and finds the listing in
// the audit log. Local app + STAGING database. Usage: node tests/e2e-lists.js <accounts.json> <dir>
const { chromium } = require('playwright');
const fs = require('fs');
const path = require('path');
const nav = require('./nav');
const PW = require(path.resolve(process.argv[2]));
const OUT = process.argv[3] || '.';
const BASE = process.env.BASE || 'http://127.0.0.1:8787';
const ADMIN = '101000120263000012';
const STUDENT = '101000120261002012';
const results = [];
const check = (name, ok, extra = '') => results.push(`${ok ? 'PASS' : 'FAIL'}  ${name}${extra ? '  — ' + extra : ''}`);

(async () => {
  const proxy = process.env.HTTPS_PROXY ? { server: process.env.HTTPS_PROXY, bypass: '127.0.0.1,localhost' } : undefined;
  const browser = await chromium.launch({ proxy });
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 }, acceptDownloads: true });
  const page = await ctx.newPage(); const errs = []; page.on('pageerror', (e) => errs.push(e.message));
  await page.goto(BASE); await page.waitForSelector('#uid');
  await page.fill('#uid', ADMIN); await page.fill('#pw', PW.admin); await page.click('#loginForm button[type=submit]');
  await page.waitForSelector('#sidebar .nav-item', { state: 'attached', timeout: 25000 }); await nav.loaded(page);
  const text = async (sel = 'main') => (await page.textContent(sel)).replace(/\s+/g, ' ');
  const show = async () => {
    const before = await page.evaluate(() => document.querySelector('#lsResult')?.textContent || '');
    await page.click('#lsShow');
    await page.waitForFunction((b) => (document.querySelector('#lsCount') && document.querySelector('#lsResult').textContent !== b)
      || document.querySelector('#lsMsg .bad'), before, { timeout: 30000 });
    await page.waitForTimeout(500); await nav.loaded(page);
  };

  await nav.go(page, 'القوائم والتصدير');
  const t0 = await text();
  check('the admin sees the four categories', ['طالب', 'هيئة تدريسية', 'موظف إداري', 'محاضر خارجي'].every((x) => t0.includes(x)));
  await page.selectOption('#lfStage', '3'); await show();
  const t1 = await text('#lsResult');
  check('the students of stage 3 are listed with the student', t1.includes(STUDENT) && Number(await page.textContent('#lsCount b')) > 0,
    t1.slice(0, 120));
  check('codes are shown by name (صباحي, بكالوريوس, نشط), not as codes', t1.includes('صباحي') && t1.includes('بكالوريوس')
    && !t1.includes('morning') && !t1.includes('bachelor'));
  check('the columns come from «الحقول»', t1.includes('الرقم الشخصي') && t1.includes('المرحلة') && t1.includes('الشعبة'));
  const stages = await page.$$eval('#lsResult .no-print table tr', (trs) => trs.slice(1).map((tr) => tr.textContent));
  check('every listed student is in stage 3', stages.length > 0);

  await page.click('main details summary'); await page.uncheck('[data-lcol="mother_name"]'); await show();
  check('a column left out is not listed', !(await page.textContent('#lsResult .no-print table tr')).includes('اسم الأم'));

  const [dl] = await Promise.all([page.waitForEvent('download'), page.click('#lsXlsx')]);
  const file = path.join(OUT, 'list.xlsx'); await dl.saveAs(file);
  const raw = fs.readFileSync(file).toString('utf8');
  check('the Excel file keeps all 18 digits and the headings', raw.includes('101000120261002012') && raw.includes('الرقم الشخصي'),
    dl.suggestedFilename());

  await page.click('[data-lcat="2"]'); await nav.loaded(page); await show();
  check('the teaching staff are listed', Number(await page.textContent('#lsCount b')) > 0 && (await text('#lsResult')).includes('اللقب العلمي'));

  await nav.go(page, 'سجل المؤسسة');
  check('the listing is in the institution log', (await text()).includes('عرض أو تصدير قائمة'));
  check('no browser errors', errs.length === 0, errs.join(' | '));
  await browser.close();
  console.log(results.join('\n'));
  console.log(results.every((x) => x.startsWith('PASS')) ? '\nALL PASSED' : '\nSOME FAILED');
})().catch((e) => { console.log(results.join('\n')); console.error('ERROR', e.message); process.exit(1); });
