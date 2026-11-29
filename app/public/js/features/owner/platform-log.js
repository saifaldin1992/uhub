// Platform owner: platform-level audit events (no per-person events are visible to the owner).
import { sb } from '../../core/config.js';
import { esc } from '../../core/dom.js';
import { AUDIT_ACTIONS, STATUS_NAMES } from '../../core/labels.js';
import { table, errText, fmtDateTime } from '../../core/ui.js';

function details(d) {
  if (d?.status) return (STATUS_NAMES[d.status] || d.status) + (d.reason ? ` — ${d.reason}` : '');
  return d?.name || '';
}

const eventRow = (a) => `<tr><td class="id small">${esc(fmtDateTime(a.at))}</td>
  <td>${esc(AUDIT_ACTIONS[a.action] || a.action)}</td><td class="id">${esc(a.target)}</td>
  <td class="small">${esc(details(a.details))}</td></tr>`;

export async function view() {
  const { data, error } = await sb.from('audit_log').select('at,action,target,details').order('at', { ascending: false }).limit(100);
  if (error) return errText(error);
  return `<div class="card"><h3>سجل المنصة (آخر 100 حدث)</h3>
    ${table(['الوقت', 'الحدث', 'المؤسسة', 'التفاصيل'], (data || []).map(eventRow))}</div>`;
}
