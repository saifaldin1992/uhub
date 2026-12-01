// Card office (docs/cards 3–5, 13): one person's card file. The person's data and photo are read from their own file
// (never edited here); the checks, a live preview, issuing, and every card with its history.
import { preview, cardsOfRecord, cardEvents, issueCard, setStatus, replaceCard, photoLink, chips, bindNfc, releaseNfc, renewQr }
  from '../../data/cards.js';
import { $, esc, onData } from '../../core/dom.js';
import { state, officeInst } from '../../core/state.js';
import { RECORD_CATEGORY, RECORD_STATUS, CARD_KINDS } from '../../core/labels.js';
import { errText } from '../../core/ui.js';
import { render, navigate } from '../../app/router.js';
import { cardFaces } from './card-face.js';
import { devices } from '../../data/access.js';
import { checks, cardRow, historyTable } from './person-parts.js';

export async function view() {
  const rec = state.param;
  const [{ data: p, error }, { data: cards }] = await Promise.all([preview(rec), cardsOfRecord(rec)]);
  if (error || !p) return `${errText(error || { message: 'اختر شخصاً من البحث.' })}<button id="cpBack">البحث</button>`;
  const s = p.snapshot;
  document.getElementById('pageTitle').textContent = s.full_name;
  const photo = await photoLink(s.photo);
  const list = cards || [];
  const ids = list.map((c) => c.id);
  const [{ data: events }, { data: chipRows }, { data: devs }] = list.length
    ? await Promise.all([cardEvents(ids), chips(ids), devices(officeInst())]) : [{ data: [] }, { data: [] }, { data: [] }];
  const live = (devs || []).filter((d) => d.active);
  const syncOf = (c) => ({ total: live.length, reached: live.filter((d) => d.acked_version >= (c.sync_version || 0)).length });
  const chipOf = (id) => (chipRows || []).find((x) => x.card_id === id && x.status === 'active') || null;
  const num = Object.fromEntries(list.map((c) => [c.id, c.card_number]));
  const ck = checks(p);
  const draft = { snapshot: s, card_number: p.next_number, issue_no: p.next_issue, issued_on: new Date(), expires_on: p.expires_on };
  return `<div class="card"><div class="row"><div><h3>${esc(s.full_name)}</h3>
      <span class="small muted"><span dir="ltr">${esc(s.full_name_en || '—')}</span> · ${RECORD_CATEGORY[p.category] || ''}
      · ${RECORD_STATUS[p.record_status] || ''} · ${esc(s.unit || s.unit_staff || '')}</span></div>
      <button class="ghost" id="cpBack">البحث</button></div>
      <p class="small muted">البيانات والصورة من ملف الشخص الأصلي ولا تُعدَّل من هنا.</p></div>
    <div class="card"><h3>إصدار بطاقة جديدة</h3>${ck.html}
      ${ck.ready ? `<div class="row">${Object.entries(CARD_KINDS).map(([k, l]) => `<label class="row"><input type="checkbox"
        data-kind="${k}" ${k === 'printed' ? 'checked' : ''}> ${l}</label>`).join('')}</div>
        <p class="small muted">المعاينة — الرقم يُثبَّت عند الإصدار:</p>${cardFaces(draft, p.institution, photo)}
        <button class="mt-2" id="cpIssue">إصدار البطاقة</button>` : ''}<p id="cpMsg" class="small"></p></div>
    ${list.map((c) => cardRow(c, chipOf(c.id), syncOf(c))).join('')}
    ${list.length ? `<div class="card"><h3>تاريخ البطاقات</h3>${historyTable(events || [], (id) => num[id] || '')}</div>` : ''}`;
}

export function bind() {
  $('cpBack').onclick = () => navigate('cardsearch');
  if ($('cpIssue')) $('cpIssue').onclick = async () => {
    const kinds = [...document.querySelectorAll('[data-kind]:checked')].map((x) => x.dataset.kind);
    if (!kinds.length) { $('cpMsg').innerHTML = errText({ message: 'اختر نوع البطاقة.' }); return; }
    const { error } = await issueCard(state.param, kinds);
    if (error) $('cpMsg').innerHTML = errText(error); else render();
  };
  onData('cardact', async (id, btn) => {
    const to = btn.dataset.to;
    const why = $(`why-${id}`).value.trim();
    if (to === 'cancelled' && !btn.dataset.armed) { btn.dataset.armed = '1'; btn.textContent = 'تأكيد الإلغاء النهائي'; return; }
    const res = to === 'replace' || to === 'renew'
      ? await replaceCard(id, why, to === 'renew', $(`cause-${id}`)?.value, $(`rcpt-${id}`)?.value.trim()) : await setStatus(id, to, why);
    if (res.error) $(`cmsg-${id}`).innerHTML = errText(res.error); else render();
  });
  onData('cardprint', (id) => navigate('cardprint', id));
  const done = (id) => (res) => (res.error ? ($(`cmsg-${id}`).innerHTML = errText(res.error)) : render());
  onData('nfcbind', async (id) => done(id)(await bindNfc(id, $(`nfc-${id}`).value)));
  onData('nfcfree', async (id) => done(id)(await releaseNfc(id, $(`why-${id}`)?.value.trim())));
  onData('qrnew', async (id) => done(id)(await renewQr(id, $(`why-${id}`)?.value.trim())));
}
