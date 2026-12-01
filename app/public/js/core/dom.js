// Small DOM helpers shared by every layer.
export const $ = (id) => document.getElementById(id);
export const main = $('main');
export const qs = (sel, root = main) => root.querySelector(sel);
export const qsa = (sel, root = main) => [...root.querySelectorAll(sel)];

const ENTITIES = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
/** Escapes any value for safe use inside HTML. Every user-provided value must pass through it. */
export const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ENTITIES[c]);

/** Binds a click handler to every element matching `[data-<name>]`, passing the attribute value. */
export function onData(name, handler) {
  qsa(`[data-${name}]`).forEach((el) => {
    el.onclick = () => handler(el.dataset[toCamel(name)], el);
  });
}
const toCamel = (s) => s.replace(/-([a-z])/g, (_, c) => c.toUpperCase());

/** Reads the value of the input `[data-<field>="<key>"]` inside main. */
export const field = (name, key) => qs(`[data-${name}="${key}"]`);

/** Puts `html` into element `id` once it is on the page (a refresh may still be drawing it): retries for up to 6 seconds. */
export function putWhenReady(id, html, after = () => {}) {
  const put = (n) => {
    const el = document.getElementById(id);
    if (el) { el.innerHTML = html; after(); } else if (n < 60) setTimeout(() => put(n + 1), 100);
  };
  put(0);
}
