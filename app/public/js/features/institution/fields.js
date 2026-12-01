// «الحقول» (migration 0058): the fields of the institution's people, in sections — common (everyone), students, teaching
// staff, administrative staff, external lecturers. System fields: shown or hidden, hint only. The institution's own fields:
// add, edit, required, hint, shown, editable by the holder, sensitive, order, remove (a field with values is switched off).
// Common fields: the admin; students: the admin and the registration office; staff sections: the admin and HR.
import { fieldsList, saveField, moveField, removeField, fieldsMissing } from '../../data/fields.js';
import { $, onData } from '../../core/dom.js';
import { officeInst, adminOf, registrarOf, hrOf } from '../../core/state.js';
import { errText } from '../../core/ui.js';
import { render } from '../../app/router.js';
import { fieldRow, fieldForm, readForm, SECTIONS } from './fields-parts.js';

let section = 'common';
let editing = null;   // the id of the field being edited, or 'new'

const canManage = (code, s) => adminOf().includes(code) || (s === 'student' && registrarOf().includes(code))
  || (['teaching', 'staff', 'external'].includes(s) && hrOf().includes(code));

export async function view() {
  const code = officeInst();
  const [{ data, error }, { data: missing }] = await Promise.all([fieldsList(code), fieldsMissing(code)]);
  if (error) return errText(error);
  const miss = Object.fromEntries((missing || []).map((m) => [m.field_id, m.missing]));
  const list = (data || []).filter((f) => f.section === section && f.active);
  const manage = canManage(code, section);
  const tabs = Object.entries(SECTIONS).map(([k, l]) => `<button class="${k === section ? '' : 'ghost'}" data-fsec="${k}">${l}</button>`).join(' ');
  const edited = list.find((f) => f.id === editing);
  return `<div class="card"><h3>الحقول</h3>
      <p class="small muted">الحقل المشترك يظهر لكل أشخاص المؤسسة، وإخفاؤه يخفيه من الجميع. «حقل نظام» تعتمد عليه المنصة: يُظهر ويُخفى ولا
        يُحذف. الحقل الذي فيه بيانات يُوقَف ولا يُحذف، وتبقى بياناته محفوظة.</p>
      <div class="row start">${tabs}</div></div>
    <div class="card"><h3>${SECTIONS[section]}</h3>
      ${list.length ? list.map((f, i) => fieldRow(f, manage, i, list.length, miss[f.id])).join('') : '<p class="muted">لا توجد حقول.</p>'}
      <p id="fMsg" class="small"></p>
      ${manage ? (editing ? fieldForm(editing === 'new' ? { section, kind: 'text', visible: true } : edited) : '<button id="fNew">إضافة حقل</button>')
        : '<p class="small muted">هذا القسم يديره غيرك؛ يمكنك الاطلاع فقط.</p>'}</div>`;
}

export function bind() {
  const code = officeInst();
  const say = (e) => { $('fMsg').innerHTML = errText(e); };
  onData('fsec', (s) => { section = s; editing = null; render(); });
  if ($('fNew')) $('fNew').onclick = () => { editing = 'new'; render(); };
  onData('fedit', (id) => { editing = id; render(); });
  onData('fup', async (id) => { const r = await moveField(id, -1); if (r.error) say(r.error); else render(); });
  onData('fdown', async (id) => { const r = await moveField(id, 1); if (r.error) say(r.error); else render(); });
  onData('fvis', async (id, b) => {
    const { data } = await fieldsList(code);
    const f = (data || []).find((x) => x.id === id);
    const r = await saveField(code, { ...f, visible: b.dataset.on !== '1' });
    if (r.error) say(r.error); else render();
  });
  onData('fdel', async (id, b) => {
    if (!b.dataset.armed) { b.dataset.armed = '1'; b.textContent = 'تأكيد الإزالة'; b.className = 'danger'; return; }
    const r = await removeField(id);
    if (r.error) say(r.error); else render();
  });
  if ($('ffSave')) {
    $('ffSave').onclick = async () => {
      const f = readForm(editing === 'new' ? null : editing, section);
      if (!f.label || f.label.length < 2) { say({ message: 'اكتب اسم الحقل.' }); return; }
      const r = await saveField(code, f);
      if (r.error) say(r.error); else { editing = null; render(); }
    };
    $('ffCancel').onclick = () => { editing = null; render(); };
    $('ffKind').onchange = () => { $('ffChoicesBox').hidden = $('ffKind').value !== 'choice'; };
  }
}

