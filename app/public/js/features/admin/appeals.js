// Institution admin: appeals against restrictions.
import { appeals, decideAppeal, personsById } from '../../data/people.js';
import { $, esc, onData } from '../../core/dom.js';
import { fmtId } from '../../core/ids.js';
import { APPEAL_STATUS } from '../../core/labels.js';
import { table, errText } from '../../core/ui.js';
import { render } from '../../app/router.js';

function appealRow(a, p) {
  const actions = a.status === 'pending'
    ? `<button data-decide="${a.id}|1">قبول</button> <button class="ghost" data-decide="${a.id}|0">رفض</button>` : '';
  return `<tr><td>${esc(p?.full_name)}<br><span class="small muted id">${fmtId(p?.uid)}</span></td>
    <td>${esc(a.message)}</td><td>${APPEAL_STATUS[a.status]}</td><td>${actions}</td></tr>`;
}

export async function view() {
  const { data, error } = await appeals();
  if (error) return errText(error);
  const pm = await personsById([...new Set((data || []).map((a) => a.person_id))]);
  return `<div class="card"><h3>الاعتراضات</h3>
    ${table(['الشخص', 'النص', 'الحالة', ''], (data || []).map((a) => appealRow(a, pm.get(a.person_id))))}
    <p id="appealMsg" class="small"></p></div>`;
}

export function bind() {
  onData('decide', async (value) => {
    const [id, accept] = value.split('|');
    const { error } = await decideAppeal(id, accept === '1');
    if (error) $('appealMsg').innerHTML = errText(error); else render();
  });
}
