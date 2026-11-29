// Teacher: my courses, with grade entry and today's attendance per enrolled student.
import { sb } from '../../core/config.js';
import { esc, qs, onData } from '../../core/dom.js';
import { fmtId } from '../../core/ids.js';
import { state } from '../../core/state.js';
import { table, errText, today } from '../../core/ui.js';

const key = (x) => `${x.student_id}|${x.course_id}|${x.semester}`;

async function load() {
  const { data: courses } = await sb.from('courses').select('*').eq('teacher_id', state.me.person.id);
  if (!courses?.length) return { courses: [] };
  const ids = courses.map((c) => c.id);
  const [{ data: enr }, { data: grades }] = await Promise.all([
    sb.from('enrollments').select('*').in('course_id', ids),
    sb.from('grades').select('*').in('course_id', ids),
  ]);
  const sids = [...new Set((enr || []).map((e) => e.student_id))];
  const { data: people } = sids.length ? await sb.from('persons').select('id,uid,full_name').in('id', sids) : { data: [] };
  return {
    courses, enr: enr || [],
    people: new Map((people || []).map((p) => [p.id, p])),
    grades: new Map((grades || []).map((g) => [key(g), g])),
  };
}

function studentRow(e, d) {
  const k = key(e), g = d.grades.get(k), p = d.people.get(e.student_id);
  return `<tr><td>${esc(p?.full_name)}<br><span class="small muted id">${fmtId(p?.uid)}</span></td>
    <td class="id">${esc(e.semester)}</td>
    <td><input type="number" min="0" max="100" class="w-s" data-score="${k}" value="${esc(g?.score ?? '')}"></td>
    <td><input type="checkbox" data-pub="${k}" ${g?.published ? 'checked' : ''}></td>
    <td><button data-save="${k}">حفظ</button></td>
    <td><button class="ghost" data-att="${k}|present">حاضر</button> <button class="ghost" data-att="${k}|absent">غائب</button></td></tr>`;
}

export async function view() {
  const d = await load();
  if (!d.courses.length) return '<div class="card muted">لا توجد مقررات مسندة إليك.</div>';
  const heads = ['الطالب', 'الفصل', 'العلامة', 'منشورة', '', 'الحضور اليوم'];
  return d.courses.map((c) => `<div class="card"><h3>${esc(c.name)} <span class="muted small id">${esc(c.code)}</span></h3>
    ${table(heads, d.enr.filter((e) => e.course_id === c.id).map((e) => studentRow(e, d)))}
    <p class="small" data-msg="${c.id}"></p></div>`).join('');
}

const say = (courseId, html) => { const el = qs(`[data-msg="${courseId}"]`); if (el) el.innerHTML = html; };

async function saveGrade(k) {
  const [student_id, course_id, semester] = k.split('|');
  const v = qs(`[data-score="${k}"]`).value;
  const published = qs(`[data-pub="${k}"]`).checked;
  const { error } = await sb.from('grades').upsert({ student_id, course_id, semester, score: v === '' ? null : Number(v), published });
  say(course_id, error
    ? errText({ message: 'لم يُحفظ: لا تملك صلاحية إدخال العلامات أو القيمة غير صحيحة.' })
    : '<span class="ok">تم حفظ العلامة</span>');
}

async function recordAttendance(value) {
  const [student_id, course_id, , status] = value.split('|');
  const { error } = await sb.from('attendance')
    .insert({ student_id, course_id, on_date: today(), status, recorded_by: state.me.person.id });
  say(course_id, error
    ? errText({ message: 'لم يُسجَّل: لا تملك صلاحية تسجيل الغياب.' })
    : `<span class="ok">تم تسجيل: ${status === 'present' ? 'حاضر' : 'غائب'}</span>`);
}

export function bind() {
  onData('save', saveGrade);
  onData('att', recordAttendance);
}
