// Access control (docs/cards 10, 12–13): entry events reported by the devices — allowed and refused, with the reason and,
// where the point can tell it, the direction. Kept 12 months, then only counts remain (C5). Filters and export.
import { events, points } from '../../data/access.js';
import { $, esc } from '../../core/dom.js';
import { officeInst } from '../../core/state.js';
import { DENY_REASONS } from '../../core/labels.js';
import { table, errText, options, fmtDateTime } from '../../core/ui.js';
import { downloadXlsx } from '../../core/xlsx.js';
import { render } from '../../app/router.js';

let f = { result: '', text: '' };
let shown = [];
const DIR = { in: 'دخول', out: 'خروج', unknown: 'تمرير' };
const floor = (e) => (e.floor_code ? ` <span class="small">· طابق ${esc(e.floor_code)}</span>` : '');

export async function view() {
  const code = officeInst();
  const [{ data, error }, { data: ps }] = await Promise.all([events(code), points(code)]);
  if (error) return errText(error);
  const point = Object.fromEntries((ps || []).map((p) => [p.id, p.name]));
  shown = (data || []).filter((e) => (!f.result || e.result === f.result)
    && (!f.text || `${e.person?.full_name || ''} ${e.card?.card_number || ''} ${point[e.point_id] || ''}`.includes(f.text)));
  const rows = shown.map((e) => `<tr><td class="id small">${esc(fmtDateTime(e.at))}</td><td>${esc(point[e.point_id] || '—')}${floor(e)}</td>
    <td>${esc(e.person?.full_name || '—')}</td><td class="id small" dir="ltr">${esc(e.card?.card_number || '')}</td><td>${DIR[e.direction]}</td>
    <td>${e.result === 'allow' ? '<span class="pill ok">مسموح</span>' : `<span class="pill bad">مرفوض</span>
      <span class="small">${esc(DENY_REASONS[e.deny_reason] || e.deny_reason || '')}</span>`}</td></tr>`);
  return `<div class="card"><h3>أحداث الدخول (${shown.length})</h3>
    <p class="small muted">يُسجَّل «دخول/خروج» فقط حيث يحدد الجهاز الاتجاه؛ وإلا «تمرير». تُحفظ 12 شهراً ثم تبقى أعدادها فقط.</p>
    <div class="row no-print"><select id="evRes">${options({ '': 'الكل', allow: 'مسموح', deny: 'مرفوض' }, f.result)}</select>
      <input id="evText" value="${esc(f.text)}" placeholder="الاسم أو البطاقة أو النقطة"><button id="evGo">تصفية</button>
      <button class="ghost" id="evXlsx">Excel</button></div>
    ${table(['الوقت', 'النقطة', 'الشخص', 'البطاقة', 'الاتجاه', 'النتيجة'], rows)}</div>`;
}

export function bind() {
  $('evGo').onclick = () => { f = { result: $('evRes').value, text: $('evText').value.trim() }; render(); };
  $('evXlsx').onclick = () => downloadXlsx('access-events.xlsx', ['الوقت', 'الشخص', 'البطاقة', 'الاتجاه', 'النتيجة', 'السبب'],
    shown.map((e) => [e.at, e.person?.full_name || '', e.card?.card_number || '', DIR[e.direction], e.result === 'allow' ? 'مسموح' : 'مرفوض',
      DENY_REASONS[e.deny_reason] || e.deny_reason || '']), 'أحداث الدخول');
}
