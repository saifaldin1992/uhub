// Statistics and reports (docs/sis/09, R1-R9): turns the server's counts into named tables. Every table can be shown,
// downloaded (CSV, Excel) and printed. Counts only, except the list of people with several records (admin and auditor).
import { esc } from '../../core/dom.js';
import { SHIFTS, DEGREES, RANKS, CONTRACTS, RECORD_CATEGORY, RECORD_STATUS } from '../../core/labels.js';
import { table } from '../../core/ui.js';

const n = (v) => Number(v || 0).toLocaleString('en-US');
const pairs = (obj, names = {}) => Object.entries(obj || {}).sort((a, b) => b[1] - a[1]).map(([k, v]) => [names[k] || k, v]);
const NONE = { none: 'غير محدد', 0: 'غير محدد' };

/** Academic year Y runs from September Y to August Y+1. */
export const yearLabel = (y) => `${y}/${y + 1}`;
export const currentYear = () => { const d = new Date(); return d.getMonth() >= 8 ? d.getFullYear() : d.getFullYear() - 1; };

/** R1: the five measures that must never be mixed up, each with its meaning. */
export function kpis(s) {
  const tile = (v, l, hint) => `<div class="card stat" title="${esc(hint)}"><div class="n" data-kpi="${esc(l)}">${n(v)}</div>
    <div class="l">${esc(l)}</div><div class="small muted">${esc(hint)}</div></div>`;
  return `<div class="grid">${tile(s.unique_persons, 'الأشخاص', 'كل شخص يُحسب مرة واحدة مهما تعددت سجلاته')}
    ${tile(s.records_issued, 'السجلات الصادرة', 'كل رقم صدر، ومنها الملغى والمنتهي')}
    ${tile(s.students_now, 'الطلاب المسجلون الآن', 'سجل طالب نشط وانتساب قائم اليوم')}
    ${tile(s.students_in_year, `طلاب سنة ${yearLabel(s.academic_year)}`, 'كل من كان منتسباً في أي وقت من السنة الدراسية')}
    ${tile(s.new_admissions, 'القبول الجديد', `أرقام قبول صدرت في ${s.academic_year} (بدون الملغاة)`)}</div>
  <div class="grid">${tile(s.readmissions, 'إعادة القبول', 'أرقام جديدة لطلاب عادوا بعد ترك أو فصل')}
    ${tile(s.teaching_now, 'التدريسيون الآن', 'هيئة تدريسية ومحاضرون خارجيون')}
    ${tile(s.admin_staff_now, 'الموظفون الإداريون الآن', 'سجلات وظيفية نشطة')}
    ${tile(s.multi_record_persons, 'أشخاص لهم أكثر من سجل', 'عادوا بعد ترك، أو تخرجوا وعُيِّنوا')}</div>`;
}

/** All the tables of the report: { key, title, header, rows }. Cells are plain text, so they export as they appear. */
export function sections(s, reasons, multi) {
  const why = (code) => reasons[code] || code;
  const list = [
    { key: 'units', title: 'الطلاب حسب الكلية أو المعهد', header: ['الوحدة', 'الآن', `خلال ${yearLabel(s.academic_year)}`],
      rows: (s.by_unit || []).map((u) => [u.name, u.now, u.year]) },
    { key: 'depts', title: 'الطلاب حسب القسم (الآن)', header: ['القسم', 'العدد'], rows: (s.by_department || []).map((d) => [d.name, d.n]) },
    { key: 'stages', title: 'الطلاب حسب المرحلة (الآن)', header: ['المرحلة', 'العدد'],
      rows: Object.entries(s.by_stage || {}).sort((a, b) => a[0] - b[0]).map(([k, v]) => [k === '0' ? NONE[0] : `المرحلة ${k}`, v]) },
    { key: 'shifts', title: 'الطلاب حسب الدراسة (الآن)', header: ['الدراسة', 'العدد'], rows: pairs(s.by_shift, { ...NONE, ...SHIFTS }) },
    { key: 'degrees', title: 'الطلاب حسب الشهادة (الآن)', header: ['الشهادة', 'العدد'], rows: pairs(s.by_degree, { ...NONE, ...DEGREES }) },
    { key: 'events', title: `أحداث السجلات خلال ${yearLabel(s.academic_year)}`, header: ['الحدث', 'العدد'],
      rows: Object.entries(s.events || {}).sort((a, b) => b[1] - a[1]).map(([k, v]) => [why(k), v]) },
    { key: 'staffunits', title: 'الكادر حسب الوحدة (الآن)', header: ['الوحدة', 'تدريسيون', 'إداريون'],
      rows: (s.staff_by_unit || []).map((u) => [u.name, u.teaching, u.admin]) },
    { key: 'ranks', title: 'التدريسيون حسب اللقب العلمي', header: ['اللقب', 'العدد'], rows: pairs(s.staff_by_rank, { ...NONE, ...RANKS, '': NONE.none }) },
    { key: 'contracts', title: 'الكادر حسب نوع التعاقد', header: ['التعاقد', 'العدد'], rows: pairs(s.staff_by_contract, { ...NONE, ...CONTRACTS }) },
    { key: 'status', title: 'السجلات حسب الحالة', header: ['الحالة', 'العدد'], rows: pairs(s.records_by_status, RECORD_STATUS) },
    { key: 'numbers', title: 'الأرقام الصادرة حسب سنة الإصدار والفئة', header: ['سنة الإصدار', 'الفئة', 'الصادر', 'الملغى', 'آخر تسلسل', 'المستخدم من 99,999'],
      rows: (s.numbers || []).map((r) => [String(r.year), RECORD_CATEGORY[r.category] || r.category, r.issued, r.cancelled, r.last,
        `${((Number(r.last) / 99999) * 100).toFixed(2)}%`]) },
    { key: 'cancel', title: 'أسباب إلغاء الأرقام', header: ['السبب', 'العدد'], rows: pairs(s.cancel_reasons).map(([k, v]) => [why(k), v]) },
  ];
  if (multi) {
    list.push({ key: 'multi', title: 'الأشخاص الذين لهم أكثر من سجل', header: ['الاسم', 'عدد السجلات', 'الأرقام'],
      rows: multi.map((p) => [p.full_name, p.records, p.numbers]) });
  }
  return list;
}

const cellHtml = (v, i, key) => (key === 'multi' && i === 2 ? `<span class="id small">${esc(v)}</span>` : esc(typeof v === 'number' ? n(v) : v));

/** One table as a card with its download buttons (hidden when printing). */
export function sectionCard(sec) {
  const rows = sec.rows.map((r) => `<tr>${r.map((v, i) => `<td>${cellHtml(v, i, sec.key)}</td>`).join('')}</tr>`);
  return `<div class="card report" data-section="${esc(sec.key)}"><h3>${esc(sec.title)}</h3>
    ${sec.rows.length ? table(sec.header, rows) : '<p class="muted small">لا توجد بيانات.</p>'}
    ${sec.rows.length ? `<div class="no-print mt-2"><button class="ghost" data-csv="${esc(sec.key)}">CSV</button>
      <button class="ghost" data-xlsx="${esc(sec.key)}">Excel</button></div>` : ''}</div>`;
}
