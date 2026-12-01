// End-to-end test of the institution tools: CSV import, group enrolment by level / section, attendance corrections.
// Usage: node tests/e2e-tools.js <accounts.json> <screenshot-dir>
const fs = require('fs');
const path = require('path');
const { chromium } = require('playwright');
const nav = require('./nav');
const PW = require(path.resolve(process.argv[2]));
const OUT = process.argv[3] || '.';
const BASE = process.env.BASE || 'http://127.0.0.1:8787';
const ADMIN = '101000120263000012';
const TEACHER = '101000120262000018';
const RUN = Date.now().toString(36);
const SECTION = `ز${RUN.slice(-3)}`;
const COURSE = `G${RUN.slice(-5).toUpperCase()}`;
const results = [];
const check = (name, ok, extra = '') => results.push(`${ok ? 'PASS' : 'FAIL'}  ${name}${extra ? '  — ' + extra : ''}`);

(async () => {
  const proxy = process.env.HTTPS_PROXY ? { server: process.env.HTTPS_PROXY, bypass: '127.0.0.1,localhost' } : undefined;
  const browser = await chromium.launch({ proxy });
  const text = async (page) => (await page.textContent('main')).replace(/\s+/g, ' ');
  const waitFor = (page, part) => page.waitForResponse((r) => r.url().includes(part) && r.request().method() !== 'OPTIONS', { timeout: 60000 });
  const act = async (page, part, click) => {
    const [r] = await Promise.all([waitFor(page, part), page.click(click)]);
    await page.waitForTimeout(400); await nav.loaded(page);
    return r;
  };
  async function login(uid, pw) {
    const ctx = await browser.newContext({ ignoreHTTPSErrors: true, viewport: { width: 1280, height: 900 }, acceptDownloads: true });
    const page = await ctx.newPage();
    const errs = []; page.on('pageerror', (e) => errs.push(e.message));
    await page.goto(BASE); await page.waitForSelector('#uid', { timeout: 20000 });
    await page.fill('#uid', uid); await page.fill('#pw', pw); await page.click('#loginForm button[type=submit]');
    await page.waitForFunction(() => !document.querySelector('#loginForm'), null, { timeout: 20000 });
    await nav.loaded(page);
    return { ctx, page, errs };
  }

  // ---- import from CSV ----
  const csv = path.join(OUT, `import-${RUN}.csv`);
  fs.writeFileSync(csv, `﻿الاسم,رمز الكلية,سنة القبول,المرحلة,الشعبة\nطالب مستورد أ ${RUN},22,2026,7,${SECTION}\n`
    + `طالب مستورد ب ${RUN},22,2026,7,${SECTION}\nخطأ,99,2026,7,${SECTION}\n`);
  { const { ctx, page, errs } = await login(ADMIN, PW.admin);
    await nav.go(page, 'استيراد من ملف');
    await page.setInputFiles('#impFile', csv);
    await page.waitForSelector('#impPreview h3', { timeout: 15000 });
    check('import preview checks every row (2 valid of 3)', (await page.textContent('#impPreview h3')).includes('2 صالح من 3'));
    const [r] = await Promise.all([waitFor(page, '/functions/v1/sis-accounts'), page.click('#impRun')]);
    await page.waitForSelector('#impDownload', { timeout: 60000 });
    check('import creates the valid accounts', r.status() === 200 && (await page.textContent('#impResult')).includes('تم إنشاء 2 حساب'));
    const [dl] = await Promise.all([page.waitForEvent('download'), page.click('#impDownload')]);
    const file = fs.readFileSync(await dl.path(), 'utf8');
    check('the numbers and temporary passwords can be downloaded', file.includes(`طالب مستورد أ ${RUN}`) && /1010001\d{9}/.test(file));

    // ---- group enrolment by level and section ----
    await nav.go(page, 'المقررات والجداول');
    await page.fill('#ncCode', COURSE); await page.fill('#ncName', `مقرر مجموعة ${RUN}`); await page.selectOption('#ncFac', '22');
    await act(page, '/rest/v1/courses', '#ncSave'); await page.waitForSelector('#bAdd', { timeout: 15000 });
    await page.selectOption('#bLevel', '7'); await page.selectOption('#bSection', SECTION);
    await act(page, '/rest/v1/enrollments', '#bAdd');
    check('group enrolment registers the whole section', (await page.textContent('#courseMsg')).includes('2 طالب') && (await text(page)).includes('(2)'));
    await page.click('#ciDelete');
    await Promise.all([waitFor(page, '/rest/v1/courses'), page.click('#ciDelete')]);
    check('import and group enrolment: no browser errors', errs.length === 0, errs.join(' | '));
    await ctx.close(); }

  // ---- attendance correction: the teacher asks, the administration decides ----
  // a random day over 20 years: a day already recorded by an earlier run would show a different form
  const day = new Date(Date.UTC(2000, 0, 1) + Math.floor(Math.random() * 7300) * 86400000).toISOString().slice(0, 10);
  { const { ctx, page } = await login(TEACHER, PW.teacher);
    await nav.go(page, 'مقرراتي'); await page.click('[data-opentcourse]'); await nav.loaded(page);
    await page.$eval('#attDate', (el, d) => { el.value = d; el.dispatchEvent(new Event('change')); }, day);
    await page.waitForFunction((d) => document.querySelector('#attDate')?.value === d && document.querySelector('.seg'), day, { timeout: 15000 });
    await page.click('.seg label:has-text("غائب")'); await page.click('#attSave');
    await page.waitForSelector('[data-corr]', { timeout: 15000 });
    await page.click('[data-corr]'); await page.selectOption('#corrStatus', 'present'); await page.fill('#corrReason', 'سُجّل غائباً بالخطأ');
    const [rq] = await Promise.all([waitFor(page, '/rpc/request_attendance_correction'), page.click('#corrSend')]);
    await page.waitForSelector('#attMsg .ok, #attMsg .bad', { timeout: 15000 });
    check('the teacher asks for an attendance correction', rq.status() < 300 && (await text(page)).includes('قيد المراجعة'));
    await ctx.close(); }
  { const { ctx, page, errs } = await login(ADMIN, PW.admin);
    await nav.go(page, 'تصحيح الحضور');
    const row = page.locator('tr', { hasText: day });
    const [ra] = await Promise.all([waitFor(page, '/rpc/decide_attendance_correction'), row.locator('[data-caccept]').click()]);
    await page.waitForTimeout(400); await nav.loaded(page);
    check('the administration approves the correction', ra.status() < 300 && (await page.locator('tr', { hasText: day }).textContent()).includes('مقبول'));
    check('corrections: no browser errors', errs.length === 0, errs.join(' | '));
    await ctx.close(); }
  { const { ctx, page } = await login(TEACHER, PW.teacher);
    await nav.go(page, 'مقرراتي'); await page.click('[data-opentcourse]'); await nav.loaded(page);
    await page.$eval('#attDate', (el, d) => { el.value = d; el.dispatchEvent(new Event('change')); }, day);
    await page.waitForFunction((d) => document.querySelector('#attDate')?.value === d, day, { timeout: 15000 }); await nav.loaded(page);
    check('the corrected record now shows present', (await text(page)).includes('حاضر') && !(await text(page)).includes('قيد المراجعة'));
    await ctx.close(); }

  fs.unlinkSync(csv);
  await browser.close();
  console.log(results.join('\n'));
  console.log(results.every((r) => r.startsWith('PASS')) ? '\nALL PASSED' : '\nSOME FAILED');
})().catch((e) => { console.log(results.join('\n')); console.error('ERROR', e.message); process.exit(1); });
