// Public form: an institution applies to open an account. The platform owner reviews it.
import { submitJoinRequest, settings } from '../../data/platform.js';
import { $, main } from '../../core/dom.js';
import { GOV_NAMES, TYPE_NAMES } from '../../core/labels.js';
import { errText, options } from '../../core/ui.js';
import { setShell } from '../../shell/drawer.js';
import { renderLogin } from './login.js';

const formHtml = () => `<div class="card narrow wide">
  <h3 class="title-sm">طلب فتح حساب لمؤسسة تعليمية</h3>
  <p class="muted small">يراجع مالك المنصة الطلب، ويتواصل معكم عند الموافقة لتسليم حساب مسؤول المؤسسة.</p>
  <form id="reqForm">
    <label for="rqName">اسم المؤسسة</label><input id="rqName" required minlength="3" maxlength="200">
    <label for="rqType">النوع</label><select id="rqType">${options(TYPE_NAMES)}</select>
    <label for="rqGov">المحافظة</label><select id="rqGov">${options(GOV_NAMES)}</select>
    <label for="rqContact">اسم الشخص المسؤول عن الطلب</label><input id="rqContact" required minlength="3" maxlength="120">
    <label for="rqEmail">البريد الإلكتروني</label><input id="rqEmail" type="email" required maxlength="200" dir="ltr">
    <label for="rqPhone">رقم الهاتف</label><input id="rqPhone" inputmode="tel" required pattern="[0-9+ ]{7,20}" dir="ltr">
    <label for="rqMsg">ملاحظات (اختياري)</label><textarea id="rqMsg" rows="3" maxlength="2000"></textarea>
    <input id="rqWebsite" class="sr-trap" tabindex="-1" autocomplete="off" aria-hidden="true">
    <div class="row mt-2"><button type="submit">إرسال الطلب</button><button type="button" class="ghost" id="rqBack">رجوع</button></div>
  </form><p id="rqResult" class="small"></p></div>`;

const DONE = `<div class="notice card"><b>تم استلام طلبكم.</b>
  <p class="small">سيراجعه مالك المنصة ويتواصل معكم عبر البريد أو الهاتف.</p>
  <button class="ghost" id="rqDone">العودة إلى تسجيل الدخول</button></div>`;

const payload = () => ({
  institution_name: $('rqName').value.trim(), type: $('rqType').value, gov: $('rqGov').value,
  contact_name: $('rqContact').value.trim(), contact_email: $('rqEmail').value.trim(),
  contact_phone: $('rqPhone').value.trim(), message: $('rqMsg').value.trim() || null,
});

async function submit(e) {
  e.preventDefault();
  if ($('rqWebsite').value) { $('rqResult').innerHTML = '<span class="ok">تم استلام طلبكم.</span>'; return; } // bot trap
  e.submitter.disabled = true;
  const { error } = await submitJoinRequest(payload());
  e.submitter.disabled = false;
  if (error) {
    const tooMany = /too many/.test(error.message);
    const closed = /closed/.test(error.message);
    $('rqResult').innerHTML = errText({ message: closed ? 'طلبات الانضمام متوقفة مؤقتاً.' : tooMany
      ? 'أُرسلت طلبات كثيرة من هذا البريد اليوم، حاولوا غداً.'
      : 'تعذّر إرسال الطلب. تأكدوا من صحة البيانات.' });
    return;
  }
  $('reqForm').remove();
  $('rqResult').innerHTML = DONE;
  $('rqDone').onclick = () => renderLogin();
}

const CLOSED = `<div class="card narrow wide"><h3 class="title-sm">طلبات الانضمام متوقفة مؤقتاً</h3>
  <p class="muted small">لا نستقبل طلبات فتح حساب جديدة حالياً. يرجى المحاولة لاحقاً أو التواصل مع الدعم.</p>
  <button class="ghost" id="rqBack">رجوع</button></div>`;

export async function renderRequestForm() {
  setShell(false);
  const open = (await settings()).join_requests_open;
  main.innerHTML = open ? formHtml() : CLOSED;
  $('rqBack').onclick = () => renderLogin();
  if (!open) return;
  $('reqForm').onsubmit = submit;
}
