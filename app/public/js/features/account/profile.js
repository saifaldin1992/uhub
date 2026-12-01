// The signed-in person's own profile and contact details.
import { updateContact } from '../../data/people.js';
import { $, esc } from '../../core/dom.js';
import { uniNo, fmtNational } from '../../core/ids.js';
import { recordsCard } from './records.js';
import { CAP_NAMES } from '../../core/labels.js';
import { state } from '../../core/state.js';
import { table, errText } from '../../core/ui.js';
import { faculties } from '../../data/structure.js';
import { personFieldsCard, bindPersonFields } from '../institution/person-fields.js';

const PERSONAL_HINT = 'رقم داخلي في المنصة يتضمن رقم مؤسستك، يُستعمل للتعرف عليك ولمنع الدخول من غير مؤسستك. ليس رقماً حكومياً.';

function rows(facultyName) {
  const { person: p, student: s, teacher: t } = state.me;
  return [
    uniNo(p.uid) && [String(p.uid).trim().length === 18 ? 'الرقم الجامعي (للدخول)' : 'الرقم الجامعي (صيغة قديمة)', `<span class="id">${uniNo(p.uid)}</span>`],
    ['الرقم الشخصي', `<span class="id">${fmtNational(p.uid)}</span><br><span class="small muted">${PERSONAL_HINT}</span>`],
    state.me.institution && ['المؤسسة', `${esc(state.me.institution.name)} · <span class="id">${esc(state.me.institution.number || '')}</span>`],
    ['الاسم', esc(p.full_name)],
    s && ['الكلية / المرحلة', `${esc(facultyName || s.faculty_code)} · المرحلة ${esc(s.level ?? '—')}`],
    s && ['سنة التسجيل', esc(s.enrollment_year)],
    t && ['الصلاحيات', (t.permissions || []).map((c) => CAP_NAMES[c] || esc(c)).join('، ')],
  ].filter(Boolean);
}

export async function view() {
  const p = state.me.person;
  const s = state.me.student;
  const fac = s ? ((await faculties(s.institution_code)).data || []).find((f) => f.code === s.faculty_code) : null;
  return `<div class="card"><h3>الملف الشخصي</h3>${table(['', ''], rows(fac?.name).map(([k, v]) => `<tr><th>${k}</th><td>${v}</td></tr>`))}</div>
    ${await recordsCard(state.me.person.id)}${state.me.person.institution_code ? await personFieldsCard(state.me.person.id) : ''}
    <div class="card"><h3>بيانات التواصل</h3>
      <label for="em">البريد الإلكتروني</label><input id="em" value="${esc(p.email)}">
      <label for="ph">رقم الهاتف</label><input id="ph" value="${esc(p.phone)}">
      <button class="mt-2" id="saveContact">حفظ</button><p id="contactMsg" class="small"></p></div>`;
}

export function bind() {
  bindPersonFields();
  $('saveContact').onclick = async () => {
    const changes = { email: $('em').value.trim() || null, phone: $('ph').value.trim() || null };
    const { data, error } = await updateContact(state.me.person.id, changes);
    let html = '<span class="bad">لا تملك صلاحية تعديل بياناتك حالياً.</span>';
    if (error) html = errText(error);
    else if (data?.length) html = '<span class="ok">تم الحفظ</span>';
    $('contactMsg').innerHTML = html;
  };
}
