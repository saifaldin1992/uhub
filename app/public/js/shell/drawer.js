// Shell visibility and the side-menu drawer (overlay on phones, persistent and collapsible on desktop).
import { $ } from '../core/dom.js';

const body = document.body;
export const isDesktop = () => window.matchMedia('(min-width: 1024px)').matches;

export function openDrawer() {
  body.classList.add('drawer-open');
  $('menuBtn').setAttribute('aria-expanded', 'true');
}

export function closeDrawer() {
  body.classList.remove('drawer-open');
  $('menuBtn').setAttribute('aria-expanded', 'false');
}

export function toggleMenu() {
  if (isDesktop()) {
    const collapsed = body.classList.toggle('sidebar-collapsed');
    $('menuBtn').setAttribute('aria-expanded', String(!collapsed));
  } else if (body.classList.contains('drawer-open')) {
    closeDrawer();
  } else {
    openDrawer();
  }
}

/** Shows the navigation bar, side menu and bell (signed in) or hides them (sign-in, forced screens). */
export function setShell(on) {
  body.classList.toggle('no-shell', !on);
  if (!on) {
    closeDrawer();
    $('bellPanel').hidden = true;
    $('pageTitle').textContent = '';
  }
}
