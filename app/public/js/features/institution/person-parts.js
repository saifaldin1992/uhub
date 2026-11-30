// Cards shared by the student and teacher pages: contact details, account, restriction, history.
import { updatePerson, setRestriction, setCapability, resetMemberPassword } from '../../data/members.js';
import { $, esc, field, onData } from '../../core/dom.js';
import { fmtId, uniNo } from '../../core/ids.js';
import { state } from '../../core/state.js';
import { institutionLink } from '../../core/tenant.js';
import { LEVELS } from '../../core/labels.js';
import { table, errText, options, fmtDate, fmtDateTime } from '../../core/ui.js';
import { render } from '../../app/router.js';

const numberLabel = (uid) => {
  if (String(uid).length === 18) return 'رقم السجل (للدخول)';
  return uniNo(uid) ? 'الرقم الجامعي' : 'الرقم الموحد';
};

/** Shows a new or reset temporary password once, at the top of the page. */
export function showAccount(data, title) {
  $('accountResult').innerHTML = `<div class="card notice"><h3>${esc(title)}</h3>
    <p>${esc(data.full_name)} — ${numberLabel(data.uid)}: <b class="id">${fmtId(data.uid)}</b></p>
    ${state.me.institution?.number ? `<p class="small">رابط الدخول: <b class="id">${esc(institutionLink(state.me.institution))}</b></p>` : ''}
    ${data.temporary_password ? `<p>كلمة المرور المؤقتة: <b class="id" id="tmpPw">${esc(data.temporary_password)}</b></p>
    <p class="small bad">تظهر مرة واحدة فقط. سلّمها لصاحب الحساب بطريقة آمنة، وسيُطلب منه تغييرها عند الدخول.</p>`
    : '<p class="small">لصاحب الرقم حساب دخول من قبل؛ يدخل بكلمة مروره الحالية وبأي رقم سجل نشط له.</p>'}</div>`;
  window.scrollTo(0, 0);
}

export function header(p, subtitle) {
  const pending = p.must_change_password ? '<span class="pill">بانتظار تغيير كلمة المرور</span>' : '';
  const level = p.restriction === 'normal' ? '' : `<span class="pill bad">${LEVELS[p.restriction] || esc(p.restriction)}</span>`;
  return `<div class="card"><div class="row"><div><h3>${esc(p.full_name)}</h3>
      <span class="small muted"><span class="id">${fmtId(p.uid)}</span> · ${subtitle} · منذ ${esc(fmtDate(p.created_at))}</span></div>
    <div>${level} ${pending}</div></div></div>`;
}

export const contactCard = (p) => `<div class="card"><h3>البيانات الشخصية</h3>
  <label for="pName">الاسم الكامل</label><input id="pName" value="${esc(p.full_name)}">
  <label for="pEmail">البريد الإلكتروني</label><input id="pEmail" type="email" dir="ltr" value="${esc(p.email || '')}">
  <label for="pPhone">الهاتف</label><input id="pPhone" inputmode="tel" dir="ltr" value="${esc(p.phone || '')}">
  <p class="small muted">الرقم الموحد لا يتغير أبداً.</p>
  <button id="pSave">حفظ البيانات</button></div>`;

export const passwordCard = () => `<div class="card"><h3>الحساب</h3>
  <p class="small muted">تُنشأ كلمة مرور مؤقتة تظهر لك مرة واحدة، ويُلزَم صاحب الحساب بتغييرها عند الدخول.</p>
  <button class="ghost" id="resetPw">إعادة تعيين كلمة المرور</button></div>`;

/** Restriction level plus per-service switches (`caps`: { code: label }, `denied`: list of denied codes). */
export function restrictionCard(p, caps, denied) {
  const switches = Object.entries(caps).map(([c, l]) => `<tr><td>${esc(l)}</td>
    <td>${denied.includes(c) ? '<span class="pill bad">موقوفة</span>' : '<span class="pill ok">مسموحة</span>'}</td>
    <td><button class="ghost" data-capset="${c}|${denied.includes(c) ? 0 : 1}">${denied.includes(c) ? 'إعادة السماح' : 'إيقاف'}</button></td></tr>`);
  return `<div class="card"><h3>التقييد والصلاحيات</h3>
    <p class="small muted">يرى صاحب الحساب رسالة عامة فقط، ويستطيع تقديم اعتراض.</p>
    <label>مستوى الحساب</label><select data-level="${p.id}">${options(LEVELS, p.restriction)}</select>
    <input class="mt-1" data-reason="${p.id}" placeholder="السبب (إلزامي)">
    <button class="mt-1" data-restrict="${p.id}">تطبيق</button>
    ${switches.length ? `<h3 class="mt-2">إيقاف خدمات محددة</h3>${table(['الخدمة', 'الحالة', ''], switches)}
    <input id="capReason" placeholder="سبب تغيير الخدمة (إلزامي)">` : ''}</div>`;
}

export const historyCard = (log) => `<div class="card"><h3>سجل التقييد</h3>${table(['الوقت', 'الإجراء'],
  log.map((l) => `<tr><td class="id small">${esc(fmtDateTime(l.at))}</td><td class="small">${esc(l.detail)}</td></tr>`))}</div>`;

/** Binds the shared cards. `code` is the admin's institution. */
export function bindPersonActions(personId, code) {
  const fail = (error) => { $('memberMsg').innerHTML = errText(error); window.scrollTo(0, 0); };
  const done = ({ error }) => (error ? fail(error) : render());
  $('pSave').onclick = async () => done(await updatePerson(personId,
    { name: $('pName').value, email: $('pEmail').value, phone: $('pPhone').value }));
  $('resetPw').onclick = async () => {
    $('resetPw').disabled = true;
    const { data, error } = await resetMemberPassword(code, personId);
    $('resetPw').disabled = false;
    if (error) fail(error); else showAccount(data, 'كلمة مرور مؤقتة جديدة');
  };
  onData('restrict', async (id) => done(await setRestriction(id, field('level', id).value, field('reason', id).value)));
  onData('capset', async (value) => {
    const [cap, deny] = value.split('|');
    done(await setCapability(personId, cap, deny === '1', $('capReason').value));
  });
}
