// Parts of «القوائم والتصدير»: the categories the user may export, the filters of a category, the column chooser, and the
// Arabic value of a cell (codes such as morning or permanent are shown by name).
import { esc } from '../../core/dom.js';
import { options } from '../../core/ui.js';
import { RECORD_CATEGORY, RECORD_STATUS, SHIFTS, DEGREES, CHANNELS, RANKS, CONTRACTS, CARD_STATUS, STAGES } from '../../core/labels.js';
import { adminOf, registrarOf, hrOf, auditorOf, cardsOf } from '../../core/state.js';

export const SECTION_OF = { 1: 'student', 2: 'teaching', 3: 'staff', 4: 'external' };
const ALL = { '': 'الكل' };
const GENDER = { male: 'ذكر', female: 'أنثى' };
const BOOL = { yes: 'نعم', no: 'لا' };
const BY_KEY = { category: RECORD_CATEGORY, record_status: RECORD_STATUS, shift: SHIFTS, degree: DEGREES, channel: CHANNELS,
  academic_rank: RANKS, contract_type: CONTRACTS, staff_contract_type: CONTRACTS, ext_contract_type: CONTRACTS, gender: GENDER };

/** The categories this office may list (as the server checks them: can_see_category). */
export function categoriesFor(code) {
  const all = [adminOf(), auditorOf(), cardsOf()].some((r) => r.includes(code));
  return Object.keys(RECORD_CATEGORY).map(Number)
    .filter((c) => all || (c === 1 && registrarOf().includes(code)) || (c > 1 && hrOf().includes(code)));
}

/** One cell as text: names for codes, «yes/no» fields in Arabic, the card as «number — status». */
export function cellText(key, value, kinds) {
  if (value === null || value === undefined || value === '') return '';
  if (key === 'card') { const [n, s] = String(value).split('|'); return `${n} — ${CARD_STATUS[s] || s}`; }
  if (BY_KEY[key]) return BY_KEY[key][value] || String(value);
  if (kinds[key] === 'boolean') return BOOL[value] || String(value);
  return String(value);
}

const sel = (id, label, map, value) => `<div><label for="${id}">${label}</label><select id="${id}">${options({ ...ALL, ...map }, value || '')}</select></div>`;

/** The filters of one category (students: college, department, stage, section, study type, degree; staff: contract). */
export function filtersForm(cat, opts, f) {
  const units = Object.fromEntries((opts.units || []).map((u) => [u.id, u.name]));
  const deps = Object.fromEntries((opts.departments || []).filter((d) => !f.unit || d.unit === f.unit).map((d) => [d.id, d.name]));
  const status = { active: 'نشط', suspended: 'موقوف مؤقتاً', ended: 'منتهٍ', all: 'الكل (عدا الملغى)' };
  const common = sel('lfUnit', 'الكلية أو الوحدة', units, f.unit) + sel('lfDep', 'القسم', deps, f.department)
    + `<div><label for="lfStatus">حالة السجل</label><select id="lfStatus">${options(status, f.status || 'active')}</select></div>`;
  if (cat !== 1) return `<div class="grid form">${common}${sel('lfContract', 'نوع التعاقد', CONTRACTS, f.contract)}</div>`;
  const stages = Object.fromEntries(Object.entries(STAGES).filter(([k]) => k !== ''));
  const sections = Object.fromEntries((opts.sections || []).map((s) => [s, s]));
  return `<div class="grid form">${common}${sel('lfStage', 'المرحلة', stages, f.stage)}${sel('lfSection', 'الشعبة', sections, f.section)}
    ${sel('lfShift', 'نوع الدراسة', SHIFTS, f.shift)}${sel('lfDegree', 'الشهادة', DEGREES, f.degree)}</div>`;
}

export function readFilters(cat) {
  const v = (id) => document.getElementById(id)?.value || '';
  const f = { unit: v('lfUnit'), department: v('lfDep'), status: v('lfStatus') };
  if (cat === 1) Object.assign(f, { stage: v('lfStage'), section: v('lfSection'), shift: v('lfShift'), degree: v('lfDegree') });
  else f.contract = v('lfContract');
  return Object.fromEntries(Object.entries(f).filter(([, x]) => x));
}

/** The column chooser: the shown fields of the common section and of the category's section, all ticked by default. */
export function columnsForm(fields, chosen) {
  return `<details class="mt-1"><summary>الأعمدة (${chosen.size} من ${fields.length})</summary>
    <p class="small muted">الأعمدة من صفحة «الحقول»: الحقل المخفي لا يُصدَّر، والحساس لا يظهر إلا لمن يدير قسمه.</p>
    <div class="row start wrap">${fields.map((f) => `<label class="row"><input type="checkbox" data-lcol="${esc(f.key)}"
      ${chosen.has(f.key) ? 'checked' : ''}> ${esc(f.label)}</label>`).join('')}</div>
    <div class="row start"><button class="ghost" id="lcAll">تحديد الكل</button><button class="ghost" id="lcNone">إلغاء التحديد</button></div></details>`;
}

/** A filter line for the printed page and the file name: «طلاب · كلية الهندسة · المرحلة الثانية». */
export function filterLine(cat, f, opts) {
  const name = (list, id) => (list || []).find((x) => x.id === id)?.name;
  return [RECORD_CATEGORY[cat], name(opts.units, f.unit), name(opts.departments, f.department), f.stage && `المرحلة ${STAGES[f.stage]}`,
    f.section && `الشعبة ${f.section}`, f.shift && SHIFTS[f.shift], f.degree && DEGREES[f.degree], f.contract && CONTRACTS[f.contract],
    RECORD_STATUS[f.status || 'active']].filter(Boolean).join(' · ');
}
