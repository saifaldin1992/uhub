// Notifications bell: platform notices, plus pending join requests for the platform owner.
import { sb } from '../core/config.js';
import { $, esc } from '../core/dom.js';
import { state, isOwner } from '../core/state.js';
import { fmtDate } from '../core/ui.js';
import { hooks } from './hooks.js';

let items = [];

// "seen" marker per user; storage may be unavailable (private mode), so failures are ignored
const seenKey = () => `uh_seen_${state.me.uid}`;
const getSeen = () => { try { return localStorage.getItem(seenKey()) || ''; } catch { return ''; } };
const setSeen = (v) => { try { localStorage.setItem(seenKey(), v); } catch { /* ignore */ } };

async function fetchItems() {
  const list = [];
  if (isOwner()) {
    const { count } = await sb.from('institution_requests')
      .select('id', { count: 'exact', head: true }).eq('status', 'pending');
    if (count) {
      list.push({ title: `${count} طلب انضمام بانتظار قرارك`, body: 'افتح المؤسسات ← طلبات الانضمام.',
        at: new Date().toISOString(), action: 'requests', sticky: true });
    }
  }
  const { data } = await sb.from('platform_notices').select('id,title,body,created_at')
    .order('created_at', { ascending: false }).limit(10);
  for (const n of data || []) list.push({ title: n.title, body: n.body, at: n.created_at });
  return list;
}

function setBadge(n) {
  $('bellBadge').textContent = n > 9 ? '9+' : String(n);
  $('bellBadge').classList.toggle('hidden', n === 0);
}

export async function loadNotifications() {
  items = await fetchItems();
  const seen = getSeen();
  setBadge(items.filter((i) => i.sticky || i.at > seen).length);
}

export function closeBell() {
  $('bellPanel').hidden = true;
  $('bellBtn').setAttribute('aria-expanded', 'false');
}

function itemHtml(n, seen) {
  const unread = n.sticky || n.at > seen;
  return `<div class="pop-item ${unread ? 'unread' : ''}" ${n.action ? `data-go="${n.action}"` : ''}>
    <b>${esc(n.title)}</b><p>${esc(n.body)}</p><span class="when">${esc(fmtDate(n.at))}</span></div>`;
}

export function toggleBell() {
  const panel = $('bellPanel');
  if (!panel.hidden) return closeBell();
  const seen = getSeen();
  const list = items.length ? items.map((n) => itemHtml(n, seen)).join('') : '<div class="pop-empty">لا توجد إشعارات</div>';
  panel.innerHTML = `<h4>الإشعارات</h4>${list}`;
  panel.hidden = false;
  $('bellBtn').setAttribute('aria-expanded', 'true');
  panel.querySelectorAll('[data-go]').forEach((el) => {
    el.onclick = () => { closeBell(); hooks.navigate(el.dataset.go); };
  });
  const newest = items.filter((n) => !n.sticky).map((n) => n.at).sort().pop();
  if (newest && newest > seen) setSeen(newest);
  setBadge(items.filter((n) => n.sticky).length);
}
