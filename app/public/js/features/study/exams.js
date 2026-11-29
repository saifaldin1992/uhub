// Exam timetable: upcoming exams with a countdown, then past exams.
import { esc } from '../../core/dom.js';
import { table, daysUntil } from '../../core/ui.js';
import { state } from '../../core/state.js';
import { myCourseIds, coursesById, rowsForCourses } from '../../data/study.js';
import { whenText } from '../student/parts.js';

const HEADS = ['المقرر', 'التاريخ', 'الوقت', 'القاعة', ''];

export async function view() {
  const ids = await myCourseIds(state.me);
  const [courses, rows] = await Promise.all([coursesById(ids), rowsForCourses('exams', ids, ['exam_date', 'start_time'])]);
  const row = (x) => `<tr><td>${esc(courses.get(x.course_id)?.name)}</td><td class="id">${esc(x.exam_date)}</td>
    <td class="id">${esc(String(x.start_time).slice(0, 5))}</td><td>${esc(x.room || '')}</td>
    <td><span class="pill">${whenText(x.exam_date)}</span></td></tr>`;
  const upcoming = rows.filter((x) => daysUntil(x.exam_date) >= 0);
  const past = rows.filter((x) => daysUntil(x.exam_date) < 0).reverse();
  return `<div class="card"><h3>الامتحانات القادمة</h3>${table(HEADS, upcoming.map(row))}</div>
    ${past.length ? `<div class="card"><h3>امتحانات سابقة</h3>${table(HEADS, past.map(row))}</div>` : ''}`;
}
