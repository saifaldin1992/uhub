// Grade components (migrations 0062, 0063): the admin sets the template (refused unless it totals 100); the teacher enters the
// components (live total), exports the sheet to Excel, uploads a CSV (an unknown number and an out-of-range value are reported,
// the rest applied) and a deflated Excel file, saves and publishes; the student sees the components under the grade; the
// template is switched off and the direct grade entry returns. Local app + STAGING. Usage: node tests/e2e-grade-parts.js <accounts.json> <dir>
const { chromium } = require('playwright');
const fs = require('fs');
const path = require('path');
const { execFileSync } = require('child_process');
const nav = require('./nav');
const PW = require(path.resolve(process.argv[2]));
const OUT = path.resolve(process.argv[3] || '.');
const BASE = process.env.BASE || 'http://127.0.0.1:8787';
const ADMIN = '101000120263000012';
const TEACHER = '101000120262000018';
const STUDENT = '101000120261002012';
const COURSE = 'f5e83e52-8de5-4923-8d05-b63c531fc019';   // «هياكل البيانات», taught by the test teacher
const results = [];
const check = (name, ok, extra = '') => results.push(`${ok ? 'PASS' : 'FAIL'}  ${name}${extra ? '  — ' + extra : ''}`);

(async () => {
  const proxy = process.env.HTTPS_PROXY ? { server: process.env.HTTPS_PROXY, bypass: '127.0.0.1,localhost' } : undefined;
  const browser = await chromium.launch({ proxy });
  const open = async (uid, pw) => {
    const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 }, acceptDownloads: true });
    const page = await ctx.newPage(); const errs = []; page.on('pageerror', (e) => errs.push(e.message));
    await page.goto(BASE); await page.waitForSelector('#uid');
    await page.fill('#uid', uid); await page.fill('#pw', pw); await page.click('#loginForm button[type=submit]');
    await page.waitForSelector('#sidebar .nav-item', { state: 'attached', timeout: 25000 }); await nav.loaded(page);
    return { ctx, page, errs };
  };
  const settle = async (p) => { await p.waitForTimeout(1200); await nav.loaded(p); };
  const text = async (p, sel = 'main') => (await p.textContent(sel)).replace(/\s+/g, ' ');
  const tcourse = async (p) => {
    await p.evaluate(async (id) => (await import('/js/app/router.js')).navigate('tcourse', id), COURSE);
    await p.waitForSelector('#attDate, #gsSave, #gradesSave', { timeout: 25000 }); await settle(p);
  };

  // ---- the admin sets the template ----
  const a = await open(ADMIN, PW.admin);
  await nav.go(a.page, 'مكوّنات الدرجة');
  if (await a.page.$('#gtOff')) { await a.page.click('#gtOff'); await a.page.click('#gtOff'); await settle(a.page); }   // an earlier run
  await a.page.click('#gtAdd'); await a.page.click('#gtAdd');
  await a.page.fill('[data-gtlabel="0"]', 'السعي'); await a.page.fill('[data-gtmax="0"]', '40');
  await a.page.fill('[data-gtlabel="1"]', 'النهائي'); await a.page.fill('[data-gtmax="1"]', '50');
  await a.page.click('#gtSave'); await a.page.waitForTimeout(500);
  check('a template that does not total 100 is refused', (await text(a.page, '#gtMsg')).includes('100'));
  await a.page.fill('[data-gtmax="1"]', '60'); await a.page.click('#gtSave');
  await a.page.waitForFunction(() => (document.querySelector('#gtMsg')?.textContent || '').includes('حُفظ'), null, { timeout: 15000 }).catch(() => {});
  check('the template is saved (40 + 60)', (await text(a.page, '#gtMsg')).includes('حُفظ القالب') && !!(await a.page.$('#gtOff')), await text(a.page, '#gtMsg'));

  // ---- the teacher ----
  const t = await open(TEACHER, PW.teacher);
  await tcourse(t.page);
  const inputs = t.page.locator('[data-gp]');
  check('the teacher sees one column per component', (await inputs.count()) === 2 && (await text(t.page)).includes('السعي'));
  await inputs.nth(0).fill('35'); await inputs.nth(1).fill('50');
  check('the total is live', (await t.page.textContent('[data-gt]')).includes('85'));
  await inputs.nth(1).fill('70'); await t.page.click('#gsSave'); await t.page.waitForTimeout(800);
  check('a score above its maximum is refused', (await text(t.page, '#gsMsg')).includes('60'));
  await inputs.nth(1).fill('50'); await t.page.click('#gsSave'); await settle(t.page);
  check('the components are saved', (await text(t.page, '#gsMsg')).includes('حُفظت'));

  const [dl] = await Promise.all([t.page.waitForEvent('download'), t.page.click('#gsExport')]);
  const xlsx = path.join(OUT, 'grade-sheet.xlsx'); await dl.saveAs(xlsx);
  const raw = fs.readFileSync(xlsx).toString('utf8');
  check('the exported sheet has the components and the student', raw.includes('السعي (40)') && raw.includes('20261002012') && raw.includes('85'));

  const csv = path.join(OUT, 'grade-sheet.csv');
  fs.writeFileSync(csv, '﻿الرقم الجامعي,الاسم,السعي (40),النهائي (60)\n20261002012,x,38,55\n29999999999,y,1,1\n20261002012,x,,99\n');
  await t.page.setInputFiles('#gsFile', csv); await t.page.waitForSelector('#gsPreview .card', { timeout: 10000 });
  const pv = await text(t.page, '#gsPreview');
  check('the upload preview reports the unknown number and the value out of range', pv.includes('29999999999') && pv.includes('99'), pv.slice(0, 160));
  await t.page.click('#gsApply');
  check('the valid values are applied to the sheet', (await inputs.nth(0).inputValue()) === '38' && (await t.page.textContent('[data-gt]')).includes('93'));
  await t.page.click('#gsPublish'); await settle(t.page);
  check('saved and published', (await text(t.page, '#gsMsg')).includes('نُشرت'));

  const zipped = path.join(OUT, 'grade-sheet-deflated.xlsx');   // as Excel saves it: deflated entries
  execFileSync('python3', ['-I', '-c', `import zipfile,sys
s=zipfile.ZipFile(sys.argv[1]); d=zipfile.ZipFile(sys.argv[2],'w',zipfile.ZIP_DEFLATED)
[d.writestr(i.filename, s.read(i.filename).replace(b'>85<', b'>85<')) for i in s.infolist()]; d.close()`, xlsx, zipped]);
  await t.page.setInputFiles('#gsFile', zipped); await t.page.waitForSelector('#gsPreview .card', { timeout: 10000 });
  const pz = await text(t.page, '#gsPreview');
  check('a deflated Excel file is read (one student, values matched)', pz.includes('طلاب في الملف: 1') && pz.includes('مشكلات: 0'), pz.slice(0, 120));
  check('no browser errors (teacher)', t.errs.length === 0, t.errs.join(' | '));

  // ---- the student ----
  const s = await open(STUDENT, PW.student);
  await nav.go(s.page, 'النتائج والسجل الأكاديمي');
  const st = await text(s.page);
  check('the student sees the components under the grade', st.includes('السعي 38') && st.includes('النهائي 55') && st.includes('93'));
  await s.ctx.close();

  // ---- tidy: the template switched off, the direct entry is back ----
  await nav.go(a.page, 'مكوّنات الدرجة');
  await a.page.click('#gtOff'); await a.page.click('#gtOff'); await settle(a.page);
  check('the template is switched off', (await text(a.page, '#gtMsg')).includes('أُوقف'));
  await tcourse(t.page);
  check('the teacher enters the course grade directly again', !!(await t.page.$('#gradesSave')) && !(await t.page.$('#gsSave')));
  check('no browser errors (admin)', a.errs.length === 0, a.errs.join(' | '));
  await browser.close();
  console.log(results.join('\n'));
  console.log(results.every((x) => x.startsWith('PASS')) ? '\nALL PASSED' : '\nSOME FAILED');
})().catch((e) => { console.log(results.join('\n')); console.error('ERROR', e.message); process.exit(1); });
