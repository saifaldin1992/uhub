// Institution admin: import students or teachers from a CSV file (Excel: "Save as CSV UTF-8").
// Rows are checked before anything is created; accounts are then created 50 at a time, and the new numbers with
// their one-time temporary passwords can be downloaded as a file to hand out.
import { createMembers } from '../../data/members.js';
import { faculties } from '../../data/structure.js';
import { $, esc } from '../../core/dom.js';
import { adminOf } from '../../core/state.js';
import { table, errText, options } from '../../core/ui.js';
import { parseCsv, toRecords, downloadCsv } from '../../core/csv.js';

const ALIASES = {
  full_name: ['full_name', 'name', 'الاسم', 'الاسم الكامل'],
  faculty_code: ['faculty_code', 'faculty', 'الكلية', 'رمز الكلية'],
  year: ['year', 'السنة', 'سنة القبول', 'سنة التعيين'],
  level: ['level', 'المرحلة'],
  shift: ['shift', 'الدراسة', 'نوع الدراسة'],
  section: ['section', 'الشعبة'],
};
const KINDS = { student: 'طلاب', teacher: 'مدرّسون' };
let checked = [];
let facCodes = new Set();
let results = [];

function validate(r, kind) {
  const errs = [];
  if ((r.full_name || '').length < 3) errs.push('الاسم قصير');
  if (!facCodes.has((r.faculty_code || '').padStart(2, '0'))) errs.push('رمز كلية غير موجود');
  if (r.year && !(Number(r.year) >= 2000 && Number(r.year) <= 2100)) errs.push('سنة غير صحيحة');
  if (kind === 'student' && r.level && !(Number(r.level) >= 1 && Number(r.level) <= 8)) errs.push('مرحلة غير صحيحة');
  return errs;
}

const rowFor = (r, kind) => ({ kind, full_name: r.full_name, faculty_code: (r.faculty_code || '').padStart(2, '0'),
  year: Number(r.year) || undefined, level: Number(r.level) || undefined, section: r.section || null,
  shift: /مسائي|evening/i.test(r.shift || '') ? 'evening' : 'morning' });

const facList = (facs) => (facs || []).map((f) => `<span class="id">${esc(f.code)}</span> ${esc(f.name)}`).join('، ');

export async function view() {
  const { data: facs } = await faculties(adminOf()[0]);
  facCodes = new Set((facs || []).map((f) => f.code));
  return `<div class="card"><h3>استيراد من ملف</h3>
    <p class="small muted">احفظ الملف من Excel بصيغة <b>CSV UTF-8</b>. الأعمدة: الاسم، رمز الكلية، سنة القبول (أو التعيين)، المرحلة،
      الشعبة، الدراسة (صباحي أو مسائي). يُفحص كل صف قبل الإنشاء، ولا يُنشأ شيء قبل موافقتك.</p>
    <div class="grid form"><div><label for="impKind">النوع</label><select id="impKind">${options(KINDS, 'student')}</select></div>
      <div><label for="impFile">الملف</label><input id="impFile" type="file" accept=".csv,text/csv"></div></div>
    <div class="row mt-2"><button class="ghost" id="impTemplate">تنزيل نموذج فارغ</button></div>
    <p class="small muted">رموز الكليات: ${facList(facs) || 'أضف كلية أولاً'}</p></div>
    <div id="impPreview"></div><div id="impResult"></div>`;
}

function preview(kind) {
  const ok = checked.filter((c) => !c.errs.length).length;
  const rows = checked.slice(0, 300).map((c, i) => `<tr><td>${i + 1}</td><td>${esc(c.r.full_name)}</td><td class="id">${esc(c.r.faculty_code)}</td>
    <td>${c.errs.length ? `<span class="bad small">${c.errs.join('، ')}</span>` : '<span class="ok small">جاهز</span>'}</td></tr>`);
  $('impPreview').innerHTML = `<div class="card"><h3>المعاينة: ${ok} صالح من ${checked.length}</h3>
    ${table(['#', 'الاسم', 'الكلية', 'الفحص'], rows)}
    ${ok ? `<button class="mt-2" id="impRun">إنشاء ${ok} حساب ${KINDS[kind]}</button>` : ''}<p id="impMsg" class="small"></p></div>`;
  if ($('impRun')) $('impRun').onclick = () => run(kind);
}

async function run(kind) {
  const valid = checked.filter((c) => !c.errs.length).map((c) => rowFor(c.r, kind));
  $('impRun').disabled = true;
  results = [];
  for (let i = 0; i < valid.length; i += 50) {
    $('impMsg').textContent = `جارٍ الإنشاء: ${i} من ${valid.length}…`;
    const { data, error } = await createMembers(adminOf()[0], valid.slice(i, i + 50));
    if (error) { $('impMsg').innerHTML = errText(error); break; }
    results.push(...data.results.map((r) => ({ ...r, row: r.row + i })));
  }
  const done = results.filter((r) => r.uid);
  const failed = results.filter((r) => r.error);
  $('impMsg').textContent = '';
  $('impResult').innerHTML = `<div class="card notice"><h3>تم إنشاء ${done.length} حساب</h3>
    <p class="small bad">كلمات المرور المؤقتة تظهر مرة واحدة: نزّل الملف الآن وسلّم كل شخص رقمه وكلمته بطريقة آمنة.</p>
    <button id="impDownload">تنزيل الأرقام وكلمات المرور</button>
    ${table(['#', 'النتيجة'], failed.map((r) => `<tr><td>${r.row}</td><td class="bad small">${esc(r.error)}</td></tr>`))}</div>`;
  $('impDownload').onclick = () => downloadCsv(`accounts-${Date.now()}.csv`, ['الاسم', 'الرقم الموحد', 'كلمة المرور المؤقتة'],
    done.map((r) => [r.full_name, r.uid, r.temporary_password]));
}

export function bind() {
  $('impTemplate').onclick = () => downloadCsv('template.csv', ['الاسم', 'رمز الكلية', 'سنة القبول', 'المرحلة', 'الصف', 'الشعبة'],
    [['مثال: علي حسين', [...facCodes][0] || '10', String(new Date().getFullYear()), '1', '', 'أ']]);
  $('impFile').onchange = async () => {
    const file = $('impFile').files[0];
    if (!file) return;
    const kind = $('impKind').value;
    const { records, unknown } = toRecords(parseCsv(await file.text()), ALIASES);
    checked = records.map((r) => ({ r, errs: validate(r, kind) }));
    preview(kind);
    if (unknown.length) $('impMsg').innerHTML = `<span class="small muted">أعمدة تم تجاهلها: ${unknown.map(esc).join('، ')}</span>`;
  };
}
