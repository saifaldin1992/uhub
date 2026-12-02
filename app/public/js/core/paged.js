// A long list searched, filtered and paged ON THE SERVER: the page holds only the rows shown (100 at a time), not the whole
// institution. Typing waits until the person pauses (300 ms) before asking the server, and an older answer that arrives after a
// newer question is dropped. While a request is out the list carries aria-busy="true" (screen readers, and the tests wait for it).
import { $ } from './dom.js';
import { enhance } from './enhance.js';
import { table, errText, moreButton, PAGE_SIZE } from './ui.js';

const PAUSE = 300;
const MARK = '<span class="sr-only busy-mark">جارٍ التحميل…</span>';

function busy(box) {   // the list is being asked for: say so (screen readers, and the tests wait until it is gone)
  if (!box) return;
  box.setAttribute('aria-busy', 'true');
  if (!box.querySelector('.busy-mark')) box.insertAdjacentHTML('afterbegin', MARK);
}

/**
 * o.box: id of the list element; o.heads: column titles; o.row(r) → <tr>; o.load(from, size, last) → { data, count, error }
 * (count: all the matches, or null when counting would be costly: long logs; `last`: the last row shown, for lists that continue
 * «after the last row seen» instead of skipping rows); o.inputs: ids of the search and filter fields; o.drawn(rows, count).
 * Returns { reload } (to draw the first page again).
 */
export function pagedList(o) {
  let rows = [];
  let asked = 0;
  let timer = null;

  async function fetchPage(from, ready = null) {
    const mine = ++asked;
    busy($(o.box));
    const { data, count, error } = await (ready || o.load(from, PAGE_SIZE, from ? rows[rows.length - 1] : null));
    const box = $(o.box);
    if (mine !== asked || !box) return;   // a newer question was asked, or the person left the screen
    box.setAttribute('aria-busy', 'false');
    if (error) { box.innerHTML = errText(error); return; }   // (drawing the list also removes the busy mark)
    rows = from === 0 ? data : rows.concat(data);
    const more = count == null
      ? (data.length === PAGE_SIZE ? '<div class="center mt-2"><button class="ghost" id="showMore">عرض المزيد</button></div>' : '')
      : moreButton(rows.length, count);
    box.innerHTML = table(o.heads, rows.map(o.row)) + more;
    enhance(box);
    if ($('showMore')) $('showMore').onclick = () => { $('showMore').disabled = true; fetchPage(rows.length); };
    o.drawn?.(rows, count);
  }

  const reload = () => { clearTimeout(timer); return fetchPage(0); };
  for (const id of o.inputs || []) {
    const el = $(id);
    if (!el) continue;
    if (el.tagName === 'SELECT') el.onchange = reload;
    else el.oninput = () => { clearTimeout(timer); busy($(o.box)); timer = setTimeout(reload, PAUSE); };
  }
  fetchPage(0, o.first);
  return { reload };
}
