// Creates an institution's admin account through the server-side function (it needs the service role).
import { sb } from '../../core/config.js';
import { $, esc } from '../../core/dom.js';
import { fmtId } from '../../core/ids.js';
import { errText } from '../../core/ui.js';

async function errorMessage(error) {
  try { return (await error.context.json()).error || error.message; } catch { return error.message; }
}

/** Shows the result in #adminResult. The temporary password is displayed once and stored nowhere readable. */
export async function createInstitutionAdmin(code, name, button, msgEl) {
  button.disabled = true;
  const { data, error } = await sb.functions.invoke('owner-create-admin', { body: { institution_code: code, full_name: name } });
  button.disabled = false;
  if (error) { msgEl.innerHTML = errText({ message: await errorMessage(error) }); return; }
  $('adminResult').innerHTML = `<div class="card notice"><h3>تم إنشاء حساب مسؤول المؤسسة ${esc(data.institution_code)}</h3>
    <p>الاسم: <b>${esc(data.full_name)}</b></p>
    <p>الرقم الموحد: <b class="id">${fmtId(data.uid)}</b></p>
    <p>كلمة المرور المؤقتة: <b class="id" id="tmpPw">${esc(data.temporary_password)}</b></p>
    <p class="small bad">تظهر هذه الكلمة مرة واحدة فقط. سلّمها للمسؤول بطريقة آمنة، وسيُطلب منه تغييرها عند أول دخول.</p></div>`;
  window.scrollTo(0, 0);
}
