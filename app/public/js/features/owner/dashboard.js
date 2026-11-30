// Platform owner dashboard: aggregate numbers only, never any person's data.
import { overview, pendingRequestCount } from '../../data/platform.js';
import { payments } from '../../data/billing.js';
import { esc, onData } from '../../core/dom.js';
import { navigate } from '../../app/router.js';
import { totalPaid, money } from './payment-parts.js';
import { insightsCard } from './insights.js';
import { mfaAdvice } from '../account/mfa.js';
import { GOV_NAMES, TYPE_NAMES, SUB_STATUS } from '../../core/labels.js';
import { table, errText, statusPill, daysUntil } from '../../core/ui.js';

const stat = (n, l) => `<div class="card stat"><div class="n">${n}</div><div class="l">${l}</div></div>`;
const usage = (n, max) => `${esc(n)}${max ? ` / ${esc(max)}` : ''}`;

/** Things the owner should act on: missing or ending subscriptions, limits, institutions without an admin. */
function alertsFor(r) {
  const name = `<b>${esc(r.name)}</b>`;
  const left = daysUntil(r.ends_on);
  const out = [];
  if (!r.plan_code) out.push(`${name}: بلا اشتراك.`);
  else if (left !== null && left < 0) out.push(`${name}: انتهى الاشتراك منذ ${-left} يوم.`);
  else if (left !== null && left <= 14) out.push(`${name}: ينتهي الاشتراك خلال ${left} يوم.`);
  if (r.sub_status === 'past_due') out.push(`${name}: دفعة متأخرة.`);
  if (r.max_students && Number(r.students) >= r.max_students * 0.9) {
    out.push(`${name}: الطلاب ${esc(r.students)} من ${esc(r.max_students)} (قارب الحد).`);
  }
  if (Number(r.admins) === 0) out.push(`${name}: بلا مسؤول.`);
  return out;
}

function institutionRow(r) {
  const plan = r.plan_name
    ? `${esc(r.plan_name)}<br><span class="small muted">${SUB_STATUS[r.sub_status] || ''}</span>`
    : '<span class="bad small">بلا اشتراك</span>';
  return `<tr><td class="id">${esc(r.code)}</td>
    <td>${esc(r.name)}<br><span class="small muted">${esc(TYPE_NAMES[r.type] || r.type)}</span></td>
    <td>${esc(GOV_NAMES[r.gov] || r.gov)}</td><td>${statusPill(r.status)}</td><td>${plan}</td>
    <td class="id small">${esc(r.ends_on || '—')}</td>
    <td>${usage(r.students, r.max_students)}</td><td>${usage(r.teachers, r.max_teachers)}</td><td>${esc(r.admins)}</td>
    <td><button class="ghost" data-open="${esc(r.code)}">التفاصيل</button></td></tr>`;
}

function statsGrids(rows, pending, revenue) {
  const sum = (k) => rows.reduce((a, r) => a + Number(r[k] || 0), 0);
  const by = (s) => rows.filter((r) => r.status === s).length;
  const activeSubs = rows.filter((r) => r.sub_status === 'active').length;
  return `<div class="grid">${stat(rows.length, 'المؤسسات')}${stat(by('active'), 'نشطة')}${stat(by('restricted'), 'مقيّدة')}
      ${stat(by('suspended'), 'معطّلة')}${stat(pending || 0, 'طلبات معلّقة')}</div>
    <div class="grid">${stat(sum('students'), 'إجمالي الطلاب')}${stat(sum('teachers'), 'إجمالي المدرّسين')}
      ${stat(sum('admins'), 'مسؤولو المؤسسات')}${stat(activeSubs, 'اشتراكات فعّالة')}${stat(money(revenue), 'إيرادات هذه السنة')}</div>`;
}

export async function view() {
  const [{ data, error }, pending, { data: pays }] = await Promise.all([overview(), pendingRequestCount(), payments()]);
  const revenue = totalPaid(pays || [], `${new Date().getFullYear()}-01-01`);
  if (error) return errText(error);
  const rows = data || [];
  const alerts = rows.flatMap(alertsFor);
  const pendingCard = pending
    ? `<div class="card notice"><b>لديك ${pending} طلب انضمام بانتظار قرارك.</b> افتح المؤسسات ← طلبات الانضمام.</div>` : '';
  const alertsCard = alerts.length
    ? `<div class="card notice"><h3>تنبيهات تحتاج متابعتك</h3><ul class="bullets">${alerts.map((a) => `<li class="small">${a}</li>`).join('')}</ul></div>`
    : '';
  const heads = ['الرمز', 'الاسم', 'المحافظة', 'الحالة', 'الخطة', 'ينتهي', 'طلاب', 'مدرّسون', 'مسؤولون', ''];
  return `${await mfaAdvice()}${pendingCard}${alertsCard}${statsGrids(rows, pending, revenue)}${insightsCard(rows, pays || [])}
    <div class="card"><h3>المؤسسات</h3>${table(heads, rows.map(institutionRow))}
    <p class="small muted">تعرض اللوحة أعداداً إجمالية فقط. بيانات الأشخاص تبقى لدى كل مؤسسة.</p></div>`;
}

export function bind() {
  onData('open', (code) => navigate('institution', code));
  onData('go', (v) => navigate(v));
}
