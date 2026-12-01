// Access control (docs/cards 05 screen 15): the devices that read cards and whether each one has applied the latest change.
// Registering a device shows its secret token ONCE (only its hash is kept); the device sends it with every request.
import { devices, syncVersion, registerDevice, setDeviceActive } from '../../data/access.js';
import { $, esc, onData } from '../../core/dom.js';
import { officeInst, adminOf } from '../../core/state.js';
import { DEVICE_KINDS } from '../../core/labels.js';
import { table, errText, options, fmtDateTime } from '../../core/ui.js';
import { render } from '../../app/router.js';

let shownToken = null;

function state(d, version) {
  if (!d.active) return '<span class="pill">معطّل</span>';
  if (!d.last_seen) return '<span class="pill warn">لم يتصل بعد</span>';
  const stale = Date.now() - new Date(d.last_seen).getTime() > 10 * 60 * 1000;
  const behind = version - d.acked_version;
  return `${behind > 0 ? `<span class="pill warn">متأخر ${behind} تغيير</span>` : '<span class="pill ok">متزامن</span>'}
    ${stale ? ' <span class="pill bad">لا اتصال منذ أكثر من 10 دقائق</span>' : ''}`;
}

export async function view() {
  const code = officeInst();
  const admin = adminOf().includes(code);
  const [{ data: list, error }, { data: sync }] = await Promise.all([devices(code), syncVersion(code)]);
  if (error) return errText(error);
  const version = Number(sync?.version || 0);
  const rows = (list || []).map((d) => `<tr><td><b>${esc(d.name)}</b><br><span class="small muted">${esc(d.vendor || '')} · ${esc(d.adapter)}</span></td>
    <td>${DEVICE_KINDS[d.kind]}</td><td class="small">${d.last_seen ? esc(fmtDateTime(d.last_seen)) : '—'}</td>
    <td class="id small" dir="ltr">${esc(d.acked_version)} / ${esc(version)}</td><td>${state(d, version)}</td>
    <td>${admin ? `<button class="ghost" data-devact="${d.id}" data-on="${d.active ? 0 : 1}">${d.active ? 'تعطيل' : 'تفعيل'}</button>` : ''}</td></tr>`);
  const token = shownToken ? `<div class="card notice"><h3>رمز الجهاز «${esc(shownToken.name)}»</h3>
      <p>انسخه الآن وضعه في إعدادات الجهاز أو بوابة المزوّد. <b>لن يظهر مرة أخرى</b>؛ إن ضاع، سجّل الجهاز من جديد وعطّل القديم.</p>
      <p class="id" dir="ltr" id="devToken">${esc(shownToken.token)}</p></div>` : '';
  shownToken = null;
  const form = admin ? `<div class="grid form">
      <div><label for="dName">الاسم</label><input id="dName" maxlength="120" placeholder="قارئ الباب الرئيسي"></div>
      <div><label for="dKind">النوع</label><select id="dKind">${options(DEVICE_KINDS, 'door_controller')}</select></div>
      <div><label for="dVendor">الشركة المصنعة (اختياري)</label><input id="dVendor" maxlength="80"></div></div>
      <button class="mt-2" id="dSave">تسجيل جهاز</button><p id="dMsg" class="small"></p>` : '';
  return `${token}<div class="card"><h3>الأجهزة والمزامنة</h3>
      <p class="small muted">كل تغيير يمس الدخول (بطاقة، شريحة، سياسة، استثناء) يرفع رقم النسخة. الجهاز «متزامن» حين يؤكد تطبيق آخر نسخة؛
        وإلا فالتغيير لم يصل إلى الباب بعد. النسخة الحالية: <b class="id">${esc(version)}</b>.</p>
      ${table(['الجهاز', 'النوع', 'آخر اتصال', 'النسخة المطبقة', 'الحالة', ''], rows)}${form}</div>`;
}

export function bind() {
  if ($('dSave')) $('dSave').onclick = async () => {
    const name = $('dName').value.trim();
    const { data, error } = await registerDevice(officeInst(), { name, kind: $('dKind').value, vendor: $('dVendor').value.trim() });
    if (error) { $('dMsg').innerHTML = errText(error); return; }
    shownToken = { name, token: data.token }; render();
  };
  onData('devact', async (id, btn) => {
    const { error } = await setDeviceActive(id, btn.dataset.on === '1');
    if (error) $('dMsg').innerHTML = errText(error); else render();
  });
}
