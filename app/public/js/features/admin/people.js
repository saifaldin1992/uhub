// Institution admin: the institution's students and teachers, restrictions and password resets.
import { sb } from '../../core/config.js';
import { $, esc, field, onData } from '../../core/dom.js';
import { fmtId } from '../../core/ids.js';
import { LEVELS } from '../../core/labels.js';
import { adminOf } from '../../core/state.js';
import { table, errText, options } from '../../core/ui.js';
import { render } from '../../app/router.js';

async function load(inst) {
  const [{ data: st }, { data: te }] = await Promise.all([
    sb.from('students').select('person_id,faculty_code,status').eq('institution_code', inst),
    sb.from('teachers').select('person_id,faculty_code,permissions').eq('institution_code', inst),
  ]);
  const ids = [...(st || []), ...(te || [])].map((x) => x.person_id);
  const { data: people } = ids.length
    ? await sb.from('persons').select('id,uid,full_name,restriction,must_change_password').in('id', ids)
    : { data: [] };
  return { st: st || [], te: te || [], people: new Map((people || []).map((p) => [p.id, p])) };
}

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
  const d = await load(inst);
  const rows = [
    ...d.st.map((x) => personRow(d.people.get(x.person_id), 'طالب')),
    ...d.te.map((x) => personRow(d.people.get(x.person_id), 'مدرّس')),
  ];
  return `<div class="card"><h3>أشخاص المؤسسة <span class="id muted">${esc(inst)}</span></h3>
    ${table(['الاسم', 'النوع', 'الحالة', 'التقييد', 'كلمة المرور'], rows)}<p id="peopleMsg" class="small"></p></div>`;
}

export function bind() {
  onData('restrict', async (id) => {
    const { error } = await sb.rpc('set_person_restriction',
      { p_person: id, p_level: field('level', id).value, p_reason: field('reason', id).value });
    if (error) $('peopleMsg').innerHTML = errText(error); else render();
  });
  onData('reset', async (id) => {
    const { error } = await sb.rpc('flag_password_reset', { p_target: id });
    $('peopleMsg').innerHTML = error ? errText(error) : '<span class="ok">سيُطلب منه تغيير كلمة المرور عند الدخول التالي.</span>';
  });
}
