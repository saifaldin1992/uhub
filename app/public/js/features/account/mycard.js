// The cardholder's digital card (docs/cards 7): the card with a QR code that changes every minute — a screenshot stops
// working within about two minutes. The code holds no personal data; scanning it opens the institution's verification page.
import { myDigitalCards, photoLink } from '../../data/cards.js';
import { esc } from '../../core/dom.js';
import { CARD_STATUS, CARD_TONE } from '../../core/labels.js';
import { errText } from '../../core/ui.js';
import { qrSvg, verifyUrl } from '../../core/qr.js';
import { cardFaces } from '../cards/card-face.js';

let timer = null;

async function refresh() {
  const box = document.getElementById('myQr');
  if (!box) { clearInterval(timer); timer = null; return; }   // the person left the page
  const { data } = await myDigitalCards();
  const token = data?.[0]?.token;
  box.innerHTML = token ? qrSvg(verifyUrl(token)) : '';
  const at = document.getElementById('myQrAt');
  if (at) at.textContent = new Date().toLocaleTimeString('ar-IQ');
}

export async function view() {
  const { data, error } = await myDigitalCards();
  if (error) return errText(error);
  const c = data?.[0];
  if (!c) return `<div class="card"><h3>بطاقتي الرقمية</h3>
    <p class="muted">لا توجد لك بطاقة رقمية فعالة. تُصدرها شعبة الهويات والبطاقات في مؤسستك.</p></div>`;
  const photo = await photoLink(c.snapshot?.photo);
  const live = c.token ? `<div class="card narrow center"><div id="myQr" class="my-qr">${qrSvg(verifyUrl(c.token))}</div>
      <p class="small muted">يتجدد الرمز كل دقيقة؛ لقطة الشاشة لا تصلح بعد دقيقتين.
        آخر تحديث: <span id="myQrAt">${new Date().toLocaleTimeString('ar-IQ')}</span></p></div>`
    : '<div class="card"><p class="bad">البطاقة موقوفة مؤقتاً؛ لا يظهر رمز التحقق حتى تُعاد.</p></div>';
  return `<div class="card"><div class="row"><h3>بطاقتي الرقمية</h3>
      <span class="pill ${CARD_TONE[c.status]}">${CARD_STATUS[c.status]}</span></div>
      ${cardFaces({ ...c, issue_no: '', issued_on: null }, { name: c.institution, number: c.inst_number }, photo)}</div>${live}`;
}

export function bind() {
  if (timer) clearInterval(timer);
  if (document.getElementById('myQr')) { refresh(); timer = setInterval(refresh, 30000); }
}
