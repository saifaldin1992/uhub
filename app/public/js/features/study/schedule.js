// Weekly timetable (students and teachers).
import { esc } from '../../core/dom.js';
import { DAYS } from '../../core/labels.js';
import { table } from '../../core/ui.js';
import { state } from '../../core/state.js';
import { myCourseIds, coursesById, rowsForCourses } from '../../data/study.js';

/** Rows of a per-course table for my courses, plus the course map. */
async function forMyCourses(table, order) {
  const ids = await myCourseIds(state.me);
  const [courses, rows] = await Promise.all([coursesById(ids), rowsForCourses(table, ids, order)]);
  return { rows, courses };
}

const hhmm = (t) => esc(t.slice(0, 5));

export async function view() {
  const { rows, courses } = await forMyCourses('class_meetings', ['day_of_week', 'start_time']);
  const today = new Date().getDay();
  const isToday = (m) => m.day_of_week === today;
  const body = rows.map((m) => `<tr class="${isToday(m) ? 'today' : ''}">
    <td>${DAYS[m.day_of_week]}${isToday(m) ? ' <span class="pill ok">اليوم</span>' : ''}</td>
    <td class="id">${hhmm(m.start_time)}–${hhmm(m.end_time)}</td>
    <td>${esc(courses.get(m.course_id)?.name)}</td><td>${esc(m.room)}</td></tr>`);
  return `<div class="card"><h3>الجدول الأسبوعي</h3>${table(['اليوم', 'الوقت', 'المقرر', 'القاعة'], body)}</div>`;
}
