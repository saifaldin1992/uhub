// The presidency (migration 0058): رئيس الجامعة and the two معاونين, chosen by the admin among the teaching or administrative
// staff. Shown in the files and the exports; it reads the whole institution as a dean reads a college.
import { presidency, setPresidency } from '../../data/fields.js';
import { $, onData } from '../../core/dom.js';
import { errText, options } from '../../core/ui.js';
import { render } from '../../app/router.js';

const ROLES = { president: 'رئيس الجامعة', vice_president_academic: 'معاون رئيس الجامعة للشؤون العلمية',
  vice_president_admin: 'معاون رئيس الجامعة للشؤون الإدارية' };

/** `people`: { person_id: name } of the teaching and administrative staff. */
export async function presidencyCard(code, people) {
  const { data } = await presidency(code);
  const now = Object.fromEntries((data || []).map((r) => [r.role, r.person_id]));
  const opts = { '': '— غير معيّن —', ...people };
  return `<div class="card"><h3>رئاسة الجامعة</h3><div class="grid form">${Object.entries(ROLES).map(([role, label]) => `<div>
      <label for="pr-${role}">${label}</label><div class="row"><select id="pr-${role}">${options(opts, now[role] || '')}</select>
      <button class="ghost" data-prsave="${role}">حفظ</button></div></div>`).join('')}</div><p id="prMsg" class="small"></p></div>`;
}

export function bindPresidency(code) {
  onData('prsave', async (role) => {
    const { error } = await setPresidency(code, role, $(`pr-${role}`).value);
    if (error) $('prMsg').innerHTML = errText(error); else render();
  });
}
