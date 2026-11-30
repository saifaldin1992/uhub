// Institution admin (terms also for the registration office): the study system and the academic terms.
import { institutionInfo, facultySystems, setStudySystem, terms, addTerm, deleteTerm, setCurrentTerm } from '../../data/structure.js';
import { $, esc, field, onData } from '../../core/dom.js';
import { officeInst, isAdmin } from '../../core/state.js';
import { table, errText, options } from '../../core/ui.js';
import { STUDY_SYSTEMS, TERM_KINDS } from '../../core/academic.js';
import { OWNERSHIP } from '../../core/labels.js';
import { setOwnership } from '../../data/services.js';
import { render } from '../../app/router.js';

const HELP = {
  annual: 'سنة دراسية واحدة، ونتيجة واحدة لكل مادة في نهاية السنة. الفترات: سنوات دراسية مثل 2026-2027.',
  semester: 'فصلان في السنة، ولكل مقرر فصله. الفترات: فصل أول وفصل ثانٍ لكل سنة.',
  credit: 'يسجّل الطالب مقرراته كل فصل (خريفي، ربيعي، صيفي)، ويُحسب له معدل تراكمي من 4 والوحدات المنجزة.',
};
const year = new Date().getFullYear();
const EXAMPLES = { annual: `${year}-${year + 1}`, semester: `${year}-1`, credit: `${year}-F` };
const NAMES = { annual: `السنة الدراسية ${year}-${year + 1}`, semester: `الفصل الأول ${year}`, credit: `الفصل الخريفي ${year}` };

function systemCard(inst, facs) {
  if (!isAdmin()) return `<div class="card"><h3>النظام الدراسي</h3><p><b>${STUDY_SYSTEMS[inst.study_system]}</b></p></div>`;
  const facRows = facs.map((f) => `<tr><td>${esc(f.name)}</td>
    <td><select data-facsys="${esc(f.code)}">${options({ '': 'نفس نظام المؤسسة', ...STUDY_SYSTEMS }, f.study_system || '')}</select></td>
    <td><button class="ghost" data-facsyssave="${esc(f.code)}">حفظ</button></td></tr>`);
  return `<div class="card"><h3>النظام الدراسي</h3>
    <label for="instSys">نظام المؤسسة</label>
    <div class="row"><select id="instSys">${options(STUDY_SYSTEMS, inst.study_system)}</select><button id="instSysSave">حفظ</button></div>
    <p class="small muted">${HELP[inst.study_system]}</p>
    <h3 class="mt-2">كليات بنظام مختلف</h3>${table(['الكلية', 'النظام', ''], facRows)}</div>
    <div class="card"><h3>نوع المؤسسة</h3>
    <div class="row"><select id="instOwn">${options(OWNERSHIP, inst.ownership || 'public')}</select><button id="instOwnSave">حفظ</button></div>
    <p class="small muted">في المؤسسات الأهلية تظهر للطالب صفحة «الأقساط الدراسية»، ويسجّل قسم الحسابات الأقساط والدفعات في ملف الطالب.</p></div>`;
}

function termsCard(list, system) {
  const rows = list.map((t) => `<tr><td class="id">${esc(t.code)}</td><td>${esc(t.name)}</td><td class="small">${TERM_KINDS[t.kind]}</td>
    <td>${t.is_current ? '<span class="pill ok">الحالية</span>' : `<button class="ghost" data-termcur="${t.id}">جعلها الحالية</button>`}</td>
    <td><button class="ghost" data-termdel="${t.id}">حذف</button></td></tr>`);
  const kind = system === 'annual' ? 'year' : 'semester';
  return `<div class="card"><h3>الفترات الدراسية</h3>
    <p class="small muted">الفترة الحالية تُختار تلقائياً عند تسجيل الطلاب في المقررات، وتظهر أسماء الفترات في كشف الدرجات.</p>
    ${table(['الرمز', 'الاسم', 'النوع', '', ''], rows)}
    <div class="grid form mt-2">
      <div><label for="ntKind">النوع</label><select id="ntKind">${options(TERM_KINDS, kind)}</select></div>
      <div><label for="ntCode">الرمز</label><input id="ntCode" dir="ltr" placeholder="${EXAMPLES[system]}"></div>
      <div><label for="ntName">الاسم</label><input id="ntName" placeholder="${NAMES[system]}"></div>
      <div><label for="ntStart">من</label><input id="ntStart" type="date"></div>
      <div><label for="ntEnd">إلى</label><input id="ntEnd" type="date"></div></div>
    <button class="mt-2" id="ntSave">إضافة الفترة</button></div>`;
}

export async function view() {
  const code = officeInst();
  const [{ data: inst, error }, { data: facs }, { data: list }] = await Promise.all([institutionInfo(code), facultySystems(code), terms(code)]);
  if (error || !inst) return errText(error || { message: 'تعذّر تحميل بيانات المؤسسة.' });
  return `<p id="sysMsg" class="small"></p>${systemCard(inst, facs || [])}${termsCard(list || [], inst.study_system)}`;
}

const fail = (error) => { $('sysMsg').innerHTML = errText(error); window.scrollTo(0, 0); };
const done = ({ data, error }) => (error || (Array.isArray(data) && !data.length) ? fail(error || { message: 'لم يتم التغيير.' }) : render());

export function bind() {
  const code = officeInst();
  if ($('instSysSave')) $('instSysSave').onclick = async () => done(await setStudySystem(code, null, $('instSys').value));
  if ($('instOwnSave')) $('instOwnSave').onclick = async () => done(await setOwnership(code, $('instOwn').value));
  onData('facsyssave', async (fac) => done(await setStudySystem(code, fac, field('facsys', fac).value)));
  $('ntSave').onclick = async () => {
    const t = { institution_code: code, kind: $('ntKind').value, code: $('ntCode').value.trim(), name: $('ntName').value.trim(),
      starts_on: $('ntStart').value || null, ends_on: $('ntEnd').value || null };
    if (!/^[0-9A-Za-z-]{4,20}$/.test(t.code) || t.name.length < 2) { fail({ message: 'اكتب رمزاً (مثل 2026-1) واسماً للفترة.' }); return; }
    const res = await addTerm(t);
    if (res.error && /duplicate|unique/.test(res.error.message)) res.error = { message: 'يوجد فترة بهذا الرمز.' };
    done(res);
  };
  onData('termcur', async (id) => done(await setCurrentTerm(id)));
  onData('termdel', async (id, btn) => {
    if (!btn.dataset.armed) { btn.dataset.armed = '1'; btn.textContent = 'تأكيد الحذف'; btn.className = 'danger'; return; }
    done(await deleteTerm(id));
  });
}
