// Session state shared by the shell and the screens.
export const state = {
  me: null,          // { uid, person, student, teacher, roles, restriction }
  view: 'home',      // current screen
  openGroup: null,   // side-menu group whose submenu is open
  param: null,       // argument of the current screen (e.g. an institution code)
};

export const adminOf = () => (state.me?.roles || [])
  .filter((r) => r.role === 'university_admin' && r.scope_type === 'university')
  .map((r) => r.scope_code.trim());

export const isOwner = () => (state.me?.roles || []).some((r) => r.role === 'platform_owner');

export function roleName() {
  const me = state.me;
  if (isOwner()) return 'مالك المنصة';
  if (adminOf().length) return 'مسؤول المؤسسة';
  if (me?.teacher) return 'مدرّس';
  if (me?.student) return 'طالب';
  return 'مستخدم';
}
