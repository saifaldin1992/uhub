// Institution admin: one teacher — permissions (raise or lower), courses, account, restriction.
import { member, setTeacherPermissions } from '../../data/members.js';
import { faculties, courses, departments, setTeacherDepartment } from '../../data/structure.js';
import { $, esc, qsa, onData } from '../../core/dom.js';
import { TEACHER_PERMS } from '../../core/labels.js';
import { state, adminOf } from '../../core/state.js';
import { table, errText, options } from '../../core/ui.js';
import { render, navigate } from '../../app/router.js';
import * as parts from './person-parts.js';

function permissionsCard(t) {
  const items = Object.entries(TEACHER_PERMS).map(([c, l]) => `<label class="row">
    <span>${esc(l)}</span><input type="checkbox" data-perm="${c}" ${(t.permissions || []).includes(c) ? 'checked' : ''}></label>`).join('');
  return `<div class="card"><h3>صلاحيات المدرّس</h3>${items}
    <p class="small muted">كل تغيير يُسجَّل في سجل المؤسسة (من غيّر، ومتى، وما القيم قبل وبعد).</p>
    <button id="permSave">حفظ الصلاحيات</button></div>`;
}

const deptCard = (t, depts) => `<div class="card"><h3>القسم</h3><div class="row">
  <select id="tDept">${options({ '': '— بدون قسم —', ...Object.fromEntries(depts.map((d) => [d.id, d.name])) }, t.department_id || '')}</select>
  <button class="ghost" id="tDeptSave">حفظ القسم</button></div></div>`;

const coursesCard = (list) => `<div class="card"><h3>المقررات المسندة</h3>${table(['الرمز', 'المقرر', ''],
  list.map((c) => `<tr><td class="id">${esc(c.code)}</td><td>${esc(c.name)}</td>
    <td><button class="ghost" data-opencourse="${c.id}">التفاصيل</button></td></tr>`))}</div>`;

export async function view() {
  const id = state.param;
  const code = adminOf()[0];
  const { data: m, error } = id ? await member('teachers', id) : { error: { message: 'اختر مدرّساً من القائمة.' } };
  if (error) return `${errText(error)}<button id="backList">المدرّسون</button>`;
  const [{ data: facs }, { data: crs }, { data: depts }] = await Promise.all([faculties(code), courses(code), departments(code)]);
  const fac = (facs || []).find((f) => f.code === m.faculty_code);
  document.getElementById('pageTitle').textContent = m.person.full_name;
  return `<div id="accountResult"></div><p id="memberMsg" class="small"></p>
    ${parts.header(m.person, `مدرّس · ${esc(fac?.name || m.faculty_code)} · منذ ${esc(m.hire_year)}`)}
    <button class="ghost" id="backList">كل المدرّسين</button><div class="mt-2"></div>
    ${permissionsCard(m)}${deptCard(m, (depts || []).filter((d) => d.faculty_code === m.faculty_code))}
    ${coursesCard((crs || []).filter((c) => c.teacher_id === id))}
    ${parts.contactCard(m.person)}${parts.passwordCard()}${parts.restrictionCard(m.person, {}, m.denials)}${parts.historyCard(m.log)}`;
}

export function bind() {
  $('backList').onclick = () => navigate('teachers');
  if (!state.param || !$('permSave')) return;
  parts.bindPersonActions(state.param, adminOf()[0]);
  onData('opencourse', (cid) => navigate('course', cid));
  $('tDeptSave').onclick = async () => {
    const { data, error } = await setTeacherDepartment(state.param, $('tDept').value);
    if (error || !data?.length) $('memberMsg').innerHTML = errText(error || { message: 'لم يُحفظ التغيير.' }); else render();
  };
  $('permSave').onclick = async () => {
    const perms = qsa('[data-perm]').filter((el) => el.checked).map((el) => el.dataset.perm);
    const { data, error } = await setTeacherPermissions(state.param, perms);
    if (error || !data?.length) $('memberMsg').innerHTML = errText(error || { message: 'لم يُحفظ التغيير.' });
    else render();
  };
}
