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

export function attendanceCard(students, recorded, date, allowed) {
  if (!allowed) return '<div class="card"><h3>الحضور</h3><p class="muted">لا تملك صلاحية تسجيل الغياب. راجع إدارة مؤسستك.</p></div>';
  const rows = students.map(({ id, p }) => {
    const done = recorded.get(id);
    return `<tr><td>${person(p)}</td><td>${done
      ? `<span class="pill ${done === 'absent' ? 'bad' : 'ok'}">${ATTENDANCE[done]}</span> <span class="small muted">مسجّل</span>`
      : segment(id)}</td></tr>`;
  });
  const left = students.filter(({ id }) => !recorded.has(id)).length;
  return `<div class="card"><h3>الحضور</h3>
    <div class="row"><div><label for="attDate">التاريخ</label><input id="attDate" type="date" value="${esc(date)}"></div>
      <span class="small muted">سُجّل ${students.length - left} من ${students.length}</span></div>
    ${table(['الطالب', 'الحالة'], rows)}
    ${left ? `<div class="row mt-2"><button class="ghost" id="attAll">الكل حاضر</button><button id="attSave">حفظ الحضور</button></div>` : ''}
    <p class="small muted">الحضور المسجّل لا يُعدَّل، حفاظاً على السجل. للتصحيح راجع إدارة المؤسسة.</p>
    <p id="attMsg" class="small"></p></div>`;
}

export function gradesCard(enrollments, people, grades, allowed) {
  if (!allowed) return '<div class="card"><h3>العلامات</h3><p class="muted">لا تملك صلاحية إدخال العلامات. راجع إدارة مؤسستك.</p></div>';
  const rows = enrollments.map((e) => {
    const k = gradeKey(e);
    const g = grades.get(k);
    return `<tr><td>${person(people.get(e.student_id))}</td><td class="id">${esc(e.semester)}</td>
      <td><input type="number" min="0" max="100" step="0.5" class="w-s" data-score="${k}" value="${esc(g?.score ?? '')}"></td>
      <td>${rating(g?.score)}</td><td><input type="checkbox" data-pub="${k}" ${g?.published ? 'checked' : ''}></td></tr>`;
  });
  const avg = weightedAverage([...grades.values()].map((g) => ({ score: g.score, credits: 1 })));
  const unpublished = enrollments.filter((e) => !grades.get(gradeKey(e))?.published).length;
  return `<div class="card"><h3>العلامات</h3>
    <p class="small muted">${avg === null ? 'لا علامات بعد' : `معدل الشعبة ${pct(avg)} · ${rating(avg)}`} · غير منشورة: ${unpublished}.
      الطالب يرى العلامة المنشورة فقط.</p>
    ${table(['الطالب', 'الفصل', 'العلامة', 'التقدير', 'منشورة'], rows)}
    <div class="row mt-2"><button id="gradesSave">حفظ العلامات</button><button class="ghost" id="gradesPublish">حفظ ونشر الكل</button></div>
    <p id="gradesMsg" class="small"></p></div>`;
}
