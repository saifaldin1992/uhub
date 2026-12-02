// Platform owner: join requests — approve (creates the institution), reject with a reason, then create its admin.
import { joinRequests, overview, approveRequest, rejectRequest } from '../../data/platform.js';
import { $, esc, field, onData } from '../../core/dom.js';
import { GOV_NAMES, TYPE_NAMES } from '../../core/labels.js';
import { table, errText, fmtDate } from '../../core/ui.js';
import { render, navigate } from '../../app/router.js';
import { createInstitutionAdmin, rememberInstitution } from './create-admin.js';

const STATE = {
  pending: '<span class="pill">بانتظار القرار</span>',
  approved: '<span class="pill ok">مقبول</span>',
  rejected: '<span class="pill bad">مرفوض</span>',
};

/** Suggests free institution codes, starting at 100. */
function codeSuggester(used) {
  let next = 100;
  return () => {
    while (used.has(String(next)) && next < 999) next++;
    return String(next++);
  };
}

const pendingActions = (r, code) => `<label class="small">رمز المؤسسة</label>
  <input class="w-s" data-rqcode="${r.id}" value="${code}" maxlength="3" inputmode="numeric">
  <button class="mt-1" data-approve="${r.id}">موافقة وإنشاء المؤسسة</button>
  <input class="mt-2" data-rqreason="${r.id}" placeholder="سبب الرفض">
  <button class="ghost mt-1" data-reject="${r.id}">رفض</button>`;

function approvedActions(r, admins) {
  rememberInstitution(r.institution_code, r.institution_name);   // the admin's sign-in card shows the institution's name
  const head = `<span class="small">رمز المؤسسة: <b class="id">${esc(r.institution_code)}</b></span><br>`;
  if ((admins.get(r.institution_code) || 0) > 0) return `${head}<span class="small ok">تم إنشاء حساب المسؤول</span>`;
  return `${head}<input class="mt-1" data-rqadname="${r.id}" value="${esc(r.contact_name)}">
    <button class="mt-1" data-rqadmin="${esc(r.institution_code)}|${r.id}">إنشاء حساب المسؤول</button>`;
}

function requestRow(r, action) {
  const note = r.message ? `<br><span class="small">${esc(r.message)}</span>` : '';
  return `<tr><td><b>${esc(r.institution_name)}</b><br>
      <span class="small muted">${esc(TYPE_NAMES[r.type])} — ${esc(GOV_NAMES[r.gov])}</span>${note}</td>
    <td>${esc(r.contact_name)}<br><span class="small id">${esc(r.contact_email)}</span><br><span class="small id">${esc(r.contact_phone)}</span></td>
    <td>${STATE[r.status]}<br><span class="small muted id">${esc(fmtDate(r.created_at))}</span></td><td>${action}</td></tr>`;
}

export async function view() {
  const [{ data, error }, { data: inst }] = await Promise.all([
    joinRequests(),
    overview(),
  ]);
  if (error) return errText(error);
  const nextCode = codeSuggester(new Set((inst || []).map((i) => i.code)));
  const admins = new Map((inst || []).map((i) => [i.code, Number(i.admins)]));
  const rows = (data || []).map((r) => {
    if (r.status === 'pending') return requestRow(r, pendingActions(r, nextCode()));
    if (r.status === 'approved') return requestRow(r, approvedActions(r, admins));
    return requestRow(r, `<span class="small muted">${esc(r.decision_note)}</span>`);
  });
  return `<div id="adminResult"></div><div class="card"><h3>طلبات فتح الحساب</h3>
    ${table(['المؤسسة', 'مقدّم الطلب', 'الحالة', 'القرار'], rows)}<p id="reqMsg" class="small"></p></div>`;
}

const report = ({ error }) => { if (error) $('reqMsg').innerHTML = errText(error); else render(); };

export function bind() {
  // after approval go straight to the new institution, where the next step (its admin account) is waiting
  onData('approve', async (id) => {
    const code = field('rqcode', id).value.trim();
    const { error } = await approveRequest(id, code);
    if (error) $('reqMsg').innerHTML = errText(error); else navigate('institution', code);
  });
  onData('reject', async (id) => report(await rejectRequest(id, field('rqreason', id).value)));
  onData('rqadmin', (value, btn) => {
    const [code, id] = value.split('|');
    return createInstitutionAdmin(code, field('rqadname', id).value.trim(), btn, $('reqMsg'));
  });
}
