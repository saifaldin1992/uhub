// Teacher: my courses — one card per course with students, timetable, next exam and grading progress.
import { teacherOverview } from '../../data/study.js';
import { esc, onData } from '../../core/dom.js';
import { DAYS } from '../../core/labels.js';
import { state } from '../../core/state.js';
import { navigate } from '../../app/router.js';
import { hhmm, whenText, upcomingExams } from '../student/parts.js';

function courseCard(c, o) {
  const enr = o.enrollments.filter((e) => e.course_id === c.id);
  const published = o.grades.filter((g) => g.course_id === c.id && g.published).length;
  const times = o.meetings.filter((m) => m.course_id === c.id)
    .map((m) => `${DAYS[m.day_of_week]} <span class="id">${hhmm(m.start_time)}</span>${m.room ? ` · ${esc(m.room)}` : ''}`).join('<br>');
  const exam = upcomingExams(o.exams).find((x) => x.course_id === c.id);
  return `<div class="card"><div class="row"><h3>${esc(c.name)} <span class="id muted small">${esc(c.code)}</span></h3>
      <button data-opentcourse="${c.id}">فتح المقرر</button></div>
    <div class="grid form">
      <div><span class="small muted">الطلاب</span><br><b>${enr.length}</b></div>
      <div><span class="small muted">العلامات المنشورة</span><br><b dir="ltr">${published} / ${enr.length}</b></div>
      <div><span class="small muted">المحاضرات</span><br>${times || '—'}</div>
      <div><span class="small muted">الامتحان القادم</span><br>${exam ? `${esc(exam.exam_date)} (${whenText(exam.exam_date)})` : '—'}</div>
    </div></div>`;
}

export async function view() {
  const o = await teacherOverview(state.me.person.id);
  if (!o.courses.length) return '<div class="card muted">لا توجد مقررات مسندة إليك.</div>';
  return o.courses.map((c) => courseCard(c, o)).join('');
}

export const bind = () => onData('opentcourse', (id) => navigate('tcourse', id));
