// End-to-end test of institution numbers and links: the owner's numbers page and institution card, new person numbers
// (institution number + 9-digit university number), signing in on the institution's own link, refusal on another
// institution's link, unknown links, units. Local app + STAGING database.
// Usage: node tests/e2e-tenant.js <accounts.json> <screenshot-dir>
const { chromium } = require('playwright');
const nav = require('./nav');
const PW = require(require('path').resolve(process.argv[2]));
const OUT = process.argv[3] || '.';
const BASE = process.env.BASE || 'http://127.0.0.1:8787';
const ADMIN = '101000120263000012';
const INST = { code: '022', number: '1010001', slug: 'test-uni' };
const OTHER = '1050001';   // another institution's number (its link works without a link name)
const RUN = Date.now().toString(36);
const results = [];
const check = (name, ok, extra = '') => results.push(`${ok ? 'PASS' : 'FAIL'}  ${name}${extra ? '  — ' + extra : ''}`);

(async () => {
  const proxy = process.env.HTTPS_PROXY ? { server: process.env.HTTPS_PROXY, bypass: '127.0.0.1,localhost' } : undefined;
  const browser = await chromium.launch({ proxy });
  const text = async (page) => (await page.textContent('main')).replace(/\s+/g, ' ');
  const settle = async (page) => { await page.waitForTimeout(700); await nav.loaded(page); };
  async function openAt(path, uid, pw) {
    const ctx = await browser.newContext({ ignoreHTTPSErrors: true, viewport: { width: 1280, height: 900 } });
    const page = await ctx.newPage();
    const errs = []; page.on('pageerror', (e) => errs.push(e.message));
    await page.goto(BASE + path); await page.waitForSelector('#uid, main h3', { timeout: 20000 });
    if (uid) {
      await page.fill('#uid', uid); await page.fill('#pw', pw); await page.click('#loginForm button[type=submit]');
      await page.waitForSelector('#sidebar .nav-item, #pwForm, #loginMsg:not(:empty)', { state: 'attached', timeout: 20000 });
      await nav.loaded(page);
    }
    return { ctx, page, errs };
  }

  // ---- owner: numbers page and the institution card ----
  { const { ctx, page, errs } = await openAt('/', PW.owner_uid, PW.owner);
    await nav.go(page, 'أرقام المؤسسات وروابطها');
    const t = await text(page);
    check('owner numbers page lists institution numbers and links', t.includes('رقم المؤسسة 7 أرقام') && t.includes(`/${INST.slug}`));
    await page.fill(`[data-slug="${INST.code}"]`, 'API'); await page.click(`[data-activate="${INST.code}"]`); await settle(page);
    check('a reserved link name is refused in Arabic', (await text(page)).includes('اسم الرابط'));
    await page.fill(`[data-slug="${INST.code}"]`, INST.slug); await page.click(`[data-activate="${INST.code}"]`); await settle(page);
    await page.click(`[data-instcard="${INST.code}"]`); await nav.loaded(page);
    const card = await text(page);
    check('institution card shows number, link and admin', card.includes(INST.number) && card.includes(`/${INST.slug}`) && card.includes('مسؤول المؤسسة')
      && !!(await page.$('#waShare')) && !!(await page.$('[data-print]')));
    await page.screenshot({ path: OUT + '/institution-card.png', fullPage: true });
    check('owner: no browser errors', errs.length === 0, errs.join(' | '));
    await ctx.close(); }

  // ---- admin creates a student: new-format number ----
  let acc;
  { const { ctx, page, errs } = await openAt('/', ADMIN, PW.admin);
    await nav.go(page, 'الكليات والأقسام');
    check('units show their kind (college / institute / center)', (await text(page)).includes('الكليات والمعاهد والمراكز'));
    await nav.go(page, 'الطلاب');
    await page.fill('#nsName', `طالب رابط ${RUN}`); await page.selectOption('#nsShift', 'evening');
    const [r] = await Promise.all([page.waitForResponse((x) => x.url().includes('/functions/v1/sis-accounts')
      && x.request().method() === 'POST', { timeout: 30000 }), page.click('#nsSave')]);
    acc = await r.json();
    const year = String(new Date().getFullYear());
    check('new student number = institution number + record number (year, category 1, sequence, Damm)',
      new RegExp(`^1010001${year}1\\d{6}$`).test(acc.uid || ''), acc.uid || JSON.stringify(acc));
    await page.waitForTimeout(500);
    const shown = await text(page);
    check('the admin is shown the 11-digit record number and the sign-in link', shown.includes('الرقم الجامعي (للدخول)') && shown.includes(`/${INST.slug}`));
    check('admin: no browser errors', errs.length === 0, errs.join(' | '));
    await ctx.close(); }
  const record = acc.uid.slice(7);   // the 11-digit record number

  // ---- the student signs in on the institution's own link with 9 digits ----
  { const { ctx, page, errs } = await openAt(`/${INST.slug}`, null);
    const login = await text(page);
    check('the institution link shows its name and asks for the record number', login.includes('جامعة تجريبية') && login.includes('رقم السجل'));
    await page.fill('#uid', record); await page.fill('#pw', acc.temporary_password); await page.click('#loginForm button[type=submit]');
    await page.waitForSelector('#pwForm', { timeout: 20000 });
    const pw = 'Tn-' + Math.random().toString(36).slice(2, 12) + 'X7';
    await page.fill('#pw1', pw); await page.fill('#pw2', pw); await page.click('#pwForm button[type=submit]');
    await page.waitForSelector('#sidebar .nav-item', { state: 'attached', timeout: 20000 }); await nav.loaded(page);
    check('student signs in with the 11-digit record number', !!(await page.$('#sidebar .nav-item')));
    await nav.go(page, 'الملف الشخصي');
    const prof = await text(page);
    check('profile shows the university number (11), the personal number (18) and the records list', prof.includes('الرقم الجامعي (للدخول)')
      && prof.includes('الرقم الشخصي') && prof.includes('أرقامي في المؤسسة') && prof.includes('قبول جديد'));
    check('student: no browser errors', errs.length === 0, errs.join(' | '));
    await ctx.close();
    acc.pw = pw; }

  // ---- the same person on another institution's link is refused ----
  { const { ctx, page } = await openAt(`/${OTHER}`, record, acc.pw);
    const msg = await page.textContent('#loginMsg');   // refused locally (check digit) or by the server
    check('the record number on another institution link does not sign in', (msg.includes('غير صالح') || msg.includes('غير صحيحة')) && !(await page.$('#sidebar .nav-item')), msg);
    await page.fill('#uid', acc.uid); await page.fill('#pw', acc.pw); await page.click('#loginForm button[type=submit]');
    await page.waitForFunction(() => /لا ينتمي|غير صحيحة/.test(document.querySelector('#loginMsg')?.textContent || ''), null, { timeout: 20000 })
      .catch(() => {});
    check('the full number of another institution is refused on this link', /لا ينتمي|غير صحيحة/.test((await page.textContent('#loginMsg')) || '')
      && !(await page.$('#sidebar .nav-item')));
    await ctx.close(); }
  { const { ctx, page } = await openAt('/no-such-inst', null);
    check('an unknown link says the link is wrong', (await text(page)).includes('الرابط غير صحيح'));
    await ctx.close(); }

  await browser.close();
  console.log(results.join('\n'));
  console.log(results.every((r) => r.startsWith('PASS')) ? '\nALL PASSED' : '\nSOME FAILED');
})().catch((e) => { console.log(results.join('\n')); console.error('ERROR', e.message); process.exit(1); });
