// Student: expected average (المعدل المتوقع) — enter the score you expect in each current course and see
// the term and cumulative result, following the study system (percentage average, or GPA out of 4).
import { studentOverview } from '../../data/study.js';
import { $, esc, qsa } from '../../core/dom.js';
import { state } from '../../core/state.js';
import { table } from '../../core/ui.js';
import { weightedAverage, gpa, pct, rating } from '../../core/academic.js';
import { studySystem } from './parts.js';

let ctx = null;   // { system, done: [{score, credits}], current: [course] }

const result = (rows) => (ctx.system === 'credit'
  ? (gpa(rows) === null ? '—' : `${gpa(rows).toFixed(2)} من 4`)
  : (weightedAverage(rows) === null ? '—' : `${pct(weightedAverage(rows))} · ${rating(weightedAverage(rows))}`));

export async function view() {
  const [o, { system }] = await Promise.all([studentOverview(state.me.person.id), studySystem()]);
  const graded = new Set(o.grades.filter((g) => g.score !== null).map((g) => `${g.course_id}|${g.semester}`));
  const current = o.enrollments.filter((e) => !graded.has(`${e.course_id}|${e.semester}`)).map((e) => o.courses.get(e.course_id)).filter(Boolean);
  const done = o.grades.filter((g) => g.score !== null).map((g) => ({ score: g.score, credits: o.courses.get(g.course_id)?.credits ?? 1 }));
  ctx = { system, done, current };
  if (!current.length) return '<div class="card"><p class="muted">لا توجد مقررات حالية بلا علامة لاحتساب معدلها المتوقع.</p></div>';
  const rows = current.map((c) => `<tr><td>${esc(c.name)}</td><td>${esc(c.credits)}</td>
    <td><input data-expect="${c.id}" type="number" min="0" max="100" inputmode="numeric" class="w-m" placeholder="0–100"></td></tr>`);
  return `<div class="card"><h3>المعدل المتوقع</h3>
      <p class="small muted">اكتب العلامة التي تتوقعها في كل مقرر، ثم اضغط «احتساب». لا يُحفظ شيء؛ الحساب على جهازك فقط.</p>
      ${table(['المقرر', 'الوحدات', 'العلامة المتوقعة'], rows)}
      <button class="mt-2" id="expCalc">احتساب</button></div>
    <div class="card" id="expResult" hidden></div>`;
}

export function bind() {
  if (!$('expCalc')) return;
  $('expCalc').onclick = () => {
    const expected = qsa('[data-expect]').filter((i) => i.value !== '').map((i) => ({
      score: Math.max(0, Math.min(100, Number(i.value))),
      credits: ctx.current.find((c) => c.id === i.dataset.expect)?.credits ?? 1,
    }));
    $('expResult').hidden = false;
    $('expResult').innerHTML = `<h3>النتيجة المتوقعة</h3>
      <p>معدل هذه المقررات: <b>${result(expected)}</b></p>
      <p>المعدل التراكمي المتوقع: <b>${result([...ctx.done, ...expected])}</b></p>
      <p class="small muted">المعدل التراكمي الحالي: ${result(ctx.done)}</p>`;
  };
}
