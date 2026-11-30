// The record numbers of a person — the profile shows one's own; the office pages show a member's (docs/sis/07).
import { personRecords, recordReasons } from '../../data/people.js';
import { esc } from '../../core/dom.js';
import { RECORD_CATEGORY, RECORD_STATUS, RECORD_TONE } from '../../core/labels.js';
import { fmtId } from '../../core/ids.js';
import { table, fmtDate } from '../../core/ui.js';

/** A card listing every record number of the person: number, category, state, issue reason and date. */
export async function recordsCard(personId, title = 'أرقامي في المؤسسة') {
  const [{ data }, { data: reasons }] = await Promise.all([personRecords(personId), recordReasons()]);
  const why = Object.fromEntries((reasons || []).map((r) => [r.code, r.name_ar]));
  if (!data?.length) return '';
  const rows = data.map((r) => `<tr><td><b class="id">${esc(fmtId(String(r.full_number).trim()))}</b></td>
    <td>${RECORD_CATEGORY[r.category] || esc(r.category)}</td>
    <td><span class="pill ${RECORD_TONE[r.status]}">${RECORD_STATUS[r.status] || esc(r.status)}</span></td>
    <td class="small">${esc(why[r.issue_reason] || r.issue_reason)}${r.end_reason ? `<br>${esc(why[r.end_reason] || r.end_reason)}` : ''}
      ${r.cancel_reason ? `<br>${esc(why[r.cancel_reason] || r.cancel_reason)}` : ''}</td>
    <td class="id small">${esc(fmtDate(r.issued_at))}</td></tr>`);
  return `<div class="card"><h3>${title}</h3>
    <p class="small muted">كل سجل له رقمه الثابت. يدخل الشخص من رابط مؤسسته بأي رقم سجل نشط له.</p>
    ${table(['الرقم', 'الفئة', 'الحالة', 'السبب', 'تاريخ الإصدار'], rows)}</div>`;
}
