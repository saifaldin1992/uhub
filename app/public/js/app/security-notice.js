// The notice a person sees after the institution reset their password or their two-step verification (migration 0050):
// shown at the top of every screen until they confirm they read it. If they did not ask for it, they go to their institution.
import { ackNotice } from '../data/security.js';
import { state } from '../core/state.js';
import { fmtDateTime } from '../core/ui.js';

const KIND = { 'person.password_reset': 'أُعيد تعيين كلمة مرور حسابك', 'person.mfa_reset': 'أُعيد ضبط التحقق بخطوتين لحسابك' };

export function noticeBanner() {
  const n = state.securityNotice;
  if (!n) return '';
  return `<div class="card notice" id="secNotice"><h3>${KIND[n.kind] || 'تغيير على أمان حسابك'} من قبل مؤسستك</h3>
    <p>في ${fmtDateTime(n.at)}. إن لم تطلب ذلك بنفسك فراجع مؤسستك فوراً.</p>
    ${n.kind === 'person.mfa_reset' ? '<p class="small">فعّل التحقق بخطوتين من جديد من «الحساب ← التحقق بخطوتين».</p>' : ''}
    <button class="ghost" id="secNoticeOk">علمت</button></div>`;
}

export function bindNotice() {
  const b = document.getElementById('secNoticeOk');
  if (!b) return;
  b.onclick = async () => {
    await ackNotice();
    state.securityNotice = null;
    document.getElementById('secNotice')?.remove();
  };
}
