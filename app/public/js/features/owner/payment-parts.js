// Payment form and payments table, shared by the payments screen and the institution details screen.
import { recordPayment, voidPayment } from '../../data/billing.js';
import { $, esc, field, onData } from '../../core/dom.js';
import { PAYMENT_METHODS } from '../../core/labels.js';
import { table, errText, options, today } from '../../core/ui.js';
import { render, navigate } from '../../app/router.js';

export const money = (n) => `${Number(n || 0).toLocaleString('en-US')} د.ع`;

/** Record-payment form. With `fixedCode` the institution is fixed; otherwise a select lists `institutions`. */
export function paymentForm(fixedCode, institutions = []) {
  const instField = fixedCode
    ? `<input type="hidden" id="payInst" value="${esc(fixedCode)}">`
    : `<div><label for="payInst">المؤسسة</label><select id="payInst">${institutions
      .map((i) => `<option value="${esc(i.code)}">${esc(i.code)} — ${esc(i.name)}</option>`).join('')}</select></div>`;
  return `<div class="card"><h3>تسجيل دفعة</h3>${fixedCode ? instField : ''}
    <div class="grid form">${fixedCode ? '' : instField}
      <div><label for="payAmount">المبلغ (د.ع)</label><input id="payAmount" type="number" min="1" inputmode="numeric"></div>
      <div><label for="payDate">تاريخ الدفع</label><input id="payDate" type="date" value="${today()}"></div>
      <div><label for="payMethod">الطريقة</label><select id="payMethod">${options(PAYMENT_METHODS)}</select></div>
      <div><label for="payRef">رقم المرجع أو الإيصال</label><input id="payRef" maxlength="120" dir="ltr"></div>
    </div>
    <label for="payNotes">ملاحظات</label><input id="payNotes" maxlength="500">
    <button class="mt-2" id="paySave">تسجيل الدفعة</button><p id="payMsg" class="small"></p></div>`;
}

export function bindPaymentForm() {
  $('paySave').onclick = async () => {
    const amount = Number($('payAmount').value);
    if (!(amount > 0)) { $('payMsg').innerHTML = '<span class="bad">أدخل مبلغاً صحيحاً.</span>'; return; }
    const { error } = await recordPayment({
      code: $('payInst').value, amount, paidOn: $('payDate').value || null, method: $('payMethod').value,
      reference: $('payRef').value, notes: $('payNotes').value,
    });
    if (error) $('payMsg').innerHTML = errText(error); else render();
  };
}

const invoiceBtn = (id) => `<br><button class="ghost mt-1" data-invoice="${id}">الفاتورة</button>`;

function paymentRow(p, names, withInstitution) {
  const voided = Boolean(p.voided_at);
  const state = voided
    ? `<span class="pill bad">ملغاة</span><br><span class="small muted">${esc(p.void_reason)}</span>`
    : `<input data-voidreason="${p.id}" placeholder="سبب الإلغاء"><button class="ghost mt-1" data-void="${p.id}">إلغاء الدفعة</button>`;
  const inst = withInstitution ? `<td><span class="id">${esc(p.institution_code)}</span><br>${esc(names.get(p.institution_code))}</td>` : '';
  return `<tr>${inst}<td class="id small">${esc(p.paid_on)}</td><td class="${voided ? 'muted' : ''}">${money(p.amount_iqd)}</td>
    <td class="small">${PAYMENT_METHODS[p.method] || esc(p.method)}<br><span class="id muted">${esc(p.reference || '')}</span></td>
    <td class="small">${esc(p.notes || '')}</td><td>${state}${voided ? '' : invoiceBtn(p.id)}</td></tr>`;
}

export function paymentsTable(rows, names = new Map(), withInstitution = false) {
  const heads = [...(withInstitution ? ['المؤسسة'] : []), 'التاريخ', 'المبلغ', 'الطريقة', 'ملاحظات', ''];
  return table(heads, rows.map((p) => paymentRow(p, names, withInstitution)));
}

export function bindVoid(msgId) {
  onData('invoice', (id) => navigate('invoice', id));
  onData('void', async (id) => {
    const { error } = await voidPayment(id, field('voidreason', id).value);
    if (error) $(msgId).innerHTML = errText(error); else render();
  });
}

/** Sum of valid (not voided) payments, optionally since a date (YYYY-MM-DD). */
export const totalPaid = (rows, since = '') => rows
  .filter((p) => !p.voided_at && p.paid_on >= since)
  .reduce((a, p) => a + Number(p.amount_iqd), 0);
