// Platform owner: the institution card handed to an institution — its number, link and details, printed or sent by WhatsApp.
import { institutionCardData, institutionAdmins } from '../../data/platform.js';
import { subscriptionOf, planByCode } from '../../data/billing.js';
import { $, esc } from '../../core/dom.js';
import { TYPE_NAMES, GOV_NAMES, OWNERSHIP, SUB_STATUS } from '../../core/labels.js';
import { STUDY_SYSTEMS } from '../../core/academic.js';
import { institutionLink } from '../../core/tenant.js';
import { state } from '../../core/state.js';
import { errText, fmtDate, printButton } from '../../core/ui.js';
import { navigate } from '../../app/router.js';

let shareText = '';

/** The 9-digit university number of an account of this institution (older numbers stay whole). */
const uniOf = (uid, number) => (String(uid).startsWith(number) ? String(uid).slice(7) : String(uid).trim());

const until = (sub) => (sub.ends_on ? ` حتى ${esc(sub.ends_on)}` : '');

function facts(i, sub, plan, admins) {
  const n = String(i.number || '').trim();
  return [
    ['رقم المؤسسة', `<b class="id">${esc(n || 'غير مفعّل')}</b>`],
    ['النوع', `${esc(TYPE_NAMES[i.type] || i.type)} · ${OWNERSHIP[i.ownership] || ''}`],
    ['المحافظة', esc(GOV_NAMES[i.gov] || i.gov)],
    ['النظام الدراسي', STUDY_SYSTEMS[i.study_system] || '—'],
    ['الاشتراك', sub ? `${esc(plan?.name || sub.plan_code)} · ${SUB_STATUS[sub.status] || esc(sub.status)}${until(sub)}` : '—'],
    ['تاريخ التفعيل', esc(fmtDate(i.activated_at))],
    ['رابط الدخول', n ? `<b class="id">${esc(institutionLink(i))}</b>` : '—'],
    ...admins.map((a) => ['مسؤول المؤسسة', `${esc(a.full_name)} · الرقم الجامعي <b class="id">${esc(uniOf(a.uid, n))}</b>`]),
    i.contact_name && ['جهة الاتصال', `${esc(i.contact_name)} ${i.contact_phone ? `· <span class="id">${esc(i.contact_phone)}</span>` : ''}`],
  ].filter(Boolean);
}

const text = (i, rows) => [`بطاقة المؤسسة: ${i.name}`, ...rows.map(([k, v]) => `${k}: ${v.replace(/<[^>]+>/g, '')}`),
  'يدخل كل منتسبي المؤسسة من رابط الدخول أعلاه بأرقامهم الجامعية (9 أرقام).'].join('\n');

export async function view() {
  const code = state.param;
  const [{ data: i, error }, { data: sub }, { data: admins }] = await Promise.all([
    institutionCardData(code), subscriptionOf(code), institutionAdmins(code)]);
  if (error || !i) return errText(error || { message: 'اختر مؤسسة من صفحة أرقام المؤسسات.' });
  const { data: plan } = sub ? await planByCode(sub.plan_code) : { data: null };
  const rows = facts(i, sub, plan, admins || []);
  shareText = text(i, rows);
  document.getElementById('pageTitle').textContent = `بطاقة ${i.name}`;
  return `<div class="row no-print"><button class="ghost" id="backNumbers">أرقام المؤسسات</button>
      <span>${printButton('طباعة البطاقة')}
      <a class="button" id="waShare" target="_blank" rel="noopener" href="https://wa.me/?text=${encodeURIComponent(shareText)}">إرسال عبر واتساب</a>
      <button class="ghost" id="copyCard">نسخ النص</button></span></div>
    <div class="inst-card mt-2"><div class="inst-card-head"><span class="small">بطاقة مؤسسة تعليمية</span>
      <h2>${esc(i.name)}</h2><div class="inst-card-number id">${esc(String(i.number || '').trim())}</div></div>
      <dl>${rows.map(([k, v]) => `<dt>${k}</dt><dd>${v}</dd>`).join('')}</dl>
      <p class="small muted">يدخل المسؤول والكادر والطلاب من رابط الدخول بأرقامهم الجامعية. كلمات المرور لا تُطبع في البطاقة.</p></div>`;
}

export function bind() {
  if ($('backNumbers')) $('backNumbers').onclick = () => navigate('instnumbers');
  if ($('copyCard')) {
    $('copyCard').onclick = async () => {
      try { await navigator.clipboard.writeText(shareText); $('copyCard').textContent = 'تم النسخ'; } catch { /* clipboard blocked */ }
    };
  }
}
