// Who is signed in, and which screen they land on.
import { signOut, myRestriction, myAccountStatus, assurance } from '../data/auth.js';
import { loadProfile } from '../data/people.js';
import { myNotice } from '../data/security.js';
import { $, main } from '../core/dom.js';
import { state, isOwner } from '../core/state.js';
import { memberOf } from '../core/membership.js';
import { setHomeInstitution } from '../core/ids.js';
import { LOADING } from '../core/ui.js';
import { setShell } from '../shell/drawer.js';
import { render } from './router.js';
import { renderLogin } from '../features/auth/login.js';
import { renderForcedPassword } from '../features/auth/forced-password.js';
import { renderBlocked } from '../features/auth/blocked.js';
import { renderMfaChallenge } from '../features/auth/mfa-challenge.js';

function renderUnlinked() {
  setShell(false);
  main.innerHTML = `<div class="card narrow"><h3>الحساب غير مرتبط</h3>
    <p class="muted">هذا الحساب غير مرتبط بسجل في المنصة، أو أن مؤسستك معطّلة حالياً. راجع إدارة مؤسستك.</p>
    <button id="out">خروج</button></div>`;
  $('out').onclick = logout;
}

export async function loadMe() {
  main.innerHTML = LOADING;
  if ((await assurance()).needed) return renderMfaChallenge();   // two-step verification code still to enter
  const restriction = await myRestriction();
  if (restriction?.level === 'blocked') return renderBlocked(restriction);

  const status = await myAccountStatus();
  if (!status) return renderUnlinked();
  const uid = status.uid.trim();
  if (status.must_change_password) return renderForcedPassword(uid);

  state.me = { uid, restriction, ...(await loadProfile(uid)) };
  state.securityNotice = (await myNotice()).data || null;   // a reset by the institution since the last sign-in
  setHomeInstitution(state.me.institution?.number);
  if (state.tenant && !isOwner() && !memberOf(state.me, state.tenant.code)) {   // signed in on another institution's link
    await signOut();
    state.me = null;
    return renderLogin('هذا الحساب لا ينتمي إلى هذه المؤسسة. ادخل من رابط مؤسستك.');
  }
  if (isOwner() && !state.me.student && !state.me.teacher && state.view === 'home') state.view = 'owner';
  state.openGroup = null;
  return render();
}

export async function logout() {
  await signOut();
  state.me = null;
  state.view = 'home';
  renderLogin();
}
