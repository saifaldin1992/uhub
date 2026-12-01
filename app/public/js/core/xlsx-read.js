// A small Excel (.xlsx) reader: the first sheet as rows of text. No library: the workbook is a ZIP whose entries are stored
// or deflated; deflated ones are opened with the browser's DecompressionStream. Formulas are read as their saved values.

const dec = new TextDecoder();

async function inflate(bytes) {
  const stream = new Blob([bytes]).stream().pipeThrough(new DecompressionStream('deflate-raw'));
  return new Uint8Array(await new Response(stream).arrayBuffer());
}

/** The ZIP's entries: name → () => Promise<Uint8Array>. */
function entries(buf) {
  const v = new DataView(buf);
  let end = buf.byteLength - 22;
  while (end >= 0 && v.getUint32(end, true) !== 0x06054b50) end--;
  if (end < 0) throw new Error('not an xlsx file');
  const count = v.getUint16(end + 10, true);
  let at = v.getUint32(end + 16, true);
  const out = {};
  for (let i = 0; i < count; i++) {
    const method = v.getUint16(at + 10, true);
    const size = v.getUint32(at + 20, true);
    const nameLen = v.getUint16(at + 28, true);
    const extraLen = v.getUint16(at + 30, true);
    const commentLen = v.getUint16(at + 32, true);
    const local = v.getUint32(at + 42, true);
    const name = dec.decode(new Uint8Array(buf, at + 46, nameLen));
    const start = local + 30 + v.getUint16(local + 26, true) + v.getUint16(local + 28, true);
    const data = new Uint8Array(buf, start, size);
    out[name] = () => (method === 8 ? inflate(data) : Promise.resolve(data));
    at += 46 + nameLen + extraLen + commentLen;
  }
  return out;
}

const parse = (text) => new DOMParser().parseFromString(text, 'application/xml');
const colIndex = (ref) => [...ref.replace(/[0-9]/g, '')].reduce((n, ch) => n * 26 + ch.charCodeAt(0) - 64, 0) - 1;
const textOf = (el) => [...el.getElementsByTagName('t')].map((t) => t.textContent).join('');

/** The first worksheet of an .xlsx file (an ArrayBuffer) as an array of rows, each an array of strings. */
export async function readXlsx(buf) {
  const zip = entries(buf);
  const shared = zip['xl/sharedStrings.xml']
    ? [...parse(dec.decode(await zip['xl/sharedStrings.xml']())).getElementsByTagName('si')].map(textOf) : [];
  const sheetName = Object.keys(zip).filter((n) => /^xl\/worksheets\/sheet\d+\.xml$/.test(n)).sort()[0];
  if (!sheetName) throw new Error('the workbook has no sheet');
  const doc = parse(dec.decode(await zip[sheetName]()));
  return [...doc.getElementsByTagName('row')].map((row) => {
    const cells = [];
    [...row.getElementsByTagName('c')].forEach((c, i) => {
      const at = c.getAttribute('r') ? colIndex(c.getAttribute('r')) : i;
      const t = c.getAttribute('t');
      const raw = c.getElementsByTagName('v')[0]?.textContent ?? '';
      cells[at] = t === 's' ? shared[Number(raw)] ?? '' : t === 'inlineStr' ? textOf(c) : raw;
    });
    return Array.from(cells, (x) => x ?? '');
  });
}
