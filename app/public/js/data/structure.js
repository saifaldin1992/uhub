// Institution structure and teaching: faculties, courses, timetable, exams, enrollments, announcements, log.
import { db, rpc } from './client.js';

/* faculties */
export const faculties = (code) => db.from('faculties').select('code,name,kind').eq('institution_code', code).order('code');
export const saveFaculty = (code, fac, name, kind) => db.from('faculties').upsert({ institution_code: code, code: fac, name, kind }).select();
export const deleteFaculty = (code, fac) => db.from('faculties').delete().eq('institution_code', code).eq('code', fac).select();

/* study system and academic terms */
export const institutionInfo = (code) => db.from('institutions').select('code,name,type,study_system,ownership').eq('code', code).maybeSingle();
export const facultySystems = (code) => db.from('faculties').select('code,name,study_system').eq('institution_code', code).order('code');
export const setStudySystem = (code, fac, system) => rpc('admin_set_study_system', { p_inst: code, p_fac: fac || null, p_system: system || null });
export const terms = (code) => db.from('academic_terms').select('*').eq('institution_code', code).order('code', { ascending: false });
export const addTerm = (t) => db.from('academic_terms').insert(t).select();
export const deleteTerm = (id) => db.from('academic_terms').delete().eq('id', id).select();
export const setCurrentTerm = (id) => rpc('set_current_term', { p_term: id });

/* departments (inside a faculty) */
export const departments = (code) => db.from('departments').select('id,faculty_code,name').eq('institution_code', code).order('name');
export const addDepartment = (code, fac, name) => db.from('departments').insert({ institution_code: code, faculty_code: fac, name }).select();
export const renameDepartment = (id, name) => db.from('departments').update({ name }).eq('id', id).select();
export const deleteDepartment = (id) => db.from('departments').delete().eq('id', id).select();
export const setTeacherDepartment = (personId, deptId) =>
  db.from('teachers').update({ department_id: deptId || null }).eq('person_id', personId).select();

/* courses */
export const courses = (code) => db.from('courses').select('*').eq('institution_code', code).order('code');
export const course = (id) => db.from('courses').select('*').eq('id', id).maybeSingle();
export const createCourse = (c) => db.from('courses').insert(c).select().single();
export const updateCourse = (id, f) => db.from('courses').update(f).eq('id', id).select();
export const deleteCourse = (id) => db.from('courses').delete().eq('id', id).select();

/* timetable and exams of a course */
export const meetings = (id) => db.from('class_meetings').select('*').eq('course_id', id).order('day_of_week').order('start_time');
export const addMeeting = (m) => db.from('class_meetings').insert(m).select();
export const deleteMeeting = (id) => db.from('class_meetings').delete().eq('id', id).select();
export const exams = (id) => db.from('exams').select('*').eq('course_id', id).order('exam_date');
export const addExam = (x) => db.from('exams').insert(x).select();
export const deleteExam = (id) => db.from('exams').delete().eq('id', id).select();

/* enrollments */
export const enrollments = (id) => db.from('enrollments').select('student_id,semester,section').eq('course_id', id);
export const enroll = (studentId, courseId, semester, section = null) =>
  db.from('enrollments').insert({ student_id: studentId, course_id: courseId, semester, section }).select();
/** Enrolls many students at once; students already enrolled for the term are skipped. */
export const enrollMany = (rows) => db.from('enrollments')
  .upsert(rows, { onConflict: 'student_id,course_id,semester', ignoreDuplicates: true }).select();
/** The section of one enrolment (migration 0061): set per course; null for none. */
export const setEnrollmentSection = (studentId, courseId, semester, section) => db.from('enrollments').update({ section })
  .eq('student_id', studentId).eq('course_id', courseId).eq('semester', semester).select();
export const unenroll = (studentId, courseId, semester) => db.from('enrollments').delete()
  .eq('student_id', studentId).eq('course_id', courseId).eq('semester', semester).select();

/* announcements */
export const announcements = (code, limit = 50) => db.from('announcements').select('*')
  .eq('institution_code', code).order('created_at', { ascending: false }).limit(limit);
export const postAnnouncement = (code, title, body, audience) =>
  rpc('admin_post_announcement', { p_inst: code, p_title: title, p_body: body, p_audience: audience });
export const deleteAnnouncement = (id) => rpc('admin_delete_announcement', { p_id: id });

/* institution activity log (the admin sees its own institution only) */
/** The institution's log, newest first. `before`: continue after the last event seen (fast on a long log, unlike skipping rows);
 *  `action`: only events of that kind. */
export const institutionLog = (code, limit = 150, before = null, action = '') => {
  let q = db.from('audit_log').select('at,action,target,details').eq('institution_code', code);
  if (before) q = q.lt('at', before);
  if (action) q = q.eq('action', action);
  return q.order('at', { ascending: false }).limit(limit);
};

/* attendance corrections (the institution administration decides) */
export const corrections = (code) => db.from('attendance_corrections').select('*')
  .eq('institution_code', code).order('created_at', { ascending: false }).limit(200);
export const decideCorrection = (id, accept, note) => rpc('decide_attendance_correction', { p_id: id, p_accept: accept, p_note: note });

/* academic calendar */
export const calendarEvents = (code) => db.from('calendar_events').select('*').eq('institution_code', code).order('starts_on');
export const addCalendarEvent = (e) => db.from('calendar_events').insert(e).select();
export const deleteCalendarEvent = (id) => db.from('calendar_events').delete().eq('id', id).select();
export const pendingCorrectionsCount = async (code) => (await db.from('attendance_corrections')
  .select('id', { count: 'exact', head: true }).eq('institution_code', code).eq('status', 'pending')).count || 0;

/* sections (migration 0066): the institution's naming style and list; empty list = free text */
export const sectionSettings = async (code) => {
  const { data } = await db.from('section_settings').select('style,names').eq('institution_code', code).maybeSingle();
  return data || { style: 'letters', names: [] };
};
export const saveSectionSettings = (code, style, names) => rpc('section_settings_save', { p_inst: code, p_style: style, p_names: names });
