// The signed-in person's own profile and contact details.
import { sb } from '../../core/config.js';
import { $, esc } from '../../core/dom.js';
import { fmtId } from '../../core/ids.js';
import { CAP_NAMES } from '../../core/labels.js';
import { state } from '../../core/state.js';
import { table, errText } from '../../core/ui.js';

function rows() {
  const { person: p, student: s, teacher: t } = state.me;
  return [
    ['الرقم الموحد', `<span class="id">${fmtId(p.uid)}</span>`],
    ['الاسم', esc(p.full_name)],
    s && ['المؤسسة', esc(s.institution_code)],
    s && ['الكلية / المرحلة', esc(s.faculty_code)],
    s && ['سنة التسجيل', esc(s.enrollment_year)],
    s?.grade && ['الصف', esc(s.grade)],
    t && ['المؤسسة', esc(t.institution_code)],
    t && ['الصلاحيات', (t.permissions || []).map((c) => CAP_NAMES[c] || esc(c)).join('، ')],
  ].filter(Boolean);
}

export async function view() {
  const p = state.me.person;
  return `<div class="card"><h3>الملف الشخصي</h3>${table(['', ''], rows().map(([k, v]) => `<tr><th>${k}</th><td>${v}</td></tr>`))}</div>
    <div class="card"><h3>بيانات التواصل</h3>
      <label for="em">البريد الإلكتروني</label><input id="em" value="${esc(p.email)}">
      <label for="ph">رقم الهاتف</label><input id="ph" value="${esc(p.phone)}">
      <button class="mt-2" id="saveContact">حفظ</button><p id="contactMsg" class="small"></p></div>`;
}

export function bind() {
  $('saveContact').onclick = async () => {
    const changes = { email: $('em').value.trim() || null, phone: $('ph').value.trim() || null };
    const { data, error } = await sb.from('persons').update(changes).eq('id', state.me.person.id).select();
    let html = '<span class="bad">لا تملك صلاحية تعديل بياناتك حالياً.</span>';
    if (error) html = errText(error);
    else if (data?.length) html = '<span class="ok">تم الحفظ</span>';
    $('contactMsg').innerHTML = html;
  };
}
