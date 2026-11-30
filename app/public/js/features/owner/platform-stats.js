// Platform owner (docs/sis/09, R10): institutions by type and governorate, and the records and people on the platform.
// Counts only: the owner never sees a person's data.
import { platformStats } from '../../data/reports.js';
import { esc } from '../../core/dom.js';
import { TYPE_NAMES } from '../../core/labels.js';
import { table } from '../../core/ui.js';

const n = (v) => Number(v || 0).toLocaleString('en-US');

export async function platformCard() {
  const { data } = await platformStats();
  if (!data) return '';
  const types = Object.entries(data.by_type || {}).map(([k, v]) => `<tr><td>${esc(TYPE_NAMES[k] || k)}</td><td>${n(v)}</td></tr>`);
  const govs = (data.by_governorate || []).filter((g) => g.n > 0)
    .map((g) => `<tr><td><span class="id small">${esc(g.code)}</span> ${esc(g.name)}</td><td>${n(g.n)}</td></tr>`);
  return `<div class="card" id="platformStats"><h3>إحصاءات المنصة (أعداد فقط)</h3>
    <div class="grid"><div class="card stat"><div class="n">${n(data.persons)}</div><div class="l">الأشخاص</div></div>
      <div class="card stat"><div class="n">${n(data.records)}</div><div class="l">السجلات القائمة</div></div></div>
    <div class="grid">${table(['نوع المؤسسة', 'العدد'], types)}${table(['المحافظة', 'المؤسسات'], govs)}</div></div>`;
}
