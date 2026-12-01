// Account security (migration 0050): the admin delegates resets to an employee (أمن الحسابات). A new student turns on
// two-step verification; the security officer cannot reset without a reason and the in-person identity check, cannot reset
// the admin, then resets the student's two-step verification and password. The student signs in without the old phone,
// must change the temporary password and sees the notice. Everything is in the institution log. Local app + STAGING.
// Usage: node tests/e2e-security.js <accounts.json> <dir>
const { chromium } = require('playwright');
const crypto = require('crypto');
const nav = require('./nav');
const PW = require(require('path').resolve(process.argv[2]));
const OUT = process.argv[3] || '.';
const BASE = process.env.BASE || 'http://127.0.0.1:8787';
const SLUG = 'test-uni';
const ADMIN = '101000120263000012';
const TEACHER = '101000120262000018';
const TEACHER_ID = '3e15e85c-793c-46ea-909b-e28587769d64';
const RUN = Date.now().toString(36);
const results = [];
const check = (name, ok, extra = '') => results.push(`${ok ? 'PASS' : 'FAIL'}  ${name}${extra ? '  — ' + extra : ''}`);

// RFC 6238 time-based code (SHA-1, 30 s, 6 digits) from a base32 secret, as an authenticator app computes it
function totp(secret) {
  const alpha = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';
  const bits = secret.replace(/=+$/, '').toUpperCase().split('').map((c) => alpha.indexOf(c).toString(2).padStart(5, '0')).join('');
  const key = Buffer.from(bits.match(/.{8}/g).map((b) => parseInt(b, 2)));
  const msg = Buffer.alloc(8); msg.writeBigUInt64BE(BigInt(Math.floor(Date.now() / 30000)));
  const h = crypto.createHmac('sha1', key).update(msg).digest();
  const o = h[h.length - 1] & 15;
  return String((h.readUInt32BE(o) & 0x7fffffff) % 1e6).padStart(6, '0');
}

(async () => {
  const proxy = process.env.HTTPS_PROXY ? { server: process.env.HTTPS_PROXY, bypass: '127.0.0.1,localhost' } : undefined;
  const browser = await chromium.launch({ proxy });
  const open = async (uid, pw, path = '') => {
    const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 } });
    const page = await ctx.newPage(); const errs = []; page.on('pageerror', (e) => errs.push(e.message));
    await page.goto(BASE + path); await page.waitForSelector('#uid');
    await page.fill('#uid', uid); await page.fill('#pw', pw); await page.click('#loginForm button[type=submit]');
    return { ctx, page, errs };
  };
  const ready = (p) => p.waitForSelector('#sidebar .nav-item', { state: 'attached', timeout: 25000 }).then(() => nav.loaded(p));
  const text = async (p) => (await p.textContent('main')).replace(/\s+/g, ' ');
  const setPassword = async (p, pw) => {
    await p.waitForSelector('#pwForm', { timeout: 25000 });
    await p.fill('#pw1', pw); await p.fill('#pw2', pw); await p.click('#pwForm button[type=submit]');
  };
  const staffRole = async (on) => {
    const a = await open(ADMIN, PW.admin); await ready(a.page);
    await nav.go(a.page, 'الكادر الإداري');
    if (on) {
      await a.page.selectOption('#grantTeacher', TEACHER_ID); await a.page.selectOption('#grantRole', 'security_officer');
      await a.page.click('#grantSave'); await a.page.waitForTimeout(1500); await nav.loaded(a.page);
    } else {
      const row = a.page.locator('tr', { hasText: 'أمن الحسابات' }).first();
      if (await row.count()) { await row.locator('[data-staffoff]').click(); await row.locator('[data-staffoff]').click(); await a.page.waitForTimeout(1500); }
    }
    const shown = (await a.page.locator('tr', { hasText: 'أمن الحسابات' }).count()) > 0;
    await a.ctx.close(); return shown;
  };

  await staffRole(false);   // a clean start

  // ---- a new student with two-step verification ----
  const name = `طالب الأمان ${RUN}`;
  const a = await open(ADMIN, PW.admin); await ready(a.page);
  await nav.go(a.page, 'الطلاب'); await a.page.fill('#nsName', name); await a.page.selectOption('#nsFac', '12');
  const [cr] = await Promise.all([a.page.waitForResponse((x) => x.url().includes('/functions/v1/sis-accounts'), { timeout: 30000 }),
    a.page.click('#nsSave')]);
  const acc = await cr.json(); await a.ctx.close();
  let pw = 'Sec-' + crypto.randomBytes(6).toString('hex') + 'Q7';
  let s = await open(acc.uid.slice(7), acc.temporary_password, `/${SLUG}`); await setPassword(s.page, pw); await ready(s.page);
  const secret = await s.page.evaluate(async () => {
    const { db } = await import('/js/data/client.js');
    const { data } = await db.auth.mfa.enroll({ factorType: 'totp', friendlyName: 'phone' });
    window.__f = data.id; return data.totp.secret;
  });
  // the challenge and the verification must come from the same address; through the test proxy they may not, so retry
  let verified = '';
  for (let i = 0; i < 20 && verified !== 'ok'; i++) {
    if (i) await s.page.waitForTimeout(1500);
    verified = await s.page.evaluate(async (code) => {
      const { db } = await import('/js/data/client.js');
      const { error } = await db.auth.mfa.challengeAndVerify({ factorId: window.__f, code });
      return error ? error.message : 'ok';
    }, totp(secret));
  }
  check('the student turns on two-step verification', verified === 'ok', verified);
  await s.ctx.close();
  s = await open(acc.uid.slice(7), pw, `/${SLUG}`);
  check('signing in now asks for the authenticator code', !!(await s.page.waitForSelector('#mfaLoginCode', { timeout: 20000 }).catch(() => null)));
  await s.ctx.close();

  // ---- the admin delegates; the security officer works ----
  check('the admin grants the «أمن الحسابات» role', await staffRole(true));
  const o = await open(TEACHER, PW.teacher); await ready(o.page);
  check('the security officer sees «أمن الحسابات» in the menu', (await nav.menuText(o.page)).includes('أمن الحسابات'));
  await nav.go(o.page, 'أمن الحسابات'); await o.page.fill('#secFind', name); await o.page.click('#secGo'); await nav.loaded(o.page);
  check('the officer finds the student, with two-step verification shown as on', (await text(o.page)).includes(name) && !!(await o.page.$('.sec-box .pill.ok')));
  const call = (sel) => Promise.all([o.page.waitForResponse((x) => x.url().includes('/functions/v1/institution-accounts'), { timeout: 30000 }), o.page.click(sel)]);
  await call('[data-secmfa="0"]');
  check('without a reason the reset is refused', (await o.page.textContent('#secMsg-0')).includes('اكتب السبب'));
  await o.page.fill('#secWhy-0', 'فقد هاتفه'); await call('[data-secmfa="0"]');
  check('without the in-person identity check the reset is refused', (await o.page.textContent('#secMsg-0')).includes('تحققت من هوية'));
  await o.page.check('#secId-0'); const [mr] = await call('[data-secmfa="0"]');
  const mj = await mr.json();
  check('the officer resets two-step verification', mr.status() === 200 && mj.removed === 1, JSON.stringify(mj));
  const [pr] = await call('[data-secpw="0"]'); const reset = await pr.json();
  check('the officer resets the password (temporary, shown once)', pr.status() === 200 && (reset.temporary_password || '').length >= 12
    && !!(await o.page.$('#tmpPw')));
  await o.page.fill('#secFind', 'مسؤول الجامعة'); await o.page.click('#secGo'); await nav.loaded(o.page);
  check('the admin\'s account is reset only by the admin', (await text(o.page)).includes('يعيده مسؤول المؤسسة فقط'));
  const adminId = await o.page.evaluate(async () => {
    const { db } = await import('/js/data/client.js');
    const { data } = await db.rpc('security_people', { p_inst: '022', p_query: 'مسؤول الجامعة' });
    const r = await db.functions.invoke('institution-accounts', { body: { action: 'reset', institution_code: '022',
      person_id: data?.[0]?.person_id, reason: 'test', identity_checked: true } });
    return r.error ? 'refused' : 'done';
  });
  check('…and the server refuses it too', adminId === 'refused');
  check('no browser errors (officer)', o.errs.length === 0, o.errs.join(' | '));
  await o.page.screenshot({ path: OUT + '/security-officer.png', fullPage: true });
  await o.ctx.close();

  // ---- the student signs in again ----
  s = await open(acc.uid.slice(7), reset.temporary_password, `/${SLUG}`);
  pw = 'Sec-' + crypto.randomBytes(6).toString('hex') + 'Q8'; await setPassword(s.page, pw); await ready(s.page);
  const t = await text(s.page);
  check('the student signs in without the old phone and must change the temporary password', true);
  check('the student sees the notice of the reset by the institution', t.includes('من قبل مؤسستك') && t.includes('إن لم تطلب ذلك'));
  await s.page.click('#secNoticeOk'); await s.page.waitForTimeout(800);
  await nav.go(s.page, 'الملف الشخصي');
  check('after «علمت» the notice is gone', !(await text(s.page)).includes('من قبل مؤسستك'));
  await s.ctx.close();

  // ---- the institution log; the role is withdrawn ----
  const l = await open(ADMIN, PW.admin); await ready(l.page);
  await nav.go(l.page, 'سجل المؤسسة');
  const log = await text(l.page);
  check('the institution log has both resets', log.includes('إعادة ضبط التحقق بخطوتين') && log.includes('إعادة تعيين كلمة مرور'));
  await l.ctx.close();
  check('the role is withdrawn at the end', !(await staffRole(false)));
  await browser.close();
  console.log(results.join('\n'));
  console.log(results.every((x) => x.startsWith('PASS')) ? '\nALL PASSED' : '\nSOME FAILED');
})().catch((e) => { console.log(results.join('\n')); console.error('ERROR', e.message); process.exit(1); });
