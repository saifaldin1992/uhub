// Shared pieces of the dean / head of department screens.
import { esc } from '../../core/dom.js';
import { state, leadScope } from '../../core/state.js';
import { ABSENCE_DANGER, pct, rating } from '../../core/academic.js';

export const scope = leadScope;
const POSTS = { president: 'رئاسة الجامعة', vice_president_academic: 'المعاون العلمي', vice_president_admin: 'المعاون الإداري' };
const postName = (l) => (l.department_id ? `رئاسة قسم ${l.department_name}`
  : POSTS[l.role] ? `${POSTS[l.role]} — ${l.faculty_name}` : `عمادة ${l.faculty_name}`);

/** Title card with a switcher when the person leads more than one faculty or department. */
export function scopeHeader(s) {
  const list = state.me.leadership || [];
  const options = list.length > 1 ? `<select id="leadPick">${list.map((l, i) => `<option value="${i}" ${i === state.lead ? 'selected' : ''}>
    ${esc(postName(l))}</option>`).join('')}</select>` : '';
  const sub = s.dept ? `كلية ${esc(s.faculty)}` : 'الكلية كاملة';
  return `<div class="card"><div class="row"><div><h3>${esc(s.title)}</h3><span class="small muted">${sub}</span></div>${options}</div></div>`;
}

export const score = (v) => (v === null || v === undefined ? '—' : `${esc(v)} <span class="small muted">${rating(v)}</span>`);
export const absence = (v) => (v === null || v === undefined ? '—'
  : `<span class="${Number(v) >= ABSENCE_DANGER ? 'bad' : ''}">${pct(Number(v))}</span>`);

/** A student needs attention when failing a course, averaging below 50, or absent 15 % or more. */
export const atRisk = (s) => Number(s.failing) > 0 || (s.avg_score !== null && Number(s.avg_score) < 50)
  || Number(s.absence_rate) >= ABSENCE_DANGER;
