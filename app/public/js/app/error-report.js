// Reports unexpected browser errors automatically so they are found before users report them. Each page load sends at most
// 10 reports and the same error only once; nothing personal is sent (only the message, the file, the screen and the
// institution code). Reporting never interrupts the user: a failed report is ignored.
import { reportError } from '../data/errors.js';
import { cfg } from '../core/config.js';
import { state } from '../core/state.js';

const sent = new Set();
const inst = () => state.me?.student?.institution_code || state.me?.teacher?.institution_code || state.me?.person?.institution_code || null;
const file = (s) => String(s || '').replace(location.origin, '').replace(/[?#].*$/, '');

function send(message, source) {
  const key = `${message}|${source}`;
  if (!message || sent.has(key) || sent.size >= 10) return;
  sent.add(key);
  reportError({ message: String(message).slice(0, 300), source: file(source), view: state.view, version: cfg.env, inst: inst() })
    .then(() => {}, () => {});
}

export function installErrorReporting() {
  window.addEventListener('error', (e) => send(e.message, e.filename ? `${e.filename}:${e.lineno}` : ''));
  window.addEventListener('unhandledrejection', (e) => send(e.reason?.message || String(e.reason), e.reason?.stack?.split('\n')[1]?.trim()));
}
