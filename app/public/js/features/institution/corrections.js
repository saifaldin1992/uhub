// Institution admin and registration office: attendance correction requests from teachers.
// An approved correction changes the record; the old value stays in the institution log.
import { corrections, decideCorrection, courses } from '../../data/structure.js';
import { personsById } from '../../data/people.js';
import { $, esc, field, onData } from '../../core/dom.js';
import { fmtId } from '../../core/ids.js';
import { ATTENDANCE } from '../../core/labels.js';
import { officeInst } from '../../core/state.js';
import { table, errText, fmtDate } from '../../core/ui.js';
import { render } from '../../app/router.js';

const STATE = { pending: '<span class="pill">بانتظار القرار</span>', approved: '<span class="pill ok">مقبول</span>',
  rejected: '<span class="pill bad">مرفوض</span>' };

function row(c, crs, people) {
  const s = people.get(c.student_id), by = people.get(c.requested_by);
  const decide = c.status === 'pending' ? `<input data-cnote="${c.id}" placeholder="ملاحظة (اختياري)">
    <button class="mt-1" data-caccept="${c.id}">قبول</button> <button class="ghost mt-1" data-creject="${c.id}">رفض</button>`
    : `<span class="small muted">${esc(c.decision_note || '')}</span>`;
  return `<tr><td>${esc(s?.full_name || '—')}<br><span class="small muted id">${fmtId(s?.uid)}</span></td>
    <td>${esc(crs.get(c.course_id)?.name || '—')}<br><span class="small muted id">${esc(c.on_date || '')}</span></td>
    <td>${ATTENDANCE[c.old_status]} ← <b>${ATTENDANCE[c.new_status]}</b><br><span class="small">${esc(c.reason)}</span></td>
    <td class="small">${esc(by?.full_name || '—')}<br><span class="muted">${esc(fmtDate(c.created_at))}</span></td>
    <td>${STATE[c.status]}<br>${decide}</td></tr>`;
}

export async function view() {
  const code = officeInst();
  const [{ data, error }, { data: crs }] = await Promise.all([corrections(code), courses(code)]);
  if (error) return errText(error);
  const list = data || [];
  const people = await personsById([...new Set(list.flatMap((c) => [c.student_id, c.requested_by]).filter(Boolean))]);
  const pending = list.filter((c) => c.status === 'pending').length;
  return `<div class="card"><h3>طلبات تصحيح الحضور ${pending ? `<span class="pill">${pending} بانتظار القرار</span>` : ''}</h3>
    <p class="small muted">يطلبها المدرّس عند خطأ في تسجيل الحضور. القبول يغيّر السجل، ويبقى الأصل في سجل المؤسسة.</p>
    ${table(['الطالب', 'المقرر والتاريخ', 'التصحيح والسبب', 'طلبه', 'القرار'], list.map((c) => row(c, new Map((crs || []).map((x) => [x.id, x])), people)))}
    <p id="corMsg" class="small"></p></div>`;
}

export function bind() {
  const decide = (accept) => async (id) => {
    const { error } = await decideCorrection(id, accept, field('cnote', id)?.value || '');
    if (error) $('corMsg').innerHTML = errText(error); else render();
  };
  onData('caccept', decide(true));
  onData('creject', decide(false));
}
