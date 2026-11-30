// Platform owner: a printable invoice / receipt for one recorded payment (print or save as PDF from the browser).
import { paymentById } from '../../data/billing.js';
import { overview, settings } from '../../data/platform.js';
import { $, esc } from '../../core/dom.js';
import { brand } from '../../core/brand.js';
import { PAYMENT_METHODS, GOV_NAMES } from '../../core/labels.js';
import { state } from '../../core/state.js';
import { errText, fmtDate, printButton } from '../../core/ui.js';
import { navigate } from '../../app/router.js';
import { money } from './payment-parts.js';

const from = (s) => `<div><h3>${esc(brand.fullName || brand.name)}</h3>
  <span class="small muted">${esc(s.support_email || '')} ${esc(s.support_phone || '')}</span></div>`;
const to = (i, code) => `<p><b>إلى:</b> ${esc(i.name || code)} <span class="id small">(${esc(code)})</span><br>
  <span class="small muted">${esc(GOV_NAMES[i.gov] || '')} ${i.contact_name ? `· ${esc(i.contact_name)}` : ''}
  ${i.contact_email ? `· ${esc(i.contact_email)}` : ''}</span></p>`;
const method = (p) => `${PAYMENT_METHODS[p.method] || esc(p.method)}${p.reference ? `<br><span class="id small">${esc(p.reference)}</span>` : ''}`;
const item = (p, i) => `اشتراك المنصة${i.plan_name ? ` — خطة ${esc(i.plan_name)}` : ''}`
  + `${p.notes ? `<br><span class="small muted">${esc(p.notes)}</span>` : ''}`;

export async function view() {
  const [{ data: p, error }, { data: inst }, s] = await Promise.all([paymentById(state.param), overview(), settings()]);
  if (error || !p) return `${errText(error || { message: 'الدفعة غير موجودة.' })}<button id="backPays">المدفوعات</button>`;
  const i = (inst || []).find((x) => x.code === p.institution_code) || {};
  const number = `${String(p.paid_on).replace(/-/g, '')}-${p.id.slice(0, 6).toUpperCase()}`;
  return `<div class="row no-print"><button class="ghost" id="backPays">المدفوعات</button>${printButton('طباعة / حفظ PDF')}</div>
    <div class="card invoice mt-2">
      <div class="row">${from(s)}
        <div><h3>إيصال دفع</h3><span class="small id">رقم ${esc(number)}</span></div></div>
      <hr>
      ${to(i, p.institution_code)}
      <table><tr><th>البيان</th><th>التاريخ</th><th>الطريقة</th><th>المبلغ</th></tr>
        <tr><td>${item(p, i)}</td>
          <td class="id">${esc(fmtDate(p.paid_on))}</td><td>${method(p)}</td>
          <td><b>${money(p.amount_iqd)}</b></td></tr></table>
      ${p.voided_at ? `<p class="bad"><b>ملغاة:</b> ${esc(p.void_reason)}</p>` : '<p class="ok"><b>مدفوعة</b></p>'}
      <p class="small muted">صدر في ${esc(fmtDate(new Date()))}.</p></div>`;
}

export const bind = () => { $('backPays').onclick = () => navigate('payments'); };
