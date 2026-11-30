// Card office (docs/cards 1): the summary of the section — cards by status, cards ending within 30 days, people with an
// active record and no card, and people with no approved photo yet (their cards cannot be issued).
import { overview } from '../../data/cards.js';
import { expiring } from '../../data/access.js';
import { $, esc } from '../../core/dom.js';
import { officeInst } from '../../core/state.js';
import { CARD_STATUS } from '../../core/labels.js';
import { errText } from '../../core/ui.js';
import { navigate } from '../../app/router.js';

const tile = (n, label, hint = '') => `<div class="card stat"><div class="n">${Number(n || 0).toLocaleString('en-US')}</div>
  <div class="l">${esc(label)}</div>${hint ? `<div class="small muted">${esc(hint)}</div>` : ''}</div>`;

export async function view() {
  const [{ data, error }, { data: ending }] = await Promise.all([overview(officeInst()), expiring(officeInst())]);
  if (error || !data) return errText(error || { message: 'لا تملك صلاحية قسم البطاقات.' });
  const by = data.by_status || {};
  const s = data.settings;
  const numbering = s ? `${s.prefix || ''}${String(Math.max(s.last_no + 1, s.start_no)).padStart(s.digits, '0')}` : '—';
  return `<div class="grid">${tile(by.active, 'بطاقات فعالة')}${tile(data.pending, 'قيد الإصدار', 'بانتظار التسليم والتفعيل')}
      ${tile(by.suspended, 'موقوفة')}${tile((by.lost || 0) + (by.cancelled || 0), 'مفقودة أو ملغاة')}</div>
    <div class="grid">${tile(data.expiring_30, 'تنتهي خلال 30 يوماً')}${tile(data.active_without_card, 'سجلات نشطة بلا بطاقة')}
      ${tile(data.without_photo, 'بلا صورة معتمدة', 'تُضاف الصورة في ملف الشخص')}
      ${tile(ending, 'استثناءات تنتهي خلال 14 يوماً', 'تُجدَّد من «الاستثناءات» أو «المصاعد»')}</div>
    <div class="card"><h3>الترقيم</h3><p>رقم البطاقة التالي: <b class="id" dir="ltr">${esc(numbering)}</b></p>
      <p class="small muted">رقم البطاقة تسلسل خاص بالمؤسسة ومنفصل عن رقم الشخص، ولا يُعاد استخدامه. يُضبط من «إعدادات البطاقات».</p>
      <button id="goIssue">إصدار بطاقة</button> <button class="ghost" id="goList">كل البطاقات</button></div>
    <div class="card"><h3>الحالات</h3><p class="small">${Object.entries(CARD_STATUS)
      .map(([k, v]) => `${esc(v)}: <b>${Number(by[k] || 0)}</b>`).join(' · ')}</p></div>`;
}

export function bind() {
  if ($('goIssue')) $('goIssue').onclick = () => navigate('cardsearch');
  if ($('goList')) $('goList').onclick = () => navigate('cardlist');
}
