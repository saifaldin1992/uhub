// Card office (docs/cards 5): the card ready to print at its real size (85.6 × 54 mm), front and back. The browser's
// print dialog prints only the card (the app frame and buttons are hidden when printing).
import { card, photoLink } from '../../data/cards.js';
import { institutionInfo } from '../../data/structure.js';
import { $ } from '../../core/dom.js';
import { state } from '../../core/state.js';
import { errText, printButton } from '../../core/ui.js';
import { navigate } from '../../app/router.js';
import { cardFaces } from './card-face.js';

let back = null;

export async function view() {
  const { data: c, error } = await card(state.param);
  if (error || !c) return `${errText(error || { message: 'البطاقة غير موجودة.' })}<button id="cprBack">رجوع</button>`;
  back = c.record_id;
  const [{ data: inst }, photo] = await Promise.all([institutionInfo(c.institution_code), photoLink(c.snapshot?.photo)]);
  return `<div class="card no-print"><h3>معاينة البطاقة للطباعة</h3>
      <p class="small muted">تُطبع بمقاسها الحقيقي (85.6 × 54 مم). اختر في نافذة الطباعة: الحجم الفعلي 100% وبلا هوامش إضافية.
        البيانات المطبوعة هي ما حُفظ مع البطاقة عند إصدارها.</p>
      ${printButton('طباعة')} <button class="ghost" id="cprBack">رجوع إلى الملف</button></div>
    ${cardFaces(c, { name: inst?.name, number: String(c.snapshot?.full_number || '').slice(0, 7) }, photo)}`;
}

export function bind() {
  $('cprBack').onclick = () => navigate(back ? 'cardperson' : 'cardsearch', back || undefined);
}
