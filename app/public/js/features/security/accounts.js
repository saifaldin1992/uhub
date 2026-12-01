// «أمن الحسابات»: the institution admin, or the employee the admin delegated (security_officer), finds a member of the
// institution and resets their password or their two-step verification — with a reason and an in-person identity check.
// Admins and security officers are reset only by the admin. The list shows no personal data beyond name and number.
import { securityPeople } from '../../data/security.js';
import { $, esc } from '../../core/dom.js';
import { officeInst, adminOf } from '../../core/state.js';
import { RECORD_CATEGORY } from '../../core/labels.js';
import { fmtId } from '../../core/ids.js';
import { errText } from '../../core/ui.js';
import { render } from '../../app/router.js';
import { showAccount } from '../institution/person-parts.js';
import { securityCard, bindSecurity } from './reset-parts.js';

let query = '';
let found = [];

export async function view() {
  const code = officeInst();
  const canAdmin = adminOf().includes(code);
  const { data, error } = query.length >= 2 ? await securityPeople(code, query) : { data: [] };
  found = data || [];
  const rows = found.map((p, i) => `<div class="card"><div class="row"><div><b>${esc(p.full_name)}</b><br>
      <span class="small muted"><span class="id">${fmtId(p.number)}</span> · ${esc(RECORD_CATEGORY[p.category] || '')}</span></div></div>
    ${securityCard(i, { mfa: p.mfa, adminOnly: p.admin_only, canAdmin })}</div>`).join('');
  return `<div id="accountResult"></div><div class="card"><h3>أمن الحسابات</h3>
      <p class="small muted">لمن نسي كلمة مروره أو فقد هاتف التحقق بخطوتين. يحضر صاحب الحساب بنفسه ويُبرز هويته، ثم يُكتب السبب.
        كلمة المرور المؤقتة تظهر مرة واحدة ويُلزَم بتغييرها عند الدخول.</p>
      <div class="row"><input id="secFind" value="${esc(query)}" placeholder="الاسم أو الرقم الجامعي"><button id="secGo">بحث</button></div>
      ${error ? errText(error) : ''}${query.length >= 2 && !found.length && !error ? '<p class="muted small">لا نتائج.</p>' : ''}</div>${rows}`;
}

export function bind() {
  const go = () => { query = $('secFind').value.trim(); render(); };
  $('secGo').onclick = go;
  $('secFind').onkeydown = (e) => { if (e.key === 'Enter') go(); };
  bindSecurity(officeInst(), (i) => found[Number(i)].person_id, (data) => showAccount(data, 'كلمة مرور مؤقتة جديدة'));
}
