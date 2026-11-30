// One exception row with what can be done to it: renew (a later end date, who approved it), attach or open the supporting
// document (kept privately — its link is never shown in lists or reports, only opened on demand), or cancel.
import { esc } from '../../core/dom.js';
import { GRANT_REASONS } from '../../core/labels.js';
import { fmtDate } from '../../core/ui.js';

const STATUS = { active: 'فعال', revoked: 'ملغى', expired: 'منتهٍ' };

export function grantRow(g, zoneName) {
  const live = g.status !== 'revoked';
  const soon = g.status === 'active' && (new Date(g.valid_to) - Date.now()) / 864e5 <= 14;
  return `<tr><td>${esc(g.person?.full_name || '')}</td><td>${esc(zoneName)}</td>
    <td class="small">${esc(fmtDate(g.valid_from))} ← ${esc(fmtDate(g.valid_to))}${soon ? ' <span class="pill warn">ينتهي قريباً</span>' : ''}
      ${g.renewed_count ? `<br><span class="muted">جُدِّد ${esc(g.renewed_count)} مرة</span>` : ''}</td>
    <td>${GRANT_REASONS[g.reason_code]}</td><td class="small">${esc(g.approved_by)}${g.approval_ref ? ` · ${esc(g.approval_ref)}` : ''}</td>
    <td>${STATUS[g.status]}</td>
    <td>${live ? `<div class="row"><input type="date" id="rn-${g.id}" class="w-m"><input id="rb-${g.id}" class="w-m" placeholder="الجهة الموافقة">
        <button class="ghost" data-grantrenew="${g.id}">تجديد</button></div>
      <div class="row mt-1">${g.doc_path ? `<button class="ghost" data-grantdoc="${esc(g.doc_path)}">المستند</button>`
        : `<input type="file" id="gd-${g.id}" accept="application/pdf,image/jpeg,image/png"><button class="ghost" data-grantattach="${g.id}">إرفاق</button>`}
      ${g.status === 'active' ? `<button class="ghost" data-grantoff="${g.id}">إلغاء</button>` : ''}</div>` : ''}
      <p class="small" id="gm-${g.id}"></p></td></tr>`;
}
