// Institution admin, registration office, human resources and auditor: statistics and reports of the information system
// (docs/sis/09). The five measures stay apart; every table downloads as CSV or Excel, and the page prints as PDF.
import { stats, multiRecordPersons } from '../../data/reports.js';
import { recordReasons } from '../../data/people.js';
import { $, esc, onData } from '../../core/dom.js';
import { state, officeInst, adminOf, auditorOf } from '../../core/state.js';
import { errText, printButton } from '../../core/ui.js';
import { downloadCsv } from '../../core/csv.js';
import { downloadXlsx } from '../../core/xlsx.js';
import { render } from '../../app/router.js';
import { kpis, sections, sectionCard, yearLabel, currentYear } from './reports-parts.js';

let year = null;
let shown = [];

export async function view() {
  const code = officeInst();
  const y = year || currentYear();
  const seesNames = adminOf().includes(code) || auditorOf().includes(code);
  const [{ data, error }, { data: reasons }, multi] = await Promise.all([stats(code, y), recordReasons(),
    seesNames ? multiRecordPersons(code) : Promise.resolve({ data: null })]);
  if (error || !data) return errText(error);
  shown = sections(data, Object.fromEntries((reasons || []).map((r) => [r.code, r.name_ar])), multi.data);
  const years = [0, 1, 2].map((k) => currentYear() - k);
  const name = state.me?.institution?.name || '';
  return `<div class="card"><h3>الإحصائيات والتقارير — ${esc(name)}</h3>
      <p class="small muted">السنة الدراسية من 1 أيلول إلى 31 آب. الأعداد محسوبة من السجلات مباشرة؛ الشخص غير السجل، والطالب المسجل الآن
        غير طالب السنة، والقبول الجديد يُحسب بسنة إصدار الرقم.</p>
      <div class="no-print"><label>السنة الدراسية <select id="repYear">${years.map((v) => `<option value="${v}"
        ${v === y ? 'selected' : ''}>${yearLabel(v)}</option>`).join('')}</select></label>
        ${printButton('طباعة / PDF')} <button class="ghost" id="repAllXlsx">تنزيل الكل Excel</button></div>
      <p class="small muted print-only">السنة الدراسية ${yearLabel(y)} · ${esc(new Date().toLocaleDateString('ar-IQ'))}</p></div>
    ${kpis(data)}${shown.map(sectionCard).join('')}`;
}

const file = (key, ext) => `report-${officeInst()}-${year || currentYear()}-${key}.${ext}`;
const find = (key) => shown.find((s) => s.key === key);

export function bind() {
  $('repYear').onchange = (e) => { year = Number(e.target.value); render(); };
  onData('csv', (key) => { const s = find(key); downloadCsv(file(key, 'csv'), s.header, s.rows); });
  onData('xlsx', (key) => { const s = find(key); downloadXlsx(file(key, 'xlsx'), s.header, s.rows, s.title); });
  $('repAllXlsx').onclick = () => {
    const rows = shown.flatMap((s) => [[s.title], s.header, ...s.rows, []]);
    downloadXlsx(file('all', 'xlsx'), [`الإحصائيات ${yearLabel(year || currentYear())}`], rows, 'التقرير');
  };
}
