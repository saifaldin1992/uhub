// Shared navigation helpers for the end-to-end tests: they drive the side menu the way a person does.
const loaded = (page) => page.waitForFunction(() => !document.querySelector('main').textContent.includes('جارٍ التحميل'), null, { timeout: 15000 });

// Open a page by its menu label: open the drawer if it is closed, expand the parent group, click the item.
async function go(page, label) {
  const item = await page.evaluate((label) => {
    const els = [...document.querySelectorAll('#sidebar .nav-item[data-view], #sidebar .nav-sub')];
    const el = els.find((e) => e.textContent.trim() === label) || els.find((e) => e.textContent.includes(label));
    return el ? { view: el.dataset.view, parent: el.dataset.parent || null } : null;
  }, label);
  if (!item) throw new Error(`no menu item "${label}"`);
  if (!(await page.isVisible('#sidebar'))) await page.click('#menuBtn');
  if (item.parent && !(await page.$eval(`#sub-${item.parent}`, (e) => e.classList.contains('open')))) {
    await page.click(`#sidebar [data-group="${item.parent}"]`);
  }
  await page.click(`#sidebar ${item.parent ? '.nav-sub' : '.nav-item'}[data-view="${item.view}"]`);
  await loaded(page);
}

// All menu labels (groups and items), whether expanded or not.
const menuText = (page) => page.evaluate(() => document.querySelector('#sidebar').textContent.replace(/\s+/g, ' '));

module.exports = { go, loaded, menuText };
