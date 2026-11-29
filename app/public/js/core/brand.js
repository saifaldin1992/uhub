// Brand identity is data, not code: it is read from /brand/brand.json at start-up.
export const brand = { name: '', fullName: '', tagline: '', logo: '', favicon: '' };

export async function loadBrand() {
  try {
    const res = await fetch('/brand/brand.json', { cache: 'no-cache' });
    if (res.ok) Object.assign(brand, await res.json());
  } catch { /* keep defaults; the app still works without the brand file */ }
  document.getElementById('brand').textContent = brand.name;
  document.title = brand.name;
}

export const pageTitle = (label) => (label ? `${label} · ${brand.name}` : brand.name);
