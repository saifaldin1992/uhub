// Platform owner: subscription plans, their limits and yearly prices.
import { sb } from '../../core/config.js';
import { $, esc, field, qs, onData } from '../../core/dom.js';
import { table, errText } from '../../core/ui.js';
import { render } from '../../app/router.js';

function planRow(p) {
  const k = p ? esc(p.code) : 'new';
  const code = p ? `<span class="id">${k}</span>` : '<input class="w-m" data-plcode="new" placeholder="رمز بالإنجليزية" dir="ltr">';
  return `<tr><td>${code}</td>
    <td><input data-plname="${k}" value="${esc(p?.name || '')}"></td>
    <td><input class="w-m" type="number" min="0" data-plstu="${k}" value="${esc(p?.max_students ?? '')}" placeholder="غير محدود"></td>
    <td><input class="w-m" type="number" min="0" data-pltea="${k}" value="${esc(p?.max_teachers ?? '')}" placeholder="غير محدود"></td>
    <td><input class="w-l" type="number" min="0" data-plprice="${k}" value="${esc(p?.price_iqd ?? '')}" placeholder="باتفاق"></td>
    <td><input type="checkbox" data-plactive="${k}" ${!p || p.active ? 'checked' : ''}></td>
    <td><button data-plsave="${k}">${p ? 'حفظ' : 'إضافة'}</button></td></tr>`;
}

export async function view() {
  const { data, error } = await sb.from('plans').select('*').order('code');
  if (error) return errText(error);
  const heads = ['الرمز', 'الاسم', 'حد الطلاب', 'حد المدرّسين', 'السعر السنوي (د.ع)', 'متاحة', ''];
  return `<div class="card"><h3>خطط الاشتراك</h3>${table(heads, [...(data || []).map(planRow), planRow(null)])}
    <p class="small muted">اترك الحد فارغاً ليكون غير محدود، والسعر فارغاً ليكون باتفاق. الحدود تُطبَّق فعلياً عند إضافة طلاب أو مدرّسين.</p>
    <p id="planMsg" class="small"></p></div>`;
}

export function bind() {
  onData('plsave', async (k) => {
    const num = (f) => (field(f, k).value === '' ? null : Number(field(f, k).value));
    const code = k === 'new' ? qs('[data-plcode="new"]').value.trim().toLowerCase() : k;
    const { error } = await sb.rpc('owner_upsert_plan', {
      p_code: code, p_name: field('plname', k).value, p_max_students: num('plstu'),
      p_max_teachers: num('pltea'), p_price: num('plprice'), p_active: field('plactive', k).checked,
    });
    if (error) $('planMsg').innerHTML = errText(error); else render();
  });
}
