// Institution admin and registration office: the academic calendar (holidays, exam periods, registration, events).
import { calendarEvents, addCalendarEvent, deleteCalendarEvent } from '../../data/structure.js';
import { $, esc, onData } from '../../core/dom.js';
import { officeInst } from '../../core/state.js';
import { table, errText, options, fmtDate } from '../../core/ui.js';
import { CALENDAR_KINDS } from '../../core/labels.js';
import { render } from '../../app/router.js';

const when = (e) => `${esc(fmtDate(e.starts_on))}${e.ends_on && e.ends_on !== e.starts_on ? ` – ${esc(fmtDate(e.ends_on))}` : ''}`;

export async function view() {
  const { data, error } = await calendarEvents(officeInst());
  if (error) return errText(error);
  const rows = (data || []).map((e) => `<tr><td class="small">${when(e)}</td><td><b>${esc(e.title)}</b></td>
    <td><span class="pill">${CALENDAR_KINDS[e.kind]}</span></td><td><button class="ghost" data-evdel="${e.id}">حذف</button></td></tr>`);
  return `<div class="card"><h3>التقويم الأكاديمي</h3>
      <p class="small muted">يظهر للطلاب والمدرّسين في صفحاتهم الرئيسية ضمن "قريباً".</p>
      ${table(['التاريخ', 'المناسبة', 'النوع', ''], rows)}</div>
    <div class="card"><h3>إضافة مناسبة</h3><div class="grid form">
      <div><label for="evTitle">العنوان</label><input id="evTitle" maxlength="200" placeholder="مثلاً: امتحانات نهاية الفصل"></div>
      <div><label for="evKind">النوع</label><select id="evKind">${options(CALENDAR_KINDS, 'event')}</select></div>
      <div><label for="evStart">من</label><input id="evStart" type="date"></div>
      <div><label for="evEnd">إلى (اختياري)</label><input id="evEnd" type="date"></div></div>
      <button class="mt-2" id="evAdd">إضافة</button><p id="evMsg" class="small"></p></div>`;
}

export function bind() {
  const done = ({ data, error }) => (error || !data?.length ? ($('evMsg').innerHTML = errText(error || { message: 'لم يتم التغيير.' })) : render());
  $('evAdd').onclick = async () => {
    if ($('evTitle').value.trim().length < 3 || !$('evStart').value) { $('evMsg').innerHTML = errText({ message: 'اكتب العنوان وتاريخ البداية.' }); return; }
    done(await addCalendarEvent({ institution_code: officeInst(), title: $('evTitle').value.trim(), kind: $('evKind').value,
      starts_on: $('evStart').value, ends_on: $('evEnd').value || null }));
  };
  onData('evdel', async (id, btn) => {
    if (!btn.dataset.armed) { btn.dataset.armed = '1'; btn.textContent = 'تأكيد الحذف'; btn.className = 'danger'; return; }
    done(await deleteCalendarEvent(id));
  });
}
