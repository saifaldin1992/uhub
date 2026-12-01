// Parts of the teacher's component grade sheet (migration 0062): the sheet's table, the file's columns, and reading an
// uploaded sheet back — matched by the university number, every value checked against its component's maximum.
import { esc } from '../../core/dom.js';
import { fmtId } from '../../core/ids.js';
import { table } from '../../core/ui.js';
import { rating } from '../../core/academic.js';

export const rowKey = (e) => `${e.student_id}|${e.semester}`;
export const uniNo = (p) => String(p?.uid || '').slice(-11);   // the 11-digit university number (الرقم الجامعي)
const num = (v) => (v === '' || v === null || v === undefined ? null : Number(v));

/** The on-screen sheet: one input per component, the live total, whether the grade is published. */
export function sheetTable(list, people, comps, parts, grades) {
  const head = ['الطالب', 'الشعبة', ...comps.map((c) => `${esc(c.label)} <span class="small muted">(${esc(c.max)})</span>`), 'المجموع', 'منشورة'];
  const rows = list.map((e) => {
    const k = rowKey(e);
    const p = people.get(e.student_id);
    const cells = comps.map((c) => `<td><input type="number" min="0" max="${esc(c.max)}" step="0.25" class="w-s" aria-label="${esc(c.label)}"
      data-gp="${k}|${c.id}" value="${esc(parts.get(`${k}|${c.id}`) ?? '')}"></td>`).join('');
    const g = grades.get(`${e.student_id}|${e.course_id}|${e.semester}`);
    return `<tr><td>${esc(p?.full_name || '—')}<br><span class="small muted id">${fmtId(p?.uid)}</span></td><td>${esc(e.section || '')}</td>
      ${cells}<td data-gt="${k}" class="id"></td><td>${g?.published ? '<span class="pill ok">نعم</span>' : '<span class="pill">لا</span>'}</td></tr>`;
  });
  return table(head, rows);
}

/** The sum of a row's entered components, with its rating, or '' when none is entered. */
export function totalText(values) {
  const v = values.filter((x) => x !== null);
  if (!v.length) return '';
  const t = Math.min(100, v.reduce((a, b) => a + b, 0));
  return `${t} · ${rating(t)}`;
}

/** The exported file: number, name, section, one column per component «label (max)», the total. */
export function fileRows(list, people, comps, value) {
  const header = ['الرقم الجامعي', 'الاسم', 'الشعبة', ...comps.map((c) => `${c.label} (${c.max})`), 'المجموع'];
  const rows = list.map((e) => {
    const vals = comps.map((c) => value(e, c));
    const entered = vals.map(num).filter((x) => x !== null);
    return [uniNo(people.get(e.student_id)), people.get(e.student_id)?.full_name || '', e.section || '', ...vals.map((x) => x ?? ''),
      entered.length ? String(Math.min(100, entered.reduce((a, b) => a + b, 0))) : ''];
  });
  return { header, rows };
}

const clean = (s) => String(s ?? '').replace(/\(.*?\)/g, '').replace(/\s+/g, ' ').trim();

/** Reads an uploaded sheet: { changes: [{ e, values: {component id: number} }], problems: [text], matched }. Empty cells leave
 *  the score as it is; a value out of range, a number not in this list, or a missing column is a problem. */
export function readSheet(rows, list, people, comps) {
  const at = rows.findIndex((r) => r.some((c) => clean(c).includes('الرقم')));
  if (at < 0) return { changes: [], problems: ['لم يُعثر على عمود «الرقم الجامعي» في الملف.'], matched: 0 };
  const head = rows[at].map(clean);
  const noCol = head.findIndex((h) => h.includes('الرقم'));
  const cols = comps.map((c) => ({ c, i: head.findIndex((h) => h === clean(c.label)) }));
  const problems = cols.filter((x) => x.i < 0).map((x) => `العمود «${x.c.label}» غير موجود في الملف.`);
  const byNo = new Map(list.map((e) => [uniNo(people.get(e.student_id)), e]));
  const changes = [];
  rows.slice(at + 1).forEach((r, n) => {
    const digits = String(r[noCol] ?? '').replace(/\D/g, '');
    if (!digits) return;
    const e = byNo.get(digits.slice(-11));
    if (!e) { problems.push(`السطر ${at + n + 2}: الرقم ${digits} ليس من طلاب هذه القائمة.`); return; }
    const values = {};
    cols.filter((x) => x.i >= 0).forEach(({ c, i }) => {
      const raw = String(r[i] ?? '').trim().replace(',', '.');
      if (raw === '') return;
      const v = Number(raw);
      if (!Number.isFinite(v) || v < 0 || v > c.max) problems.push(`السطر ${at + n + 2}: «${c.label}» = ${raw} خارج الحد (0–${c.max}).`);
      else values[c.id] = v;
    });
    changes.push({ e, values });
  });
  return { changes, problems, matched: changes.length };
}

/** The preview of an upload: what changes per student, and every problem found. */
export function previewHtml(res, people, comps, current) {
  const name = new Map(comps.map((c) => [c.id, c.label]));
  const diff = res.changes.map(({ e, values }) => {
    const d = Object.entries(values).filter(([cid, v]) => current(e, cid) !== v)
      .map(([cid, v]) => `${esc(name.get(cid))}: ${esc(current(e, cid) ?? '—')} ← <b>${esc(v)}</b>`);
    return d.length ? `<tr><td>${esc(people.get(e.student_id)?.full_name || '')}</td><td>${d.join('<br>')}</td></tr>` : '';
  }).filter(Boolean);
  return `<div class="card notice mt-2"><h3>معاينة الملف</h3>
    <p class="small">طلاب في الملف: ${res.matched} · تغييرات: ${diff.length} · مشكلات: ${res.problems.length}</p>
    ${res.problems.length ? `<ul class="small bad">${res.problems.slice(0, 30).map((p) => `<li>${esc(p)}</li>`).join('')}</ul>` : ''}
    ${diff.length ? table(['الطالب', 'التغيير'], diff) : '<p class="muted small">لا تغييرات.</p>'}
    <div class="row start mt-1">${diff.length ? '<button id="gsApply">اعتماد القيم في الكشف</button>' : ''}
      <button class="ghost" id="gsDrop">إلغاء</button></div>
    <p class="small muted">الاعتماد يضع القيم في الكشف فقط؛ تُحفظ عند «حفظ الدرجات». القيم الخاطئة لا تُعتمد.</p></div>`;
}
