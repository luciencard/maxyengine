// Écrit une image PNG (avec ou sans transparence : l'App Store refuse les icônes transparentes).
'use strict';
const zlib = require('zlib'), { crc32 } = require('./zip');
function png(w, h, rgba, alpha) {
  const n = alpha ? 4 : 3, raw = Buffer.alloc((w * n + 1) * h);
  for (let y = 0, o = 0; y < h; y++) { raw[o++] = 0; for (let x = 0; x < w; x++) { const i = (y * w + x) * 4; raw[o++] = rgba[i]; raw[o++] = rgba[i + 1]; raw[o++] = rgba[i + 2]; if (alpha) raw[o++] = rgba[i + 3]; } }
  const chunk = (t, d) => { const b = Buffer.alloc(12 + d.length); b.writeUInt32BE(d.length, 0); b.write(t, 4, 'latin1'); d.copy(b, 8); b.writeUInt32BE(crc32(b.subarray(4, 8 + d.length)), 8 + d.length); return b; };
  const ih = Buffer.alloc(13); ih.writeUInt32BE(w, 0); ih.writeUInt32BE(h, 4); ih[8] = 8; ih[9] = alpha ? 6 : 2;
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', ih), chunk('IDAT', zlib.deflateSync(raw, { level: 9 })), chunk('IEND', Buffer.alloc(0))]);
}
/** Fichier .ico (Windows) à partir d'images PNG { taille: Buffer }. */
function ico(pngs) {
  const L = Object.entries(pngs), head = Buffer.alloc(6 + 16 * L.length); head.writeUInt16LE(1, 2); head.writeUInt16LE(L.length, 4); let off = head.length;
  L.forEach(([s, d], i) => { const p = 6 + 16 * i; head[p] = s >= 256 ? 0 : +s; head[p + 1] = head[p]; head.writeUInt16LE(1, p + 4); head.writeUInt16LE(32, p + 6); head.writeUInt32LE(d.length, p + 8); head.writeUInt32LE(off, p + 12); off += d.length; });
  return Buffer.concat([head, ...L.map(x => x[1])]);
}
module.exports = { pngRGBA: (w, h, b) => png(w, h, b, true), pngRGB: (w, h, b) => png(w, h, b, false), ico };
