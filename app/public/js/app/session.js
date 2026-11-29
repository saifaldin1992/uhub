// Who is signed in, and which screen they land on.
import { sb } from '../core/config.js';
import { $, main } from '../core/dom.js';
import { state, isOwner } from '../core/state.js';
import { LOADING } from '../core/ui.js';
import { setShell } from '../shell/drawer.js';
import { render } from './router.js';
import { renderLogin } from '../features/auth/login.js';
import { renderForcedPassword } from '../features/auth/forced-password.js';
import { renderBlocked } from '../features/auth/blocked.js';

function renderUnlinked() {
  setShell(false);
  main.innerHTML = `<div class="card narrow"><h3>الحساب غير مرتبط</h3>
    <p class="muted">هذا الحساب غير مرتبط بسجل في المنصة، أو أن مؤسستك معطّلة حالياً. راجع إدارة مؤسستك.</p>
    <button id="out">خروج</button></div>`;
  $('out').onclick = logout;
}

async function loadProfile(uid) {
  const { data: person } = await sb.from('persons').select('*').eq('uid', uid).single();
  const [{ data: student }, { data: teacher }, { data: roles }] = await Promise.all([
    sb.from('students').select('*').eq('person_id', person.id).maybeSingle(),
    sb.from('teachers').select('*').eq('person_id', person.id).maybeSingle(),
    sb.from('role_assignments').select('role,scope_type,scope_code').eq('person_id', person.id).is('revoked_at', null),
  ]);
  return { person, student, teacher, roles: roles || [] };
}

export async function loadMe() {
  main.innerHTML = LOADING;
  const { data: restr } = await sb.rpc('my_restriction');
  const restriction = restr?.[0] || null;
  if (restriction?.level === 'blocked') return renderBlocked(restriction);

  const { data: status, error } = await sb.rpc('my_account_status');
  if (error || !status?.length) return renderUnlinked();
  const uid = status[0].uid.trim();
  if (status[0].must_change_password) return renderForcedPassword(uid);

  state.me = { uid, restriction, ...(await loadProfile(uid)) };
  if (isOwner() && !state.me.student && !state.me.teacher && state.view === 'home') state.view = 'owner';
  state.openGroup = null;
  return render();
}

export async function logout() {
  await sb.auth.signOut();
  state.me = null;
  state.view = 'home';
  renderLogin();
}
