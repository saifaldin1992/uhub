// Courses, timetable, exams, grades and attendance.
import { db } from './client.js';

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

export const saveGrade = (row) => db.from('grades').upsert(row);
export const recordAttendance = (row) => db.from('attendance').insert(row);
