// Institution admin and auditor: the append-only audit trail of the information system (docs/sis/02 §2.5) — who changed
// what and when, with the values before and after. Nobody can edit or delete these events.
import { auditEvents } from '../../data/records.js';
import { $, esc } from '../../core/dom.js';
import { officeInst } from '../../core/state.js';
import { table, errText, fmtDateTime } from '../../core/ui.js';
import { render } from '../../app/router.js';

const TABLES = { person_records: 'أرقام السجلات', org_units: 'الوحدات', programs: 'البرامج', decisions: 'القرارات', admissions: 'القبول',
  academic_enrollments: 'الانتساب الأكاديمي', employment_assignments: 'الانتساب الوظيفي', record_status_events: 'حالات السجل',
  record_counters: 'سعة التسلسل' };
const ACTIONS = { insert: 'إضافة', update: 'تعديل', delete: 'حذف', 'numbering.capacity_70': 'تنبيه سعة 70%',
  'numbering.capacity_90': 'تنبيه سعة 90%' };
const SKIP = new Set(['id', 'created_at', 'created_by', 'institution_code']);
let limit = 200;

/** What changed: every field that differs between before and after (or the new values of an insert). */
function changes(e) {
  const b = e.before || {};
  const a = e.after || {};
  const keys = Object.keys(e.action === 'insert' ? a : { ...a, ...b }).filter((k) => !SKIP.has(k) && JSON.stringify(a[k]) !== JSON.stringify(b[k]));
  return keys.slice(0, 6).map((k) => `<span class="id small">${esc(k)}</span>: ${e.before ? `${esc(String(b[k] ?? '—'))} ← ` : ''}`
    + `<b>${esc(String(a[k] ?? '—'))}</b>`).join('<br>') || esc(e.reason || '');
}

export async function view() {
  const { data, error } = await auditEvents(officeInst(), limit);
  if (error) return errText(error);
  const rows = (data || []).map((e) => `<tr><td class="id small">${esc(fmtDateTime(e.at))}</td>
    <td>${ACTIONS[e.action] || esc(e.action)}</td><td>${TABLES[e.table_name] || esc(e.table_name || '')}</td>
    <td class="small">${changes(e)}</td></tr>`);
  return `<div class="card"><h3>سجل التدقيق</h3>
    <p class="small muted">كل إصدار وإلغاء وتعديل يُسجَّل تلقائياً بالقيم قبل التغيير وبعده. لا يملك أحد تعديل هذا السجل أو حذفه.</p>
    ${table(['الوقت', 'العملية', 'الجدول', 'التغيير'], rows)}
    ${(data || []).length >= limit ? '<button class="ghost mt-2" id="auditMore">عرض المزيد</button>' : ''}</div>`;
}

export function bind() {
  if ($('auditMore')) $('auditMore').onclick = () => { limit += 200; render(); };
}
