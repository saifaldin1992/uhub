// Dean / head: announcements to the faculty or department (everyone, students only, or teachers only).
import { scopeAnnouncements, postScopeAnnouncement, deleteScopeAnnouncement } from '../../data/leader.js';
import { $, esc, onData } from '../../core/dom.js';
import { AUDIENCES } from '../../core/labels.js';
import { table, errText, options, fmtDate } from '../../core/ui.js';
import { render } from '../../app/router.js';
import { scope, scopeHeader } from './parts.js';

const row = (a) => `<tr><td class="id small">${esc(fmtDate(a.created_at))}</td>
  <td><b>${esc(a.title)}</b><br><span class="small pre">${esc(a.body || '')}</span></td>
  <td class="small">${AUDIENCES[a.audience] || esc(a.audience)}</td><td><button class="ghost" data-ladel="${a.id}">حذف</button></td></tr>`;

export async function view() {
  const s = scope();
  const { data, error } = await scopeAnnouncements(s);
  if (error) return errText(error);
  const where = s.dept ? `قسم ${esc(s.department)}` : `كلية ${esc(s.faculty)}`;
  return `${scopeHeader(s)}<div class="card"><h3>إعلان إلى ${where}</h3>
      <label for="laTitle">العنوان</label><input id="laTitle" maxlength="200">
      <label for="laBody">النص</label><textarea id="laBody" rows="4" maxlength="5000"></textarea>
      <label for="laAud">يصل إلى</label><select id="laAud">${options(AUDIENCES, 'all')}</select>
      <button class="mt-2" id="laSend">نشر</button><p id="laMsg" class="small"></p></div>
    <div class="card"><h3>إعلاناتك</h3>${table(['التاريخ', 'الإعلان', 'يصل إلى', ''], (data || []).map(row))}</div>`;
}

export function bind() {
  $('laSend').onclick = async () => {
    const { error } = await postScopeAnnouncement(scope(), $('laTitle').value, $('laBody').value, $('laAud').value);
    if (error) $('laMsg').innerHTML = errText(error); else render();
  };
  onData('ladel', async (id, btn) => {
    if (!btn.dataset.armed) { btn.dataset.armed = '1'; btn.textContent = 'تأكيد الحذف'; btn.className = 'danger'; return; }
    const { error } = await deleteScopeAnnouncement(id);
    if (error) $('laMsg').innerHTML = errText(error); else render();
  });
}
