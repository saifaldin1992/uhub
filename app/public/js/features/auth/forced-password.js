// Shown when the account must change its password before using the app (first sign-in or after a reset).
import { $, main } from '../../core/dom.js';
import { setShell } from '../../shell/drawer.js';
import { loadMe, logout } from '../../app/session.js';
import { passwordForm, bindPassword } from '../account/password.js';

export const LOGOUT_LINK = '<div class="center"><button class="ghost" id="plainLogout">تسجيل الخروج</button></div>';

export function renderForcedPassword(uid) {
  setShell(false);
  main.innerHTML = passwordForm(true) + LOGOUT_LINK;
  bindPassword(uid, loadMe);
  $('plainLogout').onclick = logout;
}
