// The student's transcript: published grades grouped by semester, with credit-weighted averages and ratings.
// Row level security returns only published grades, and none while the institution has paused "view grades".
import { studentGrades, coursesById } from '../../data/study.js';
import { esc } from '../../core/dom.js';
import { state } from '../../core/state.js';
import { table, errText } from '../../core/ui.js';
import { weightedAverage, rating, passed, pct } from '../../core/academic.js';

const averageLine = (label, rows) => {
  const avg = weightedAverage(rows);
  return avg === null ? '' : `<p class="small">${label}: <b>${pct(avg)}</b> · ${rating(avg)}</p>`;
};

function semesterCard(sem, rows) {
  const body = rows.map((r) => `<tr><td>${esc(r.name)}</td><td>${esc(r.credits)}</td>
    <td><b class="${passed(r.score) ? '' : 'bad'}">${esc(r.score ?? '—')}</b></td><td>${rating(r.score)}</td></tr>`);
  return `<div class="card"><h3>الفصل <span class="id">${esc(sem)}</span></h3>
    ${table(['المقرر', 'الوحدات', 'العلامة', 'التقدير'], body)}${averageLine('معدل الفصل', rows)}</div>`;
}

export async function view() {
  if ((state.me.restriction?.denied || []).includes('view_grades')) {
    return '<div class="card notice"><b>عرض العلامات موقوف حالياً لحسابك.</b><p class="small">راجع إدارة مؤسستك.</p></div>';
  }
  const { data, error } = await studentGrades(state.me.person.id);
  if (error) return errText(error);
  if (!data?.length) return '<div class="card"><p class="muted">لا توجد علامات منشورة بعد.</p></div>';
  const courses = await coursesById([...new Set(data.map((g) => g.course_id))]);
  const rows = data.map((g) => ({ ...g, name: courses.get(g.course_id)?.name || '—', credits: courses.get(g.course_id)?.credits ?? 1 }));
  const semesters = [...new Set(rows.map((r) => r.semester))].sort().reverse();
  return `<div class="card"><h3>كشف الدرجات</h3>${averageLine('المعدل التراكمي', rows) || '<p class="muted small">لا توجد علامات بعد.</p>'}
      <p class="small muted">المعدل موزون بعدد وحدات كل مقرر. التقدير: امتياز 90+، جيد جداً 80+، جيد 70+، متوسط 60+، مقبول 50+.</p></div>
    ${semesters.map((s) => semesterCard(s, rows.filter((r) => r.semester === s))).join('')}`;
}
