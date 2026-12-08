// The third exam round (migration 0076): opened by the platform owner for every institution when the ministry decides it, with the
// decision's number, and closed when it ends. While it is open, teachers see a «الدور الثالث» sheet for the students who did not
// pass the second round.
import { roundThree, openRoundThree, closeRoundThree } from '../../data/rounds.js';
import { $, esc } from '../../core/dom.js';
import { errText, fmtDateTime } from '../../core/ui.js';
import { render } from '../../app/router.js';

export async function roundThreeCard() {
  const { data, error } = await roundThree();
  if (error) return errText(error);
  const w = data.open;
  const last = data.history.find((h) => h.closed_at);
  return `<div class="card"><h3>الدور الثالث</h3>
    <p class="small muted">يُفتح بقرار وزاري لكل المؤسسات معاً، لمن لم ينجح في الدور الثاني.</p>
    ${w ? `<p><span class="pill ok">مفتوح</span> منذ <span class="id">${esc(fmtDateTime(w.opened_at))}</span> — القرار: <b>${esc(w.decision)}</b></p>
      <button class="danger" id="r3Close">إغلاق الدور الثالث</button>`
    : `<p><span class="pill">مغلق</span>${last ? ` — آخر فتح بالقرار <b>${esc(last.decision)}</b>` : ''}</p>
      <label for="r3Decision">رقم القرار الوزاري وتاريخه</label><input id="r3Decision" maxlength="200" placeholder="مثلاً: 1234 في 2027-08-01">
      <button id="r3Open">فتح الدور الثالث لكل المؤسسات</button>`}
    <p id="r3Msg" class="small"></p></div>`;
}

export function bindRoundThree() {
  if ($('r3Open')) {
    $('r3Open').onclick = async () => {
      const decision = $('r3Decision').value.trim();
      if (decision.length < 3) { $('r3Msg').innerHTML = errText({ message: 'اكتب رقم القرار الوزاري.' }); return; }
      const { error } = await openRoundThree(decision);
      if (error) $('r3Msg').innerHTML = errText(error); else render();
    };
  }
  if ($('r3Close')) {
    $('r3Close').onclick = async (ev) => {
      const b = ev.currentTarget;
      if (!b.dataset.armed) { b.dataset.armed = '1'; b.textContent = 'تأكيد الإغلاق'; return; }
      const { error } = await closeRoundThree();
      if (error) $('r3Msg').innerHTML = errText(error); else render();
    };
  }
}
