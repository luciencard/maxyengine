// Export Android : complète le modèle (export/android) avec le jeu, son nom, son identifiant et son icône, puis signe. Ni SDK ni Gradle.
'use strict';
const fs = require('fs'), path = require('path');
const { writeZip, readZip } = require('./zip'), { signJar, signApk } = require('./signature');
const ATTR = { label: 0x01010001, versionCode: 0x0101021b, versionName: 0x0101021c, screenOrientation: 0x0101001e };
const ORIENT = { paysage: 6, portrait: 7, libre: 13 };

/** Manifeste binaire (AXML) : ajoute les nouveaux textes au bout de la table et y branche les attributs. */
function patchAxml(buf, v) {
  const poolSize = buf.readUInt32LE(12), n = buf.readUInt32LE(16), utf8 = !!(buf.readUInt32LE(24) & 0x100), start = buf.readUInt32LE(28), P = 8;
  const strs = []; for (let i = 0; i < n; i++) {
    let o = P + start + buf.readUInt32LE(P + 28 + i * 4);
    if (utf8) { o += buf[o] & 128 ? 2 : 1; let l = buf[o++]; if (l & 128) l = ((l & 127) << 8) | buf[o++]; strs.push(buf.toString('utf8', o, o + l)); }
    else { let l = buf.readUInt16LE(o); o += 2; if (l & 0x8000) { l = ((l & 0x7fff) << 16) | buf.readUInt16LE(o); o += 2; } strs.push(buf.toString('utf16le', o, o + l * 2)); }
  }
  const add = s => strs.push(String(s)) - 1, body = Buffer.from(buf.subarray(P + poolSize));
  // table des ressources : indice de nom -> identifiant d'attribut
  const ids = []; if (body.readUInt16LE(0) === 0x0180) for (let o = 8; o < body.readUInt32LE(4); o += 4) ids.push(body.readUInt32LE(o));
  for (let o = 0; o < body.length; o += body.readUInt32LE(o + 4)) {
    if (body.readUInt16LE(o) !== 0x0102) continue;
    const e = o + 16, tag = strs[body.readUInt32LE(e + 4)], as = body.readUInt16LE(e + 8), sz = body.readUInt16LE(e + 10), c = body.readUInt16LE(e + 12);
    for (let i = 0; i < c; i++) {
      const a = e + as + i * sz, name = body.readUInt32LE(a + 4), id = ids[name];
      const str = s => { const k = add(s); body.writeUInt32LE(k, a + 8); body[a + 15] = 3; body.writeUInt32LE(k, a + 16); };
      if (tag === 'manifest' && strs[name] === 'package') str(v.id);
      else if (id === ATTR.versionName) str(v.version); else if (id === ATTR.versionCode) body.writeUInt32LE(v.code, a + 16);
      else if (id === ATTR.label && tag === 'application') str(v.name); else if (id === ATTR.screenOrientation) body.writeUInt32LE(ORIENT[v.orientation] || 6, a + 16);
    }
  }
  const off = [], data = []; let q = 0;
  for (const s of strs) { const t = Buffer.from(s, 'utf16le'), b = Buffer.alloc(t.length + 4); b.writeUInt16LE(s.length, 0); t.copy(b, 2); off.push(q); data.push(b); q += b.length; }
  if (q % 4) { data.push(Buffer.alloc(4 - q % 4)); q += 4 - q % 4; }
  const h = Buffer.alloc(28 + off.length * 4); h.writeUInt16LE(1, 0); h.writeUInt16LE(28, 2); h.writeUInt32LE(h.length + q, 4); h.writeUInt32LE(off.length, 8); h.writeUInt32LE(h.length, 20);
  off.forEach((x, i) => h.writeUInt32LE(x, 28 + i * 4));
  const head = Buffer.from(buf.subarray(0, 8)), out = Buffer.concat([head, h, ...data, body]); out.writeUInt32LE(out.length, 4); return out;
}

// ---------- Manifeste du bundle (protobuf, aapt.pb.XmlNode) ----------
const vi = n => { const b = []; n = BigInt(n); do { let x = Number(n & 127n); n >>= 7n; b.push(n ? x | 128 : x); } while (n); return Buffer.from(b); };
function fields(b) { const o = []; let p = 0; const rv = () => { let r = 0n, s = 0n, x; do { x = b[p++]; r |= BigInt(x & 127) << s; s += 7n; } while (x & 128); return r; };
  while (p < b.length) { const k = Number(rv()), w = k & 7, f = k >> 3; if (w === 0) o.push([f, w, rv()]); else if (w === 2) { const l = Number(rv()); o.push([f, w, b.subarray(p, p + l)]); p += l; } else { const l = w === 5 ? 4 : 8; o.push([f, w, b.subarray(p, p + l)]); p += l; } } return o; }
const build = F => Buffer.concat(F.map(([f, w, v]) => Buffer.concat(w === 0 ? [vi(f << 3), vi(v)] : w === 2 ? [vi((f << 3) | 2), vi(v.length), v] : [vi((f << 3) | w), v])));
const get = (F, f) => { const x = F.find(y => y[0] === f); return x ? x[2] : undefined; };
function patchProto(node, v) {
  return build(fields(node).map(([f, w, d]) => {
    if (f !== 1) return [f, w, d];
    const E = fields(d), tag = String(get(E, 3) || '');
    return [f, w, build(E.map(([g, x, c]) => {
      if (g === 5) return [g, x, patchProto(c, v)];
      if (g !== 4) return [g, x, c];
      const A = fields(c), name = String(get(A, 2) || ''), id = Number(get(A, 5) || 0);
      let s = null, num = null;
      if (tag === 'manifest' && name === 'package') s = v.id; else if (id === ATTR.versionName) s = v.version; else if (id === ATTR.versionCode) num = v.code;
      else if (id === ATTR.label && tag === 'application') s = v.name; else if (id === ATTR.screenOrientation) num = ORIENT[v.orientation] || 6;
      if (s == null && num == null) return [g, x, c];
      const keep = A.filter(y => y[0] !== 3 && y[0] !== 6);
      // value = 3, compiled_item = 6 (Item : prim = 7, Primitive : int_decimal_value = 6)
      keep.push([3, 2, Buffer.from(String(s ?? num))]);
      if (num != null) keep.push([6, 2, build([[7, 2, build([[6, 0, BigInt(num)]])]])]);
      return [g, x, build(keep.sort((a, b) => a[0] - b[0]))];
    }))];
  }));
}
/**
 * game : { name, id, version, code, orientation } ; www : { chemin: Buffer } ; icons : { fond, devant } (PNG 432 px) ; keys : { key, cert }.
 * kind : 'apk' ou 'aab'. Renvoie le paquet signé.
 */
function buildAndroid(kind, game, www, icons, keys) {
  const T = readZip(fs.readFileSync(path.join(__dirname, '..', 'android', `modele.${kind}`))), out = {}, aab = kind === 'aab', pre = aab ? 'base/' : '';
  for (const [n, d] of Object.entries(T)) {
    if (/^META-INF\//.test(n)) continue;
    const img = /ic_(fond|devant)\.png$/.exec(n);
    out[n] = img ? icons[img[1]] : n === 'AndroidManifest.xml' ? patchAxml(d, game) : n === 'base/manifest/AndroidManifest.xml' ? patchProto(d, game) : d;
  }
  for (const [n, d] of Object.entries(www)) out[`${pre}assets/www/${n}`] = d;
  if (aab) return writeZip(signJar(out, keys));
  // resources.arsc : jamais compressé et aligné sur 4 octets (exigé depuis Android 11)
  return signApk(writeZip(out, { align: () => 4 }), keys);
}
module.exports = { buildAndroid, patchAxml, patchProto };
