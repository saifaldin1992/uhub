// Registration office and institution admin: students' requests and official letters — move each one
// through «قيد الإنجاز» → «جاهز للاستلام» → «منجز», or reject it with a reason.
import { institutionRequests, decideRequest } from '../../data/services.js';
import { personsById } from '../../data/people.js';
import { $, esc, onData, field } from '../../core/dom.js';
import { REQUEST_KINDS, REQUEST_STATUS, REQUEST_TONE } from '../../core/labels.js';
import { officeInst } from '../../core/state.js';
import { fmtId } from '../../core/ids.js';
import { table, errText, options, fmtDate } from '../../core/ui.js';
import { render, navigate } from '../../app/router.js';

let showAll = false;
const NEXT = { in_progress: 'قيد الإنجاز', ready: 'جاهز للاستلام', done: 'منجز', rejected: 'رفض' };

function row(r, people) {
  const p = people.get(r.student_id);
  const open = ['pending', 'in_progress', 'ready'].includes(r.status);
  const act = open ? `<select data-reqstatus="${r.id}">${options(NEXT, r.status === 'pending' ? 'in_progress' : 'done')}</select>
    <input data-reqresp="${r.id}" maxlength="2000" placeholder="ملاحظة للطالب (مطلوبة عند الرفض)" value="${esc(r.response || '')}">
    <button class="mt-1" data-reqsave="${r.id}">حفظ</button>` : `${esc(r.response || '')}`;
  return `<tr><td><button class="ghost" data-reqstudent="${r.student_id}">${esc(p?.full_name || '—')}</button>
      <br><span class="id small muted">${p ? fmtId(p.uid) : ''}</span></td>
    <td><b>${REQUEST_KINDS[r.kind] || esc(r.kind)}</b>${r.details ? `<br><span class="small pre">${esc(r.details)}</span>` : ''}</td>
    <td class="id small">${esc(fmtDate(r.created_at))}</td>
    <td><span class="pill ${REQUEST_TONE[r.status]}">${REQUEST_STATUS[r.status]}</span></td><td>${act}</td></tr>`;
}

export async function view() {
  const { data, error } = await institutionRequests(officeInst(), showAll ? null : ['pending', 'in_progress', 'ready']);
  if (error) return errText(error);
  const people = await personsById([...new Set((data || []).map((r) => r.student_id))]);
  return `<div class="card"><div class="row"><h3>طلبات الطلاب</h3>
      <button class="ghost" id="reqToggle">${showAll ? 'المفتوحة فقط' : 'عرض الكل'}</button></div>
      <p class="small muted">الطلبات المنجزة من نوع التأجيل والاستضافة والانتقال تُضاف تلقائياً إلى الحركات الأكاديمية للطالب.</p>
      <p id="reqMsg" class="small"></p>
      ${table(['الطالب', 'الطلب', 'التاريخ', 'الحالة', 'الإجراء'], (data || []).map((r) => row(r, people)))}</div>`;
}

export function bind() {
  $('reqToggle').onclick = () => { showAll = !showAll; render(); };
  onData('reqstudent', (id) => navigate('student', id));
  onData('reqsave', async (id) => {
    const { error } = await decideRequest(id, field('reqstatus', id).value, field('reqresp', id).value);
    if (error) $('reqMsg').innerHTML = errText(error); else render();
  });
}
