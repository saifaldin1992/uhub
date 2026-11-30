// Renders the brand logo (public/brand/favicon.svg) into the PNG icons used when the app is installed on a phone.
// Run after changing the brand logo:  node scripts/make-icons.js
const path = require('path');
const fs = require('fs');
const { chromium } = require('playwright');

const brand = path.join(__dirname, '..', 'public', 'brand');
const svg = fs.readFileSync(path.join(brand, 'favicon.svg'), 'utf8');

(async () => {
  const browser = await chromium.launch();
  for (const [name, size] of [['icon-192.png', 192], ['icon-512.png', 512], ['apple-touch-icon.png', 180]]) {
    const page = await browser.newPage({ viewport: { width: size, height: size } });
    await page.setContent(`<html><body style="margin:0">${svg.replace('<svg ', `<svg width="${size}" height="${size}" `)}</body></html>`);
    await page.screenshot({ path: path.join(brand, name), clip: { x: 0, y: 0, width: size, height: size } });
    await page.close();
    console.log('wrote', name);
  }
  await browser.close();
})();
