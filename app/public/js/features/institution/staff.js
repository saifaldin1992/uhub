// Institution admin: administrative staff (registration office) — create employees, grant the role to teachers,
// reset passwords and withdraw the role.
import { staffList, setStaffRole, teachers, createMember, changePosition } from '../../data/members.js';
import { faculties } from '../../data/structure.js';
import { navigate } from '../../app/router.js';
import { $, esc, onData, putWhenReady } from '../../core/dom.js';
import { fmtId } from '../../core/ids.js';
import { adminOf } from '../../core/state.js';
import { table, errText, options, fmtDate } from '../../core/ui.js';
import { render } from '../../app/router.js';
import { showAccount } from './person-parts.js';
import { duplicateGate } from './duplicates.js';
import { presidencyCard, bindPresidency } from './presidency.js';

const ROLE_NAMES = { registrar: 'التسجيل وشؤون الطلبة', hr: 'الموارد البشرية', auditor: 'المدقق', card_officer: 'الهويات والبطاقات',
  security_officer: 'أمن الحسابات' };

let facOptions = {};

function row(s) {
  const pending = s.must_change_password ? '<br><span class="small muted">بانتظار تغيير كلمة المرور</span>' : '';
  return `<tr><td><b>${esc(s.full_name)}</b><br><span class="small muted id">${fmtId(String(s.uid).trim())}</span>${pending}</td>
    <td class="small">${(s.roles || []).map((r) => ROLE_NAMES[r] || esc(r)).join('، ')}${s.is_teacher ? '<br><span class="pill">مدرّس أيضاً</span>' : ''}</td>
    <td class="small id">${esc(fmtDate(s.since))}</td>
    <td><button class="ghost" data-employee="${s.person_id}">الملف الوظيفي</button>
      <button class="ghost mt-1" data-staffoff="${s.person_id}" data-roles="${(s.roles || []).join(',')}">سحب الأدوار</button>
      ${s.is_teacher ? '' : `<select class="mt-1" data-posfac="${s.person_id}">${options(facOptions)}</select>
      <button class="ghost mt-1" data-toteach="${s.person_id}">نقل إلى التدريس</button>`}</td></tr>`;
}

const createCard = `<div class="card"><h3>إضافة موظف إداري</h3>
  <p class="small muted">يحصل على رقم موحد للموظفين وكلمة مرور مؤقتة، ويعمل في: الطلاب، والمقررات والجداول، والكليات (اطلاع).
    لا يستطيع إنشاء الحسابات أو التقييد أو تغيير الصلاحيات.</p>
  <label for="nsfName">الاسم الكامل</label>
  <div class="row"><input id="nsfName" maxlength="120"><button id="nsfSave">إنشاء حساب الموظف</button></div>
  <p id="nsfMsg" class="small"></p></div>`;

const grantCard = (opts) => `<div class="card"><h3>منح دور إداري لمدرّس</h3>
  <p class="small muted">يبقى المدرّس مدرّساً، وتظهر له شاشات الدور إضافة إلى شاشات التدريس. الموارد البشرية تُصدر أرقام الكادر،
    والمدقق يطّلع على السجلات وسجل التدقيق دون تعديل.</p>
  <div class="row"><select id="grantTeacher">${options(opts)}</select><select id="grantRole">${options(ROLE_NAMES, 'registrar')}</select>
    <button class="ghost" id="grantSave">منح الدور</button></div></div>`;

export async function view() {
  const code = adminOf()[0];
  const [{ data, error }, { data: tch }, { data: facs }] = await Promise.all([staffList(code), teachers(code), faculties(code)]);
  facOptions = Object.fromEntries((facs || []).map((f) => [f.code, f.name]));
  if (error) return errText(error);
  const staffIds = new Set((data || []).map((s) => s.person_id));
  const opts = Object.fromEntries((tch || []).filter((t) => !staffIds.has(t.person_id)).map((t) => [t.person_id, t.person.full_name]));
  const everyone = { ...Object.fromEntries((tch || []).map((t) => [t.person_id, t.person.full_name])),
    ...Object.fromEntries((data || []).map((s) => [s.person_id, s.full_name])) };
  return `<div id="accountResult"></div><p id="staffMsg" class="small"></p>${await presidencyCard(code, everyone)}
    <div class="card"><h3>الكادر الإداري</h3>${table(['الموظف', 'الدور', 'منذ', ''], (data || []).map(row))}</div>
    ${createCard}${Object.keys(opts).length ? grantCard(opts) : ''}`;
}

export function bind() {
  bindPresidency(adminOf()[0]);
  const code = adminOf()[0];
  const fail = (error) => { $('staffMsg').innerHTML = errText(error); window.scrollTo(0, 0); };
  $('nsfSave').onclick = async () => {
    $('nsfSave').disabled = true;
    if (!(await duplicateGate(code, $('nsfName').value, $('nsfSave'), 'nsfMsg', 'إنشاء حساب الموظف'))) {
      $('nsfSave').disabled = false; return;
    }
    const { data, error } = await createMember(code, { kind: 'staff', full_name: $('nsfName').value });
    $('nsfSave').disabled = false;
    if (error) { $('nsfMsg').innerHTML = errText(error); return; }
    const card = (showAccount(data, 'تم إنشاء حساب الموظف'), $('accountResult').innerHTML);
    await render();
    putWhenReady('accountResult', card);
  };
  if ($('grantSave')) {
    $('grantSave').onclick = async () => {
      const { error } = await setStaffRole(code, $('grantTeacher').value, $('grantRole').value, true);
      if (error) fail(error); else render();
    };
  }
  onData('staffoff', async (id, btn) => {
    if (!btn.dataset.armed) { btn.dataset.armed = '1'; btn.textContent = 'تأكيد سحب الدور'; btn.className = 'danger mt-1'; return; }
    let error = null;
    for (const role of (btn.dataset.roles || 'registrar').split(',')) error = error || (await setStaffRole(code, id, role, false)).error;
    if (error) fail(error); else render();
  });
  onData('employee', (id) => navigate('employee', id));
  onData('toteach', async (id) => {
    const { error } = await changePosition(code, id, 'teacher', document.querySelector(`[data-posfac="${id}"]`).value);
    if (error) fail(error); else navigate('teacher', id);
  });
}
