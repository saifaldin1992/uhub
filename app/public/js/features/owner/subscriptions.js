// Platform owner: each institution's plan, status and period.
import { overview } from '../../data/platform.js';
import { plans, setSubscription } from '../../data/billing.js';
import { $, esc, field, onData } from '../../core/dom.js';
import { SUB_STATUS } from '../../core/labels.js';
import { table, errText, options, today } from '../../core/ui.js';

function subscriptionRow(r, planMap) {
  const c = esc(r.code);
  return `<tr><td><span class="id">${c}</span><br>${esc(r.name)}</td>
    <td><select data-sbplan="${c}">${options(planMap, r.plan_code || 'trial')}</select></td>
    <td><select data-sbstatus="${c}">${options(SUB_STATUS, r.sub_status || 'trial')}</select></td>
    <td><input type="date" data-sbstart="${c}" value="${esc(r.starts_on || today())}"></td>
    <td><input type="date" data-sbend="${c}" value="${esc(r.ends_on || '')}"></td>
    <td><input data-sbnotes="${c}" value="${esc(r.sub_notes || '')}" placeholder="مثلاً: رقم العقد أو الفاتورة"></td>
    <td><button data-sbsave="${c}">حفظ</button></td></tr>`;
}

export async function view() {
  const [{ data, error }, { data: planRows }] = await Promise.all([
    overview(),
    plans('code,name,active'),
  ]);
  if (error) return errText(error);
  const heads = ['المؤسسة', 'الخطة', 'الحالة', 'من', 'إلى', 'ملاحظات', ''];
  const rows = (data || []).map((r) => {
    // inactive plans stay selectable only for institutions already on them
    const planMap = Object.fromEntries((planRows || []).filter((p) => p.active || p.code === r.plan_code).map((p) => [p.code, p.name]));
    return subscriptionRow(r, planMap);
  });
  return `<div class="card"><h3>اشتراكات المؤسسات</h3>${table(heads, rows)}<p id="subMsg" class="small"></p></div>`;
}

export function bind() {
  onData('sbsave', async (c) => {
    const v = (k) => field(k, c).value;
    const { error } = await setSubscription(c, {
      plan: v('sbplan'), status: v('sbstatus'), starts: v('sbstart') || null, ends: v('sbend') || null, notes: v('sbnotes'),
    });
    $('subMsg').innerHTML = error ? errText(error) : `<span class="ok">تم حفظ اشتراك ${esc(c)}</span>`;
  });
}
