// Dean / head: students of the faculty or department with averages, failing courses and absence.
import { leaderStudents } from '../../data/leader.js';
import { enhance } from '../../core/enhance.js';
import { $, esc, onData } from '../../core/dom.js';
import { fmtId } from '../../core/ids.js';
import { STUDENT_STATUS } from '../../core/labels.js';
import { table, errText, moreButton, PAGE_SIZE } from '../../core/ui.js';
import { navigate } from '../../app/router.js';
import { scope, scopeHeader, score, absence, atRisk } from './parts.js';

let rows = [];
let limit = PAGE_SIZE;

const row = (s) => `<tr><td><b>${esc(s.full_name)}</b><br><span class="small muted id">${fmtId(String(s.uid).trim())}</span></td>
  <td>${esc(s.level)}</td><td class="small">${STUDENT_STATUS[s.status] || esc(s.status)}</td><td>${score(s.avg_score)}</td>
  <td>${Number(s.failing) ? `<span class="bad">${esc(s.failing)}</span>` : '0'}</td><td>${absence(s.absence_rate)}</td>
  <td><button class="ghost" data-openlead="${s.person_id}">السجل</button></td></tr>`;

function draw() {
  const q = $('lsSearch').value.trim();
  const risk = $('lsRisk').checked;
  const shown = rows.filter((s) => (!q || s.full_name.includes(q) || String(s.uid).includes(q)) && (!risk || atRisk(s)));
  $('lsList').innerHTML = table(['الطالب', 'المرحلة', 'الحالة', 'المعدل', 'رسوب', 'الغياب', ''], shown.slice(0, limit).map(row))
    + moreButton(limit, shown.length);
  enhance($('lsList'));
  if ($('showMore')) $('showMore').onclick = () => { limit += PAGE_SIZE; draw(); };
  $('lsCount').textContent = `${shown.length} من ${rows.length}`;
  onData('openlead', (id) => navigate('leadstudent', id));
}

export async function view() {
  const s = scope();
  const { data, error } = await leaderStudents(s);
  if (error) return errText(error);
  rows = data || [];
  return `${scopeHeader(s)}<div class="card"><div class="row"><h3>الطلاب</h3><span class="small muted" id="lsCount"></span></div>
    <div class="grid form"><div><label for="lsSearch">بحث بالاسم أو الرقم</label><input id="lsSearch" type="search"></div>
      <label class="row"><span>من يحتاج متابعة فقط</span><input type="checkbox" id="lsRisk"></label></div>
    <div id="lsList" class="mt-2"></div></div>`;
}

export function bind() {
  limit = PAGE_SIZE;
  draw();
  $('lsSearch').oninput = () => { limit = PAGE_SIZE; draw(); };
  $('lsRisk').onchange = () => { limit = PAGE_SIZE; draw(); };
}
