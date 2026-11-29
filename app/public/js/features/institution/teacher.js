// Institution admin: one teacher — permissions (raise or lower), courses, account, restriction.
import { member, setTeacherPermissions } from '../../data/members.js';
import { faculties, courses } from '../../data/structure.js';
import { $, esc, qsa, onData } from '../../core/dom.js';
import { TEACHER_PERMS } from '../../core/labels.js';
import { state, adminOf } from '../../core/state.js';
import { table, errText } from '../../core/ui.js';
import { render, navigate } from '../../app/router.js';
import * as parts from './person-parts.js';

function permissionsCard(t) {
  const items = Object.entries(TEACHER_PERMS).map(([c, l]) => `<label class="row">
    <span>${esc(l)}</span><input type="checkbox" data-perm="${c}" ${(t.permissions || []).includes(c) ? 'checked' : ''}></label>`).join('');
  return `<div class="card"><h3>صلاحيات المدرّس</h3>${items}
    <p class="small muted">كل تغيير يُسجَّل في سجل المؤسسة (من غيّر، ومتى، وما القيم قبل وبعد).</p>
    <button id="permSave">حفظ الصلاحيات</button></div>`;
}

const coursesCard = (list) => `<div class="card"><h3>المقررات المسندة</h3>${table(['الرمز', 'المقرر', ''],
  list.map((c) => `<tr><td class="id">${esc(c.code)}</td><td>${esc(c.name)}</td>
    <td><button class="ghost" data-opencourse="${c.id}">التفاصيل</button></td></tr>`))}</div>`;

export async function view() {
  const id = state.param;
  const code = adminOf()[0];
  const { data: m, error } = id ? await member('teachers', id) : { error: { message: 'اختر مدرّساً من القائمة.' } };
  if (error) return `${errText(error)}<button id="backList">المدرّسون</button>`;
  const [{ data: facs }, { data: crs }] = await Promise.all([faculties(code), courses(code)]);
  const fac = (facs || []).find((f) => f.code === m.faculty_code);
  document.getElementById('pageTitle').textContent = m.person.full_name;
  return `<div id="accountResult"></div><p id="memberMsg" class="small"></p>
    ${parts.header(m.person, `مدرّس · ${esc(fac?.name || m.faculty_code)} · منذ ${esc(m.hire_year)}`)}
    <button class="ghost" id="backList">كل المدرّسين</button><div class="mt-2"></div>
    ${permissionsCard(m)}${coursesCard((crs || []).filter((c) => c.teacher_id === id))}
    ${parts.contactCard(m.person)}${parts.passwordCard()}${parts.restrictionCard(m.person, {}, m.denials)}${parts.historyCard(m.log)}`;
}

export function bind() {
  $('backList').onclick = () => navigate('teachers');
  if (!state.param || !$('permSave')) return;
  parts.bindPersonActions(state.param, adminOf()[0]);
  onData('opencourse', (cid) => navigate('course', cid));
  $('permSave').onclick = async () => {
    const perms = qsa('[data-perm]').filter((el) => el.checked).map((el) => el.dataset.perm);
    const { data, error } = await setTeacherPermissions(state.param, perms);
    if (error || !data?.length) $('memberMsg').innerHTML = errText(error || { message: 'لم يُحفظ التغيير.' });
    else render();
  };
}
