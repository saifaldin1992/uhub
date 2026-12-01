// Reusable HTML fragments. Every value passed in as text is escaped here or by the caller.
import { esc } from './dom.js';
import { STATUS_NAMES } from './labels.js';
import { arabicError } from './errors.js';

export const printButton = (label = 'طباعة') => `<button class="ghost no-print" data-print>${label}</button>`;

export const LOADING = '<p class="muted">جارٍ التحميل…</p>';

export const errText = (e) => `<p class="bad small">${esc(arabicError(e?.message) || 'حدث خطأ')}</p>`;
export const okText = (msg) => `<span class="ok">${esc(msg)}</span>`;
export const badText = (msg) => `<span class="bad">${esc(msg)}</span>`;

export function table(heads, rows) {
  const head = heads.map((h) => `<th>${h}</th>`).join('');
  const body = rows.join('') || `<tr><td colspan="${heads.length}" class="muted">لا يوجد</td></tr>`;
  return `<div class="table-wrap"><table><tr>${head}</tr>${body}</table></div>`;
}

export const card = (title, body, cls = '') => `<div class="card ${cls}">${title ? `<h3>${title}</h3>` : ''}${body}</div>`;

export const statusPill = (s) => `<span class="pill ${s === 'active' ? 'ok' : 'bad'}">${STATUS_NAMES[s] || esc(s)}</span>`;

/** `<option>` list from a { value: label } map. */
export const options = (map, selected, fmt = (v, l) => l) => Object.entries(map)
  .map(([v, l]) => `<option value="${esc(v)}" ${v === selected ? 'selected' : ''}>${esc(fmt(v, l))}</option>`)
  .join('');

/** Long lists are drawn 100 rows at a time; this returns the "show more" button (id showMore) when rows remain. */
export const PAGE_SIZE = 100;
export const moreButton = (shown, total) => (total > shown
  ? `<div class="center mt-2"><button class="ghost" id="showMore">عرض المزيد (${total - shown} متبقٍ)</button></div>` : '');

// one date style everywhere (as in the timetables): 2026-12-01 and 2026-12-01 14:05, local time, no seconds
const two = (n) => String(n).padStart(2, '0');
const ymd = (t) => `${t.getFullYear()}-${two(t.getMonth() + 1)}-${two(t.getDate())}`;
export const fmtDate = (d) => (d ? ymd(new Date(String(d).length === 10 ? `${d}T00:00` : d)) : '—');
export const fmtDateTime = (d) => (d ? `${ymd(new Date(d))} ${two(new Date(d).getHours())}:${two(new Date(d).getMinutes())}` : '—');
export const today = () => new Date().toISOString().slice(0, 10);

/** Whole days from today until the given date (negative when it has passed). */
export function daysUntil(date) {
  if (!date) return null;
  const start = new Date(); start.setHours(0, 0, 0, 0);
  return Math.ceil((new Date(date) - start) / 86400000);
}
