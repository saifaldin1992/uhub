// Dean / head of department home: the faculty or department at a glance and what needs attention.
import { leaderCourses, leaderStudents, leaderTeachers } from '../../data/leader.js';
import { $, esc, onData } from '../../core/dom.js';
import { state } from '../../core/state.js';
import { errText, printButton } from '../../core/ui.js';
import { pct, rating } from '../../core/academic.js';
import { navigate, render } from '../../app/router.js';
import { stat } from '../student/parts.js';
import { scope, scopeHeader, atRisk } from './parts.js';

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
    ${attention(courses || [], students || [])}<div class="center">${printButton('طباعة تقرير الكلية')}</div>`;
}

export function bind() {
  onData('go', (v) => navigate(v));
  if ($('leadPick')) $('leadPick').onchange = () => { state.lead = Number($('leadPick').value); state.openGroup = null; render(); };
}
