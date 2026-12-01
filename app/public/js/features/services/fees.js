// Student of a private (أهلية) institution: tuition instalments, discounts, payments and the balance.
// Payments are recorded by the institution's accounts office when the receipt is issued.
import { fees } from '../../data/services.js';
import { esc } from '../../core/dom.js';
import { FEE_KINDS } from '../../core/labels.js';
import { state } from '../../core/state.js';
import { table, errText, fmtDate, today, printButton } from '../../core/ui.js';
import { money, feeTotals, FEE_SIGN as sign } from '../../core/money.js';

const row = (r) => `<tr><td class="id small">${esc(fmtDate(r.on_date))}</td><td>${FEE_KINDS[r.kind] || esc(r.kind)}
    ${r.term ? `<br><span class="small muted">${esc(r.term)}</span>` : ''}</td>
  <td>${esc(r.description || '')}${r.reference ? `<br><span class="id small muted">${esc(r.reference)}</span>` : ''}</td>
  <td class="id small">${r.due_on ? esc(fmtDate(r.due_on)) : '—'}</td>
  <td class="${sign[r.kind] < 0 ? 'ok' : ''}">${sign[r.kind] < 0 ? '−' : ''}${money(r.amount_iqd)}</td></tr>`;

export async function view() {
  const { data, error } = await fees(state.me.person.id);
  if (error) return errText(error);
  const rows = data || [];
  const t = feeTotals(rows);
  const instalments = rows.filter((r) => r.kind === 'fee' && r.due_on && r.due_on >= today());
  if (!rows.length) {
    return `<div class="card"><h3>الأقساط الدراسية</h3><p class="muted">لا توجد أقساط مسجلة عليك.</p>
      <p class="small muted">تُسجَّل الأقساط لطلبة الدراسة الموازية والمسائية، ولطلبة المؤسسات الأهلية.</p></div>`;
  }
  return `<div class="grid">
      <div class="card stat"><div class="n">${money(t.charged)}</div><div class="l">مجموع الأقساط</div></div>
      <div class="card stat"><div class="n">${money(t.credited)}</div><div class="l">المسدد والتخفيضات</div></div>
      <div class="card stat ${t.balance > 0 ? 'warn' : ''}"><div class="n">${money(t.balance)}</div><div class="l">المتبقي بذمتك</div></div>
      <div class="card stat ${t.overdue > 0 ? 'bad' : ''}"><div class="n">${money(t.overdue)}</div><div class="l">متأخر السداد</div></div></div>
    ${instalments.length ? `<div class="card"><h3>الأقساط القادمة</h3><ul class="bullets">${instalments.map((r) =>
      `<li>${money(r.amount_iqd)} — تستحق في <span class="id">${esc(fmtDate(r.due_on))}</span></li>`).join('')}</ul></div>` : ''}
    <div class="card"><div class="row"><h3>السجل المالي</h3>${printButton('طباعة كشف الحساب')}</div>
      ${table(['التاريخ', 'الحركة', 'الوصف', 'الاستحقاق', 'المبلغ'], rows.slice().reverse().map(row))}
      <p class="small muted">يُسدَّد القسط في حسابات المؤسسة، وتُسجَّل الدفعة هنا عند إصدار الوصل.</p></div>`;
}
