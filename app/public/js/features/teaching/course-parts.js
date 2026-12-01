// HTML sections of the teacher's course workspace: attendance sheet and grade book. Pure functions.
import { esc } from '../../core/dom.js';
import { fmtId } from '../../core/ids.js';
import { ATTENDANCE } from '../../core/labels.js';
import { table } from '../../core/ui.js';
import { rating, weightedAverage, pct } from '../../core/academic.js';

export const gradeKey = (x) => `${x.student_id}|${x.course_id}|${x.semester}`;
const person = (p) => `${esc(p?.full_name || '—')}<br><span class="small muted id">${fmtId(p?.uid)}</span>`;

/** Segmented control (present / absent / excused) for one student. */
const segment = (sid) => `<div class="seg" role="radiogroup">${Object.entries(ATTENDANCE).map(([v, l]) => `<label>
  <input type="radio" name="a-${sid}" value="${v}" ${v === 'present' ? 'checked' : ''}><span class="${v}">${l}</span></label>`).join('')}</div>`;

/** Recorded entry: its status and either the correction request button or the request's state. */
function recordedCell(done, pending) {
  const pill = `<span class="pill ${done.status === 'absent' ? 'bad' : 'ok'}">${ATTENDANCE[done.status]}</span>`;
  const action = pending ? `<span class="small muted">طلب تصحيح إلى «${ATTENDANCE[pending]}» قيد المراجعة</span>`
    : `<button class="ghost" data-corr="${done.id}|${done.status}">طلب تصحيح</button>`;
  return `${pill} ${action}`;
}

/** `recorded`: student id → { id, status }; `pending`: attendance id → requested status. */
export function attendanceCard(students, recorded, date, allowed, pending = new Map()) {
  if (!allowed) return '<div class="card"><h3>الحضور</h3><p class="muted">لا تملك صلاحية تسجيل الغياب. راجع إدارة مؤسستك.</p></div>';
  const rows = students.map(({ id, p }) => {
    const done = recorded.get(id);
    return `<tr><td>${person(p)}</td><td>${done ? recordedCell(done, pending.get(done.id)) : segment(id)}</td></tr>`;
  });
  const left = students.filter(({ id }) => !recorded.has(id)).length;
  return `<div class="card"><h3>الحضور</h3>
    <div class="row"><div><label for="attDate">التاريخ</label><input id="attDate" type="date" value="${esc(date)}"></div>
      <span class="small muted">سُجّل ${students.length - left} من ${students.length}</span></div>
    ${table(['الطالب', 'الحالة'], rows)}
    ${left ? `<div class="row mt-2"><button class="ghost" id="attAll">الكل حاضر</button><button id="attSave">حفظ الحضور</button></div>` : ''}
    <p class="small muted">الحضور المسجّل لا يُعدَّل مباشرة: اطلب تصحيحه، وتقرّه إدارة المؤسسة ويبقى الأصل في السجل.</p>
    <div id="corrBox"></div><p id="attMsg" class="small"></p></div>`;
}

/** The small form that asks for a correction of one recorded entry. */
export function correctionForm(current) {
  const choices = Object.entries(ATTENDANCE).filter(([v]) => v !== current).map(([v, l]) => `<option value="${v}">${l}</option>`).join('');
  return `<div class="card notice mt-2"><h3>طلب تصحيح الحضور</h3>
    <label for="corrStatus">الحالة الصحيحة</label><select id="corrStatus">${choices}</select>
    <label for="corrReason">السبب</label><input id="corrReason" maxlength="500" placeholder="مثلاً: سُجّل غائباً بالخطأ">
    <button class="mt-2" id="corrSend">إرسال الطلب</button></div>`;
}

/** The sections of this course (when there are several): the attendance sheet and the grade book follow the chosen one. */
export const secKey = (e) => e.section || '-';   // '-' = enrolled without a section; '' (in the picker) = every section

export function sectionPicker(sections, chosen, all) {
  if (sections.length < 2) return '';
  const n = (k) => all.filter((e) => secKey(e) === k).length;
  const opts = [['', `كل الشعب (${all.length})`], ...sections.map((k) => [k, `${k === '-' ? 'بدون شعبة' : `الشعبة ${k}`} (${n(k)})`])];
  return `<div class="card"><label for="secPick">الشعبة في هذه المادة</label><select id="secPick">${opts.map(([v, l]) =>
    `<option value="${esc(v)}" ${v === chosen ? 'selected' : ''}>${esc(l)}</option>`).join('')}</select></div>`;
}

export function gradesCard(enrollments, people, grades, allowed) {
  if (!allowed) return '<div class="card"><h3>العلامات</h3><p class="muted">لا تملك صلاحية إدخال العلامات. راجع إدارة مؤسستك.</p></div>';
  const rows = enrollments.map((e) => {
    const k = gradeKey(e);
    const g = grades.get(k);
    return `<tr><td>${person(people.get(e.student_id))}</td><td>${esc(e.section || '')}</td><td class="id">${esc(e.semester)}</td>
      <td><input type="number" min="0" max="100" step="0.5" class="w-s" data-score="${k}" value="${esc(g?.score ?? '')}"></td>
      <td>${rating(g?.score)}</td><td><input type="checkbox" data-pub="${k}" ${g?.published ? 'checked' : ''}></td></tr>`;
  });
  const avg = weightedAverage([...grades.values()].map((g) => ({ score: g.score, credits: 1 })));
  const unpublished = enrollments.filter((e) => !grades.get(gradeKey(e))?.published).length;
  return `<div class="card"><h3>العلامات</h3>
    <p class="small muted">${avg === null ? 'لا علامات بعد' : `معدل الشعبة ${pct(avg)} · ${rating(avg)}`} · غير منشورة: ${unpublished}.
      الطالب يرى العلامة المنشورة فقط.</p>
    ${table(['الطالب', 'الشعبة', 'الفصل', 'العلامة', 'التقدير', 'منشورة'], rows)}
    <div class="row mt-2"><button id="gradesSave">حفظ العلامات</button><button class="ghost" id="gradesPublish">حفظ ونشر الكل</button></div>
    <p id="gradesMsg" class="small"></p></div>`;
}
