// Access control (docs/cards 04 screen 8): zones (campus > building > floor > area) and the access points in them, each
// with the device that reads its cards. A rule or exception on a zone covers everything inside it. The admin edits.
// Nothing is deleted: a zone or point is switched off (a zone only once nothing active is left inside it) and can be switched on.
import { zones, points, devices, saveZone, savePoint, setPoint, setZoneActive } from '../../data/access.js';
import { $, esc } from '../../core/dom.js';
import { officeInst, adminOf } from '../../core/state.js';
import { ZONE_KINDS, POINT_KINDS } from '../../core/labels.js';
import { table, errText, options } from '../../core/ui.js';
import { render } from '../../app/router.js';

let canEdit = false;

function tree(list) {
  const kids = (id) => list.filter((z) => (z.parent_id || null) === id);
  const walk = (id, depth) => kids(id).flatMap((z) => [{ ...z, depth }, ...walk(z.id, depth + 1)]);
  return walk(null, 0);
}

export async function view() {
  const code = officeInst();
  canEdit = adminOf().includes(code);
  const [{ data: zs, error }, { data: ps }, { data: ds }] = await Promise.all([zones(code), points(code), devices(code)]);
  if (error) return errText(error);
  const ordered = tree(zs || []);
  const zoneName = Object.fromEntries((zs || []).map((z) => [z.id, z.name_ar]));
  const zoneOpts = Object.fromEntries(ordered.filter((z) => z.active).map((z) => [z.id, `${'— '.repeat(z.depth)}${z.name_ar}`]));
  const devOpts = { '': '— بلا جهاز —', ...Object.fromEntries((ds || []).map((d) => [d.id, d.name])) };
  const toggle = (attr, id, on) => (canEdit ? `<button class="ghost" ${attr}="${id}" data-on="${on ? '' : '1'}">${on ? 'تعطيل' : 'تفعيل'}</button>` : '');
  const off = '<span class="pill">معطلة</span>';
  const zrows = ordered.map((z) => `<tr><td>${'— '.repeat(z.depth)}<b>${esc(z.name_ar)}</b></td><td class="id small">${esc(z.code)}</td>
    <td>${ZONE_KINDS[z.kind]}</td><td>${z.active ? '' : off} ${toggle('data-zact', z.id, z.active)}</td></tr>`);
  const prow = (p) => `<tr><td><b>${esc(p.name)}</b></td><td>${esc(zoneName[p.zone_id] || '')}</td><td>${POINT_KINDS[p.kind]}</td>
    <td>${p.direction_capable ? 'يحدد الدخول والخروج' : 'تمرير فقط'}</td>
    <td>${canEdit ? `<select data-pdev="${p.id}">${options(devOpts, p.device_id || '')}</select>` : esc(devOpts[p.device_id || ''])}</td>
    <td>${p.active ? '' : off} ${toggle('data-pact', p.id, p.active)}</td></tr>`;
  const zform = canEdit ? `<div class="grid form mt-2">
      <div><label for="zParent">داخل</label><select id="zParent">${options({ '': '— مستوى أعلى —', ...zoneOpts })}</select></div>
      <div><label for="zKind">النوع</label><select id="zKind">${options(ZONE_KINDS, 'building')}</select></div>
      <div><label for="zCode">الرمز (إنجليزي)</label><input id="zCode" dir="ltr" maxlength="20" placeholder="B1"></div>
      <div><label for="zName">الاسم</label><input id="zName" maxlength="120"></div></div>
      <button class="mt-2" id="zSave">إضافة منطقة</button>` : '';
  const pform = canEdit && ordered.length ? `<div class="grid form mt-2">
      <div><label for="pZone">المنطقة</label><select id="pZone">${options(zoneOpts)}</select></div>
      <div><label for="pName">الاسم</label><input id="pName" maxlength="120" placeholder="الباب الرئيسي"></div>
      <div><label for="pKind">النوع</label><select id="pKind">${options(POINT_KINDS, 'door')}</select></div>
      <div><label for="pDev">الجهاز</label><select id="pDev">${options(devOpts, '')}</select></div></div>
      <label class="row mt-1"><input type="checkbox" id="pDir"> الجهاز يحدد اتجاه الحركة (دخول/خروج)</label>
      <button class="mt-2" id="pSave">إضافة نقطة وصول</button>` : '';
  return `<div class="card"><h3>المناطق</h3><p class="small muted">الصلاحية على منطقة تشمل كل ما بداخلها (المبنى يشمل طوابقه وغرفه).</p>
      ${table(['المنطقة', 'الرمز', 'النوع', ''], zrows)}${zform}<p id="zMsg" class="small"></p></div>
    <div class="card"><h3>نقاط الوصول</h3>${table(['النقطة', 'المنطقة', 'النوع', 'الاتجاه', 'الجهاز', ''], (ps || []).map(prow))}
      ${pform}<p id="pMsg" class="small"></p></div>`;
}

export function bind() {
  const code = officeInst();
  const done = (id) => ({ error }) => (error ? ($(id).innerHTML = errText(error)) : render());
  if ($('zSave')) $('zSave').onclick = async () => done('zMsg')(await saveZone(code, { parent: $('zParent').value, kind: $('zKind').value,
    code: $('zCode').value.trim(), name: $('zName').value.trim() }));
  if ($('pSave')) $('pSave').onclick = async () => done('pMsg')(await savePoint(code, { zone: $('pZone').value, name: $('pName').value.trim(),
    kind: $('pKind').value, direction: $('pDir').checked, device: $('pDev').value }));
  document.querySelectorAll('[data-zact]').forEach((b) => {
    b.onclick = async () => done('zMsg')(await setZoneActive(b.dataset.zact, !!b.dataset.on));
  });
  document.querySelectorAll('[data-pact]').forEach((b) => {
    const dev = document.querySelector(`[data-pdev="${b.dataset.pact}"]`)?.value;
    b.onclick = async () => done('pMsg')(await setPoint(b.dataset.pact, dev, !!b.dataset.on));
  });
  document.querySelectorAll('[data-pdev]').forEach((s) => {
    s.onchange = async () => done('pMsg')(await setPoint(s.dataset.pdev, s.value, null));
  });
}
