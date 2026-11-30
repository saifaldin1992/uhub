// Access control (docs/cards 04.3, screen 10): individual exceptions — a person, a zone (a door area or an elevator), dates,
// days and hours, a reason CODE only (never a diagnosis), who approved it and the reference. They end automatically.
import { zones, grants, addGrant, revokeGrant } from '../../data/access.js';
import { people } from '../../data/cards.js';
import { $, esc, onData } from '../../core/dom.js';
import { officeInst } from '../../core/state.js';
import { GRANT_REASONS, ZONE_KINDS, DAYS } from '../../core/labels.js';
import { table, errText, options, fmtDate, today } from '../../core/ui.js';
import { render } from '../../app/router.js';

let found = [];
const STATUS = { active: 'فعال', revoked: 'ملغى', expired: 'منتهٍ' };

export async function view() {
  const code = officeInst();
  const [{ data: zs }, { data: gs, error }] = await Promise.all([zones(code), grants(code)]);
  if (error) return errText(error);
  const zone = Object.fromEntries((zs || []).map((z) => [z.id, z]));
  const zoneOpts = Object.fromEntries((zs || []).map((z) => [z.id, `${z.name_ar} (${ZONE_KINDS[z.kind]})`]));
  const who = { '': found.length ? '— اختر —' : '— ابحث أولاً —',
    ...Object.fromEntries(found.map((p) => [p.person_id, `${p.full_name} · ${p.record_number}`])) };
  const rows = (gs || []).map((g) => `<tr><td>${esc(g.person?.full_name || '')}</td><td>${esc(zone[g.zone_id]?.name_ar || '')}</td>
    <td class="small">${esc(fmtDate(g.valid_from))} ← ${esc(fmtDate(g.valid_to))}</td><td>${GRANT_REASONS[g.reason_code]}</td>
    <td class="small">${esc(g.approved_by)}${g.approval_ref ? ` · ${esc(g.approval_ref)}` : ''}</td><td>${STATUS[g.status]}</td>
    <td>${g.status === 'active' ? `<button class="ghost" data-grantoff="${g.id}">إلغاء</button>` : ''}</td></tr>`);
  return `<div class="card"><h3>استثناء جديد</h3>
      <p class="small muted">يُسجَّل رمز السبب فقط، بلا أي تشخيص. المستند الداعم يُحفظ لدى الجهة الموافقة.</p>
      <div class="row"><input id="gFind" placeholder="اسم الشخص أو رقمه"><button class="ghost" id="gFindGo">بحث</button></div>
      <div class="grid form">
        <div><label for="gPerson">الشخص</label><select id="gPerson">${options(who)}</select></div>
        <div><label for="gZone">المنطقة أو المصعد</label><select id="gZone">${options(zoneOpts)}</select></div>
        <div><label for="gFrom">من تاريخ</label><input id="gFrom" type="date" value="${today()}"></div>
        <div><label for="gTo">إلى تاريخ</label><input id="gTo" type="date"></div>
        <div><label for="gT1">من الساعة</label><input id="gT1" type="time" value="00:00"></div>
        <div><label for="gT2">إلى الساعة</label><input id="gT2" type="time" value="23:59"></div>
        <div><label for="gReason">رمز السبب</label><select id="gReason">${options(GRANT_REASONS, 'MOBILITY')}</select></div>
        <div><label for="gBy">الجهة الموافقة</label><input id="gBy" maxlength="120"></div>
        <div><label for="gRef">رقم الموافقة</label><input id="gRef" maxlength="60"></div></div>
      <div class="row mt-1">${Object.entries(DAYS).map(([d, l]) => `<label class="row"><input type="checkbox" data-gday="${d}" checked>
        ${l}</label>`).join('')}</div>
      <button class="mt-2" id="gSave">تسجيل الاستثناء</button><p id="gMsg" class="small"></p></div>
    <div class="card"><h3>الاستثناءات</h3>${table(['الشخص', 'المنطقة', 'المدة', 'السبب', 'الموافقة', 'الحالة', ''], rows)}</div>`;
}

export function bind() {
  const code = officeInst();
  const say = (e) => { $('gMsg').innerHTML = errText(e); };
  $('gFindGo').onclick = async () => { found = (await people(code, $('gFind').value.trim())).data || []; render(); };
  $('gSave').onclick = async () => {
    if (!$('gPerson').value || !$('gTo').value) { say({ message: 'اختر الشخص وتاريخ الانتهاء.' }); return; }
    const { error } = await addGrant(code, { person: $('gPerson').value, zone: $('gZone').value, from: $('gFrom').value, to: $('gTo').value,
      fromTime: $('gT1').value, toTime: $('gT2').value, reason: $('gReason').value, approvedBy: $('gBy').value.trim(), ref: $('gRef').value.trim(),
      days: [...document.querySelectorAll('[data-gday]:checked')].map((x) => Number(x.dataset.gday)) });
    if (error) say(error); else { found = []; render(); }
  };
  onData('grantoff', async (id) => { const { error } = await revokeGrant(id); if (error) say(error); else render(); });
}
