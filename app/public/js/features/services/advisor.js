// Student: the academic advisor (المرشد الأكاديمي) and the advisor's notes and advice.
import { myAdvisor } from '../../data/services.js';
import { esc } from '../../core/dom.js';
import { recordsCard, myRecords } from './record-parts.js';

export async function view() {
  const [{ data: advisor }, { data: notes }] = await Promise.all([myAdvisor(), myRecords('advisor_note')]);
  const who = advisor
    ? `<p><b>${esc(advisor.full_name)}</b>${advisor.email ? `<br><span class="small muted">${esc(advisor.email)}</span>` : ''}</p>`
    : '<p class="muted">لم يُعيَّن لك مرشد أكاديمي بعد. راجع شؤون الطلبة في مؤسستك.</p>';
  return `<div class="card"><h3>المرشد الأكاديمي</h3>${who}</div>
    ${recordsCard('ملاحظات المرشد ونصائحه', notes || [], { empty: 'لا توجد ملاحظات.' })}`;
}
