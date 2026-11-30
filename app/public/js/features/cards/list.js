// Card office (docs/cards 6, 11, 13): every card of the institution, filtered by status (the lost, suspended and cancelled
// ones in one place), downloadable as Excel or CSV.
import { allCards } from '../../data/cards.js';
import { $, esc, onData } from '../../core/dom.js';
import { officeInst } from '../../core/state.js';
import { CARD_STATUS, CARD_TONE, CARD_KINDS, RECORD_CATEGORY } from '../../core/labels.js';
import { fmtId } from '../../core/ids.js';
import { table, errText, options, fmtDate } from '../../core/ui.js';
import { downloadCsv } from '../../core/csv.js';
import { downloadXlsx } from '../../core/xlsx.js';
import { navigate } from '../../app/router.js';

let status = '';
let rows = [];
const HEAD = ['رقم البطاقة', 'الإصدار', 'الاسم', 'الرقم الجامعي/الوظيفي', 'الصفة', 'النوع', 'الحالة', 'الإصدار في', 'الانتهاء'];
const plain = (c) => [c.card_number, c.issue_no, c.snapshot?.full_name || '', c.snapshot?.record_number || '',
  RECORD_CATEGORY[c.snapshot?.category] || '', (c.kinds || []).map((k) => CARD_KINDS[k]).join('، '), CARD_STATUS[c.status],
  c.issued_on || '', c.expires_on || ''];

export async function view() {
  const { data, error } = await allCards(officeInst(), status);
  if (error) return errText(error);
  rows = data || [];
  const body = rows.map((c) => `<tr><td class="id" dir="ltr">${esc(c.card_number)}</td><td>${esc(c.issue_no)}</td>
    <td>${esc(c.snapshot?.full_name || '')}</td><td class="id small">${esc(fmtId(c.snapshot?.record_number || ''))}</td>
    <td class="small">${(c.kinds || []).map((k) => CARD_KINDS[k]).join('، ')}</td>
    <td><span class="pill ${CARD_TONE[c.status]}">${CARD_STATUS[c.status]}</span></td>
    <td class="small">${esc(fmtDate(c.issued_on))}${c.expires_on ? ` ← ${esc(fmtDate(c.expires_on))}` : ''}</td>
    <td><button class="ghost" data-cardopen="${c.record_id}">الملف</button></td></tr>`);
  return `<div class="card"><h3>البطاقات (${rows.length})</h3><div class="row no-print">
      <select id="clStatus">${options({ '': 'كل الحالات', ...CARD_STATUS }, status)}</select>
      <button class="ghost" id="clXlsx">Excel</button><button class="ghost" id="clCsv">CSV</button></div>
      ${table(['رقم البطاقة', 'الإصدار', 'الاسم', 'الرقم', 'النوع', 'الحالة', 'التواريخ', ''], body)}</div>`;
}

export function bind() {
  $('clStatus').onchange = (e) => { status = e.target.value; navigate('cardlist'); };
  $('clXlsx').onclick = () => downloadXlsx(`cards-${status || 'all'}.xlsx`, HEAD, rows.map(plain), 'البطاقات');
  $('clCsv').onclick = () => downloadCsv(`cards-${status || 'all'}.csv`, HEAD, rows.map(plain));
  onData('cardopen', (rec) => navigate('cardperson', rec));
}
