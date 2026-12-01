// Parts of the «الحقول» page: one field's row with its marks and actions, and the add/edit form.
import { $, esc } from '../../core/dom.js';
import { options } from '../../core/ui.js';

export const SECTIONS = { common: 'حقول مشتركة (الجميع)', student: 'حقول الطلاب', teaching: 'حقول الهيئة التدريسية',
  staff: 'حقول الموظفين الإداريين', external: 'حقول المحاضرين الخارجيين' };
export const KINDS = { text: 'نص', number: 'رقم', date: 'تاريخ', choice: 'قائمة اختيار', boolean: 'نعم / لا', phone: 'هاتف', email: 'بريد إلكتروني' };

const pill = (on, text, tone = '') => (on ? `<span class="pill ${tone}">${text}</span>` : '');

/** One field: name, type, marks (system, required, hidden, holder edits, sensitive, missing) and the actions. */
export function fieldRow(f, manage, i, n, missing) {
  const acts = manage ? `<div class="row">
      <button class="ghost" data-fvis="${f.id}" data-on="${f.visible ? '1' : ''}">${f.visible ? 'إخفاء' : 'إظهار'}</button>
      <button class="ghost" data-fedit="${f.id}">تعديل</button>
      ${i > 0 ? `<button class="ghost" data-fup="${f.id}" aria-label="إلى الأعلى">▲</button>` : ''}
      ${i < n - 1 ? `<button class="ghost" data-fdown="${f.id}" aria-label="إلى الأسفل">▼</button>` : ''}
      ${f.is_system ? '' : `<button class="ghost" data-fdel="${f.id}">إزالة</button>`}</div>` : '';
  return `<div class="row field-row ${f.visible ? '' : 'muted'}"><div class="grow"><b>${esc(f.label)}</b>
      <span class="small muted">· ${KINDS[f.kind] || esc(f.kind)}${f.kind === 'choice' && f.choices ? `: ${esc(f.choices.join('، '))}` : ''}</span><br>
      ${pill(f.is_system, 'حقل نظام')} ${pill(f.required, 'إجباري', 'warn')} ${pill(!f.visible, 'مخفي', 'bad')}
      ${pill(f.self_edit, 'يعدّله صاحبه', 'ok')} ${pill(f.sensitive, 'حساس', 'bad')}
      ${missing ? `<span class="small warn">ناقص عند ${missing}</span>` : ''}
      ${f.placeholder ? `<span class="small muted">«${esc(f.placeholder)}»</span>` : ''}</div>${acts}</div>`;
}

/** The add/edit form. A system field only takes the hint and visibility. */
export function fieldForm(f) {
  const sys = Boolean(f.is_system);
  const dis = sys ? 'disabled' : '';
  return `<div class="card mt-2"><h3>${f.id ? `تعديل «${esc(f.label)}»` : 'حقل جديد'}</h3>
    ${sys ? '<p class="small muted">حقل نظام: يتغير فيه «ماذا يُكتب» والإظهار فقط.</p>' : ''}
    <div class="grid form">
      <div><label for="ffLabel">اسم الحقل</label><input id="ffLabel" maxlength="60" value="${esc(f.label || '')}" ${dis}></div>
      <div><label for="ffKind">النوع</label><select id="ffKind" ${dis}>${options(KINDS, f.kind || 'text')}</select></div>
      <div><label for="ffHint">ماذا يُكتب (يظهر داخل الحقل)</label><input id="ffHint" maxlength="80" value="${esc(f.placeholder || '')}"></div></div>
    <div id="ffChoicesBox" ${f.kind === 'choice' ? '' : 'hidden'}><label for="ffChoices">الخيارات (خيار في كل سطر)</label>
      <textarea id="ffChoices" rows="4" ${dis}>${esc((f.choices || []).join('\n'))}</textarea></div>
    <div class="row start mt-1">
      <label class="row"><input type="checkbox" id="ffReq" ${f.required ? 'checked' : ''} ${dis}> إجباري</label>
      <label class="row"><input type="checkbox" id="ffVis" ${f.visible !== false ? 'checked' : ''}> ظاهر</label>
      <label class="row"><input type="checkbox" id="ffSelf" ${f.self_edit ? 'checked' : ''} ${dis}> يعدّله صاحب الحساب بنفسه</label>
      <label class="row"><input type="checkbox" id="ffSens" ${f.sensitive ? 'checked' : ''} ${dis}> حساس (للمخوَّلين فقط)</label></div>
    <div class="row mt-2"><button id="ffSave">حفظ</button><button class="ghost" id="ffCancel">إلغاء</button></div></div>`;
}

export function readForm(id, section) {
  return { id, section, label: $('ffLabel').value.trim(), kind: $('ffKind').value, placeholder: $('ffHint').value.trim(),
    choices: $('ffChoices').value.split('\n').map((x) => x.trim()).filter(Boolean), required: $('ffReq').checked,
    visible: $('ffVis').checked, self_edit: $('ffSelf').checked, sensitive: $('ffSens').checked };
}
