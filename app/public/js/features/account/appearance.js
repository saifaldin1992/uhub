// Appearance: light, dark (night mode) or automatic, saved on this device.
import { onData } from '../../core/dom.js';
import { THEMES, currentTheme, setTheme } from '../../core/theme.js';
import { render } from '../../app/router.js';

export function view() {
  const now = currentTheme();
  return `<div class="card"><h3>المظهر</h3><p class="small muted">يُحفظ اختيارك على هذا الجهاز.</p>
    <div class="seg">${Object.entries(THEMES).map(([k, l]) => `<button class="${k === now ? 'on' : ''}" data-theme-pick="${k}">${l}</button>`).join('')}</div>
    </div>`;
}

export const bind = () => onData('theme-pick', (theme) => { setTheme(theme); render(); });
