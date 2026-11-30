// "Coming up" cards for the student and teacher homes: calendar events and assignments due soon.
import { calendarEvents } from '../../data/structure.js';
import { assignmentsFor } from '../../data/study.js';
import { esc } from '../../core/dom.js';
import { CALENDAR_KINDS } from '../../core/labels.js';
import { fmtDate, fmtDateTime, daysUntil } from '../../core/ui.js';

const range = (e) => `${esc(fmtDate(e.starts_on))}${e.ends_on ? ` – ${esc(fmtDate(e.ends_on))}` : ''}`;

/** Calendar events that have not ended yet (next 4). */
export async function upcomingEvents(code) {
  if (!code) return '';
  const { data } = await calendarEvents(code);
  const next = (data || []).filter((e) => daysUntil(e.ends_on || e.starts_on) >= 0).slice(0, 4);
  if (!next.length) return '';
  return `<div class="card"><h3>قريباً في التقويم</h3>${next.map((e) => `<div class="list-row"><span class="pill">${CALENDAR_KINDS[e.kind]}</span>
    <span class="grow"><b>${esc(e.title)}</b><br><span class="small muted">${range(e)}</span>
    </span></div>`).join('')}</div>`;
}

/** Assignments not yet due in the given courses (next 5). `courses`: Map id → course. */
export async function upcomingAssignments(courses) {
  const { data } = await assignmentsFor([...courses.keys()]);
  const next = (data || []).filter((a) => !a.due_at || new Date(a.due_at) >= new Date()).slice(0, 5);
  if (!next.length) return '';
  return `<div class="card"><h3>الواجبات القادمة</h3>${next.map((a) => `<div class="list-row">
    <span class="grow"><b>${esc(a.title)}</b> · <span class="small muted">${esc(courses.get(a.course_id)?.name || '')}</span>
      ${a.description ? `<br><span class="small pre">${esc(a.description)}</span>` : ''}</span>
    <span class="small id">${a.due_at ? esc(fmtDateTime(a.due_at)) : ''}</span></div>`).join('')}</div>`;
}
