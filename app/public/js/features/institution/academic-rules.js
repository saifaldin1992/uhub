// «القواعد الدراسية» (migration 0076): the two rules each institution sets for exam rounds and promotion. The rest of the rules
// are the same for every university (docs/sis/rounds-promotion.md) and are shown here so the office reads them in one place.
import { academicRules, saveAcademicRules } from '../../data/rounds.js';
import { $ } from '../../core/dom.js';
import { officeInst, adminOf } from '../../core/state.js';
import { errText } from '../../core/ui.js';
import { render } from '../../app/router.js';

const FIXED = [
  'النجاح في المادة 50 فأكثر.',
  'الدور الثاني للراسب في الدور الأول وللغائب بعذر (يُحسب للغائب بعذر دوراً أول فلا يُطبَّق عليه حد الدرجة). الغائب بلا عذر راسب في المادة.',
  'الدور الثالث يُفتح بقرار وزاري لكل الجامعات، لمن لم ينجح في الدور الثاني.',
  'الترحيل بعد آخر دور: من رسب في عدد مواد لا يتجاوز الحد يُرحَّل ويحمل موادّه، ومن تجاوزه يعيد المرحلة بالمواد الراسبة فقط.',
  'المادة المحمّلة لا تُحسب ضمن رسوب المرحلة الجديدة، وتبقى محمّلة حتى ينجح فيها.',
];

export async function view() {
  const code = officeInst();
  const { data: r, error } = await academicRules(code);
  if (error) return errText(error);
  const edit = adminOf().includes(code);
  const capped = r.resit_cap !== null && r.resit_cap !== undefined;
  const form = edit ? `<div class="grid form">
      <div><label for="arCapMode">درجة الدور الثاني والثالث</label>
        <select id="arCapMode"><option value="asis" ${capped ? '' : 'selected'}>تُسجَّل كما هي</option>
          <option value="cap" ${capped ? 'selected' : ''}>بحد أعلى</option></select></div>
      <div><label for="arCap">الحد الأعلى</label>
        <input id="arCap" type="number" min="50" max="100" step="0.5" value="${capped ? Number(r.resit_cap) : 50}" ${capped ? '' : 'disabled'}></div>
      <div><label for="arCarry">عدد مواد التحميل المسموح</label>
        <input id="arCarry" type="number" min="0" max="10" value="${Number(r.max_carry)}"></div></div>
    <button id="arSave">حفظ القواعد</button><p id="arMsg" class="small"></p>`
    : `<p>درجة الدور الثاني والثالث: <b>${capped ? `بحد أعلى ${Number(r.resit_cap)}` : 'كما هي'}</b></p>
       <p>عدد مواد التحميل المسموح: <b>${Number(r.max_carry)}</b></p>`;
  return `<div class="card"><h3>القواعد الدراسية للمؤسسة</h3>
    <p class="small muted">تحددها المؤسسة، وتُطبَّق على نتائج الأدوار وقرارات الترحيل.</p>${form}</div>
    <div class="card"><h3>قواعد واحدة لكل الجامعات</h3><ul class="small">${FIXED.map((t) => `<li>${t}</li>`).join('')}</ul></div>`;
}

export function bind() {
  if (!$('arSave')) return;
  $('arCapMode').onchange = () => { $('arCap').disabled = $('arCapMode').value !== 'cap'; };
  $('arSave').onclick = async () => {
    const cap = $('arCapMode').value === 'cap' ? Number($('arCap').value) : null;
    const carry = Number($('arCarry').value);
    if (cap !== null && !(cap >= 50 && cap <= 100)) { $('arMsg').innerHTML = errText({ message: 'الحد الأعلى بين 50 و100.' }); return; }
    if (!(Number.isInteger(carry) && carry >= 0 && carry <= 10)) {
      $('arMsg').innerHTML = errText({ message: 'عدد مواد التحميل بين 0 و10.' }); return;
    }
    $('arSave').disabled = true;
    const { error } = await saveAcademicRules(officeInst(), cap, carry);
    if ($('arSave')) $('arSave').disabled = false;
    if (error) { $('arMsg').innerHTML = errText(error); return; }
    await render();
    if ($('arMsg')) $('arMsg').innerHTML = '<span class="ok">حُفظت القواعد.</span>';
  };
}
