// F-PER-2 (docs/sis/01): before a new person is created, show the people of the institution who may be the same person.
// The first click warns; a second click on the same name creates anyway (the existing person can instead get a new record
// from «إدارة الأرقام» → «سجل جديد لهذا الشخص», which keeps one file per person).
import { possibleDuplicates } from '../../data/people.js';
import { $, esc } from '../../core/dom.js';
import { fmtId } from '../../core/ids.js';

/** Resolves true when creating may go on; otherwise shows the matches in the message element and re-labels the button. */
export async function duplicateGate(code, name, btn, msgId, label) {
  const key = name.trim();
  if (!key || btn.dataset.dupok === key) return true;
  const { data } = await possibleDuplicates(code, key);
  if (!data?.length) return true;
  btn.dataset.dupok = key;
  btn.textContent = 'إنشاء شخص جديد رغم التشابه';
  btn.dataset.label ||= label;
  $(msgId).innerHTML = `<div class="notice small" id="dupWarn"><b>قد يكون هذا الشخص مسجلاً من قبل:</b><ul class="bullets">
    ${data.map((p) => `<li>${esc(p.full_name)}${p.birth_date ? ` · ${esc(p.birth_date)}` : ''}
      ${p.numbers ? `<br><span class="id small">${p.numbers.split(' · ').map((n) => esc(fmtId(n))).join(' · ')}</span>` : ''}</li>`).join('')}
    </ul>إذا كان الشخص نفسه فأصدر له «سجلاً جديداً» من «إدارة الأرقام» بدل إنشاء شخص ثانٍ.</div>`;
  return false;
}

/** Puts the button back after creating. */
export function resetGate(btn) {
  delete btn.dataset.dupok;
  if (btn.dataset.label) btn.textContent = btn.dataset.label;
}
