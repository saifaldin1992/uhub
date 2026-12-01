// The section field (migration 0066): a choice from the institution's list of sections when it has one, free text otherwise.
import { esc } from '../../core/dom.js';

/** `attrs`: extra attributes (id, data-…, aria-label); `empty`: the label of the empty choice (e.g. «شعبة الطالب نفسها»). */
export function sectionField(names, value, attrs, empty = '—', cls = '') {
  if (!names?.length) return `<input ${attrs} class="${cls}" maxlength="10" value="${esc(value || '')}" placeholder="${esc(empty)}">`;
  const list = value && !names.includes(value) ? [...names, value] : names;   // a value from before the list stays visible
  return `<select ${attrs} class="${cls}"><option value="">${esc(empty)}</option>${list.map((n) =>
    `<option value="${esc(n)}" ${n === value ? 'selected' : ''}>${esc(n)}</option>`).join('')}</select>`;
}
