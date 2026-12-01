// Institution admin and registration office: students — search, filters, and creating student accounts.
import { students, createMember } from '../../data/members.js';
import { faculties, sectionSettings } from '../../data/structure.js';
import { sectionField } from './section-field.js';
import { enhance } from '../../core/enhance.js';
import { $, esc, onData } from '../../core/dom.js';
import { fmtId } from '../../core/ids.js';
import { STUDENT_STATUS, LEVELS, SHIFTS, DEGREES, CHANNELS } from '../../core/labels.js';
import { officeInst, isAdmin } from '../../core/state.js';
import { table, errText, options, moreButton, PAGE_SIZE } from '../../core/ui.js';
import { navigate } from '../../app/router.js';
import { showAccount } from './person-parts.js';
import { duplicateGate, resetGate } from './duplicates.js';

let rows = [];
let limit = PAGE_SIZE;
let facNames = {};
const ALL = { '': 'الكل' };

const filters = () => `<div class="grid form">
  <div><label for="sSearch">بحث بالاسم أو الرقم</label><input id="sSearch" type="search"></div>
  <div><label for="sFac">الكلية</label><select id="sFac">${options({ ...ALL, ...facNames }, '')}</select></div>
  <div><label for="sStatus">الحالة الدراسية</label><select id="sStatus">${options({ ...ALL, ...STUDENT_STATUS }, '')}</select></div>
  <div><label for="sLevel">التقييد</label><select id="sLevel">${options({ ...ALL, ...LEVELS }, '')}</select></div></div>`;

const addForm = (names) => `<div class="card"><h3>إضافة طالب</h3>
  <div class="grid form">
    <div><label for="nsName">الاسم الكامل</label><input id="nsName" maxlength="120"></div>
    <div><label for="nsFac">الكلية</label><select id="nsFac">${options(facNames)}</select></div>
    <div><label for="nsYear">سنة القبول</label><input id="nsYear" type="number" value="${new Date().getFullYear()}"></div>
    <div><label for="nsLevel">المرحلة</label><input id="nsLevel" type="number" min="1" max="8" value="1"></div>
    <div><label for="nsSection">الشعبة</label>${sectionField(names, '', 'id="nsSection"', '—')}</div>
    <div><label for="nsShift">الدراسة</label><select id="nsShift">${options(SHIFTS, 'morning')}</select></div>
    <div><label for="nsDegree">الشهادة</label><select id="nsDegree">${options(DEGREES, 'bachelor')}</select></div>
    <div><label for="nsChannel">قناة القبول</label><select id="nsChannel">${options(CHANNELS, 'central')}</select></div>
    <div><label for="nsDecision">رقم أمر القبول</label><input id="nsDecision" maxlength="60"></div>
  </div>
  <p class="small muted">يصدر رقم موحد ثابت تلقائياً، مع كلمة مرور مؤقتة تظهر مرة واحدة.</p>
  <button id="nsSave">إنشاء حساب الطالب</button><p id="nsMsg" class="small"></p></div>`;

function row(s) {
  const p = s.person;
  const level = p.restriction === 'normal' ? '' : `<br><span class="small bad">${LEVELS[p.restriction]}</span>`;
  return `<tr><td><b>${esc(p.full_name)}</b><br><span class="small muted id">${fmtId(p.uid)}</span></td>
    <td>${esc(facNames[s.faculty_code] || s.faculty_code)}</td><td>${esc(s.level)}${s.section ? ` / ${esc(s.section)}` : ''}</td>
    <td>${STUDENT_STATUS[s.status] || esc(s.status)}${level}</td>
    <td><button class="ghost" data-openstudent="${s.person_id}">الملف</button></td></tr>`;
}

function matches(s) {
  const q = $('sSearch').value.trim();
  return (!q || s.person.full_name.includes(q) || s.person.uid.includes(q.replace(/\s+/g, '')))
    && (!$('sFac').value || s.faculty_code === $('sFac').value)
    && (!$('sStatus').value || s.status === $('sStatus').value)
    && (!$('sLevel').value || s.person.restriction === $('sLevel').value);
}

function draw() {
  const shown = rows.filter(matches);
  $('sList').innerHTML = table(['الطالب', 'الكلية', 'المرحلة', 'الحالة', ''], shown.slice(0, limit).map(row)) + moreButton(limit, shown.length);
  enhance($('sList'));
  if ($('showMore')) $('showMore').onclick = () => { limit += PAGE_SIZE; draw(); };
  $('sCount').textContent = `${shown.length} من ${rows.length}`;
  onData('openstudent', (id) => navigate('student', id));
}

export async function view() {
  const code = officeInst();
  const [{ data, error }, { data: facs }, secs] = await Promise.all([students(code), faculties(code), sectionSettings(code)]);
  if (error) return errText(error);
  rows = data.sort((a, b) => a.person.full_name.localeCompare(b.person.full_name, 'ar'));
  facNames = Object.fromEntries((facs || []).map((f) => [f.code, `${f.code} — ${f.name}`]));
  return `<div id="accountResult"></div><div class="card"><div class="row"><h3>الطلاب</h3><span class="small muted" id="sCount"></span></div>
    ${filters()}<div id="sList" class="mt-2"></div></div>${isAdmin() ? addForm(secs.names) : ''}`;
}

export function bind() {
  limit = PAGE_SIZE;
  draw();
  ['sSearch', 'sFac', 'sStatus', 'sLevel'].forEach((id) => { $(id).oninput = () => { limit = PAGE_SIZE; draw(); }; });
  if (!isAdmin()) return;   // only the university admin creates accounts
  $('nsSave').onclick = async () => {
    $('nsSave').disabled = true;
    if (!(await duplicateGate(officeInst(), $('nsName').value, $('nsSave'), 'nsMsg', 'إنشاء حساب الطالب'))) {
      $('nsSave').disabled = false; return;
    }
    const { data, error } = await createMember(officeInst(), {
      kind: 'student', full_name: $('nsName').value, faculty_code: $('nsFac').value,
      year: Number($('nsYear').value), level: Number($('nsLevel').value), shift: $('nsShift').value, degree: $('nsDegree').value,
      channel: $('nsChannel').value, decision_number: $('nsDecision').value.trim() || null,
      section: $('nsSection').value.trim() || null,
    });
    if ($('nsSave')) $('nsSave').disabled = false;   // the page may have changed while waiting
    if (error) { $('nsMsg').innerHTML = errText(error); return; }
    if ($('nsMsg')) $('nsMsg').innerHTML = '';
    if ($('nsSave')) resetGate($('nsSave'));
    if ($('nsName')) $('nsName').value = '';
    showAccount(data, 'تم إنشاء حساب الطالب');
  };
}
