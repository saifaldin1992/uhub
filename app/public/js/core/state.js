// Session state shared by the shell and the screens.
export const state = {
  me: null,          // { uid, person, student, teacher, roles, restriction }
  view: 'home',      // current screen
  openGroup: null,   // side-menu group whose submenu is open
  param: null,       // argument of the current screen (e.g. an institution code)
  lead: 0,           // which leadership post is shown (a person may lead more than one)
  tenant: null,      // the institution of the link the app was opened from: { code, number, slug, name, ... }
};

export const adminOf = () => (state.me?.roles || [])
  .filter((r) => r.role === 'university_admin' && r.scope_type === 'university')
  .map((r) => r.scope_code.trim());

/** Institutions where the person works in the registration office (administrative staff). */
export const registrarOf = () => (state.me?.roles || [])
  .filter((r) => r.role === 'registrar' && r.scope_type === 'university')
  .map((r) => r.scope_code.trim());

export const isAdmin = () => adminOf().length > 0;

/** Institutions where the person holds a role of the information system: human resources, auditor. */
const roleOf = (role) => (state.me?.roles || []).filter((r) => r.role === role && r.scope_type === 'university').map((r) => r.scope_code.trim());
export const hrOf = () => roleOf('hr');
export const auditorOf = () => roleOf('auditor');
export const cardsOf = () => roleOf('card_officer');
export const securityOf = () => roleOf('security_officer');

/** The institution whose office screens the person uses (admin first, then registration office). */
export const officeInst = () => adminOf()[0] || registrarOf()[0] || hrOf()[0] || auditorOf()[0] || cardsOf()[0] || securityOf()[0];

/** The leadership post on screen: { role, inst, fac, dept, title } or null. */
export function leadScope() {
  const list = state.me?.leadership || [];
  const l = list[state.lead] || list[0];
  if (!l) return null;
  const college = !l.department_id;   // a dean, or the presidency reading one college at a time
  const head = { dean: 'عمادة', president: 'رئاسة الجامعة', vice_president_academic: 'المعاون العلمي', vice_president_admin: 'المعاون الإداري' };
  return { role: l.role, inst: l.institution_code.trim(), fac: l.faculty_code.trim(), dept: college ? null : l.department_id,
    title: college ? (head[l.role] && l.role !== 'dean' ? `${head[l.role]} — ${l.faculty_name}` : `عمادة ${l.faculty_name}`)
      : `رئاسة قسم ${l.department_name}`,
    faculty: l.faculty_name, department: l.department_name };
}

export const isOwner = () => (state.me?.roles || []).some((r) => r.role === 'platform_owner');

export function roleName() {
  const me = state.me;
  if (isOwner()) return 'مالك المنصة';
  if (adminOf().length) return 'مسؤول المؤسسة';
  if (registrarOf().length && !me?.teacher) return 'موظف إداري';
  if (hrOf().length && !me?.teacher) return 'الموارد البشرية';
  if (auditorOf().length && !me?.teacher) return 'مدقق';
  if (cardsOf().length && !me?.teacher) return 'الهويات والبطاقات';
  if (securityOf().length && !me?.teacher) return 'أمن الحسابات';
  const posts = { president: 'رئيس الجامعة', vice_president_academic: 'معاون رئيس الجامعة', vice_president_admin: 'معاون رئيس الجامعة' };
  if (leadScope()) return posts[leadScope().role] || (leadScope().dept ? 'رئيس قسم' : 'عميد كلية');
  if (me?.teacher) return 'مدرّس';
  if (me?.student) return 'طالب';
  return 'مستخدم';
}
