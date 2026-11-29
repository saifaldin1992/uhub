// Sign-in with the unified 16-digit number.
import { signIn } from '../../data/auth.js';
import { settings } from '../../data/platform.js';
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
  const { error } = await signIn(uid, $('pw').value);
  e.submitter.disabled = false;
  if (error) { $('loginMsg').textContent = 'بيانات الدخول غير صحيحة.'; return; }
  await loadMe();
}

/** Maintenance message and support contact set by the platform owner. */
export function platformNotes(s) {
  const maint = s.maintenance_message ? `<div class="card notice narrow-notice"><b>${esc(s.maintenance_message)}</b></div>` : '';
  const contact = [s.support_email, s.support_phone].filter(Boolean).map((x) => `<span class="id">${esc(x)}</span>`).join(' · ');
  return { maint, support: contact ? `<p class="small muted center">الدعم الفني: ${contact}</p>` : '' };
}

export async function renderLogin(msg = '') {
  setShell(false);
  document.title = pageTitle();
  const notes = platformNotes(await settings());
  main.innerHTML = notes.maint + formHtml(msg) + notes.support;
  $('toRequest').onclick = renderRequestForm;
  $('loginForm').onsubmit = submit;
}
