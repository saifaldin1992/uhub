// Institution admin and registration office: one course — details and teacher, weekly timetable, exams, enrolled students.
import * as st from '../../data/structure.js';
import { teachers, students } from '../../data/members.js';
import { $, qsa, onData, putWhenReady } from '../../core/dom.js';
import { state, officeInst } from '../../core/state.js';
import { errText } from '../../core/ui.js';
import { render, navigate } from '../../app/router.js';
import * as parts from './course-parts.js';

let studentsByUid = new Map();
let group = [];   // active students of the course's faculty, for group enrolment

export async function view() {
  const id = state.param;
  const code = officeInst();
  const { data: c } = id ? await st.course(id) : { data: null };
  if (!c) return `${errText({ message: 'اختر مقرراً من القائمة.' })}<button id="backList">المقررات</button>`;
  const [{ data: tch }, { data: stu }, { data: meets }, { data: exs }, { data: enr }, { data: depts }, { data: termList }] = await Promise.all([
    teachers(code), students(code), st.meetings(id), st.exams(id), st.enrollments(id), st.departments(code), st.terms(code),
  ]);
  const deptOpts = { '': '— بدون قسم —', ...Object.fromEntries((depts || []).filter((d) => d.faculty_code === c.faculty_code).map((d) => [d.id, d.name])) };
  studentsByUid = new Map((stu || []).map((s) => [s.person.uid, s.person]));
  group = (stu || []).filter((s) => s.faculty_code === c.faculty_code && s.status === 'active');
  const people = new Map((stu || []).map((s) => [s.person_id, s.person]));
  const tOpts = { '': 'بدون مدرّس', ...Object.fromEntries((tch || []).map((t) => [t.person_id, t.person.full_name])) };
  document.getElementById('pageTitle').textContent = c.name;
  return `<p id="courseMsg" class="small"></p><button class="ghost" id="backList">كل المقررات</button><div class="mt-2"></div>
    ${parts.infoCard(c, tOpts, deptOpts)}${parts.meetingsCard(meets || [])}${parts.examsCard(exs || [])}
    ${parts.enrollmentsCard(enr || [], people, termList || [])}
    ${parts.bulkCard([...new Set(group.map((s) => s.section).filter(Boolean))].sort(), termList || [])}`;
}

const report = ({ data, error }) => {
  if (error || (Array.isArray(data) && !data.length)) {
    $('courseMsg').innerHTML = errText(error || { message: 'لم يتم التغيير.' });
    window.scrollTo(0, 0);
  } else render();
};

function bindInfo(id) {
  $('ciSave').onclick = async () => report(await st.updateCourse(id,
    { name: $('ciName').value.trim(), credits: Number($('ciCredits').value) || 0, teacher_id: $('ciTeacher').value || null,
      department_id: $('ciDept').value || null, stage: Number($('ciStage').value) || null }));
  $('ciDelete').onclick = async (e) => {
    const btn = e.currentTarget;
    if (!btn.dataset.armed) { btn.dataset.armed = '1'; btn.textContent = 'تأكيد حذف المقرر (فقط إن لم تكن له سجلات طلاب)'; btn.className = 'danger'; return; }
    const { error } = await st.deleteCourse(id);
    if (error) report({ error }); else navigate('instcourses');
  };
}

function bindTimetable(id) {
  $('mAdd').onclick = async () => report(await st.addMeeting({ course_id: id, day_of_week: Number($('mDay').value),
    start_time: $('mStart').value, end_time: $('mEnd').value, room: $('mRoom').value.trim() || null }));
  onData('delmeet', async (mid) => report(await st.deleteMeeting(mid)));
  $('xAdd').onclick = async () => report(await st.addExam({ course_id: id, exam_date: $('xDate').value,
    start_time: $('xStart').value, room: $('xRoom').value.trim() || null }));
  onData('delexam', async (xid) => report(await st.deleteExam(xid)));
}

function bindBulk(id) {
  $('bAdd').onclick = async () => {
    const level = Number($('bLevel').value), section = $('bSection').value, sem = $('bSem').value.trim();
    const courseSec = $('bCourseSec').value.trim();
    const rows = group.filter((s) => s.level === level && (!section || s.section === section))
      .map((s) => ({ student_id: s.person_id, course_id: id, semester: sem, section: courseSec || s.section?.trim().slice(0, 10) || null }));
    if (!rows.length) { report({ error: { message: 'لا يوجد طلاب مستمرون بهذه المرحلة والشعبة في كلية المقرر.' } }); return; }
    const { error } = await st.enrollMany(rows);
    if (error) { report({ error }); return; }
    await render();
    putWhenReady('courseMsg', `<span class="ok">تم تسجيل المجموعة (${rows.length} طالب، ومن كان مسجلاً تُجووز).</span>`);
  };
}

function bindEnrollments(id) {
  $('eAdd').onclick = async () => {
    const p = studentsByUid.get($('eUid').value.replace(/\s+/g, ''));
    if (!p) { report({ error: { message: 'لا يوجد طالب بهذا الرقم في مؤسستك.' } }); return; }
    const own = group.find((s) => s.person_id === p.id)?.section?.trim().slice(0, 10);
    const res = await st.enroll(p.id, id, $('eSem').value.trim(), $('eSec').value.trim() || own || null);
    if (res.error && /duplicate|unique/.test(res.error.message)) res.error = { message: 'الطالب مسجل في هذا المقرر لهذا الفصل.' };
    report(res);
  };
  qsa('[data-esec]').forEach((el) => {
    el.onchange = async () => {
      const [sid, sem] = el.dataset.esec.split('|');
      const { error } = await st.setEnrollmentSection(sid, id, sem, el.value.trim() || null);
      if (!$('courseMsg')) return;   // the screen was left (the change fires on blur)
      if (error) report({ error }); else $('courseMsg').innerHTML = '<span class="ok">حُفظت الشعبة.</span>';
    };
  });
  onData('unenroll', async (value) => {
    const [sid, sem] = value.split('|');
    report(await st.unenroll(sid, id, sem));
  });
}

export function bind() {
  $('backList').onclick = () => navigate('instcourses');
  const id = state.param;
  if (!id || !$('ciSave')) return;
  bindInfo(id);
  bindTimetable(id);
  bindEnrollments(id);
  bindBulk(id);
}
