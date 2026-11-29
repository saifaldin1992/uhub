// Platform owner: post notices to institution admins or to everyone.
import { sb } from '../../core/config.js';
import { $, esc } from '../../core/dom.js';
import { table, errText, fmtDate } from '../../core/ui.js';
import { render } from '../../app/router.js';

const form = `<div class="card"><h3>إشعار جديد</h3>
  <label for="ntTitle">العنوان</label><input id="ntTitle" maxlength="200">
  <label for="ntBody">النص</label><textarea id="ntBody" rows="4" maxlength="5000"></textarea>
  <label for="ntAud">يصل إلى</label>
  <select id="ntAud"><option value="admins">مسؤولي المؤسسات فقط</option><option value="all">جميع المستخدمين</option></select>
  <button class="mt-2" id="ntSend">نشر</button><p id="ntMsg" class="small"></p></div>`;

const noticeRow = (n) => `<tr><td class="id small">${esc(fmtDate(n.created_at))}</td>
  <td><b>${esc(n.title)}</b><br><span class="small pre">${esc(n.body)}</span></td>
  <td class="small">${n.audience === 'all' ? 'الجميع' : 'مسؤولو المؤسسات'}</td></tr>`;

export async function view() {
  const { data, error } = await sb.from('platform_notices').select('*').order('created_at', { ascending: false }).limit(50);
  if (error) return errText(error);
  return `${form}<div class="card"><h3>الإشعارات المنشورة</h3>${table(['التاريخ', 'العنوان', 'يصل إلى'], (data || []).map(noticeRow))}</div>`;
}

export function bind() {
  $('ntSend').onclick = async () => {
    const { error } = await sb.rpc('owner_post_notice',
      { p_title: $('ntTitle').value, p_body: $('ntBody').value, p_audience: $('ntAud').value });
    if (error) $('ntMsg').innerHTML = errText(error); else render();
  };
}
