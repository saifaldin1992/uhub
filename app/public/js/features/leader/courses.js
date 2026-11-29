// Dean / head: courses of the faculty or department — results, absence, and assigning the teacher.
import { leaderCourses, leaderTeachers, assignTeacher } from '../../data/leader.js';
import { $, esc, field, onData } from '../../core/dom.js';
import { table, errText, options } from '../../core/ui.js';
import { render } from '../../app/router.js';
import { scope, scopeHeader, score, absence } from './parts.js';

function row(c, teacherOpts) {
  const unpublished = Number(c.students) - Number(c.published);
  return `<tr><td><b>${esc(c.name)}</b><br><span class="small muted id">${esc(c.code)}</span></td><td>${esc(c.students)}</td>
    <td>${score(c.avg_score)}</td><td>${Number(c.failing) ? `<span class="bad">${esc(c.failing)}</span>` : '0'}</td>
    <td>${unpublished > 0 ? `<span class="warn">${unpublished}</span>` : '0'}</td><td>${absence(c.absence_rate)}</td>
    <td><select data-lteacher="${c.id}">${options(teacherOpts, c.teacher_id || '')}</select>
      <button class="ghost mt-1" data-lassign="${c.id}">تعيين</button></td></tr>`;
}

export async function view() {
  const s = scope();
  const [{ data, error }, { data: tch }] = await Promise.all([leaderCourses(s), leaderTeachers(s)]);
  if (error) return errText(error);
  const teacherOpts = { '': 'بدون مدرّس', ...Object.fromEntries((tch || []).map((t) => [t.person_id, t.full_name])) };
  return `${scopeHeader(s)}<div class="card"><h3>المقررات</h3>
    ${table(['المقرر', 'الطلاب', 'المعدل', 'دون 50', 'غير منشورة', 'الغياب', 'المدرّس'], (data || []).map((c) => row(c, teacherOpts)))}
    <p id="lcMsg" class="small"></p></div>`;
}

export function bind() {
  onData('lassign', async (id) => {
    const { error } = await assignTeacher(id, field('lteacher', id).value);
    if (error) $('lcMsg').innerHTML = errText(error); else render();
  });
}
