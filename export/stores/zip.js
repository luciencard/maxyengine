// Zip : lecture et écriture, avec alignement (APK) et blocs comptés (MSIX). Aucune dépendance.
'use strict';
const zlib = require('zlib');
const crc32 = zlib.crc32 || (() => {
  const t = new Uint32Array(256);
  for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0; }
  return b => { let c = 0xffffffff; for (let i = 0; i < b.length; i++) c = t[(c ^ b[i]) & 255] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; };
})();
// Déjà compressés : les recompresser ne gagne rien
const STORED = /\.(png|jpe?g|webp|gif|mp3|ogg|m4a|mp4|webm|woff2?|zip|arsc)$/i;

/**
 * entries : { chemin: Buffer } (ou { chemin: { data, store, mode, raw } }, raw = octets déjà compressés { method, crc, size, data }).
 * align(nom) : alignement des données non compressées (APK : 4, ou 0).
 */
function writeZip(entries, { align = () => 0, store = n => STORED.test(n), level = 6, unix = false } = {}) {
  const parts = [], cen = []; let off = 0, count = 0;
  for (const [name, v] of Object.entries(entries)) {
    const e = Buffer.isBuffer(v) ? { data: v } : typeof v === 'string' ? { data: Buffer.from(v) } : v;
    const nb = Buffer.from(name, 'utf8'); let method, crc, size, body;
    if (e.raw) ({ method, crc, size, data: body } = e.raw);
    else {
      size = e.data.length; crc = crc32(e.data);
      body = (e.store ?? store(name)) || !size ? e.data : zlib.deflateRawSync(e.data, { level });
      method = body === e.data ? 0 : 8;
      if (method && body.length >= size) { body = e.data; method = 0; }
    }
    let pad = 0; const al = method === 0 ? align(name) : 0;
    if (al) { const pos = off + 30 + nb.length; pad = (al - pos % al) % al; if (pad && pad < 4) pad += al * Math.ceil((4 - pad) / al); }
    const extra = Buffer.alloc(pad); if (pad) { extra.writeUInt16LE(0xd935, 0); extra.writeUInt16LE(pad - 4, 2); }
    const h = Buffer.alloc(30); h.writeUInt32LE(0x04034b50, 0); h.writeUInt16LE(20, 4); h.writeUInt16LE(0x800, 6); h.writeUInt16LE(method, 8); h.writeUInt16LE(0x0021, 12);
    h.writeUInt32LE(crc, 14); h.writeUInt32LE(body.length, 18); h.writeUInt32LE(size, 22); h.writeUInt16LE(nb.length, 26); h.writeUInt16LE(pad, 28);
    const c = Buffer.alloc(46); c.writeUInt32LE(0x02014b50, 0); c.writeUInt16LE(unix ? 0x0314 : 20, 4); c.writeUInt16LE(20, 6); c.writeUInt16LE(0x800, 8); c.writeUInt16LE(method, 10); c.writeUInt16LE(0x0021, 14);
    c.writeUInt32LE(crc, 16); c.writeUInt32LE(body.length, 20); c.writeUInt32LE(size, 24); c.writeUInt16LE(nb.length, 28);
    if (unix) c.writeUInt32LE(((0o100000 | (e.mode || 0o644)) << 16) >>> 0, 38);
    c.writeUInt32LE(off, 42);
    parts.push(h, nb, extra, body); cen.push(c, nb); off += 30 + nb.length + pad + body.length; count++;
    if (off > 0xfffffff0 || count > 65000) throw new Error('Le jeu est trop gros (plus de 4 Go).');
  }
  const cb = Buffer.concat(cen), end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0); end.writeUInt16LE(count, 8); end.writeUInt16LE(count, 10); end.writeUInt32LE(cb.length, 12); end.writeUInt32LE(off, 16);
  return Buffer.concat([...parts, cb, end]);
}
/** Liste les fichiers d'un zip : [{ name, mode, dir, data() }] */
function zipEntries(buf) {
  let p = -1; for (let i = buf.length - 22; i >= Math.max(0, buf.length - 65557); i--) if (buf.readUInt32LE(i) === 0x06054b50) { p = i; break; }
  if (p < 0) throw new Error('Archive illisible.');
  const n = buf.readUInt16LE(p + 10), out = []; p = buf.readUInt32LE(p + 16);
  for (let i = 0; i < n; i++) {
    const method = buf.readUInt16LE(p + 10), cs = buf.readUInt32LE(p + 20), nl = buf.readUInt16LE(p + 28), xl = buf.readUInt16LE(p + 30), cl = buf.readUInt16LE(p + 32), mode = buf.readUInt32LE(p + 38) >>> 16, lo = buf.readUInt32LE(p + 42);
    const name = buf.toString('utf8', p + 46, p + 46 + nl);
    const s = lo + 30 + buf.readUInt16LE(lo + 26) + buf.readUInt16LE(lo + 28), b = buf.subarray(s, s + cs);
    out.push({ name, mode, dir: name.endsWith('/'), data: () => method === 8 ? zlib.inflateRawSync(b) : b });
    p += 46 + nl + xl + cl;
  }
  return out;
}
const readZip = buf => Object.fromEntries(zipEntries(buf).filter(e => !e.dir).map(e => [e.name, e.data()]));
module.exports = { writeZip, readZip, zipEntries, crc32 };
