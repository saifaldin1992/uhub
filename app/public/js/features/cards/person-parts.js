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

const CAUSES = { lost: 'بدل فاقد (بغرامة)', damaged: 'بدل تالف (بغرامة)', photo: 'تغيير الصورة بطلب صاحبها (بغرامة)',
  other: 'سبب من المؤسسة (مجاناً)' };
const replaceable = (c) => (ACTIONS[c.status] || []).some(([to]) => to === 'replace');
// the replacement cause decides the fee (decision 12); a student's fee goes to their financial record, staff give a receipt
const causePart = (c) => `<div class="row mt-1"><select id="cause-${c.id}">${Object.entries(CAUSES).map(([k, l]) =>
  `<option value="${k}" ${c.status === 'lost' && k === 'lost' ? 'selected' : ''}>${l}</option>`).join('')}</select>
  <input id="rcpt-${c.id}" maxlength="60" placeholder="رقم وصل الدفع (للموظفين)"></div>`;

/** NFC chip of an open card: the bound chip (last 4 characters only) or a field to bind one; and renewing the QR code. */
function chipPart(c, chip) {
  if (!['pending', 'active'].includes(c.status)) return '';
  const bound = chip ? `<span class="pill ok">شريحة NFC …${esc(chip.uid_last4)}</span>
      <button class="ghost mt-1" data-nfcfree="${c.id}">فك الشريحة</button>`
    : `<input id="nfc-${c.id}" dir="ltr" maxlength="40" placeholder="معرّف الشريحة، مثل 04:A1:B2:C3:D4:E5:F6">
      <button class="ghost mt-1" data-nfcbind="${c.id}">ربط شريحة NFC</button>`;
  return `<div class="row mt-1">${bound}<button class="ghost mt-1" data-qrnew="${c.id}">تجديد رمز QR</button></div>`;
}

/** One card with its actions; changes that close or suspend a card ask for the reason. */
export function cardRow(c, chip = null, sync = null) {
  const acts = (ACTIONS[c.status] || []).map(([to, label]) => `<button class="${['cancelled', 'lost'].includes(to) ? 'danger' : 'ghost'} mt-1"
    data-cardact="${c.id}" data-to="${to}">${label}</button>`).join(' ');
  const open = ['pending', 'active', 'suspended'].includes(c.status);
  return `<div class="card"><div class="row"><div><h3 class="id" dir="ltr">${esc(c.card_number)}</h3>
      <span class="small muted">الإصدار ${esc(c.issue_no)} · ${(c.kinds || []).map((k) => CARD_KINDS[k]).join('، ')}
      · صدرت ${esc(fmtDate(c.issued_on))}${c.expires_on ? ` · تنتهي ${esc(fmtDate(c.expires_on))}` : ''}</span></div>
      <span class="pill ${CARD_TONE[c.status]}">${CARD_STATUS[c.status]}</span></div>
    ${acts ? `<div class="mt-2"><input id="why-${c.id}" maxlength="300" placeholder="السبب (للإيقاف والفقدان والإلغاء والاستبدال وفك الشريحة وتجديد الرمز)">
      ${replaceable(c) ? causePart(c) : ''}${acts}</div>` : ''}
    ${sync && sync.total ? `<p class="small ${sync.reached < sync.total ? 'warn' : 'muted'}">آخر تغيير على هذه البطاقة وصل إلى
      ${sync.reached} من ${sync.total} أجهزة${sync.reached < sync.total ? ' — الباقي لم يطبقه بعد' : ''}.</p>` : ''}
    ${chipPart(c, chip)}
    ${open ? `<button class="ghost mt-1" data-cardprint="${c.id}">معاينة وطباعة</button>` : ''}
    <p id="cmsg-${c.id}" class="small"></p></div>`;
}

export function historyTable(events, numberOf) {
  return table(['الوقت', 'البطاقة', 'العملية', 'من ← إلى', 'السبب'], events.map((e) => `<tr><td class="id small">${esc(fmtDateTime(e.at))}</td>
    <td class="id small" dir="ltr">${esc(numberOf(e.card_id))}</td><td>${CARD_EVENTS[e.event] || esc(e.event)}</td>
    <td class="small">${e.from_status ? CARD_STATUS[e.from_status] : '—'} ← ${CARD_STATUS[e.to_status]}</td>
    <td class="small">${esc(e.reason || '')}</td></tr>`));
}
