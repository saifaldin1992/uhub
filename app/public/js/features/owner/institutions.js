// Platform owner: all institutions with search and filters, and creating a new institution.
import { overview, createInstitution } from '../../data/platform.js';
import { enhance } from '../../core/enhance.js';
import { $, esc, onData } from '../../core/dom.js';
import { GOV_NAMES, TYPE_NAMES, STATUS_NAMES, SUB_STATUS } from '../../core/labels.js';
import { table, errText, options, statusPill } from '../../core/ui.js';
import { navigate } from '../../app/router.js';

let rows = [];
const ALL = { '': 'الكل' };

const createForm = () => `<div class="card"><h3>إنشاء مؤسسة</h3>
  <div class="grid form">
    <div><label for="niCode">الرمز (3 أرقام)</label><input id="niCode" inputmode="numeric" maxlength="3"></div>
    <div><label for="niName">الاسم</label><input id="niName"></div>
    <div><label for="niGov">المحافظة</label><select id="niGov">${options(GOV_NAMES, null, (c, n) => `${c} — ${n}`)}</select></div>
    <div><label for="niType">النوع</label><select id="niType">${options(TYPE_NAMES)}</select></div>
  </div>
  <button class="mt-2" id="niSave">إنشاء</button><p id="niMsg" class="small"></p></div>`;

const filters = () => `<div class="grid form">
  <div><label for="fSearch">بحث بالاسم أو الرمز</label><input id="fSearch" type="search" placeholder="مثلاً: بغداد أو 022"></div>
  <div><label for="fStatus">الحالة</label><select id="fStatus">${options({ ...ALL, ...STATUS_NAMES }, '')}</select></div>
  <div><label for="fGov">المحافظة</label><select id="fGov">${options({ ...ALL, ...GOV_NAMES }, '')}</select></div>
  <div><label for="fType">النوع</label><select id="fType">${options({ ...ALL, ...TYPE_NAMES }, '')}</select></div></div>`;

const usage = (n, max) => `${esc(n)}${max ? ` / ${esc(max)}` : ''}`;

function row(r) {
  const plan = r.plan_name ? `${esc(r.plan_name)}<br><span class="small muted">${SUB_STATUS[r.sub_status] || ''}</span>`
    : '<span class="bad small">بلا اشتراك</span>';
  return `<tr><td class="id">${esc(r.code)}</td>
    <td><b>${esc(r.name)}</b><br><span class="small muted">${esc(TYPE_NAMES[r.type] || r.type)} — ${esc(GOV_NAMES[r.gov] || r.gov)}</span></td>
    <td>${statusPill(r.status)}</td><td>${plan}</td><td class="id small">${esc(r.ends_on || '—')}</td>
    <td>${usage(r.students, r.max_students)}</td><td>${usage(r.teachers, r.max_teachers)}</td>
    <td><button class="ghost" data-open="${esc(r.code)}">التفاصيل</button></td></tr>`;
}

function matches(r) {
  const q = $('fSearch').value.trim();
  return (!q || r.name.includes(q) || r.code.includes(q))
    && (!$('fStatus').value || r.status === $('fStatus').value)
    && (!$('fGov').value || r.gov === $('fGov').value)
    && (!$('fType').value || r.type === $('fType').value);
}

const HEADS = ['الرمز', 'المؤسسة', 'الحالة', 'الخطة', 'ينتهي', 'طلاب', 'مدرّسون', ''];

function drawList() {
  const shown = rows.filter(matches);
  $('instList').innerHTML = table(HEADS, shown.map(row));
  enhance($('instList'));
  $('instCount').textContent = `${shown.length} من ${rows.length}`;
  onData('open', (code) => navigate('institution', code));
}

export async function view() {
  const { data, error } = await overview();
  if (error) return errText(error);
  rows = data || [];
  return `<div class="card"><div class="row"><h3>المؤسسات</h3><span class="small muted" id="instCount"></span></div>
      ${filters()}<div id="instList" class="mt-2"></div></div>${createForm()}`;
}

export function bind() {
  drawList();
  ['fSearch', 'fStatus', 'fGov', 'fType'].forEach((id) => { $(id).oninput = drawList; });
  $('niSave').onclick = async () => {
    const code = $('niCode').value.trim();
    const { error } = await createInstitution(code, $('niName').value, $('niGov').value, $('niType').value);
    if (error) $('niMsg').innerHTML = errText(error); else navigate('institution', code);
  };
}
