// Student: progress through the study plan (تحليل الخطة): passed, in progress and remaining courses, with completion.
import { planCourses, studentOverview } from '../../data/study.js';
import { esc } from '../../core/dom.js';
import { state } from '../../core/state.js';
import { table, errText, printButton } from '../../core/ui.js';
import { passed, rating, pct } from '../../core/academic.js';

const TABS = { passed: 'المواد المجتازة', current: 'قيد الدراسة', remaining: 'المواد المتبقية', failed: 'بحاجة إلى إعادة' };
const TONE = { passed: 'ok', current: 'warn', remaining: '', failed: 'bad' };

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

const group = (rows, st) => {
  const list = rows.filter((r) => r.st === st);
  return `<div class="card"><h3>${TABS[st]} <span class="pill ${TONE[st]}">${list.length}</span></h3>
    ${list.length ? table(['الرمز', 'المقرر', 'الوحدات', 'العلامة'], list.map((r) => `<tr><td class="id">${esc(r.code)}</td>
      <td>${esc(r.name)}</td><td>${esc(r.credits)}</td><td>${r.best === null ? '—' : `${esc(r.best)} · ${rating(r.best)}`}</td></tr>`))
    : '<p class="muted small">لا شيء.</p>'}</div>`;
};

export async function view() {
  const s = state.me.student;
  const [{ data: plan, error }, o] = await Promise.all([planCourses(s), studentOverview(state.me.person.id)]);
  if (error) return errText(error);
  if (!plan.length) return '<div class="card"><p class="muted">لم تُدخل مؤسستك مقررات خطتك الدراسية بعد.</p></div>';
  const rows = classify(plan, o);
  const credits = (st) => rows.filter((r) => st.includes(r.st)).reduce((a, r) => a + Number(r.credits || 0), 0);
  const total = credits(['passed', 'current', 'remaining', 'failed']);
  const done = credits(['passed']);
  const rate = total ? (done / total) * 100 : 0;
  return `<div class="card"><div class="row"><h3>تحليل الخطة الدراسية</h3>${printButton()}</div>
      <p>نسبة الإنجاز: <b>${pct(rate)}</b> · الوحدات المجتازة <b>${done}</b> من <b>${total}</b> · المتبقي <b>${total - done}</b></p>
      <div class="progress"><span style="width:${Math.min(100, rate).toFixed(1)}%"></span></div>
      <p class="small muted">الخطة = مقررات كليتك العامة ومقررات قسمك كما أدخلتها المؤسسة.</p></div>
    ${['current', 'failed', 'remaining', 'passed'].map((st) => group(rows, st)).join('')}`;
}
