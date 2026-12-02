// The thin bar at the top of the page while the server is slow, and a short note while a read is being tried again.
// Quick requests show nothing: the bar appears only when a request takes longer than 300 ms (a flash would be noise).
const SHOW_AFTER = 300;
let timer = null;

function bar(on) {
  const el = document.getElementById('busyBar');
  if (!el) return;
  if (on) {   // start again from the left edge, without animating back
    el.style.transition = 'none'; el.classList.remove('done', 'on'); void el.offsetWidth; el.style.transition = '';
    el.classList.add('on'); return;
  }
  if (el.classList.contains('on')) { el.classList.remove('on'); el.classList.add('done'); }
}

function note(on) {
  let el = document.getElementById('netNote');
  if (!on) { el?.remove(); return; }
  if (el) return;
  el = document.createElement('div');
  el.id = 'netNote'; el.setAttribute('role', 'status');
  el.textContent = 'الاتصال بطيء أو الخادم مشغول، نعيد المحاولة تلقائياً…';
  document.body.append(el);
}

export function installBusy() {
  window.addEventListener('app:net', (e) => {
    const { busy, retrying } = e.detail;
    note(retrying > 0);
    if (busy > 0 && !timer) timer = setTimeout(() => { timer = null; bar(true); }, SHOW_AFTER);
    if (busy === 0) { clearTimeout(timer); timer = null; bar(false); }
  });
}
