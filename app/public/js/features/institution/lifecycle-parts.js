// HTML of the student-record card: current affiliation, the step form, the internal transfer form and the history.
import { esc } from '../../core/dom.js';
import { RECORD_STATUS, RECORD_TONE, SHIFTS } from '../../core/labels.js';
import { fmtId } from '../../core/ids.js';
import { table, options, fmtDate, today } from '../../core/ui.js';

/** Steps the registration office records on an active record; the endings close the record for good (D14). */
export const STEPS = {
  PASSED: 'نجاح وترحيل إلى المرحلة التالية', FAILED: 'رسوب (يبقى في المرحلة نفسها)', REPEAT_STAGE: 'إعادة المرحلة',
  POSTPONED: 'تأجيل', INTERRUPTED: 'انقطاع', GRADUATED: 'تخرج', WITHDRAWN: 'انسحاب', DISMISSED_ACADEMIC: 'فصل لأسباب علمية',
  DISMISSED_DISCIPLINARY: 'فصل انضباطي', DEREGISTERED: 'ترقين قيد', TRANSFERRED_OUT: 'انتقال إلى مؤسسة أخرى',
};
/** A return after an ending is a new admission with a new number; the issue reason follows the ending. */
export const READMIT = { WITHDRAWN: 'READMISSION_AFTER_WITHDRAWAL', TRANSFERRED_OUT: 'READMISSION_AFTER_WITHDRAWAL',
  DISMISSED_ACADEMIC: 'READMISSION_AFTER_DISMISSAL', DISMISSED_DISCIPLINARY: 'READMISSION_AFTER_DISMISSAL',
  DEREGISTERED: 'READMISSION_AFTER_DEREGISTRATION', GRADUATED: 'NEW_PROGRAM' };

const decisionFields = (id) => `<div class="grid form">
  <div><label for="dn-${id}">رقم الأمر الإداري</label><input id="dn-${id}" maxlength="60"></div>
  <div><label for="dd-${id}">التاريخ</label><input id="dd-${id}" type="date" value="${today()}"></div>
  <div><label for="dt-${id}">ملاحظة</label><input id="dt-${id}" maxlength="500"></div></div>`;

const where = (e, units) => {
  if (!e) return '—';
  const u = units.get(e.unit_id);
  const d = e.department_id ? units.get(e.department_id) : null;
  return `${esc(u?.name_ar || '—')}${d ? ` · ${esc(d.name_ar)}` : ''} · المرحلة ${esc(e.stage ?? '—')} · ${SHIFTS[e.shift] || ''}`;
};

const change = (e) => `${e.from_status && e.from_status !== e.to_status ? `${RECORD_STATUS[e.from_status] || ''} ← ` : ''}`
  + `${RECORD_STATUS[e.to_status] || ''}`;

function history(r, why) {
  const rows = r.events.map((e) => `<tr><td class="id small">${esc(fmtDate(e.effective_on))}</td><td>${esc(why[e.event] || e.event)}</td>
    <td class="small">${change(e)}</td>
    <td class="small">${e.decision?.number ? `<span class="id">${esc(e.decision.number)}</span>` : ''} ${esc(e.note || '')}</td></tr>`);
  return table(['التاريخ', 'الحدث', 'الحالة', 'الأمر / الملاحظة'], rows);
}

function actions(r, unitOpts, deptOpts) {
  if (r.status === 'suspended') {
    return `<h4>مباشرة بعد التأجيل أو الانقطاع</h4>${decisionFields(r.id)}<button class="mt-2" data-step="${r.id}" data-event="RESUMED">مباشرة</button>`;
  }
  if (r.status !== 'active') return '';
  return `<h4>تسجيل حدث</h4><label for="ev-${r.id}">الحدث</label><select id="ev-${r.id}">${options(STEPS)}</select>${decisionFields(r.id)}
    <button class="mt-2" data-step="${r.id}">تسجيل</button>
    <h4 class="mt-2">انتقال داخلي (الرقم لا يتغير)</h4><div class="grid form">
      <div><label for="tu-${r.id}">الوحدة</label><select id="tu-${r.id}">${options(unitOpts)}</select></div>
      <div><label for="td-${r.id}">القسم</label><select id="td-${r.id}">${options(deptOpts, '')}</select></div>
      <div><label for="ts-${r.id}">الدراسة</label><select id="ts-${r.id}">${options(SHIFTS, r.enrollments[0]?.shift || 'morning')}</select></div></div>
    <button class="ghost mt-2" data-transfer="${r.id}">نقل</button>`;
}

/** The academic results that belong to this record (a readmitted student's earlier results stay with the earlier number). */
const results = (r) => {
  if (!r.grades?.length) return '<p class="small muted">لا توجد درجات مرتبطة بهذا السجل بعد.</p>';
  const avg = r.grades.reduce((a, g) => a + Number(g.score), 0) / r.grades.length;
  return `<p class="small">المقررات ذات الدرجة في هذا السجل: <b>${r.grades.length}</b> · المتوسط: <b>${avg.toFixed(1)}</b></p>`;
};

/** One student record: number, state, where the student studies now, the actions and the history. */
export function recordCard(r, units, why, unitOpts, deptOpts) {
  const ended = r.status === 'ended' ? `<p>انتهى في <span class="id">${esc(fmtDate(r.ended_on))}</span>: <b>${esc(why[r.end_reason] || r.end_reason)}</b></p>
    <p class="small muted">السجل لا يُعاد تفعيله. العودة تكون بقبول جديد ورقم جديد يرتبط بهذا السجل.</p>
    ${READMIT[r.end_reason] ? `<button data-readmit="${r.id}" data-reason="${READMIT[r.end_reason]}">قبول جديد برقم جديد</button>` : ''}` : '';
  return `<div class="card"><div class="row"><h3 class="id">${esc(fmtId(String(r.full_number).trim()))}</h3>
      <span class="pill ${RECORD_TONE[r.status]}">${RECORD_STATUS[r.status]}</span></div>
    <p class="small">${r.status === 'ended' ? 'آخر انتساب' : 'يدرس الآن في'}: ${where(r.enrollments.find((e) => !e.valid_to) || r.enrollments[0], units)}</p>
    ${results(r)}${ended}${actions(r, unitOpts, deptOpts)}<p id="lcMsg-${r.id}" class="small"></p>
    <h4 class="mt-2">تاريخ السجل</h4>${history(r, why)}</div>`;
}
