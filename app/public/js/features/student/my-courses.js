// Student: registered courses (teacher, timetable, next exam, own grade and attendance per course), then the whole study plan
// stage by stage underneath (plan-parts.js).
import { studentOverview, planCourses } from '../../data/study.js';
import { planSection } from './plan-parts.js';
import { esc } from '../../core/dom.js';
import { DAYS } from '../../core/labels.js';
import { state } from '../../core/state.js';
import { rating } from '../../core/academic.js';
import { hhmm, whenText, upcomingExams, absenceBar } from './parts.js';

function courseCard(c, o) {
  const mine = o.enrollments.filter((e) => e.course_id === c.id);
  const sems = mine.map((e) => e.semester);
  const sec = [...new Set(mine.map((e) => e.section).filter(Boolean))].join('، ');
  const times = o.meetings.filter((m) => m.course_id === c.id)
    .map((m) => `${DAYS[m.day_of_week]} <span class="id">${hhmm(m.start_time)}</span>${m.room ? ` · ${esc(m.room)}` : ''}`).join('<br>');
  const exam = upcomingExams(o.exams).find((x) => x.course_id === c.id);
  const grade = o.grades.find((g) => g.course_id === c.id && g.score !== null);
  return `<div class="card"><div class="row"><h3>${esc(c.name)}</h3><span class="id muted small">${esc(c.code)}</span></div>
    <div class="grid form">
      <div><span class="small muted">المدرّس</span><br>${esc(o.teachers.get(c.teacher_id) || '—')}</div>
      ${sec ? `<div><span class="small muted">الشعبة في هذه المادة</span><br>${esc(sec)}</div>` : ''}
      <div><span class="small muted">الوحدات · الفصل</span><br>${esc(c.credits)} · <span class="id">${esc(sems.join('، '))}</span></div>
      <div><span class="small muted">المحاضرات</span><br>${times || '—'}</div>
      <div><span class="small muted">الامتحان القادم</span><br>${exam ? `${esc(exam.exam_date)} (${whenText(exam.exam_date)})` : '—'}</div>
      <div><span class="small muted">العلامة</span><br>${grade ? `${esc(grade.score)} · ${rating(grade.score)}` : 'لم تُنشر بعد'}</div>
      <div><span class="small muted">الحضور</span><br>${absenceBar(o.attendance.filter((a) => a.course_id === c.id))}</div>
    </div></div>`;
}

export async function view() {
  const s = state.me.student;
  const [o, { data: plan }] = await Promise.all([studentOverview(state.me.person.id), s ? planCourses(s) : { data: [] }]);
  const cards = o.courses.size
    ? [...o.courses.values()].sort((a, b) => a.name.localeCompare(b.name, 'ar')).map((c) => courseCard(c, o)).join('')
    : '<div class="card"><p class="muted">لست مسجلاً في أي مقرر حالياً. راجع إدارة مؤسستك.</p></div>';
  return `<div class="card"><h3>المقررات المسجلة</h3><p class="small muted">مقررات الفصل الحالي، وتحتها خطتك الدراسية لكل المراحل.</p></div>
    ${cards}${planSection(plan || [], o, s?.level)}`;
}
