// Institution admin and registration office: one student's full file (reading it is logged for the institution; the student is not notified).
import { member, viewStudentProfile, studentRecord, updateStudent } from '../../data/members.js';
import { faculties, courses, departments, institutionInfo, sectionSettings } from '../../data/structure.js';
import { sectionField } from './section-field.js';
import { $, esc } from '../../core/dom.js';
import { STUDENT_STATUS, STUDENT_CAPS, SHIFTS, DEGREES } from '../../core/labels.js';
import { state, officeInst, isAdmin } from '../../core/state.js';
import { table, errText, options } from '../../core/ui.js';
import { render, navigate } from '../../app/router.js';
import * as parts from './person-parts.js';
import { fileCards, bindFile } from './student-file.js';
import { lifecycleCards, bindLifecycle } from './student-lifecycle.js';
import { identityCard, bindIdentity } from './identity-card.js';

let studentFac = null;   // the faculty shown: a department belongs to one faculty, so changing faculty clears it
let file = null;        // { s, inst } for the student-file cards
const ATT = { present: 'حاضر', absent: 'غائب', excused: 'بعذر' };

const deptOptions = (depts, fac) => ({ '': '— بدون قسم —',
  ...Object.fromEntries((depts || []).filter((d) => d.faculty_code === fac).map((d) => [d.id, d.name])) });

function studyCard(s, facNames, depts, names) {
  return `<div class="card"><h3>البيانات الدراسية</h3><div class="grid form">
    <div><label for="stFac">الكلية</label><select id="stFac">${options(facNames, s.faculty_code)}</select></div>
    <div><label for="stLevel">المرحلة</label><input id="stLevel" type="number" min="1" max="8" value="${esc(s.level)}"></div>
    <div><label for="stShift">الدراسة</label><select id="stShift">${options(SHIFTS, s.shift || 'morning')}</select></div>
    <div><label for="stDegree">الشهادة</label><select id="stDegree">${options(DEGREES, s.degree || 'bachelor')}</select></div>
    <div><label for="stStatus">الحالة</label><select id="stStatus">${options(STUDENT_STATUS, s.status)}</select></div>
    <div><label for="stSection">الشعبة</label>${sectionField(names, s.section, 'id="stSection"', '—')}</div>
    <div><label for="stDept">القسم</label><select id="stDept">${options(deptOptions(depts, s.faculty_code), s.department_id || '')}</select></div>
    </div><p class="small muted">سنة القبول: ${esc(s.enrollment_year)}</p><button id="stSave">حفظ</button></div>`;
}

function recordCard(rec, courseMap) {
  const name = (id) => esc(courseMap.get(id)?.name || '—');
  const grade = (e) => rec.grades.find((g) => g.course_id === e.course_id && g.semester === e.semester);
  const rows = rec.enrollments.map((e) => {
    const g = grade(e);
    const score = g ? `${esc(g.score ?? '—')}${g.published ? '' : ' <span class="small muted">(غير منشورة)</span>'}` : '—';
    return `<tr><td>${name(e.course_id)}</td><td class="id">${esc(e.semester)}</td><td>${score}</td></tr>`;
  });
  const att = rec.attendance.map((a) => `<tr><td class="id small">${esc(a.on_date)}</td><td>${name(a.course_id)}</td>
    <td>${ATT[a.status] || esc(a.status)}</td></tr>`);
  return `<div class="card"><h3>المقررات والعلامات</h3>${table(['المقرر', 'الفصل', 'العلامة'], rows)}</div>
    <div class="card"><h3>الحضور والغياب</h3>${table(['التاريخ', 'المقرر', 'الحالة'], att)}</div>`;
}

export async function view() {
  const id = state.param;
  const code = officeInst();
  const { data: m, error } = id ? await member('students', id) : { error: { message: 'اختر طالباً من القائمة.' } };
  if (error) return `${errText(error)}<button id="backList">الطلاب</button>`;
  const [, rec, { data: facs }, { data: crs }, { data: depts }, { data: inst }, secs] = await Promise.all([
    viewStudentProfile(m.person.uid), studentRecord(id), faculties(code), courses(code), departments(code), institutionInfo(code),
    sectionSettings(code),
  ]);
  file = { s: m, inst: inst || { code } };
  const facNames = Object.fromEntries((facs || []).map((f) => [f.code, `${f.code} — ${f.name}`]));
  studentFac = m.faculty_code;
  document.getElementById('pageTitle').textContent = m.person.full_name;
  return `<div id="accountResult"></div><p id="memberMsg" class="small"></p>
    ${parts.header(m.person, `طالب · ${esc(facNames[m.faculty_code] || m.faculty_code)}`)}
    <button class="ghost" id="backList">كل الطلاب</button><div class="mt-2"></div>
    ${await identityCard(id)}${studyCard(m, facNames, depts, secs.names)}${await lifecycleCards(id, code)}
    ${await fileCards(m, file.inst)}${recordCard(rec, new Map((crs || []).map((c) => [c.id, c])))}
    ${isAdmin() ? `${parts.contactCard(m.person)}${parts.passwordCard()}${parts.restrictionCard(m.person, STUDENT_CAPS, m.denials)}
    ${parts.historyCard(m.log)}` : ''}`;
}

export function bind() {
  $('backList').onclick = () => navigate('students');
  if (!state.param || !$('stSave')) return;
  if (isAdmin()) parts.bindPersonActions(state.param, officeInst());
  bindFile(file.s, file.inst);
  bindLifecycle();
  bindIdentity();
  $('stSave').onclick = async () => {
    const { data, error } = await updateStudent(state.param, {
      faculty_code: $('stFac').value, level: Number($('stLevel').value),
      shift: $('stShift').value, degree: $('stDegree').value, status: $('stStatus').value, section: ($('stSection').value || '').trim() || null,
      department_id: $('stFac').value === studentFac ? $('stDept').value || null : null,
    });
    if (error || !data?.length) $('memberMsg').innerHTML = errText(error || { message: 'لم يُحفظ التغيير.' });
    else render();
  };
}
