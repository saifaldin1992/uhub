// «القوائم والتصدير» (migration 0060): one category of the institution's people (students, teaching staff, administrative staff,
// external lecturers), filtered on the server (college, department, stage, section, study type, degree, contract, record
// status), with the columns chosen from «الحقول»; shown, downloaded as Excel or CSV, or printed. Every listing is audited.
import { institutionList, listOptions } from '../../data/lists.js';
import { fieldsList } from '../../data/fields.js';
import { $, esc, onData } from '../../core/dom.js';
import { officeInst } from '../../core/state.js';
import { errText, table, printButton, fmtDate } from '../../core/ui.js';
import { RECORD_CATEGORY } from '../../core/labels.js';
import { downloadXlsx } from '../../core/xlsx.js';
import { downloadCsv } from '../../core/csv.js';
import { render } from '../../app/router.js';
import { SECTION_OF, categoriesFor, cellText, filtersForm, readFilters, columnsForm, filterLine } from './lists-parts.js';

const PREVIEW = 100;
let cat = null;
let filters = {};
const chosen = {};      // per category: the ticked column keys
let result = null;      // { columns, rows, total, capped } of the last listing
let opts = {};
let kinds = {};

const shownFields = (all, c) => all.filter((f) => f.active && f.visible && ['common', SECTION_OF[c]].includes(f.section))
  .sort((a, b) => (a.section === 'common' ? 0 : 1) - (b.section === 'common' ? 0 : 1) || a.position - b.position);
const texts = () => result.rows.map((r) => r.map((v, i) => cellText(result.columns[i].key, v, kinds)));
const fileName = (ext) => `${RECORD_CATEGORY[cat].replace(/[\\/ ]+/g, '-')}-${new Date().toISOString().slice(0, 10)}.${ext}`;

function resultCard() {
  if (!result) return '<p class="muted small">اختر المرشحات والأعمدة ثم «عرض القائمة».</p>';
  const head = result.columns.map((c) => esc(c.label));   // table() does not escape the headings
  const rows = texts();
  const line = (r) => `<tr>${r.map((v) => `<td>${esc(v)}</td>`).join('')}</tr>`;
  const big = result.total > PREVIEW ? `<p class="small muted no-print">تُعرض أول ${PREVIEW}؛ الملف والطباعة فيهما الكل.</p>` : '';
  return `<p id="lsCount">عدد السجلات: <b>${result.total}</b> ${result.capped ? '(يُصدَّر أول 20000)' : ''}</p>
    <div class="row start no-print"><button id="lsXlsx">Excel</button><button class="ghost" id="lsCsv">CSV</button>${printButton('طباعة / PDF')}</div>
    ${big}<div class="no-print">${table(head, rows.slice(0, PREVIEW).map(line))}</div>
    <div class="print-only print-list"><p class="small">${esc(filterLine(cat, filters, opts))} · ${esc(fmtDate(new Date()))}</p>
      ${table(head, rows.map(line))}</div>`;
}

export async function view() {
  const code = officeInst();
  const cats = categoriesFor(code);
  if (!cats.length) return '<div class="card"><p class="muted">لا توجد قوائم متاحة لك.</p></div>';
  if (!cats.includes(cat)) { cat = cats[0]; filters = {}; result = null; }
  const [{ data: fields, error }, o] = await Promise.all([fieldsList(code), listOptions(code)]);
  if (error || o.error) return errText(error || o.error);
  opts = o.data || {};
  kinds = Object.fromEntries((fields || []).map((f) => [f.key, f.kind]));
  const list = shownFields(fields || [], cat);
  if (!chosen[cat]) chosen[cat] = new Set(list.map((f) => f.key));
  const tabs = cats.map((c) => `<button class="${c === cat ? '' : 'ghost'}" data-lcat="${c}">${RECORD_CATEGORY[c]}</button>`).join(' ');
  return `<div class="card no-print"><h3>القوائم والتصدير</h3>
      <p class="small muted">قائمة لكل صفة بالمرشحات التي تختارها، وأعمدتها من صفحة «الحقول». يُسجَّل كل عرض أو تصدير في «سجل المؤسسة».</p>
      <div class="row start">${tabs}</div>${filtersForm(cat, opts, filters)}${columnsForm(list, chosen[cat])}
      <div class="row start mt-1"><button id="lsShow">عرض القائمة</button></div><p id="lsMsg" class="small"></p></div>
    <div class="card"><h3 class="print-only">${esc(RECORD_CATEGORY[cat])}</h3><div id="lsResult">${resultCard()}</div></div>`;
}

export function bind() {
  const code = officeInst();
  onData('lcat', (c) => { cat = Number(c); filters = {}; result = null; render(); });
  if (!$('lsShow')) return;
  $('lfUnit').onchange = () => { filters = { ...readFilters(cat), department: '' }; render(); };
  onData('lcol', (k, el) => { if (el.checked) chosen[cat].add(k); else chosen[cat].delete(k); });
  $('lcAll').onclick = () => { document.querySelectorAll('[data-lcol]').forEach((b) => { b.checked = true; chosen[cat].add(b.dataset.lcol); }); };
  $('lcNone').onclick = () => { document.querySelectorAll('[data-lcol]').forEach((b) => { b.checked = false; }); chosen[cat].clear(); };
  $('lsShow').onclick = async () => {
    if (!chosen[cat].size) { $('lsMsg').textContent = 'اختر عموداً واحداً على الأقل.'; return; }
    filters = readFilters(cat);
    $('lsShow').disabled = true; $('lsMsg').textContent = 'جارٍ التحميل…';
    const { data, error } = await institutionList(code, cat, filters, [...chosen[cat]]);
    if (error) { if ($('lsMsg')) { $('lsShow').disabled = false; $('lsMsg').innerHTML = errText(error); } return; }
    result = data; render();   // the whole screen: it may have been redrawn while the list loaded
  };
  if (result) bindResult();
}

function bindResult() {
  if (!$('lsXlsx')) return;
  const head = result.columns.map((c) => c.label);
  $('lsXlsx').onclick = () => downloadXlsx(fileName('xlsx'), head, texts(), RECORD_CATEGORY[cat]);
  $('lsCsv').onclick = () => downloadCsv(fileName('csv'), head, texts());
}
