// CSV reading and writing for imports and exports (UTF-8; comma, semicolon or tab separated; quoted fields).

/** Parses CSV text into an array of rows (arrays of strings). Handles quotes, escaped quotes and CRLF. */
export function parseCsv(text) {
  const src = text.replace(/^﻿/, '');
  const first = src.split(/\r?\n/, 1)[0] || '';
  const sep = [',', ';', '\t'].sort((a, b) => first.split(b).length - first.split(a).length)[0];
  const rows = [];
  let row = [''];
  let quoted = false;
  for (let i = 0; i < src.length; i++) {
    const c = src[i];
    if (quoted) {
      if (c === '"' && src[i + 1] === '"') { row[row.length - 1] += '"'; i++; } else if (c === '"') quoted = false;
      else row[row.length - 1] += c;
    } else if (c === '"') quoted = true;
    else if (c === sep) row.push('');
    else if (c === '\n' || c === '\r') {
      if (c === '\r' && src[i + 1] === '\n') i++;
      rows.push(row); row = [''];
    } else row[row.length - 1] += c;
  }
  rows.push(row);
  return rows.map((r) => r.map((v) => v.trim())).filter((r) => r.some((v) => v !== ''));
}

/** Rows of objects keyed by canonical field names; `aliases` maps a canonical name to accepted header spellings. */
export function toRecords(rows, aliases) {
  const [head = [], ...body] = rows;
  const keys = head.map((h) => Object.keys(aliases).find((k) => aliases[k].includes(h.toLowerCase().trim())) || null);
  return { unknown: head.filter((_, i) => !keys[i]), records: body.map((r) => Object.fromEntries(keys.map((k, i) => [k, r[i] ?? '']).filter(([k]) => k))) };
}

const cell = (v) => (/[",\n;]/.test(String(v ?? '')) ? `"${String(v).replace(/"/g, '""')}"` : String(v ?? ''));

/** Starts a download of a CSV file (with a BOM so Excel shows Arabic correctly). */
export function downloadCsv(filename, header, rows) {
  const text = '﻿' + [header, ...rows].map((r) => r.map(cell).join(',')).join('\r\n');
  const url = URL.createObjectURL(new Blob([text], { type: 'text/csv;charset=utf-8' }));
  const a = Object.assign(document.createElement('a'), { href: url, download: filename });
  document.body.append(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
}
