// Institution admin: teachers — search, and creating teacher accounts.
import { teachers, createMember } from '../../data/members.js';
import { faculties } from '../../data/structure.js';
import { enhance } from '../../core/enhance.js';
import { $, esc, onData } from '../../core/dom.js';
import { fmtId } from '../../core/ids.js';
import { LEVELS, TEACHER_PERMS } from '../../core/labels.js';
import { adminOf } from '../../core/state.js';
import { table, errText, options, moreButton, PAGE_SIZE } from '../../core/ui.js';
import { navigate } from '../../app/router.js';
import { showAccount } from './person-parts.js';
import { duplicateGate, resetGate } from './duplicates.js';

let rows = [];
let limit = PAGE_SIZE;
let facNames = {};

const addForm = () => `<div class="card"><h3>إضافة مدرّس</h3>
  <div class="grid form">
    <div><label for="ntName">الاسم الكامل</label><input id="ntName" maxlength="120"></div>
    <div><label for="ntFac">الكلية</label><select id="ntFac">${options(facNames)}</select></div>
    <div><label for="ntYear">سنة التعيين</label><input id="ntYear" type="number" value="${new Date().getFullYear()}"></div>
  </div>
  <p class="small muted">يبدأ المدرّس بصلاحيتي إدخال العلامات وتسجيل الغياب، ويمكنك تعديلها من ملفه.</p>
  <button id="ntSave">إنشاء حساب المدرّس</button><p id="ntMsg" class="small"></p></div>`;

function row(t) {
  const p = t.person;
  const perms = (t.permissions || []).map((c) => TEACHER_PERMS[c] || esc(c)).join('، ') || '—';
  const level = p.restriction === 'normal' ? '' : `<br><span class="small bad">${LEVELS[p.restriction]}</span>`;
  return `<tr><td><b>${esc(p.full_name)}</b><br><span class="small muted id">${fmtId(p.uid)}</span>${level}</td>
    <td>${esc(facNames[t.faculty_code] || t.faculty_code)}</td><td class="small">${perms}</td>
    <td><button class="ghost" data-openteacher="${t.person_id}">الملف</button></td></tr>`;
}

function draw() {
  const q = $('tSearch').value.trim();
  const shown = rows.filter((t) => !q || t.person.full_name.includes(q) || t.person.uid.includes(q.replace(/\s+/g, '')));
  $('tList').innerHTML = table(['المدرّس', 'الكلية', 'الصلاحيات', ''], shown.slice(0, limit).map(row)) + moreButton(limit, shown.length);
  enhance($('tList'));
  if ($('showMore')) $('showMore').onclick = () => { limit += PAGE_SIZE; draw(); };
  $('tCount').textContent = `${shown.length} من ${rows.length}`;
  onData('openteacher', (id) => navigate('teacher', id));
}

export async function view() {
  const code = adminOf()[0];
  const [{ data, error }, { data: facs }] = await Promise.all([teachers(code), faculties(code)]);
  if (error) return errText(error);
  rows = data.sort((a, b) => a.person.full_name.localeCompare(b.person.full_name, 'ar'));
  facNames = Object.fromEntries((facs || []).map((f) => [f.code, `${f.code} — ${f.name}`]));
  return `<div id="accountResult"></div><div class="card"><div class="row"><h3>المدرّسون</h3><span class="small muted" id="tCount"></span></div>
    <label for="tSearch">بحث بالاسم أو الرقم</label><input id="tSearch" type="search">
    <div id="tList" class="mt-2"></div></div>${addForm()}`;
}

export function bind() {
  limit = PAGE_SIZE;
  draw();
  $('tSearch').oninput = () => { limit = PAGE_SIZE; draw(); };
  $('ntSave').onclick = async () => {
    $('ntSave').disabled = true;
    if (!(await duplicateGate(adminOf()[0], $('ntName').value, $('ntSave'), 'ntMsg', $('ntSave').textContent))) {
      $('ntSave').disabled = false; return;
    }
    const { data, error } = await createMember(adminOf()[0],
      { kind: 'teacher', full_name: $('ntName').value, faculty_code: $('ntFac').value, year: Number($('ntYear').value) });
    $('ntSave').disabled = false;
    if (error) { $('ntMsg').innerHTML = errText(error); return; }
    if ($('ntMsg')) $('ntMsg').innerHTML = '';
    if ($('ntSave')) resetGate($('ntSave'));
    if ($('ntName')) $('ntName').value = '';
    showAccount(data, 'تم إنشاء حساب المدرّس');
  };
}
