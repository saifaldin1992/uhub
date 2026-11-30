// Institution admin: everything done inside the institution (accounts, restrictions, profile views, announcements).
import { institutionLog } from '../../data/structure.js';
import { enhance } from '../../core/enhance.js';
import { $, esc } from '../../core/dom.js';
import { actionName, LEVELS } from '../../core/labels.js';
import { adminOf } from '../../core/state.js';
import { table, errText, options, fmtDateTime } from '../../core/ui.js';

let rows = [];

function details(d) {
  if (!d) return '';
  if (d.level) return LEVELS[d.level] || d.level;
  if (d.new) return `${(d.old || []).join('، ')} ← ${(d.new || []).join('، ')}`;
  return d.name || d.title || d.reason || (d.capability ? `${d.capability}: ${d.denied ? 'إيقاف' : 'سماح'}` : '');
}

const row = (a) => `<tr><td class="id small">${esc(fmtDateTime(a.at))}</td><td>${esc(actionName(a.action))}</td>
  <td class="small">${esc(details(a.details))}</td></tr>`;

function draw() {
  const kind = $('lKind').value;
  const shown = rows.filter((a) => !kind || a.action === kind);
  $('lList').innerHTML = table(['الوقت', 'الحدث', 'التفاصيل'], shown.map(row));
  enhance($('lList'));
}

export async function view() {
  const { data, error } = await institutionLog(adminOf()[0]);
  if (error) return errText(error);
  rows = data || [];
  const kinds = Object.fromEntries([...new Set(rows.map((a) => a.action))].map((k) => [k, actionName(k)]));
  return `<div class="card"><h3>سجل المؤسسة (آخر 150 حدثاً)</h3>
    <p class="small muted">يُسجَّل كل إجراء إداري، ومنه كل اطلاع على ملف طالب. لا يظهر هذا السجل للطلاب.</p>
    <label for="lKind">نوع الحدث</label><select id="lKind">${options({ '': 'الكل', ...kinds }, '')}</select>
    <div id="lList" class="mt-2"></div></div>`;
}

export function bind() {
  draw();
  $('lKind').oninput = draw;
}
