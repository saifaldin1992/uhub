// Institution admin (docs/cards C2, C4): how the institution numbers its cards — an optional prefix, the first number and
// the number of digits — and whether a record may hold two open cards. After the first card the prefix and the digits are
// fixed and the next number can only move forward; numbers are never reused.
import { settings, saveSettings, saveFees } from '../../data/cards.js';
import { $, esc } from '../../core/dom.js';
import { officeInst, adminOf } from '../../core/state.js';
import { errText } from '../../core/ui.js';
import { render } from '../../app/router.js';

const sample = (prefix, n, digits) => `${prefix || ''}${String(n).padStart(digits, '0')}`;

export async function view() {
  const code = officeInst();
  if (!adminOf().includes(code)) return errText({ message: 'إعدادات البطاقات لمسؤول المؤسسة فقط.' });
  const { data } = await settings(code);
  const s = data || { prefix: '', start_no: 1, digits: 6, last_no: 0, allow_two_active: false };
  const used = s.last_no > 0;
  const next = Math.max(s.last_no + 1, s.start_no);
  return `<div class="card"><h3>ترقيم البطاقات</h3>
    <p class="small muted">رقم البطاقة تسلسل خاص بالمؤسسة ومنفصل تماماً عن رقم الشخص، ولا يُعاد استخدامه حتى لو أُلغيت البطاقة.
      ${used ? `صدرت بطاقات حتى الرقم ${esc(sample(s.prefix, s.last_no, s.digits))}:
        البادئة وعدد الخانات ثابتان، والرقم التالي يُرفع فقط.` : ''}</p>
    <div class="grid form">
      <div><label for="csPrefix">البادئة (اختيارية، حتى 6 أحرف إنجليزية أو أرقام)</label>
        <input id="csPrefix" dir="ltr" maxlength="6" value="${esc(s.prefix)}" ${used ? 'disabled' : ''} placeholder="UB-"></div>
      <div><label for="csStart">${used ? 'الرقم التالي' : 'رقم البداية'}</label><input id="csStart" type="number" min="1" value="${next}"></div>
      <div><label for="csDigits">عدد الخانات</label>
        <input id="csDigits" type="number" min="1" max="10" value="${esc(s.digits)}" ${used ? 'disabled' : ''}></div></div>
    <label class="row mt-2"><input type="checkbox" id="csTwo" ${s.allow_two_active ? 'checked' : ''}> السماح ببطاقتين مفتوحتين للسجل نفسه</label>
    <p class="small">مثال الرقم التالي: <b class="id" dir="ltr" id="csSample">${esc(sample(s.prefix, next, s.digits))}</b></p>
    <button id="csSave">حفظ</button><p id="csMsg" class="small"></p></div>
  <div class="card"><h3>غرامات البطاقة</h3>
    <p class="small muted">أول بطاقة لكل رقم مجانية. الغرامة على بدل الفاقد أو التالف، وعلى تغيير الصورة بطلب صاحبها (0 = مجاناً).
      غرامة الطالب تُضاف إلى سجله المالي، والموظف يقدّم رقم وصل الدفع.</p>
    <div class="grid form"><div><label for="cfReplace">بدل فاقد أو تالف (د.ع)</label>
      <input id="cfReplace" type="number" min="0" step="250" value="${esc(s.replace_fee_iqd ?? 0)}"></div>
      <div><label for="cfPhoto">تغيير الصورة (د.ع)</label><input id="cfPhoto" type="number" min="0" step="250" value="${esc(s.photo_fee_iqd ?? 0)}"></div></div>
    <button id="cfSave">حفظ الغرامات</button><p id="cfMsg" class="small"></p></div>`;
}

export function bind() {
  if (!$('csSave')) return;
  const show = () => { $('csSample').textContent = sample($('csPrefix').value, Number($('csStart').value) || 1, Number($('csDigits').value) || 1); };
  ['csPrefix', 'csStart', 'csDigits'].forEach((id) => { $(id).oninput = show; });
  $('csSave').onclick = async () => {
    const { error } = await saveSettings(officeInst(), { prefix: $('csPrefix').value.trim(), start: Number($('csStart').value),
      digits: Number($('csDigits').value), allowTwo: $('csTwo').checked });
    if (error) $('csMsg').innerHTML = errText(error); else render();
  };
  $('cfSave').onclick = async () => {
    const { error } = await saveFees(officeInst(), Number($('cfReplace').value) || 0, Number($('cfPhoto').value) || 0);
    if (error) $('cfMsg').innerHTML = errText(error); else render();
  };
}
