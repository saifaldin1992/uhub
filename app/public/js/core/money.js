// Tuition arithmetic shared by the student and office screens. Pure functions, no data access.
import { today } from './ui.js';

export const money = (n) => `${Number(n || 0).toLocaleString('en-US')} د.ع`;
export const FEE_SIGN = { fee: 1, refund: 1, discount: -1, payment: -1 };

/** { charged, credited, balance, overdue } — overdue = instalments due by today not yet covered. */
export function feeTotals(rows) {
  const sum = (f) => rows.filter(f).reduce((a, r) => a + Number(r.amount_iqd), 0);
  const charged = sum((r) => FEE_SIGN[r.kind] > 0);
  const credited = sum((r) => FEE_SIGN[r.kind] < 0);
  const dueByToday = sum((r) => r.kind === 'fee' && (!r.due_on || r.due_on <= today())) + sum((r) => r.kind === 'refund');
  return { charged, credited, balance: charged - credited, overdue: Math.max(0, dueByToday - credited) };
}

