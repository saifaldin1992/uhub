// The identity part of a person's file (docs/cards, phase 0): the approved photo and the English name printed on the
// university card. Managed here — in the person's own file — by the registration office (students), human resources
// (staff) or the institution admin; the cards section only reads them.
import { currentPhoto, uploadPhoto, setNameEn, identity, personLinks } from '../../data/photos.js';
import { $, esc } from '../../core/dom.js';
import { shrinkImage } from '../../core/image.js';
import { errText, fmtDate } from '../../core/ui.js';
import { RECORD_CATEGORY, RECORD_STATUS } from '../../core/labels.js';
import { fmtId } from '../../core/ids.js';
import { render, navigate } from '../../app/router.js';
import { personFieldsCard, bindPersonFields } from './person-fields.js';

let pid = null;

/** HTML of the identity card for person `personId`. */
export async function identityCard(personId) {
  pid = personId;
  const [{ data: photo }, { data: who }, { data: links }] = await Promise.all([currentPhoto(personId), identity(personId),
    personLinks(personId)]);
  if (!who) return '';
  const img = photo ? `<img class="id-photo" id="idPhoto" src="${esc(photo.url)}" alt="الصورة الشخصية">`
    : '<div class="id-photo empty" id="idPhoto">لا صورة</div>';
  const edit = who.canEdit ? `<label for="idFile">صورة جديدة (تُصغَّر تلقائياً)</label>
      <input id="idFile" type="file" accept="image/jpeg,image/png,image/webp">
      <label for="idNameEn">الاسم بالإنجليزية (كما يُطبع على البطاقة)</label>
      <div class="row"><input id="idNameEn" dir="ltr" maxlength="120" value="${esc(who.full_name_en || '')}" placeholder="Full name in English">
      <button id="idSave">حفظ</button></div>` : `<p dir="ltr">${esc(who.full_name_en || '—')}</p>`;
  return `<div class="card"><h3>الهوية: الصورة والاسم بالإنجليزية</h3><div class="row">${img}<div class="grow">
      <p class="small muted">${photo ? `الصورة الحالية منذ ${esc(fmtDate(photo.at))}. الصور السابقة محفوظة في السجل.`
        : 'لا توجد صورة معتمدة بعد؛ البطاقة الجامعية تحتاجها.'}</p>${edit}
      <p id="idMsg" class="small"></p></div></div></div>${linksCard(links || [])}${await personFieldsCard(personId)}`;
}

/** The person's other numbers (separate accounts) in the institution: for the offices only, never shown to the holder. */
const linksCard = (links) => (links.length ? `<div class="card"><h3>أرقام أخرى للشخص نفسه في المؤسسة</h3>
  <p class="small muted">كل رقم حساب مستقل بكلمة مروره. هذا الربط لمكاتب المؤسسة فقط، ولا يراه صاحب الحساب.</p>
  <ul class="bullets">${links.map((l) => `<li><span class="id">${fmtId(l.full_number)}</span> · ${RECORD_CATEGORY[l.category] || ''}
    · ${RECORD_STATUS[l.status] || esc(l.status)} <button class="ghost" data-openlink="${l.person_id}" data-cat="${l.category}">الملف</button></li>`)
    .join('')}</ul></div>` : '');

export function bindIdentity() {
  bindPersonFields();
  document.querySelectorAll('[data-openlink]').forEach((b) => {
    b.onclick = () => navigate(b.dataset.cat === '1' ? 'student' : 'employee', b.dataset.openlink);
  });
  if (!$('idSave')) return;
  const say = (e) => { $('idMsg').innerHTML = errText(e); };
  $('idFile').onchange = async () => {
    const file = $('idFile').files[0];
    if (!file) return;
    let blob;
    try { blob = await shrinkImage(file); } catch { say({ message: 'اختر ملف صورة صالحاً (JPEG أو PNG).' }); return; }
    const { error } = await uploadPhoto(pid, blob);
    if (error) say(error); else render();
  };
  $('idSave').onclick = async () => {
    const { error } = await setNameEn(pid, $('idNameEn').value);
    if (error) say(error); else render();
  };
}
