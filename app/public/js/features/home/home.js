// Home: identity card, restriction notice, institution announcements, and platform notices.
import { subscriptionOf, planByCode } from '../../data/billing.js';
import { notices, settings } from '../../data/platform.js';
import { announcements } from '../../data/structure.js';
import { esc } from '../../core/dom.js';
import { fmtId } from '../../core/ids.js';
import { CAP_NAMES, SUB_STATUS, AUDIENCES } from '../../core/labels.js';
import { platformNotes } from '../auth/login.js';
import { state, adminOf, roleName } from '../../core/state.js';
import { fmtDate, daysUntil } from '../../core/ui.js';

export function restrictionBanner() {
  const r = state.me.restriction;
  if (r?.level !== 'limited') return '';
  const denied = (r.denied || []).map((c) => CAP_NAMES[c] || esc(c)).join('، ');
  return `<div class="card notice"><b>${esc(r.message)}</b><p class="small">الخدمات المقيّدة: ${denied}</p></div>`;
}

async function subscriptionCard() {
  const code = adminOf()[0];
  if (!code) return '';
  const { data: sub } = await subscriptionOf(code);
  if (!sub) return '';
  const { data: plan } = await planByCode(sub.plan_code);
  const left = daysUntil(sub.ends_on);
  const warn = left !== null && left <= 14 ? `<b class="bad"> — ${left < 0 ? 'منتهي' : `ينتهي خلال ${left} يوم`}</b>` : '';
  const until = sub.ends_on ? ` إلى <span class="id">${esc(sub.ends_on)}</span>` : '';
  return `<div class="card"><h3>اشتراك مؤسستك</h3>
    <p>الخطة: <b>${esc(plan?.name || sub.plan_code)}</b> — ${SUB_STATUS[sub.status] || esc(sub.status)}</p>
    <p class="small">من <span class="id">${esc(sub.starts_on)}</span>${until}${warn}</p>
    <p class="small muted">الحد الأقصى: ${plan?.max_students ?? 'غير محدود'} طالب، ${plan?.max_teachers ?? 'غير محدود'} مدرّس.</p></div>`;
}

export async function noticeCards() {
  const { data } = await notices(5, 'title,body,created_at');
  return (data || []).map((n) => `<div class="card notice"><b>${esc(n.title)}</b>
    <p class="small pre">${esc(n.body)}</p><span class="small muted id">${esc(fmtDate(n.created_at))}</span></div>`).join('');
}

/** Announcements from the person's own institution (row level security returns only those meant for them). */
export async function institutionAnnouncements() {
  const code = state.me.student?.institution_code || state.me.teacher?.institution_code;
  if (!code) return '';
  const { data } = await announcements(code, 10);
  if (!data?.length) return '';
  return `<div class="card"><h3>إعلانات المؤسسة</h3>${data.map((a) => `<div class="pop-item"><b>${esc(a.title)}</b>
    <p>${esc(a.body || '')}</p><span class="when">${esc(fmtDate(a.created_at))} · ${AUDIENCES[a.audience] || ''}</span></div>`).join('')}</div>`;
}

export async function view() {
  const { person, uid } = state.me;
  const [sub, noticesHtml, s, ann] = await Promise.all([subscriptionCard(), noticeCards(), settings(), institutionAnnouncements()]);
  const empty = sub || noticesHtml || ann ? '' : '<div class="card"><p class="muted">اختر من القائمة الجانبية.</p></div>';
  return `${platformNotes(s).maint}${restrictionBanner()}<div class="card"><div class="row">
      <div><h3>${esc(person.full_name)}</h3><span class="muted small">${roleName()}</span></div>
      <span class="pill id">${fmtId(uid)}</span></div></div>${ann}${sub}${noticesHtml}${empty}`;
}
