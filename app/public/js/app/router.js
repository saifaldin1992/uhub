// Renders the current screen inside the shell.
import { main } from '../core/dom.js';
import { state } from '../core/state.js';
import { pageTitle } from '../core/brand.js';
import { LOADING, errText } from '../core/ui.js';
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

  const screen = SCREENS[state.view];
  const view = state.view;
  const param = state.param;
  main.innerHTML = LOADING;
  try {
    const html = await screen.view();
    if (mine !== drawing && (state.view !== view || state.param !== param)) return;
    main.innerHTML = noticeBanner() + html;
    screen.bind?.();
    bindNotice();
    enhance(main);
  } catch (e) {
    if (mine === drawing || state.view === view) main.innerHTML = errText(e);
  }
}

export function navigate(view, param = null) {
  state.view = view;
  state.param = param;
  if (!isDesktop()) closeDrawer();
  render();
  window.scrollTo(0, 0);
}
