// Office side of one student's file: academic advisor, records (discipline, custody, academic actions, advisor notes)
// and — for private institutions — tuition instalments and payments. Used by the student page.
import { records, addRecord, setRecordOpen, deleteRecord, setAdvisor, advisorOf, fees, addFee, deleteFee } from '../../data/services.js';
import { teachers } from '../../data/members.js';
import { $, esc, onData } from '../../core/dom.js';
import { RECORD_CATEGORIES, FEE_KINDS } from '../../core/labels.js';
import { table, errText, options, fmtDate, today } from '../../core/ui.js';
import { render } from '../../app/router.js';
import { money, feeTotals } from '../../core/money.js';

const OPEN_WORD = { discipline: ['نافذة', 'منتهية'], custody: ['غير مُسلَّمة', 'مُسلَّمة'] };

function advisorCard(current, list) {
  const names = { '': '— بدون مرشد —', ...Object.fromEntries(list.map((t) => [t.person_id, t.person?.full_name || '—'])) };
  return `<div class="card"><h3>المرشد الأكاديمي</h3><div class="row">
    <select id="advSel">${options(names, current || '')}</select><button id="advSave">حفظ</button></div></div>`;
}

function recordRow(r) {
  const words = OPEN_WORD[r.category];
  const st = words ? `<button class="ghost" data-recflip="${r.id}" data-open="${r.open ? 1 : 0}">${r.open ? words[0] : words[1]}</button>` : '';
  return `<tr><td class="id small">${esc(fmtDate(r.on_date))}</td><td>${RECORD_CATEGORIES[r.category]}</td>
    <td><b>${esc(r.title)}</b>${r.details ? `<br><span class="small pre">${esc(r.details)}</span>` : ''}</td>
    <td>${st}</td><td><button class="ghost" data-recdel="${r.id}">حذف</button></td></tr>`;
}

const recordsCard = (rows) => `<div class="card"><h3>ملف الطالب: الانضباط، العهد، الحركات، الإرشاد</h3>
  <div class="grid form">
    <div><label for="recCat">النوع</label><select id="recCat">${options(RECORD_CATEGORIES, 'discipline')}</select></div>
    <div><label for="recTitle">العنوان</label><input id="recTitle" maxlength="200" placeholder="مثلاً: إنذار، كتاب مكتبة، إيقاف قيد"></div>
    <div><label for="recTerm">الفصل / السنة</label><input id="recTerm" maxlength="40"></div>
    <div><label for="recDate">التاريخ</label><input id="recDate" type="date" value="${today()}"></div></div>
  <label for="recDetails">التفاصيل</label><textarea id="recDetails" rows="2" maxlength="2000"></textarea>
  <button class="mt-2" id="recAdd">إضافة إلى الملف</button><p id="recMsg" class="small"></p>
  ${table(['التاريخ', 'النوع', 'التفاصيل', 'الحالة', ''], rows.map(recordRow))}</div>`;

function feesCard(rows) {
  const t = feeTotals(rows);
  const list = rows.slice().reverse().map((r) => `<tr><td class="id small">${esc(fmtDate(r.on_date))}</td><td>${FEE_KINDS[r.kind]}</td>
    <td>${money(r.amount_iqd)}</td><td class="id small">${r.due_on ? esc(fmtDate(r.due_on)) : '—'}</td>
    <td class="small">${esc(r.description || '')} ${esc(r.reference || '')}</td><td><button class="ghost" data-feedel="${r.id}">حذف</button></td></tr>`);
  return `<div class="card"><h3>الأقساط الدراسية</h3>
    <p>المتبقي بذمة الطالب: <b>${money(t.balance)}</b> · متأخر: <b class="${t.overdue ? 'bad' : ''}">${money(t.overdue)}</b></p>
    <div class="grid form">
      <div><label for="feeKind">الحركة</label><select id="feeKind">${options(FEE_KINDS, 'fee')}</select></div>
      <div><label for="feeAmount">المبلغ (د.ع)</label><input id="feeAmount" type="number" min="1" inputmode="numeric"></div>
      <div><label for="feeDue">تاريخ الاستحقاق (للقسط)</label><input id="feeDue" type="date"></div>
      <div><label for="feeRef">رقم الوصل</label><input id="feeRef" maxlength="80"></div></div>
    <label for="feeDesc">الوصف</label><input id="feeDesc" maxlength="300" placeholder="مثلاً: القسط الأول 2026/2027">
    <button class="mt-2" id="feeAdd">تسجيل</button><p id="feeMsg" class="small"></p>
    ${table(['التاريخ', 'الحركة', 'المبلغ', 'الاستحقاق', 'الوصف', ''], list)}</div>`;
}

/** HTML of the cards for student `s` (a students row) of institution `inst` ({ code, ownership }). Tuition shows for every
 *  institution: in public ones too, parallel and evening students pay instalments. */
export async function fileCards(s, inst) {
  const [{ data: tch }, { data: recs }, { data: feeRows }, { data: adv }] = await Promise.all([
    teachers(inst.code), records(s.person_id), fees(s.person_id), advisorOf(s.person_id)]);
  return `${advisorCard(adv, tch || [])}${recordsCard(recs || [])}${feesCard(feeRows || [])}`;
}

export function bindFile(s, inst) {
  const done = (msgId) => ({ error, data }) => {
    if (error || (data && !data.length)) $(msgId).innerHTML = errText(error || { message: 'لم يُحفظ.' }); else render();
  };
  $('advSave').onclick = async () => done('recMsg')(await setAdvisor(s.person_id, $('advSel').value));
  $('recAdd').onclick = async () => done('recMsg')(await addRecord({
    institution_code: inst.code, student_id: s.person_id, category: $('recCat').value, title: $('recTitle').value.trim(),
    details: $('recDetails').value.trim() || null, term: $('recTerm').value.trim() || null, on_date: $('recDate').value || today(),
    open: ['discipline', 'custody'].includes($('recCat').value),
  }));
  onData('recflip', async (id, el) => done('recMsg')(await setRecordOpen(id, el.dataset.open !== '1')));
  onData('recdel', async (id) => done('recMsg')(await deleteRecord(id)));
  if (!$('feeAdd')) return;
  $('feeAdd').onclick = async () => done('feeMsg')(await addFee({
    institution_code: inst.code, student_id: s.person_id, kind: $('feeKind').value, amount_iqd: Number($('feeAmount').value),
    due_on: $('feeDue').value || null, reference: $('feeRef').value.trim() || null, description: $('feeDesc').value.trim() || null,
  }));
  onData('feedel', async (id) => done('feeMsg')(await deleteFee(id)));
}
