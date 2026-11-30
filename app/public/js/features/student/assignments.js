// Student: every assignment of the registered courses (الواجبات الدراسية), upcoming first, then past ones.
import { studentOverview, assignmentsFor } from '../../data/study.js';
import { esc } from '../../core/dom.js';
import { state } from '../../core/state.js';
import { table, errText, fmtDateTime } from '../../core/ui.js';

const row = (a, courses, late) => `<tr><td><b>${esc(a.title)}</b>${a.description ? `<br><span class="small pre">${esc(a.description)}</span>` : ''}</td>
  <td>${esc(courses.get(a.course_id)?.name || '—')}</td>
  <td class="id small">${a.due_at ? esc(fmtDateTime(a.due_at)) : '—'}${late ? '<br><span class="pill">انتهى موعده</span>' : ''}</td></tr>`;

export async function view() {
  const o = await studentOverview(state.me.person.id);
  const { data, error } = await assignmentsFor([...o.courses.keys()]);
  if (error) return errText(error);
  const now = new Date();
  const list = data || [];
  const open = list.filter((a) => !a.due_at || new Date(a.due_at) >= now);
  const past = list.filter((a) => a.due_at && new Date(a.due_at) < now).reverse();
  const heads = ['الواجب', 'المقرر', 'الموعد النهائي'];
  return `<div class="card"><h3>الواجبات القادمة <span class="pill warn">${open.length}</span></h3>
      ${open.length ? table(heads, open.map((a) => row(a, o.courses, false))) : '<p class="muted">لا توجد واجبات قادمة.</p>'}</div>
    <div class="card"><h3>الواجبات السابقة</h3>
      ${past.length ? table(heads, past.map((a) => row(a, o.courses, true))) : '<p class="muted">لا شيء.</p>'}</div>`;
}
