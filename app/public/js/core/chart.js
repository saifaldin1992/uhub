// Small bar chart drawn as inline SVG (no library). Colours come from the design tokens through CSS classes.
import { esc } from './dom.js';

/**
 * items: [{ label, value }]; options: { format(value) → text, tone: 'blue'|'green'|'orange'|'red' per item or for all }.
 * Bars grow upward; the value is written above each bar and the label below it.
 */
export function barChart(items, { format = (v) => String(v), tone = 'blue', height = 160 } = {}) {
  if (!items.length) return '<p class="small muted">لا توجد بيانات بعد.</p>';
  const max = Math.max(1, ...items.map((i) => Number(i.value) || 0));
  const w = 100 / items.length;
  const bars = items.map((it, i) => {
    const h = Math.round(((Number(it.value) || 0) / max) * (height - 40));
    const x = i * w + w * 0.18, bw = w * 0.64, y = height - 22 - h;
    const t = it.tone || tone;
    return `<rect class="bar tone-fill-${t}" x="${x}%" y="${y}" width="${bw}%" height="${Math.max(h, 1)}" rx="4"></rect>
      <text class="bar-value" x="${x + bw / 2}%" y="${y - 4}" text-anchor="middle">${esc(format(it.value))}</text>
      <text class="bar-label" x="${x + bw / 2}%" y="${height - 6}" text-anchor="middle">${esc(it.label)}</text>`;
  }).join('');
  return `<svg class="chart" width="100%" height="${height}" role="img" aria-label="رسم بياني">
    ${bars}</svg>`;
}
