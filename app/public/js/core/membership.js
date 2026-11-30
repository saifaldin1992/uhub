// Whether a signed-in person belongs to an institution (as student, teacher, staff, admin or academic leader).
export function memberOf(me, code) {
  const c = String(code || '').trim();
  const same = (x) => String(x || '').trim() === c;
  return same(me.student?.institution_code) || same(me.teacher?.institution_code)
    || (me.roles || []).some((r) => r.scope_type === 'university' && same(r.scope_code))
    || (me.leadership || []).some((l) => same(l.institution_code));
}
