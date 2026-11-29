// HTML sections of the institution details screen (platform owner). Pure functions: data in, HTML out.
import { esc } from '../../../core/dom.js';
import { fmtId } from '../../../core/ids.js';
import { GOV_NAMES, TYPE_NAMES, STATUS_NAMES, SUB_STATUS, AUDIT_ACTIONS } from '../../../core/labels.js';
import { table, options, statusPill, fmtDate, fmtDateTime, today } from '../../../core/ui.js';
import { money, totalPaid } from '../payment-parts.js';

const stat = (n, l) => `<div class="card stat"><div class="n">${n}</div><div class="l">${l}</div></div>`;
const usage = (n, max) => `${esc(n)}${max ? ` / ${esc(max)}` : ''}`;

export function header(i) {
  return `<div class="card"><div class="row">
    <div><h3>${esc(i.name)}</h3><span class="small muted"><span class="id">${esc(i.code)}</span> ·
      ${esc(TYPE_NAMES[i.type] || i.type)} · ${esc(GOV_NAMES[i.gov] || i.gov)} · منذ ${esc(fmtDate(i.created_at))}</span></div>
    <div>${statusPill(i.status)} <button class="ghost" id="backToList">كل المؤسسات</button></div></div></div>`;
}

export function stats(i, pays) {
  return `<div class="grid">${stat(usage(i.students, i.max_students), 'الطلاب')}${stat(usage(i.teachers, i.max_teachers), 'المدرّسون')}
    ${stat(esc(i.admins), 'المسؤولون')}${stat(money(totalPaid(pays)), 'إجمالي المدفوع')}</div>`;
}

export function details(i) {
  const c = esc(i.code);
  return `<div class="card"><h3>بيانات المؤسسة</h3>
    <label>الاسم</label><input data-edname="${c}" value="${esc(i.name)}">
    <label>جهة التواصل</label><input data-edcname="${c}" value="${esc(i.contact_name || '')}">
    <label>البريد</label><input data-edemail="${c}" value="${esc(i.contact_email || '')}" dir="ltr">
    <label>الهاتف</label><input data-edphone="${c}" value="${esc(i.contact_phone || '')}" dir="ltr">
    <button class="mt-2" data-edsave="${c}">حفظ البيانات</button></div>`;
}

export function status(i) {
  const c = esc(i.code);
  return `<div class="card"><h3>حالة المؤسسة</h3>
    <p class="small muted">المقيّدة تعمل بخدمات محدودة، والمعطّلة لا يستطيع أحد من أشخاصها الدخول.</p>
    <select data-st="${c}">${options(STATUS_NAMES, i.status)}</select>
    <input class="mt-1" data-streason="${c}" placeholder="السبب (إلزامي)">
    <button class="mt-1" data-stsave="${c}">تطبيق</button></div>`;
}

export function subscription(i, planRows) {
  const plans = Object.fromEntries(planRows.filter((p) => p.active || p.code === i.plan_code).map((p) => [p.code, p.name]));
  return `<div class="card"><h3>الاشتراك</h3>
    <div class="grid form">
      <div><label for="isPlan">الخطة</label><select id="isPlan">${options(plans, i.plan_code || 'trial')}</select></div>
      <div><label for="isStatus">الحالة</label><select id="isStatus">${options(SUB_STATUS, i.sub_status || 'trial')}</select></div>
      <div><label for="isStart">من</label><input id="isStart" type="date" value="${esc(i.starts_on || today())}"></div>
      <div><label for="isEnd">إلى</label><input id="isEnd" type="date" value="${esc(i.ends_on || '')}"></div>
    </div>
    <label for="isNotes">ملاحظات</label><input id="isNotes" value="${esc(i.sub_notes || '')}">
    <button class="mt-2" id="isSave">حفظ الاشتراك</button></div>`;
}

function adminRow(a, code) {
  const pending = a.must_change_password ? '<br><span class="small muted">بانتظار تغيير كلمة المرور</span>' : '';
  return `<tr><td>${esc(a.full_name)}<br><span class="small muted id">${fmtId(String(a.uid).trim())}</span>${pending}</td>
    <td class="small id">${esc(fmtDate(a.granted_at))}</td>
    <td><button class="ghost" data-adreset="${a.person_id}">إعادة تعيين كلمة المرور</button></td>
    <td><input data-adrevreason="${a.person_id}" placeholder="سبب سحب الصلاحية">
      <button class="danger mt-1" data-adrevoke="${a.person_id}">سحب الصلاحية</button></td></tr>`;
}

const newAdminRow = (i, value = '') => `<div class="row"><input id="newAdmin" data-adname="${esc(i.code)}" placeholder="الاسم الكامل"
  value="${esc(value)}"><button data-adcreate="${esc(i.code)}">إنشاء حساب مسؤول</button></div>`;

/** Shown at the top while the institution has no admin: without one, nobody can sign in to it. */
export const nextStep = (i) => `<div class="card notice" id="nextStep"><h3>الخطوة التالية: أنشئ حساب مسؤول المؤسسة</h3>
  <p class="small">لا يستطيع أحد الدخول إلى هذه المؤسسة قبل إنشاء حساب مسؤولها. بعد الإنشاء يظهر لك
    <b>الرقم الموحد</b> و<b>كلمة المرور المؤقتة</b> مرة واحدة: انسخهما وسلّمهما للمسؤول.</p>
  <label for="newAdmin">اسم المسؤول</label>${newAdminRow(i, i.contact_name || '')}</div>`;

export function admins(i, list) {
  return `<div class="card"><h3>مسؤولو المؤسسة</h3>
    ${table(['المسؤول', 'منذ', 'كلمة المرور', 'الصلاحية'], list.map((a) => adminRow(a, esc(i.code))))}
    ${list.length ? `<label for="newAdmin">إضافة مسؤول آخر</label>${newAdminRow(i)}` : ''}</div>`;
}

function historyDetails(d) {
  if (d?.status) return (STATUS_NAMES[d.status] || d.status) + (d.reason ? ` — ${d.reason}` : '');
  if (d?.amount_iqd) return money(d.amount_iqd);
  return d?.reason || d?.name || d?.plan || d?.uid || '';
}

export function history(rows) {
  return `<div class="card"><h3>سجل المؤسسة</h3>${table(['الوقت', 'الحدث', 'التفاصيل'], rows.map((a) => `<tr>
    <td class="id small">${esc(fmtDateTime(a.at))}</td><td>${esc(AUDIT_ACTIONS[a.action] || a.action)}</td>
    <td class="small">${esc(historyDetails(a.details))}</td></tr>`))}</div>`;
}
