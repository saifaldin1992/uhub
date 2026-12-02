// The card shown ONCE when an account is created or its password is reset, made like a bank card: the institution, the person,
// the sign-in number, the sign-in link and the temporary password. Each value is copied with one tap, exactly as it is typed at
// sign-in (the number without spaces); «copy all» gives a message ready to send to the account's owner.
import { esc } from './dom.js';
import { fmtId } from './ids.js';
import { brand } from './brand.js';

const COPY_ICON = '<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="8" y="8" width="12" height="12" rx="2"/>'
  + '<path d="M16 8V6a2 2 0 0 0-2-2H6a2 2 0 0 0-2 2v8a2 2 0 0 0 2 2h2"/></svg>';
const CHIP = '<svg class="cred-chip" viewBox="0 0 40 30" aria-hidden="true"><rect x="1" y="1" width="38" height="28" rx="6"/>'
  + '<path d="M1 11h12M1 19h12M27 11h12M27 19h12M13 1v28M27 1v28"/></svg>';

const field = (label, value, shown, id = '', kind = '') => `<div class="cred-field">
  <span class="cred-label">${esc(label)}</span>
  <span class="cred-value ${kind}" dir="ltr"${id ? ` id="${id}"` : ''}>${esc(shown)}</span>
  <button type="button" class="cred-copy" data-copy="${esc(value)}" aria-label="نسخ ${esc(label)}">${COPY_ICON}<span>نسخ</span></button></div>`;

/**
 * o: { title, institution, name, role, uid, numberLabel, link, password, note }
 * The password field keeps id="tmpPw" (it is shown once; the tests look for it).
 */
export function credentialCard(o) {
  const uid = String(o.uid || '').replace(/\s+/g, '');
  const typed = fmtId(uid).replace(/\s+/g, '');   // the number as it is typed at sign-in (what the card shows, without spaces)
  const all = [o.institution, `الاسم: ${o.name}`, `${o.numberLabel}: ${typed}`, o.link ? `رابط الدخول: ${o.link}` : '',
    o.password ? `كلمة المرور المؤقتة: ${o.password}` : '', o.password ? 'غيّر كلمة المرور عند أول دخول.' : '']
    .filter(Boolean).join('\n');
  return `<div class="card cred notice" role="region" aria-label="${esc(o.title)}">
  <h3 class="cred-title">${esc(o.title)}</h3>
  <div class="cred-face">
    <div class="cred-top"><b class="cred-inst">${esc(o.institution || '')}</b>${CHIP}</div>
    <div class="cred-number" dir="ltr">${esc(fmtId(uid))}</div>
    <div class="cred-bottom"><div><small>${esc(o.role || 'صاحب الحساب')}</small><b>${esc(o.name)}</b></div>
      <span class="cred-brand">${esc(brand.name || '')}</span></div>
  </div>
  <div class="cred-fields">
    ${field(o.numberLabel, typed, fmtId(uid))}
    ${o.link ? field('رابط الدخول', o.link, o.link, '', 'link') : ''}
    ${o.password ? field('كلمة المرور المؤقتة', o.password, o.password, 'tmpPw') : ''}
  </div>
  <p class="small ${o.password ? 'bad' : 'muted'} cred-note">${esc(o.note || '')}</p>
  <button type="button" class="cred-all" data-copy="${esc(all)}">${COPY_ICON}<span>نسخ الكل كرسالة</span></button>
</div>`;
}

async function copy(text) {
  try { await navigator.clipboard.writeText(text); return true; } catch { /* older browsers and some in-app browsers */ }
  const area = document.createElement('textarea');
  area.value = text; area.setAttribute('readonly', ''); area.style.position = 'fixed'; area.style.opacity = '0';
  document.body.append(area); area.select();
  let ok = false;
  try { ok = document.execCommand('copy'); } catch { ok = false; }
  area.remove();
  return ok;
}

/** Makes the copy buttons of every credential card inside `root` work (call after the card is on the page). */
export function bindCredentialCard(root = document) {
  root.querySelectorAll('.cred [data-copy]').forEach((btn) => {
    btn.onclick = async () => {
      const label = btn.querySelector('span');
      const before = label.textContent;
      const ok = await copy(btn.dataset.copy);
      label.textContent = ok ? 'تم النسخ ✓' : 'انسخ يدوياً';
      btn.classList.toggle('done', ok);
      setTimeout(() => { label.textContent = before; btn.classList.remove('done'); }, 1800);
    };
  });
}
