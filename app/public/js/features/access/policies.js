// Access control (docs/cards 04.2, screen 14): who may enter where and when, per category — data the admin edits, not code.
// «السياسات الافتراضية» fills the table of docs/cards 4.2 on the institution's zones; every rule can then be stopped or added.
import { zones, rules, addRule, setRuleActive, seedDefaults } from '../../data/access.js';
import { $, esc, onData } from '../../core/dom.js';
import { officeInst, adminOf } from '../../core/state.js';
import { RECORD_CATEGORY, DAYS, ZONE_KINDS } from '../../core/labels.js';
import { table, errText, options } from '../../core/ui.js';
import { render } from '../../app/router.js';

const days = (list) => (list.length === 7 ? 'كل الأيام' : list.map((d) => DAYS[d]).join('، '));
const hm = (t) => String(t || '').slice(0, 5);

export async function view() {
  const code = officeInst();
  const admin = adminOf().includes(code);
  const [{ data: zs }, { data: rs, error }] = await Promise.all([zones(code), rules(code)]);
  if (error) return errText(error);
  const zone = Object.fromEntries((zs || []).map((z) => [z.id, z]));
  const zoneOpts = Object.fromEntries((zs || []).filter((z) => z.active).map((z) => [z.id, `${z.name_ar} (${ZONE_KINDS[z.kind]})`]));
  const groups = Object.entries(RECORD_CATEGORY).map(([cat, label]) => {
    const list = (rs || []).filter((r) => String(r.category) === cat);
    const rows = list.map((r) => `<tr class="${r.active ? '' : 'muted'}"><td>${esc(zone[r.zone_id]?.name_ar || '')}</td>
      <td class="small">${days(r.days)}</td><td class="id small">${hm(r.from_time)}–${hm(r.to_time)}</td>
      <td>${admin ? `<button class="ghost" data-ruleact="${r.id}" data-on="${r.active ? 0 : 1}">${r.active ? 'إيقاف' : 'تفعيل'}</button>`
        : (r.active ? '' : 'موقوفة')}</td></tr>`);
    return `<div class="card"><h3>${esc(label)}</h3>${list.length ? table(['المنطقة', 'الأيام', 'الوقت', ''], rows)
      : '<p class="small muted">لا صلاحيات: لا يدخل أي منطقة إلا باستثناء فردي.</p>'}</div>`;
  }).join('');
  const form = admin && zs?.length ? `<div class="card"><h3>إضافة قاعدة</h3><div class="grid form">
      <div><label for="rCat">الفئة</label><select id="rCat">${options(RECORD_CATEGORY, '1')}</select></div>
      <div><label for="rZone">المنطقة</label><select id="rZone">${options(zoneOpts)}</select></div>
      <div><label for="rFrom">من</label><input id="rFrom" type="time" value="07:00"></div>
      <div><label for="rTo">إلى</label><input id="rTo" type="time" value="18:00"></div></div>
      <div class="row mt-1">${Object.entries(DAYS).map(([d, l]) => `<label class="row">
        <input type="checkbox" data-rday="${d}" ${d < 5 ? 'checked' : ''}> ${l}</label>`).join('')}</div>
      <button class="mt-2" id="rSave">إضافة</button>
      ${rs?.length ? '' : ' <button class="ghost mt-2" id="rSeed">إنشاء السياسات الافتراضية</button>'}<p id="rMsg" class="small"></p></div>` : '';
  return `<div class="card"><h3>سياسات الدخول</h3><p class="small muted">القاعدة على منطقة تشمل كل ما بداخلها. التدريسي يُسمح له بالمصاعد،
    والطالب لا يُسمح له إلا باستثناء معتمد. الأوقات بتوقيت بغداد.</p></div>${form}${groups}`;
}

export function bind() {
  const code = officeInst();
  const done = ({ error }) => (error ? ($('rMsg').innerHTML = errText(error)) : render());
  if ($('rSave')) $('rSave').onclick = async () => done(await addRule(code, { category: $('rCat').value, zone: $('rZone').value,
    from: $('rFrom').value, to: $('rTo').value, days: [...document.querySelectorAll('[data-rday]:checked')].map((x) => Number(x.dataset.rday)) }));
  if ($('rSeed')) $('rSeed').onclick = async () => done(await seedDefaults(code));
  onData('ruleact', async (id, btn) => {
    const { error } = await setRuleActive(id, btn.dataset.on === '1');
    if (error) $('rMsg').innerHTML = errText(error); else render();
  });
}
