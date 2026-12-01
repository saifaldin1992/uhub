// Dean / head: one student's academic record (read-only; the read is logged for the institution).
import { leaderStudentRecord } from '../../data/leader.js';
import { $, esc } from '../../core/dom.js';
import { fmtId } from '../../core/ids.js';
import { STUDENT_STATUS } from '../../core/labels.js';
import { state } from '../../core/state.js';
import { table, errText, printButton } from '../../core/ui.js';
import { weightedAverage, rating, pct } from '../../core/academic.js';
import { navigate } from '../../app/router.js';

export async function view() {
  const { data: r, error } = state.param ? await leaderStudentRecord(state.param) : { error: { message: 'اختر طالباً من القائمة.' } };
  if (error) return `${errText(error)}<button id="backList">الطلاب</button>`;
  const avg = weightedAverage(r.courses.map((c) => ({ score: c.score, credits: c.credits })));
  const rows = r.courses.map((c) => `<tr><td><b>${esc(c.name)}</b> <span class="small muted id">${esc(c.code)}</span></td>
    <td class="id">${esc(c.semester)}</td><td>${c.score === null ? '—' : `${esc(c.score)} · ${rating(c.score)}`}
      ${c.score !== null && !c.published ? '<br><span class="small muted">غير منشورة</span>' : ''}</td>
    <td>${c.sessions ? `<span dir="ltr">${esc(c.absent)} / ${esc(c.sessions)}</span>` : '—'}</td></tr>`);
  document.getElementById('pageTitle').textContent = r.full_name;
  return `<div class="card"><div class="row"><div><h3>${esc(r.full_name)}</h3>
      <span class="small muted"><span class="id">${fmtId(r.uid)}</span> · المرحلة ${esc(r.level)} · ${STUDENT_STATUS[r.status] || esc(r.status)}
      ${r.department ? ` · قسم ${esc(r.department)}` : ''}</span></div>
      <div>${printButton()} <button class="ghost no-print" id="backList">الطلاب</button></div></div>
    <p>${avg === null ? 'لا علامات بعد' : `المعدل: <b>${pct(avg)}</b> · ${rating(avg)}`}</p></div>
    <div class="card"><h3>المقررات والعلامات والغياب</h3>${table(['المقرر', 'الفصل', 'العلامة', 'الغياب'], rows)}
      <p class="small muted">العرض للاطلاع فقط. يُسجَّل في سجل المؤسسة، ولا يُبلَّغ الطالب.</p></div>`;
}

export const bind = () => { $('backList').onclick = () => navigate('leadstudents'); };
