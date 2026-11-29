// Institution admin: announcements to everyone, to students only, or to teachers only.
import { announcements, postAnnouncement, deleteAnnouncement } from '../../data/structure.js';
import { $, esc, onData } from '../../core/dom.js';
import { AUDIENCES } from '../../core/labels.js';
import { adminOf } from '../../core/state.js';
import { table, errText, options, fmtDate } from '../../core/ui.js';
import { render } from '../../app/router.js';

const form = () => `<div class="card"><h3>إعلان جديد</h3>
  <label for="anTitle">العنوان</label><input id="anTitle" maxlength="200">
  <label for="anBody">النص</label><textarea id="anBody" rows="4" maxlength="5000"></textarea>
  <label for="anAud">يصل إلى</label><select id="anAud">${options(AUDIENCES, 'all')}</select>
  <button class="mt-2" id="anSend">نشر</button><p id="anMsg" class="small"></p></div>`;

const row = (a) => `<tr><td class="id small">${esc(fmtDate(a.created_at))}</td>
  <td><b>${esc(a.title)}</b><br><span class="small pre">${esc(a.body || '')}</span></td>
  <td class="small">${AUDIENCES[a.audience] || esc(a.audience)}</td>
  <td><button class="ghost" data-andel="${a.id}">حذف</button></td></tr>`;

export async function view() {
  const { data, error } = await announcements(adminOf()[0]);
  if (error) return errText(error);
  return `${form()}<div class="card"><h3>الإعلانات المنشورة</h3>
    ${table(['التاريخ', 'الإعلان', 'يصل إلى', ''], (data || []).map(row))}<p id="anListMsg" class="small"></p></div>`;
}

export function bind() {
  $('anSend').onclick = async () => {
    const { error } = await postAnnouncement(adminOf()[0], $('anTitle').value, $('anBody').value, $('anAud').value);
    if (error) $('anMsg').innerHTML = errText(error); else render();
  };
  onData('andel', async (id, btn) => {
    if (!btn.dataset.armed) { btn.dataset.armed = '1'; btn.textContent = 'تأكيد الحذف'; btn.className = 'danger'; return; }
    const { error } = await deleteAnnouncement(id);
    if (error) $('anListMsg').innerHTML = errText(error); else render();
  });
}
