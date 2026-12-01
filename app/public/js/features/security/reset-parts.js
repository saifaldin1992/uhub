// The account-security card used in a person's file and in «أمن الحسابات»: reset the password, or reset two-step
// verification (the authenticator phone was lost). Both need a written reason and the confirmation that the person's
// identity was checked in person; both are audited and the person sees a notice at the next sign-in.
import { resetMemberPassword, resetMemberMfa } from '../../data/members.js';
import { $ } from '../../core/dom.js';
import { errText, okText } from '../../core/ui.js';

/** `id` makes the field ids unique when several cards are on one page; `adminOnly`: only the admin may reset this account. */
export function securityCard(id, { mfa = null, adminOnly = false, canAdmin = true } = {}) {
  if (adminOnly && !canAdmin) {
    return `<p class="small muted">هذا الحساب (مسؤول أو أمن حسابات) يعيده مسؤول المؤسسة فقط.</p>`;
  }
  const on = mfa ? '<span class="pill ok">مفعّل</span>' : '<span class="pill">غير مفعّل</span>';
  const state = mfa === null ? '' : `<p class="small">التحقق بخطوتين: ${on}</p>`;
  return `<div class="sec-box">${state}
    <input id="secWhy-${id}" maxlength="200" placeholder="السبب (إلزامي)، مثلاً: نسي كلمة المرور / فقد هاتفه">
    <label class="row mt-1"><input type="checkbox" id="secId-${id}"> تحققت من هوية صاحب الحساب حضورياً (الهوية أو البطاقة)</label>
    <div class="row mt-1"><button class="ghost" data-secpw="${id}">إعادة تعيين كلمة المرور</button>
      <button class="ghost" data-secmfa="${id}">إعادة ضبط التحقق بخطوتين</button></div>
    <p class="small muted">لا تُنفَّذ بطلب هاتفي أو برسالة. تُسجَّل في سجل المؤسسة، ويُبلَّغ صاحب الحساب عند دخوله.</p>
    <p class="small" id="secMsg-${id}"></p></div>`;
}

/** Binds every card on the page. `personOf(id)` gives the person id for a card id; `show(data)` shows a temporary password. */
export function bindSecurity(code, personOf, show) {
  const run = async (id, btn, call, done) => {
    const msg = $(`secMsg-${id}`);
    btn.disabled = true;
    const { data, error } = await call(code, personOf(id), $(`secWhy-${id}`).value.trim(), $(`secId-${id}`).checked);
    btn.disabled = false;
    if (error) { msg.innerHTML = errText(error); return; }
    done(data, msg);
  };
  document.querySelectorAll('[data-secpw]').forEach((b) => {
    b.onclick = () => run(b.dataset.secpw, b, resetMemberPassword, (data) => show(data));
  });
  document.querySelectorAll('[data-secmfa]').forEach((b) => {
    b.onclick = () => run(b.dataset.secmfa, b, resetMemberMfa, (data, msg) => {
      msg.innerHTML = okText(data.removed ? `أُعيد ضبط التحقق بخطوتين لـ ${data.full_name}: يدخل بكلمة مروره ويفعّله من جديد.`
        : `لم يكن التحقق بخطوتين مفعّلاً لـ ${data.full_name}. سُجّل الإجراء.`);
    });
  });
}

