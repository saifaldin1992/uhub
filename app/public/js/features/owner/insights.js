// Platform owner: growth charts — revenue per month and institutions joining per month (last 12 months).
import { barChart } from '../../core/chart.js';

const MONTHS = ['ك2', 'شباط', 'آذار', 'نيسان', 'أيار', 'حزيران', 'تموز', 'آب', 'أيلول', 'ت1', 'ت2', 'ك1'];

function lastMonths(n = 12) {
  const now = new Date();
  return Array.from({ length: n }, (_, i) => {
    const d = new Date(now.getFullYear(), now.getMonth() - (n - 1 - i), 1);
    return { key: `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`, label: MONTHS[d.getMonth()] };
  });
}

const thousands = (v) => (v >= 1e6 ? `${(v / 1e6).toFixed(1)}م` : v >= 1e3 ? `${Math.round(v / 1e3)}ألف` : String(v));

export function insightsCard(institutions, payments) {
  const months = lastMonths();
  const revenue = months.map((m) => ({ label: m.label,
    value: payments.filter((p) => !p.voided_at && String(p.paid_on).startsWith(m.key)).reduce((a, p) => a + Number(p.amount_iqd), 0) }));
  const joined = months.map((m) => ({ label: m.label,
    value: institutions.filter((i) => String(i.created_at).startsWith(m.key)).length, tone: 'green' }));
  return `<div class="card"><h3>الإيرادات الشهرية (د.ع)</h3>${barChart(revenue, { format: thousands })}</div>
    <div class="card"><h3>مؤسسات جديدة شهرياً</h3>${barChart(joined)}</div>`;
}
