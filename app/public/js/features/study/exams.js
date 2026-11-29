// Exam timetable.
import { esc } from '../../core/dom.js';
import { table } from '../../core/ui.js';
import { forMyCourses } from './data.js';

export async function view() {
  const { rows, courses } = await forMyCourses('exams', ['exam_date']);
  const body = rows.map((x) => `<tr><td>${esc(courses.get(x.course_id)?.name)}</td>
    <td class="id">${esc(x.exam_date)}</td><td class="id">${esc(x.start_time.slice(0, 5))}</td><td>${esc(x.room)}</td></tr>`);
  return `<div class="card"><h3>جدول الامتحانات</h3>${table(['المقرر', 'التاريخ', 'الوقت', 'القاعة'], body)}</div>`;
}
