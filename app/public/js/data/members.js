// Institution members (students and teachers) as seen by the institution admin.
import { db, rpc, invoke, fetchAll } from './client.js';

const PERSON_COLS = 'id,uid,full_name,email,phone,restriction,must_change_password,is_active,created_at';

export const summary = async (code) => {
  const { data, error } = await rpc('admin_institution_summary', { p_inst: code });
  return { data: data?.[0] || null, error };
};

// students / teachers with their person joined in the same request (no long id lists in the URL)
const WITH_PERSON = `*, person:persons!person_id(${PERSON_COLS})`;   // !person_id: students also link to persons through advisor_id
const keepVisible = ({ data, error }) => ({ data: error ? [] : (data || []).filter((r) => r.person), error });

export const students = async (code) =>
  keepVisible(await fetchAll(() => db.from('students').select(WITH_PERSON).eq('institution_code', code).order('person_id')));
export const teachers = async (code) =>
  keepVisible(await fetchAll(() => db.from('teachers').select(WITH_PERSON).eq('institution_code', code).order('person_id')));

// a search typed by a person, made safe for the server's filter syntax (commas, brackets and wildcards would change its meaning)
const clean = (t) => String(t || '').replace(/[,()*%\\:"']/g, ' ').trim().slice(0, 60);

/** One page of an institution's students or teachers (`kind`: 'students' | 'teachers'), searched and filtered on the server,
 *  ordered by name. f: { text, faculty, status, restriction }. Returns { data, count, error } (count: all the matches). */
export async function membersPage(kind, code, f = {}, from = 0, size = 100) {
  let q = db.from(kind).select(`*, person:persons!person_id!inner(${PERSON_COLS})`, { count: 'exact' }).eq('institution_code', code);
  if (f.faculty) q = q.eq('faculty_code', f.faculty);
  if (f.status) q = q.eq('status', f.status);
  if (f.restriction) q = q.eq('person.restriction', f.restriction);
  const text = clean(f.text);
  if (text) q = q.or(`full_name.ilike.*${text}*,uid.like.*${text.replace(/\s+/g, '')}*`, { referencedTable: 'person' });
  const { data, error, count } = await q.order('person(full_name)').order('person_id').range(from, from + size - 1);
  return { data: error ? [] : data || [], count: count || 0, error };
}

/** One member with restriction history and capability denials. `kind` is 'students' or 'teachers'. */
export async function member(kind, personId) {
  const { data: row, error } = await db.from(kind).select(WITH_PERSON).eq('person_id', personId).maybeSingle();
  if (error || !row?.person) return { data: null, error: error || { message: 'غير موجود' } };
  const [{ data: log }, { data: denials }] = await Promise.all([
    db.from('person_restriction_log').select('*').eq('person_id', personId).order('at', { ascending: false }).limit(30),
    db.from('person_capability_denials').select('capability').eq('person_id', personId),
  ]);
  return { data: { ...row, log: log || [], denials: (denials || []).map((d) => d.capability) }, error: null };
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

/* Accounts by the numbering standard (docs/sis): kind → record category, faculty → unit, level → stage. */
const CATEGORY = { student: 1, teacher: 2, staff: 3, external: 4 };
const toRow = (m) => ({ category: CATEGORY[m.kind], full_name: m.full_name, unit: m.faculty_code || '00', stage: m.level,
  section: m.section, shift: m.shift, degree: m.degree, job_title: m.job_title, rank: m.rank, department: m.department,
  channel: m.channel, decision_number: m.decision_number });
const fromResult = (r) => (r && !r.error ? { ...r, uid: r.full_number } : r);

/** Creates an account; returns { data: { uid (18 digits), record_number, temporary_password, ... } } once. */
export async function createMember(code, m) {
  const { data, error } = await invoke('sis-accounts', { action: 'create', institution_code: code, ...toRow(m) });
  return { data: fromResult(data), error };
}
/** Import: up to 50 accounts per call; returns { data: { results: [{ row, uid, temporary_password } | { row, error }] } }. */
export async function createMembers(code, rows) {
  const { data, error } = await invoke('sis-accounts', { action: 'create_many', institution_code: code, rows: rows.map(toRow) });
  return { data: data && { results: (data.results || []).map(fromResult) }, error };
}
/** Administrative staff of the institution (admin only). */
export const staffList = (code) => rpc('admin_institution_staff', { p_inst: code });
export const setStaffRole = (code, personId, role, on) =>
  rpc('admin_set_staff_role', { p_inst: code, p_person: personId, p_role: role, p_on: on });

/** Moves a person between teaching ('teacher', with a faculty) and administration ('staff'); the number stays. */
export const changePosition = (code, personId, to, fac) =>
  rpc('admin_change_position', { p_inst: code, p_person: personId, p_to: to, p_fac: fac || null });

/** Resets (password) and two-step verification resets: a written reason and the in-person identity check are required. */
export const resetMemberPassword = (code, personId, reason, identity) =>
  invoke('institution-accounts', { action: 'reset', institution_code: code, person_id: personId, reason, identity_checked: identity });
export const resetMemberMfa = (code, personId, reason, identity) =>
  invoke('institution-accounts', { action: 'mfa_reset', institution_code: code, person_id: personId, reason, identity_checked: identity });

/** A new record number for an existing person (readmission, separate program, appointment): { person_id, previous_record,
 *  category, reason, unit, stage, shift, degree, job_title }. Returns the 18-digit number; a password only for a new login. */
export const issueForPerson = (code, r) => invoke('sis-accounts', { action: 'create', institution_code: code, ...r });
