// HTML of the employment-record card: current assignment, the change form, leave / return / end of service, history.
import { esc } from '../../core/dom.js';
import { RECORD_STATUS, RECORD_TONE, RECORD_CATEGORY, RANKS, CONTRACTS } from '../../core/labels.js';
import { fmtId } from '../../core/ids.js';
import { table, options, fmtDate, today } from '../../core/ui.js';

export const ENDINGS = { RESIGNED: 'استقالة', RETIRED: 'تقاعد', CONTRACT_ENDED: 'انتهاء عقد', TRANSFERRED_OUT_SERVICE: 'نقل خدمات خارج المؤسسة',
  DECEASED: 'وفاة' };

const decisionFields = (id) => `<div class="grid form">
  <div><label for="dn-${id}">رقم الأمر الإداري</label><input id="dn-${id}" maxlength="60"></div>
  <div><label for="dd-${id}">التاريخ</label><input id="dd-${id}" type="date" value="${today()}"></div>
  <div><label for="dt-${id}">ملاحظة</label><input id="dt-${id}" maxlength="500"></div></div>`;

const now = (a, units) => (a ? `${esc(units.get(a.unit_id)?.name_ar || '—')} · ${esc(a.job_title)}${a.academic_rank ? ` · ${RANKS[a.academic_rank]}` : ''}
  ${a.position ? ` · <b>${esc(a.position)}</b>` : ''} · ${CONTRACTS[a.contract_type] || ''}` : '—');

function history(r, why, units) {
  const asg = r.assignments.map((a) => `<tr><td class="id small">${esc(fmtDate(a.valid_from))}${a.valid_to ? ` – ${esc(fmtDate(a.valid_to))}` : ''}</td>
    <td class="small">${now(a, units)}</td></tr>`);
  const ev = r.events.map((e) => `<tr><td class="id small">${esc(fmtDate(e.effective_on))}</td><td>${esc(why[e.event] || e.event)}
    ${e.decision?.number ? ` · <span class="id">${esc(e.decision.number)}</span>` : ''} ${esc(e.note || '')}</td></tr>`);
  return `<h4 class="mt-2">الانتسابات الوظيفية</h4>${table(['المدة', 'الوحدة والمسمى'], asg)}
    <h4 class="mt-2">الأحداث</h4>${table(['التاريخ', 'الحدث'], ev)}`;
}

function actions(r, unitOpts) {
  if (r.status === 'suspended') {
    return `<h4>مباشرة بعد الإجازة</h4>${decisionFields(r.id)}<button class="mt-2" data-sevent="${r.id}" data-event="RESUMED">مباشرة</button>`;
  }
  if (r.status !== 'active') return '';
  const a = r.assignments.find((x) => !x.valid_to) || {};
  return `<h4>نقل أو تغيير (الرقم لا يتغير)</h4><div class="grid form">
      <div><label for="cu-${r.id}">الوحدة</label><select id="cu-${r.id}">${options(unitOpts, '')}</select></div>
      <div><label for="cj-${r.id}">المسمى الوظيفي</label><input id="cj-${r.id}" maxlength="120" value="${esc(a.job_title || '')}"></div>
      <div><label for="cr-${r.id}">اللقب العلمي</label><select id="cr-${r.id}">${options(RANKS, a.academic_rank || '')}</select></div>
      <div><label for="cp-${r.id}">المنصب</label>
        <input id="cp-${r.id}" maxlength="120" value="${esc(a.position || '')}" placeholder="عميد، رئيس قسم، مدير ..."></div>
      <div><label for="cc-${r.id}">نوع التعاقد</label><select id="cc-${r.id}">${options(CONTRACTS, a.contract_type || 'permanent')}</select></div></div>
    ${decisionFields(r.id)}<button class="mt-2" data-schange="${r.id}">حفظ التغيير</button>
    <h4 class="mt-2">إجازة أو إنهاء الخدمة</h4><div class="row">
      <select id="se-${r.id}">${options({ ON_LEAVE: 'إجازة', ...ENDINGS })}</select>
      <button class="ghost" data-sevent="${r.id}">تسجيل</button></div>`;
}

/** One employment record: number, category, state, the current assignment, actions and history. */
export function employeeCard(r, units, why, unitOpts) {
  const ended = r.status === 'ended' ? `<p>انتهت الخدمة في <span class="id">${esc(fmtDate(r.ended_on))}</span>:
    <b>${esc(why[r.end_reason] || r.end_reason)}</b></p><p class="small muted">العودة تعيين جديد برقم جديد من «إدارة الأرقام».</p>` : '';
  return `<div class="card"><div class="row"><h3 class="id">${esc(fmtId(String(r.full_number).trim()))}</h3>
      <span>${RECORD_CATEGORY[r.category]} <span class="pill ${RECORD_TONE[r.status]}">${RECORD_STATUS[r.status]}</span></span></div>
    <p class="small">${r.status === 'ended' ? 'آخر انتساب' : 'الآن'}: ${now(r.assignments.find((x) => !x.valid_to) || r.assignments[0], units)}</p>
    ${ended}${actions(r, unitOpts)}<p id="emMsg-${r.id}" class="small"></p>${history(r, why, units)}</div>`;
}
