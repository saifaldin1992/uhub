// Institution admin: everything done inside the institution (accounts, restrictions, profile views, announcements).
import { institutionLog } from '../../data/structure.js';
import { pagedList } from '../../core/paged.js';
import { $, esc } from '../../core/dom.js';
import { actionName, LEVELS, INSTITUTION_ACTIONS, AUDIT_ACTIONS } from '../../core/labels.js';
import { adminOf } from '../../core/state.js';
import { options, fmtDateTime } from '../../core/ui.js';

function details(d) {
  if (!d) return '';
  if (d.level) return LEVELS[d.level] || d.level;
  if (d.new) return `${(d.old || []).join('، ')} ← ${(d.new || []).join('، ')}`;
  return d.name || d.title || d.reason || (d.capability ? `${d.capability}: ${d.denied ? 'إيقاف' : 'سماح'}` : '');
}

const row = (a) => `<tr><td class="id small">${esc(fmtDateTime(a.at))}</td><td>${esc(actionName(a.action))}</td>
  <td class="small">${esc(details(a.details))}</td></tr>`;

// the log can be very long: it is read 100 events at a time, each page continuing after the last event shown
export async function view() {
  const kinds = Object.fromEntries(Object.keys({ ...AUDIT_ACTIONS, ...INSTITUTION_ACTIONS }).map((k) => [k, actionName(k)])
    .sort((a, b) => a[1].localeCompare(b[1], 'ar')));
  return `<div class="card"><h3>سجل المؤسسة</h3>
    <p class="small muted">يُسجَّل كل إجراء إداري، ومنه كل اطلاع على ملف طالب. لا يظهر هذا السجل للطلاب.</p>
    <label for="lKind">نوع الحدث</label><select id="lKind">${options({ '': 'الكل', ...kinds }, '')}</select>
    <div id="lList" class="mt-2"></div></div>`;
}

export function bind() {
  pagedList({
    box: 'lList', heads: ['الوقت', 'الحدث', 'التفاصيل'], row, inputs: ['lKind'],
    load: async (from, size, last) => ({ ...(await institutionLog(adminOf()[0], size, last?.at, $('lKind').value)), count: null }),
  });
}
