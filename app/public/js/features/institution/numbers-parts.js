// Building blocks of the institution's numbers screen: capacity, the issued-numbers table and the new-record form.
import { esc } from '../../core/dom.js';
import { RECORD_CATEGORY, RECORD_STATUS, RECORD_TONE, SHIFTS, DEGREES } from '../../core/labels.js';
import { fmtId } from '../../core/ids.js';
import { table, options, fmtDate } from '../../core/ui.js';

const pct = (x) => `${(Number(x) * 100).toFixed(1)}%`;
const tone = (x) => (x >= 0.9 ? 'bad' : x >= 0.7 ? 'warn' : 'ok');

/** Used share of each (year, category) sequence, with the 70 % and 90 % warnings. */
export function capacityCard(rows) {
  const body = rows.map((c) => `<tr><td class="id">${esc(c.issue_year)}</td><td>${RECORD_CATEGORY[c.category] || esc(c.category)}</td>
    <td class="id">${Number(c.last_seq).toLocaleString('en-US')} / 99,999</td>
    <td><span class="pill ${tone(c.used)}">${pct(c.used)}</span></td></tr>`);
  const warn = rows.filter((c) => c.used >= 0.7);
  return `<div class="card"><h3>سعة التسلسل</h3>
    ${warn.length ? `<p class="bad small">تنبيه: ${warn.length} تسلسل تجاوز 70% من سعته.</p>` : ''}
    <p class="small muted">لكل سنة إصدار ولكل فئة 99,999 رقماً. يظهر تنبيه عند 70% و90%.</p>
    ${table(['سنة الإصدار', 'الفئة', 'المستخدم', 'النسبة'], body)}</div>`;
}

/** One issued number with its actions (cancel: the institution admin only, decision D12). */
export function recordRow(r, why, isAdmin, cancelReasons) {
  const active = ['active', 'suspended'].includes(r.status);
  const cancel = isAdmin && active ? `<select data-cancelwhy="${r.id}">${options(cancelReasons)}</select>
    <button class="ghost mt-1" data-cancelrec="${r.id}">إلغاء الرقم</button>` : '';
  return `<tr><td><b class="id">${esc(fmtId(String(r.full_number).trim()))}</b><br>${esc(r.person?.full_name || '—')}</td>
    <td>${RECORD_CATEGORY[r.category] || esc(r.category)}</td>
    <td><span class="pill ${RECORD_TONE[r.status]}">${RECORD_STATUS[r.status]}</span>
      ${r.cancel_reason ? `<br><span class="small">${esc(why[r.cancel_reason] || r.cancel_reason)}</span>` : ''}</td>
    <td class="small">${esc(why[r.issue_reason] || r.issue_reason)}${r.previous_record_id ? '<br><span class="muted">مرتبط بسجل سابق</span>' : ''}</td>
    <td class="id small">${esc(fmtDate(r.issued_at))}</td>
    <td><button class="ghost" data-openfile="${r.person_id}" data-category="${r.category}">الملف</button>
      ${cancel}<button class="ghost mt-1" data-newrec="${r.id}" data-person="${r.person_id}">سجل جديد لهذا الشخص</button></td></tr>`;
}

/** Form for a new record of an existing person: readmission, a separate program, an appointment, ... */
export const newRecordForm = (r, issueReasons, units) => `<div class="card notice" id="newRecCard">
  <h3>سجل جديد: ${esc(r.person?.full_name || '')}</h3>
  <p class="small muted">السجل السابق <b class="id">${esc(fmtId(String(r.full_number).trim()))}</b> يبقى محفوظاً ومرتبطاً بالجديد.
    العودة بعد ترك أو فصل أو ترقين قيد تكون دائماً برقم جديد (القرار D14).</p>
  <div class="grid form">
    <div><label for="nrCat">الفئة</label><select id="nrCat">${options(RECORD_CATEGORY, '1')}</select></div>
    <div><label for="nrWhy">سبب الإصدار</label><select id="nrWhy">${options(issueReasons)}</select></div>
    <div><label for="nrUnit">الوحدة</label><select id="nrUnit">${options(units)}</select></div>
    <div><label for="nrStage">المرحلة</label><input id="nrStage" type="number" min="1" max="7" value="1"></div>
    <div><label for="nrShift">الدراسة</label><select id="nrShift">${options(SHIFTS, 'morning')}</select></div>
    <div><label for="nrDegree">الشهادة</label><select id="nrDegree">${options(DEGREES, 'bachelor')}</select></div>
    <div><label for="nrJob">المسمى الوظيفي (للموظفين)</label><input id="nrJob" maxlength="120"></div></div>
  <button class="mt-2" id="nrSave" data-person="${r.person_id}" data-previous="${r.id}">إصدار الرقم</button>
  <button class="ghost mt-2" id="nrCancel">إغلاق</button><p id="nrMsg" class="small"></p></div>`;
