// Platform owner: create institutions, edit their contact details, change status, create admins.
import { sb } from '../../core/config.js';
import { $, esc, field, onData } from '../../core/dom.js';
import { GOV_NAMES, TYPE_NAMES, STATUS_NAMES } from '../../core/labels.js';
import { table, errText, options, statusPill } from '../../core/ui.js';
import { render } from '../../app/router.js';
import { createInstitutionAdmin } from './create-admin.js';

const createForm = () => `<div class="card"><h3>إنشاء مؤسسة</h3>
  <div class="grid form">
    <div><label for="niCode">الرمز (3 أرقام)</label><input id="niCode" inputmode="numeric" maxlength="3"></div>
    <div><label for="niName">الاسم</label><input id="niName"></div>
    <div><label for="niGov">المحافظة</label><select id="niGov">${options(GOV_NAMES, null, (c, n) => `${c} — ${n}`)}</select></div>
    <div><label for="niType">النوع</label><select id="niType">${options(TYPE_NAMES)}</select></div>
  </div>
  <button class="mt-2" id="niSave">إنشاء</button><p id="niMsg" class="small"></p></div>`;

function detailsCell(i) {
  const c = esc(i.code);
  return `<td><span class="id">${c}</span>
    <input class="mt-1" data-edname="${c}" value="${esc(i.name)}">
    <input class="mt-1" data-edcname="${c}" value="${esc(i.contact_name || '')}" placeholder="اسم جهة التواصل">
    <input class="mt-1" data-edemail="${c}" value="${esc(i.contact_email || '')}" placeholder="البريد" dir="ltr">
    <input class="mt-1" data-edphone="${c}" value="${esc(i.contact_phone || '')}" placeholder="الهاتف" dir="ltr">
    <button class="ghost mt-1" data-edsave="${c}">حفظ البيانات</button></td>`;
}

function institutionRow(i) {
  const c = esc(i.code);
  return `<tr>${detailsCell(i)}<td>${statusPill(i.status)}</td>
    <td><select data-st="${c}">${options(STATUS_NAMES, i.status)}</select>
      <input class="mt-1" data-streason="${c}" placeholder="السبب (إلزامي)">
      <button class="mt-1" data-stsave="${c}">تطبيق</button></td>
    <td><span class="small muted">${esc(i.admins)} مسؤول</span>
      <input class="mt-1" data-adname="${c}" placeholder="اسم المسؤول الجديد">
      <button class="ghost mt-1" data-adcreate="${c}">إنشاء حساب مسؤول</button></td></tr>`;
}

export async function view() {
  const { data, error } = await sb.rpc('owner_overview');
  if (error) return errText(error);
  const heads = ['المؤسسة وبياناتها', 'الحالة', 'تغيير الحالة', 'مسؤول المؤسسة'];
  return `${createForm()}<div id="adminResult"></div>
    <div class="card"><h3>إدارة المؤسسات</h3>${table(heads, (data || []).map(institutionRow))}<p id="instMsg" class="small"></p></div>`;
}

const reportTo = (id) => ({ error }) => { if (error) $(id).innerHTML = errText(error); else render(); };

export function bind() {
  $('niSave').onclick = async () => reportTo('niMsg')(await sb.rpc('create_institution',
    { p_code: $('niCode').value.trim(), p_name: $('niName').value, p_gov: $('niGov').value, p_type: $('niType').value }));
  onData('edsave', async (c) => {
    const v = (k) => field(k, c).value;
    reportTo('instMsg')(await sb.rpc('owner_update_institution', { p_code: c, p_name: v('edname'),
      p_contact_name: v('edcname'), p_contact_email: v('edemail'), p_contact_phone: v('edphone') }));
  });
  onData('stsave', async (c) => reportTo('instMsg')(await sb.rpc('set_institution_status',
    { p_code: c, p_status: field('st', c).value, p_reason: field('streason', c).value })));
  onData('adcreate', (c, btn) => createInstitutionAdmin(c, field('adname', c).value.trim(), btn, $('instMsg')));
}
