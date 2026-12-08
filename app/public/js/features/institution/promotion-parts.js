// Pieces of the promotion screen: the decision labels, the choice of faculty, stage and semesters, and the preview table.
import { esc } from '../../core/dom.js';
import { fmtId } from '../../core/ids.js';
import { table, options } from '../../core/ui.js';

export const RESULT = {
  promoted: ['ناجح', 'ok'], carry: ['ناجح مع تحميل', 'warn'], repeat: ['راسب: يعيد المواد الراسبة', 'bad'],
  incomplete: ['غير مكتمل', ''], no_courses: ['لا مواد لهذه المرحلة', ''],
};
export const SKIP = {
  incomplete: 'نتائجه غير مكتملة (دور لم يُدخل أو لم يُنشر)', no_courses: 'لا مواد له في هذه المرحلة والفصول',
  no_record: 'لا رقم طالب نشط له', last_stage: 'المرحلة الأخيرة: يُسجَّل التخرج من ملف الطالب', already: 'طُبّق قراره من قبل',
};
export const decided = (r) => ['promoted', 'carry', 'repeat'].includes(r.result) && !(r.result !== 'repeat' && r.last_stage);

export function chooser(facs, sems, f) {
  const semBoxes = sems.length
    ? sems.map((s) => `<label class="row start"><input type="checkbox" data-psem="${esc(s)}" ${f.semesters.includes(s) ? 'checked' : ''}> ${esc(s)}</label>`)
      .join(' ')
    : '<span class="muted small">لا فصول مسجلة بعد.</span>';
  return `<div class="card"><h3>الترحيل بين المراحل</h3>
    <p class="small muted">بعد آخر دور امتحاني: اختر الكلية والمرحلة وفصول السنة الدراسية، ثم راجع القرار المقترح لكل طالب قبل تطبيقه.
      يُحسب القرار من مواد المرحلة نفسها فقط (المواد المحمّلة من مراحل سابقة لا تُحسب).</p>
    <div class="grid form">
      <div><label for="pFac">الكلية</label><select id="pFac">${options(facs, f.faculty)}</select></div>
      <div><label for="pStage">المرحلة</label><input id="pStage" type="number" min="1" max="7" value="${f.stage}"></div>
    </div>
    <p class="small mt-2">فصول السنة الدراسية:</p><div>${semBoxes}</div>
    <button class="mt-2" id="pShow">معاينة القرارات</button><p id="pMsg" class="small"></p></div>`;
}

function row(r) {
  const [label, tone] = RESULT[r.result] || [r.result, ''];
  const last = r.result !== 'repeat' && r.last_stage && decided({ ...r, last_stage: false })
    ? '<br><span class="small muted">المرحلة الأخيرة: يُسجَّل التخرج من ملفه</span>' : '';
  const failed = (r.failed_courses || []).map((c) => `${esc(c.name)} <span class="id">${esc(c.score ?? 'غ')}</span>`).join('، ');
  return `<tr><td><input type="checkbox" data-pick="${r.person_id}" ${decided(r) ? 'checked' : 'disabled'}
      aria-label="اختيار ${esc(r.full_name)}"></td>
    <td><b>${esc(r.full_name)}</b><br><span class="small muted id">${fmtId(r.uid)}</span></td>
    <td class="id">${r.courses}</td><td class="id">${r.failed}${r.pending ? ` <span class="small muted">(${r.pending} غير محسومة)</span>` : ''}</td>
    <td class="id">${r.carried || 0}</td>
    <td><span class="pill ${tone}">${label}</span>${last}</td><td class="small">${failed || '—'}</td></tr>`;
}

export function previewCard(rows) {
  const count = (k) => rows.filter((r) => r.result === k).length;
  const summary = Object.keys(RESULT).filter((k) => count(k)).map((k) => `${RESULT[k][0]}: <b>${count(k)}</b>`).join(' · ');
  return `<div class="card"><div class="row"><h3>القرارات المقترحة</h3><span class="small">${summary || 'لا طلاب'}</span></div>
    ${table(['', 'الطالب', 'المواد', 'الراسبة', 'محمّلة سابقاً', 'القرار', 'المواد الراسبة'], rows.map(row))}
    <div class="grid form mt-2">
      <div><label for="pNum">رقم قرار الترحيل (اختياري)</label><input id="pNum" maxlength="60"></div>
      <div><label for="pDate">تاريخ القرار</label><input id="pDate" type="date"></div></div>
    <button id="pApply">تطبيق القرارات على المحددين</button><p id="pApplyMsg" class="small"></p></div>`;
}
