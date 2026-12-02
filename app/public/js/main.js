// Entry point: loads the brand, wires the shell, and restores the session.
import { cfg } from './core/config.js';
import { isConfigured } from './data/client.js';
import { hasSession } from './data/auth.js';
import { $, main } from './core/dom.js';
import { loadBrand } from './core/brand.js';
import { applyTheme } from './core/theme.js';
import { toggleMenu, closeDrawer } from './shell/drawer.js';
import { toggleBell, closeBell } from './shell/notifications.js';
import { setHooks } from './shell/hooks.js';
import { navigate } from './app/router.js';
import { loadMe, logout } from './app/session.js';
import { renderLogin } from './features/auth/login.js';
import { linkFromPath } from './core/tenant.js';
import { institutionByLink } from './data/tenant.js';
import { state } from './core/state.js';
import { installErrorReporting } from './app/error-report.js';
import { installBusy } from './shell/busy.js';

installErrorReporting();
installBusy();
applyTheme();

function wireShell() {
  setHooks({ navigate, logout });
  $('menuBtn').onclick = toggleMenu;
  $('backdrop').onclick = closeDrawer;
  $('bellBtn').onclick = (e) => { e.stopPropagation(); toggleBell(); };
  document.addEventListener('click', (e) => {
    if (!$('bellPanel').hidden && !$('bellPanel').contains(e.target)) closeBell();
  });
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') { closeDrawer(); closeBell(); }
  });
}

function showEnvironment() {
  const tag = $('envTag');
  if (cfg.env === 'production') tag.classList.add('hidden');
  else tag.textContent = cfg.env || 'local';
}

await loadBrand();
wireShell();
showEnvironment();
if (!isConfigured()) {
  main.innerHTML = '<p class="bad">إعدادات الاتصال غير موجودة.</p>';
} else if (new URLSearchParams(location.search).get('verify')) {
  // a scanned card QR code: public verification, no sign-in (docs/cards 7)
  (await import('./features/public/verify.js')).renderVerify(new URLSearchParams(location.search).get('verify'));
} else {
  const link = linkFromPath();
  state.tenant = link ? (await institutionByLink(link)).data : null;
  if (link && !state.tenant) main.innerHTML = '<div class="card narrow"><h3>الرابط غير صحيح</h3><p class="muted">تأكد من رابط مؤسستك.</p></div>';
  else if (await hasSession()) await loadMe();
  else renderLogin();
}
if (cfg.env !== 'production') (await import('./app/test-hooks.js')).install();   // the tests' handle (never on production)
window.uhubStarted = true;   // the first screen is drawn: the boot guard (boot-guard.js) stands down

// installable app: register the service worker (ignored where the browser does not support it)
if ('serviceWorker' in navigator) navigator.serviceWorker.register('/sw.js').catch(() => {});
