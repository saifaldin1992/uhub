// Institution admin (read-only for the registration office): units — colleges, institutes, centers — with two-digit codes
// used inside every university number (00 is the presidency).
import { faculties, saveFaculty, deleteFaculty } from '../../data/structure.js';
import { $, esc, field, onData } from '../../core/dom.js';
import { officeInst, isAdmin } from '../../core/state.js';
import { table, errText, options } from '../../core/ui.js';
import { UNIT_KINDS } from '../../core/labels.js';
import { render, navigate } from '../../app/router.js';

const readOnlyRow = (f) => `<tr><td class="id">${esc(f.code)}</td><td>${esc(f.name)}</td><td>${UNIT_KINDS[f.kind] || ''}</td><td></td></tr>`;
const row = (f) => `<tr><td class="id">${esc(f.code)}</td>
  <td><input data-facname="${esc(f.code)}" value="${esc(f.name)}"></td>
  <td><select data-fackind="${esc(f.code)}">${options(UNIT_KINDS, f.kind || 'college')}</select></td>
  <td><button class="ghost" data-facsave="${esc(f.code)}">حفظ</button>
    <button class="ghost" data-facdel="${esc(f.code)}">حذف</button>
    <button data-openfac="${esc(f.code)}">العميد والأقسام</button></td></tr>`;

export async function view() {
  const { data, error } = await faculties(officeInst());
  if (error) return errText(error);
  return `<div class="card"><h3>الكليات والمعاهد والمراكز</h3>
      <p class="small muted">رمز الوحدة رقمان (01–99) يدخلان في الرقم الجامعي لكل طالب ومدرّس، لذلك لا يتغير بعد الإنشاء.
        الرمز 00 لرئاسة المؤسسة (الموظفون). في الكلية أو المعهد المستقل تكون الوحدة 01.</p>
      ${table(['الرمز', 'الاسم', 'النوع', ''], (data || []).map(isAdmin() ? row : readOnlyRow))}<p id="facMsg" class="small"></p></div>
    ${isAdmin() ? addCard() : ''}`;
}

const addCard = () => `<div class="card"><h3>إضافة وحدة</h3><div class="grid form">
      <div><label for="nfKind">النوع</label><select id="nfKind">${options(UNIT_KINDS, 'college')}</select></div>
      <div><label for="nfCode">الرمز (رقمان)</label><input id="nfCode" inputmode="numeric" maxlength="2" class="w-s"></div>
      <div><label for="nfName">الاسم</label><input id="nfName" placeholder="مثلاً: كلية الطب"></div></div>
      <button class="mt-2" id="nfSave">إضافة</button><p id="nfMsg" class="small"></p></div>`;

const report = (el) => ({ data, error }) => {
  if (error || !data?.length) $(el).innerHTML = errText(error || { message: 'لم يتم التغيير.' }); else render();
};

export function bind() {
  if (!isAdmin()) return;   // the registration office reads faculties; only the admin changes them
  const code = officeInst();
  onData('openfac', (fac) => navigate('faculty', fac));
  $('nfSave').onclick = async () => {
    const fac = $('nfCode').value.trim();
    if (!/^\d{2}$/.test(fac) || fac === '00' || $('nfName').value.trim().length < 3) {
      $('nfMsg').innerHTML = '<span class="bad">أدخل رمزاً من رقمين (01–99) واسماً صحيحاً.</span>'; return;
    }
    report('nfMsg')(await saveFaculty(code, fac, $('nfName').value.trim(), $('nfKind').value));
  };
  onData('facsave', async (fac) => report('facMsg')(await saveFaculty(code, fac, field('facname', fac).value.trim(),
    field('fackind', fac).value)));
  onData('facdel', async (fac, btn) => {
    if (!btn.dataset.armed) { btn.dataset.armed = '1'; btn.textContent = 'تأكيد الحذف'; btn.className = 'danger'; return; }
    const res = await deleteFaculty(code, fac);
    if (res.error) res.error = { message: 'لا يمكن حذف كلية فيها طلاب أو مدرّسون أو مقررات.' };
    report('facMsg')(res);
  });
}
