// After the password, accounts with two-step verification enter the 6-digit code from their authenticator app.
import { mfaFactors, mfaVerify } from '../../data/auth.js';
import { $, main } from '../../core/dom.js';
import { errText } from '../../core/ui.js';
import { setShell } from '../../shell/drawer.js';
import { loadMe, logout } from '../../app/session.js';

export function renderMfaChallenge() {
  setShell(false);
  main.innerHTML = `<div class="card narrow"><h3 class="center">التحقق بخطوتين</h3>
    <p class="small muted center">افتح تطبيق المصادقة في هاتفك واكتب الرمز الظاهر.</p>
    <form id="mfaForm"><label for="mfaLoginCode">الرمز (6 أرقام)</label>
      <input id="mfaLoginCode" inputmode="numeric" autocomplete="one-time-code" maxlength="6" required>
      <button class="w-full mt-2" type="submit">متابعة</button></form>
    <p id="mfaLoginMsg" class="small"></p>
    <div class="center"><button class="ghost" id="mfaLogout">تسجيل الخروج</button></div></div>`;
  $('mfaLogout').onclick = logout;
  $('mfaForm').onsubmit = async (e) => {
    e.preventDefault();
    const factor = (await mfaFactors()).find((f) => f.status === 'verified');
    const { error } = factor ? await mfaVerify(factor.id, $('mfaLoginCode').value.trim()) : { error: true };
    if (error) { $('mfaLoginMsg').innerHTML = errText({ message: 'الرمز غير صحيح.' }); return; }
    await loadMe();
  };
}
