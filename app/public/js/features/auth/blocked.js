// A blocked person sees only a generic notice and can send an appeal to their institution.
import { sb } from '../../core/config.js';
import { $, main, esc } from '../../core/dom.js';
import { errText } from '../../core/ui.js';
import { setShell } from '../../shell/drawer.js';
import { logout } from '../../app/session.js';
import { LOGOUT_LINK } from './forced-password.js';

export function renderBlocked(restriction) {
  setShell(false);
  main.innerHTML = `<div class="card narrow notice"><h3>${esc(restriction.message)}</h3>
    <label for="ap">نص الاعتراض</label><textarea id="ap" rows="4" maxlength="2000"></textarea>
    <button class="mt-2" id="apSend">إرسال الاعتراض</button><p id="apMsg" class="small"></p></div>${LOGOUT_LINK}`;
  $('plainLogout').onclick = logout;
  $('apSend').onclick = async () => {
    const { error } = await sb.rpc('submit_appeal', { p_message: $('ap').value.trim() });
    $('apMsg').innerHTML = error
      ? errText({ message: 'لم يُرسل الاعتراض. يجب أن يكون بين 10 و2000 حرف.' })
      : '<span class="ok">تم إرسال الاعتراض إلى إدارة مؤسستك.</span>';
  };
}
