// Shared rendering of student file records (discipline, custody, academic actions, advisor notes).
import { records } from '../../data/services.js';
import { esc } from '../../core/dom.js';
import { state } from '../../core/state.js';
import { table, errText, fmtDate } from '../../core/ui.js';

/** Rows of one category for the signed-in student: { data, error }. */
export const myRecords = (category) => records(state.me.person.id, category);

export const detailsCell = (r) => `<b>${esc(r.title)}</b>${r.details ? `<br><span class="small muted pre">${esc(r.details)}</span>` : ''}`;
export const dateCell = (r) => `<span class="id small">${esc(fmtDate(r.on_date))}</span>${r.term ? `<br><span class="small muted">${esc(r.term)}</span>` : ''}`;

/** A card with a table of records; `stateCell(r)` renders the status column (or nothing). */
export function recordsCard(title, rows, { empty, stateHead, stateCell } = {}) {
  if (!rows.length) return `<div class="card"><h3>${title}</h3><p class="muted">${empty || 'لا توجد بيانات.'}</p></div>`;
  const heads = ['التاريخ', 'التفاصيل', ...(stateHead ? [stateHead] : [])];
  return `<div class="card"><h3>${title}</h3>${table(heads, rows.map((r) => `<tr><td>${dateCell(r)}</td><td>${detailsCell(r)}</td>
    ${stateCell ? `<td>${stateCell(r)}</td>` : ''}</tr>`))}</div>`;
}

/** Builds a screen module for one category of the signed-in student's records. */
export const recordsScreen = (category, render) => async () => {
  const { data, error } = await myRecords(category);
  return error ? errText(error) : render(data || []);
};
