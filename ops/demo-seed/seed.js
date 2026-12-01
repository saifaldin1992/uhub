// uhub — STAGING ONLY. Builds the demo institution «جامعة العرض» through the platform's own functions, signed in as each
// role in turn (platform owner → institution admin → teachers → students), so everything is exactly what the screens create.
// Never run against production. No password is stored in the repository: temporary passwords live only in the state file
// given on the command line (keep it in a scratch folder, never commit it) and are discarded at the end.
// Usage: node ops/demo-seed/seed.js <accounts.json> <state.json> <phase: owner|admin|teach|students|all> [base URL]
const { chromium } = require('playwright');
const fs = require('fs');
const data = require('./data');

const PW = require(require('path').resolve(process.argv[2]));
const STATE = process.argv[3];
const PHASE = process.argv[4] || 'all';
const BASE = process.argv[5] || 'http://127.0.0.1:8787';
const state = fs.existsSync(STATE) ? JSON.parse(fs.readFileSync(STATE, 'utf8')) : {};
const save = () => fs.writeFileSync(STATE, JSON.stringify(state, null, 1));
const strong = () => `Demo-${Math.random().toString(36).slice(2, 10)}${Math.random().toString(36).slice(2, 6).toUpperCase()}7`;
const log = (...a) => console.log(new Date().toISOString().slice(11, 19), ...a);

async function session(browser, uid, password) {
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 }, bypassCSP: true });   // the seed runs code strings in the page
  const page = await ctx.newPage();
  page.on('pageerror', (e) => log('PAGE ERROR', e.message));
  await page.goto(BASE); await page.waitForSelector('#uid');
  await page.fill('#uid', uid); await page.fill('#pw', password); await page.click('#loginForm button[type=submit]');
  await page.waitForSelector('#sidebar .nav-item, #pwForm, #loginMsg:not(:empty)', { state: 'attached', timeout: 30000 });
  if (await page.$('#pwForm')) {   // a temporary password: set a new one (kept only in the state file)
    const pw = strong();
    await page.fill('#pw1', pw); await page.fill('#pw2', pw); await page.click('#pwForm button[type=submit]');
    await page.waitForSelector('#sidebar .nav-item', { state: 'attached', timeout: 30000 });
    password = pw;
  }
  if (!(await page.$('#sidebar .nav-item'))) throw new Error(`sign-in failed for ${uid.slice(-6)}`);
  // run(fn, arg): fn runs in the page with M = the platform's data modules
  const run = (fn, arg) => page.evaluate(async ({ src, arg }) => {
    const names = ['platform', 'billing', 'structure', 'members', 'study', 'services', 'leader', 'cards', 'photos', 'access', 'auth'];
    const M = Object.fromEntries(await Promise.all(names.map(async (n) => [n, await import(`/js/data/${n}.js`)])));
    return (0, eval)(`(${src})`)(M, arg);
  }, { src: fn.toString(), arg });
  return { ctx, page, run, password };
}

const must = (r, what) => { if (r && r.error) throw new Error(`${what}: ${r.error.message || JSON.stringify(r.error)}`); return r && r.data; };

async function ownerPhase(browser) {
  const s = await session(browser, PW.owner_uid, PW.owner);
  const out = await s.run(async (M, d) => {
    const r = {};
    r.created = await M.platform.createInstitution(d.code, d.name, d.gov, 'university');
    const num = (await M.platform.suggestNumber(d.code)).data;
    r.activated = await M.platform.activateInstitution(d.code, String(num), d.slug);
    const today = new Date().toISOString().slice(0, 10);
    const year = new Date(Date.now() + 365 * 864e5).toISOString().slice(0, 10);
    r.sub = await M.billing.setSubscription(d.code, { plan: 'standard', status: 'active', starts: today, ends: year, notes: 'بيانات عرض على التجريبي' });
    r.admin = await M.platform.createAdmin(d.code, d.adminName);
    return { number: String(num), err: [r.created, r.activated, r.sub, r.admin].map((x) => x?.error?.message).filter(Boolean),
      admin: r.admin?.data };
  }, data.institution);
  if (!out.admin?.temporary_password) throw new Error(`owner phase: ${out.err.join(' | ')}`);
  state.number = out.number;
  state.admin = { uid: out.admin.uid, password: out.admin.temporary_password };
  save(); log('owner phase done: institution', out.number, out.err.length ? `(notes: ${out.err.join(' | ')})` : '');
  await s.ctx.close();
}

module.exports = { session, must, save, state, log, strong };
if (require.main === module) {
  (async () => {
    const browser = await chromium.launch();
    try {
      if (PHASE === 'owner' || PHASE === 'all') await ownerPhase(browser);
      for (const p of ['admin', 'teach', 'assign', 'students']) {
        if (PHASE === p || PHASE === 'all') await require(`./phase-${p}`)(browser, { session, must, save, state, log, data });
      }
      if (PHASE === 'cards') {   // re-run only the cards and access part of the admin phase
        const s = await session(browser, state.admin.uid, state.admin.password);
        await require('./phase-admin-cards')(s, { save, state, log, data, code: data.institution.code });
        await s.ctx.close();
      }
    } finally { await browser.close(); }
  })().catch((e) => { console.error('ERROR', e.message); process.exit(1); });
}
