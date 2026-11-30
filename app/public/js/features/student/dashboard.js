// Student home: today at a glance — classes, next exam, average, attendance warnings, announcements.
import { studentOverview } from '../../data/study.js';
import { faculties } from '../../data/structure.js';
import { settings } from '../../data/platform.js';
import { esc, onData } from '../../core/dom.js';
import { fmtId } from '../../core/ids.js';
import { state } from '../../core/state.js';
import { SHIFTS } from '../../core/labels.js';
import { weightedAverage, rating, absenceStats, absenceLevel, pct, ABSENCE_WARN, gpa, earnedCredits } from '../../core/academic.js';
import { navigate } from '../../app/router.js';
import { platformNotes } from '../auth/login.js';
import { restrictionBanner, institutionAnnouncements, noticeCards } from '../home/home.js';
import { upcomingEvents, upcomingAssignments } from '../home/agenda.js';
import { stat, whenText, upcomingExams, meetingLine, nextTeachingDay, dayLabel, studySystem } from './parts.js';

/** Credit-hours system: GPA out of 4 with the credits earned so far. */
function creditStat(graded) {
  const g = gpa(graded);
  return stat(g === null ? '—' : g.toFixed(2), `المعدل من 4 · ${earnedCredits(graded)} وحدة منجزة`, '', 'grades');
}

function hero(s, facultyName) {
  const { person, uid } = state.me;
  const grade = ` · ${SHIFTS[s.shift] || ''}`;
  return `<div class="card hero"><div class="avatar" aria-hidden="true">${esc(person.full_name.trim()[0] || '')}</div>
    <div><h3>أهلاً، ${esc(person.full_name)}</h3>
    <span class="small muted">${esc(facultyName)} · المرحلة ${esc(s.level)}${grade}</span><br>
    <span class="small id muted">${fmtId(uid)}</span></div></div>`;
}

function todayCard(o) {
  const next = nextTeachingDay(o.meetings);
  if (!next) return '<div class="card"><h3>محاضراتي</h3><p class="muted">لا توجد محاضرات في جدولك.</p></div>';
  const title = next.offset === 0 ? 'محاضرات اليوم' : `أقرب محاضرات: ${dayLabel(next.offset)}`;
  return `<div class="card"><div class="row"><h3>${title}</h3><button class="ghost" data-go="schedule">الجدول كاملاً</button></div>
    ${next.list.map((m) => meetingLine(m, o.courses.get(m.course_id))).join('')}</div>`;
}

function examsCard(o) {
  const list = upcomingExams(o.exams).slice(0, 3);
  if (!list.length) return '';
  return `<div class="card"><div class="row"><h3>الامتحانات القادمة</h3><button class="ghost" data-go="exams">الكل</button></div>
    ${list.map((x) => `<div class="list-row"><span class="pill">${whenText(x.exam_date)}</span><span class="grow">
      <b>${esc(o.courses.get(x.course_id)?.name)}</b><br><span class="small muted id">${esc(x.exam_date)} · ${esc(x.room || '')}</span>
      </span></div>`).join('')}</div>`;
}

function attendanceWarnings(o) {
  const warn = [...o.courses.values()].map((c) => ({ c, s: absenceStats(o.attendance.filter((a) => a.course_id === c.id)) }))
    .filter(({ s }) => s.rate >= ABSENCE_WARN);
  if (!warn.length) return '';
  return `<div class="card notice"><h3>تنبيه الغياب</h3><ul class="bullets">${warn.map(({ c, s }) =>
    `<li class="${absenceLevel(s.rate)}">${esc(c.name)}: ${pct(s.rate)} غياب</li>`).join('')}</ul>
    <button class="ghost mt-1" data-go="myattendance">تفاصيل الحضور</button></div>`;
}

/** Quick links to the e-services (الخدمات الإلكترونية), like the tiles of a university portal. */
function servicesCard() {
  const tiles = [['myrequests', 'طلب كتاب رسمي'], ['progress', 'الخطة الدراسية'], ['grades', 'السجل الأكاديمي'],
    ['expected', 'المعدل المتوقع'], ['clearance', 'براءة الذمة'], ['advisor', 'المرشد الأكاديمي'],
    ...(state.me.institution?.ownership === 'private' ? [['fees', 'الأقساط']] : [])];
  return `<div class="card"><h3>الخدمات الإلكترونية</h3><div class="row start">${tiles.map(([v, l]) =>
    `<button class="ghost" data-go="${v}">${l}</button>`).join('')}</div></div>`;
}

export async function view() {
  const s = state.me.student;
  const [o, { data: facs }, platform, ann, notices, { system }] = await Promise.all([
    studentOverview(state.me.person.id), faculties(s.institution_code), settings(), institutionAnnouncements(), noticeCards(), studySystem(),
  ]);
  const fac = (facs || []).find((f) => f.code === s.faculty_code);
  const graded = o.grades.filter((g) => g.score !== null).map((g) => ({ score: g.score, credits: o.courses.get(g.course_id)?.credits }));
  const avg = weightedAverage(graded);
  const att = absenceStats(o.attendance);
  const nextExam = upcomingExams(o.exams)[0];
  return `${platformNotes(platform).maint}${restrictionBanner()}${hero(s, fac?.name || s.faculty_code)}
    <div class="grid">${stat(o.courses.size, 'مقرراتي', '', 'mycourses')}
      ${system === 'credit' ? creditStat(graded) : stat(avg === null ? '—' : pct(avg), avg === null ? 'المعدل' : `المعدل · ${rating(avg)}`, '', 'grades')}
      ${stat(pct(att.rate), 'نسبة الغياب', absenceLevel(att.rate), 'myattendance')}
      ${stat(nextExam ? whenText(nextExam.exam_date) : '—', 'أقرب امتحان', '', 'exams')}</div>
    ${attendanceWarnings(o)}${servicesCard()}${todayCard(o)}${await upcomingAssignments(o.courses)}${examsCard(o)}
    ${await upcomingEvents(s.institution_code)}${ann}${notices}`;
}

export const bind = () => onData('go', (v) => navigate(v));
