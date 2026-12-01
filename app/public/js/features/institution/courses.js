// Institution admin and registration office: courses — list, search, create.
import { courses, faculties, createCourse } from '../../data/structure.js';
import { teachers } from '../../data/members.js';
import { enhance } from '../../core/enhance.js';
import { $, esc, onData } from '../../core/dom.js';
import { officeInst } from '../../core/state.js';
import { STAGES } from '../../core/labels.js';
import { table, errText, options } from '../../core/ui.js';
import { navigate } from '../../app/router.js';

let rows = [];
let teacherNames = new Map();

const row = (c) => `<tr><td class="id">${esc(c.code)}</td><td><b>${esc(c.name)}</b></td><td>${esc(c.credits)}</td><td>${c.stage ? STAGES[c.stage] : '—'}</td>
  <td>${esc(teacherNames.get(c.teacher_id) || '—')}</td><td><button class="ghost" data-opencourse="${c.id}">التفاصيل</button></td></tr>`;

function draw() {
  const q = $('cSearch').value.trim().toLowerCase();
  const shown = rows.filter((c) => !q || c.name.includes(q) || c.code.toLowerCase().includes(q));
  $('cList').innerHTML = table(['الرمز', 'المقرر', 'الوحدات', 'المرحلة', 'المدرّس', ''], shown.map(row));
  enhance($('cList'));
  onData('opencourse', (id) => navigate('course', id));
}

export async function view() {
  const code = officeInst();
  const [{ data, error }, { data: facs }, { data: tch }] = await Promise.all([courses(code), faculties(code), teachers(code)]);
  if (error) return errText(error);
  rows = data || [];
  teacherNames = new Map((tch || []).map((t) => [t.person_id, t.person.full_name]));
  const facOpts = Object.fromEntries((facs || []).map((f) => [f.code, `${f.code} — ${f.name}`]));
  const tOpts = { '': 'بدون مدرّس', ...Object.fromEntries((tch || []).map((t) => [t.person_id, t.person.full_name])) };
  return `<div class="card"><h3>المقررات</h3><label for="cSearch">بحث بالاسم أو الرمز</label><input id="cSearch" type="search">
      <div id="cList" class="mt-2"></div></div>
    <div class="card"><h3>إضافة مقرر</h3><div class="grid form">
      <div><label for="ncCode">الرمز</label><input id="ncCode" dir="ltr" maxlength="20" placeholder="CS101"></div>
      <div><label for="ncName">الاسم</label><input id="ncName" maxlength="200"></div>
      <div><label for="ncFac">الكلية</label><select id="ncFac">${options(facOpts)}</select></div>
      <div><label for="ncCredits">الوحدات</label><input id="ncCredits" type="number" min="0" max="12" value="3"></div>
      <div><label for="ncStage">المرحلة</label><select id="ncStage">${options(STAGES, '')}</select></div>
      <div><label for="ncTeacher">المدرّس</label><select id="ncTeacher">${options(tOpts, '')}</select></div></div>
      <button class="mt-2" id="ncSave">إضافة المقرر</button><p id="ncMsg" class="small"></p></div>`;
}

export function bind() {
  draw();
  $('cSearch').oninput = draw;
  $('ncSave').onclick = async () => {
    const { data, error } = await createCourse({
      institution_code: officeInst(), code: $('ncCode').value.trim().toUpperCase(), name: $('ncName').value.trim(),
      faculty_code: $('ncFac').value, credits: Number($('ncCredits').value) || 0,
        stage: Number($('ncStage').value) || null, teacher_id: $('ncTeacher').value || null,
    });
    if (error) {
      $('ncMsg').innerHTML = errText({ message: /duplicate|unique/.test(error.message) ? 'يوجد مقرر بهذا الرمز.' : error.message });
      return;
    }
    navigate('course', data.id);
  };
}
