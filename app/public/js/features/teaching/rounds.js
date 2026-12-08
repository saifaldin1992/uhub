// The teacher's exam rounds in a course (migration 0076): absence from the round-1 exam, the second round for those who failed or
// were absent with an excuse, and the third round while the platform owner has it open (ministerial decision). Who sits a round is
// decided by the server; this screen shows its list and saves what the teacher enters.
import { resitCandidates, saveResits, setExamAbsence, roundThree } from '../../data/rounds.js';
import { $, qsa, onData, putWhenReady } from '../../core/dom.js';
import { errText } from '../../core/ui.js';
import { render } from '../../app/router.js';
import { absenceCard, roundCard } from './rounds-parts.js';

let courseId = null;
let sections = null;   // { 2: candidates, 3: candidates }

/** The cards, for a teacher with the grades permission (empty otherwise). */
export async function roundsView(course, list, people, grades, perms) {
  courseId = course.id;
  if (!perms.includes('grades')) return '';
  const [{ data: r2, error }, { data: r3w }] = await Promise.all([resitCandidates(course.id, 2), roundThree()]);
  if (error) return errText(error);
  const open = Boolean(r3w?.open);
  const r3 = open ? (await resitCandidates(course.id, 3)).data || [] : [];
  sections = { 2: r2 || [], 3: r3 };
  return `${absenceCard(list, people, grades)}${roundCard(2, sections[2])}${roundCard(3, sections[3], open)}`;
}

async function saveAbsence(el) {
  const [sid, sem] = el.dataset.abs.split('|');
  el.disabled = true;
  const { error } = await setExamAbsence(sid, courseId, sem, el.value || null);
  el.disabled = false;
  if (error) { $('absMsg').innerHTML = errText({ message: 'لم يُحفظ: لا تملك صلاحية إدخال العلامات.' }); return; }
  await render();   // who sits the second round may have changed
  putWhenReady('absMsg', '<span class="ok">حُفظ الحضور في الامتحان.</span>');
}

async function saveRound(round, publish) {
  const msg = `rMsg${round}`;
  const rows = [];
  for (const c of sections[round]) {
    const k = `${c.student_id}|${c.semester}`;
    const raw = qsa(`[data-rs${round}="${k}"]`)[0]?.value.trim() || '';
    const absence = qsa(`[data-ra${round}="${k}"]`)[0]?.value || '';
    if (raw !== '' && absence) { $(msg).innerHTML = errText({ message: `${c.full_name}: إما درجة أو غياب، لا الاثنان.` }); return; }
    if (raw !== '' && !(Number(raw) >= 0 && Number(raw) <= 100)) {
      $(msg).innerHTML = errText({ message: 'كل درجة يجب أن تكون بين 0 و100.' }); return;
    }
    rows.push({ student_id: c.student_id, semester: c.semester, score: raw === '' ? null : Number(raw), absence: absence || null });
  }
  const { data, error } = await saveResits(courseId, round, rows, publish);
  if (error) { $(msg).innerHTML = errText(error); return; }
  await render();
  putWhenReady(msg, `<span class="ok">حُفظت ${data} نتيجة${publish ? ' ونُشرت' : ''}.</span>`);
}

export function bindRounds() {
  qsa('[data-abs]').forEach((el) => { el.onchange = () => saveAbsence(el); });
  onData('rsave', (round) => saveRound(Number(round), false));
  onData('rpub', (round) => saveRound(Number(round), true));
}
