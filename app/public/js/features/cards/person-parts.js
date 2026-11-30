// Building blocks of a person's card file: the checks before issuing, one card with the actions its status allows, and
// the history of the person's cards.
import { esc } from '../../core/dom.js';
import { CARD_STATUS, CARD_TONE, CARD_KINDS, CARD_EVENTS } from '../../core/labels.js';
import { table, fmtDate, fmtDateTime } from '../../core/ui.js';

const ok = (yes, good, bad) => `<li class="${yes ? 'ok' : 'bad'}">${yes ? '✓' : '✗'} ${esc(yes ? good : bad)}</li>`;

/** The conditions of card_issue, shown before the officer presses «إصدار». Returns { html, ready }. */
export function checks(p) {
  const s = p.snapshot || {};
  const items = [
    [p.record_status === 'active', 'السجل نشط', 'السجل غير نشط: لا تُصدر بطاقة إلا لسجل نشط'],
    [Boolean(s.photo), 'توجد صورة معتمدة', 'لا توجد صورة معتمدة: تُضاف في ملف الشخص'],
    [Boolean(s.full_name_en), 'الاسم بالإنجليزية موجود', 'الاسم بالإنجليزية ناقص: يُضاف في ملف الشخص'],
    [!p.has_open_card || p.allow_two, 'لا توجد بطاقة مفتوحة لهذا السجل', 'للسجل بطاقة مفتوحة: استبدلها بدل إصدار جديدة'],
  ];
  return { html: `<ul class="bullets small">${items.map(([y, g, b]) => ok(y, g, b)).join('')}</ul>`, ready: items.every(([y]) => y) };
}

const ACTIONS = {
  pending: [['active', 'تفعيل'], ['cancelled', 'إلغاء']],
  active: [['suspended', 'إيقاف مؤقت'], ['lost', 'إبلاغ فقدان'], ['replace', 'استبدال'], ['cancelled', 'إلغاء']],
  suspended: [['active', 'إعادة تفعيل'], ['lost', 'إبلاغ فقدان'], ['replace', 'استبدال'], ['cancelled', 'إلغاء']],
  lost: [['replace', 'إصدار بديل']],
  expired: [['renew', 'تجديد']],
};

/** One card with its actions; changes that close or suspend a card ask for the reason. */
export function cardRow(c) {
  const acts = (ACTIONS[c.status] || []).map(([to, label]) => `<button class="${['cancelled', 'lost'].includes(to) ? 'danger' : 'ghost'} mt-1"
    data-cardact="${c.id}" data-to="${to}">${label}</button>`).join(' ');
  const open = ['pending', 'active', 'suspended'].includes(c.status);
  return `<div class="card"><div class="row"><div><h3 class="id" dir="ltr">${esc(c.card_number)}</h3>
      <span class="small muted">الإصدار ${esc(c.issue_no)} · ${(c.kinds || []).map((k) => CARD_KINDS[k]).join('، ')}
      · صدرت ${esc(fmtDate(c.issued_on))}${c.expires_on ? ` · تنتهي ${esc(fmtDate(c.expires_on))}` : ''}</span></div>
      <span class="pill ${CARD_TONE[c.status]}">${CARD_STATUS[c.status]}</span></div>
    ${acts ? `<div class="mt-2"><input id="why-${c.id}" maxlength="300" placeholder="السبب (مطلوب للإيقاف والفقدان والإلغاء والاستبدال)">
      ${acts}</div>` : ''}
    ${open ? `<button class="ghost mt-1" data-cardprint="${c.id}">معاينة وطباعة</button>` : ''}
    <p id="cmsg-${c.id}" class="small"></p></div>`;
}

export function historyTable(events, numberOf) {
  return table(['الوقت', 'البطاقة', 'العملية', 'من ← إلى', 'السبب'], events.map((e) => `<tr><td class="id small">${esc(fmtDateTime(e.at))}</td>
    <td class="id small" dir="ltr">${esc(numberOf(e.card_id))}</td><td>${CARD_EVENTS[e.event] || esc(e.event)}</td>
    <td class="small">${e.from_status ? CARD_STATUS[e.from_status] : '—'} ← ${CARD_STATUS[e.to_status]}</td>
    <td class="small">${esc(e.reason || '')}</td></tr>`));
}
