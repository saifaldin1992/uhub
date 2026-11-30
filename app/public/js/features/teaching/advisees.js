// Teacher as academic advisor (المرشد الأكاديمي): the advised students and, for the one picked, the advisor's notes.
// Notes are visible to the student and to the registration office.
import { myAdvisees, records, addRecord, deleteRecord } from '../../data/services.js';
import { $, esc, onData } from '../../core/dom.js';
import { STUDENT_STATUS } from '../../core/labels.js';
import { state } from '../../core/state.js';
import { fmtId } from '../../core/ids.js';
import { table, errText, fmtDate, today } from '../../core/ui.js';
import { render } from '../../app/router.js';

let picked = null;   // { person_id, full_name, ... }

async function notesCard(s) {
  const { data } = await records(s.person_id, 'advisor_note');
  const rows = (data || []).map((n) => `<tr><td class="id small">${esc(fmtDate(n.on_date))}</td>
    <td><b>${esc(n.title)}</b>${n.details ? `<br><span class="small pre">${esc(n.details)}</span>` : ''}</td>
    <td>${n.created_by === state.me.person.id ? `<button class="ghost" data-notedel="${n.id}">حذف</button>` : ''}</td></tr>`);
  return `<div class="card"><h3>ملاحظات الإرشاد: ${esc(s.full_name)}</h3>
    <label for="noteTitle">الموضوع</label><input id="noteTitle" maxlength="200" placeholder="مثلاً: تراجع في المعدل، تنبيه غياب">
    <label for="noteBody">الملاحظة والنصيحة</label><textarea id="noteBody" rows="3" maxlength="2000"></textarea>
    <button class="mt-2" id="noteAdd">إضافة ملاحظة</button><p id="noteMsg" class="small"></p>
    ${table(['التاريخ', 'الملاحظة', ''], rows)}</div>`;
}

export async function view() {
  const { data, error } = await myAdvisees();
  if (error) return errText(error);
  const list = data || [];
  if (!list.length) return '<div class="card"><p class="muted">لم يُسند إليك إرشاد أي طالب بعد.</p></div>';
  picked = list.find((s) => s.person_id === picked?.person_id) || null;
  const rows = list.map((s) => `<tr><td><b>${esc(s.full_name)}</b><br><span class="id small muted">${fmtId(String(s.uid).trim())}</span></td>
    <td>${esc(s.level)}${s.section ? ` / ${esc(s.section)}` : ''}</td><td>${STUDENT_STATUS[s.status] || esc(s.status)}</td>
    <td><button class="ghost" data-advisee="${s.person_id}">الملاحظات</button></td></tr>`);
  return `<div class="card"><h3>طلابي في الإرشاد <span class="pill">${list.length}</span></h3>
      ${table(['الطالب', 'المرحلة / الشعبة', 'الحالة', ''], rows)}</div>
    ${picked ? await notesCard(picked) : ''}`;
}

export function bind() {
  onData('advisee', async (id) => {
    picked = { person_id: id };
    await render();
    $('noteTitle')?.focus();
  });
  if (!$('noteAdd')) return;
  $('noteAdd').onclick = async () => {
    const { data, error } = await addRecord({ institution_code: state.me.teacher.institution_code, student_id: picked.person_id,
      category: 'advisor_note', title: $('noteTitle').value.trim(), details: $('noteBody').value.trim() || null, on_date: today(), open: false });
    if (error || !data?.length) $('noteMsg').innerHTML = errText(error || { message: 'لم تُحفظ.' }); else render();
  };
  onData('notedel', async (id) => { await deleteRecord(id); render(); });
}
