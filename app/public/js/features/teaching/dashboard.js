// Teacher home: today's classes (with a shortcut to take attendance), courses, students, grades to publish, exams.
import { teacherOverview } from '../../data/study.js';
import { settings } from '../../data/platform.js';
import { esc, onData } from '../../core/dom.js';
import { fmtId } from '../../core/ids.js';
import { TEACHER_PERMS } from '../../core/labels.js';
import { state } from '../../core/state.js';
import { navigate } from '../../app/router.js';
import { platformNotes } from '../auth/login.js';
import { restrictionBanner, institutionAnnouncements } from '../home/home.js';
import { upcomingEvents } from '../home/agenda.js';
import { stat, whenText, upcomingExams, nextTeachingDay, dayLabel, hhmm } from '../student/parts.js';

const gradeKey = (x) => `${x.student_id}|${x.course_id}|${x.semester}`;

function hero() {
  const { person, uid, teacher } = state.me;
  const perms = (teacher.permissions || []).map((p) => TEACHER_PERMS[p] || esc(p)).join('، ') || 'لا توجد';
  return `<div class="card hero"><div class="avatar" aria-hidden="true">${esc(person.full_name.trim()[0] || '')}</div>
    <div><h3>أهلاً، ${esc(person.full_name)}</h3><span class="small muted">صلاحياتك: ${perms}</span><br>
    <span class="small id muted">${fmtId(uid)}</span></div></div>`;
}

function classesCard(o, courses) {
  const next = nextTeachingDay(o.meetings);
  if (!next) return '<div class="card"><h3>محاضراتي</h3><p class="muted">لا توجد محاضرات في جدولك.</p></div>';
  const title = next.offset === 0 ? 'محاضرات اليوم' : `أقرب محاضرات: ${dayLabel(next.offset)}`;
  return `<div class="card"><div class="row"><h3>${title}</h3><button class="ghost" data-go="schedule">الجدول كاملاً</button></div>
    ${next.list.map((m) => `<div class="list-row"><span class="id">${hhmm(m.start_time)}–${hhmm(m.end_time)}</span>
      <span class="grow"><b>${esc(courses.get(m.course_id)?.name)}</b><br><span class="small muted">${esc(m.room || '')}</span></span>
      <button class="ghost" data-opentcourse="${m.course_id}">${next.offset === 0 ? 'تسجيل الحضور' : 'فتح المقرر'}</button></div>`).join('')}</div>`;
}

function examsCard(o, courses) {
  const list = upcomingExams(o.exams).slice(0, 4);
  if (!list.length) return '';
  return `<div class="card"><h3>امتحانات قادمة</h3>${list.map((x) => `<div class="list-row"><span class="pill">${whenText(x.exam_date)}</span>
    <span class="grow"><b>${esc(courses.get(x.course_id)?.name)}</b><br><span class="small muted id">${esc(x.exam_date)} · ${esc(x.room || '')}</span>
    </span></div>`).join('')}</div>`;
}

export async function view() {
  const [o, platform, ann] = await Promise.all([teacherOverview(state.me.person.id), settings(), institutionAnnouncements()]);
  const courses = new Map(o.courses.map((c) => [c.id, c]));
  const published = new Set(o.grades.filter((g) => g.published).map(gradeKey));
  const toPublish = o.enrollments.filter((e) => !published.has(gradeKey(e))).length;
  const today = o.meetings.filter((m) => m.day_of_week === new Date().getDay()).length;
  return `${platformNotes(platform).maint}${restrictionBanner()}${hero()}
    <div class="grid">${stat(o.courses.length, 'مقرراتي', '', 'courses')}
      ${stat(new Set(o.enrollments.map((e) => e.student_id)).size, 'طلابي', '', 'courses')}
      ${stat(today, 'محاضرات اليوم', '', 'schedule')}
      ${stat(toPublish, 'علامات غير منشورة', toPublish ? 'warn' : 'ok', 'courses')}</div>
    ${classesCard(o, courses)}${examsCard(o, courses)}${await upcomingEvents(state.me.teacher.institution_code)}${ann}`;
}

export function bind() {
  onData('go', (v) => navigate(v));
  onData('opentcourse', (id) => navigate('tcourse', id));
}
