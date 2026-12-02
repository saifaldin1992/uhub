// Renders the current screen inside the shell.
import { main } from '../core/dom.js';
import { state } from '../core/state.js';
import { pageTitle } from '../core/brand.js';
import { LOADING, STALE_MARK, errText } from '../core/ui.js';
import { allViews } from '../shell/menu.js';
import { setShell, isDesktop, closeDrawer } from '../shell/drawer.js';
import { renderSidebar } from '../shell/sidebar.js';
import { loadNotifications } from '../shell/notifications.js';
import { SCREENS } from './registry.js';
import { enhance } from '../core/enhance.js';
import { noticeBanner, bindNotice } from './security-notice.js';

// A slow screen that finishes after the person has already moved to ANOTHER screen is dropped (it would cover the screen
// they opened). Renders of the same screen draw as before, so code that awaits render() finds its page.
let drawing = 0;

// Returning to a screen shows its previous copy at once (dimmed, not clickable) while the fresh copy loads. Only the page the
// screen drew from its data is kept, never what appeared after an action (a temporary password, a message); in this page's memory
// only (nothing is written to the device), per account, at most 20 screens, and forgotten at sign-out. Only when coming back
// from another screen: after an action on a screen its old copy would show what was just changed.
const kept = new Map();
let shownKey = null;   // the screen on the page now: drawing it again (after an action) shows the skeleton, never its older copy
const keyOf = (view, param) => `${state.me?.uid || ''}|${view}|${param ?? ''}`;
export const forgetScreens = () => { kept.clear(); shownKey = null; };
function keep(key, html) {
  kept.delete(key); kept.set(key, html);
  if (kept.size > 20) kept.delete(kept.keys().next().value);
}

// A screen's file failed to load: usually a newer version was published while the page was open (its files have new names).
// Reload once to get the new version; a second failure in a row is shown as an error.
const once = { get: () => { try { return sessionStorage.getItem('screenReload'); } catch { return '1'; } },
  set: (v) => { try { if (v) sessionStorage.setItem('screenReload', '1'); else sessionStorage.removeItem('screenReload'); } catch { /* no storage */ } } };
async function loadScreen(view) {
  try {
    const mod = await SCREENS[view]();
    once.set(false);
    return mod;
  } catch (e) {
    if (!once.get()) { once.set(true); location.reload(); }
    throw e;
  }
}

export function render() {
  return draw(++drawing);
}

async function draw(mine) {
  const views = allViews();
  if (!views.some((v) => v.view === state.view)) state.view = views[0].view;
  const current = views.find((v) => v.view === state.view);
  if (current.group) state.openGroup = state.openGroup ?? current.group;

  setShell(true);
  renderSidebar();
  document.getElementById('pageTitle').textContent = current.label;
  document.title = pageTitle(current.label);
  loadNotifications();

  const view = state.view;
  const param = state.param;
  const key = keyOf(view, param);
  const before = key !== shownKey && kept.get(key);
  shownKey = key;
  main.innerHTML = before ? `<div class="stale" inert>${before}</div>${STALE_MARK}` : LOADING;
  try {
    const screen = await loadScreen(view);
    const html = await screen.view();
    if (mine !== drawing && (state.view !== view || state.param !== param)) return;
    keep(key, html);
    main.innerHTML = noticeBanner() + html;
    screen.bind?.();
    bindNotice();
    enhance(main);
  } catch (e) {
    if (mine === drawing || state.view === view) { kept.delete(key); main.innerHTML = errText(e); }
  }
}

export function navigate(view, param = null) {
  state.view = view;
  state.param = param;
  if (!isDesktop()) closeDrawer();
  render();
  window.scrollTo(0, 0);
}
