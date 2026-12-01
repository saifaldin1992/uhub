// Dean / head: teachers of the faculty or department and how far their grading has progressed.
import { leaderTeachers } from '../../data/leader.js';
import { esc } from '../../core/dom.js';
import { fmtId } from '../../core/ids.js';
import { table, errText } from '../../core/ui.js';
import { pct } from '../../core/academic.js';
import { scope, scopeHeader } from './parts.js';

const progress = (done, total) => (Number(total)
  ? `<span dir="ltr">${esc(done)} / ${esc(total)}</span> <span class="small muted">${pct((100 * done) / total)}</span>` : '—');

const row = (t) => `<tr><td><b>${esc(t.full_name)}</b><br><span class="small muted id">${fmtId(String(t.uid).trim())}</span></td>
  <td>${esc(t.courses)}</td><td>${esc(t.students)}</td><td>${progress(t.graded, t.students)}</td><td>${progress(t.published, t.students)}</td></tr>`;

export async function view() {
  const s = scope();
  const { data, error } = await leaderTeachers(s);
  if (error) return errText(error);
  return `${scopeHeader(s)}<div class="card"><h3>المدرّسون</h3>
    ${table(['المدرّس', 'المقررات', 'الطلاب', 'علامات مُدخلة', 'علامات منشورة'], (data || []).map(row))}
    <p class="small muted">النسبة من عدد الطلاب المسجلين في مقررات المدرّس.</p></div>`;
}
