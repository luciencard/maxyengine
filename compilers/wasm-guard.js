// Travail sur un fichier WebAssembly, sans outil extérieur :
//  - guard(bytes)  : ajoute un compteur au début de chaque boucle ; tous les 65 536 tours, « maxy.tick » vérifie que la page répond ;
//  - lines(bytes)  : table « adresse du code → fichier et ligne », lue dans les informations de débogage (DWARF 4 et 5) ;
//  - strip(bytes)  : retire ces informations du fichier du jeu.
// Une boucle sans fin passe forcément par l'instruction « loop » (ou par une récursion, qui vide la pile et s'arrête seule).

class Reader {
  constructor(b, i = 0) { this.b = b; this.i = i; this.v = new DataView(b.buffer, b.byteOffset, b.byteLength); }
  u8() { return this.b[this.i++]; }
  u() { let r = 0, s = 1, x; do { x = this.b[this.i++]; r += (x & 127) * s; s *= 128; } while (x & 128); return r; }
  s() { let r = 0n, s = 0n, x; do { x = this.b[this.i++]; r |= BigInt(x & 127) << s; s += 7n; } while (x & 128); if (x & 64) r -= 1n << s; return Number(r); }
  skip() { while (this.b[this.i++] & 128) { /* nombre à taille variable */ } }
  text(n) { const s = Buffer.from(this.b.buffer, this.b.byteOffset + this.i, n).toString('utf8'); this.i += n; return s; }
  str() { return this.text(this.u()); }
  cstr() { let e = this.i; while (this.b[e]) e++; const s = this.text(e - this.i); this.i = e + 1; return s; }
  n(k) { const p = this.i; this.i += k; return k === 1 ? this.v.getUint8(p) : k === 2 ? this.v.getUint16(p, true) : k === 4 ? this.v.getUint32(p, true) : Number(this.v.getBigUint64(p, true)); }
}
const leb = n => { const o = []; do { let b = n % 128; n = Math.floor(n / 128); if (n) b |= 128; o.push(b); } while (n); return o; };
const sleb = n => { const o = []; for (;;) { const b = n & 127; n >>= 7; if ((n === 0 && !(b & 64)) || (n === -1 && (b & 64))) { o.push(b); return o; } o.push(b | 128); } };
const size = list => list.reduce((a, c) => a + c.length, 0);
function concat(list) { const out = new Uint8Array(size(list)); let i = 0; for (const p of list) { out.set(p, i); i += p.length; } return out; }

function sections(b) {
  if (b.length < 8 || b[0] !== 0 || b[1] !== 0x61 || b[2] !== 0x73 || b[3] !== 0x6d) throw new Error('ce fichier n\'est pas du WebAssembly');
  const r = new Reader(b, 8), out = [];
  while (r.i < b.length) { const at = r.i, id = r.u8(), len = r.u(), start = r.i; let name = ''; if (id === 0) name = r.str(); out.push({ id, name, at, start, body: r.i, end: start + len }); r.i = start + len; }
  return out;
}

const ONE = new Set([0x02, 0x03, 0x04, 0x06, 0x07, 0x08, 0x09, 0x0c, 0x0d, 0x10, 0x12, 0x14, 0x15, 0x18, 0x20, 0x21, 0x22, 0x23, 0x24, 0x25, 0x26, 0x3f, 0x40, 0x41, 0x42, 0xd0, 0xd2, 0xd4, 0xd5]);
/** Passe les valeurs d'une instruction (son code est déjà lu). */
function operands(r, op) {
  const mem = () => { if (r.u() & 64) r.skip(); r.skip(); };      // alignement, (mémoire,) décalage
  if (ONE.has(op)) r.skip();
  else if (op >= 0x28 && op <= 0x3e) mem();
  else if (op === 0x0e) { for (let n = r.u(); n >= 0; n--) r.skip(); }                                  // br_table
  else if (op === 0x11 || op === 0x13) { r.skip(); r.skip(); }                                          // call_indirect
  else if (op === 0x1c) { for (let n = r.u(); n > 0; n--) r.skip(); }                                   // select avec types
  else if (op === 0x1f) { r.skip(); for (let n = r.u(); n > 0; n--) { if (r.u8() < 2) r.skip(); r.skip(); } }   // try_table
  else if (op === 0x43) r.i += 4;
  else if (op === 0x44) r.i += 8;
  else if (op === 0xfc) { const k = r.u(); if (k >= 8) r.skip(); if (k === 8 || k === 10 || k === 12 || k === 14) r.skip(); }
  else if (op === 0xfd) {                                                                               // SIMD
    const k = r.u();
    if (k <= 11 || k === 92 || k === 93) mem(); else if (k === 12 || k === 13) r.i += 16; else if (k >= 21 && k <= 34) r.i++; else if (k >= 84 && k <= 91) { mem(); r.i++; }
  } else if (op === 0xfe) { if (r.u() === 3) r.i++; else mem(); }                                       // atomiques
  else if (op === 0xfb) throw new Error('instruction GC non prise en charge');
}

/** Renvoie { bytes, moved } : moved = [[adresse dans le nouveau fichier, adresse d'origine dans la section de code, longueur]…]. */
function guard(b, every = 65536) {
  const sec = sections(b), imp = sec.find(s => s.id === 2), glob = sec.find(s => s.id === 6), code = sec.find(s => s.id === 10);
  if (!code) return { bytes: b, moved: [] };
  let tick = -1, globals = 0;
  if (imp) {
    const r = new Reader(b, imp.start); let f = 0;
    for (let n = r.u(); n > 0; n--) {
      const m = r.str(), k = r.str(), t = r.u8();
      if (t === 0) { if (m === 'maxy' && k === 'tick') tick = f; f++; r.skip(); }
      else if (t === 1) { r.u8(); const fl = r.u(); r.skip(); if (fl & 1) r.skip(); }
      else if (t === 2) { const fl = r.u(); r.skip(); if (fl & 1) r.skip(); }
      else if (t === 3) { r.u8(); r.u8(); globals++; } else { r.u8(); r.skip(); }
    }
  }
  if (tick < 0) throw new Error('le script ne contient pas la garde des boucles (maxy_tick)');
  let defined = 0, globRest = new Uint8Array(0);
  if (glob) { const r = new Reader(b, glob.start); defined = r.u(); globRest = b.subarray(r.i, glob.end); }
  const g = leb(globals + defined);
  // compteur-- ; s'il arrive à zéro, il repart et tick() vérifie
  const probe = Uint8Array.from([0x23, ...g, 0x41, 1, 0x6b, 0x24, ...g, 0x23, ...g, 0x45, 0x04, 0x40, 0x41, ...sleb(every), 0x24, ...g, 0x10, ...leb(tick), 0x0b]);
  const r = new Reader(b, code.start), count = r.u(), bodies = [];
  for (let k = 0; k < count; k++) {
    const len = r.u(), start = r.i, end = start + len, chunks = []; let from = start;
    for (let n = r.u(); n > 0; n--) { r.skip(); r.skip(); }      // variables locales
    while (r.i < end) { const op = r.u8(); operands(r, op); if (op === 0x03) { chunks.push(b.subarray(from, r.i), probe); from = r.i; } }
    if (r.i !== end) throw new Error('instruction WebAssembly inconnue');
    chunks.push(b.subarray(from, end)); bodies.push({ start, chunks, head: Uint8Array.from(leb(size(chunks))) });
  }
  const newGlob = Uint8Array.from([...leb(defined + 1), ...globRest, 0x7f, 1, 0x41, ...sleb(every), 0x0b]), globSec = [Uint8Array.from([6, ...leb(newGlob.length)]), newGlob];
  const total = Uint8Array.from(leb(count)), codeLen = total.length + bodies.reduce((a, f) => a + f.head.length + size(f.chunks), 0), codeHead = Uint8Array.from([10, ...leb(codeLen)]);
  const parts = [b.subarray(0, 8)], moved = []; let placed = false;
  for (const s of sec) {
    if (s.id === 6) { parts.push(...globSec); placed = true; continue; }
    if (!placed && s.id > 6 && s.id !== 13) { parts.push(...globSec); placed = true; }
    if (s.id !== 10) { parts.push(b.subarray(s.at, s.end)); continue; }
    let pos = size(parts) + codeHead.length + total.length; parts.push(codeHead, total);
    for (const f of bodies) {
      parts.push(f.head); pos += f.head.length; let old = f.start;
      f.chunks.forEach((c, i) => { if (i % 2 === 0) { moved.push([pos, old - code.start, c.length]); old += c.length; } parts.push(c); pos += c.length; });
    }
  }
  return { bytes: concat(parts), moved };
}

/** Lit .debug_line : { files, table: [[adresse dans la section de code, numéro de fichier (-1 = fin), ligne]…] }. */
function lines(b) {
  const sec = sections(b), get = n => { const s = sec.find(x => x.id === 0 && x.name === n); return s ? b.subarray(s.body, s.end) : null; };
  const dl = get('.debug_line'), lstr = get('.debug_line_str'), dstr = get('.debug_str'), files = [], table = []; if (!dl) return { files, table };
  const text = (s, o) => (s ? new Reader(s, o).cstr() : ''), r = new Reader(dl);
  while (r.i < dl.length) {
    const len = r.n(4), end = r.i + len, ver = r.n(2); if (ver < 2 || ver > 5) { r.i = end; continue; }
    if (ver >= 5) { r.u8(); r.u8(); }
    const head = r.n(4), prog = r.i + head, minInst = r.u8(); if (ver >= 4) r.u8(); r.u8();
    const base = r.v.getInt8(r.i++), range = r.u8(), opBase = r.u8(), lens = [0]; for (let i = 1; i < opBase; i++) lens.push(r.u8());
    const dirs = [], names = [];
    if (ver >= 5) {
      const list = () => {
        const fmt = [], out = []; for (let n = r.u8(); n > 0; n--) fmt.push([r.u(), r.u()]);
        for (let n = r.u(); n > 0; n--) {
          const e = { p: '', d: 0 };
          for (const [ct, f] of fmt) {
            let v = 0;
            if (f === 0x08) v = r.cstr(); else if (f === 0x1f) v = text(lstr, r.n(4)); else if (f === 0x0e) v = text(dstr, r.n(4)); else if (f === 0x0f) v = r.u();
            else if (f === 0x0b) v = r.n(1); else if (f === 0x05) v = r.n(2); else if (f === 0x06) v = r.n(4); else if (f === 0x1e) r.i += 16; else throw new Error('informations de ligne inconnues');
            if (ct === 1) e.p = v; else if (ct === 2) e.d = v;
          }
          out.push(e);
        }
        return out;
      };
      for (const e of list()) dirs.push(e.p); for (const e of list()) names.push([e.p, e.d]);
    } else {
      dirs.push(''); while (dl[r.i]) dirs.push(r.cstr()); r.i++;
      names.push(['', 0]); while (dl[r.i]) { const p = r.cstr(), d = r.u(); r.u(); r.u(); names.push([p, d]); } r.i++;
    }
    const ids = names.map(([p, d]) => { const full = /^([/\\]|[A-Za-z]:)/.test(p) || !dirs[d] ? p : dirs[d] + '/' + p; let i = files.indexOf(full); if (i < 0) { i = files.length; files.push(full); } return i; });
    r.i = prog; let addr = 0, file = 1, line = 1; const row = () => table.push([addr, ids[file] ?? ids[0] ?? 0, line]);
    while (r.i < end) {
      const op = r.u8();
      if (op >= opBase) { const a = op - opBase; addr += Math.floor(a / range) * minInst; line += base + (a % range); row(); }
      else if (op === 0) { const n = r.u(), e = r.i + n, x = r.u8(); if (x === 1) { table.push([addr, -1, 0]); addr = 0; file = 1; line = 1; } else if (x === 2) addr = r.n(n - 1); r.i = e; }
      else if (op === 1) row();
      else if (op === 2) addr += r.u() * minInst;
      else if (op === 3) line += r.s();
      else if (op === 4) file = r.u();
      else if (op === 5) r.u();
      else if (op === 8) addr += Math.floor((255 - opBase) / range) * minInst;
      else if (op === 9) addr += r.n(2);
      else for (let k = lens[op] || 0; k > 0; k--) r.skip();
    }
    r.i = end;
  }
  // les fonctions retirées par l'éditeur de liens gardent une adresse 0 : elles sont ignorées plus loin (hors des fonctions)
  return { files, table: table.map((t, i) => [...t, i]).sort((x, y) => x[0] - y[0] || x[3] - y[3]).map(t => t.slice(0, 3)) };
}
/** Retire les informations de débogage et les noms : le fichier du jeu reste petit. */
function strip(b) { return concat([b.subarray(0, 8), ...sections(b).filter(s => s.id !== 0).map(s => b.subarray(s.at, s.end))]); }

/**
 * Table compacte pour le jeu : { files, at: [adresses], line: [lignes], file: [fichiers, -1 = code du moteur, -2 = fin d'une fonction] }, dans les adresses du fichier gardé.
 * Les adresses DWARF comptent depuis le début de la section de code ; celles des erreurs du navigateur, depuis le début du fichier.
 */
function lineMap(original, moved, keepFile) {
  const { files, table } = lines(original), at = [], line = [], file = [], used = [], ids = new Map(), spans = moved.slice().sort((a, b) => a[1] - b[1]); let k = 0;
  for (const [a, f, l] of table) {
    while (k + 1 < spans.length && spans[k + 1][1] <= a) k++;
    const s = spans[k]; if (!s || a < s[1] || a > s[1] + s[2]) continue;
    let id = f < 0 ? -2 : -1; if (f >= 0 && l && keepFile(files[f])) { if (!ids.has(f)) { ids.set(f, used.length); used.push(files[f]); } id = ids.get(f); }
    const x = s[0] + (a - s[1]), n = at.length;
    if (n && at[n - 1] === x) { line[n - 1] = id < 0 ? 0 : l; file[n - 1] = id; } else if (!n || file[n - 1] !== id || (id >= 0 && line[n - 1] !== l)) { at.push(x); line.push(id < 0 ? 0 : l); file.push(id); }
  }
  return { files: used, at, line, file };
}
/** Ajoute une section de données à la fin du fichier : les adresses du code ne changent pas. */
function attach(b, name, text) { const n = Buffer.from(name), t = Buffer.from(text), body = concat([Uint8Array.from(leb(n.length)), n, t]); return concat([b, Uint8Array.from([0, ...leb(body.length)]), body]); }
module.exports = { guard, lines, strip, lineMap, sections, attach };
