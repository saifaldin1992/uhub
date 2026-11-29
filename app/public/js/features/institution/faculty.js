// Institution admin: one faculty — its dean, its departments and their heads.
import { faculties, departments, addDepartment, renameDepartment, deleteDepartment } from '../../data/structure.js';
import { teachers } from '../../data/members.js';
import { leaders, setLeader } from '../../data/leader.js';
import { $, esc, field, onData } from '../../core/dom.js';
import { state, adminOf } from '../../core/state.js';
import { table, errText, options } from '../../core/ui.js';
import { render, navigate } from '../../app/router.js';

let current = { heads: new Map() };

function deptRow(d, teacherOpts, head) {
  return `<tr><td><input data-dname="${d.id}" value="${esc(d.name)}"></td>
    <td><select data-dhead="${d.id}">${options(teacherOpts, head || '')}</select></td>
    <td><button class="ghost" data-dsave="${d.id}">حفظ</button> <button class="ghost" data-ddel="${d.id}">حذف</button></td></tr>`;
}

export async function view() {
  const code = adminOf()[0];
  const fac = state.param;
  const [{ data: facs }, { data: depts }, { data: tch }, { data: lead, error }] = await Promise.all([
    faculties(code), departments(code), teachers(code), leaders(code),
  ]);
  const f = (facs || []).find((x) => x.code === fac);
  if (error || !f) return `${errText(error || { message: 'اختر كلية من القائمة.' })}<button id="backList">الكليات</button>`;
  const teacherOpts = { '': '— لا أحد —', ...Object.fromEntries((tch || []).filter((t) => t.faculty_code === fac)
    .map((t) => [t.person_id, t.person.full_name])) };
  const dean = (lead || []).find((l) => l.role === 'dean' && l.faculty_code === fac);
  current = { heads: new Map((lead || []).filter((l) => l.role === 'head_of_department').map((l) => [l.department_id, l.person_id])) };
  const list = (depts || []).filter((d) => d.faculty_code === fac);
  document.getElementById('pageTitle').textContent = f.name;
  return `<p id="facMsg" class="small"></p><div class="card"><div class="row"><h3>${esc(f.name)} <span class="id muted small">${esc(f.code)}</span></h3>
      <button class="ghost" id="backList">كل الكليات</button></div></div>
    <div class="card"><h3>عميد الكلية</h3>
      <p class="small muted">يُختار من مدرّسي الكلية. يرى طلاب الكلية ومدرّسيها ومقرراتها ونتائجها، ويعيّن مدرّسي المقررات، وينشر إعلانات للكلية.</p>
      <div class="row"><select id="deanPick">${options(teacherOpts, dean?.person_id || '')}</select><button id="deanSave">حفظ العميد</button></div></div>
    <div class="card"><h3>الأقسام ورؤساؤها</h3>
      <p class="small muted">رئيس القسم يرى ويتابع قسمه فقط. اربط الطلاب والمدرّسين والمقررات بأقسامهم من صفحاتهم.</p>
      ${table(['القسم', 'رئيس القسم', ''], list.map((d) => deptRow(d, teacherOpts, current.heads.get(d.id))))}
      <label for="ndName">قسم جديد</label>
      <div class="row"><input id="ndName" maxlength="120" placeholder="مثلاً: قسم هندسة الحاسوب"><button id="ndSave">إضافة القسم</button></div></div>`;
}

const fail = (error) => { $('facMsg').innerHTML = errText(error); window.scrollTo(0, 0); };
const done = ({ error }) => (error ? fail(error) : render());

export function bind() {
  $('backList').onclick = () => navigate('faculties');
  if (!$('deanSave')) return;
  const code = adminOf()[0];
  const fac = state.param;
  $('deanSave').onclick = async () => done(await setLeader(code, 'dean', fac, $('deanPick').value));
  $('ndSave').onclick = async () => {
    const name = $('ndName').value.trim();
    if (name.length < 3) { fail({ message: 'اكتب اسم القسم.' }); return; }
    done(await addDepartment(code, fac, name));
  };
  onData('dsave', async (id) => {
    const r1 = await renameDepartment(id, field('dname', id).value.trim());
    if (r1.error) { fail(r1.error); return; }
    const head = field('dhead', id).value;
    if (head !== (current.heads.get(id) || '')) done(await setLeader(code, 'head_of_department', id, head)); else render();
  });
  onData('ddel', async (id, btn) => {
    if (!btn.dataset.armed) { btn.dataset.armed = '1'; btn.textContent = 'تأكيد الحذف'; btn.className = 'danger'; return; }
    const { error } = await deleteDepartment(id);
    if (error) fail({ message: 'لا يمكن حذف قسم مرتبط بطلاب. انقلهم إلى قسم آخر أولاً.' }); else render();
  });
}
