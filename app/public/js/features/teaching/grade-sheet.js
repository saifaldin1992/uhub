// The teacher's component grade sheet (migration 0062), shown instead of the single grade when the institution has a template:
// one score per component and student of the chosen section, the course grade being their sum. The sheet is exported to
// Excel for the course and section, filled offline, and uploaded back (Excel or CSV) with a preview that checks every value.
import { saveGradeParts } from '../../data/grades.js';
import { $, qs, qsa, putWhenReady } from '../../core/dom.js';
import { errText } from '../../core/ui.js';
import { downloadXlsx } from '../../core/xlsx.js';
import { parseCsv } from '../../core/csv.js';
import { readXlsx } from '../../core/xlsx-read.js';
import { render } from '../../app/router.js';
import { sheetTable, totalText, fileRows, readSheet, previewHtml, rowKey } from './grade-sheet-parts.js';

let ctx = null;   // { course, list, people, comps, parts: Map(key|component → score), grades, section }

const input = (e, cid) => qs(`[data-gp="${rowKey(e)}|${cid}"]`);
const valueOf = (e, cid) => { const v = input(e, cid)?.value.trim(); return v === '' || v === undefined ? null : Number(v); };

/** The card. `c`: the course workspace's data, with the template's components (max as numbers). */
export function sheetCard(c) {
  ctx = c;
  const filled = c.list.filter((e) => c.comps.every((k) => c.parts.has(`${rowKey(e)}|${k.id}`))).length;
  return `<div class="card"><h3>الدرجات حسب المكوّنات</h3>
    <p class="small muted">${c.comps.map((k) => `${k.label} ${k.max}`).join(' + ')} = 100. الدرجة النهائية مجموع ما أُدخل،
      ومكتملة عند ${filled} من ${c.list.length}. الطالب يرى الدرجة المنشورة فقط.</p>
    ${sheetTable(c.list, c.people, c.comps, c.parts, c.grades)}
    <div class="row mt-2"><div class="row start"><button id="gsSave">حفظ الدرجات</button><button class="ghost" id="gsPublish">حفظ ونشر الكل</button></div>
      <div class="row start"><button class="ghost" id="gsExport">تصدير Excel</button>
        <button class="ghost" id="gsPick">رفع ملف (Excel أو CSV)</button>
        <input id="gsFile" type="file" accept=".xlsx,.csv" hidden></div></div>
    <div id="gsPreview"></div><p id="gsMsg" class="small"></p></div>`;
}

function refreshTotals() {
  ctx.list.forEach((e) => { const t = qs(`[data-gt="${rowKey(e)}"]`); if (t) t.textContent = totalText(ctx.comps.map((c) => valueOf(e, c.id))); });
}

async function save(publish) {
  const rows = [];
  for (const e of ctx.list) {
    const parts = {};
    let any = false;
    for (const c of ctx.comps) {
      const v = valueOf(e, c.id);
      if (v !== null && !(v >= 0 && v <= c.max)) { $('gsMsg').innerHTML = errText({ message: `«${c.label}» بين 0 و${c.max}.` }); return; }
      const had = ctx.parts.has(`${rowKey(e)}|${c.id}`);
      if (v !== null || had) { parts[c.id] = v; any = true; }
    }
    if (any) rows.push({ student_id: e.student_id, semester: e.semester, parts });
  }
  if (!rows.length) { $('gsMsg').innerHTML = '<span class="bad">لا توجد درجات لحفظها.</span>'; return; }
  const { error } = await saveGradeParts(ctx.course.id, rows, publish);
  if (error) { $('gsMsg').innerHTML = errText(error); return; }
  await render();
  putWhenReady('gsMsg', `<span class="ok">حُفظت درجات ${rows.length} طالب${publish ? ' ونُشرت' : ''}.</span>`);
}

async function upload(file) {
  let rows;
  try { rows = /\.csv$/i.test(file.name) ? parseCsv(await file.text()) : await readXlsx(await file.arrayBuffer()); } catch {
    $('gsPreview').innerHTML = errText({ message: 'تعذّرت قراءة الملف. استخدم ملف Excel (.xlsx) أو CSV.' }); return;
  }
  const res = readSheet(rows, ctx.list, ctx.people, ctx.comps);
  $('gsPreview').innerHTML = previewHtml(res, ctx.people, ctx.comps, valueOf);
  $('gsDrop').onclick = () => { $('gsPreview').innerHTML = ''; };
  if ($('gsApply')) {
    $('gsApply').onclick = () => {
      res.changes.forEach(({ e, values }) => Object.entries(values).forEach(([cid, v]) => { const el = input(e, cid); if (el) el.value = v; }));
      refreshTotals();
      $('gsPreview').innerHTML = '';
      $('gsMsg').innerHTML = '<span class="ok">وُضعت القيم في الكشف. راجعها ثم اضغط «حفظ الدرجات».</span>';
    };
  }
}

export function bindSheet() {
  if (!ctx || !$('gsSave')) return;
  refreshTotals();
  qsa('[data-gp]').forEach((el) => { el.oninput = refreshTotals; });
  $('gsSave').onclick = () => save(false);
  $('gsPublish').onclick = () => save(true);
  $('gsExport').onclick = () => {
    const { header, rows } = fileRows(ctx.list, ctx.people, ctx.comps, (e, c) => valueOf(e, c.id));
    const tag = [ctx.course.code, ctx.section ? `شعبة-${ctx.section}` : ''].filter(Boolean).join('-');
    downloadXlsx(`${tag}-درجات.xlsx`, header, rows, 'الدرجات');
  };
  $('gsPick').onclick = () => $('gsFile').click();
  $('gsFile').onchange = () => { const f = $('gsFile').files[0]; $('gsFile').value = ''; if (f) upload(f); };
}
