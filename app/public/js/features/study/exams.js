// Exam timetable.
import { esc } from '../../core/dom.js';
import { table } from '../../core/ui.js';
import { state } from '../../core/state.js';
import { myCourseIds, coursesById, rowsForCourses } from '../../data/study.js';

/** Rows of a per-course table for my courses, plus the course map. */
async function forMyCourses(table, order) {
  const ids = await myCourseIds(state.me);
  const [courses, rows] = await Promise.all([coursesById(ids), rowsForCourses(table, ids, order)]);
  return { rows, courses };
}

export async function view() {
  const { rows, courses } = await forMyCourses('exams', ['exam_date']);
  const body = rows.map((x) => `<tr><td>${esc(courses.get(x.course_id)?.name)}</td>
    <td class="id">${esc(x.exam_date)}</td><td class="id">${esc(x.start_time.slice(0, 5))}</td><td>${esc(x.room)}</td></tr>`);
  return `<div class="card"><h3>جدول الامتحانات</h3>${table(['المقرر', 'التاريخ', 'الوقت', 'القاعة'], body)}</div>`;
}
