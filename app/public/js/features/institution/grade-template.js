// «مكوّنات الدرجة» (migration 0062): the institution's grade template — the components a course grade is made of (e.g. السعي 40،
// الامتحان النهائي 60), one to eight, totalling 100. The admin and the registration office edit it; the teachers enter each
// component and the course grade is their sum. A component left out is switched off; its scores stay.
import { gradeTemplate, saveGradeTemplate } from '../../data/grades.js';
import { $, esc, qsa, onData, putWhenReady } from '../../core/dom.js';
import { officeInst, adminOf, registrarOf } from '../../core/state.js';
import { errText } from '../../core/ui.js';
import { render } from '../../app/router.js';

let rows = null;   // the template being edited: [{ id, label, max }]

const total = () => rows.reduce((n, r) => n + (Number(r.max) || 0), 0);
const totalText = () => `المجموع: <b>${total()}</b> من 100${total() === 100 ? '' : ' — يجب أن يكون 100'}`;

function rowHtml(r, i) {
  return `<div class="row start gt-row">
    <input data-gtlabel="${i}" maxlength="40" value="${esc(r.label)}" placeholder="مثلاً: السعي" aria-label="اسم المكوّن">
    <input data-gtmax="${i}" type="number" min="1" max="100" step="0.5" class="w-s" value="${esc(r.max)}" aria-label="الدرجة القصوى">
    <button class="ghost" data-gtdel="${i}" aria-label="إزالة المكوّن">إزالة</button></div>`;
}

export async function view() {
  const code = officeInst();
  const manage = adminOf().includes(code) || registrarOf().includes(code);
  if (!rows) {
    const { data, error } = await gradeTemplate(code);
    if (error) return errText(error);
    rows = (data || []).map((c) => ({ id: c.id, label: c.label, max: Number(c.max_score) }));
  }
  const intro = `<p class="small muted">الدرجة النهائية لكل مادة مجموع هذه المكوّنات، ومجموعها 100. يُدخل التدريسي درجة كل مكوّن على الشاشة
    أو من ملف Excel يصدّره لمادته وشعبته. المكوّن الذي تزيله يُوقَف وتبقى درجاته محفوظة.
    ${rows.length ? '' : 'لا يوجد قالب بعد: يُدخل التدريسي الدرجة النهائية مباشرة كما هو الآن.'}</p>`;
  if (!manage) {
    return `<div class="card"><h3>مكوّنات الدرجة</h3>${intro}
      ${rows.map((r) => `<p>${esc(r.label)} <span class="id">${esc(r.max)}</span></p>`).join('')}</div>`;
  }
  return `<div class="card"><h3>مكوّنات الدرجة</h3>${intro}
    <div id="gtRows">${rows.map(rowHtml).join('')}</div>
    <p id="gtTotal" class="small">${totalText()}</p>
    <div class="row start"><button class="ghost" id="gtAdd">إضافة مكوّن</button><button id="gtSave">حفظ القالب</button>
      ${rows.some((r) => r.id) ? '<button class="ghost" id="gtOff">إيقاف القالب</button>' : ''}</div>
    <p id="gtMsg" class="small"></p></div>`;
}

export function bind() {
  if (!$('gtSave')) { rows = null; return; }
  const read = () => {
    qsa('[data-gtlabel]').forEach((el) => { rows[Number(el.dataset.gtlabel)].label = el.value; });
    qsa('[data-gtmax]').forEach((el) => { rows[Number(el.dataset.gtmax)].max = el.value; });
  };
  qsa('[data-gtmax]').forEach((el) => { el.oninput = () => { read(); $('gtTotal').innerHTML = totalText(); }; });
  $('gtAdd').onclick = () => {
    read();
    if (rows.length >= 8) { $('gtMsg').innerHTML = errText({ message: 'ثمانية مكوّنات على الأكثر.' }); return; }
    rows.push({ id: null, label: '', max: '' }); render();
  };
  onData('gtdel', (i) => { read(); rows.splice(Number(i), 1); render(); });
  if ($('gtOff')) {
    $('gtOff').onclick = async (ev) => {
      const b = ev.currentTarget;
      if (!b.dataset.armed) { b.dataset.armed = '1'; b.className = 'danger'; b.textContent = 'تأكيد: يعود الإدخال للدرجة النهائية مباشرة'; return; }
      const { error } = await saveGradeTemplate(officeInst(), []);
      if (error) { $('gtMsg').innerHTML = errText(error); return; }
      rows = null; await render();
      putWhenReady('gtMsg', '<span class="ok">أُوقف القالب؛ بقيت الدرجات المُدخلة محفوظة.</span>');
    };
  }
  $('gtSave').onclick = async () => {
    read();
    const items = rows.map((r) => ({ id: r.id, label: r.label.trim(), max: Number(r.max) }));
    if (!items.length) { $('gtMsg').innerHTML = errText({ message: 'أضف مكوّناً واحداً على الأقل.' }); return; }
    if (items.some((r) => r.label.length < 2 || !(r.max > 0))) { $('gtMsg').innerHTML = errText({ message: 'اكتب اسم كل مكوّن ودرجته.' }); return; }
    if (total() !== 100) { $('gtMsg').innerHTML = errText({ message: 'يجب أن يكون مجموع المكوّنات 100.' }); return; }
    const { error } = await saveGradeTemplate(officeInst(), items);
    if (error) { $('gtMsg').innerHTML = errText(error); return; }
    rows = null; await render();
    putWhenReady('gtMsg', '<span class="ok">حُفظ القالب.</span>');
  };
}
