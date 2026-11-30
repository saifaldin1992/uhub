// Card office and auditor (docs/cards 12–13): the history of every card operation — issue, activation, suspension, loss,
// cancellation, replacement, renewal, automatic suspension and expiry. It cannot be edited or deleted. Filters and export.
import { institutionEvents } from '../../data/cards.js';
import { $, esc } from '../../core/dom.js';
import { officeInst } from '../../core/state.js';
import { CARD_STATUS, CARD_EVENTS } from '../../core/labels.js';
import { table, errText, options, fmtDateTime } from '../../core/ui.js';
import { downloadXlsx } from '../../core/xlsx.js';
import { navigate } from '../../app/router.js';

let f = { event: '', text: '', from: '', to: '' };
let shown = [];

const match = (e) => (!f.event || e.event === f.event) && (!f.from || e.at >= f.from) && (!f.to || e.at.slice(0, 10) <= f.to)
  && (!f.text || `${e.card?.card_number} ${e.card?.snapshot?.full_name} ${e.reason || ''}`.includes(f.text));

export async function view() {
  const { data, error } = await institutionEvents(officeInst());
  if (error) return errText(error);
  shown = (data || []).filter(match);
  const rows = shown.map((e) => `<tr><td class="id small">${esc(fmtDateTime(e.at))}</td>
    <td class="id small" dir="ltr">${esc(e.card?.card_number || '')}</td>
    <td>${esc(e.card?.snapshot?.full_name || '')}</td><td>${CARD_EVENTS[e.event] || esc(e.event)}</td>
    <td class="small">${e.from_status ? CARD_STATUS[e.from_status] : '—'} ← ${CARD_STATUS[e.to_status]}</td>
    <td class="small">${esc(e.reason || '')}</td></tr>`);
  return `<div class="card"><h3>سجل البطاقات (${shown.length})</h3>
    <p class="small muted">كل عملية تُسجَّل بوقتها ومنفّذها وسببها، ولا يمكن تعديل هذا السجل أو حذفه.</p>
    <div class="grid form no-print">
      <div><label for="lgEvent">العملية</label><select id="lgEvent">${options({ '': 'الكل', ...CARD_EVENTS }, f.event)}</select></div>
      <div><label for="lgText">الاسم أو رقم البطاقة</label><input id="lgText" value="${esc(f.text)}"></div>
      <div><label for="lgFrom">من</label><input id="lgFrom" type="date" value="${esc(f.from)}"></div>
      <div><label for="lgTo">إلى</label><input id="lgTo" type="date" value="${esc(f.to)}"></div></div>
    <div class="no-print mt-2"><button id="lgGo">تصفية</button> <button class="ghost" id="lgXlsx">Excel</button></div>
    ${table(['الوقت', 'البطاقة', 'الاسم', 'العملية', 'من ← إلى', 'السبب'], rows)}</div>`;
}

export function bind() {
  $('lgGo').onclick = () => {
    f = { event: $('lgEvent').value, text: $('lgText').value.trim(), from: $('lgFrom').value, to: $('lgTo').value };
    navigate('cardlog');
  };
  $('lgXlsx').onclick = () => downloadXlsx('card-history.xlsx', ['الوقت', 'البطاقة', 'الاسم', 'العملية', 'من', 'إلى', 'السبب'],
    shown.map((e) => [e.at, e.card?.card_number || '', e.card?.snapshot?.full_name || '', CARD_EVENTS[e.event] || e.event,
      e.from_status ? CARD_STATUS[e.from_status] : '', CARD_STATUS[e.to_status], e.reason || '']), 'سجل البطاقات');
}
