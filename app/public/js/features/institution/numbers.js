// Institution admin, registration office and HR: record numbers by the standard (docs/sis/07) — sequence capacity,
// every issued number with its state, cancelling (admin only, never reused) and new records for an existing person.
import { capacity, issuedRecords, cancelRecord } from '../../data/records.js';
import { recordReasons } from '../../data/people.js';
import { faculties } from '../../data/structure.js';
import { issueForPerson } from '../../data/members.js';
import { $, onData, field } from '../../core/dom.js';
import { officeInst, isAdmin } from '../../core/state.js';
import { table, errText } from '../../core/ui.js';
import { render, navigate } from '../../app/router.js';
import { showAccount } from './person-parts.js';
import { capacityCard, recordRow, newRecordForm } from './numbers-parts.js';

let query = '';
let ctx = null;   // { rows, why, issue, units }

export async function view() {
  const code = officeInst();
  const [{ data: cap }, { data: rows, error }, { data: reasons }, { data: facs }] = await Promise.all([
    capacity(code), issuedRecords(code, query), recordReasons(), faculties(code)]);
  if (error) return errText(error);
  const byKind = (k) => Object.fromEntries((reasons || []).filter((r) => r.kind === k).map((r) => [r.code, r.name_ar]));
  ctx = { rows, why: Object.fromEntries((reasons || []).map((r) => [r.code, r.name_ar])), issue: byKind('issue'),
    units: { '00': '00 — رئاسة المؤسسة', ...Object.fromEntries((facs || []).map((f) => [f.code, `${f.code} — ${f.name}`])) } };
  const cancelReasons = byKind('cancel');
  return `<div id="accountResult"></div><div id="newRecSlot"></div>${capacityCard(cap || [])}
    <div class="card"><div class="row"><h3>الأرقام الصادرة</h3><span class="small muted">${rows.length}</span></div>
      <label for="recSearch">بحث بالرقم أو الاسم</label><input id="recSearch" type="search" value="${query.replace(/"/g, '')}">
      <p id="recMsg" class="small"></p>
      ${table(['الرقم والاسم', 'الفئة', 'الحالة', 'سبب الإصدار', 'التاريخ', ''],
        rows.map((r) => recordRow(r, ctx.why, isAdmin(), cancelReasons)))}</div>`;
}

export function bind() {
  $('recSearch').onchange = () => { query = $('recSearch').value; render(); };
  onData('openfile', (person, btn) => navigate(btn.dataset.category === '1' ? 'student' : 'employee', person));
  onData('cancelrec', async (id, btn) => {
    if (!btn.dataset.armed) { btn.dataset.armed = '1'; btn.textContent = 'تأكيد الإلغاء'; btn.className = 'danger mt-1'; return; }
    const { error } = await cancelRecord(id, field('cancelwhy', id).value);
    if (error) $('recMsg').innerHTML = errText(error); else render();
  });
  onData('newrec', (id) => {
    $('newRecSlot').innerHTML = newRecordForm(ctx.rows.find((r) => r.id === id), ctx.issue, ctx.units);
    $('nrCancel').onclick = () => { $('newRecSlot').innerHTML = ''; };
    $('nrSave').onclick = async () => {
      const { data, error } = await issueForPerson(officeInst(), {
        person_id: $('nrSave').dataset.person, previous_record: $('nrSave').dataset.previous, category: Number($('nrCat').value),
        reason: $('nrWhy').value, unit: $('nrUnit').value, stage: Number($('nrStage').value), shift: $('nrShift').value,
        degree: $('nrDegree').value, job_title: $('nrJob').value.trim() || null,
      });
      if (error) { $('nrMsg').innerHTML = errText(error); return; }
      await render();
      showAccount({ ...data, uid: data.full_number }, 'صدر رقم سجل جديد');
    };
    window.scrollTo(0, 0);
  });
}
