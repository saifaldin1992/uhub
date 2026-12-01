// «الشعب» (migration 0066): the institution chooses how its sections are named — numbers (1، 2، 3) or letters (أ، ب، ج) —
// and adds its sections. Once the list has sections, every section field (a student's class section, his section in a
// course) offers them to choose from, and the database accepts only them. An empty list keeps the free text.
import { sectionSettings, saveSectionSettings } from '../../data/structure.js';
import { $, esc, onData, putWhenReady } from '../../core/dom.js';
import { officeInst, adminOf, registrarOf } from '../../core/state.js';
import { errText } from '../../core/ui.js';
import { render } from '../../app/router.js';

const LETTERS = ['أ', 'ب', 'ج', 'د', 'هـ', 'و', 'ز', 'ح', 'ط', 'ي', 'ك', 'ل', 'م', 'ن', 'س', 'ع', 'ف', 'ص', 'ق', 'ر', 'ش', 'ت', 'ث', 'خ',
  'ذ', 'ض', 'ظ', 'غ'];   // the order of sections in Iraqi schools and colleges (أبجد هوز)
const STYLES = { letters: 'حروف (أ، ب، ج…)', numbers: 'أرقام (1، 2، 3…)' };
const nth = (style, i) => (style === 'numbers' ? String(i + 1) : LETTERS[i] || `${LETTERS[i % LETTERS.length]}${Math.floor(i / LETTERS.length) + 1}`);

let draft = null;   // { style, names } being edited

export async function view() {
  const code = officeInst();
  const manage = adminOf().includes(code) || registrarOf().includes(code);
  if (!draft) draft = await sectionSettings(code);
  const chips = draft.names.map((n, i) => `<span class="pill">${esc(n)}${manage ? ` <button class="ghost" data-secdel="${i}"
    aria-label="إزالة الشعبة ${esc(n)}">×</button>` : ''}</span>`).join(' ');
  const styles = Object.entries(STYLES).map(([k, l]) => `<label class="row"><input type="radio" name="secStyle" value="${k}"
    ${draft.style === k ? 'checked' : ''} ${manage ? '' : 'disabled'}> ${l}</label>`).join('');
  return `<div class="card"><h3>الشعب</h3>
    <p class="small muted">تختار المؤسسة تسمية شعبها بالأرقام أو بالحروف، وتضيف شعبها. بعدها تُختار الشعبة من هذه القائمة في كل مكان
      (شعبة الطالب، وشعبته في كل مادة)، ولا يُقبل غيرها. ما دامت القائمة فارغة تُكتب الشعبة كتابةً حرة كما هو الآن.
      إزالة شعبة لا تغيّر من سُجّل فيها سابقاً.</p>
    <div class="row start">${styles}</div>
    <p class="mt-1">${chips || '<span class="muted">لا توجد شعب بعد: الكتابة حرة.</span>'}</p>
    ${manage ? `<div class="row start"><button class="ghost" id="secAdd">إضافة شعبة (${esc(nth(draft.style, draft.names.length))})</button>
      <button id="secSave">حفظ</button></div><p id="secMsg" class="small"></p>` : ''}</div>`;
}

export function bind() {
  if (!$('secSave')) { draft = null; return; }
  document.querySelectorAll('[name="secStyle"]').forEach((el) => {
    el.onchange = () => {   // the same number of sections, renamed in the new style
      draft = { style: el.value, names: draft.names.map((_, i) => nth(el.value, i)) };
      render();
    };
  });
  $('secAdd').onclick = () => {
    if (draft.names.length >= 60) { $('secMsg').innerHTML = errText({ message: 'ستون شعبة على الأكثر.' }); return; }
    let i = draft.names.length;
    while (draft.names.includes(nth(draft.style, i))) i += 1;
    draft.names.push(nth(draft.style, i)); render();
  };
  onData('secdel', (i) => { draft.names.splice(Number(i), 1); render(); });
  $('secSave').onclick = async () => {
    const { error } = await saveSectionSettings(officeInst(), draft.style, draft.names);
    if (error) { $('secMsg').innerHTML = errText(error); return; }
    draft = null; await render();
    putWhenReady('secMsg', '<span class="ok">حُفظت الشعب.</span>');
  };
}
