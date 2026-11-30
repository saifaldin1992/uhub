// Dean / head of department home: the faculty or department at a glance and what needs attention.
import { leaderCourses, leaderStudents, leaderTeachers } from '../../data/leader.js';
import { $, esc, onData } from '../../core/dom.js';
import { state } from '../../core/state.js';
import { errText, printButton } from '../../core/ui.js';
import { pct, rating } from '../../core/academic.js';
import { navigate, render } from '../../app/router.js';
import { stat } from '../student/parts.js';
import { barChart } from '../../core/chart.js';
import { scope, scopeHeader, atRisk } from './parts.js';

/** How many students fall in each grading band (by their average). */
function distribution(students) {
  const bands = [['امتياز', 90, 'green'], ['جيد جداً', 80, 'green'], ['جيد', 70, 'blue'], ['متوسط', 60, 'blue'], ['مقبول', 50, 'orange'], ['راسب', 0, 'red']];
  const graded = students.filter((s) => s.avg_score !== null);
  const counts = bands.map(([label, min, tone], i) => ({ label, tone, value: graded.filter((s) => Number(s.avg_score) >= min
    && (i === 0 || Number(s.avg_score) < bands[i - 1][1])).length }));
  return `<div class="card"><h3>توزيع الطلاب حسب المعدل</h3>${barChart(counts)}</div>`;
}

function attention(courses, students) {
  const items = [];
  for (const c of courses) {
    if (!c.teacher_id) items.push(`المقرر <b>${esc(c.name)}</b> بلا مدرّس.`);
    const unpublished = Number(c.students) - Number(c.published);
    if (Number(c.students) && unpublished > 0) items.push(`<b>${esc(c.name)}</b>: ${unpublished} علامة غير منشورة.`);
    if (Number(c.failing)) items.push(`<b>${esc(c.name)}</b>: ${c.failing} طالب دون 50.`);
  }
  const risky = students.filter(atRisk).length;
  if (risky) items.push(`<span data-go="leadstudents" role="button">${risky} طالب يحتاج متابعة (رسوب أو غياب مرتفع).</span>`);
  const list = items.map((i) => `<li class="small">${i}</li>`).join('');
  return items.length ? `<div class="card notice"><h3>يحتاج متابعتك</h3><ul class="bullets">${list}</ul></div>`
    : '<div class="card"><p class="ok">لا توجد ملاحظات تحتاج متابعة حالياً.</p></div>';
}

export async function view() {
  const s = scope();
  const [{ data: courses, error }, { data: students }, { data: teachers }] = await Promise.all([
    leaderCourses(s), leaderStudents(s), leaderTeachers(s),
  ]);
  if (error) return errText(error);
  const graded = (courses || []).filter((c) => c.avg_score !== null);
  const avg = graded.length ? graded.reduce((a, c) => a + Number(c.avg_score), 0) / graded.length : null;
  return `${scopeHeader(s)}
    <div class="grid">${stat((students || []).length, 'الطلاب', '', 'leadstudents')}${stat((teachers || []).length, 'المدرّسون', '', 'leadteachers')}
      ${stat((courses || []).length, 'المقررات', '', 'leadcourses')}
      ${stat(avg === null ? '—' : pct(avg), avg === null ? 'المعدل العام' : `المعدل العام · ${rating(avg)}`)}
      ${stat((students || []).filter(atRisk).length, 'طلاب يحتاجون متابعة', (students || []).some(atRisk) ? 'warn' : 'ok', 'leadstudents')}</div>
    ${distribution(students || [])}${attention(courses || [], students || [])}<div class="center">${printButton('طباعة تقرير الكلية')}</div>`;
}

export function bind() {
  onData('go', (v) => navigate(v));
  if ($('leadPick')) $('leadPick').onchange = () => { state.lead = Number($('leadPick').value); state.openGroup = null; render(); };
}
