// Public card verification (docs/cards 7, C8): what anyone sees after scanning the QR code of a university card — no sign-in.
// Valid or invalid, and only when valid: the photo, the name, the role and the institution. Never a number or other data.
import { verifyCard } from '../../data/verify.js';
import { esc, main } from '../../core/dom.js';
import { setShell } from '../../shell/drawer.js';
import { pageTitle } from '../../core/brand.js';
import { fmtDateTime } from '../../core/ui.js';

const ROLE = { 1: 'طالب · Student', 2: 'هيئة تدريسية · Faculty', 3: 'موظف · Staff', 4: 'محاضر · Lecturer' };
const WHY = { expired_code: 'انتهت صلاحية الرمز المعروض (يتجدد كل دقيقة). اطلب من صاحب البطاقة تحديث الشاشة.',
  card_not_active: 'البطاقة غير فعالة (موقوفة أو مفقودة أو ملغاة أو منتهية).' };

export async function renderVerify(token) {
  setShell(false);
  document.title = pageTitle('التحقق من البطاقة');
  main.innerHTML = '<div class="card narrow center"><p class="muted">جارٍ التحقق…</p></div>';
  const { data } = await verifyCard(token);
  const at = fmtDateTime(new Date());
  if (!data?.valid) {
    main.innerHTML = `<div class="card narrow center verify bad-box"><div class="verify-mark">✗</div><h2>بطاقة غير صالحة</h2>
      <p dir="ltr">Invalid card</p><p class="small muted">${esc(WHY[data?.reason] || 'لم يُتحقق من هذا الرمز.')}</p>
      <p class="small muted">وقت التحقق: ${esc(at)}</p></div>`;
    return;
  }
  main.innerHTML = `<div class="card narrow center verify ok-box"><div class="verify-mark">✓</div><h2>بطاقة صالحة</h2><p dir="ltr">Valid card</p>
    ${data.photo ? `<img class="id-photo verify-photo" src="${esc(data.photo)}" alt="">` : ''}
    <h3>${esc(data.full_name)}</h3><p dir="ltr">${esc(data.full_name_en || '')}</p>
    <p>${esc(ROLE[data.category] || '')}</p><p class="small">${esc(data.institution || '')}</p>
    <p class="small muted">${data.digital ? 'بطاقة رقمية' : 'بطاقة مطبوعة'} · وقت التحقق: ${esc(at)}</p></div>`;
}
