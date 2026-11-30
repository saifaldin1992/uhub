// Card office (docs/cards 4): find a person in the institution's records — by name (Arabic or English), record number,
// the person code (P-…), unit or kind — and open their card file. Data is read from the person's own file.
import { people } from '../../data/cards.js';
import { orgUnits } from '../../data/lifecycle.js';
import { $, esc, onData } from '../../core/dom.js';
import { officeInst } from '../../core/state.js';
import { RECORD_CATEGORY, RECORD_STATUS, RECORD_TONE } from '../../core/labels.js';
import { fmtId } from '../../core/ids.js';
import { table, errText, options } from '../../core/ui.js';
import { navigate } from '../../app/router.js';

let q = { text: '', cat: '', unit: '' };

function row(p) {
  const card = p.open_card ? `<span class="id small">${esc(p.open_card)}</span>` : '<span class="small muted">لا بطاقة</span>';
  return `<tr><td><b>${esc(p.full_name)}</b>${p.full_name_en ? `<br><span class="small muted" dir="ltr">${esc(p.full_name_en)}</span>` : ''}</td>
    <td class="id">${esc(fmtId(p.record_number))}</td><td>${RECORD_CATEGORY[p.category] || ''}</td>
    <td><span class="pill ${RECORD_TONE[p.record_status]}">${RECORD_STATUS[p.record_status] || esc(p.record_status)}</span></td>
    <td class="small">${esc(p.unit_name || '—')}</td><td>${p.has_photo ? '✓' : '<span class="bad small">بلا صورة</span>'}</td>
    <td>${card}</td><td><button class="ghost" data-cardfile="${p.record_id}">الملف</button></td></tr>`;
}

export async function view() {
  const code = officeInst();
  const [{ data: units }, res] = await Promise.all([orgUnits(code),
    q.text || q.cat || q.unit ? people(code, q.text, q.cat, q.unit) : Promise.resolve({ data: null })]);
  const unitOpts = { '': 'كل الوحدات', ...Object.fromEntries((units || []).filter((u) => u.kind !== 'presidency')
    .map((u) => [u.id, `${u.code} — ${u.name_ar}`])) };
  const body = res.error ? errText(res.error) : res.data
    ? table(['الاسم', 'الرقم', 'النوع', 'السجل', 'الوحدة', 'الصورة', 'البطاقة', ''], res.data.map(row))
    : '<p class="muted small">اكتب اسماً أو رقماً، أو اختر النوع أو الوحدة، ثم «بحث».</p>';
  return `<div class="card"><h3>البحث عن شخص</h3><div class="grid form">
      <div><label for="csText">الاسم أو الرقم</label><input id="csText" value="${esc(q.text)}" placeholder="الاسم، رقم السجل، أو P-000123"></div>
      <div><label for="csCat">النوع</label><select id="csCat">${options({ '': 'الكل', ...RECORD_CATEGORY }, q.cat)}</select></div>
      <div><label for="csUnit">الكلية أو القسم أو الوحدة</label><select id="csUnit">${options(unitOpts, q.unit)}</select></div></div>
      <button class="mt-2" id="csGo">بحث</button></div>
    <div class="card">${body}</div>`;
}

export function bind() {
  const go = () => { q = { text: $('csText').value.trim(), cat: $('csCat').value, unit: $('csUnit').value }; navigate('cardsearch'); };
  $('csGo').onclick = go;
  $('csText').onkeydown = (e) => { if (e.key === 'Enter') go(); };
  onData('cardfile', (recordId) => navigate('cardperson', recordId));
}
