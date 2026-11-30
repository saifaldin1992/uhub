// Two-step verification: after the password, a 6-digit code from an authenticator app on the phone
// (Google Authenticator, Microsoft Authenticator, ...). Strongly recommended for the owner and institution admins.
import { mfaFactors, mfaEnroll, mfaVerify, mfaRemove } from '../../data/auth.js';
import { $, esc } from '../../core/dom.js';
import { errText } from '../../core/ui.js';
import { render } from '../../app/router.js';

let pending = null;   // the factor being set up: { id, qr, secret }

export async function view() {
  const verified = (await mfaFactors()).filter((f) => f.status === 'verified');
  if (verified.length) {
    return `<div class="card"><h3>التحقق بخطوتين <span class="pill ok">مفعّل</span></h3>
      <p class="small muted">عند كل دخول يُطلب رمز من تطبيق المصادقة في هاتفك بعد كلمة المرور.</p>
      <button class="ghost" id="mfaOff" data-factor="${esc(verified[0].id)}">إيقاف التحقق بخطوتين</button><p id="mfaMsg" class="small"></p></div>`;
  }
  return `<div class="card"><h3>التحقق بخطوتين <span class="pill bad">متوقف</span></h3>
    <p>يحمي حسابك حتى لو عرف أحد كلمة مرورك: بعد كلمة المرور يُطلب رمز من 6 أرقام يظهر في تطبيق المصادقة على هاتفك.</p>
    <p class="small muted">ثبّت تطبيقاً مثل Google Authenticator أو Microsoft Authenticator، ثم اضغط «بدء التفعيل».</p>
    <button id="mfaStart">بدء التفعيل</button><div id="mfaSetup"></div><p id="mfaMsg" class="small"></p></div>`;
}

const setupHtml = (p) => `<div class="mt-2"><p>1. امسح الرمز بتطبيق المصادقة:</p><img class="qr" src="${esc(p.qr)}" alt="رمز QR للتفعيل">
  <p class="small">أو أدخل هذا المفتاح يدوياً: <b class="id">${esc(p.secret)}</b></p>
  <label for="mfaCode">2. اكتب الرمز الظاهر في التطبيق</label>
  <div class="row"><input id="mfaCode" inputmode="numeric" autocomplete="one-time-code" maxlength="6" class="w-m">
    <button id="mfaConfirm">تأكيد التفعيل</button></div></div>`;

export function bind() {
  if ($('mfaStart')) {
    $('mfaStart').onclick = async () => {
      for (const f of (await mfaFactors()).filter((x) => x.status !== 'verified')) await mfaRemove(f.id);   // abandoned set-ups
      const { data, error } = await mfaEnroll();
      if (error) { $('mfaMsg').innerHTML = errText(error); return; }
      pending = { id: data.id, qr: data.totp.qr_code, secret: data.totp.secret };
      $('mfaSetup').innerHTML = setupHtml(pending);
      $('mfaStart').hidden = true;
      $('mfaConfirm').onclick = async () => {
        const { error: e } = await mfaVerify(pending.id, $('mfaCode').value.trim());
        if (e) { $('mfaMsg').innerHTML = errText({ message: 'الرمز غير صحيح، أعد المحاولة بالرمز الجديد.' }); return; }
        pending = null;
        render();
      };
    };
  }
  if ($('mfaOff')) {
    $('mfaOff').onclick = async (e) => {
      const btn = e.currentTarget;
      if (!btn.dataset.armed) { btn.dataset.armed = '1'; btn.textContent = 'تأكيد الإيقاف'; btn.className = 'danger'; return; }
      const { error } = await mfaRemove(btn.dataset.factor);
      if (error) $('mfaMsg').innerHTML = errText(error); else render();
    };
  }
}

/** Recommendation card for powerful accounts (owner, institution admin) while two-step verification is off. */
export async function mfaAdvice() {
  if ((await mfaFactors()).some((f) => f.status === 'verified')) return '';
  return `<div class="card notice"><b>فعّل التحقق بخطوتين لحماية حسابك.</b>
    <p class="small">حسابك يملك صلاحيات واسعة؛ التحقق بخطوتين يمنع الدخول حتى لو عرف أحد كلمة مرورك.</p>
    <button class="ghost" data-go="mfa">تفعيل الآن</button></div>`;
}
