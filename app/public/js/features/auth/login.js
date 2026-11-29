// Sign-in with the unified 16-digit number.
import { sb, EMAIL_DOMAIN } from '../../core/config.js';
import { $, main, esc } from '../../core/dom.js';
import { validUid } from '../../core/ids.js';
import { pageTitle } from '../../core/brand.js';
import { setShell } from '../../shell/drawer.js';
import { loadMe } from '../../app/session.js';
import { renderRequestForm } from './request-form.js';

const formHtml = (msg) => `<div class="card narrow">
  <h3 class="center">تسجيل الدخول</h3>
  <form id="loginForm">
    <label for="uid">الرقم الموحد</label>
    <input id="uid" inputmode="numeric" autocomplete="username" required>
    <label for="pw">كلمة المرور</label>
    <input id="pw" type="password" autocomplete="current-password" required>
    <button class="w-full mt-2" type="submit">دخول</button>
  </form>
  <p id="loginMsg" class="bad small">${esc(msg)}</p>
  <hr>
  <button class="ghost w-full" id="toRequest">طلب فتح حساب لمؤسسة تعليمية</button></div>`;

async function submit(e) {
  e.preventDefault();
  const uid = $('uid').value.replace(/\s+/g, '');
  if (!validUid(uid)) {
    $('loginMsg').textContent = 'الرقم الموحد غير صالح (16 خانة مع خانة تحقق صحيحة).';
    return;
  }
  e.submitter.disabled = true;
  const { error } = await sb.auth.signInWithPassword({ email: `${uid}@${EMAIL_DOMAIN}`, password: $('pw').value });
  e.submitter.disabled = false;
  if (error) { $('loginMsg').textContent = 'بيانات الدخول غير صحيحة.'; return; }
  await loadMe();
}

export function renderLogin(msg = '') {
  setShell(false);
  document.title = pageTitle();
  main.innerHTML = formHtml(msg);
  $('toRequest').onclick = renderRequestForm;
  $('loginForm').onsubmit = submit;
}
