// Platform owner: one institution — details, status, subscription, admins, payments and history.
// Shows counts and the admin accounts only; people inside the institution stay private to it.
import { overview, institutionAdmins, institutionHistory } from '../../../data/platform.js';
import { plans, payments } from '../../../data/billing.js';
import { esc } from '../../../core/dom.js';
import { state } from '../../../core/state.js';
import { errText } from '../../../core/ui.js';
import { paymentForm, paymentsTable } from '../payment-parts.js';
import * as s from './sections.js';
import { bindActions } from './actions.js';

export async function view() {
  const code = state.param;
  if (!code) return '<div class="card"><p class="muted">اختر مؤسسة من قائمة المؤسسات.</p><button id="backToList">كل المؤسسات</button></div>';
  const [{ data: all, error }, { data: adminList }, { data: pays }, { data: planRows }, { data: log }] = await Promise.all([
    overview(), institutionAdmins(code), payments(code), plans('code,name,active'), institutionHistory(code),
  ]);
  if (error) return errText(error);
  const i = (all || []).find((r) => r.code === code);
  if (!i) return errText({ message: `المؤسسة ${esc(code)} غير موجودة.` });
  document.getElementById('pageTitle').textContent = i.name;
  return `<div id="adminResult"></div>${adminList?.length ? '' : s.nextStep(i)}${s.header(i)}${s.stats(i, pays || [])}
    <p id="instMsg" class="small"></p>
    ${s.details(i)}${s.status(i)}${s.subscription(i, planRows || [])}${s.admins(i, adminList || [])}
    ${paymentForm(code)}<div class="card"><h3>مدفوعات المؤسسة</h3>${paymentsTable(pays || [])}<p id="paysMsg" class="small"></p></div>
    ${s.history(log || [])}`;
}

export const bind = () => bindActions(state.param);
