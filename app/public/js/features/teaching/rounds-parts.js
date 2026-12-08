// Pieces of the teacher's exam-rounds cards (migration 0076): absence from the round-1 exam, and the round 2 / round 3 sheets.
import { esc } from '../../core/dom.js';
import { fmtId } from '../../core/ids.js';
import { table } from '../../core/ui.js';

export const ABSENCE = { '': 'حاضر', excused: 'غائب بعذر', unexcused: 'غائب بلا عذر' };
const absenceSelect = (attr, value, first = 'حاضر') => `<select ${attr}>${Object.entries({ ...ABSENCE, '': first })
  .map(([v, l]) => `<option value="${v}" ${v === (value || '') ? 'selected' : ''}>${l}</option>`).join('')}</select>`;

const shown = (score, absence) => (absence ? ABSENCE[absence] : score ?? '—');

/** Round 1: who was absent from the final exam (with or without an excuse). */
export function absenceCard(list, people, grades) {
  const rows = list.map((e) => {
    const g = grades.get(`${e.student_id}|${e.course_id}|${e.semester}`) || {};   // as gradeKey in course-parts.js
    const p = people.get(e.student_id);
    return `<tr><td>${esc(p?.full_name || '')}<br><span class="small muted id">${fmtId(p?.uid || '')}</span></td>
      <td class="id">${g.score ?? '—'}</td>
      <td>${absenceSelect(`data-abs="${e.student_id}|${e.semester}" aria-label="غياب ${esc(p?.full_name || '')}"`, g.absence)}</td></tr>`;
  });
  return `<div class="card"><h3>الغياب عن الامتحان (الدور الأول)</h3>
    <p class="small muted">الغائب بعذر يدخل الدور الثاني ويُحسب له دوراً أول. الغائب بلا عذر يُعدّ راسباً في المادة ولا يدخل الدور الثاني.</p>
    ${table(['الطالب', 'الدرجة', 'الحضور'], rows)}<p id="absMsg" class="small"></p></div>`;
}

/** Round 2 or 3: only the students who sit it; a score, or an absence. */
export function roundCard(round, list, open = true) {
  const title = round === 2 ? 'الدور الثاني' : 'الدور الثالث';
  if (!open) return '';
  const rows = list.map((c) => {
    const k = `${c.student_id}|${c.semester}`;
    const before = round === 2 ? shown(c.r1_score, c.r1_absence) : shown(c.r2_score, c.r2_absence);
    const score = round === 2 ? c.r2_score : c.r3_score;
    const absence = round === 2 ? c.r2_absence : c.r3_absence;
    const pub = round === 2 ? c.r2_published : c.r3_published;
    return `<tr><td>${esc(c.full_name)}<br><span class="small muted id">${fmtId(c.uid)}</span></td>
      <td class="id">${esc(before)}</td>
      <td><input class="w-s" type="number" min="0" max="100" step="0.5" data-rs${round}="${k}" value="${score ?? ''}"
        aria-label="درجة ${esc(c.full_name)}"></td>
      <td>${absenceSelect(`data-ra${round}="${k}" aria-label="غياب ${esc(c.full_name)}"`, absence, '—')}</td>
      <td>${pub ? '<span class="pill ok">منشورة</span>' : '<span class="small muted">غير منشورة</span>'}</td></tr>`;
  });
  return `<div class="card"><h3>${title}</h3>
    <p class="small muted">${round === 2 ? 'يظهر هنا الراسب في الدور الأول والغائب بعذر فقط.'
    : 'فُتح الدور الثالث بقرار وزاري. يظهر هنا من لم ينجح في الدور الثاني فقط.'} أدخل الدرجة الكلية للمادة من 100، أو الغياب.</p>
    ${list.length ? table(['الطالب', round === 2 ? 'الدور الأول' : 'الدور الثاني', 'الدرجة', 'الغياب', 'الحالة'], rows)
    : '<p class="muted">لا أحد يدخل هذا الدور في هذه المادة.</p>'}
    ${list.length ? `<div class="row start"><button data-rsave="${round}">حفظ</button>
      <button class="ghost" data-rpub="${round}">حفظ ونشر</button></div>` : ''}<p id="rMsg${round}" class="small"></p></div>`;
}
