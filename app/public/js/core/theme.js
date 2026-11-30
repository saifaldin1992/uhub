// Light / dark appearance chosen by the person on this device ('auto' follows the system setting).
const KEY = 'theme';
export const THEMES = { auto: 'تلقائي (حسب الجهاز)', light: 'فاتح', dark: 'داكن (الوضع الليلي)' };

export function currentTheme() {
  try { return localStorage.getItem(KEY) || 'auto'; } catch { return 'auto'; }
}

export function applyTheme(theme = currentTheme()) {
  if (theme === 'auto') delete document.documentElement.dataset.theme;
  else document.documentElement.dataset.theme = theme;
}

export function setTheme(theme) {
  try { if (theme === 'auto') localStorage.removeItem(KEY); else localStorage.setItem(KEY, theme); } catch { /* private mode */ }
  applyTheme(theme);
}
