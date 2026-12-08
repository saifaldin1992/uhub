// Teacher: one course workspace — attendance sheet for a chosen day and the grade book.
import { teacherOverview, attendanceOn, recordAttendanceMany, saveGrades, requestCorrection, myCorrections } from '../../data/study.js';
import { personsById } from '../../data/people.js';
import { $, esc, qs, qsa, onData, putWhenReady } from '../../core/dom.js';
import { DAYS } from '../../core/labels.js';
import { state } from '../../core/state.js';
import { errText, today } from '../../core/ui.js';
import { render, navigate } from '../../app/router.js';
import { hhmm, whenText, upcomingExams } from '../student/parts.js';
import { attendanceCard, gradesCard, gradeKey, correctionForm, sectionPicker, secKey } from './course-parts.js';
import { extrasView, bindExtras } from './course-extras.js';
import { sheetCard, bindSheet } from './grade-sheet.js';
import { gradeTemplate, gradeParts } from '../../data/grades.js';
import { roundsView, bindRounds } from './rounds.js';

let attDate = today();
let section = '';      // the section of this course shown (migration 0061: sections are per course); '' = all
let current = null;   // { course, enrollments, students }

function header(c, o) {
  const times = o.meetings.map((m) => `${DAYS[m.day_of_week]} <span class="id">${hhmm(m.start_time)}–${hhmm(m.end_time)}</span>`).join(' · ');
  const exam = upcomingExams(o.exams)[0];
  return `<div class="card"><div class="row"><div><h3>${esc(c.name)} <span class="id muted small">${esc(c.code)}</span></h3>
    <span class="small muted">${times || 'لا محاضرات'}${exam ? ` · امتحان ${whenText(exam.exam_date)}` : ''}</span></div>
    <button class="ghost" id="backList">مقرراتي</button></div></div>`;
}

export async function view() {
  const id = state.param;
  const o = await teacherOverview(state.me.person.id);
  const course = o.courses.find((c) => c.id === id);
  if (!course) { current = null; return `${errText({ message: 'اختر مقرراً من مقرراتك.' })}<button id="backList">مقرراتي</button>`; }
  const all = o.enrollments.filter((e) => e.course_id === id);
  const sections = [...new Set(all.map(secKey))].sort((a, b) => a.localeCompare(b, 'ar'));
  if (!sections.includes(section)) section = '';
  const enrollments = section ? all.filter((e) => secKey(e) === section) : all;
  const ids = [...new Set(enrollments.map((e) => e.student_id))];
  const [people, { data: att }, { data: corr }, { data: comps }, { data: gp }] = await Promise.all([personsById(ids), attendanceOn(id, attDate),
    myCorrections(id), gradeTemplate(course.institution_code), gradeParts(id)]);
  const pending = new Map((corr || []).filter((c) => c.status === 'pending').map((c) => [c.attendance_id, c.new_status]));
  const students = ids.map((sid) => ({ id: sid, p: people.get(sid) })).sort((a, b) => (a.p?.full_name || '').localeCompare(b.p?.full_name || '', 'ar'));
  const grades = new Map(o.grades.filter((g) => g.course_id === id).map((g) => [gradeKey(g), g]));
  const perms = state.me.teacher.permissions || [];
  current = { course, enrollments, students };
  document.getElementById('pageTitle').textContent = course.name;
  return `${header(course, { meetings: o.meetings.filter((m) => m.course_id === id), exams: o.exams.filter((x) => x.course_id === id) })}
    ${sectionPicker(sections, section, all)}
    ${attendanceCard(students, new Map((att || []).map((a) => [a.student_id, a])), attDate, perms.includes('attendance'), pending)}
    ${comps?.length && perms.includes('grades') ? sheetCard({ course, list: enrollments, people, grades, section,
    comps: comps.map((c) => ({ id: c.id, label: c.label, max: Number(c.max_score) })),
    parts: new Map((gp || []).map((p) => [`${p.student_id}|${p.semester}|${p.component_id}`, Number(p.score)])) })
    : gradesCard(enrollments, people, grades, perms.includes('grades'))}
    ${await roundsView(course, enrollments, people, grades, perms)}
    ${await extrasView(id, students, perms)}`;
}

async function saveAttendance() {
  const rows = current.students.map(({ id }) => ({ id, el: qs(`[name="a-${id}"]:checked`) })).filter((r) => r.el)
    .map(({ id, el }) => ({ student_id: id, course_id: current.course.id, on_date: attDate, status: el.value, recorded_by: state.me.person.id }));
  if (!rows.length) return;
  const { error } = await recordAttendanceMany(rows);
  if (error) $('attMsg').innerHTML = errText({ message: 'لم يُسجَّل الحضور: لا تملك الصلاحية أو أن المؤسسة غير نشطة.' });
  else { await render(); putWhenReady('attMsg', `<span class="ok">تم تسجيل حضور ${rows.length} طالب.</span>`); }
}

async function storeGrades(publishAll) {
  const rows = [];
  for (const e of current.enrollments) {
    const k = gradeKey(e);
    const v = qs(`[data-score="${k}"]`).value.trim();
    if (v === '') continue;
    const score = Number(v);
    if (!(score >= 0 && score <= 100)) { $('gradesMsg').innerHTML = errText({ message: 'كل علامة يجب أن تكون بين 0 و100.' }); return; }
    rows.push({ student_id: e.student_id, course_id: e.course_id, semester: e.semester, score,
      published: publishAll || qs(`[data-pub="${k}"]`).checked });
  }
  if (!rows.length) { $('gradesMsg').innerHTML = '<span class="bad">لا توجد علامات لحفظها.</span>'; return; }
  const { error } = await saveGrades(rows);
  if (error) { $('gradesMsg').innerHTML = errText({ message: 'لم تُحفظ: لا تملك صلاحية إدخال العلامات أو القيمة غير صحيحة.' }); return; }
  await render();
  putWhenReady('gradesMsg', `<span class="ok">تم حفظ ${rows.length} علامة${publishAll ? ' ونشرها' : ''}.</span>`);
}

export function bind() {
  $('backList').onclick = () => navigate('courses');
  if (!current) return;
  if ($('secPick')) $('secPick').onchange = () => { section = $('secPick').value; render(); };
  if ($('attDate')) $('attDate').onchange = () => { attDate = $('attDate').value || today(); render(); };
  if ($('attAll')) $('attAll').onclick = () => qsa('.seg input[value="present"]').forEach((el) => { el.checked = true; });
  if ($('attSave')) $('attSave').onclick = saveAttendance;
  onData('corr', (value) => {
    const [attId, status] = value.split('|');
    $('corrBox').innerHTML = correctionForm(status);
    $('corrSend').onclick = async () => {
      const { error } = await requestCorrection(Number(attId), $('corrStatus').value, $('corrReason').value);
      if (error) { $('attMsg').innerHTML = errText(error); return; }
      await render();
      putWhenReady('attMsg', '<span class="ok">أُرسل طلب التصحيح إلى إدارة المؤسسة.</span>');
    };
  });
  if ($('gradesSave')) $('gradesSave').onclick = () => storeGrades(false);
  if ($('gradesPublish')) $('gradesPublish').onclick = () => storeGrades(true);
  bindSheet();
  bindRounds();
  bindExtras(current.course.id);
}
