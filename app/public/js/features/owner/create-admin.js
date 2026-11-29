// Creates an institution's admin account through the server-side function (it needs the service role).
import { createAdmin } from '../../data/platform.js';
import { $, esc } from '../../core/dom.js';
import { fmtId } from '../../core/ids.js';
import { errText } from '../../core/ui.js';

/** Shows the result in #adminResult and returns it (null on failure).
 *  The temporary password is displayed once and stored nowhere readable. */
export async function createInstitutionAdmin(code, name, button, msgEl) {
  button.disabled = true;
  const { data, error } = await createAdmin(code, name);
  button.disabled = false;
  if (error) { msgEl.innerHTML = errText(error); return null; }
  $('adminResult').innerHTML = `<div class="card notice"><h3>تم إنشاء حساب مسؤول المؤسسة ${esc(data.institution_code)}</h3>
    <p>الاسم: <b>${esc(data.full_name)}</b></p>
    <p>الرقم الموحد: <b class="id">${fmtId(data.uid)}</b></p>
    <p>كلمة المرور المؤقتة: <b class="id" id="tmpPw">${esc(data.temporary_password)}</b></p>
    <p class="small bad">تظهر هذه الكلمة مرة واحدة فقط. سلّمها للمسؤول بطريقة آمنة، وسيُطلب منه تغييرها عند أول دخول.</p></div>`;
  window.scrollTo(0, 0);
  return data;
}
