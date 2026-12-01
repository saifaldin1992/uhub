// The student's transcript, following the study system of the student's faculty:
//   annual / semester: percentage averages weighted by credits, grouped by year or semester;
//   credit hours:      GPA out of 4 and earned credits, grouped by term.
// Row level security returns only published grades, and none while the institution has paused "view grades".
import { studentGrades, coursesById } from '../../data/study.js';
import { myGradeParts } from '../../data/grades.js';
import { esc } from '../../core/dom.js';
import { state } from '../../core/state.js';
import { table, errText, printButton } from '../../core/ui.js';
import { weightedAverage, rating, passed, pct, gpa, gradePoints, earnedCredits, termWord, STUDY_SYSTEMS } from '../../core/academic.js';
import { studySystem } from '../student/parts.js';

function summary(rows, system) {
  if (system === 'credit') {
    const g = gpa(rows);
    return g === null ? '' : `<p class="small">المعدل التراكمي: <b>${g.toFixed(2)}</b> من 4 · الوحدات المنجزة: <b>${earnedCredits(rows)}</b></p>`;
  }
  const avg = weightedAverage(rows);
  return avg === null ? '' : `<p class="small">المعدل: <b>${pct(avg)}</b> · ${rating(avg)}</p>`;
}

/** The averages, calculated automatically from the published grades: cumulative, latest term, credits earned. */
function averageTiles(rows, latest, system) {
  const credit = system === 'credit';
  const value = (list) => (credit ? (gpa(list) === null ? '—' : gpa(list).toFixed(2)) : (weightedAverage(list) === null ? '—' : pct(weightedAverage(list))));
  const band = (list) => (credit ? 'من 4' : rating(weightedAverage(list)));
  const last = rows.filter((r) => r.semester === latest);
  const tile = (n, l, hint) => `<div class="card stat"><div class="n" dir="ltr">${n}</div><div class="l">${l}</div>
    <div class="small muted">${hint}</div></div>`;
  return `<div class="grid">${tile(value(rows), credit ? 'المعدل التراكمي' : 'المعدل العام', band(rows))}
    ${tile(value(last), `معدل آخر ${termWord(system) === 'الفصل' ? 'فصل' : 'سنة'}`, band(last))}
    ${tile(earnedCredits(rows), 'الوحدات المنجزة', `من أصل ${rows.reduce((a, r) => a + (Number(r.credits) || 0), 0)} وحدات مسجلة`)}</div>`;
}

function termCard(label, rows, system) {
  const credit = system === 'credit';
  const body = rows.map((r) => `<tr><td>${esc(r.name)}${r.parts ? `<br><span class="small muted">${esc(r.parts)}</span>` : ''}</td>
    <td>${esc(r.credits)}</td>
    <td><b class="${passed(r.score) ? '' : 'bad'}">${esc(r.score ?? '—')}</b></td>
    <td>${rating(r.score)}${credit && r.score !== null ? ` · ${gradePoints(r.score)}` : ''}</td></tr>`);
  const heads = ['المقرر', 'الوحدات', 'العلامة', credit ? 'التقدير · النقاط' : 'التقدير'];
  return `<div class="card"><h3>${label}</h3>${table(heads, body)}${summary(rows, system)}</div>`;
}

export async function view() {
  if ((state.me.restriction?.denied || []).includes('view_grades')) {
    return '<div class="card notice"><b>عرض العلامات موقوف حالياً لحسابك.</b><p class="small">راجع إدارة مؤسستك.</p></div>';
  }
  const [{ data, error }, { system, termName }] = await Promise.all([studentGrades(state.me.person.id), studySystem()]);
  if (error) return errText(error);
  if (!data?.length) return '<div class="card"><p class="muted">لا توجد علامات منشورة بعد.</p></div>';
  const [courses, parts] = await Promise.all([coursesById([...new Set(data.map((g) => g.course_id))]), myGradeParts(state.me.person.id)]);
  const rows = data.map((g) => ({ ...g, name: courses.get(g.course_id)?.name || '—', credits: courses.get(g.course_id)?.credits ?? 1,
    parts: parts.get(`${g.course_id}|${g.semester}`) }));
  const periods = [...new Set(rows.map((r) => r.semester))].sort().reverse();
  const bands = system === 'credit'
    ? 'النقاط: امتياز 4، جيد جداً 3، جيد 2، متوسط 1.5، مقبول 1، راسب 0، موزونة بالوحدات.'
    : 'المعدل موزون بعدد وحدات كل مقرر. التقدير: امتياز 90+، جيد جداً 80+، جيد 70+، متوسط 60+، مقبول 50+.';
  return `<div class="card"><div class="row"><h3>كشف الدرجات</h3>${printButton('طباعة الكشف')}</div>
      <p class="small muted">${esc(state.me.person.full_name)} · <span class="id">${esc(state.me.uid)}</span> · النظام الدراسي: ${STUDY_SYSTEMS[system]}</p>
      <p class="small muted">يُحسب المعدل تلقائياً من العلامات فور نشرها. ${bands}</p></div>
    ${averageTiles(rows, periods[0], system)}
    ${periods.map((p) => termCard(`${termWord(system)} ${esc(termName(p))}`, rows.filter((r) => r.semester === p), system)).join('')}`;
}
