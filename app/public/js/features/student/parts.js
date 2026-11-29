// Small building blocks shared by the student screens.
import { institutionInfo, facultySystems, terms } from '../../data/structure.js';
import { esc } from '../../core/dom.js';
import { state } from '../../core/state.js';
import { DAYS } from '../../core/labels.js';
import { daysUntil } from '../../core/ui.js';
import { absenceStats, absenceLevel, pct, systemOf } from '../../core/academic.js';

export const hhmm = (t) => esc(String(t || '').slice(0, 5));
export const todayIndex = () => new Date().getDay();   // 0 = Sunday, like class_meetings.day_of_week

export const stat = (n, l, tone = '', go = '') => `<div class="card stat ${tone}" ${go ? `data-go="${go}" role="button" tabindex="0"` : ''}>
  <div class="n">${n}</div><div class="l">${l}</div></div>`;

/** "بعد 3 أيام" / "اليوم" / "غداً" for a future date. */
export function whenText(date) {
  const d = daysUntil(date);
  if (d === null) return '';
  if (d === 0) return 'اليوم';
  if (d === 1) return 'غداً';
  return d > 0 ? `بعد ${d} يوم` : `قبل ${-d} يوم`;
}

export const upcomingExams = (exams) => exams.filter((x) => daysUntil(x.exam_date) >= 0);

/** One timetable line: time, course, room. */
export const meetingLine = (m, course) => `<div class="list-row"><span class="id">${hhmm(m.start_time)}–${hhmm(m.end_time)}</span>
  <span class="grow"><b>${esc(course?.name || '—')}</b><br><span class="small muted">${esc(m.room || '')}</span></span></div>`;

/** The next teaching day from today (inclusive) that has classes: { day, list }. */
export function nextTeachingDay(meetings) {
  for (let i = 0; i < 7; i++) {
    const day = (todayIndex() + i) % 7;
    const list = meetings.filter((m) => m.day_of_week === day);
    if (list.length) return { day, offset: i, list };
  }
  return null;
}

export const dayLabel = (n) => (n === 0 ? 'اليوم' : n === 1 ? 'غداً' : DAYS[(todayIndex() + n) % 7]);

/** Absence bar with a colour that turns orange at 10 % and red at 15 %. */
export function absenceBar(records) {
  const s = absenceStats(records);
  const level = absenceLevel(s.rate);
  return `<div class="progress ${level}" title="${pct(s.rate)}"><span style="width:${Math.min(100, s.rate * 4)}%"></span></div>
    <span class="small ${level === 'ok' ? 'muted' : level}">${s.absent} غياب من ${s.total} · ${pct(s.rate)}</span>`;
}

/** The study system of the signed-in student's faculty, and a lookup from term code to term name. */
export async function studySystem() {
  const s = state.me.student;
  const [{ data: inst }, { data: facs }, { data: list }] = await Promise.all([
    institutionInfo(s.institution_code), facultySystems(s.institution_code), terms(s.institution_code),
  ]);
  const fac = (facs || []).find((f) => f.code === s.faculty_code);
  const names = new Map((list || []).map((t) => [t.code, t.name]));
  return { system: systemOf(inst?.study_system, fac?.study_system), termName: (code) => names.get(code) || code };
}
