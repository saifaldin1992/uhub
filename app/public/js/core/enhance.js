// Applied to every screen after it renders:
//  - tables with 3+ columns become cards on phones (each cell labelled with its column header);
//  - any [data-print] button prints the page (the print style hides the app frame and buttons).

export function enhance(root) {
  root.querySelectorAll('table').forEach((t) => {
    const heads = [...t.querySelectorAll('tr:first-child th')].map((th) => th.textContent.trim());
    if (heads.length < 3) return;
    t.classList.add('stack');
    t.querySelectorAll('tr').forEach((tr, r) => {
      if (r === 0) return;
      tr.querySelectorAll('td').forEach((td, i) => { td.dataset.label = heads[i] || ''; });
    });
  });
  root.querySelectorAll('[data-print]').forEach((b) => { b.onclick = () => window.print(); });
}
