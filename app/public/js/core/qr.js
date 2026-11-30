// QR codes drawn as SVG in the browser (the code itself carries no personal data — only a signed reference, docs/cards 7).
import { qrcode } from '/vendor/qrcode.js';

/** SVG markup of a QR code for `text`, scaled to its container. */
export function qrSvg(text) {
  const q = qrcode(0, 'M');
  q.addData(text);
  q.make();
  return q.createSvgTag({ cellSize: 4, margin: 2, scalable: true });
}

/** The public address that verifies a card code. */
export const verifyUrl = (token) => `${location.origin}/?verify=${encodeURIComponent(token)}`;
