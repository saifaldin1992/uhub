// Entry point: loads the brand, wires the shell, and restores the session.
import { cfg, sb } from './core/config.js';
import { $, main } from './core/dom.js';
import { loadBrand } from './core/brand.js';
import { toggleMenu, closeDrawer } from './shell/drawer.js';
import { toggleBell, closeBell } from './shell/notifications.js';
import { setHooks } from './shell/hooks.js';
import { navigate } from './app/router.js';
import { loadMe, logout } from './app/session.js';
import { renderLogin } from './features/auth/login.js';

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
if (!sb) {
  main.innerHTML = '<p class="bad">إعدادات الاتصال غير موجودة.</p>';
} else {
  const { data } = await sb.auth.getSession();
  if (data.session) await loadMe();
  else renderLogin();
}
