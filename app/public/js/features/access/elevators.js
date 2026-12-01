// Elevators (docs/cards 11): each elevator with its floors and readers, who may use it by category (faculty yes, students
// no by default), and the individual permissions — a person, the elevator or chosen floors, dates (or ongoing with a
// yearly review), a reason CODE only, who approved it, an optional document kept privately. The elevator itself is driven
// only by its approved controller; the system only tells the controller who may choose which floor.
import { zones, points, rules, grants, addGrant } from '../../data/access.js';
import { people } from '../../data/cards.js';
import { $, esc } from '../../core/dom.js';
import { officeInst } from '../../core/state.js';
import { GRANT_REASONS, RECORD_CATEGORY } from '../../core/labels.js';
import { table, errText, options, today } from '../../core/ui.js';
import { render } from '../../app/router.js';
import { grantRow } from './grant-parts.js';
import { bindGrantActions } from './grant-actions.js';

let found = [];
let lift = '';
const plusDays = (n) => new Date(Date.now() + n * 864e5).toISOString().slice(0, 10);

export async function view() {
  const code = officeInst();
  const [{ data: zs, error }, { data: ps }, { data: rs }, { data: gs }] = await Promise.all([zones(code), points(code), rules(code), grants(code)]);
  if (error) return errText(error);
  const lifts = (zs || []).filter((z) => z.kind === 'elevator' && z.active !== false);
  const floorsOf = (id) => (zs || []).filter((z) => z.parent_id === id && z.kind === 'floor' && z.active !== false);
  const liftIds = new Set(lifts.flatMap((l) => [l.id, ...floorsOf(l.id).map((f) => f.id)]));
  const name = Object.fromEntries((zs || []).map((z) => [z.id, z.name_ar]));
  const cards = lifts.map((l) => {
    const cats = (rs || []).filter((r) => r.active && r.zone_id === l.id).map((r) => RECORD_CATEGORY[r.category]);
    const readers = (ps || []).filter((p) => p.zone_id === l.id && p.kind === 'elevator_reader').map((p) => p.name);
    return `<div class="card"><h3>${esc(l.name_ar)}</h3>
      <p class="small">الطوابق: ${floorsOf(l.id).map((f) => esc(f.name_ar)).join('، ') || '<span class="muted">لم تُضف طوابق</span>'}</p>
      <p class="small">القارئات: ${readers.map(esc).join('، ') || '<span class="bad">لا قارئ مرتبط</span>'}</p>
      <p class="small">مسموح حسب السياسة: ${cats.map(esc).join('، ') || 'لا أحد (استثناءات فقط)'}</p></div>`;
  }).join('');
  const who = { '': found.length ? '— اختر —' : '— ابحث أولاً —',
    ...Object.fromEntries(found.map((p) => [p.person_id, `${p.full_name} · ${p.record_number}`])) };
  const liftOpts = Object.fromEntries(lifts.map((l) => [l.id, l.name_ar]));
  const chosen = lifts.some((l) => l.id === lift) ? lift : lifts[0]?.id;
  const form = lifts.length ? `<div class="card"><h3>صلاحية مصعد لشخص</h3>
      <p class="small muted">يُسجَّل رمز السبب فقط (مثل «ظرف حركي»)، بلا أي تشخيص، ولا يظهر على البطاقة أو القارئ أو في السجلات العامة.</p>
      <div class="row"><input id="elFind" placeholder="اسم الشخص أو رقمه"><button class="ghost" id="elFindGo">بحث</button></div>
      <div class="grid form">
        <div><label for="elPerson">الشخص</label><select id="elPerson">${options(who)}</select></div>
        <div><label for="elLift">المصعد</label><select id="elLift">${options(liftOpts, chosen)}</select></div>
        <div><label for="elFrom">من</label><input id="elFrom" type="date" value="${today()}"></div>
        <div><label for="elTo">إلى</label><input id="elTo" type="date" value="${plusDays(90)}"></div>
        <div><label for="elReason">رمز السبب</label><select id="elReason">${options(GRANT_REASONS, 'MOBILITY')}</select></div>
        <div><label for="elBy">الجهة الموافقة</label><input id="elBy" maxlength="120"></div>
        <div><label for="elRef">رقم الموافقة</label><input id="elRef" maxlength="60"></div></div>
      <label class="row mt-1"><input type="checkbox" id="elOngoing"> مستمرة (سنة كاملة، تُراجع سنوياً)</label>
      <p class="small mt-1">الطوابق (بلا اختيار = كل الطوابق):</p><div class="row">${floorsOf(chosen).map((f) => `<label class="row">
        <input type="checkbox" data-elfloor="${f.id}"> ${esc(f.name_ar)}</label>`).join('') || '<span class="muted small">—</span>'}</div>
      <button class="mt-2" id="elSave">منح الصلاحية</button><p id="elMsg" class="small"></p></div>` : '';
  const rows = (gs || []).filter((g) => liftIds.has(g.zone_id)).map((g) => grantRow(g, name[g.zone_id] || ''));
  return `<div class="card"><h3>المصاعد</h3><p class="small muted">يُضاف المصعد في «المناطق ونقاط الوصول» منطقةً من نوع «مصعد»، وطوابقه
      مناطق من نوع «طابق» داخله، وقارئه نقطةً من نوع «قارئ مصعد». التشغيل لوحدة تحكم المصاعد المعتمدة وحدها.</p></div>
    ${cards || '<div class="card"><p class="muted">لا توجد مصاعد بعد.</p></div>'}${form}
    <div class="card"><h3>صلاحيات المصاعد الفردية</h3>${table(['الشخص', 'المصعد / الطابق', 'المدة', 'السبب', 'الموافقة', 'الحالة', 'إجراءات'], rows)}</div>`;
}

export function bind() {
  const code = officeInst();
  const say = (e) => { $('elMsg').innerHTML = errText(e); };
  bindGrantActions();
  if (!$('elSave')) return;
  $('elFindGo').onclick = async () => { found = (await people(code, $('elFind').value.trim())).data || []; render(); };
  $('elLift').onchange = () => { lift = $('elLift').value; render(); };
  $('elOngoing').onchange = () => { if ($('elOngoing').checked) $('elTo').value = plusDays(365); };
  $('elSave').onclick = async () => {
    if (!$('elPerson').value) { say({ message: 'اختر الشخص.' }); return; }
    const floors = [...document.querySelectorAll('[data-elfloor]:checked')].map((x) => x.dataset.elfloor);
    for (const zone of floors.length ? floors : [$('elLift').value]) {
      const { error } = await addGrant(code, { person: $('elPerson').value, zone, from: $('elFrom').value, to: $('elTo').value,
        days: [0, 1, 2, 3, 4, 5, 6], reason: $('elReason').value, approvedBy: $('elBy').value.trim(), ref: $('elRef').value.trim() });
      if (error) { say(error); return; }
    }
    found = []; render();
  };
}
