// Change password (self-service, and the forced change after a reset).
import { sb } from '../../core/config.js';
import { $ } from '../../core/dom.js';
import { state } from '../../core/state.js';
import { errText } from '../../core/ui.js';

export function passwordForm(forced) {
  const title = forced ? 'يجب تغيير كلمة المرور قبل المتابعة' : 'تغيير كلمة المرور';
  return `<div class="card ${forced ? 'narrow' : ''}"><h3>${title}</h3>
    <form id="pwForm">
      <label for="pw1">كلمة المرور الجديدة (10 أحرف على الأقل)</label>
      <input id="pw1" type="password" autocomplete="new-password" required minlength="10">
      <label for="pw2">تأكيد كلمة المرور</label>
      <input id="pw2" type="password" autocomplete="new-password" required minlength="10">
      <button class="mt-2" type="submit">حفظ</button>
    </form><p id="pwMsg" class="small"></p></div>`;
}

function problem(a, b, uid) {
  if (a.length < 10) return 'كلمة المرور قصيرة.';
  if (a !== b) return 'كلمتا المرور غير متطابقتين.';
  if (a.includes(uid)) return 'لا تستخدم رقمك الموحد في كلمة المرور.';
  return null;
}

/** onDone runs after a successful change (used by the forced flow to continue into the app). */
export function bindPassword(uid, onDone) {
  $('pwForm').onsubmit = async (e) => {
    e.preventDefault();
    const a = $('pw1').value;
    const issue = problem(a, $('pw2').value, uid);
    if (issue) { $('pwMsg').innerHTML = `<span class="bad">${issue}</span>`; return; }
    const { error } = await sb.auth.updateUser({ password: a });
    if (error) { $('pwMsg').innerHTML = errText(error); return; }
    await sb.rpc('complete_password_change');
    $('pwMsg').innerHTML = '<span class="ok">تم تغيير كلمة المرور.</span>';
    await onDone?.();
  };
}

export const view = async () => passwordForm(false);
export const bind = () => bindPassword(state.me.uid);
