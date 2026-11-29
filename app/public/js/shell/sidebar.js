// Side menu: account card, accordion groups (one open at a time), logout.
import { $, esc } from '../core/dom.js';
import { state, roleName } from '../core/state.js';
import { icon, CHEVRON } from './icons.js';
import { menuFor } from './menu.js';
import { hooks } from './hooks.js';

function initials(name) {
  return name.replace(/\(.*?\)/g, '').trim().split(/\s+/).slice(0, 2).map((w) => w[0]).join(' ');
}

function accountCard() {
  const { person, uid } = state.me;
  return `<button class="account" data-view="profile" aria-label="الملف الشخصي">
    <span class="avatar" aria-hidden="true">${esc(initials(person.full_name))}</span>
    <span class="who"><div class="name">${esc(person.full_name)}</div>
      <div class="meta">${roleName()} · <span class="id">${esc(uid.slice(-6))}</span></div></span>
  </button>`;
}

const ico = (g) => `<span class="ico tone-${g.tone}">${icon(g.icon)}</span>`;

function leaf(g) {
  return `<li><button class="nav-item ${g.view === state.view ? 'on' : ''}" data-view="${g.view}">
    ${ico(g)}<span class="lbl">${g.label}</span></button></li>`;
}

function group(g) {
  const open = state.openGroup === g.id;
  const active = g.children.some(([v]) => v === state.view);
  const subs = g.children.map(([v, l]) => `<button class="nav-sub ${v === state.view ? 'on' : ''}"
    data-view="${v}" data-parent="${g.id}" ${open ? '' : 'tabindex="-1"'}>${l}</button>`).join('');
  return `<li><button class="nav-item ${active ? 'on' : ''}" data-group="${g.id}"
      aria-expanded="${open}" aria-controls="sub-${g.id}">${ico(g)}<span class="lbl">${g.label}</span>${CHEVRON}</button>
    <div class="submenu ${open ? 'open' : ''}" id="sub-${g.id}"><div>${subs}</div></div></li>`;
}

const logoutItem = () => `<button class="nav-item nav-logout" id="navLogout">
  ${ico({ tone: 'red', icon: 'logout' })}<span class="lbl">تسجيل الخروج</span></button>`;

export function renderSidebar() {
  const el = $('sidebar');
  const items = menuFor().map((g) => (g.children ? group(g) : leaf(g))).join('');
  el.innerHTML = `${accountCard()}<ul class="nav-group">${items}</ul><div class="nav-sep"></div>${logoutItem()}`;
  el.querySelectorAll('[data-group]').forEach((b) => {
    b.onclick = () => toggleGroup(b.dataset.group);
  });
  el.querySelectorAll('[data-view]').forEach((b) => {
    b.onclick = () => hooks.navigate(b.dataset.view);
  });
  $('navLogout').onclick = () => hooks.logout();
}

function toggleGroup(id) {
  state.openGroup = state.openGroup === id ? null : id;   // opening one group closes the other
  renderSidebar();
  $('sidebar').querySelector(`[data-group="${id}"]`)?.focus();
}
