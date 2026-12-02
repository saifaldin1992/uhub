// Sign-in. On an institution link: the 9-digit university number (the institution number completes it);
// on the platform's own address: the full 16-digit number.
import { signIn, signInWithRecord } from '../../data/auth.js';
import { settings } from '../../data/platform.js';
import { $, main, esc } from '../../core/dom.js';
import { validUid } from '../../core/ids.js';
import { state } from '../../core/state.js';
import { fullNumber } from '../../core/tenant.js';
import { TYPE_NAMES } from '../../core/labels.js';
import { pageTitle } from '../../core/brand.js';
import { setShell } from '../../shell/drawer.js';
import { loadMe } from '../../app/session.js';
import { renderRequestForm } from './request-form.js';

const tenantHead = (t) => `<h2 class="center">${esc(t.name)}</h2>
  <p class="small muted center">${esc(TYPE_NAMES[t.type] || '')} · رقم المؤسسة <span class="id">${esc(t.number)}</span></p>`;

const formHtml = (msg, t) => `<div class="card narrow">${t ? tenantHead(t) : ''}
  <h3 class="center">تسجيل الدخول</h3>
  <form id="loginForm">
    <label for="uid">${t ? 'رقم السجل (11 رقماً)' : 'الرقم الكامل (18 خانة)'}</label>
    <input id="uid" inputmode="numeric" autocomplete="username" required>
    <label for="pw">كلمة المرور</label>
    <input id="pw" type="password" autocomplete="current-password" required>
    <button class="w-full mt-2" type="submit">دخول</button>
  </form>
  <p id="loginMsg" class="bad small">${esc(msg)}</p>
  ${t ? '' : '<hr><button class="ghost w-full" id="toRequest">طلب فتح حساب لمؤسسة تعليمية</button>'}</div>`;

async function submit(e) {
  e.preventDefault();
  const t = state.tenant;
  const uid = fullNumber($('uid').value, t?.number);
  if (!validUid(uid)) {
    $('loginMsg').textContent = t ? 'رقم السجل غير صالح (11 رقماً).' : 'الرقم غير صالح (18 خانة مع خانة تحقق صحيحة).';
    return;
  }
  e.submitter.disabled = true;
  // 18 digits: a record number by the standard, checked on the server; 16 digits: an account of the earlier format
  const link = t ? (t.slug || String(t.number).trim()) : uid.slice(0, 7);
  const { error } = uid.length === 18 ? await signInWithRecord(link, uid, $('pw').value) : await signIn(uid, $('pw').value);
  e.submitter.disabled = false;
  if (error) { $('loginMsg').textContent = signInError(error.message); return; }
  await loadMe();
}

/** What a failed sign-in tells the person: wrong details, too many attempts (0071), or the server not answering. */
function signInError(message = '') {
  if (/too many/i.test(message)) return 'محاولات دخول كثيرة. انتظر ربع ساعة ثم حاول مجدداً.';
  if (/busy|rate limit/i.test(message)) return 'الخادم مشغول بكثرة الدخول الآن. حاول مجدداً بعد دقيقة.';
  if (/invalid|credentials/i.test(message)) return 'بيانات الدخول غير صحيحة.';
  return 'تعذّر الاتصال بالخادم الآن. تحقق من الإنترنت وحاول مجدداً بعد قليل.';
}

/** Maintenance message and support contact set by the platform owner. */
export function platformNotes(s) {
  const maint = s.maintenance_message ? `<div class="card notice narrow-notice"><b>${esc(s.maintenance_message)}</b></div>` : '';
  const contact = [s.support_email, s.support_phone].filter(Boolean).map((x) => `<span class="id">${esc(x)}</span>`).join(' · ');
  return { maint, support: contact ? `<p class="small muted center">الدعم الفني: ${contact}</p>` : '' };
}

export async function renderLogin(msg = '') {
  setShell(false);
  document.title = pageTitle(state.tenant?.name);
  const notes = platformNotes(await settings());
  main.innerHTML = notes.maint + formHtml(msg, state.tenant) + notes.support;
  if ($('toRequest')) $('toRequest').onclick = renderRequestForm;
  $('loginForm').onsubmit = submit;
}
