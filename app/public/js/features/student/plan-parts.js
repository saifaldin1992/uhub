// The study plan of a student, stage by stage (المرحلة الأولى … الأخيرة): every course of the plan with its state — passed,
// being studied, to be repeated, or still ahead — and the overall completion. Pure functions: data in, HTML out.
import { esc } from '../../core/dom.js';
import { table, printButton } from '../../core/ui.js';
import { passed, rating, pct } from '../../core/academic.js';

const STATE = { passed: ['مجتاز', 'ok'], current: ['قيد الدراسة', 'warn'], failed: ['بحاجة إلى إعادة', 'bad'], remaining: ['متبقٍ', ''] };
const ORDINAL = ['', 'الأولى', 'الثانية', 'الثالثة', 'الرابعة', 'الخامسة', 'السادسة', 'السابعة', 'الثامنة'];

function classify(plan, o) {
  return plan.map((c) => {
    const scores = o.grades.filter((g) => g.course_id === c.id && g.score !== null).map((g) => Number(g.score));
    const best = scores.length ? Math.max(...scores) : null;
    let st = 'remaining';
    if (best !== null && passed(best)) st = 'passed';
    else if (best !== null) st = 'failed';
    else if (o.enrollments.some((e) => e.course_id === c.id)) st = 'current';
    return { ...c, best, st };
  });
}

const credits = (rows) => rows.reduce((a, r) => a + Number(r.credits || 0), 0);

function stageCard(stage, rows, level) {
  const title = stage ? `المرحلة ${ORDINAL[stage] || stage}` : 'مقررات لم تُحدَّد مرحلتها';
  const mine = stage && Number(stage) === Number(level) ? ' <span class="pill warn">مرحلتك الحالية</span>' : '';
  const done = credits(rows.filter((r) => r.st === 'passed'));
  return `<div class="card"><h3>${title}${mine}</h3><p class="small muted">المجتاز ${done} من ${credits(rows)} وحدة</p>
    ${table(['الرمز', 'المقرر', 'الوحدات', 'الحالة', 'العلامة'], rows.map((r) => `<tr><td class="id">${esc(r.code)}</td><td>${esc(r.name)}</td>
      <td>${esc(r.credits)}</td><td><span class="pill ${STATE[r.st][1]}">${STATE[r.st][0]}</span></td>
      <td>${r.best === null ? '—' : `${esc(r.best)} · ${rating(r.best)}`}</td></tr>`))}</div>`;
}

/** The whole plan under the registered courses: a completion summary, then one card per stage. */
export function planSection(plan, o, level) {
  if (!plan.length) return '<div class="card"><h3>الخطة الدراسية</h3><p class="muted">لم تُدخل مؤسستك مقررات خطتك الدراسية بعد.</p></div>';
  const rows = classify(plan, o);
  const total = credits(rows);
  const done = credits(rows.filter((r) => r.st === 'passed'));
  const rate = total ? (done / total) * 100 : 0;
  const stages = [...new Set(rows.map((r) => r.stage || 0))].sort((a, b) => (a || 99) - (b || 99));
  return `<div class="card"><div class="row"><h3>الخطة الدراسية لكل المراحل</h3>${printButton()}</div>
      <p>نسبة الإنجاز: <b>${pct(rate)}</b> · الوحدات المجتازة <b>${done}</b> من <b>${total}</b> · المتبقي <b>${total - done}</b></p>
      <div class="progress"><span style="width:${Math.min(100, rate).toFixed(1)}%"></span></div>
      <p class="small muted">الخطة = مقررات كليتك العامة ومقررات قسمك كما أدخلتها المؤسسة، مرتبة حسب المرحلة.</p></div>
    ${stages.map((st) => stageCard(st, rows.filter((r) => (r.stage || 0) === st), level)).join('')}`;
}
