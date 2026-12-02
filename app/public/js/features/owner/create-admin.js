// Creates an institution's admin account through the server-side function (it needs the service role), and draws the one-time
// sign-in card of a new or reset admin.
import { createAdmin } from '../../data/platform.js';
import { putWhenReady } from '../../core/dom.js';
import { errText } from '../../core/ui.js';
import { institutionLink } from '../../core/tenant.js';
import { credentialCard, bindCredentialCard } from '../../core/credential-card.js';

const names = new Map();   // institution code → name, told by the screens that show the institution
export const rememberInstitution = (code, name) => { if (code && name) names.set(String(code).trim(), name); };

/** The sign-in card of an institution admin (`title`: what happened). An 18-digit number starts with the institution's number,
 *  so the sign-in link is that institution's own. */
export function adminCard(data, title) {
  const uid = String(data.uid || '').trim();
  return credentialCard({
    title, institution: names.get(String(data.institution_code || '').trim()) || `المؤسسة ${data.institution_code || ''}`,
    name: data.full_name, role: 'مسؤول المؤسسة', uid, numberLabel: uid.length === 18 ? 'الرقم الجامعي (للدخول)' : 'الرقم الموحد',
    link: uid.length === 18 ? institutionLink({ number: uid.slice(0, 7) }) : location.origin, password: data.temporary_password,
    note: 'تظهر كلمة المرور مرة واحدة فقط. سلّمها للمسؤول بطريقة آمنة، وسيُطلب منه تغييرها عند أول دخول.',
  });
}

/** Puts a card in #adminResult even if the page is being drawn again: the password is shown once and stored nowhere readable
 *  (before, a card written while the page was redrawn was lost, and the password with it). */
export function showAdminCard(card) {
  putWhenReady('adminResult', card, () => { bindCredentialCard(document.getElementById('adminResult')); window.scrollTo(0, 0); });
}

/** Creates the admin and shows the card; returns the result with its card (null on failure). */
export async function createInstitutionAdmin(code, name, button, msgEl) {
  button.disabled = true;
  const { data, error } = await createAdmin(code, name);
  button.disabled = false;
  if (error) { msgEl.innerHTML = errText(error); return null; }
  const card = adminCard(data, 'تم إنشاء حساب مسؤول المؤسسة');
  showAdminCard(card);
  return { ...data, card };
}
