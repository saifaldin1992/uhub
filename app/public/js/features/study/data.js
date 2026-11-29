// Course data shared by the student and teacher screens.
import { sb } from '../../core/config.js';
import { state } from '../../core/state.js';

/** Courses the teacher teaches, or the student is enrolled in. */
export async function myCourseIds() {
  const me = state.me;
  if (me.teacher) {
    const { data } = await sb.from('courses').select('id').eq('teacher_id', me.person.id);
    return (data || []).map((c) => c.id);
  }
  const { data } = await sb.from('enrollments').select('course_id').eq('student_id', me.person.id);
  return [...new Set((data || []).map((e) => e.course_id))];
}

export async function coursesById(ids) {
  if (!ids.length) return new Map();
  const { data } = await sb.from('courses').select('id,code,name,credits').in('id', ids);
  return new Map((data || []).map((c) => [c.id, c]));
}

/** Rows of `table` for my courses, ordered, plus the course map. */
export async function forMyCourses(tableName, order) {
  const ids = await myCourseIds();
  const courses = await coursesById(ids);
  if (!ids.length) return { rows: [], courses };
  let q = sb.from(tableName).select('*').in('course_id', ids);
  for (const col of order) q = q.order(col);
  const { data } = await q;
  return { rows: data || [], courses };
}
