// The university card itself (docs/cards 6): front and back at the ISO/IEC 7810 ID-1 size (85.6 × 54 mm), Arabic and
// English. It shows only what the card needs — no address, phone, birth date or mother's name. The QR code on the back
// holds only a signed reference that the verification page checks with the server (phase 2).
import { esc } from '../../core/dom.js';
import { fmtId } from '../../core/ids.js';
import { fmtDate } from '../../core/ui.js';

const ROLE = { 1: ['طالب', 'Student'], 2: ['هيئة تدريسية', 'Faculty'], 3: ['موظف', 'Staff'], 4: ['محاضر', 'Lecturer'] };
const en = (d) => (d ? new Date(d).toLocaleDateString('en-GB') : '');

/** HTML of both faces. `c` is a cards row (or a preview), `inst` { name, number }, `photo` a link, `qr` an SVG (optional). */
export function cardFaces(c, inst, photo, qr = '') {
  const s = c.snapshot || {};
  const [roleAr, roleEn] = ROLE[s.category] || ['', ''];
  const unit = s.category === 1 ? s.unit : (s.unit_staff || s.unit);
  const pic = photo ? `<img src="${esc(photo)}" alt="">` : '<span>—</span>';
  const front = `<div class="idcard front">
      <div class="idc-band"><b>${esc(inst?.name || '')}</b><span dir="ltr">${esc(String(inst?.number || '').trim())}</span></div>
      <div class="idc-body"><div class="idc-photo">${pic}</div><div class="idc-fields">
        <div class="idc-name">${esc(s.full_name || '')}</div>
        <div class="idc-name-en" dir="ltr">${esc(s.full_name_en || '')}</div>
        <div class="idc-role">${esc(roleAr)} · <span dir="ltr">${esc(roleEn)}</span></div>
        ${unit ? `<div class="idc-unit">${esc(unit)}</div>` : ''}
        <div class="idc-no" dir="ltr">${esc(fmtId(s.record_number || ''))}</div></div></div>
      <div class="idc-foot">${c.expires_on ? `صالحة حتى ${esc(fmtDate(c.expires_on))} · <span dir="ltr">Valid until ${esc(en(c.expires_on))}</span>`
        : 'صالحة ما دام السجل نشطاً · <span dir="ltr">Valid while the record is active</span>'}</div></div>`;
  const back = `<div class="idcard back">
      <div class="idc-top"><div class="idc-cardno"><span>رقم البطاقة · Card No.</span><b dir="ltr">${esc(c.card_number || '—')}</b></div>
      ${qr ? `<div class="idc-qr" title="رمز التحقق">${qr}</div>` : ''}</div>
      <p>هذه البطاقة ملك المؤسسة وتُعاد عند الطلب. عند فقدانها يُرجى إبلاغ مكتب الهويات فوراً.</p>
      <p dir="ltr">This card is the property of the institution. If found, please return it to the identity office.</p>
      <div class="idc-meta" dir="ltr">Issue ${esc(c.issue_no || 1)} · ${esc(en(c.issued_on))}</div></div>`;
  return `<div class="idcards">${front}${back}</div>`;
}
