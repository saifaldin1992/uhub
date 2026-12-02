// Every request to the backend passes through here (data/client.js gives it to the client library). It counts the requests
// in flight and reports them as a page event («app:net»), so the shell can show a progress bar; it knows nothing of the page.
// A READ that fails for a passing reason (no network for a moment, the server busy or restarting) is tried again after a short,
// growing wait. Writes (POST, PATCH, DELETE) are never repeated here: repeating one could save the same thing twice.
const RETRY_STATUS = new Set([429, 502, 503, 504]);
const WAITS = [500, 1500, 3500];
let busy = 0;
let retrying = 0;

const report = () => window.dispatchEvent(new CustomEvent('app:net', { detail: { busy, retrying } }));
const pause = (ms) => new Promise((r) => { setTimeout(r, ms); });

/** How long to wait before the next try: the server's own Retry-After when it gives one (at most 5 seconds). */
function waitFor(res, i) {
  const after = Number(res?.headers?.get('retry-after'));
  return after > 0 ? Math.min(after * 1000, 5000) : WAITS[i];
}

export async function netFetch(input, init = {}) {
  const method = (init.method || input?.method || 'GET').toUpperCase();
  const canRetry = method === 'GET' || method === 'HEAD';
  busy += 1; report();
  try {
    for (let i = 0; ; i += 1) {
      let res; let failure;
      try { res = await fetch(input, init); } catch (e) { failure = e; }
      const passing = failure ? failure.name !== 'AbortError' : RETRY_STATUS.has(res.status);
      if (!canRetry || !passing || i >= WAITS.length) {
        if (failure) throw failure;
        return res;
      }
      retrying += 1; report();
      try { await pause(waitFor(res, i)); } finally { retrying -= 1; }
    }
  } finally {
    busy -= 1; report();
  }
}
