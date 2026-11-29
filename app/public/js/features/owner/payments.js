// Platform owner: all payments, revenue summary, record and void payments.
import { overview } from '../../data/platform.js';
import { payments } from '../../data/billing.js';
import { errText } from '../../core/ui.js';
import { paymentForm, bindPaymentForm, paymentsTable, bindVoid, totalPaid, money } from './payment-parts.js';

const stat = (n, l) => `<div class="card stat"><div class="n">${n}</div><div class="l">${l}</div></div>`;
const daysAgo = (n) => new Date(Date.now() - n * 86400000).toISOString().slice(0, 10);

export async function view() {
  const [{ data: inst, error }, { data: rows, error: payErr }] = await Promise.all([overview(), payments()]);
  if (error || payErr) return errText(error || payErr);
  const list = rows || [];
  const names = new Map((inst || []).map((i) => [i.code, i.name]));
  const yearStart = `${new Date().getFullYear()}-01-01`;
  return `<div class="grid">${stat(money(totalPaid(list, yearStart)), 'إيرادات هذه السنة')}
      ${stat(money(totalPaid(list, daysAgo(30))), 'آخر 30 يوماً')}
      ${stat(list.filter((p) => !p.voided_at).length, 'دفعات مسجّلة')}</div>
    ${paymentForm(null, inst || [])}
    <div class="card"><h3>سجل المدفوعات</h3>${paymentsTable(list, names, true)}<p id="paysMsg" class="small"></p></div>`;
}

export function bind() {
  bindPaymentForm();
  bindVoid('paysMsg');
}
