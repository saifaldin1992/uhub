// The institution's own fields of one person (migration 0058), in their file at the offices and in their own profile:
// each field by its type; a field the viewer may not change is shown read-only; a missing required field is marked.
import { personFields, setFieldValue } from '../../data/fields.js';
import { $, esc } from '../../core/dom.js';
import { errText, okText } from '../../core/ui.js';

let shown = [];
let owner = null;

const input = (f) => {
  const id = `pf-${f.field_id}`;
  const dis = f.can_edit ? '' : 'disabled';
  const ph = f.placeholder ? `placeholder="${esc(f.placeholder)}"` : '';
  const v = esc(f.value || '');
  if (f.kind === 'choice') {
    return `<select id="${id}" ${dis}><option value="">—</option>${(f.choices || []).map((c) =>
      `<option ${c === f.value ? 'selected' : ''}>${esc(c)}</option>`).join('')}</select>`;
  }
  if (f.kind === 'boolean') {
    return `<select id="${id}" ${dis}><option value="">—</option><option value="yes" ${f.value === 'yes' ? 'selected' : ''}>نعم</option>
      <option value="no" ${f.value === 'no' ? 'selected' : ''}>لا</option></select>`;
  }
  const type = { number: 'number', date: 'date', email: 'email', phone: 'tel' }[f.kind] || 'text';
  return `<input id="${id}" type="${type}" ${['phone', 'email', 'number'].includes(f.kind) ? 'dir="ltr"' : ''} value="${v}" ${ph} ${dis}>`;
};

/** HTML of the card ('' when the institution defined no field for this person). */
export async function personFieldsCard(personId, title = 'بيانات إضافية') {
  owner = personId;
  const { data } = await personFields(personId);
  shown = data || [];
  if (!shown.length) return '';
  const edit = shown.some((f) => f.can_edit);
  return `<div class="card"><h3>${esc(title)}</h3><div class="grid form">${shown.map((f) => `<div><label for="pf-${f.field_id}">${esc(f.label)}
      ${f.required ? '<span class="bad">*</span>' : ''}${f.sensitive ? ' <span class="pill bad">حساس</span>' : ''}</label>${input(f)}
      ${f.required && !f.value ? '<span class="small warn">ناقص</span>' : ''}</div>`).join('')}</div>
    ${edit ? '<button class="mt-2" id="pfSave">حفظ البيانات الإضافية</button>' : ''}<p id="pfMsg" class="small"></p></div>`;
}

export function bindPersonFields() {
  if (!$('pfSave')) return;
  $('pfSave').onclick = async () => {
    for (const f of shown.filter((x) => x.can_edit)) {
      const v = $(`pf-${f.field_id}`).value.trim();
      if (v === (f.value || '')) continue;
      const { error } = await setFieldValue(owner, f.field_id, v);
      if (error) { $('pfMsg').innerHTML = errText({ message: `${f.label}: ${error.message}` }); return; }
      f.value = v || null;
    }
    $('pfMsg').innerHTML = okText('حُفظت البيانات.');
  };
}
