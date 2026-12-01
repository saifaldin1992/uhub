// Courses, timetable, exams, grades and attendance.
import { db, rpc } from './client.js';

/** Courses the teacher teaches, or the student is enrolled in. */
export async function myCourseIds(me) {
  if (me.teacher) {
    const { data } = await db.from('courses').select('id').eq('teacher_id', me.person.id);
    return (data || []).map((c) => c.id);
  }
  const { data } = await db.from('enrollments').select('course_id').eq('student_id', me.person.id);
  return [...new Set((data || []).map((e) => e.course_id))];
}

export async function coursesById(ids) {
  if (!ids.length) return new Map();
  const { data } = await db.from('courses').select('id,code,name,credits').in('id', ids);
  return new Map((data || []).map((c) => [c.id, c]));
}

/** Rows of a per-course table (class_meetings, exams) for the given courses, ordered by the given columns. */
export async function rowsForCourses(table, ids, order) {
  if (!ids.length) return [];
  let q = db.from(table).select('*').in('course_id', ids);
  for (const col of order) q = q.order(col);
  const { data } = await q;
  return data || [];
}

export const studentGrades = (personId) => db.from('grades').select('*').eq('student_id', personId);

/** A teacher's courses with their enrollments and grades. */
export async function teachingData(personId) {
  const { data: courses } = await db.from('courses').select('*').eq('teacher_id', personId);
  if (!courses?.length) return { courses: [], enrollments: [], grades: [] };
  const ids = courses.map((c) => c.id);
  const [{ data: enrollments }, { data: grades }] = await Promise.all([
    db.from('enrollments').select('*').in('course_id', ids),
    db.from('grades').select('*').in('course_id', ids),
  ]);
  return { courses, enrollments: enrollments || [], grades: grades || [] };
}

/** Everything a student's screens need, loaded once: courses (with teacher names), timetable, exams,
 *  published grades and attendance. Row level security limits every table to the student's own rows. */
export async function studentOverview(personId) {
  const { data: enr } = await db.from('enrollments').select('course_id,semester,section').eq('student_id', personId);
  const ids = [...new Set((enr || []).map((e) => e.course_id))];
  const none = { data: [] };
  const [{ data: crs }, { data: meets }, { data: exs }, { data: grades }, { data: att }] = await Promise.all([
    ids.length ? db.from('courses').select('id,code,name,credits,teacher_id,faculty_code').in('id', ids) : none,
    ids.length ? db.from('class_meetings').select('*').in('course_id', ids).order('day_of_week').order('start_time') : none,
    ids.length ? db.from('exams').select('*').in('course_id', ids).order('exam_date').order('start_time') : none,
    db.from('grades').select('course_id,semester,score,published').eq('student_id', personId),
    db.from('attendance').select('course_id,on_date,status').eq('student_id', personId).order('on_date', { ascending: false }),
  ]);
  const teacherIds = [...new Set((crs || []).map((c) => c.teacher_id).filter(Boolean))];
  const { data: tch } = teacherIds.length ? await db.from('persons').select('id,full_name').in('id', teacherIds) : none;
  return {
    enrollments: enr || [], courses: new Map((crs || []).map((c) => [c.id, c])), meetings: meets || [], exams: exs || [],
    grades: grades || [], attendance: att || [], teachers: new Map((tch || []).map((t) => [t.id, t.full_name])),
  };
}

/** A teacher's courses with enrollments, grades, timetable and exams. */
export async function teacherOverview(personId) {
  const base = await teachingData(personId);
  const ids = base.courses.map((c) => c.id);
  if (!ids.length) return { ...base, meetings: [], exams: [] };
  const [{ data: meetings }, { data: exams }] = await Promise.all([
    db.from('class_meetings').select('*').in('course_id', ids).order('day_of_week').order('start_time'),
    db.from('exams').select('*').in('course_id', ids).order('exam_date'),
  ]);
  return { ...base, meetings: meetings || [], exams: exams || [] };
}

/** Attendance of one course on one day. */
export const attendanceOn = (courseId, date) =>
  db.from('attendance').select('id,student_id,status').eq('course_id', courseId).eq('on_date', date);

/** Attendance is append-only: rows are inserted, never changed. */
export const recordAttendanceMany = (rows) => db.from('attendance').insert(rows).select();
export const saveGrades = (rows) => db.from('grades').upsert(rows).select();

/** The teacher asks the administration to correct a recorded attendance entry. */
export const requestCorrection = (attendanceId, status, reason) =>
  rpc('request_attendance_correction', { p_attendance: attendanceId, p_status: status, p_reason: reason });
export const myCorrections = (courseId) => db.from('attendance_corrections').select('attendance_id,status,new_status')
  .eq('course_id', courseId).order('created_at', { ascending: false });

export const saveGrade = (row) => db.from('grades').upsert(row);
export const recordAttendance = (row) => db.from('attendance').insert(row);

/* course announcements, assignments and the attendance of a whole course */
export const courseAnnouncements = (courseId) => db.from('announcements').select('*').eq('course_id', courseId)
  .order('created_at', { ascending: false }).limit(30);
export const postCourseAnnouncement = (courseId, title, body) =>
  rpc('teacher_post_course_announcement', { p_course: courseId, p_title: title, p_body: body });
export const deleteCourseAnnouncement = (id) => rpc('teacher_delete_course_announcement', { p_id: id });
export function assignmentsFor(courseIds) {
  if (!courseIds.length) return Promise.resolve({ data: [] });
  return db.from('assignments').select('*').in('course_id', courseIds).order('due_at', { ascending: true });
}
export const addAssignment = (a) => db.from('assignments').insert(a).select();
export const deleteAssignment = (id) => db.from('assignments').delete().eq('id', id).select();
export const courseAttendance = (courseId) => db.from('attendance').select('student_id,status').eq('course_id', courseId);

/** Grades published for the signed-in student since a time (for notifications). */
export const recentGrades = (personId) => db.from('grades').select('course_id,score,published_at')
  .eq('student_id', personId).not('published_at', 'is', null).order('published_at', { ascending: false }).limit(5);

/** The study plan of a student: the courses of the student's faculty that are general or belong to the department. */
export async function planCourses(s) {
  const q = db.from('courses').select('id,code,name,credits,department_id,stage').eq('institution_code', s.institution_code)
    .eq('faculty_code', s.faculty_code).order('code');
  const { data, error } = await q;
  return { data: (data || []).filter((c) => !c.department_id || c.department_id === s.department_id), error };
}
