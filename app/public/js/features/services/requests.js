// Student: requests and official letters (تأييد استمرارية، تأييد تخرج، كشف درجات، تأجيل، استضافة، انتقال ...)
// sent to the registration office, and their follow-up.
import { myRequests, submitRequest, cancelRequest } from '../../data/services.js';
import { $, esc, onData } from '../../core/dom.js';
import { REQUEST_KINDS, REQUEST_STATUS, REQUEST_TONE } from '../../core/labels.js';
import { state } from '../../core/state.js';
import { table, errText, options, fmtDate } from '../../core/ui.js';
import { render } from '../../app/router.js';

const HINTS = {
  continuation: 'يُستخدم لدى الدوائر الرسمية لإثبات أنك مستمر بالدوام.',
  graduation_letter: 'للطلبة المتخرجين أو المتوقع تخرجهم هذا العام.',
  transcript: 'كشف درجات رسمي مصدّق من المؤسسة.',
  no_objection: 'للتقديم على عمل أو دراسة أو سفر.',
  postponement: 'تأجيل السنة الدراسية لعذر مشروع؛ اكتب السبب.',
  hosting: 'الدراسة مؤقتاً في مؤسسة أخرى؛ اكتب اسم المؤسسة والسبب.',
  transfer: 'الانتقال إلى مؤسسة أو كلية أخرى؛ اكتب الجهة والسبب.',
  recheck: 'إعادة تدقيق جمع درجة امتحان؛ اكتب اسم المقرر.',
  other: 'اكتب تفاصيل طلبك.',
};

const row = (r) => `<tr><td><b>${REQUEST_KINDS[r.kind] || esc(r.kind)}</b>${r.details ? `<br><span class="small muted pre">${esc(r.details)}</span>` : ''}</td>
  <td class="id small">${esc(fmtDate(r.created_at))}</td>
  <td><span class="pill ${REQUEST_TONE[r.status]}">${REQUEST_STATUS[r.status] || esc(r.status)}</span>
    ${r.response ? `<br><span class="small pre">${esc(r.response)}</span>` : ''}</td>
  <td>${r.status === 'pending' ? `<button class="ghost" data-cancelreq="${r.id}">إلغاء</button>` : ''}</td></tr>`;

export async function view() {
  const { data, error } = await myRequests(state.me.person.id);
  if (error) return errText(error);
  return `<div class="card"><h3>تقديم طلب</h3>
      <label for="reqKind">نوع الطلب</label><select id="reqKind">${options(REQUEST_KINDS, 'continuation')}</select>
      <p class="small muted" id="reqHint">${HINTS.continuation}</p>
      <label for="reqDetails">التفاصيل (اختياري)</label><textarea id="reqDetails" maxlength="2000" rows="3"></textarea>
      <button class="mt-2" id="reqSend">إرسال الطلب</button><p id="reqMsg" class="small"></p></div>
    <div class="card"><h3>متابعة طلباتي</h3>${table(['الطلب', 'التاريخ', 'الحالة', ''], (data || []).map(row))}</div>`;
}

export function bind() {
  $('reqKind').onchange = () => { $('reqHint').textContent = HINTS[$('reqKind').value] || ''; };
  $('reqSend').onclick = async () => {
    $('reqSend').disabled = true;
    const { error } = await submitRequest($('reqKind').value, $('reqDetails').value);
    if (!$('reqSend')) return;   // the person already left this page
    $('reqSend').disabled = false;
    if (error) $('reqMsg').innerHTML = errText(error); else render();
  };
  onData('cancelreq', async (id) => {
    const { error } = await cancelRequest(id);
    if (error) $('reqMsg').innerHTML = errText(error); else render();
  });
}
