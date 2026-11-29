// Institution admin: the institution's students and teachers, restrictions and password resets.
import { institutionMembers, setRestriction, flagPasswordReset } from '../../data/people.js';
import { $, esc, field, onData } from '../../core/dom.js';
import { fmtId } from '../../core/ids.js';
import { LEVELS } from '../../core/labels.js';
import { adminOf } from '../../core/state.js';
import { table, errText, options } from '../../core/ui.js';
import { render } from '../../app/router.js';

function personRow(p, kind) {
  if (!p) return '';
  const pending = p.must_change_password ? '<br><span class="small muted">بانتظار تغيير كلمة المرور</span>' : '';
  return `<tr><td>${esc(p.full_name)}<br><span class="small muted id">${fmtId(p.uid)}</span></td><td>${kind}</td>
    <td>${LEVELS[p.restriction] || esc(p.restriction)}${pending}</td>
    <td><select data-level="${p.id}">${options(LEVELS, p.restriction)}</select>
      <input class="mt-1" data-reason="${p.id}" placeholder="السبب (إلزامي)">
      <button class="mt-1" data-restrict="${p.id}">تطبيق</button></td>
    <td><button class="ghost" data-reset="${p.id}">إلزام بتغيير كلمة المرور</button></td></tr>`;
}

export async function view() {
  const inst = adminOf()[0];
  const d = await institutionMembers(inst);
  const rows = [
    ...d.students.map((x) => personRow(d.people.get(x.person_id), 'طالب')),
    ...d.teachers.map((x) => personRow(d.people.get(x.person_id), 'مدرّس')),
  ];
  return `<div class="card"><h3>أشخاص المؤسسة <span class="id muted">${esc(inst)}</span></h3>
    ${table(['الاسم', 'النوع', 'الحالة', 'التقييد', 'كلمة المرور'], rows)}<p id="peopleMsg" class="small"></p></div>`;
}

export function bind() {
  onData('restrict', async (id) => {
    const { error } = await setRestriction(id, field('level', id).value, field('reason', id).value);
    if (error) $('peopleMsg').innerHTML = errText(error); else render();
  });
  onData('reset', async (id) => {
    const { error } = await flagPasswordReset(id);
    $('peopleMsg').innerHTML = error ? errText(error) : '<span class="ok">سيُطلب منه تغيير كلمة المرور عند الدخول التالي.</span>';
  });
}
