// Academic leadership (deans and heads of department). Every read goes through a database function
// that checks the faculty / department scope first. A scope is { inst, fac, dept } (dept null for a faculty).
import { db, rpc } from './client.js';

const args = (s) => ({ p_inst: s.inst, p_fac: s.fac, p_dept: s.dept || null });

export const myLeadership = async () => (await rpc('my_leadership')).data || [];

export const leaderCourses = (s) => rpc('leader_courses', args(s));
export const leaderStudents = (s) => rpc('leader_students', args(s));
export const leaderTeachers = (s) => rpc('leader_teachers', args(s));
/** One student's record; the read is logged for the institution (the student is not notified). */
export const leaderStudentRecord = (personId) => rpc('leader_student_record', { p_person: personId });
export const assignTeacher = (courseId, teacherId) => rpc('leader_assign_teacher', { p_course: courseId, p_teacher: teacherId || null });

/** Announcements of the scope (faculty-wide, or the department's own). */
export function scopeAnnouncements(s) {
  let q = db.from('announcements').select('*').eq('institution_code', s.inst).eq('faculty_code', s.fac);
  q = s.dept ? q.eq('department_id', s.dept) : q.is('department_id', null);
  return q.order('created_at', { ascending: false }).limit(50);
}
export const postScopeAnnouncement = (s, title, body, audience) =>
  rpc('leader_post_announcement', { ...args(s), p_title: title, p_body: body, p_audience: audience });
export const deleteScopeAnnouncement = (id) => rpc('leader_delete_announcement', { p_id: id });

/* the institution admin appoints deans and heads */
export const leaders = (code) => rpc('admin_leaders', { p_inst: code });
export const setLeader = (code, role, scope, personId) =>
  rpc('admin_set_leader', { p_inst: code, p_role: role, p_scope: scope, p_person: personId || null });
