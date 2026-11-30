// Teacher course workspace, second part: attendance summary per student, assignments, course announcements.
import { courseAttendance, assignmentsFor, addAssignment, deleteAssignment,
  courseAnnouncements, postCourseAnnouncement, deleteCourseAnnouncement } from '../../data/study.js';
import { $, esc, onData } from '../../core/dom.js';
import { fmtId } from '../../core/ids.js';
import { table, errText, fmtDate, fmtDateTime } from '../../core/ui.js';
import { absenceStats, absenceLevel, pct } from '../../core/academic.js';
import { render } from '../../app/router.js';

function summaryCard(students, records) {
  const rows = students.map(({ id, p }) => {
    const s = absenceStats(records.filter((r) => r.student_id === id));
    return `<tr><td>${esc(p?.full_name || '—')}<br><span class="small muted id">${fmtId(p?.uid)}</span></td>
      <td>${s.present}</td><td>${s.absent}</td><td>${s.excused}</td><td><span class="${absenceLevel(s.rate)}">${pct(s.rate)}</span></td></tr>`;
  });
  return `<div class="card"><h3>سجل الحضور طوال الفترة</h3>${table(['الطالب', 'حضور', 'غياب', 'بعذر', 'نسبة الغياب'], rows)}</div>`;
}

function assignmentsCard(list, allowed) {
  const rows = list.map((a) => `<tr><td><b>${esc(a.title)}</b><br><span class="small pre">${esc(a.description || '')}</span></td>
    <td class="small">${esc(a.due_at ? fmtDateTime(a.due_at) : '—')}</td>
    <td>${allowed ? `<button class="ghost" data-asdel="${a.id}">حذف</button>` : ''}</td></tr>`);
  const form = allowed ? `<div class="grid form mt-2">
      <div><label for="asTitle">عنوان الواجب</label><input id="asTitle" maxlength="200"></div>
      <div><label for="asDue">آخر موعد</label><input id="asDue" type="datetime-local"></div></div>
    <label for="asDesc">التفاصيل</label><textarea id="asDesc" rows="2" maxlength="5000"></textarea>
    <button class="mt-2" id="asAdd">إضافة الواجب</button>` : '<p class="small muted">لا تملك صلاحية الواجبات. راجع إدارة مؤسستك.</p>';
  return `<div class="card"><h3>الواجبات</h3>${table(['الواجب', 'آخر موعد', ''], rows)}${form}</div>`;
}

function announcementsCard(list, allowed) {
  const rows = list.map((a) => `<tr><td class="small id">${esc(fmtDate(a.created_at))}</td>
    <td><b>${esc(a.title)}</b><br><span class="small pre">${esc(a.body || '')}</span></td>
    <td>${allowed ? `<button class="ghost" data-cadel="${a.id}">حذف</button>` : ''}</td></tr>`);
  const form = allowed ? `<label for="caTitle">إعلان لطلاب المقرر</label><input id="caTitle" maxlength="200" placeholder="العنوان">
    <textarea class="mt-1" id="caBody" rows="2" maxlength="5000" placeholder="النص"></textarea><button class="mt-2" id="caSend">نشر</button>`
    : '<p class="small muted">لا تملك صلاحية الإعلانات. راجع إدارة مؤسستك.</p>';
  return `<div class="card"><h3>إعلانات المقرر</h3>${table(['التاريخ', 'الإعلان', ''], rows)}${form}</div>`;
}

export async function extrasView(courseId, students, perms) {
  const [{ data: att }, { data: asg }, { data: ann }] = await Promise.all([
    courseAttendance(courseId), assignmentsFor([courseId]), courseAnnouncements(courseId),
  ]);
  return `${summaryCard(students, att || [])}${assignmentsCard(asg || [], perms.includes('assignments'))}
    ${announcementsCard(ann || [], perms.includes('announcements'))}<p id="extraMsg" class="small"></p>`;
}

const report = ({ error }) => { if (error) { $('extraMsg').innerHTML = errText(error); } else render(); };

export function bindExtras(courseId) {
  if ($('asAdd')) {
    $('asAdd').onclick = async () => report(await addAssignment({ course_id: courseId, title: $('asTitle').value.trim(),
      description: $('asDesc').value.trim() || null, due_at: $('asDue').value ? new Date($('asDue').value).toISOString() : null }));
  }
  if ($('caSend')) $('caSend').onclick = async () => report(await postCourseAnnouncement(courseId, $('caTitle').value, $('caBody').value));
  onData('asdel', async (id) => report(await deleteAssignment(id)));
  onData('cadel', async (id) => report(await deleteCourseAnnouncement(id)));
}
