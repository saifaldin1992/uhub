// Institution members (students and teachers) as seen by the institution admin.
import { db, rpc, invoke } from './client.js';

const PERSON_COLS = 'id,uid,full_name,email,phone,restriction,must_change_password,is_active,created_at';

export const summary = async (code) => {
  const { data, error } = await rpc('admin_institution_summary', { p_inst: code });
  return { data: data?.[0] || null, error };
};

async function withPersons(rows) {
  const ids = (rows || []).map((r) => r.person_id);
  if (!ids.length) return [];
  const { data } = await db.from('persons').select(PERSON_COLS).in('id', ids);
  const map = new Map((data || []).map((p) => [p.id, p]));
  return rows.map((r) => ({ ...r, person: map.get(r.person_id) })).filter((r) => r.person);
}

export async function students(code) {
  const { data, error } = await db.from('students').select('*').eq('institution_code', code);
  return { data: error ? [] : await withPersons(data), error };
}

export async function teachers(code) {
  const { data, error } = await db.from('teachers').select('*').eq('institution_code', code);
  return { data: error ? [] : await withPersons(data), error };
}

/** One member with restriction history and capability denials. `kind` is 'students' or 'teachers'. */
export async function member(kind, personId) {
  const { data: row, error } = await db.from(kind).select('*').eq('person_id', personId).maybeSingle();
  if (error || !row) return { data: null, error: error || { message: 'غير موجود' } };
  const [[withPerson], { data: log }, { data: denials }] = await Promise.all([
    withPersons([row]),
    db.from('person_restriction_log').select('*').eq('person_id', personId).order('at', { ascending: false }).limit(30),
    db.from('person_capability_denials').select('capability').eq('person_id', personId),
  ]);
  return { data: { ...withPerson, log: log || [], denials: (denials || []).map((d) => d.capability) }, error: null };
}

/** Reading a student's full profile is written to the institution's audit log (the student is not notified). */
export const viewStudentProfile = (uid) => rpc('view_student_profile', { p_uid: uid });

/** A student's courses, grades and attendance. */
export async function studentRecord(personId) {
  const [{ data: enr }, { data: grades }, { data: att }] = await Promise.all([
    db.from('enrollments').select('course_id,semester').eq('student_id', personId),
    db.from('grades').select('course_id,semester,score,published').eq('student_id', personId),
    db.from('attendance').select('course_id,on_date,status').eq('student_id', personId).order('on_date', { ascending: false }).limit(50),
  ]);
  return { enrollments: enr || [], grades: grades || [], attendance: att || [] };
}

export const updatePerson = (id, f) => rpc('admin_update_person', { p_person: id, p_name: f.name, p_email: f.email, p_phone: f.phone });
export const updateStudent = (id, f) => db.from('students').update(f).eq('person_id', id).select();
export const setTeacherPermissions = (id, perms) => db.from('teachers').update({ permissions: perms }).eq('person_id', id).select();
export const setRestriction = (id, level, reason) => rpc('set_person_restriction', { p_person: id, p_level: level, p_reason: reason });
export const setCapability = (id, cap, denied, reason) =>
  rpc('set_capability_denial', { p_person: id, p_cap: cap, p_denied: denied, p_reason: reason });

/** Creates a student or teacher account; returns { data: { uid, temporary_password, ... } } once. */
export const createMember = (code, m) => invoke('institution-accounts', { action: 'create', institution_code: code, ...m });
/** Administrative staff of the institution (admin only). */
export const staffList = (code) => rpc('admin_institution_staff', { p_inst: code });
export const setStaffRole = (code, personId, role, on) =>
  rpc('admin_set_staff_role', { p_inst: code, p_person: personId, p_role: role, p_on: on });

/** Moves a person between teaching ('teacher', with a faculty) and administration ('staff'); the number stays. */
export const changePosition = (code, personId, to, fac) =>
  rpc('admin_change_position', { p_inst: code, p_person: personId, p_to: to, p_fac: fac || null });

export const resetMemberPassword = (code, personId) =>
  invoke('institution-accounts', { action: 'reset', institution_code: code, person_id: personId });
