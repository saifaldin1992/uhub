// Registration office: the life of a student's records on the student page (docs/sis/06) — results, postponement and
// resumption, internal transfer, endings, and a return as a new admission with a new number (decision D14).
import { studentRecords, orgUnits, studentEvent, internalTransfer } from '../../data/lifecycle.js';
import { recordReasons } from '../../data/people.js';
import { issueForPerson } from '../../data/members.js';
import { $, onData } from '../../core/dom.js';
import { errText } from '../../core/ui.js';
import { render, navigate } from '../../app/router.js';
import { recordCard } from './lifecycle-parts.js';
import { showAccount } from './person-parts.js';

let ctx = null;   // { personId, code }

/** The cards of every student record of the person (newest first). */
export async function lifecycleCards(personId, code) {
  const [{ data: recs }, { data: units }, { data: reasons }] = await Promise.all([studentRecords(personId), orgUnits(code), recordReasons()]);
  if (!recs?.length) return '';
  ctx = { personId, code };
  const map = new Map((units || []).map((u) => [u.id, u]));
  const why = Object.fromEntries((reasons || []).map((r) => [r.code, r.name_ar]));
  const teaching = (units || []).filter((u) => u.legacy_faculty);
  const unitOpts = Object.fromEntries(teaching.map((u) => [u.code, `${u.code} — ${u.name_ar}`]));
  const deptOpts = { '': '— بدون قسم —', ...Object.fromEntries((units || []).filter((u) => u.kind === 'department')
    .map((d) => [d.id, `${map.get(d.parent_id)?.name_ar || ''} · ${d.name_ar}`])) };
  return `<h3 class="mt-2">السجلات الدراسية</h3>${recs.map((r) => recordCard(r, map, why, unitOpts, deptOpts)).join('')}`;
}

const fields = (id) => ({ number: $(`dn-${id}`)?.value.trim(), date: $(`dd-${id}`)?.value, note: $(`dt-${id}`)?.value.trim() });
const report = (id) => ({ error }) => (error ? ($(`lcMsg-${id}`).innerHTML = errText(error)) : render());

export function bindLifecycle() {
  if (!ctx) return;
  onData('step', async (id, btn) => {
    const event = btn.dataset.event || $(`ev-${id}`).value;
    report(id)(await studentEvent(id, event, fields(id)));
  });
  onData('transfer', async (id) => {
    report(id)(await internalTransfer(id, $(`tu-${id}`).value, $(`td-${id}`).value, $(`ts-${id}`).value, fields(id)));
  });
  onData('readmit', async (id, btn) => {
    const { data, error } = await issueForPerson(ctx.code, { person_id: ctx.personId, previous_record: id, category: 1,
      reason: btn.dataset.reason, unit: $('stFac')?.value || '00', stage: 1 });
    if (error) { $(`lcMsg-${id}`).innerHTML = errText(error); return; }
    // a new number is a new account (decision 11): open its file, where the earlier number shows as linked
    navigate('student', data.person_id);
    showAccount({ ...data, uid: data.full_number }, 'قبول جديد: صدر رقم جديد بحساب مستقل');
  });
}
