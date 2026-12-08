// «الترحيل» (migration 0076): after the last exam round the office previews, for a faculty's stage, each student's decision —
// promoted, promoted carrying subjects, or repeating the failed subjects — and applies the chosen ones with the decision number.
// Applying writes the event in each student's record (the stage moves), the decision log and the carried subjects.
import { promotionPreview, promotionApply, semestersOf } from '../../data/rounds.js';
import { faculties } from '../../data/structure.js';
import { $, esc, qsa, putWhenReady } from '../../core/dom.js';
import { officeInst } from '../../core/state.js';
import { errText, today } from '../../core/ui.js';
import { render } from '../../app/router.js';
import { chooser, previewCard, SKIP } from './promotion-parts.js';

const f = { faculty: '', stage: 1, semesters: [] };
let rows = null;   // the preview being shown

export async function view() {
  const code = officeInst();
  const [{ data: facs, error }, { data: sems }] = await Promise.all([faculties(code), semestersOf(code)]);
  if (error) return errText(error);
  const names = Object.fromEntries((facs || []).map((x) => [x.code, `${x.code} — ${x.name}`]));
  if (!f.faculty || !names[f.faculty]) { f.faculty = Object.keys(names)[0] || ''; rows = null; }
  return `${chooser(names, sems || [], f)}<div id="pPreview">${rows ? previewCard(rows) : ''}</div>`;
}

const readChoice = () => {
  f.faculty = $('pFac').value;
  f.stage = Number($('pStage').value);
  f.semesters = qsa('[data-psem]').filter((el) => el.checked).map((el) => el.dataset.psem);
};

async function preview() {
  readChoice();
  if (!f.faculty) { $('pMsg').innerHTML = errText({ message: 'لا كلية في المؤسسة بعد.' }); return; }
  if (!(f.stage >= 1 && f.stage <= 7)) { $('pMsg').innerHTML = errText({ message: 'المرحلة بين 1 و7.' }); return; }
  if (!f.semesters.length) { $('pMsg').innerHTML = errText({ message: 'اختر فصول السنة الدراسية.' }); return; }
  $('pShow').disabled = true;
  const { data, error } = await promotionPreview(officeInst(), f.faculty, f.stage, f.semesters);
  if ($('pShow')) $('pShow').disabled = false;
  if (error) { $('pMsg').innerHTML = errText(error); return; }
  rows = data || [];
  await render();
}

async function apply(btn) {
  const people = qsa('[data-pick]').filter((el) => el.checked).map((el) => el.dataset.pick);
  if (!people.length) { $('pApplyMsg').innerHTML = errText({ message: 'لم تُحدد أي طالب.' }); return; }
  if (!btn.dataset.armed) {   // a second press confirms: the stages of the chosen students change
    btn.dataset.armed = '1'; btn.className = 'danger';
    btn.textContent = `تأكيد تطبيق القرار على ${people.length} طالب`; return;
  }
  btn.disabled = true;
  const { data, error } = await promotionApply(officeInst(), f.faculty, f.stage, f.semesters, people,
    $('pNum').value.trim(), $('pDate').value || today());
  if (error) { btn.disabled = false; $('pApplyMsg').innerHTML = errText(error); return; }
  const skipped = (data.skipped || []).map((s) => {
    const r = rows.find((x) => x.person_id === s.person_id);
    return `<li>${esc(r ? r.full_name : s.person_id)}: ${esc(SKIP[s.reason] || s.reason)}</li>`;
  }).join('');
  rows = null;
  await render();
  const notApplied = skipped ? `<p class="small">لم يُطبَّق:</p><ul class="small">${skipped}</ul>` : '';
  putWhenReady('pMsg', `<span class="ok">طُبّق قرار ${data.applied} طالب.</span>${notApplied}`);
}

export function bind() {
  $('pShow').onclick = preview;
  $('pFac').onchange = () => { rows = null; readChoice(); $('pPreview').innerHTML = ''; };
  $('pStage').oninput = () => { rows = null; $('pPreview').innerHTML = ''; };
  qsa('[data-psem]').forEach((el) => { el.onchange = () => { rows = null; $('pPreview').innerHTML = ''; }; });
  if ($('pApply')) $('pApply').onclick = (ev) => apply(ev.currentTarget);
}
