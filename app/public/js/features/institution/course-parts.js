// HTML sections of the course details screen (institution admin). Pure functions: data in, HTML out.
import { esc } from '../../core/dom.js';
import { fmtId } from '../../core/ids.js';
import { DAYS, STAGES } from '../../core/labels.js';
import { table, options, today } from '../../core/ui.js';
import { sectionField } from './section-field.js';

const hhmm = (t) => esc(String(t || '').slice(0, 5));
export const currentSemester = () => `${new Date().getFullYear()}-${new Date().getMonth() < 6 ? 2 : 1}`;

export function infoCard(c, teacherOpts, deptOpts) {
  return `<div class="card"><h3>بيانات المقرر <span class="id muted small">${esc(c.code)}</span></h3><div class="grid form">
    <div><label for="ciName">الاسم</label><input id="ciName" value="${esc(c.name)}"></div>
    <div><label for="ciCredits">الوحدات</label><input id="ciCredits" type="number" min="0" max="12" value="${esc(c.credits)}"></div>
    <div><label for="ciStage">المرحلة</label><select id="ciStage">${options(STAGES, String(c.stage ?? ''))}</select></div>
    <div><label for="ciTeacher">المدرّس</label><select id="ciTeacher">${options(teacherOpts, c.teacher_id || '')}</select></div>
    <div><label for="ciDept">القسم</label><select id="ciDept">${options(deptOpts, c.department_id || '')}</select></div>
    </div><div class="row mt-2"><button id="ciSave">حفظ</button><button class="ghost" id="ciDelete">حذف المقرر</button></div></div>`;
}

export function meetingsCard(list) {
  const rows = list.map((m) => `<tr><td>${DAYS[m.day_of_week]}</td><td class="id">${hhmm(m.start_time)}–${hhmm(m.end_time)}</td>
    <td>${esc(m.room || '')}</td><td><button class="ghost" data-delmeet="${m.id}">حذف</button></td></tr>`);
  const days = Object.fromEntries(DAYS.map((d, i) => [String(i), d]));
  return `<div class="card"><h3>الجدول الأسبوعي</h3>${table(['اليوم', 'الوقت', 'القاعة', ''], rows)}
    <div class="grid form mt-2">
      <div><label for="mDay">اليوم</label><select id="mDay">${options(days, '0')}</select></div>
      <div><label for="mStart">من</label><input id="mStart" type="time" value="08:30"></div>
      <div><label for="mEnd">إلى</label><input id="mEnd" type="time" value="10:00"></div>
      <div><label for="mRoom">القاعة</label><input id="mRoom"></div></div>
    <button class="mt-2" id="mAdd">إضافة محاضرة</button></div>`;
}

export function examsCard(list) {
  const rows = list.map((x) => `<tr><td class="id">${esc(x.exam_date)}</td><td class="id">${hhmm(x.start_time)}</td>
    <td>${esc(x.room || '')}</td><td><button class="ghost" data-delexam="${x.id}">حذف</button></td></tr>`);
  return `<div class="card"><h3>الامتحانات</h3>${table(['التاريخ', 'الوقت', 'القاعة', ''], rows)}
    <div class="grid form mt-2">
      <div><label for="xDate">التاريخ</label><input id="xDate" type="date" value="${today()}"></div>
      <div><label for="xStart">الوقت</label><input id="xStart" type="time" value="09:00"></div>
      <div><label for="xRoom">القاعة</label><input id="xRoom"></div></div>
    <button class="mt-2" id="xAdd">إضافة امتحان</button></div>`;
}

/** Term picker: the defined academic terms (current one selected), or a free code when none are defined yet. */
function termField(terms, id = 'eSem') {
  if (!terms.length) return `<input id="${id}" dir="ltr" value="${currentSemester()}">`;
  const current = terms.find((t) => t.is_current) || terms[0];
  return `<select id="${id}">${options(Object.fromEntries(terms.map((t) => [t.code, `${t.name} (${t.code})`])), current.code)}</select>`;
}

/** The enrolled students, by section of this course (migration 0061: the section is per course; the office changes it here). */
export function enrollmentsCard(list, people, terms = [], names = []) {
  const termName = new Map(terms.map((t) => [t.code, t.name]));
  const sorted = [...list].sort((a, b) => (a.section || '').localeCompare(b.section || '', 'ar')
    || (people.get(a.student_id)?.full_name || '').localeCompare(people.get(b.student_id)?.full_name || '', 'ar'));
  const rows = sorted.map((e) => {
    const p = people.get(e.student_id);
    return `<tr><td>${esc(p?.full_name || '—')}<br><span class="small muted id">${fmtId(p?.uid)}</span></td>
      <td>${sectionField(names, e.section, `aria-label="الشعبة" data-esec="${e.student_id}|${esc(e.semester)}"`, '—', 'w-s')}</td>
      <td>${esc(termName.get(e.semester) || '')} <span class="id small muted">${esc(e.semester)}</span></td>
      <td><button class="ghost" data-unenroll="${e.student_id}|${esc(e.semester)}">إزالة</button></td></tr>`;
  });
  const counts = {};
  list.forEach((e) => { const k = e.section || 'بدون شعبة'; counts[k] = (counts[k] || 0) + 1; });
  const summary = Object.entries(counts).sort(([a], [b]) => a.localeCompare(b, 'ar')).map(([k, n]) => `${esc(k)}: ${n}`).join(' · ');
  return `<div class="card"><h3>الطلاب المسجلون (${list.length})</h3>
    <p class="small muted">الشعبة تخص هذه المادة: قد يكون الطالب في شعبة هنا وفي غيرها بمادة أخرى. غيّرها في الحقل وتُحفظ مباشرة.
      ${summary ? `<br>الشعب: ${summary}` : ''}</p>
    ${table(['الطالب', 'الشعبة', 'الفترة', ''], rows)}
    <div class="grid form mt-2">
      <div><label for="eUid">الرقم الموحد للطالب</label><input id="eUid" inputmode="numeric" dir="ltr"></div>
      <div><label for="eSec">الشعبة في هذه المادة</label>${sectionField(names, '', 'id="eSec"', 'شعبة الطالب نفسها')}</div>
      <div><label for="eSem">الفترة الدراسية</label>${termField(terms)}</div></div>
    <button class="mt-2" id="eAdd">تسجيل الطالب</button></div>`;
}

/** Enrol a whole group at once: every active student of the course's faculty at a level (optionally a section). */
export function bulkCard(sections, terms, names = []) {
  const levels = Object.fromEntries([1, 2, 3, 4, 5, 6, 7, 8].map((n) => [String(n), `المرحلة ${n}`]));
  const sectionOpts = { '': 'كل الشعب', ...Object.fromEntries(sections.map((x) => [x, x])) };
  return `<div class="card"><h3>تسجيل مجموعة</h3>
    <p class="small muted">يُسجَّل كل طالب مستمر في كلية المقرر بالمرحلة المختارة، ويُتجاوز من سُجّل سابقاً لنفس الفترة.</p>
    <div class="grid form">
      <div><label for="bLevel">المرحلة</label><select id="bLevel">${options(levels, '1')}</select></div>
      <div><label for="bSection">الطلاب من شعبة</label><select id="bSection">${options(sectionOpts, '')}</select></div>
      <div><label for="bCourseSec">شعبتهم في هذه المادة</label>${sectionField(names, '', 'id="bCourseSec"', 'شعبة كل طالب نفسها')}</div>
      <div><label for="bSem">الفترة الدراسية</label>${termField(terms, 'bSem')}</div></div>
    <button class="mt-2" id="bAdd">تسجيل المجموعة</button></div>`;
}
