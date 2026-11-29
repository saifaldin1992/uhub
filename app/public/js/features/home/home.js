// Home: identity card, restriction notice, the admin's subscription, and platform notices.
import { sb } from '../../core/config.js';
import { esc } from '../../core/dom.js';
import { fmtId } from '../../core/ids.js';
import { CAP_NAMES, SUB_STATUS } from '../../core/labels.js';
import { state, adminOf, roleName } from '../../core/state.js';
import { fmtDate, daysUntil } from '../../core/ui.js';

function restrictionBanner() {
  const r = state.me.restriction;
  if (r?.level !== 'limited') return '';
  const denied = (r.denied || []).map((c) => CAP_NAMES[c] || esc(c)).join('، ');
  return `<div class="card notice"><b>${esc(r.message)}</b><p class="small">الخدمات المقيّدة: ${denied}</p></div>`;
}

async function subscriptionCard() {
  const code = adminOf()[0];
  if (!code) return '';
  const { data: sub } = await sb.from('subscriptions').select('plan_code,status,starts_on,ends_on')
    .eq('institution_code', code).maybeSingle();
  if (!sub) return '';
  const { data: plan } = await sb.from('plans').select('name,max_students,max_teachers').eq('code', sub.plan_code).maybeSingle();
  const left = daysUntil(sub.ends_on);
  const warn = left !== null && left <= 14 ? `<b class="bad"> — ${left < 0 ? 'منتهي' : `ينتهي خلال ${left} يوم`}</b>` : '';
  const until = sub.ends_on ? ` إلى <span class="id">${esc(sub.ends_on)}</span>` : '';
  return `<div class="card"><h3>اشتراك مؤسستك</h3>
    <p>الخطة: <b>${esc(plan?.name || sub.plan_code)}</b> — ${SUB_STATUS[sub.status] || esc(sub.status)}</p>
    <p class="small">من <span class="id">${esc(sub.starts_on)}</span>${until}${warn}</p>
    <p class="small muted">الحد الأقصى: ${plan?.max_students ?? 'غير محدود'} طالب، ${plan?.max_teachers ?? 'غير محدود'} مدرّس.</p></div>`;
}

async function noticeCards() {
  const { data } = await sb.from('platform_notices').select('title,body,created_at')
    .order('created_at', { ascending: false }).limit(5);
  return (data || []).map((n) => `<div class="card notice"><b>${esc(n.title)}</b>
    <p class="small pre">${esc(n.body)}</p><span class="small muted id">${esc(fmtDate(n.created_at))}</span></div>`).join('');
}

export async function view() {
  const { person, uid } = state.me;
  const [sub, notices] = await Promise.all([subscriptionCard(), noticeCards()]);
  const empty = sub || notices ? '' : '<div class="card"><p class="muted">اختر من القائمة الجانبية.</p></div>';
  return `${restrictionBanner()}<div class="card"><div class="row">
      <div><h3>${esc(person.full_name)}</h3><span class="muted small">${roleName()}</span></div>
      <span class="pill id">${fmtId(uid)}</span></div></div>${sub}${notices}${empty}`;
}
