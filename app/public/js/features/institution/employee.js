// Institution admin and human resources: one person's employment file (docs/sis/06) — every employment record with its
// assignments; moving to another unit, a new job title, academic rank, position or contract keeps the number; leave,
// return and the end of service. A return after the end of service is a new appointment with a new number.
import { employmentRecords, staffChange, staffEvent } from '../../data/employment.js';
import { orgUnits } from '../../data/lifecycle.js';
import { recordReasons } from '../../data/people.js';
import { $, esc, onData } from '../../core/dom.js';
import { state, officeInst } from '../../core/state.js';
import { errText } from '../../core/ui.js';
import { render, navigate } from '../../app/router.js';
import { employeeCard } from './employee-parts.js';
import { identityCard, bindIdentity } from './identity-card.js';

const fields = (id) => ({ number: $(`dn-${id}`)?.value.trim(), date: $(`dd-${id}`)?.value, note: $(`dt-${id}`)?.value.trim() });
const report = (id) => ({ error }) => (error ? ($(`emMsg-${id}`).innerHTML = errText(error)) : render());

export async function view() {
  const [{ data, error }, { data: units }, { data: reasons }] = await Promise.all([
    employmentRecords(state.param), orgUnits(officeInst()), recordReasons()]);
  if (error || !data?.person) return `${errText(error || { message: 'اختر موظفاً من «إدارة الأرقام».' })}<button id="emBack">إدارة الأرقام</button>`;
  document.getElementById('pageTitle').textContent = data.person.full_name;
  const map = new Map((units || []).map((u) => [u.id, u]));
  const why = Object.fromEntries((reasons || []).map((r) => [r.code, r.name_ar]));
  const unitOpts = { '': '— بدون تغيير —', ...Object.fromEntries((units || []).filter((u) => u.kind !== 'department')
    .map((u) => [u.code, `${u.code} — ${u.name_ar}`])) };
  return `<div class="card"><h3>${esc(data.person.full_name)}</h3><p class="small muted">الملف الوظيفي: كل سجلات الشخص من الفئات 2 و3 و4.</p>
      <button class="ghost" id="emBack">إدارة الأرقام</button></div>
    ${await identityCard(state.param)}${data.records.length ? data.records.map((r) => employeeCard(r, map, why, unitOpts)).join('')
      : '<div class="card"><p class="muted">لا توجد سجلات وظيفية لهذا الشخص.</p></div>'}`;
}

export function bind() {
  $('emBack').onclick = () => navigate('recnumbers');
  bindIdentity();
  onData('schange', async (id) => report(id)(await staffChange(id, {
    unit: $(`cu-${id}`).value, job_title: $(`cj-${id}`).value.trim(), rank: $(`cr-${id}`).value,
    position: $(`cp-${id}`).value.trim(), contract: $(`cc-${id}`).value }, fields(id))));
  onData('sevent', async (id, btn) => {
    const event = btn.dataset.event || $(`se-${id}`).value;
    if (event !== 'ON_LEAVE' && event !== 'RESUMED' && !btn.dataset.armed) {
      btn.dataset.armed = '1'; btn.textContent = 'تأكيد إنهاء الخدمة'; btn.className = 'danger'; return;
    }
    report(id)(await staffEvent(id, event, fields(id)));
  });
}
