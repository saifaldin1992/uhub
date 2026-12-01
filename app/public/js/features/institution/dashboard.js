// Institution admin dashboard: counts, plan usage, subscription, things to act on, latest activity.
import { summary } from '../../data/members.js';
import { institutionLog } from '../../data/structure.js';
import { subscriptionOf } from '../../data/billing.js';
import { notices } from '../../data/platform.js';
import { esc, onData } from '../../core/dom.js';
import { actionName, SUB_STATUS } from '../../core/labels.js';
import { adminOf } from '../../core/state.js';
import { table, errText, fmtDate, fmtDateTime, daysUntil } from '../../core/ui.js';
import { navigate } from '../../app/router.js';
import { mfaAdvice } from '../account/mfa.js';

const stat = (n, l, go = '') => `<div class="card stat" ${go ? `data-go="${go}" role="button" tabindex="0"` : ''}>
  <div class="n">${n}</div><div class="l">${l}</div></div>`;
const usage = (n, max) => (max ? `<span dir="ltr">${esc(n)}<span class="small muted"> / ${esc(max)}</span></span>` : esc(n));

async function subscriptionCard(code) {
  const { data: sub } = await subscriptionOf(code);
  if (!sub) return '<div class="card notice"><b>لا يوجد اشتراك لمؤسستك.</b> تواصل مع إدارة المنصة.</div>';
  const plan = sub.plan;   // the plan comes with the subscription, in the same request
  const left = daysUntil(sub.ends_on);
  const warn = left !== null && left <= 14 ? `<b class="bad"> — ${left < 0 ? 'منتهي' : `ينتهي خلال ${left} يوم`}</b>` : '';
  return `<div class="card"><h3>اشتراك مؤسستك</h3>
    <p>الخطة: <b>${esc(plan?.name || sub.plan_code)}</b> — ${SUB_STATUS[sub.status] || esc(sub.status)}${warn}</p>
    <p class="small muted">من <span class="id">${esc(sub.starts_on)}</span>${sub.ends_on ? ` إلى <span class="id">${esc(sub.ends_on)}</span>` : ''}</p></div>`;
}

function todo(s) {
  const items = [];
  if (Number(s.pending_appeals)) items.push(`<li data-go="appeals">${s.pending_appeals} اعتراض بانتظار قرارك</li>`);
  if (s.max_students && Number(s.students) >= s.max_students * 0.9) items.push('<li>عدد الطلاب قارب حد خطتك</li>');
  if (s.max_teachers && Number(s.teachers) >= s.max_teachers * 0.9) items.push('<li>عدد المدرّسين قارب حد خطتك</li>');
  if (!Number(s.faculties)) items.push('<li data-go="faculties">أضف كليات مؤسستك أولاً</li>');
  return items.length ? `<div class="card notice"><h3>يحتاج متابعتك</h3><ul class="bullets">${items.join('')}</ul></div>` : '';
}

export async function view() {
  const code = adminOf()[0];
  const [{ data: s, error }, sub, { data: log }, { data: platformNotices }, advice] = await Promise.all([
    summary(code), subscriptionCard(code), institutionLog(code, 8), notices(3, 'title,body,created_at'), mfaAdvice(),
  ]);
  if (error) return errText(error);
  const recent = (log || []).slice(0, 8).map((a) => `<tr><td class="id small">${esc(fmtDateTime(a.at))}</td>
    <td>${esc(actionName(a.action))}</td></tr>`);
  const fromPlatform = (platformNotices || []).map((n) => `<div class="card notice"><b>${esc(n.title)}</b>
    <p class="small pre">${esc(n.body)}</p><span class="small muted">${esc(fmtDate(n.created_at))}</span></div>`).join('');
  return `${advice}${todo(s)}<div class="grid">
      ${stat(usage(s.students, s.max_students), 'الطلاب', 'students')}${stat(s.active_students, 'طلاب مستمرون', 'students')}
      ${stat(usage(s.teachers, s.max_teachers), 'المدرّسون', 'teachers')}${stat(s.courses, 'المقررات', 'instcourses')}
      ${stat(s.faculties, 'الكليات', 'faculties')}${stat(s.restricted, 'حسابات مقيّدة', 'students')}</div>
    ${sub}${fromPlatform}
    <div class="card"><h3>آخر النشاطات</h3>${table(['الوقت', 'الحدث'], recent)}</div>`;
}

export const bind = () => onData('go', (view) => navigate(view));
