// Scripts Rattle (.rt) : le langage d'Anthropic (github.com/anthropics/rattle, licence Apache 2.0), dans son « dialecte Rust ».
// Le compilateur d'Anthropic ne produit que des programmes Linux x86-64 : pour que les scripts marchent partout où le moteur marche
// (Windows, macOS, Linux, Android, iPhone, web), ce module traduit un sous-ensemble du langage en JavaScript.
//   - les types sont vérifiés avant le lancement, avec la ligne de l'erreur ;
//   - les contrats requires / ensures / ghost sont contrôlés pendant le jeu. Ce ne sont pas des preuves : seul le vrai Rattle démontre un programme.
// Ce fichier ne dépend de rien : il tourne dans l'éditeur, dans le moteur et sous Node (tests).

export class RattleError extends Error {
  constructor(message, line, col = 1) { super(message); this.name = 'RattleError'; this.line = line; this.col = col; }
}
const err = (m, n) => { throw new RattleError(m, (n && n.line) || 1, (n && n.col) || 1); };

// ======================================================================= Lecture du texte
const PUNCT = ['<<=', '>>=', '...', '..=', '::', '->', '=>', '==', '!=', '<=', '>=', '&&', '||', '+=', '-=', '*=', '/=', '%=', '^=', '&=', '|=', '<<', '>>', '..'];
const INTS = ['i8', 'i16', 'i32', 'i64', 'isize', 'u8', 'u16', 'u32', 'u64', 'usize'];
const ESC = { n: '\n', t: '\t', r: '\r', 0: '\0', '\\': '\\', "'": "'", '"': '"' };
function lex(src) {
  const out = []; let i = 0, line = 1, bol = 0;
  const push = (k, v, at, o) => out.push({ k, v, line, col: at - bol + 1, at, end: i, ...o });
  const nl = (a, b) => { for (let j = a; j < b; j++) if (src[j] === '\n') { line++; bol = j + 1; } };
  const escape = () => {
    const c = src[i++];
    if (c === 'x') { const h = src.slice(i, i + 2); i += 2; return String.fromCharCode(parseInt(h, 16)); }
    if (c === 'u') { const m = /^\{([0-9a-fA-F_]+)\}/.exec(src.slice(i, i + 12)); if (!m) err('Échappement \\u{…} incorrect.', { line }); i += m[0].length; return String.fromCodePoint(parseInt(m[1].replace(/_/g, ''), 16)); }
    if (c in ESC) return ESC[c]; err(`Échappement \\${c} inconnu.`, { line });
  };
  while (i < src.length) {
    const c = src[i], s = i;
    if (c === '\n') { i++; line++; bol = i; continue; }
    if (/\s/.test(c)) { i++; continue; }
    if (src.startsWith('//', i)) { while (i < src.length && src[i] !== '\n') i++; continue; }
    if (src.startsWith('/*', i)) { let d = 1; i += 2; while (i < src.length && d) { if (src.startsWith('/*', i)) { d++; i += 2; } else if (src.startsWith('*/', i)) { d--; i += 2; } else i++; } nl(s, i); continue; }
    let m;
    if ((m = /^r(#*)"/.exec(src.slice(i, i + 12)))) { const e = src.indexOf('"' + m[1], i + m[0].length); if (e < 0) err('Texte non fermé.', { line }); const v = src.slice(i + m[0].length, e); i = e + 1 + m[1].length; push('str', v, s); nl(s, i); continue; }
    if (/[A-Za-z_\u00c0-\u024f]/.test(c)) { while (i < src.length && /[\w\u00c0-\u024f]/.test(src[i])) i++; push('id', src.slice(s, i), s); continue; }
    if (/\d/.test(c)) {
      m = /^(0x[0-9a-fA-F_]+|0b[01_]+|0o[0-7_]+|\d[\d_]*(?:\.(?![.A-Za-z_])\d*(?:_\d+)*)?(?:[eE][+-]?\d+)?)_*(f32|f64|[iu](?:8|16|32|64|size))?/.exec(src.slice(i, i + 80)); i += m[0].length;
      const t = m[1].replace(/_/g, ''), hex = /^0[xbo]/.test(t), fl = !hex && (/[.eE]/.test(t) || /^f/.test(m[2] || '')); push('num', Number(t), s, { float: fl, suffix: m[2] }); continue;
    }
    if (c === '"') { i++; let v = ''; while (src[i] !== '"') { if (i >= src.length) err('Texte non fermé : il manque un guillemet.', { line, col: s - bol + 1 }); if (src[i] === '\\') { i++; if (src[i] === '\n') { while (/\s/.test(src[i])) i++; } else v += escape(); } else v += src[i++]; } i++; push('str', v, s); nl(s, i); continue; }
    if (c === "'") {
      if ((m = /^'([A-Za-z_]\w*)(?!')/.exec(src.slice(i, i + 40)))) { i += m[0].length; push('life', m[1], s); continue; }
      i++; let v; if (src[i] === '\\') { i++; v = escape(); } else { v = String.fromCodePoint(src.codePointAt(i)); i += v.length; } if (src[i] !== "'") err('Caractère non fermé.', { line }); i++; push('char', v, s); continue;
    }
    const p = PUNCT.find(x => src.startsWith(x, i)) || c; i += p.length; push('p', p, s);
  }
  out.push({ k: 'eof', v: 'la fin du fichier', line, col: i - bol + 1, at: i, end: i }); return out;
}

// ======================================================================= Analyse (arbre)
const BIN = [['||'], ['&&'], ['==', '!=', '<', '>', '<=', '>='], ['|'], ['^'], ['&'], ['<<', '>>'], ['+', '-'], ['*', '/', '%']];
const ASG = ['=', '+=', '-=', '*=', '/=', '%=', '^=', '&=', '|=', '<<=', '>>='];
class Parser {
  constructor(src) { this.src = src; this.t = lex(src); this.i = 0; }
  get cur() { return this.t[this.i]; }
  peek(n = 1) { return this.t[Math.min(this.i + n, this.t.length - 1)]; }
  is(v) { const c = this.cur; return (c.k === 'p' || c.k === 'id') && c.v === v; }
  eat(v) { if (this.is(v)) { this.i++; return true; } const c = this.cur; if (v.length === 1 && c.k === 'p' && c.v.length > 1 && c.v[0] === v && '<>&|'.includes(v)) { c.v = c.v.slice(1); c.at++; c.col++; return true; } return false; }
  want(v, why = '') { if (!this.eat(v)) err(`« ${v} » attendu${why ? ' ' + why : ''}, trouvé « ${this.cur.v} ».`, this.cur); }
  id(what = 'nom') { const c = this.cur; if (c.k !== 'id') err(`${what} attendu, trouvé « ${c.v} ».`, c); this.i++; return c.v; }
  at() { return { line: this.cur.line, col: this.cur.col }; }
  attrs() {
    const a = { derive: [] };
    while (this.is('#')) { this.i++; this.eat('!'); this.want('['); const n = this.cur.v; this.i++; let d = 1; while (d) { const c = this.cur; if (c.k === 'eof') err('Attribut #[…] non fermé.', c); if (c.v === '[' && c.k === 'p') d++; else if (c.v === ']' && c.k === 'p') d--; else if (n === 'derive' && c.k === 'id') a.derive.push(c.v); this.i++; } if (n !== 'derive') a[n] = true; }
    return a;
  }
  program() { const items = []; while (this.cur.k !== 'eof') { const a = this.attrs(); if (this.cur.k === 'eof') break; items.push(this.item(a)); } return items; }
  isItem() { const v = this.cur.k === 'id' && this.cur.v; return ['fn', 'struct', 'enum', 'impl', 'trait', 'const', 'static', 'use', 'pub', 'mod', 'type', 'ghost'].includes(v) && !(v === 'ghost' && this.peek().v !== '{') || this.is('#'); }
  item(a = { derive: [] }) {
    if (this.eat('pub')) { if (this.eat('(')) { while (!this.eat(')')) this.i++; } }
    const p = this.at();
    if (this.eat('use')) { while (!this.eat(';')) { if (this.cur.k === 'eof') err('« ; » attendu après use.', p); this.i++; } return { k: 'use', ...p }; }
    if (this.is('ghost')) { this.i++; this.clause(); return { k: 'use', ...p }; }
    if (this.eat('unsafe')) err('unsafe n\'est pas accepté dans les scripts du moteur.', p);
    if (this.eat('async')) err('async n\'est pas pris en charge dans les scripts du moteur : utilise un minuteur dans update().', p);
    if (this.is('const') && this.peek().v !== 'fn') { this.i++; return this.constant(p); }
    if (this.eat('static')) { if (this.is('mut')) err('static mut n\'existe pas en Rattle : garde cette valeur dans la struct du script.', p); return this.constant(p); }
    this.eat('const');
    if (this.is('fn')) return this.fn(a);
    if (this.eat('struct')) return this.struct(a, p);
    if (this.eat('enum')) return this.enum(a, p);
    if (this.eat('impl')) return this.impl(p);
    if (this.eat('trait')) return this.trait(p);
    if (this.eat('type')) { const name = this.id(); const g = this.generics(); this.want('='); const t = this.type(); this.want(';'); return { k: 'alias', name, g, t, ...p }; }
    if (this.is('mod')) err('Les modules ne sont pas pris en charge : mets tout dans le même script.', p);
    err(`Élément attendu (fn, struct, enum, impl, trait, const), trouvé « ${this.cur.v} ».`, this.cur);
  }
  constant(p) { const name = this.id(); this.want(':', 'après le nom de la constante'); const t = this.type(); this.want('='); const e = this.expr(); this.want(';'); return { k: 'const', name, t, e, ...p }; }
  generics() {
    const g = []; if (!this.eat('<')) return g;
    while (!this.eat('>')) { if (this.cur.k === 'life') this.i++; else { this.eat('const'); g.push(this.id()); } if (this.eat(':')) this.bounds(); this.eat(','); } return g;
  }
  bounds() { do { if (this.cur.k === 'life') this.i++; else { this.eat('?'); this.type(); } } while (this.eat('+')); }
  where() { if (!this.eat('where')) return; while (!this.is('{') && !this.is(';') && !this.is('requires') && !this.is('ensures')) { if (this.cur.k === 'life') this.i++; else this.type(); this.want(':'); this.bounds(); if (!this.eat(',')) break; } }
  /** Texte d'une clause { … } : il est en AnTT, on le garde tel quel. */
  clause() { const o = this.cur; this.want('{'); let d = 1; const a = o.end; while (d) { const c = this.cur; if (c.k === 'eof') err('Clause { … } non fermée.', o); if (c.k === 'p' && c.v === '{') d++; if (c.k === 'p' && c.v === '}') d--; this.i++; } return { text: this.src.slice(a, this.t[this.i - 1].at).trim(), line: o.line, col: o.col }; }
  clauses(c) { for (;;) { if (this.eat('requires')) c.requires.push(this.clause()); else if (this.eat('ensures')) c.ensures.push(this.clause()); else return c; } }
  fn(a) {
    const p = this.at(); this.want('fn'); const name = this.id('nom de fonction'), g = this.generics(); this.want('('); const params = []; let self = null;
    while (!this.eat(')')) {
      const q = this.at(); this.attrs();
      const b = this.i; let ref = this.eat('&'); if (ref && this.cur.k === 'life') this.i++; const mut = this.eat('mut');
      if (this.is('self') && !params.length) { this.i++; self = ref ? (mut ? 'mut' : 'ref') : 'own'; if (this.eat(':')) this.type(); }
      else { this.i = b; const pat = this.pattern(); this.want(':', 'après le paramètre'); params.push({ pat, t: this.type(), ...q }); }
      if (!this.eat(',') && !this.is(')')) err(`« , » ou « ) » attendu, trouvé « ${this.cur.v} ».`, this.cur);
    }
    const ret = this.eat('->') ? this.type() : { k: 'tuple', a: [] }, c = { requires: [], ensures: [] }; this.clauses(c); this.where(); this.clauses(c);
    const body = this.eat(';') ? null : this.block(); return { k: 'fn', name, g, params, self, ret, c, body, total: a.total || a.never_panics, ...p };
  }
  fields(close) {
    const f = []; const ghosts = [];
    while (!this.eat(close)) { this.attrs(); const p = this.at(); if (this.is('ghost')) { this.i++; const name = this.id(); this.want(':'); ghosts.push({ name, ...this.clause() }); } else { if (this.eat('pub') && this.eat('(')) while (!this.eat(')')) this.i++; this.eat('pin'); const name = this.id('nom du champ'); this.want(':', `après le champ « ${name} »`); f.push({ name, t: this.type(), ...p }); } if (!this.eat(',') && !this.is(close)) err(`« , » attendu entre les champs, trouvé « ${this.cur.v} ».`, this.cur); } return { f, ghosts };
  }
  tupleFields() { const f = []; while (!this.eat(')')) { this.attrs(); this.eat('pub'); f.push({ name: String(f.length), t: this.type() }); this.eat(','); } return f; }
  struct(a, p) {
    const name = this.id('nom de struct'), g = this.generics(); this.where(); let f = [], ghosts = [], tuple = false;
    if (this.eat('{')) ({ f, ghosts } = this.fields('}')); else if (this.eat('(')) { f = this.tupleFields(); tuple = true; this.want(';'); } else { this.want(';'); }
    return { k: 'struct', name, g, f, ghosts, tuple, derive: a.derive, ...p };
  }
  enum(a, p) {
    const name = this.id('nom d\'enum'), g = this.generics(); this.where(); this.want('{'); const v = [];
    while (!this.eat('}')) { const b = this.attrs(), q = this.at(), n = this.id('variante'); let f = [], tuple = true, named = false; if (this.eat('(')) f = this.tupleFields(); else if (this.eat('{')) { f = this.fields('}').f; tuple = false; named = true; } let disc = null; if (this.eat('=')) disc = this.expr(); v.push({ name: n, f, named, tuple, disc, def: b.default, ...q }); if (!this.eat(',') && !this.is('}')) err(`« , » attendu entre les variantes, trouvé « ${this.cur.v} ».`, this.cur); }
    return { k: 'enum', name, g, v, derive: a.derive, ...p };
  }
  impl(p) {
    const g = this.generics(); let t = this.type(), trait = null; if (this.eat('for')) { trait = t; t = this.type(); } if (this.eat('as')) this.id(); this.where(); this.want('{'); const items = [], types = {};
    while (!this.eat('}')) { const a = this.attrs(); if (this.eat('type')) { const n = this.id(); this.want('='); types[n] = this.type(); this.want(';'); } else if (this.is('ghost')) { this.i++; this.id(); this.want('='); this.clause(); this.want(';'); } else items.push(this.item(a)); } return { k: 'impl', g, t, trait, items, types, ...p };
  }
  trait(p) { const name = this.id(), g = this.generics(); if (this.eat(':')) this.bounds(); this.where(); this.want('{'); const items = []; while (!this.eat('}')) { const a = this.attrs(); if (this.eat('type')) { this.id(); if (this.eat(':')) this.bounds(); this.want(';'); } else if (this.is('ghost')) { while (!this.eat(';')) this.i++; } else items.push(this.item(a)); } return { k: 'trait', name, g, items, ...p }; }
  type() {
    const p = this.at();
    if (this.eat('&')) { if (this.cur.k === 'life') this.i++; this.eat('pin'); const mut = this.eat('mut'); return { k: 'ref', mut, t: this.type(), ...p }; }
    if (this.eat('(')) { const a = []; while (!this.eat(')')) { a.push(this.type()); if (!this.eat(',')) { this.want(')'); if (a.length === 1) return a[0]; break; } } return { k: 'tuple', a, ...p }; }
    if (this.eat('[')) { const t = this.type(); let n = null; if (this.eat(';')) n = this.expr(); this.want(']'); return { k: n ? 'array' : 'slice', t, n, ...p }; }
    if (this.eat('!')) return { k: 'never', ...p };
    if (this.eat('_')) return { k: 'infer', ...p };
    if (this.eat('dyn') || this.eat('impl')) { const t = this.type(); while (this.eat('+')) { if (this.cur.k === 'life') this.i++; else this.type(); } return t.k === 'fnt' ? t : { ...t, dyn: true }; }
    if (this.is('fn')) { this.i++; return this.fnType(p); }
    let name = this.id('type'); while (this.eat('::')) { if (this.is('<')) break; name = name === 'Self' ? 'Self::' + this.id() : this.id(); }
    if (/^Fn(Mut|Once)?$/.test(name)) return this.fnType(p);
    const a = []; if (this.eat('<')) { while (!this.eat('>')) { if (this.cur.k === 'life') this.i++; else if (this.cur.k === 'id' && this.peek().v === '=') { this.i += 2; a.push(this.type()); } else a.push(this.type()); if (!this.eat(',') && !this.is('>') && !(this.cur.k === 'p' && this.cur.v[0] === '>')) err(`« > » attendu, trouvé « ${this.cur.v} ».`, this.cur); } }
    return { k: 'path', name, a, ...p };
  }
  fnType(p) { this.want('('); const a = []; while (!this.eat(')')) { a.push(this.type()); this.eat(','); } return { k: 'fnt', a, r: this.eat('->') ? this.type() : { k: 'tuple', a: [] }, ...p }; }
  // ---------- Motifs
  pattern() { this.eat('|'); const p = this.at(), a = [this.pat1()]; while (this.is('|')) { this.i++; a.push(this.pat1()); } return a.length > 1 ? { k: 'or', a, ...p } : a[0]; }
  patLit() { const neg = this.eat('-'), c = this.cur; if (c.k === 'num' || c.k === 'str' || c.k === 'char') { this.i++; return { k: c.k, v: neg ? -c.v : c.v, float: c.float, suffix: c.suffix, line: c.line, col: c.col }; } if (c.v === 'true' || c.v === 'false') { this.i++; return { k: 'bool', v: c.v === 'true', line: c.line, col: c.col }; } return this.path(false); }
  pat1() {
    const p = this.at(), c = this.cur;
    if (this.eat('&')) { this.eat('mut'); return { k: 'deref', p: this.pat1(), ...p }; }
    if (this.eat('(')) { const a = []; while (!this.eat(')')) { a.push(this.pattern()); if (!this.eat(',')) { this.want(')'); if (a.length === 1 && a[0].k !== 'rest') return a[0]; break; } } return { k: 'tuple', a, ...p }; }
    if (this.eat('[')) { const a = []; while (!this.eat(']')) { a.push(this.pattern()); this.eat(','); } return { k: 'slice', a, ...p }; }
    if (this.eat('..')) return { k: 'rest', ...p };
    if (c.k === 'num' || c.k === 'str' || c.k === 'char' || c.v === '-' || c.v === 'true' || c.v === 'false') {
      const lo = this.patLit(); if (this.eat('..=')) return { k: 'range', lo, hi: this.patLit(), incl: true, ...p }; if (this.eat('..')) { const end = !['num', 'char'].includes(this.cur.k) && !this.is('-') && this.cur.k !== 'id'; return { k: 'range', lo, hi: end || this.is('if') ? null : this.patLit(), ...p }; } return { k: 'lit', e: lo, ...p };
    }
    if (this.eat('..=')) return { k: 'range', lo: null, hi: this.patLit(), incl: true, ...p };
    if (c.k !== 'id') err(`Motif attendu, trouvé « ${c.v} ».`, c);
    if (this.eat('_')) return { k: 'any', ...p };
    const ref = this.eat('ref'), mut = this.eat('mut');
    if (!ref && !mut && (/^[A-Z]/.test(c.v) || this.peek().v === '::')) {
      const path = this.path(false);
      if (this.eat('(')) { const a = []; while (!this.eat(')')) { a.push(this.pattern()); if (!this.eat(',') && !this.is(')')) err(`« ) » attendu, trouvé « ${this.cur.v} ».`, this.cur); } return { k: 'ts', path, a, ...p }; }
      if (this.eat('{')) { const f = []; let rest = false; while (!this.eat('}')) { if (this.eat('..')) { rest = true; continue; } const q = this.at(); const r = this.eat('ref'), m = this.eat('mut'); const n = this.cur.k === 'num' ? String(this.t[this.i++].v) : this.id(); f.push({ name: n, p: this.eat(':') ? this.pattern() : { k: 'bind', name: n, mut: r ? false : m, ref: r ? (m ? 'mut' : 'ref') : null, ...q } }); this.eat(','); } return { k: 'st', path, f, rest, ...p }; }
      if (this.eat('..=')) return { k: 'range', lo: path, hi: this.patLit(), incl: true, ...p };
      return { k: 'cst', path, ...p };
    }
    const name = this.id(); let sub = null; if (this.eat('@')) sub = this.pat1(); return { k: 'bind', name, mut: ref ? false : mut, ref: ref ? (mut ? 'mut' : 'ref') : null, sub, ...p };
  }
  // ---------- Instructions et expressions
  block() {
    const p = this.at(); this.want('{'); const s = []; let tail = null; this.ns = (this.ns || 0); const keep = this.noStruct; this.noStruct = false;
    while (!this.eat('}')) {
      if (this.cur.k === 'eof') err('Il manque une accolade « } » : ce bloc n\'est pas fermé.', p);
      if (this.eat(';')) continue;
      if (this.isItem() && !(this.is('#') && false)) { const a = this.attrs(); if (this.isItem()) { s.push(this.item(a)); continue; } }
      const q = this.at();
      if (this.eat('let')) { const pat = this.pattern(), t = this.eat(':') ? this.type() : null; let e = null, els = null; if (this.eat('=')) { e = this.expr(); if (this.eat('else')) els = this.block(); } this.want(';', 'à la fin de let'); s.push({ k: 'let', pat, t, e, els, ...q }); continue; }
      const e = this.expr(true);
      if (this.eat(';')) { s.push({ k: 'semi', e, ...q }); continue; }
      if (this.is('}')) { tail = e; continue; }
      if (['if', 'match', 'while', 'loop', 'for', 'block', 'iflet'].includes(e.k) || (e.k === 'mac' && e.brace)) { s.push({ k: 'semi', e, stmt: true, ...q }); continue; }
      err(`« ; » attendu avant « ${this.cur.v} ».`, this.cur);
    }
    this.noStruct = keep; return { k: 'block', s, tail, ...p };
  }
  expr(stmt = false) {
    const p = this.at();
    if (stmt && this.blockLike()) { const e = this.primary(); if (this.is('.') || this.is('?')) return this.assign(this.binary(0, this.postfix(e)), p); return e; }
    return this.assign(this.range(), p);
  }
  assign(l, p) { const c = this.cur; if (c.k === 'p' && ASG.includes(c.v)) { this.i++; return { k: 'asg', op: c.v, l, r: this.expr(), ...p }; } return l; }
  blockLike() { const c = this.cur; return c.k === 'p' ? c.v === '{' : c.k === 'life' ? true : c.k === 'id' && ['if', 'match', 'while', 'loop', 'for', 'unsafe'].includes(c.v); }
  endsRange() { const c = this.cur; return c.k === 'eof' || (c.k === 'p' && [')', ']', '}', ',', ';', '=>'].includes(c.v)) || (this.noStruct && c.v === '{'); }
  range() {
    const p = this.at(); let lo = null; if (!this.is('..') && !this.is('..=')) lo = this.binary(0);
    if (this.is('..') || this.is('..=')) { const incl = this.cur.v === '..='; this.i++; const hi = this.endsRange() ? null : this.binary(0); return { k: 'range', lo, hi, incl, ...p }; } return lo;
  }
  binary(l, left) {
    if (l >= BIN.length) return left || this.cast(); const p = this.at(); let a = this.binary(l + 1, left);
    for (;;) { const c = this.cur; if (c.k !== 'p' || !BIN[l].includes(c.v)) return a; this.i++; const b = this.binary(l + 1); a = { k: 'bin', op: c.v, a, b, line: c.line, col: p.col }; if (l === 2 && BIN[2].includes(this.cur.v) && this.cur.k === 'p') err('Les comparaisons ne s\'enchaînent pas : écris a < b && b < c.', this.cur); }
  }
  cast() { let e = this.unary(); while (this.is('as')) { const p = this.at(); this.i++; e = { k: 'as', e, ty: this.type(), ...p }; } return e; }
  unary() {
    const p = this.at();
    if (this.eat('-')) return { k: 'un', op: '-', e: this.unary(), ...p }; if (this.is('!')) { this.i++; return { k: 'un', op: '!', e: this.unary(), ...p }; } if (this.is('*')) { this.i++; return { k: 'deref', e: this.unary(), ...p }; }
    if (this.is('&') || this.is('&&')) { this.eat('&'); const mut = this.eat('mut'); return { k: 'ref', mut, e: this.unary(), ...p }; }
    return this.postfix(this.primary());
  }
  args(close) { const a = [], k = this.noStruct; this.noStruct = false; while (!this.eat(close)) { a.push(this.expr()); if (!this.eat(',') && !this.is(close)) err(`« , » ou « ${close} » attendu, trouvé « ${this.cur.v} ».`, this.cur); } this.noStruct = k; return a; }
  postfix(e) {
    for (;;) {
      const p = this.at();
      if (this.eat('?')) { e = { k: 'try', e, ...p }; continue; }
      if (this.cur.k === 'p' && this.cur.v === '(') { this.i++; e = { k: 'call', f: e, a: this.args(')'), ...p }; continue; }
      if (this.cur.k === 'p' && this.cur.v === '[') { this.i++; const k = this.noStruct; this.noStruct = false; const i = this.expr(); this.noStruct = k; this.want(']'); e = { k: 'idx', e, i, ...p }; continue; }
      if (this.eat('.')) {
        const c = this.cur;
        if (c.k === 'num') { this.i++; const s = this.src.slice(c.at, c.end).split('.'); for (const n of s) e = { k: 'fld', e, n, ...p }; continue; }
        const n = this.id('champ ou méthode'); if (n === 'await') err('.await n\'est pas pris en charge dans les scripts du moteur.', c); let tf = null;
        if (this.is('::')) { this.i++; this.want('<'); tf = []; while (!this.eat('>')) { tf.push(this.type()); this.eat(','); } }
        if (this.eat('(')) e = { k: 'mcall', e, n, tf, a: this.args(')'), line: c.line, col: c.col }; else e = { k: 'fld', e, n, line: c.line, col: c.col }; continue;
      }
      return e;
    }
  }
  path() { const p = this.at(), s = []; let tf = null; if (this.eat('<')) { const t = this.type(); if (this.eat('as')) this.type(); this.want('>'); s.push(t.name); } else s.push(this.id()); while (this.is('::')) { this.i++; if (this.eat('<')) { tf = []; while (!this.eat('>')) { tf.push(this.type()); this.eat(','); } continue; } s.push(this.id()); } return { k: 'path', s, tf, ...p }; }
  cond() { const k = this.noStruct; this.noStruct = true; const e = this.condAnd(); this.noStruct = k; return e; }
  condAnd() {
    const p = this.at(), parts = []; let any = false;
    do { if (this.eat('let')) { any = true; const pat = this.pattern(); this.want('='); parts.push({ k: 'letc', pat, e: this.binary(2), ...p }); } else parts.push(this.binary(any || this.peekLet() ? 2 : 0)); } while (this.eat('&&'));
    return parts.length === 1 && !any ? parts[0] : { k: 'conds', a: parts, ...p };
  }
  peekLet() { let d = 0; for (let j = this.i; j < this.t.length; j++) { const c = this.t[j]; if (c.k === 'p' && '([{'.includes(c.v)) { if (c.v === '{' && !d) return false; d++; } else if (c.k === 'p' && ')]}'.includes(c.v)) d--; else if (!d && c.k === 'id' && c.v === 'let') return true; else if (c.k === 'eof' || c.v === ';') return false; } return false; }
  macro(name, p) {
    const o = this.cur.v, close = { '(': ')', '[': ']', '{': '}' }[o]; if (!close) err(`« ( » attendu après ${name}!`, this.cur);
    if (name === 'prove') { const c = this.clause(); return { k: 'mac', name, clause: c, a: [], brace: true, ...p }; }
    this.i++;
    if (name === 'matches') { const e = this.expr(); this.want(','); const pat = this.pattern(); const g = this.eat('if') ? this.expr() : null; this.eat(','); this.want(')'); return { k: 'mac', name, e, pat, g, a: [], ...p }; }
    if (name === 'vec') { if (this.eat(close)) return { k: 'arr', a: [], vec: true, ...p }; const f = this.expr(); if (this.eat(';')) { const n = this.expr(); this.want(close); return { k: 'rep', e: f, n, ...p }; } const a = [f]; while (this.eat(',')) { if (this.is(close)) break; a.push(this.expr()); } this.want(close); return { k: 'arr', a, vec: true, ...p }; }
    const a = [], named = {}; while (!this.eat(close)) { if (this.cur.k === 'id' && this.peek().v === '=' && this.peek().k === 'p') { const n = this.id(); this.i++; named[n] = this.expr(); } else a.push(this.expr()); if (!this.eat(',') && !this.is(close)) err(`« , » attendu, trouvé « ${this.cur.v} ».`, this.cur); }
    return { k: 'mac', name, a, named, brace: o === '{', ...p };
  }
  primary() {
    const c = this.cur, p = this.at();
    if (c.k === 'num' || c.k === 'str' || c.k === 'char') { this.i++; return { k: c.k, v: c.v, float: c.float, suffix: c.suffix, ...p }; }
    if (c.k === 'life') { const l = c.v; this.i++; this.want(':'); const e = this.primary(); e.label = l; return e; }
    if (this.eat('(')) { const k = this.noStruct; this.noStruct = false; const a = []; while (!this.eat(')')) { a.push(this.expr()); if (!this.eat(',')) { this.want(')'); if (a.length === 1) { this.noStruct = k; return { k: 'par', e: a[0], ...p }; } break; } } this.noStruct = k; return { k: 'tup', a, ...p }; }
    if (this.eat('[')) { const k = this.noStruct; this.noStruct = false; let r; if (this.eat(']')) r = { k: 'arr', a: [], ...p }; else { const f = this.expr(); if (this.eat(';')) { const n = this.expr(); this.want(']'); r = { k: 'rep', e: f, n, arr: true, ...p }; } else { const a = [f]; while (this.eat(',')) { if (this.is(']')) break; a.push(this.expr()); } this.want(']'); r = { k: 'arr', a, ...p }; } } this.noStruct = k; return r; }
    if (c.v === '{' && c.k === 'p') return this.block();
    if (this.is('|') || this.is('||') || this.is('move')) return this.closure(p);
    if (c.k !== 'id') err(`Expression attendue, trouvé « ${c.v} ».`, c);
    switch (c.v) {
      case 'true': case 'false': this.i++; return { k: 'bool', v: c.v === 'true', ...p };
      case 'if': { this.i++; const q = this.cond(), a = this.block(); let b = null; if (this.eat('else')) b = this.is('if') ? this.primary() : this.block(); return { k: 'if', c: q, a, b, ...p }; }
      case 'match': { this.i++; const k = this.noStruct; this.noStruct = true; const e = this.expr(); this.noStruct = false; this.want('{'); const arms = []; while (!this.eat('}')) { this.attrs(); const q = this.at(), pat = this.pattern(), g = this.eat('if') ? this.condAnd() : null; this.want('=>', 'après le motif'); const body = this.expr(true); arms.push({ pat, g, body, ...q }); if (!this.eat(',') && !this.is('}') && body.k !== 'block' && !['if', 'match', 'loop', 'while', 'for'].includes(body.k)) err(`« , » attendu entre les cas de match, trouvé « ${this.cur.v} ».`, this.cur); } this.noStruct = k; return { k: 'match', e, arms, ...p }; }
      case 'while': { this.i++; const q = this.cond(); return { k: 'while', c: q, b: this.block(), ...p }; }
      case 'loop': this.i++; return { k: 'loop', b: this.block(), ...p };
      case 'for': { this.i++; const pat = this.pattern(); this.want('in'); const k = this.noStruct; this.noStruct = true; const e = this.expr(); this.noStruct = k; return { k: 'for', pat, e, b: this.block(), ...p }; }
      case 'return': this.i++; return { k: 'ret', e: this.endsRange() ? null : this.expr(), ...p };
      case 'break': { this.i++; const l = this.cur.k === 'life' ? this.t[this.i++].v : null; return { k: 'break', l, e: this.endsRange() ? null : this.expr(), ...p }; }
      case 'continue': { this.i++; const l = this.cur.k === 'life' ? this.t[this.i++].v : null; return { k: 'cont', l, ...p }; }
      case 'unsafe': err('unsafe n\'est pas accepté dans les scripts du moteur.', c);
    }
    const path = this.path();
    if (this.is('!') && this.peek().k === 'p' && '([{'.includes(this.peek().v) && path.s.length === 1) { this.i++; return this.macro(path.s[0], p); }
    if (this.is('{') && !this.noStruct && /^[A-Z]/.test(path.s[path.s.length - 1])) {
      this.i++; const f = []; let base = null; while (!this.eat('}')) { if (this.eat('..')) { base = this.expr(); this.want('}'); break; } const q = this.at(), n = this.cur.k === 'num' ? String(this.t[this.i++].v) : this.id('champ'); f.push({ name: n, e: this.eat(':') ? this.expr() : { k: 'path', s: [n], ...q }, ...q }); if (!this.eat(',') && !this.is('}')) err(`« , » attendu entre les champs, trouvé « ${this.cur.v} ».`, this.cur); } return { k: 'slit', path, f, base, ...p };
    }
    return path;
  }
  closure(p) {
    this.eat('move'); const a = []; if (this.is('||')) this.i++; else { this.want('|'); while (!this.eat('|')) { const pat = this.pat1(); a.push({ pat, t: this.eat(':') ? this.type() : null }); this.eat(','); } }
    const r = this.eat('->') ? this.type() : null; return { k: 'clo', a, r, b: r ? this.block() : this.expr(), ...p };
  }
}

// ======================================================================= Types
const T = (k, o) => ({ k, ...o });
const INT = n => T('int', { n }), F32 = T('float', { n: 'f32' }), BOOL = T('bool'), STR = T('str'), CHAR = T('char'), UNIT = T('tuple', { a: [] }), ANY = T('any'), NEVER = T('never'), USIZE = INT('usize'), I32 = INT('i32');
const VEC = t => T('vec', { t }), OPT = t => T('adt', { n: 'Option', a: [t] }), RES = (t, e) => T('adt', { n: 'Result', a: [t, e] }), IT = t => T('iter', { t }), FN = (a, r) => T('fn', { a, r }), MREF = t => T('mref', { t }), MAP = (a, b) => T('map', { a, b }), SET = t => T('set', { t }), ADT = (n, a = []) => T('adt', { n, a });
const V3 = ADT('Vec3'), OBJ = ADT('Object');
const fresh = lit => T('var', { to: null, lit });
const R = t => { while (t.k === 'var' && t.to) t = t.to; return t; };
const isVar = t => R(t).k === 'var';
/** Une valeur simple est copiée par JavaScript ; les autres sont partagées par référence. */
const scalar = t => { t = R(t); return ['int', 'float', 'bool', 'str', 'char'].includes(t.k) || (t.k === 'var' && !!t.lit); };
function tname(t) {
  t = R(t); const L = a => a.map(tname).join(', ');
  switch (t.k) { case 'int': case 'float': return t.n; case 'str': return 'String'; case 'var': return t.lit === 'int' ? 'entier' : t.lit === 'float' ? 'nombre à virgule' : '_'; case 'vec': return `Vec<${tname(t.t)}>`; case 'tuple': return `(${L(t.a)})`; case 'adt': return t.n + (t.a.length ? `<${L(t.a)}>` : ''); case 'mref': return '&mut ' + tname(t.t); case 'map': return `HashMap<${L([t.a, t.b])}>`; case 'set': return `HashSet<${tname(t.t)}>`; case 'iter': return `Iterator<${tname(t.t)}>`; case 'range': return 'Range'; case 'fn': return `fn(${L(t.a)}) -> ${tname(t.r)}`; case 'never': return '!'; case 'any': return '_'; default: return t.k; }
}
function unify(a, b) {
  a = R(a); b = R(b); if (a === b) return true;
  if (a.k === 'any' || b.k === 'any' || a.k === 'never' || b.k === 'never') return true;
  if (b.k === 'var' && a.k !== 'var') [a, b] = [b, a];
  if (a.k === 'var') {
    if (b.k === 'var') { if (a.lit && b.lit && a.lit !== b.lit) return false; if (a.lit && !b.lit) b.to = a; else a.to = b; return true; }
    if (a.lit && a.lit !== b.k) return b.k === 'mref' ? unify(a, b.t) && false : false; a.to = b; return true;
  }
  if (a.k === 'mref' || b.k === 'mref') { const x = a.k === 'mref' ? a.t : a, y = b.k === 'mref' ? b.t : b; if (a.k !== b.k && (scalar(x) || scalar(y))) return false; return unify(x, y); }
  if (a.k !== b.k) return (a.k === 'range' && b.k === 'iter') ? unify(a.t, b.t) : (b.k === 'range' && a.k === 'iter') ? unify(a.t, b.t) : false;
  switch (a.k) { case 'int': case 'float': return a.n === b.n; case 'vec': case 'set': case 'iter': case 'range': return unify(a.t, b.t); case 'map': return unify(a.a, b.a) && unify(a.b, b.b); case 'tuple': return a.a.length === b.a.length && a.a.every((x, i) => unify(x, b.a[i])); case 'adt': return a.n === b.n && a.a.every((x, i) => !b.a[i] || unify(x, b.a[i])); case 'fn': return a.a.length === b.a.length && a.a.every((x, i) => unify(x, b.a[i])) && unify(a.r, b.r); default: return true; }
}
const subst = (t, m) => { t = R(t); if (t.k === 'any' && t.p && m[t.p]) return m[t.p]; switch (t.k) { case 'vec': case 'set': case 'iter': case 'range': case 'mref': return { ...t, t: subst(t.t, m) }; case 'map': return { ...t, a: subst(t.a, m), b: subst(t.b, m) }; case 'tuple': case 'adt': return t.a.length ? { ...t, a: t.a.map(x => subst(x, m)) } : t; case 'fn': return { ...t, a: t.a.map(x => subst(x, m)), r: subst(t.r, m) }; default: return t; } };

// ---------- Bibliothèque : « signature => JavaScript ». # est l'objet, $0 $1 les arguments, @ une place modifiable.
const NUM = {
  abs: 'S|Math.abs(#)', min: 'S,S|Math.min(#,$0)', max: 'S,S|Math.max(#,$0)', clamp: 'S,S,S|$.clamp(#,$0,$1)', to_string: 'str|$.disp(#)', signum: 'S|Math.sign(#)', clone: 'S|#', to_owned: 'S|#'
};
const FLOAT = { ...NUM, signum: 'S|(#<0?-1:1)', sqrt: 'S|Math.sqrt(#)', sin: 'S|Math.sin(#)', cos: 'S|Math.cos(#)', tan: 'S|Math.tan(#)', asin: 'S|Math.asin(#)', acos: 'S|Math.acos(#)', atan: 'S|Math.atan(#)', atan2: 'S,S|Math.atan2(#,$0)', exp: 'S|Math.exp(#)', ln: 'S|Math.log(#)', log10: 'S|Math.log10(#)', log2: 'S|Math.log2(#)', floor: 'S|Math.floor(#)', ceil: 'S|Math.ceil(#)', round: 'S|$.round(#)', trunc: 'S|Math.trunc(#)', fract: 'S|(#%1)', powf: 'S,S|Math.pow(#,$0)', powi: 'S,i32|Math.pow(#,$0)', hypot: 'S,S|Math.hypot(#,$0)', mul_add: 'S,S,S|(#*$0+$1)', rem_euclid: 'S,S|$.mod(#,$0)', to_radians: 'S|(#*Math.PI/180)', to_degrees: 'S|(#*180/Math.PI)', is_nan: 'bool|Number.isNaN(#)', is_finite: 'bool|Number.isFinite(#)', recip: 'S|(1/#)', total_cmp: 'Ordering,S|$.cmp(#,$0)', partial_cmp: 'Option<Ordering>,S|$.some($.cmp(#,$0))' };
const INTM = { ...NUM, pow: 'S,u32|$.int(Math.pow(#,$0),%)', rem_euclid: 'S,S|$.mod(#,$0)', div_euclid: 'S,S|Math.floor(#/$0)', abs_diff: 'S,S|Math.abs(#-$0)', is_power_of_two: 'bool|(Math.log2(#)%1===0)', cmp: 'Ordering,S|$.cmp(#,$0)', partial_cmp: 'Option<Ordering>,S|$.some($.cmp(#,$0))', count_ones: 'u32|$.ones(#)' };
for (const [n, o] of [['add', '+'], ['sub', '-'], ['mul', '*']]) { INTM['wrapping_' + n] = `S,S|$.wrap(BigInt(#)${o}BigInt($0),%)`; INTM['saturating_' + n] = `S,S|$.sat(#${o}$0,%)`; INTM['checked_' + n] = `Option<S>,S|$.chk(#${o}$0,%)`; }
INTM.checked_div = 'Option<S>,S|($0===0?$.none():$.chk(Math.trunc(#/$0),%))';
const STRM = {
  len: 'usize|$.blen(#)', is_empty: 'bool|(#.length===0)', to_string: 'str|#', to_owned: 'str|#', clone: 'str|#', into: 'str|#', as_str: 'str|#', to_uppercase: 'str|#.toUpperCase()', to_lowercase: 'str|#.toLowerCase()', trim: 'str|#.trim()', trim_start: 'str|#.trimStart()', trim_end: 'str|#.trimEnd()',
  contains: 'bool,P|$.has(#,$0)', starts_with: 'bool,P|$.starts(#,$0)', ends_with: 'bool,str|#.endsWith($0)', replace: 'str,str,str|#.split($0).join($1)', repeat: 'str,usize|#.repeat($0)', find: 'Option<usize>,P|$.sfind(#,$0)', split: 'iter<str>,P|$.split(#,$0)', split_whitespace: 'iter<str>|$.it(#.split(/\\s+/).filter(Boolean))', lines: 'iter<str>|$.it(#.split(/\\r?\\n/))', chars: 'iter<char>|$.it([...#])', char_indices: 'iter<(usize,char)>|$.cidx(#)', push_str: '()!,str|@=@+$0', push: '()!,char|@=@+$0', clear: '()!|@=""', pop: 'Option<char>!|$.spop(@r)', insert: '()!,usize,char|@=@.slice(0,$0)+$1+@.slice($0)', split_once: 'Option<(str,str)>,P|$.once(#,$0)', strip_prefix: 'Option<str>,str|$.strip(#,$0)', cmp: 'Ordering,str|$.cmp(#,$0)', parse: '', truncate: '()!,usize|@=@.slice(0,$0)', eq_ignore_ascii_case: 'bool,str|(#.toLowerCase()===$0.toLowerCase())', bytes: 'iter<u8>|$.it([...$.bytes(#)])'
};
const CHARM = { is_alphabetic: 'bool|/\\p{L}/u.test(#)', is_numeric: 'bool|/\\p{N}/u.test(#)', is_ascii_digit: 'bool|/[0-9]/.test(#)', is_alphanumeric: 'bool|/[\\p{L}\\p{N}]/u.test(#)', is_whitespace: 'bool|/\\s/.test(#)', is_uppercase: 'bool|/\\p{Lu}/u.test(#)', is_lowercase: 'bool|/\\p{Ll}/u.test(#)', to_ascii_uppercase: 'char|#.toUpperCase()', to_ascii_lowercase: 'char|#.toLowerCase()', to_uppercase: 'iter<char>|$.it([...#.toUpperCase()])', to_lowercase: 'iter<char>|$.it([...#.toLowerCase()])', to_digit: 'Option<u32>,u32|$.digit(#,$0)', to_string: 'str|#', clone: 'char|#' };
const VECM = {
  len: 'usize|#.length', is_empty: 'bool|(#.length===0)', push: '(),E|#.push($0)', pop: 'Option<E>|$.pop(#)', clear: '()|(#.length=0)', insert: '(),usize,E|$.ins(#,$0,$1)', remove: 'E,usize|$.rem(#,$0)', swap_remove: 'E,usize|$.srem(#,$0)', truncate: '(),usize|$.trunc(#,$0)', extend: '(),iter<E>|#.push(...$.it($0))', extend_from_slice: '(),vec<E>|#.push(...$.clone($0))', append: '(),mut<vec<E>>|$.append(#,$0)', first: 'Option<E>|$.get(#,0)', last: 'Option<E>|$.get(#,#.length-1)', get: 'Option<E>,usize|$.get(#,$0)', get_mut: 'Option<M>,usize|$.getm(#,$0)', first_mut: 'Option<M>|$.getm(#,0)', last_mut: 'Option<M>|$.getm(#,#.length-1)',
  iter: 'iter<E>|$.it(#)', iter_mut: 'iter<M>|$.itm(#)', into_iter: 'iter<E>|$.it(#)', drain: 'iter<E>,range|$.drain(#,$0)', contains: 'bool,E|$.incl(#,$0)', reverse: '()|#.reverse()', sort: '()|#.sort($.cmpn)', sort_unstable: '()|#.sort($.cmpn)', sort_by: '(),fn(E,E)->Ordering|#.sort((a,b)=>$.ord($0(a,b)))', sort_by_key: '(),fn(E)->_|#.sort((a,b)=>$.cmpn($0(a),$0(b)))', dedup: '()|$.dedup(#)', retain: '(),fn(E)->bool|$.retain(#,$0)', swap: '(),usize,usize|$.vswap(#,$0,$1)', join: 'str,str|#.join($0)', concat: 'str|#.join("")', clone: 'S|$.clone(#)', to_vec: 'vec<E>|$.clone(#)', fill: '(),E|#.fill($0)', windows: 'iter<vec<E>>,usize|$.windows(#,$0)', chunks: 'iter<vec<E>>,usize|$.chunks(#,$0)', as_slice: 'S|#', rotate_left: '(),usize|#.push(...#.splice(0,$0))', split_off: 'vec<E>,usize|#.splice($0)', push_back: '(),E|#.push($0)', push_front: '(),E|#.unshift($0)', pop_back: 'Option<E>|$.pop(#)', pop_front: 'Option<E>|$.shift(#)', front: 'Option<E>|$.get(#,0)', back: 'Option<E>|$.get(#,#.length-1)', resize: '(),usize,E|$.resize(#,$0,$1)', binary_search: 'Result<usize,usize>,E|$.bsearch(#,$0)'
};
const ITM = {
  map: 'iter<A>,fn(E)->A|#.map($0)', filter: 'iter<E>,fn(E)->bool|#.filter($0)', filter_map: 'iter<A>,fn(E)->Option<A>|#.filterMap($0)', flat_map: 'iter<A>,fn(E)->iter<A>|#.flatMap($0)', enumerate: 'iter<(usize,E)>|#.enumerate()', zip: 'iter<(E,A)>,iter<A>|#.zip($0)', chain: 'iter<E>,iter<E>|#.chain($0)', rev: 'iter<E>|#.rev()', take: 'iter<E>,usize|#.take($0)', skip: 'iter<E>,usize|#.skip($0)', step_by: 'iter<E>,usize|#.step($0)', take_while: 'iter<E>,fn(E)->bool|#.takeWhile($0)', skip_while: 'iter<E>,fn(E)->bool|#.skipWhile($0)', cloned: 'iter<E>|#.map($.clone)', copied: 'iter<E>|#.map($.clone)', cycle: 'iter<E>|#.cycle()', peekable: 'iter<E>|#', peek: 'Option<E>|#.peek()', inspect: 'iter<E>,fn(E)->()|#.inspect($0)', iter: 'iter<E>|#', into_iter: 'iter<E>|#', by_ref: 'iter<E>|#',
  next: 'Option<E>|#.nextOpt()', count: 'usize|#.count()', last: 'Option<E>|#.lastOpt()', nth: 'Option<E>,usize|#.nth($0)', sum: 'E|#.sum()', product: 'E|#.product()', min: 'Option<E>|#.best(-1)', max: 'Option<E>|#.best(1)', min_by: 'Option<E>,fn(E,E)->Ordering|#.by(-1,$0)', max_by: 'Option<E>,fn(E,E)->Ordering|#.by(1,$0)', min_by_key: 'Option<E>,fn(E)->_|#.key(-1,$0)', max_by_key: 'Option<E>,fn(E)->_|#.key(1,$0)', any: 'bool,fn(E)->bool|#.any($0)', all: 'bool,fn(E)->bool|#.all($0)', find: 'Option<E>,fn(E)->bool|#.find($0)', find_map: 'Option<A>,fn(E)->Option<A>|#.filterMap($0).nextOpt()', position: 'Option<usize>,fn(E)->bool|#.position($0)', fold: 'A,A,fn(A,E)->A|#.fold($0,$1)', for_each: '(),fn(E)->()|#.each($0)', collect: '', partition: '(vec<E>,vec<E>),fn(E)->bool|#.partition($0)', clone: 'iter<E>|#.fork()'
};
const OPTM = {
  is_some: 'bool|(#.$==="Some")', is_none: 'bool|(#.$==="None")', is_some_and: 'bool,fn(E)->bool|(#.$==="Some"&&$0(#[0]))', unwrap: 'E|$.unwrap(#)', expect: 'E,str|$.unwrap(#,$0)', unwrap_or: 'E,E|(#.$==="Some"?#[0]:$0)', unwrap_or_else: 'E,fn()->E|(#.$==="Some"?#[0]:$0())', unwrap_or_default: '', map: 'Option<A>,fn(E)->A|$.omap(#,$0)', map_or: 'A,A,fn(E)->A|(#.$==="Some"?$1(#[0]):$0)', and_then: 'Option<A>,fn(E)->Option<A>|(#.$==="Some"?$0(#[0]):$.none())', or: 'Option<E>,Option<E>|(#.$==="Some"?#:$0)', or_else: 'Option<E>,fn()->Option<E>|(#.$==="Some"?#:$0())', filter: 'Option<E>,fn(E)->bool|(#.$==="Some"&&$0(#[0])?#:$.none())', ok_or: 'Result<E,A>,A|$.okor(#,$0)', as_ref: 'Option<E>|#', as_deref: 'Option<E>|#', as_mut: 'Option<M>|$.asmut(#)', take: 'Option<E>|$.take(#)', replace: 'Option<E>,E|$.replace(#,$.some($0))', insert: 'M,E|$.oins(#,$0)', get_or_insert_with: 'M,fn()->E|$.ogi(#,$0)', get_or_insert: 'M,E|$.ogi(#,()=>$0)', clone: 'S|$.clone(#)', cloned: 'S|$.clone(#)', copied: 'S|$.clone(#)', iter: 'iter<E>|$.it(#.$==="Some"?[#[0]]:[])', zip: 'Option<(E,A)>,Option<A>|$.ozip(#,$0)'
};
const RESM = { is_ok: 'bool|(#.$==="Ok")', is_err: 'bool|(#.$==="Err")', unwrap: 'E|$.unwrap(#)', expect: 'E,str|$.unwrap(#,$0)', unwrap_err: 'F|#[0]', unwrap_or: 'E,E|(#.$==="Ok"?#[0]:$0)', unwrap_or_else: 'E,fn(F)->E|(#.$==="Ok"?#[0]:$0(#[0]))', unwrap_or_default: '', ok: 'Option<E>|(#.$==="Ok"?$.some(#[0]):$.none())', err: 'Option<F>|(#.$==="Err"?$.some(#[0]):$.none())', map: 'Result<A,F>,fn(E)->A|(#.$==="Ok"?$.ok($0(#[0])):#)', map_err: 'Result<E,A>,fn(F)->A|(#.$==="Err"?$.er($0(#[0])):#)', and_then: 'Result<A,F>,fn(E)->Result<A,F>|(#.$==="Ok"?$0(#[0]):#)', clone: 'S|$.clone(#)' };
const MAPM = { len: 'usize|#.size', is_empty: 'bool|(#.size===0)', insert: 'Option<V>,K,V|#.put($0,$1)', get: 'Option<V>,K|#.get($0)', get_mut: 'Option<N>,K|#.getm($0)', contains_key: 'bool,K|#.has($0)', remove: 'Option<V>,K|#.del($0)', clear: '()|#.clear()', keys: 'iter<K>|$.it(#.keys())', values: 'iter<V>|$.it(#.values())', values_mut: 'iter<N>|$.it(#.valuesm())', iter: 'iter<(K,V)>|$.it(#.pairs())', iter_mut: 'iter<(K,N)>|$.it(#.pairsm())', into_iter: 'iter<(K,V)>|$.it(#.pairs())', entry: 'Entry<K,V>,K|#.entry($0)', clone: 'S|$.clone(#)', retain: '(),fn(K,N)->bool|#.retain($0)' };
const ENTM = { or_insert: 'N,V|#.ins(()=>$0)', or_insert_with: 'N,fn()->V|#.ins($0)', or_default: '', and_modify: 'S,fn(N)->()|#.mod($0)' };
const SETM = { len: 'usize|#.size', is_empty: 'bool|(#.size===0)', insert: 'bool,E|#.add($0)', contains: 'bool,E|#.has($0)', remove: 'bool,E|#.rm($0)', clear: '()|#.clear()', iter: 'iter<E>|$.it(#.keys())', into_iter: 'iter<E>|$.it(#.keys())', clone: 'S|$.clone(#)' };
const V3M = { length: 'f32|Math.hypot(#.x,#.y,#.z)', normalize: 'Vec3|$.v3n(#)', dot: 'f32,Vec3|(#.x*$0.x+#.y*$0.y+#.z*$0.z)', cross: 'Vec3,Vec3|$.v3x(#,$0)', distance: 'f32,Vec3|Math.hypot(#.x-$0.x,#.y-$0.y,#.z-$0.z)', lerp: 'Vec3,Vec3,f32|$.v3l(#,$0,$1)', clone: 'Vec3|$.clone(#)' };
/** L'objet du script (2D ou 3D) et les autres objets de la scène. */
const OBJM = {
  drive: 'bool,f32,f32,f32,bool|!!#.drive($0,$1,$2,$3)', vehicle_speed: 'f32|#.vehicleSpeed',
  ragdoll: 'bool,f32,f32,f32|!!#.ragdoll($0,$1,$2)', stand_up: '(),f32|#.standUp($0)',
  fade_animation: 'bool,str,f32|!!#.fadeAnimation($0,$1)', blend_animation: 'bool,str,str,f32,f32|!!#.blendAnimation($0,$1,$2,$3)',
  animation_state: 'bool,f32,bool,str,str,str,str|!!#.animationState($0,$1,$2,$3,$4,$5)',
  name: 'str|#.name', go_to: '(),f32,f32|#.goTo($0,$1)', advance: '(),f32|#.move($0)', turn: '(),f32|#.turn($0)', point_towards: '(),f32,f32|#.pointTowards($0,$1)', say: '(),str|#.say($0)', say_for: '(),str,f32|#.say($0,$1)', touching: 'bool,str|#.touching($0)', touching_solid_tiles: 'bool,str|!!(#.touchingSolidTiles&&#.touchingSolidTiles($0))', distance_to: 'f32,str|#.distanceTo($0)', set_costume: '(),str|(#.costume=$0)', costume: 'str|#.costume', set_ghost: '(),f32|(#.ghost=$0)',
  position: 'Vec3|$.v3(#.x,#.y,#.z||0)', set_position: '(),f32,f32,f32|$.setpos(#,$0,$1,$2)', rotation: 'Vec3|$.rot(#)', set_rotation: '(),f32,f32,f32|$.setrot(#,$0,$1,$2)', set_scale: '(),f32,f32,f32|#.scale.set($0,$1,$2)', translate: '(),f32,f32,f32|#.move($0,$1,$2)', move_forward: '(),f32|#.moveForward($0)', rotate: '(),f32,f32,f32|#.rotate($0,$1,$2)', look_at: '(),f32,f32,f32|#.lookAt($0,$1,$2)', look_at_object: '(),str|#.lookAt($0)', physics: '(),bool|#.physics($0)', jump: '(),f32|#.jump($0)', on_ground: 'bool|!!#.onGround', velocity: 'Vec3|$.vel(#)', set_velocity: '(),f32,f32,f32|$.setvel(#,$0,$1,$2)', set_color: '(),str|#.setColor($0)', play_animation: '(),str|#.playAnimation($0)', play_animation_once: '(),str|#.playAnimation($0,true)', play_clip: '(),str|#.playClip($0)', walk_to: '(),f32,f32,f32,f32|#.walkTo($0,$1,$2,$3)', walk_to_object: '(),str,f32|#.walkTo($0,$1)', stop_walking: '()|#.stopWalking()', walking: 'bool|!!#.walking', path_length: 'f32,str|#.pathLength($0)', can_see: 'bool,str,f32|#.canSee($0,$1)', attach: 'bool,str,str|#.attach($0,$1)', detach: '()|#.detach()', destroy: '()|#.destroy()', clone: 'Object|#'
};
/** Fonctions de « use maxy::*; ». */
export const MAXY_FNS = {
  save_slot: 'bool,str,str,i32|M.saveSlot($0,$1,$2)', load_slot: 'str,str,i32|M.loadSlot($0,$1)', slot_version: 'i32,str|M.slotVersion($0)', delete_slot: 'bool,str|M.deleteSlot($0)',
  play_cine: '(),str|M.playCine($0)', stop_cine: '()|M.stopCine()', cine_playing: 'bool|M.cinePlaying()',
  start_dialogue: '(),str|M.startDialogue($0)', next_dialogue: '()|M.nextDialogue()', choose_dialogue: '(),i32|M.chooseDialogue($0)', stop_dialogue: '()|M.stopDialogue()', dialogue_active: 'bool|M.dialogueActive()',
  quest: 'str,str|String(M.quest($0))', set_quest: '(),str,str|M.setQuest($0,$1)',
  axis: 'f32,str|M.axis($0)', key: 'bool,str|M.key($0)', key_pressed: 'bool,str|M.keyPressed($0)', time: 'f32|M.time', mouse: 'Mouse|M.mouse', random: 'f32,f32,f32|($0+Math.random()*($1-$0))', random_int: 'i32,i32,i32|($0+Math.floor(Math.random()*($1-$0+1)))', find: 'Option<Object>,str|$.opt(M.find($0))', send: '(),str|M.send($0)', go_to_scene: '(),str|M.goToScene($0)', scene_name: 'str|M.scene',
  number_var: 'f32,str|(+M.vars[$0]||0)', text_var: 'str,str|String(M.vars[$0]??"")', set_number_var: '(),str,f32|(M.vars[$0]=$1)', set_text_var: '(),str,str|(M.vars[$0]=$1)',
  ui_text: '(),str,str|(M.ui($0).text=$1)', ui_bar: '(),str,f32|(M.ui($0).value=$1)', ui_show: '(),str|M.ui($0).show()', ui_hide: '(),str|M.ui($0).hide()',
  terrain_height: 'Option<f32>,f32,f32|$.opt(M.terrainHeight($0,$1))', water_height: 'Option<f32>,f32,f32|$.opt(M.nature.waterHeight($0,$1))', splash: '(),f32,f32,f32,f32|M.nature.splash($0,$1,$2,$3)', dig: '(),f32,f32,f32,f32|M.nature.dig($0,$1,$2,$3)', set_weather: '(),str|M.nature.setWeather($0)', set_hour: '(),f32|M.nature.setTime($0)', set_wind: '(),f32,f32|M.nature.setWind($0,$1)', set_image_effect: '(),str,f32|M.image.set($0,$1)', vibrate: '(),f32|M.touch.vibrate($0)', show_touch_controls: '()|M.touch.show()',
  tile: 'i32,str,i32,i32|M.tiles.get($0,$1,$2)', set_tile: '(),str,i32,i32,i32|M.tiles.set($0,$1,$2,$3)', tile_at: 'i32,str,f32,f32|M.tiles.at($0,$1,$2)', solid_tile_at: 'bool,str,f32,f32|M.tiles.solidAt($0,$1,$2)',
  fill_tiles: '(),str,i32,i32,i32,i32,i32|M.tiles.fill($0,$1,$2,$3,$4,$5)', scroll_tiles: '(),str,f32,f32|M.tiles.scroll($0,$1,$2)',
  lights_on: '(),bool|(M.lights.enabled=$0)', set_darkness: '(),f32|(M.lights.darkness=$0)', create_light: '(),str,f32,f32,f32,str|M.lights.create($0,$1,$2,$3,$4)', remove_light: '(),str|M.lights.remove($0)',
  move_light: '(),str,f32,f32|((l)=>{if(l){l.x=$1;l.y=$2;l.follow=""}})(M.lights.get($0))', set_light_radius: '(),str,f32|((l)=>{if(l)l.radius=$1})(M.lights.get($0))',
  set_light_color: '(),str,str|((l)=>{if(l)l.color=$1})(M.lights.get($0))', light_follows: '(),str,str|((l)=>{if(l)l.follow=$1})(M.lights.get($0))',
  save: '(),str,str|$.save($0,$1)', load: 'Option<str>,str|$.load($0)'
};
const STATIC = { 'Vec3::new': 'Vec3,f32,f32,f32|$.v3($0,$1,$2)', 'mem::swap': '(),mut<A>,mut<A>|$.mswap($0,$1)', 'mem::replace': 'A,mut<A>,A|$.replace($0,$1)', 'Vec::new': 'vec<A>|[]', 'VecDeque::new': 'vec<A>|[]', 'Vec::with_capacity': 'vec<A>,usize|[]', 'String::new': 'str|""', 'String::with_capacity': 'str,usize|""', 'String::from': 'str,str|$0', 'HashMap::new': 'map<A,B>|$.map()', 'BTreeMap::new': 'map<A,B>|$.map(1)', 'HashSet::new': 'set<A>|$.set()', 'BTreeSet::new': 'set<A>|$.set(1)', 'Box::new': 'A,A|$0', 'cmp::min': 'A,A,A|$.min($0,$1)', 'cmp::max': 'A,A,A|$.max($0,$1)', 'iter::repeat': 'iter<A>,A|$.repeat($0)' };
const CONSTS = { PI: Math.PI, TAU: Math.PI * 2, E: Math.E, FRAC_PI_2: Math.PI / 2, FRAC_PI_4: Math.PI / 4, SQRT_2: Math.SQRT2 };
const RANGES = { i8: [-128, 127], i16: [-32768, 32767], i32: [-2147483648, 2147483647], i64: [-9007199254740991, 9007199254740991], isize: [-9007199254740991, 9007199254740991], u8: [0, 255], u16: [0, 65535], u32: [0, 4294967295], u64: [0, 9007199254740991], usize: [0, 9007199254740991] };
const FIELDS = { Object: { x: F32, y: F32, z: F32, direction: F32, size: F32, visible: BOOL }, Vec3: { x: F32, y: F32, z: F32 }, Mouse: { x: F32, y: F32, down: BOOL } };
const SCRIPT = { start: 0, update: 1, fixed_update: 1, on_collision: 1, on_click: 0, on_message: 1, on_destroy: 0 };
const JSKW = new Set('arguments await break case catch class const continue debugger default delete do else enum eval export extends false finally for function if implements import in instanceof interface let new null package private protected public return static super switch this throw true try typeof var void while with yield undefined NaN Infinity M $ self'.split(' '));
const sigCache = new Map();
/** « iter<A>,fn(E)->A|code » devient { ret, args, js }. */
function sig(s) { let r = sigCache.get(s); if (!r) { const i = s.indexOf('|'), a = []; let d = 0, b = 0; const h = s.slice(0, i); for (let j = 0; j <= h.length; j++) { const c = h[j]; if ('<('.includes(c) && c) d++; else if (c === ')' || (c === '>' && h[j - 1] !== '-')) d--; if ((c === ',' && !d) || j === h.length) { a.push(h.slice(b, j)); b = j + 1; } } r = { ret: a[0].replace(/!$/, ''), place: a[0].endsWith('!'), args: a.slice(1), js: s.slice(i + 1) }; sigCache.set(s, r); } return r; }

// ======================================================================= Vérification des types et traduction
const PRELUDE_NOTE = 'Liste complète : guide MAXYCODE.md, partie Rattle.';
class Compiler {
  constructor(src, rel) { this.src = src; this.rel = rel; this.adts = new Map(); this.fns = new Map(); this.consts = new Map(); this.traits = new Map(); this.alias = new Map(); this.warnings = []; this.errors = []; this.out = []; this.map = []; this.n = 0; this.scopes = [new Map()]; }
  warn(m, n) { this.warnings.push({ message: m, line: n.line || 1, col: n.col || 1 }); }
  // ---------- Déclarations
  run() {
    const items = new Parser(this.src).program(); this.items = items;
    this.adts.set('Option', { k: 'enum', name: 'Option', g: ['T'], v: [{ name: 'None', f: [] }, { name: 'Some', f: [{ name: '0', t: T('any', { p: 'T' }) }] }], derive: ['PartialEq', 'Clone', 'Debug'], m: new Map(), std: true });
    this.adts.set('Result', { k: 'enum', name: 'Result', g: ['T', 'E'], v: [{ name: 'Ok', f: [{ name: '0', t: T('any', { p: 'T' }) }] }, { name: 'Err', f: [{ name: '0', t: T('any', { p: 'E' }) }] }], derive: ['PartialEq', 'Clone', 'Debug'], m: new Map(), std: true });
    this.adts.set('Ordering', { k: 'enum', name: 'Ordering', g: [], v: ['Less', 'Equal', 'Greater'].map(name => ({ name, f: [] })), derive: ['Copy', 'Clone', 'PartialEq', 'Debug'], m: new Map(), std: true });
    for (const n of ['Vec3', 'Object', 'Mouse', 'Entry']) this.adts.set(n, { k: 'struct', name: n, g: n === 'Entry' ? ['K', 'V'] : [], f: Object.entries(FIELDS[n] || {}).map(([name, t]) => ({ name, t })), derive: n === 'Vec3' ? ['Copy', 'Clone', 'PartialEq', 'Debug'] : [], m: new Map(), std: true });
    for (const it of items) {
      if (it.k === 'struct' || it.k === 'enum') { if (this.adts.has(it.name)) err(`« ${it.name} » existe déjà${this.adts.get(it.name).std ? ' dans le moteur : choisis un autre nom' : ''}.`, it); this.adts.set(it.name, { ...it, m: new Map() }); }
      else if (it.k === 'alias') this.alias.set(it.name, it); else if (it.k === 'trait') this.traits.set(it.name, it);
    }
    const G = (g, f) => { const o = this.gen; this.gen = new Set([...(o || []), ...g]); try { return f(); } finally { this.gen = o; } };
    for (const a of this.adts.values()) if (!a.std) G(a.g, () => { for (const f of a.k === 'struct' ? a.f : a.v.flatMap(v => v.f)) f.t = this.ty(f.t); });
    for (const it of items) if (it.k === 'fn') { if (this.fns.has(it.name)) err(`La fonction « ${it.name} » existe déjà.`, it); G(it.g, () => this.sigFn(it)); this.fns.set(it.name, it); } else if (it.k === 'const') { it.ty = this.ty(it.t); this.consts.set(it.name, it); }
    this.script = null;
    for (const it of items) if (it.k === 'impl') G(it.g, () => {
      const t = R(this.ty(it.t)); if (t.k !== 'adt') err(`impl n'est possible que sur tes propres types, pas sur ${tname(t)}.`, it); const A = this.adts.get(t.n); if (A.std) err(`Le type ${t.n} appartient au moteur : on ne peut pas lui ajouter de méthodes.`, it); it.adt = A; const tr = it.trait && it.trait.name;
      if (tr === 'Script') { if (this.script) err('Un seul « impl Script for … » par fichier.', it); this.script = A; A.isScript = true; } if (tr === 'Drop') err('Drop n\'est pas pris en charge : range le nettoyage dans une méthode.', it);
      this.selfT = t; this.assoc = it.types;
      const add = f => { if (A.m.has(f.name)) err(`La méthode « ${f.name} » existe déjà dans ${A.name}.`, f); G(f.g, () => this.sigFn(f)); f.selfT = t; f.types = it.types; f.ig = it.g; f.trait = tr; A.m.set(f.name, f); if (tr === 'Script') this.checkHook(f); };
      for (const f of it.items) if (f.k === 'fn') add(f); else if (f.k === 'const') { f.ty = this.ty(f.t); (A.c = A.c || new Map()).set(f.name, f); }
      const T0 = tr && this.traits.get(tr); if (T0) for (const f of T0.items) if (f.k === 'fn' && !A.m.has(f.name)) { if (!f.body) err(`Il manque la méthode « ${f.name} » du trait ${tr}.`, it); add({ ...f, params: f.params.map(p => ({ ...p })) }); }
      this.selfT = null; this.assoc = null;
    });
    if (!this.script) { const c = items.find(i => i.k === 'struct'); err(c ? `Il manque « impl Script for ${c.name} { … } » : c'est lui qui relie le script au jeu.` : 'Le script doit déclarer une struct et « impl Script for … ».', c || items[0] || { line: 1 }); }
    if (!this.script.m.has('new') && !this.script.m.has('default') && !this.script.derive.includes('Default') && this.script.f.length) err(`Ajoute « fn new() -> Self » à ${this.script.name} (ou #[derive(Default)]) pour donner ses valeurs de départ.`, this.script);
    // Corps : d'abord les types, ensuite le JavaScript
    const bodies = [...this.fns.values(), ...[...this.adts.values()].flatMap(a => [...a.m.values()])];
    for (const c of this.allConsts()) this.guard(() => { this.fn0(); this.want(c.ty, this.ex(c.e, c.ty), c.e); });
    for (const f of bodies) if (f.body) this.guard(() => this.checkFn(f));
    if (this.errors.length) throw Object.assign(new RattleError(this.errors[0].message, this.errors[0].line, this.errors[0].col), { all: this.errors });
    return this.emitAll(bodies);
  }
  allConsts() { return [...this.consts.values(), ...[...this.adts.values()].flatMap(a => (a.c ? [...a.c.values()].map(c => ((c.adt = a), c)) : []))]; }
  guard(f) { try { f(); } catch (e) { if (!(e instanceof RattleError)) throw e; if (this.errors.length < 20) this.errors.push({ message: e.message, line: e.line, col: e.col }); } }
  checkHook(f) {
    if (f.name === 'new' || f.name === 'default') return; if (!(f.name in SCRIPT)) err(`Script n'a pas de méthode « ${f.name} ». Méthodes : new, start, update, fixed_update, on_collision, on_click, on_message, on_destroy. Mets les autres dans « impl ${this.selfT.n} ».`, f);
    const want = { start: 'fn start(&mut self, me: &mut Object)', update: 'fn update(&mut self, me: &mut Object, dt: f32)', on_click: 'fn on_click(&mut self, me: &mut Object)', on_message: 'fn on_message(&mut self, me: &mut Object, message: &str)', fixed_update: 'fn fixed_update(&mut self, me: &mut Object, dt: f32)', on_collision: 'fn on_collision(&mut self, me: &mut Object, other: &mut Object)', on_destroy: 'fn on_destroy(&mut self, me: &mut Object)' }[f.name];
    const ok = f.self && f.params.length === 1 + SCRIPT[f.name] && unify(f.pt[0], OBJ) && (!SCRIPT[f.name] || (f.name === 'on_collision' ? unify(f.pt[1], OBJ) : R(f.pt[1]).k === (f.name === 'on_message' ? 'str' : 'float'))); if (!ok) err(`Signature attendue : ${want}`, f);
  }
  sigFn(f) { f.pt = f.params.map(p => this.ty(p.t)); f.rt = this.ty(f.ret); }
  ty(t) {
    if (!t) return fresh(); switch (t.k) {
      case 'ref': { const x = this.ty(t.t); return t.mut ? MREF(x) : x; } case 'tuple': return T('tuple', { a: t.a.map(x => this.ty(x)) }); case 'array': case 'slice': return T('vec', { t: this.ty(t.t), arr: t.k === 'array' }); case 'never': return NEVER; case 'infer': return fresh(); case 'fnt': return FN(t.a.map(x => this.ty(x)), this.ty(t.r)); case 'path': break; default: return t;
    }
    const n = t.name, a = t.a || [];
    if (INTS.includes(n)) return INT(n); if (n === 'i128' || n === 'u128') err(`${n} n'est pas pris en charge : utilise i64.`, t); if (n === 'f32' || n === 'f64') return T('float', { n: 'f32' }); if (n === 'bool') return BOOL; if (n === 'str' || n === 'String') return STR; if (n === 'char') return CHAR;
    if (n === 'Self') { if (!this.selfT) err('Self n\'a de sens que dans un impl.', t); return this.selfT; } if (n.startsWith('Self::')) { const x = this.assoc && this.assoc[n.slice(6)]; return x ? this.ty(x) : ANY; }
    if (['Vec', 'VecDeque'].includes(n)) return VEC(a[0] ? this.ty(a[0]) : fresh()); if (['HashMap', 'BTreeMap'].includes(n)) return MAP(this.ty(a[0]), this.ty(a[1])); if (['HashSet', 'BTreeSet'].includes(n)) return SET(this.ty(a[0])); if (['Box', 'Rc', 'Arc'].includes(n)) { if (n !== 'Box') err(`${n} n'est pas pris en charge : garde la valeur dans ta struct.`, t); return this.ty(a[0]); } if (n === 'Iterator' || n === 'IntoIterator') return IT(this.ty(a[0])); if (['RefCell', 'Cell', 'Mutex'].includes(n)) err(`${n} n'est pas pris en charge : utilise &mut self.`, t); if (n === 'Formatter') return ADT('Formatter'); if (n === 'Entry') return ADT('Entry', a.map(x => this.ty(x)));
    if (this.gen && this.gen.has(n)) return T('any', { p: n }); if (this.alias.has(n)) { const al = this.alias.get(n); return this.ty(al.t); }
    const A = this.adts.get(n); if (A) return ADT(n, A.g.map((_, i) => (a[i] ? this.ty(a[i]) : fresh()))); if (this.traits.has(n) || t.dyn) return ANY;
    err(`Type inconnu : « ${n} ».`, t);
  }
  // ---------- Portées
  fn0() { this.scopes = [new Map()]; this.loops = []; this.ret = null; this.clo = 0; }
  scope(f) { this.scopes.push(new Map()); try { return f(); } finally { this.scopes.pop(); } }
  decl(name, t, mut, n) { const v = { name, t, mut, js: (JSKW.has(name) ? name + '$' : name.replace(/[^\w]/g, c => '$' + c.charCodeAt(0))) + '$' + ++this.n, line: n && n.line }; this.scopes[this.scopes.length - 1].set(name, v); return v; }
  find(name) { for (let i = this.scopes.length - 1; i >= 0; i--) { const v = this.scopes[i].get(name); if (v) return v; } return null; }
  want(t, got, n, what = '') { if (!unify(t, got)) { const a = R(t), b = R(got); let help = ''; const ka = a.lit || a.k, kb = b.lit || b.k; if (ka === 'float' && kb === 'int') help = n.k === 'num' ? ` Écris ${n.v}.0.` : ' Ajoute « as f32 ».'; else if (ka === 'int' && kb === 'float') help = ` Ajoute « as ${a.n || 'i32'} ».`; else if (ka === 'int' && kb === 'int') help = ` Ajoute « as ${a.n} ».`; else if (b.k === 'mref' && a.k !== 'mref') help = ' Ajoute « * » devant pour lire la valeur.'; else if (a.k === 'mref') help = ' Ajoute « &mut » devant.'; else if (b.k === 'tuple' && !b.a.length) help = ' Vérifie qu\'il n\'y a pas de « ; » en trop à la fin.'; err(`${what ? what + ' : ' : ''}type ${tname(t)} attendu, ${tname(got)} reçu.${help}`, n); } return t; }
  checkFn(f) {
    this.fn0(); this.gen = new Set([...(f.g || []), ...(f.ig || [])]); this.selfT = f.selfT || null; this.assoc = f.types; this.ret = f.rt; this.curFn = f;
    if (f.self) f.selfV = this.decl('self', f.selfT, f.self !== 'ref', f); f.params.forEach((p, i) => this.bind(p.pat, f.pt[i], false)); f.vars = f.params.map(p => p.pat);
    const t = this.ex(f.body, f.rt); if (R(t).k !== 'never') this.want(f.rt, t, f.body.tail || f.body, `Valeur rendue par ${f.name}()`);
    f.cl = { req: f.c.requires.map(c => this.contract(c, f)), ens: f.c.ensures.map(c => this.contract(c, f, true)) };
    this.selfT = null; this.gen = null; this.assoc = null;
  }
  // ---------- Motifs : donne un type aux noms
  variant(path, n) {
    const s = path.s, last = s[s.length - 1]; if (s.length === 1) { for (const e of ['Option', 'Result']) { const v = this.adts.get(e).v.find(x => x.name === last); if (v) return [this.adts.get(e), v]; } const A = this.adts.get(last === 'Self' && this.selfT ? this.selfT.n : last); return A && A.k === 'struct' ? [A, A] : null; }
    let en = s[s.length - 2]; if (en === 'Self' && this.selfT) en = this.selfT.n; const A = this.adts.get(en); if (!A || A.k !== 'enum') return null; const v = A.v.find(x => x.name === last); if (!v && !A.m.has(last) && !(A.c && A.c.has(last)) && last !== 'default') err(`${en} n'a pas de variante « ${last} » (${A.v.map(x => x.name).join(', ')}).`, n); return v ? [A, v] : null;
  }
  inst(A) { return ADT(A.name, A.g.map(() => fresh())); }
  ftype(A, t, ft) { return subst(ft, Object.fromEntries(A.g.map((g, i) => [g, R(t).a[i]]))); }
  bind(p, t, mref) {
    const r = R(t); if (r.k === 'mref') { if (!scalar(r.t) || p.k !== 'bind') return this.bind(p, r.t, true); }
    switch (p.k) {
      case 'any': case 'rest': return; case 'bind': { const bt = (mref && p.k === 'bind' && !p.top) || p.ref === 'mut' ? MREF(R(t).k === 'mref' ? R(t).t : t) : t; p.v = this.decl(p.name, bt, p.mut, p); p.isref = R(bt).k === 'mref' && R(t).k !== 'mref'; if (p.sub) this.bind(p.sub, t, mref); return; }
      case 'deref': return this.bind(p.p, t, false); case 'lit': { const l = this.ex(p.e, t); this.want(t, l, p); return; } case 'range': for (const e of [p.lo, p.hi]) if (e) this.want(t, this.ex(e, t), p); p.t = t; return;
      case 'or': { const names = []; for (const a of p.a) { const before = new Map(this.scopes[this.scopes.length - 1]); this.bind(a, t, mref); names.push([...this.scopes[this.scopes.length - 1]].filter(([k, v]) => before.get(k) !== v).map(([k]) => k)); } const first = this.collect(p.a[0]); for (const a of p.a.slice(1)) for (const b of this.collect(a)) { const f = first.find(x => x.name === b.name); if (!f) err(`« ${b.name} » doit exister dans chaque choix du motif.`, b); b.v.js = f.v.js; this.want(f.v.t, b.v.t, b); } return; }
      case 'tuple': { if (isVar(t)) unify(t, T('tuple', { a: p.a.map(() => fresh()) })); const u = R(t); if (u.k !== 'tuple') err(`Ce motif attend un tuple, mais la valeur est ${tname(u)}.`, p); const rest = p.a.findIndex(a => a.k === 'rest'); if (rest < 0 && u.a.length !== p.a.length) err(`Le tuple a ${u.a.length} éléments, le motif en a ${p.a.length}.`, p); p.a.forEach((a, i) => { if (a.k === 'rest') return; const j = rest >= 0 && i > rest ? u.a.length - p.a.length + i : i; a.at = j; this.bind(a, u.a[j], mref); }); return; }
      case 'slice': { const e = fresh(); this.want(VEC(e), t, p); p.a.forEach(a => { if (a.k === 'bind' && a.sub && a.sub.k === 'rest') { a.v = this.decl(a.name, VEC(e), a.mut, a); a.slice = true; } else this.bind(a, e, mref); }); return; }
      case 'cst': case 'ts': case 'st': {
        const V = this.variant(p.path, p); if (!V) { if (p.k === 'cst') { const ct = this.ex(p.path, t); this.want(t, ct, p); p.val = true; return; } err(`Variante inconnue : « ${p.path.s.join('::')} ».`, p); }
        const [A, v] = V; if (p.k === 'cst' && A.k === 'struct' && this.consts.has(p.path.s[0])) { p.val = true; return; } const it = this.inst(A); this.want(t, it, p); p.A = A; p.vr = v; if (p.k === 'cst' && v.f.length) err(`${v.name} contient des valeurs : écris ${v.name}${v.named ? ' { .. }' : '(..)'}.`, p);
        if (p.k === 'ts') { const rest = p.a.findIndex(a => a.k === 'rest'); if (rest < 0 && p.a.length !== v.f.length) err(`${v.name} contient ${v.f.length} valeur(s), le motif en a ${p.a.length}.`, p); p.a.forEach((a, i) => { if (a.k === 'rest') return; const j = rest >= 0 && i > rest ? v.f.length - p.a.length + i : i; a.at = j; this.bind(a, this.ftype(A, it, v.f[j].t), mref); }); }
        if (p.k === 'st') { for (const f of p.f) { const d = v.f.find(x => x.name === f.name); if (!d) err(`${v.name} n'a pas de champ « ${f.name} ».`, f.p); this.bind(f.p, this.ftype(A, it, d.t), mref); } if (!p.rest && p.f.length < v.f.length) err(`Champs oubliés dans le motif : ${v.f.filter(x => !p.f.some(f => f.name === x.name)).map(x => x.name).join(', ')}. Ajoute « .. » pour les ignorer.`, p); } return;
      }
    }
  }
  collect(p) { switch (p.k) { case 'bind': return [p, ...(p.sub ? this.collect(p.sub) : [])]; case 'deref': return this.collect(p.p); case 'or': return this.collect(p.a[0]); case 'tuple': case 'slice': case 'ts': return p.a.flatMap(a => this.collect(a)); case 'st': return p.f.flatMap(f => this.collect(f.p)); default: return []; } }
  /** Les cas oubliés d'un match sur un enum (sans entrer dans les sous-motifs). */
  exhaustive(n, t) {
    t = R(t); if (t.k === 'mref') t = R(t.t); const full = p => p.k === 'any' || (p.k === 'bind' && (!p.sub || full(p.sub))) || (p.k === 'or' && p.a.some(full)) || (p.k === 'deref' && full(p.p)) || (p.k === 'tuple' && p.a.every(a => a.k === 'rest' || full(a))) || (p.k === 'st' && p.A && p.A.k === 'struct' && p.f.every(f => full(f.p))) || (p.k === 'ts' && p.A && p.A.k === 'struct' && p.a.every(full)) || (p.k === 'cst' && p.A && p.A.k === 'struct');
    const arms = n.arms.filter(a => !a.g).flatMap(a => (a.pat.k === 'or' ? a.pat.a : [a.pat])).map(p => (p.k === 'deref' ? p.p : p)); if (arms.some(full)) return;
    if (t.k === 'adt' && this.adts.get(t.n).k === 'enum') { const miss = this.adts.get(t.n).v.filter(v => !arms.some(p => p.vr === v)); if (miss.length) err(`match ne traite pas tous les cas : il manque ${miss.map(v => v.name).join(', ')}.`, n); return; }
    if (t.k === 'bool') { for (const b of [true, false]) if (!arms.some(p => p.k === 'lit' && p.e.v === b)) err(`match ne traite pas le cas ${b}.`, n); return; } if (t.k === 'tuple') return; err('match doit finir par un cas « _ => … » pour les autres valeurs.', n);
  }
  // ---------- Types des expressions (n.t est rempli partout)
  ex(n, hint) { const t = this.ex1(n, hint && R(hint)); n.t = t; return t; }
  val(n, hint) { const t = this.ex(n, hint); return t; }
  strip(t) { t = R(t); return t.k === 'mref' ? R(t.t) : t; }
  cond(c) { if (c.k === 'conds') { for (const x of c.a) this.cond(x); c.t = BOOL; return; } if (c.k === 'letc') { const t = this.ex(c.e); this.bind(c.pat, t, false); c.t = BOOL; return; } this.want(BOOL, this.ex(c, BOOL), c, 'Condition'); }
  branch(list, hint) { let t = null; for (const [n, x] of list) { if (R(x).k === 'never') continue; if (!t) t = x; else this.want(t, x, n, 'Les branches doivent rendre le même type'); } return t || NEVER; }
  ex1(n, hint) {
    switch (n.k) {
      case 'num': if (n.suffix) return n.float ? F32 : INT(n.suffix); if (n.float) return fresh('float'); return fresh('int');
      case 'str': return STR; case 'char': return CHAR; case 'bool': return BOOL; case 'par': return this.ex(n.e, hint);
      case 'tup': { const h = hint && hint.k === 'tuple' ? hint.a : []; return T('tuple', { a: n.a.map((x, i) => this.val(x, h[i])) }); }
      case 'arr': { const h = hint && hint.k === 'vec' ? hint.t : null, e = h || fresh(); for (const x of n.a) this.want(e, this.val(x, e), x, 'Élément du tableau'); return T('vec', { t: e, arr: !n.vec }); }
      case 'rep': { const e = this.val(n.e, hint && hint.k === 'vec' ? hint.t : null); this.want(USIZE, this.ex(n.n, USIZE), n.n); return T('vec', { t: e, arr: !!n.arr }); }
      case 'range': { const e = fresh(); for (const x of [n.lo, n.hi]) if (x) this.want(e, this.ex(x, e), x); if (hint && hint.k === 'range') unify(hint.t, e); return T('range', { t: e }); }
      case 'path': return this.pathT(n, hint);
      case 'block': return this.blockT(n, hint);
      case 'if': { const t = this.scope(() => { this.cond(n.c); return this.ex(n.a, hint); }); if (!n.b) { if (R(t).k !== 'never') this.want(UNIT, t, n.a.tail || n.a, 'if sans else'); return UNIT; } const b = this.ex(n.b, hint); return this.branch([[n.a, t], [n.b, b]]); }
      case 'match': { const t = this.ex(n.e); const r = n.arms.map(a => this.scope(() => { this.bind(a.pat, t, false); if (a.g) this.cond(a.g); return [a.body, this.val(a.body, hint)]; })); this.exhaustive(n, t); return this.branch(r); }
      case 'while': this.scope(() => { this.cond(n.c); this.loop(n, UNIT, () => this.want(UNIT, this.ex(n.b), n.b)); }); return UNIT;
      case 'loop': { const t = fresh(); let br = false; const L = this.loop(n, t, () => this.ex(n.b)); br = L.broke; return br ? t : NEVER; }
      case 'for': { const it = this.iterT(this.ex(n.e), n.e); this.scope(() => { this.bind(n.pat, it, false); this.loop(n, UNIT, () => this.want(UNIT, this.ex(n.b), n.b)); }); return UNIT; }
      case 'break': { const L = this.findLoop(n); L.broke = true; if (n.e) { if (L.n.k !== 'loop') err('« break valeur » marche seulement dans loop.', n); this.want(L.t, this.val(n.e, L.t), n.e); } else if (L.n.k === 'loop') unify(L.t, UNIT); return NEVER; }
      case 'cont': this.findLoop(n); return NEVER;
      case 'ret': { if (!this.ret) err('return en dehors d\'une fonction.', n); if (n.e) this.want(this.ret, this.val(n.e, this.ret), n.e, 'return'); else this.want(this.ret, UNIT, n, 'return'); return NEVER; }
      case 'ref': { const t = this.ex(n.e, hint && hint.k === 'mref' ? hint.t : hint); if (!n.mut) return this.strip(t); this.mutable(n.e, '&mut'); const s = R(t); return s.k === 'mref' ? s : MREF(t); }
      case 'deref': { const t = R(this.ex(n.e)); return t.k === 'mref' ? t.t : t; }
      case 'un': { const t = this.strip(this.ex(n.e, hint)); if (n.op === '!') { if (t.k === 'bool' || t.k === 'int' || t.lit === 'int') return t; err(`« ! » demande un bool, pas ${tname(t)}.`, n); } if (t.k === 'float' || t.k === 'int' || t.lit || t.k === 'any') { if (t.k === 'int' && t.n[0] === 'u') err(`Un ${t.n} ne peut pas être négatif.`, n); return t; } const m = this.op(t, 'neg'); if (m) { n.m = 'neg'; return m.rt; } if (t.k === 'adt' && t.n === 'Vec3') { n.v3 = true; return t; } err(`« - » ne marche pas sur ${tname(t)}.`, n); break; }
      case 'bin': return this.binT(n, hint);
      case 'asg': return this.asgT(n);
      case 'as': { const f = this.strip(this.ex(n.e)), t = R(this.ty(n.ty)); if (!['int', 'float', 'char'].includes(t.k)) err(`« as ${tname(t)} » n'existe pas.`, n); if (!(['int', 'float', 'bool', 'char', 'any'].includes(f.k) || f.lit || (f.k === 'adt' && this.adts.get(f.n).k === 'enum'))) err(`Conversion impossible de ${tname(f)} vers ${tname(t)}.`, n); n.from = f; n.to = t; return t; }
      case 'fld': return this.fldT(n);
      case 'idx': {
        const t = this.strip(this.ex(n.e)), i = this.ex(n.i, t.k === 'map' ? t.a : USIZE); const ri = R(i);
        if (ri.k === 'range') { unify(ri.t, USIZE); if (t.k !== 'vec' && t.k !== 'str') err(`On ne découpe pas ${tname(t)}.`, n); n.slice = true; return t.k === 'vec' ? VEC(t.t) : STR; } if (t.k === 'vec') { if (isVar(i)) unify(i, USIZE); if (R(i).k !== 'any' && R(i).n !== 'usize') err(`L'indice doit être un usize, pas ${tname(i)}. Ajoute « as usize ».`, n.i); return t.t; } if (t.k === 'map') { this.want(t.a, i, n.i); return t.b; } if (t.k === 'str') err('On n\'indexe pas un texte : utilise .chars().nth(i).', n); err(`On n'indexe pas ${tname(t)}.`, n); break;
      }
      case 'call': return this.callT(n, hint);
      case 'mcall': return this.mcallT(n, hint);
      case 'slit': return this.slitT(n);
      case 'mac': return this.macT(n, hint);
      case 'try': { const t = this.strip(this.ex(n.e)); const r = this.ret && R(this.ret); if (t.k !== 'adt' || !['Option', 'Result'].includes(t.n)) err('« ? » demande une Option ou un Result.', n); if (!r || r.k !== 'adt' || r.n !== t.n) err(`« ? » demande une fonction qui rend ${t.n}<…>.`, n); if (t.n === 'Result') this.want(r.a[1], t.a[1], n); return t.a[0]; }
      case 'clo': { const h = hint && hint.k === 'fn' ? hint : null; return this.scope(() => { const a = n.a.map((p, i) => { const t = p.t ? this.ty(p.t) : fresh(); if (h && h.a[i]) unify(t, h.a[i]); this.bind(p.pat, t, false); return t; }); const r = n.r ? this.ty(n.r) : h ? h.r : fresh(), keep = this.ret, kl = this.loops; this.ret = r; this.loops = []; const b = this.val(n.b, r); if (R(b).k !== 'never') this.want(r, b, n.b, 'Fermeture'); this.ret = keep; this.loops = kl; return FN(a, r); }); }
    }
    err(`Expression non prise en charge (${n.k}).`, n);
  }
  loop(n, t, f) { const L = { n, t, broke: false, label: n.label, js: 'b$' + ++this.n }; n.L = L; this.loops.push(L); f(); this.loops.pop(); return L; }
  findLoop(n) { const L = n.l ? this.loops.slice().reverse().find(x => x.label === n.l) : this.loops[this.loops.length - 1]; if (!L) err(n.l ? `Aucune boucle ne s'appelle '${n.l}.` : 'break et continue ne marchent que dans une boucle.', n); n.L = L; return L; }
  iterT(t, n) { const r = R(t), s = r.k === 'mref' ? R(r.t) : r, m = r.k === 'mref'; switch (s.k) { case 'range': unify(s.t, fresh('int')); return s.t; case 'iter': return s.t; case 'vec': return m ? this.elm(s.t) : s.t; case 'map': return T('tuple', { a: [s.a, m ? this.elm(s.b) : s.b] }); case 'set': return s.t; case 'any': return ANY; case 'adt': if (s.n === 'Option') return s.a[0]; { const N = this.adts.get(s.n).m.get('next'); if (N) { const o = R(N.rt); return this.ftype(this.adts.get(s.n), s, o.a[0]); } } } err(`for ne sait pas parcourir ${tname(t)}${s.k === 'str' ? ' : utilise .chars()' : ''}.`, n); }
  elm(t) { return R(t).k === 'mref' ? t : MREF(t); }
  blockT(n, hint) {
    return this.scope(() => {
      let dead = false;
      for (const s of n.s) {
        if (s.k === 'let') {
          const t = s.t ? this.ty(s.t) : fresh(); if (s.e) { const e = this.val(s.e, t); this.want(t, e, s.e, s.pat.k === 'bind' ? `let ${s.pat.name}` : 'let'); if (R(e).k === 'never') dead = true; }
          if (s.els) { const x = this.ex(s.els); if (R(x).k !== 'never') err('Le bloc else de « let … else » doit finir par return, break ou continue.', s.els); } s.ty = t; if (s.pat.k === 'bind') s.pat.top = true; this.bind(s.pat, t, false); if (!s.e) this.collect(s.pat).forEach(b => { b.v.late = true; });
        } else if (s.k === 'semi') { const t = this.ex(s.e); if (s.stmt && R(t).k !== 'never') this.want(UNIT, t, s.e.b && s.e.b.tail ? s.e.b.tail : s.e, 'Il manque un « ; »'); if (R(t).k === 'never') dead = true; } else if (s.k === 'const') { s.ty = this.ty(s.t); this.want(s.ty, this.ex(s.e, s.ty), s.e); s.v = this.decl(s.name, s.ty, false, s); } else if (s.k === 'fn') err('Mets les fonctions en dehors des autres fonctions (ou utilise une fermeture).', s); else if (s.k !== 'use') err('Déclare les types en dehors des fonctions.', s);
      }
      if (n.tail) { const t = this.val(n.tail, hint); return dead ? NEVER : t; } return dead ? NEVER : UNIT;
    });
  }
  pathT(n, hint) {
    const s = n.s, last = s[s.length - 1];
    if (s.length === 1) {
      const v = this.find(last); if (v) { n.v = v; return v.t; } if (last === 'self') err('self n\'existe que dans une méthode (fn …(&self)).', n); const c = this.consts.get(last); if (c) { n.c = c; return c.ty; } if (last in CONSTS) { n.num = CONSTS[last]; return F32; }
      const f = this.fns.get(last); if (f) { n.f = f; return FN(f.pt, f.rt); } if (last in MAXY_FNS) { const g = sig(MAXY_FNS[last]); n.mx = last; return FN(g.args.map(a => this.st(a, {})), this.st(g.ret, {})); }
    }
    if (s.length >= 2) { const q = s[s.length - 2]; if (last in CONSTS && /^(consts|PI)$/.test(q)) { n.num = CONSTS[last]; return F32; } if (INTS.includes(q) && (last === 'MAX' || last === 'MIN')) { n.num = RANGES[q][last === 'MAX' ? 1 : 0]; return INT(q); } if (q === 'f32' || q === 'f64') { const k = { MAX: 3.4028234663852886e38, MIN: -3.4028234663852886e38, INFINITY: Infinity, NEG_INFINITY: -Infinity, NAN: NaN, EPSILON: 1.1920929e-7 }; if (last in k) { n.num = k[last]; return F32; } } const A = this.adts.get(q === 'Self' && this.selfT ? this.selfT.n : q); if (A && A.c && A.c.has(last)) { n.ac = A; return A.c.get(last).ty; } if (A && A.m.has(last)) { const f = A.m.get(last); n.am = A; n.af = f; return FN([...(f.self ? [this.inst(A)] : []), ...f.pt], f.rt); } if (q === 'Vec3' && (last === 'ZERO' || last === 'UP')) { n.v3c = last; return V3; } }
    const V = this.variant(n, n); if (V) { const [A, v] = V; let t = hint && hint.k === 'adt' && hint.n === A.name ? hint : this.inst(A); n.A = A; n.vr = v; if (!v.f.length) { if (A.k === 'struct' && !A.tuple && v.f.length) err(`Écris ${A.name} { … }.`, n); return t; } if (v.named || (A.k === 'struct' && !A.tuple)) err(`${v.name} a des champs nommés : écris ${v.name} { … }.`, n); n.ctor = true; return FN(v.f.map(f => this.ftype(A, t, f.t)), t); }
    const near = this.near(last); err(`« ${s.join('::')} » n'existe pas.${near ? ` Tu voulais dire « ${near} » ?` : s.length === 1 ? ' Déclare-le avec let, ou vérifie son orthographe.' : ''}`, n);
  }
  near(w, list) { const L = list || [...this.scopes.flatMap(s => [...s.keys()]), ...this.fns.keys(), ...this.consts.keys(), ...Object.keys(MAXY_FNS)]; const d = (a, b) => { const m = [...Array(b.length + 1).keys()]; for (let i = 1; i <= a.length; i++) { let p = m[0]; m[0] = i; for (let j = 1; j <= b.length; j++) { const q = m[j]; m[j] = Math.min(q + 1, m[j - 1] + 1, p + (a[i - 1] === b[j - 1] ? 0 : 1)); p = q; } } return m[b.length]; }; let best = null, bd = Math.max(1, Math.floor(w.length / 3)) + 0.5; for (const x of L) { const k = d(w, x); if (k < bd) { bd = k; best = x; } } return best; }
  mutable(n, why) { for (;;) { if (n.k === 'par') n = n.e; else if (n.k === 'fld' || n.k === 'idx') { if (R(n.e.t || ANY).k === 'mref') return; n = n.e; } else break; } if (n.k === 'path' && n.v && !n.v.mut && R(n.v.t).k !== 'mref') { if (n.v.name === 'self') err('Cette méthode modifie self : écris « &mut self ».', n); if (n.v.late && !n.v.set) { n.v.set = true; return; } const t = R(n.v.t); if (t.k === 'adt' && t.n === 'Object') return; err(`« ${n.v.name} » n'est pas modifiable : écris « let mut ${n.v.name} ».`, n); } if (n.k === 'path' && n.c) err(`« ${n.c.name} » est une constante.`, n); }
  op(t, name) { t = R(t); if (t.k !== 'adt') return null; const A = this.adts.get(t.n); return (A && A.m.get(name)) || null; }
  derives(t, d, seen = new Set()) { t = R(t); if (t.k === 'adt') { const A = this.adts.get(t.n); if (!A || seen.has(A)) return true; return A.derive.includes(d) || (A.std && d !== 'Copy' && A.name !== 'Object') || (d === 'PartialEq' && A.m.has('eq')) || ((d === 'PartialOrd') && (A.m.has('cmp') || A.m.has('partial_cmp') || A.derive.includes('Ord'))); } if (t.k === 'vec') return this.derives(t.t, d, seen); if (t.k === 'tuple') return t.a.every(x => this.derives(x, d, seen)); return true; }
  isCopy(t) { t = R(t); if (scalar(t)) return t.k !== 'str'; if (t.k === 'tuple') return t.a.every(x => this.isCopy(x)); if (t.k === 'vec') return !!t.arr && this.isCopy(t.t); if (t.k === 'adt') { if (t.n === 'Option' || t.n === 'Result') return t.a.every(x => this.isCopy(x)); const A = this.adts.get(t.n); return !!A && A.derive.includes('Copy'); } return false; }
  binT(n, hint) {
    const { op } = n; if (op === '&&' || op === '||') { this.want(BOOL, this.ex(n.a, BOOL), n.a); this.want(BOOL, this.ex(n.b, BOOL), n.b); return BOOL; }
    const cmp = ['==', '!=', '<', '>', '<=', '>='].includes(op), h = cmp ? null : hint; let a = this.ex(n.a, h && (R(h).k === 'float' || R(h).k === 'int') ? h : null), b;
    if (R(a).k === 'mref' && scalar(R(a).t)) { if (cmp) err(`Compare la valeur : ajoute « * » devant (${tname(a)}).`, n.a); n.da = true; a = R(a).t; } a = this.strip(a);
    b = this.ex(n.b, a); if (R(b).k === 'mref' && scalar(R(b).t)) { if (cmp) err(`Compare la valeur : ajoute « * » devant (${tname(b)}).`, n.b); n.db = true; b = R(b).t; } b = this.strip(b);
    if (cmp) { this.want(a, b, n.b, `Comparaison ${op}`); const d = op === '==' || op === '!=' ? 'PartialEq' : 'PartialOrd'; if (!this.derives(a, d)) err(`${tname(a)} ne se compare pas avec ${op} : ajoute #[derive(${d === 'PartialEq' ? 'PartialEq' : 'PartialEq, PartialOrd'})] à sa déclaration.`, n); n.ct = a; return BOOL; }
    const name = { '+': 'add', '-': 'sub', '*': 'mul', '/': 'div', '%': 'rem' }[op], m = name && this.op(a, name); if (m && !this.adts.get(R(a).n).std) { this.want(m.pt[0], b, n.b); n.m = name; return m.rt; }
    const ra = R(a), rb = R(b); const v = x => x.k === 'adt' && x.n === 'Vec3'; if (v(ra) || v(rb)) { if (v(ra) && v(rb) && (op === '+' || op === '-')) { n.v3 = 'vv'; return V3; } if (v(ra) && (op === '*' || op === '/')) { this.want(F32, rb, n.b); n.v3 = 'vs'; return V3; } if (v(rb) && op === '*') { this.want(F32, ra, n.a); n.v3 = 'sv'; return V3; } err(`Vec3 ${op} ${tname(v(ra) ? rb : ra)} n'existe pas.`, n); }
    if (ra.k === 'str' && op === '+') { this.want(STR, b, n.b); return STR; } if (op === '<<' || op === '>>') { if (ra.k !== 'int' && ra.lit !== 'int') err(`${op} demande des entiers.`, n); return a; }
    if (ra.k === 'bool' && '&|^'.includes(op)) { this.want(BOOL, b, n.b); return BOOL; } if (!(ra.k === 'int' || ra.k === 'float' || ra.k === 'any' || ra.lit)) err(isVar(ra) ? 'Type inconnu ici : précise-le avec « let nom: Type ».' : `« ${op} » ne marche pas sur ${tname(ra)}.${ra.k === 'str' ? ' Utilise format!().' : ''}`, n); this.want(a, b, n.b, `Opération ${op}`); if ('&|^'.includes(op) && (R(a).k === 'float' || R(a).lit === 'float')) err(`« ${op} » demande des entiers.`, n); return a;
  }
  asgT(n) {
    let t = this.ex(n.l); if (R(t).k === 'mref') { if (n.op !== '=' || scalar(R(t).t)) { if (n.op === '=') { const b = this.ex(n.r, t); if (R(b).k === 'mref') { unify(t, b); return UNIT; } } err(`« ${n.l.k === 'path' ? n.l.s[0] : 'la valeur'} » est une référence : écris « *${n.l.k === 'path' ? n.l.s[0] : '…'} ${n.op} … ».`, n); } }
    const l = n.l.k === 'par' ? n.l.e : n.l; if (!['path', 'fld', 'idx', 'deref', 'tup'].includes(l.k) || (l.k === 'path' && !l.v)) err('On ne peut pas modifier cette expression.', n.l); if (l.k === 'deref') { if (R(l.e.t).k !== 'mref' && !(l.e.k === 'path' && l.e.v && l.e.v.name === 'self')) err('« * » demande une référence &mut.', l); } else if (l.k !== 'tup') this.mutable(l, '=');
    const s = this.strip(t), r = this.val(n.r, n.op === '=' ? t : s); if (n.op === '=') { this.want(t, r, n.r, 'Affectation'); return UNIT; }
    const o = n.op.slice(0, -1), name = { '+': 'add', '-': 'sub', '*': 'mul', '/': 'div', '%': 'rem' }[o], rr = R(r).k === 'mref' && scalar(R(r).t) ? ((n.db = true), R(r).t) : r; const m = name && this.op(s, name + '_assign'); if (m) { this.want(m.pt[0], rr, n.r); n.m = name + '_assign'; return UNIT; } const m2 = name && this.op(s, name); if (m2 && !this.adts.get(s.n).std) { this.want(m2.pt[0], rr, n.r); n.m2 = name; return UNIT; } if (s.k === 'adt' && s.n === 'Vec3') { this.want(o === '+' || o === '-' ? V3 : F32, rr, n.r); n.v3 = o === '+' || o === '-' ? 'vv' : 'vs'; return UNIT; } if (s.k === 'str' && o === '+') { this.want(STR, rr, n.r); return UNIT; }
    if (!(s.k === 'int' || s.k === 'float' || s.k === 'any' || s.lit || (s.k === 'bool' && '&|^'.includes(o)))) err(`« ${n.op} » ne marche pas sur ${tname(s)}.`, n); if (o === '<<' || o === '>>') return UNIT; this.want(s, rr, n.r, `Opération ${n.op}`); return UNIT;
  }
  fldT(n) {
    const t = this.strip(this.ex(n.e)); if (t.k === 'tuple') { const i = +n.n; if (!(i < t.a.length)) err(`Ce tuple n'a pas d'élément .${n.n}.`, n); return t.a[i]; } if (t.k === 'range' && (n.n === 'start' || n.n === 'end')) return t.t; if (t.k === 'any') return ANY;
    if (t.k !== 'adt') err(isVar(t) ? 'Type inconnu ici : précise-le avec « let nom: Type ».' : `${tname(t)} n'a pas de champ « ${n.n} ».`, n); const A = this.adts.get(t.n); const f = A && A.k === 'struct' && A.f.find(x => x.name === n.n); if (!f) { const me = A && (A.m.has(n.n) || (t.n === 'Object' && n.n in OBJM)); const near = A && A.k === 'struct' && this.near(n.n, A.f.map(x => x.name)); err(`${t.n} n'a pas de champ « ${n.n} ».${me ? ` C'est une méthode : écris .${n.n}().` : near ? ` Tu voulais dire « ${near} » ?` : ''}`, n); } return this.ftype(A, t, f.t);
  }
  args(n, pt, name, map) { if (n.a.length !== pt.length) err(`${name}() attend ${pt.length} valeur${pt.length > 1 ? 's' : ''}, ${n.a.length} donnée${n.a.length > 1 ? 's' : ''}.`, n); n.a.forEach((a, i) => this.want(pt[i], this.val(a, pt[i]), a, `${name}(), valeur ${i + 1}`)); }
  gen1(f, A, t) { const m = {}; for (const g of [...(f.g || []), ...(A ? [] : [])]) m[g] = fresh(); if (A) A.g.forEach((g, i) => { m[g] = t ? R(t).a[i] : fresh(); }); (f.ig || []).forEach(g => { m[g] = m[g] || fresh(); }); return m; }
  callT(n, hint) {
    const f = n.f;
    if (f.k === 'path' && !(f.s.length === 1 && this.find(f.s[0]))) {
      const s = f.s, last = s[s.length - 1], q = s.length > 1 ? s[s.length - 2] : null;
      if (!q && this.fns.has(last)) { const F = this.fns.get(last), m = this.gen1(F); n.fn = F; this.args(n, F.pt.map(p => subst(p, m)), last); return subst(F.rt, m); }
      if (!q && last in MAXY_FNS) return this.stdCall(n, MAXY_FNS[last], null, last, null, 0);
      if (q) {
        const key = q + '::' + last; if (key in STATIC) return this.stdCall(n, STATIC[key], null, key, null, 0); if (key === 'mem::take') { const t = this.ex(n.a[0]); if (R(t).k !== 'mref') err('mem::take attend « &mut valeur ».', n); n.take = R(t).t; return R(t).t; }
        if (key === 'Self::default' || last === 'default') { const t = q === 'Default' ? (hint || fresh()) : this.ty({ k: 'path', name: q, a: f.tf || [], line: n.line, col: n.col }); if (R(t).k !== 'adt' || !this.adts.get(R(t).n).m.has('default')) { n.def = t; return t; } }
        if (key === 'Vec::from' || key === 'VecDeque::from') { const e = fresh(); this.want(VEC(e), this.val(n.a[0], VEC(e)), n.a[0]); n.js = '$0'; return VEC(e); } if (/^(HashMap|BTreeMap)$/.test(q) && (last === 'from' || last === 'from_iter')) { const a = fresh(), b = fresh(); this.want(VEC(T('tuple', { a: [a, b] })), this.ex(n.a[0]), n.a[0]); n.js = `$.map(${q[0] === 'B' ? 1 : 0},$0)`; return MAP(a, b); } if (/^(HashSet|BTreeSet)$/.test(q) && last === 'from') { const a = fresh(); this.want(VEC(a), this.ex(n.a[0], VEC(a)), n.a[0]); n.js = `$.set(${q[0] === 'B' ? 1 : 0},$0)`; return SET(a); }
        if (INTS.includes(q) && last === 'from') { const t = this.strip(this.ex(n.a[0])); n.js = t.k === 'bool' ? '+$0' : '$0'; return INT(q); } if ((q === 'f32' || q === 'f64') && last === 'from') { this.ex(n.a[0]); n.js = '$0'; return F32; } if (q === 'f32' && FLOAT[last]) { const e = n.a[0]; Object.assign(n, { k: 'mcall', e, n: last, a: n.a.slice(1) }); return this.mcallT(n, hint); }
        const A = this.adts.get(q === 'Self' && this.selfT ? this.selfT.n : q);
        if (A && A.m.has(last)) { const F = A.m.get(last), t = hint && hint.k === 'adt' && hint.n === A.name ? hint : this.inst(A), m = this.gen1(F, A, t); n.st = A; n.fn = F; const pt = F.pt.map(p => subst(p, m)); this.args(n, F.self ? [F.self === 'mut' ? MREF(t) : t, ...pt] : pt, key); return subst(F.rt, m); }
        if (A && !A.std && A.k === 'struct') err(`${A.name} n'a pas de fonction « ${last} ».${[...A.m.keys()].length ? ` Il a : ${[...A.m.keys()].join(', ')}.` : ''}`, n); if (['Instant', 'SystemTime'].includes(q)) err('Utilise time() : secondes depuis le lancement du jeu.', n); if (['fs', 'env', 'process', 'thread', 'net', 'File'].includes(q)) err(`std::${q} n'existe pas dans un jeu. Pour sauvegarder : save("clé", "texte") et load("clé").`, n);
      }
    }
    const t = this.strip(this.ex(f)); if (t.k === 'any') { n.a.forEach(a => this.ex(a)); return ANY; } if (t.k !== 'fn') err(`${f.k === 'path' ? `« ${f.s.join('::')} »` : 'Cette valeur'} n'est pas une fonction.`, n); this.args(n, t.a, f.k === 'path' ? f.s[f.s.length - 1] : 'fonction'); return t.r;
  }
  // Petit lecteur des types de la bibliothèque
  st(s, m) {
    s = s.trim(); if (s in m) return m[s]; if (INTS.includes(s)) return INT(s); switch (s) { case 'f32': return F32; case 'bool': return BOOL; case 'str': return STR; case 'char': return CHAR; case '()': return UNIT; case '_': return fresh(); case 'P': return T('any', { pat: true }); case 'A': case 'B': return (m[s] = fresh()); case 'range': return T('range', { t: USIZE }); case 'Vec3': return V3; case 'Object': return OBJ; }
    const split = x => { const a = []; let d = 0, b = 0; for (let j = 0; j <= x.length; j++) { const c = x[j]; if (c === '<' || c === '(') d++; else if (c === ')' || (c === '>' && x[j - 1] !== '-')) d--; if (j === x.length || (c === ',' && !d)) { if (x.slice(b, j).trim()) a.push(x.slice(b, j)); b = j + 1; } } return a; }; let g;
    if ((g = /^fn\((.*)\)->(.*)$/.exec(s))) return FN(split(g[1]).map(x => this.st(x, m)), this.st(g[2], m)); if (s[0] === '(') return T('tuple', { a: split(s.slice(1, -1)).map(x => this.st(x, m)) });
    if ((g = /^(\w+)<(.*)>$/.exec(s))) { const a = split(g[2]).map(x => this.st(x, m)); return { iter: () => IT(a[0]), vec: () => VEC(a[0]), set: () => SET(a[0]), map: () => MAP(a[0], a[1]), mut: () => MREF(a[0]) }[g[1]]?.() || ADT(g[1], a); } return ADT(s);
  }
  stdCall(n, code, m, name, recv) {
    const g = sig(code), env = m || {}; const pt = g.args.map(a => this.st(a, env)); if (n.a.length !== pt.length) err(`${name}() attend ${pt.length} valeur${pt.length > 1 ? 's' : ''}, ${n.a.length} donnée${n.a.length > 1 ? 's' : ''}.`, n);
    n.a.forEach((a, i) => { let p = pt[i]; const rp = R(p); if (rp.k === 'fn') { const t = this.ex(a, rp); this.want(rp, t, a, `${name}()`); return; } const t = this.val(a, p); const rt = this.strip(t); if (rp.k === 'iter' && ['vec', 'map', 'set', 'range'].includes(rt.k)) { this.want(rp.t, this.iterT(t, a), a, `${name}()`); return; } if (rp.k === 'iter' && rt.k === 'adt' && rt.n === 'Option') { unify(rp.t, rt.a[0]); a.optit = true; return; } if (R(p).k !== 'mref' && R(t).k === 'mref' && scalar(R(t).t)) { if (unify(p, R(t).t)) { a.der = true; return; } } this.want(p, t, a, `${name}(), valeur ${i + 1}`); });
    n.js = g.js; n.place = g.place; n.rk = recv; return this.st(g.ret, env);
  }
  table(t) { const S = { S: t }; switch (t.k) { case 'float': return [FLOAT, S]; case 'int': return [INTM, S]; case 'var': return t.lit === 'float' ? [FLOAT, S] : t.lit === 'int' ? [INTM, S] : null; case 'str': return [STRM, S]; case 'char': return [CHARM, S]; case 'vec': return [VECM, { ...S, E: t.t, M: this.elm(t.t) }]; case 'iter': case 'range': return [ITM, { ...S, E: t.t }]; case 'map': return [MAPM, { ...S, K: t.a, V: t.b, N: this.elm(t.b) }]; case 'set': return [SETM, { ...S, E: t.t }]; case 'adt': if (t.n === 'Option') return [OPTM, { ...S, E: t.a[0], M: this.elm(t.a[0]) }]; if (t.n === 'Result') return [RESM, { ...S, E: t.a[0], F: t.a[1] }]; if (t.n === 'Vec3') return [V3M, S]; if (t.n === 'Object') return [OBJM, S]; if (t.n === 'Entry') return [ENTM, { ...S, V: t.a[1], N: this.elm(t.a[1]) }]; } return null; }
  mcallT(n, hint) {
    const rt = this.ex(n.e); let t = this.strip(rt); const m = n.n;
    if (t.k === 'adt' && !this.adts.get(t.n)?.std && t.n !== 'Formatter') {
      const A = this.adts.get(t.n), F = A.m.get(m);
      if (F) { if (!F.self) err(`${m} est une fonction de ${A.name} : écris ${A.name}::${m}(…).`, n); if (F.self === 'mut') this.mutable(n.e, m); const g = this.gen1(F, A, t); n.um = F; this.args(n, F.pt.map(p => subst(p, g)), m); return subst(F.rt, g); }
      if (m === 'clone') { if (!A.derive.includes('Clone')) err(`Ajoute #[derive(Clone)] à ${A.name} pour utiliser .clone().`, n); n.js = '$.clone(#)'; return t; } if (m === 'to_string' && (A.m.has('fmt'))) { n.js = '$.disp(#)'; return STR; } const f = A.k === 'struct' && A.f.find(x => x.name === m); if (f && R(f.t).k === 'fn') { n.ff = true; const ft = R(f.t); this.args(n, ft.a, m); return ft.r; }
      const near = this.near(m, [...A.m.keys()]); err(`${A.name} n'a pas de méthode « ${m} ».${f ? ' C\'est un champ : enlève les parenthèses.' : near ? ` Tu voulais dire « ${near} » ?` : ''}`, n);
    }
    if (t.k === 'adt' && t.n === 'Formatter') { if (m === 'write_str') { this.args(n, [STR], m); n.js = '$.fw(#,$0)'; return RES(UNIT, ANY); } err(`Formatter.${m}() n'est pas pris en charge : utilise write!(f, …).`, n); }
    if (t.k === 'any') { n.a.forEach(a => this.ex(a)); n.dyn = true; const c = [...this.traits.values()].flatMap(x => x.items).find(f => f.name === m); if (c) return c.rt || (() => { const g = this.gen; this.gen = new Set(); try { return this.ty(c.ret); } catch { return ANY; } finally { this.gen = g; } })(); return ANY; }
    if (t.k === 'range') unify(t.t, fresh('int'));
    if (t.k === 'range' && m === 'contains') { this.want(t.t, this.ex(n.a[0], t.t), n.a[0]); n.js = '#.has($0)'; return BOOL; }
    const tb = this.table(t); if (!tb) err(isVar(t) ? `Type inconnu : précise-le avec « let nom: Type » avant .${m}().` : `${tname(t)} n'a pas de méthode « ${m} ».`, n);
    const [L, env] = tb;
    if (!Object.hasOwn(L, m)) { if (t.k === 'vec' && Object.hasOwn(ITM, m)) err(`Ajoute .iter() avant .${m}().`, n); const near = this.near(m, Object.keys(L)); err(`${tname(t)} n'a pas de méthode « ${m} ».${near ? ` Tu voulais dire « ${near} » ?` : t.n === 'Object' ? ` Méthodes de l'objet : ${Object.keys(OBJM).slice(0, 14).join(', ')}… ${PRELUDE_NOTE}` : ''}`, n); }
    if (m === 'clone' && t.k === 'vec' && !this.derives(t.t, 'Clone')) err(`Ajoute #[derive(Clone)] à ${tname(t.t)}.`, n);
    if (m === 'parse') { let to = n.tf ? this.ty(n.tf[0]) : hint && hint.k === 'adt' && hint.n === 'Result' ? hint.a[0] : fresh(); n.parse = to; return RES(to, STR); }
    if (m === 'collect') { let to = n.tf ? this.ty(n.tf[0]) : hint && !isVar(hint) ? hint : null; if (!to) err('Précise le résultat : .collect::<Vec<_>>() ou let nom: Vec<_> = …', n); const r = R(to); if (r.k === 'vec') this.want(r.t, t.t, n, 'collect'); else if (r.k === 'map') this.want(T('tuple', { a: [r.a, r.b] }), t.t, n, 'collect'); else if (r.k === 'set') this.want(r.t, t.t, n, 'collect'); else if (r.k !== 'str') err(`collect ne sait pas fabriquer ${tname(r)}.`, n); n.into = r; return r; }
    if (m === 'unwrap_or_default' || m === 'or_default') { const e = m === 'or_default' ? t.a[1] : t.a[0]; n.dflt = e; return m === 'or_default' ? this.elm(e) : e; }
    if (['sum', 'product'].includes(m) && n.tf) unify(t.t, this.ty(n.tf[0]));
    const g = sig(L[m]); if (g.place || /^(push|pop|insert|remove|clear|sort|retain|reverse|truncate|extend|append|swap|drain|dedup|iter_mut|get_mut|first_mut|last_mut|values_mut|entry|as_mut|take|replace|get_or_insert|resize|fill|rotate)/.test(m) && ['vec', 'map', 'set', 'adt'].includes(t.k) && !(t.k === 'adt' && t.n === 'Entry') && !['iter'].includes(t.k)) this.mutable(n.e, m);
    if (t.k === 'adt' && t.n === 'Object' && /^(translate|move_forward|rotate|physics|jump|velocity)/.test(m)) n.need3d = true;
    return this.stdCall(n, L[m], env, m, t);
  }
  slitT(n) {
    const V = this.variant(n.path, n); if (!V) err(`Type inconnu : « ${n.path.s.join('::')} ».`, n); const [A, v] = V; if (A.std && A.name !== 'Vec3') err(`${A.name} ne se construit pas ainsi.`, n); const t = this.selfT && n.path.s[0] === 'Self' ? this.selfT : this.inst(A); n.A = A; n.vr = v; const seen = new Set();
    for (const f of n.f) { const d = v.f.find(x => x.name === f.name); if (!d) { const near = this.near(f.name, v.f.map(x => x.name)); err(`${v.name} n'a pas de champ « ${f.name} ».${near ? ` Tu voulais dire « ${near} » ?` : ''}`, f); } if (seen.has(f.name)) err(`Le champ « ${f.name} » est donné deux fois.`, f); seen.add(f.name); const ft = this.ftype(A, t, d.t); this.want(ft, this.val(f.e, ft), f.e, `Champ ${f.name}`); }
    if (n.base) this.want(t, this.ex(n.base, t), n.base); else { const miss = v.f.filter(x => !seen.has(x.name)); if (miss.length) err(`${v.name} : il manque ${miss.map(x => x.name).join(', ')}.`, n); } return t;
  }
  fmtT(n, a, named) {
    const f = a[0]; if (!f || f.k !== 'str') err('Le premier argument doit être un texte entre guillemets.', n); const parts = []; const s = f.v; let buf = '', i = 0, pos = 0; const rest = a.slice(1), used = new Set();
    while (i < s.length) { if (s[i] === '{') { if (s[i + 1] === '{') { buf += '{'; i += 2; continue; } const e = s.indexOf('}', i); if (e < 0) err('« { » sans « } » dans le texte. Pour écrire une accolade : {{', f); const [nm, spec = ''] = (([x, ...y]) => [x, y.join(':')])(s.slice(i + 1, e).split(':')); if (buf) parts.push(buf); buf = ''; let x; const k = nm.trim(); if (k === '') { x = rest[pos]; used.add(pos); pos++; if (!x) err(`Il manque une valeur pour {} n° ${pos}.`, f); } else if (/^\d+$/.test(k)) { x = rest[+k]; used.add(+k); if (!x) err(`Il n'y a pas de valeur n° ${k}.`, f); } else if (named && named[k]) x = named[k]; else { if (!/^[A-Za-z_\u00c0-\u024f][\w\u00c0-\u024f]*$/.test(k)) err(`« {${k}} » : seul un nom de variable est accepté dans les accolades. Écris {} et ajoute ${k} après le texte.`, f); x = { k: 'path', s: [k], line: f.line, col: f.col }; } const sp = /^(?:(.)?([<>^]))?(\+)?(#)?(0)?(\d+|\w+\$)?(?:\.(\d+|\w+\$))?(\??)$/.exec(spec); if (!sp) err(`Format « {:${spec}} » inconnu.`, f); if (!x.t) this.ex(x); const t = this.strip(x.t); if (!sp[8] && ['vec', 'map', 'set', 'tuple'].includes(t.k)) err(`${tname(t)} s'affiche avec {:?}.`, f); if (t.k === 'adt' && t.n !== 'Object') { const A = this.adts.get(t.n); if (!sp[8] && !A.m.has('fmt')) err(`${tname(t)} s'affiche avec {:?} (et #[derive(Debug)]), ou en écrivant impl Display.`, f); if (sp[8] && !A.derive.includes('Debug')) err(`Ajoute #[derive(Debug)] à ${t.n} pour l'afficher avec {:?}.`, f); } parts.push({ x, fill: sp[1], al: sp[2], plus: sp[3], zero: sp[5], w: sp[6], p: sp[7], dbg: !!sp[8], alt: sp[4] }); i = e + 1; } else if (s[i] === '}' && s[i + 1] === '}') { buf += '}'; i += 2; } else buf += s[i++]; } if (buf) parts.push(buf);
    rest.forEach((x, j) => { if (!used.has(j)) err('Cette valeur n\'est pas utilisée dans le texte : il manque {}.', x); }); n.parts = parts;
  }
  macT(n) {
    switch (n.name) {
      case 'format': this.fmtT(n, n.a, n.named); return STR; case 'println': case 'print': case 'eprintln': case 'eprint': case 'dbg': if (n.a.length) this.fmtT(n, n.a, n.named); else n.parts = []; return UNIT; case 'write': case 'writeln': this.ex(n.a[0]); if (n.a.length > 1) this.fmtT(n, n.a.slice(1), n.named); else n.parts = []; return RES(UNIT, ANY);
      case 'panic': case 'todo': case 'unreachable': case 'unimplemented': if (n.a.length) this.fmtT(n, n.a, n.named); else n.parts = [{ panic: 'ce code ne devait pas être atteint', todo: 'pas encore écrit', unimplemented: 'pas encore écrit', unreachable: 'ce code ne devait pas être atteint' }[n.name]]; return NEVER;
      case 'assert': case 'debug_assert': this.want(BOOL, this.ex(n.a[0], BOOL), n.a[0]); if (n.a.length > 1) this.fmtT(n, n.a.slice(1), n.named); return UNIT; case 'assert_eq': case 'assert_ne': case 'debug_assert_eq': { const t = this.ex(n.a[0]); this.want(t, this.ex(n.a[1], t), n.a[1]); if (n.a.length > 2) this.fmtT(n, n.a.slice(2), n.named); return UNIT; }
      case 'matches': { const t = this.ex(n.e); this.scope(() => { this.bind(n.pat, t, false); if (n.g) this.cond(n.g); }); return BOOL; } case 'prove': n.ck = this.contract(n.clause, this.curFn, false, 'prove!'); return UNIT;
    } err(`Macro inconnue : ${n.name}!. Macros : format!, println!, vec!, assert!, assert_eq!, matches!, panic!, todo!, prove!.`, n);
  }
  // ---------- Contrats : la partie simple d'AnTT (comparaisons, calcul, et / ou) devient un contrôle pendant le jeu
  contract(c, f, post = false, what) {
    const toks = c.text.match(/[A-Za-z_\u00c0-\u024f][\w\u00c0-\u024f]*(?:\.(?:now|old|new|[A-Za-z_]\w*|\d+))*|\d+\.\d+|\d+|<=|>=|==|!=|&&|\|\||->|[^\s]/g) || []; let i = 0, old = false; const bad = () => { throw new Error('x'); };
    const eat = (...v) => (v.includes(toks[i]) ? toks[i++] : null);
    const atom = () => {
      if (eat('(')) { const r = imp(); if (!eat(')')) bad(); return `(${r})`; } if (eat('-')) return `(-${atom()})`; if (eat('¬')) return `!(${atom()})`; const t = toks[i++]; if (t == null) bad(); if (/^\d/.test(t)) return t; if (t === 'true' || t === 'false') return t; if (t === 'length') return `$.clen(${atom()})`; if (t === 'abs') return `Math.abs(${atom()})`; if (t === 'pos') return atom(); if (!/^[A-Za-z_\u00c0-\u024f]/.test(t)) bad();
      const p = t.split('.'); let js; if (p[0] === 'result') { if (!post) bad(); js = 'r$'; } else { const v = this.find(p[0]); const c2 = this.consts.get(p[0]); if (v) js = v; else if (c2) js = c2; else bad(); } const rest = p.slice(1); let o = false; if (['now', 'old', 'new'].includes(rest[0])) { o = rest[0] === 'old' && post; rest.shift(); } if (o) old = true; return { v: js, o, rest }.v && mk(js, o, rest);
    };
    const mk = (v, o, rest) => `\u0001${this.refs.push({ v, o, rest }) - 1}\u0002`; this.refs = this.refs || [];
    const mul = () => { let a = atom(); for (let o; (o = eat('*', '/', '%'));) { const b = atom(); a = o === '/' ? `(${a}/${b})` : `(${a}${o}${b})`; } return a; }, add = () => { let a = mul(); for (let o; (o = eat('+', '-'));) { if (toks[i] === '+') { i++; const b = mul(); a = `$.cat(${a},${b})`; continue; } const b = mul(); a = `(${a}${o}${b})`; } return a; };
    const cmp = () => { if (toks[i] === '[') bad(); const a = add(); const o = eat('≡', '==', '≢', '!=', '≤', '<=', '≥', '>=', '<', '>'); if (!o) return a; if (toks[i] && /^[ℤℕℝ]$/.test(toks[i])) i++; const b = add(); if (o === '≡' || o === '==') return `$.eq(${a},${b})`; if (o === '≢' || o === '!=') return `!$.eq(${a},${b})`; return `(${a}${{ '≤': '<=', '≥': '>=' }[o] || o}${b})`; };
    const and = () => { let a = cmp(); while (eat('×', '∧', '&&')) a = `(${a}&&${cmp()})`; return a; }, or = () => { let a = and(); while (eat('⊎', '∨', '||')) a = `(${a}||${and()})`; return a; }, imp = () => { const a = or(); if (eat('→', '->')) return `(!(${a})||${imp()})`; return a; };
    let js = null; const keep = this.refs.length; try { js = imp(); if (i < toks.length) js = null; } catch (e) { if (e.message !== 'x') throw e; js = null; } if (js == null) { this.refs.length = keep; this.warn(`Contrat non contrôlé : « ${c.text.slice(0, 70)} » utilise des notions que seul le vrai Rattle sait prouver.`, c); return null; }
    return { js, old, text: c.text, line: c.line, what: what || (post ? 'ensures' : 'requires') };
  }
  ghosts(A) { if (A.gh) return A.gh; A.gh = []; for (const g of A.ghosts || []) { this.fn0(); for (const f of A.f) this.scopes[0].set(f.name, { name: f.name, t: f.t, js: `self.${f.name}`, field: true }); const c = this.contract(g, null); if (c) A.gh.push({ ...c, what: `ghost ${g.name}` }); } return A.gh; }
  ck(c, oldMap) { const js = c.js.replace(/\u0001(\d+)\u0002/g, (_m, k) => { const { v, o, rest } = this.refs[+k]; let b; if (v === 'r$') b = 'r$'; else if (v.k === 'const') b = 'C$' + v.name; else { b = o && oldMap ? oldMap.get(v.js) || v.js : v.js; if (!v.field && R(v.t).k === 'mref') b = `$.d(${b})`; } return b + rest.map(x => `.${x}`).join(''); }); return js.replace(/^\((.*)\)$/, '($1)'); }

  // ======================================================================= JavaScript
  line(s, n) { this.out.push(s); this.map.push(n ? n.line : this.map[this.map.length - 1] || 1); }
  tmp() { return 't$' + ++this.n; }
  emitAll(bodies) {
    this.out = []; this.map = []; for (const A of this.adts.values()) if (!A.std && (A.ghosts || []).length) this.ghosts(A);
    for (const A of this.adts.values()) { if (A.std) continue; this.line(`class ${A.name}$ {`, A); if (A.k === 'struct') this.line(`constructor(${A.f.map((_, i) => 'a' + i).join(',')}){${A.f.map((f, i) => `this[${JSON.stringify(f.name)}]=a${i};`).join('')}}`, A); else this.line('constructor(t,f){this.$=t;if(f)Object.assign(this,f);}', A); for (const f of A.m.values()) if (f.body) this.emitFn(f, A); this.line('}', A); this.line(`$.reg(${A.name}$,${JSON.stringify({ name: A.name, copy: A.derive.includes('Copy'), tuple: !!A.tuple, order: A.k === 'enum' ? A.v.map(v => v.name) : A.f.map(f => f.name) })});`, A); }
    for (const c of this.allConsts()) { this.line(`const C$${c.adt ? c.adt.name + '$' : ''}${c.name}=${this.e(c.e)};`, c); }
    for (const f of this.fns.values()) if (f.body) this.emitFn(f, null);
    const S = this.script, mk = S.m.has('new') ? `${S.name}$.s_new()` : S.m.has('default') ? `${S.name}$.s_default()` : this.dflt(ADT(S.name), S); this.line(`return {name:${JSON.stringify(S.name)},make:()=>${mk},hooks:${JSON.stringify(Object.keys(SCRIPT).filter(h => S.m.has(h)))}};`, S); return { js: this.out.join('\n'), map: this.map };
  }
  emitFn(f, A) {
    this.fnRet = null; const ps = f.params.map(p => (p.pat.k === 'bind' && !p.pat.sub ? p.pat.v.js : this.tmp())), gh = A ? this.ghosts(A) : [], ens = (f.cl.ens || []).filter(Boolean), req = (f.cl.req || []).filter(Boolean); const post = ens.length || (gh.length && f.self === 'mut');
    const head = A ? (f.self ? `m_${f.name}(${ps.join(',')}){const self=this;` : `static s_${f.name}(${ps.join(',')}){`) : `function f_${f.name}(${ps.join(',')}){`; if (f.selfV) { f.selfV.js = 'self'; }
    this.line(head, f); f.params.forEach((p, i) => { if (!(p.pat.k === 'bind' && !p.pat.sub)) this.destructure(p.pat, ps[i]); });
    for (const c of req) this.line(`if(!(${this.ck(c)}))$.broken(${JSON.stringify(c.what)},${JSON.stringify(c.text)},${JSON.stringify(f.name)});`, c);
    if (!post) { this.body(f.body, f); this.line('}', f); return; }
    const oldMap = new Map(); if (ens.some(c => c.old)) { if (f.self) { this.line('const o$self=$.clone(self);', f); oldMap.set('self', 'o$self'); } f.params.forEach(p => { if (p.pat.k === 'bind') { this.line(`const o$${p.pat.v.js}=$.clone($.d(${p.pat.v.js}));`, f); oldMap.set(p.pat.v.js, 'o$' + p.pat.v.js); } }); }
    this.line('const r$=(()=>{', f); this.body(f.body, f); this.line('})();', f); for (const c of ens) { let js = this.ck(c, oldMap); for (const [k, v] of oldMap) js = js.split(`$.d(${v})`).join(v); this.line(`if(!(${js}))$.broken(${JSON.stringify(c.what)},${JSON.stringify(c.text)},${JSON.stringify(f.name)});`, c); }
    if (f.self === 'mut') for (const c of gh) this.line(`if(!(${this.ck(c)}))$.broken(${JSON.stringify(c.what)},${JSON.stringify(c.text)},${JSON.stringify(f.name)});`, c); this.line('return r$;}', f);
  }
  body(b, f) { this.stmts(b); if (b.tail) { if (R(f.rt).k === 'tuple' && !R(f.rt).a.length) this.run1(b.tail); else { const v = this.v(b.tail); this.line(`return ${v};`, b.tail); } } }
  stmts(b) {
    for (const s of b.s) {
      if (s.k === 'let') {
        const vs = this.collect(s.pat);
        if (!s.e) { for (const p of vs) this.line(`let ${p.v.js};`, s); continue; } const simple = s.pat.k === 'bind' && !s.pat.sub && !s.pat.isref && !s.pat.ref; const e = this.v(s.e); if (simple) { this.line(`let ${s.pat.v.js}=${e};`, s); continue; } const t = this.tmp(); this.line(`const ${t}=${e};`, s);
        if (s.els) { const c = this.patC(s.pat, t); this.line(`if(!(${c})){`, s); this.run1(s.els); this.line('}', s); } this.destructure(s.pat, t);
      } else if (s.k === 'semi') this.run1(s.e); else if (s.k === 'const') this.line(`const ${s.v.js}=${this.e(s.e)};`, s);
    }
  }
  /** Exécute une expression sans garder sa valeur. */
  run1(n) {
    switch (n.k) {
      case 'block': { const l = n.label ? `${n.label}: ` : ''; this.line(`${l}{`, n); this.stmts(n); if (n.tail) this.run1(n.tail); this.line('}', n); return; } case 'par': return this.run1(n.e);
      case 'if': { const c = this.conds(n.c, n, () => this.run1(n.a)); if (c === null) { this.line('else{', n); if (n.b) this.run1(n.b); this.line('}', n); } else { this.line(`if(!${c}){`, n); if (n.b) this.run1(n.b); this.line('}', n); } return; }
      case 'match': return this.match(n, null); case 'while': case 'loop': case 'for': return this.loopJ(n, null);
      case 'ret': { const v = n.e ? this.v(n.e) : null; this.line(`return ${v ?? ''};`, n); return; } case 'break': { if (n.e) { const v = this.v(n.e); if (n.L.dst) this.line(`${n.L.dst}=${v};`, n); } this.line(`break ${n.L.js};`, n); return; } case 'cont': this.line(`continue ${n.L.js};`, n); return;
    }
    const e = this.e(n); if (e && !/^(?:\w[\w$]*|undefined|-?\d+)$/.test(e)) this.line(`${/^(\{|function|class|\[)/.test(e) ? ';(' + e + ')' : e};`, n);
  }
  /** Conditions, avec « if let » : renvoie null quand un simple if suffit, sinon le drapeau « c'est passé ». */
  conds(c, n, then) {
    const parts = c.k === 'conds' ? c.a : [c]; const only = parts.length === 1; const x = parts[0];
    if (only && x.k !== 'letc') { const e = this.e(x); this.line(`if(${e}){`, n); then(); this.line('}', n); return null; } const ok = this.tmp(); this.line(`let ${ok}=false;`, n); let d = 0;
    for (const p of parts) { if (p.k === 'letc') { const t = this.tmp(); this.line(`const ${t}=${this.e(p.e)};`, p); this.line(`if(${this.patC(p.pat, t)}){`, p); this.destructure(p.pat, t); } else { const e = this.e(p); this.line(`if(${e}){`, p); } d++; } this.line(`${ok}=true;`, n); then(); this.line('}'.repeat(d), n); return ok;
  }
  match(n, dst) {
    const t = this.tmp(); this.line(`const ${t}=${this.e(n.e)};`, n); const l = 'm$' + ++this.n; this.line(`${l}:{`, n);
    for (const a of n.arms) { this.line(`if(${this.patC(a.pat, t)}){`, a); this.destructure(a.pat, t); const run = () => { if (dst) this.into(a.body, dst); else this.run1(a.body); this.line(`break ${l};`, a); }; if (a.g) this.conds(a.g, a, run); else run(); this.line('}', a); } this.line('}', n);
  }
  into(n, dst) { const t = R(n.t); if (t.k === 'never') { this.run1(n); return; } if (n.k === 'block') { this.line('{', n); this.stmts(n); if (n.tail) this.into(n.tail, dst); this.line('}', n); return; } if (n.k === 'if' && n.b) { const c = this.conds(n.c, n, () => this.into(n.a, dst)); this.line(c === null ? 'else{' : `if(!${c}){`, n); this.into(n.b, dst); this.line('}', n); return; } if (n.k === 'match') { this.match(n, dst); return; } const v = this.v(n); this.line(`${dst}=${v};`, n); }
  loopJ(n, dst) {
    n.L.dst = dst; const l = n.L.js; if (n.k === 'loop') { this.line(`${l}:for(;;){$.tick();`, n); this.run1(n.b); this.line('}', n); return; }
    if (n.k === 'while') { const k = this.out.length; this.line(`${l}:for(;;){$.tick();`, n); const c = this.conds(n.c, n, () => this.run1(n.b)); this.line(c === null ? 'else break;}' : `if(!${c})break;}`, n); void k; return; }
    const it = R(n.e.t), bind = this.collect(n.pat), simple = n.pat.k === 'bind' && !n.pat.sub || n.pat.k === 'any';
    if (it.k === 'range' && n.e.k === 'range' && n.e.hi && simple && !isVar(it.t)) { const a = n.e.lo ? this.v(n.e.lo) : '0', hi = this.tmp(); const lo = this.tmp(); this.line(`const ${lo}=${a},${hi}=${this.v(n.e.hi)};`, n); const i = this.tmp(); this.line(`${l}:for(let ${i}=${lo};${i}${n.e.incl ? '<=' : '<'}${hi};${i}++){$.tick();${bind.length ? `let ${bind[0].v.js}=${i};` : ''}`, n); this.run1(n.b); this.line('}', n); return; }
    const m = it.k === 'mref', x = this.tmp(), src = this.e(n.e); this.line(`${l}:for(const ${x} of ${m ? '$.itm' : '$.it'}(${src})){$.tick();`, n); this.destructure(n.pat, x); this.run1(n.b); this.line('}', n);
  }
  // ---------- Motifs en JavaScript
  patC(p, js) {
    switch (p.k) {
      case 'any': case 'rest': return 'true'; case 'bind': return p.sub && p.sub.k !== 'rest' ? this.patC(p.sub, js) : 'true'; case 'deref': return this.patC(p.p, js); case 'lit': return `$.d(${js})===${this.e(p.e)}`; case 'or': return `(${p.a.map(a => this.patC(a, js)).join('||')})`;
      case 'range': return [p.lo && `$.d(${js})>=${this.e(p.lo)}`, p.hi && `$.d(${js})${p.incl ? '<=' : '<'}${this.e(p.hi)}`].filter(Boolean).join('&&'); case 'tuple': return this.all(p.a.filter(a => a.k !== 'rest').map(a => this.patC(a, `${js}[${a.at}]`)));
      case 'slice': { const r = p.a.findIndex(a => a.k === 'rest' || a.slice), k = p.a.length; return this.all([r < 0 ? `${js}.length===${k}` : `${js}.length>=${k - 1}`, ...p.a.map((a, i) => (a.k === 'rest' || a.slice ? 'true' : this.patC(a, `${js}[${r >= 0 && i > r ? `${js}.length-${k - i}` : i}]`)))]); }
      case 'cst': if (p.val) return `$.eq(${js},${this.e(p.path)})`; return p.A.k === 'struct' ? 'true' : `${js}.$===${JSON.stringify(p.vr.name)}`; case 'ts': return this.all([p.A.k === 'struct' ? 'true' : `${js}.$===${JSON.stringify(p.vr.name)}`, ...p.a.filter(a => a.k !== 'rest').map(a => this.patC(a, `${js}[${a.at}]`))]); case 'st': return this.all([p.A.k === 'struct' ? 'true' : `${js}.$===${JSON.stringify(p.vr.name)}`, ...p.f.map(f => this.patC(f.p, `${js}.${f.name}`))]);
    }
  }
  all(a) { a = a.filter(x => x !== 'true'); return a.length ? a.join('&&') : 'true'; }
  destructure(p, js, place) {
    switch (p.k) {
      case 'bind': if (p.slice) return; if (p.isref && place) this.line(`let ${p.v.js}=$.ref(()=>${js},v=>{${js}=v;});`, p); else this.line(`let ${p.v.js}=${this.isCopy(p.v.t) && !scalar(p.v.t) ? `$.copy(${js})` : js};`, p); if (p.sub) this.destructure(p.sub, js, place); return; case 'deref': return this.destructure(p.p, js, place); case 'tuple': case 'ts': for (const a of p.a) if (a.k !== 'rest') this.destructure(a, `${js}[${a.at}]`, true); return; case 'st': for (const f of p.f) this.destructure(f.p, `${js}.${f.name}`, true); return;
      case 'slice': { const r = p.a.findIndex(a => a.k === 'rest' || a.slice), k = p.a.length; p.a.forEach((a, i) => { if (a.k === 'rest') return; if (a.slice) this.line(`let ${a.v.js}=${js}.slice(${i},${js}.length-${k - 1 - i});`, p); else this.destructure(a, `${js}[${r >= 0 && i > r ? `${js}.length-${k - i}` : i}]`, true); }); return; }
      case 'or': { const vs = this.collect(p); if (!vs.length) return; for (const v of vs) this.line(`let ${v.v.js};`, p); p.a.forEach((a, i) => { this.line(`${i ? 'else ' : ''}if(${this.patC(a, js)}){`, p); const k = this.out.length; this.destructure(a, js, place); for (let j = k; j < this.out.length; j++) this.out[j] = this.out[j].replace(/^let /, ''); this.line('}', p); }); }
    }
  }
  // ---------- Expressions : e() rend du JavaScript, v() ajoute la copie des types Copy
  isPlace(n) { return n.k === 'path' ? !!n.v || !!n.c || !!n.ac : n.k === 'fld' || (n.k === 'idx' && !n.slice) || n.k === 'deref' || (n.k === 'par' && this.isPlace(n.e)); }
  v(n) { const e = this.e(n), t = R(n.t); return this.isPlace(n) && !scalar(t) && this.isCopy(t) ? `$.copy(${e})` : e; }
  /** Plusieurs valeurs : si l'une a besoin d'instructions avant elle, les précédentes sont mises de côté dans l'ordre. */
  list(ns, f = n => this.v(n)) { const r = []; for (let i = 0; i < ns.length; i++) { const k = this.out.length, e = f(ns[i], i); if (this.out.length > k) for (let j = 0; j < i; j++) if (!/^(?:[\w$]+|-?[\d.]+|"(?:[^"\\]|\\.)*")$/.test(r[j]) || (ns[j].k === 'path' && ns[j].v && ns[j].v.mut && scalar(ns[j].t))) { const t = this.tmp(); this.out.splice(k, 0, `const ${t}=${r[j]};`); this.map.splice(k, 0, ns[j].line); r[j] = t; } r.push(e); } return r; }
  arg(n) { let e = this.v(n); if (n.der) e = `$.d(${e})`; if (n.optit) e = `(${e}.$==="Some"?[${e}[0]]:[])`; return e; }
  hoist(n) { const t = R(n.t); if (t.k === 'never') { this.run1(n); return 'undefined'; } if (t.k === 'tuple' && !t.a.length) { this.run1(n); return 'undefined'; } const d = this.tmp(); this.line(`let ${d};`, n); if (n.k === 'loop') this.loopJ(n, d); else this.into(n, d); return d; }
  num(v) { return v < 0 || Object.is(v, -0) ? `(${v})` : String(v); }
  kind(t) { t = R(t); return t.k === 'int' ? t.n : t.lit === 'int' ? 'i32' : t.lit === 'float' || t.k === 'float' ? 'f' : t.k; }
  arith(op, a, b, t, n) { const k = this.kind(t); if (k === 'f' || k === 'any') return `(${a}${op}${b})`; if (k === 'str') return `(${a}+${b})`; if (k === 'bool') return { '&': `(${a}&&${b})`, '|': `(${a}||${b})`, '^': `(${a}!==${b})` }[op]; const q = JSON.stringify(k); if (op === '/' || op === '%') return `$.${op === '/' ? 'div' : 'rem_'}(${a},${b})`; if ('&|^'.includes(op) || op === '<<' || op === '>>') return `$.bits(${a},${JSON.stringify(op)},${b},${q})`; return `$.int(${a}${op}${b},${q})`; }
  fmt(n) { const x = n.parts.filter(p => typeof p !== 'string'), w = [...new Set(x.flatMap(p => [p.w, p.p].filter(s => s && s.endsWith('$')).map(s => s.slice(0, -1))))]; const vs = this.list(x.map(p => p.x), y => { let e = this.e(y); if (R(y.t).k === 'mref') e = `$.d(${e})`; return e; }); let i = 0; const N = s => (s == null ? 'null' : s.endsWith('$') ? 'null' : s); void w; if (!n.parts.length) return '""'; return n.parts.map(p => { if (typeof p === 'string') return JSON.stringify(p); const e = vs[i++], fl = this.kind(this.strip(p.x.t)) === 'f'; if (!p.w && !p.p && !p.dbg && !p.plus) return `$.disp(${e})`; return `$.fmt(${e},${JSON.stringify({ fill: p.fill, al: p.al, plus: !!p.plus, zero: !!p.zero, dbg: p.dbg, alt: !!p.alt, fl })},${N(p.w)},${N(p.p)})`; }).join('+').replace(/^(?!")/, '""+'); }
  dflt(t, n) { t = R(t); switch (t.k) { case 'int': case 'float': return '0'; case 'bool': return 'false'; case 'str': return '""'; case 'char': return '"\\0"'; case 'vec': return '[]'; case 'map': return '$.map()'; case 'set': return '$.set()'; case 'tuple': return `$.tup(${t.a.map(x => this.dflt(x, n)).join(',')})`; case 'var': return t.lit ? '0' : err('Type inconnu pour la valeur par défaut.', n); case 'adt': { if (t.n === 'Option') return '$.none()'; if (t.n === 'Vec3') return '$.v3(0,0,0)'; const A = this.adts.get(t.n); if (A.m.has('default')) return `${A.name}$.s_default()`; if (A.derive.includes('Default')) { if (A.k === 'struct') return `new ${A.name}$(${A.f.map(f => this.dflt(this.ftype(A, t, f.t), n)).join(',')})`; const d = A.v.find(v => v.def); if (d) return `new ${A.name}$(${JSON.stringify(d.name)})`; } err(`${t.n} n'a pas de valeur par défaut : ajoute #[derive(Default)].`, n); } } err(`${tname(t)} n'a pas de valeur par défaut.`, n); }
  mk(A, v, vals) { if (A.name === 'Vec3') return `$.v3(${vals.join(',')})`; if (A.k === 'struct') { const e = `new ${A.name}$(${vals.join(',')})`; const g = this.ghosts(A); if (!g.length) return e; return `$.inv(${e},self=>{${g.map(c => `if(!(${this.ck(c)}))$.broken(${JSON.stringify(c.what)},${JSON.stringify(c.text)},${JSON.stringify(A.name)});`).join('')}})`; } if (A.std) return v.name === 'Some' ? `$.some(${vals[0]})` : v.name === 'None' ? '$.none()' : v.name === 'Ok' ? `$.ok(${vals[0]})` : v.name === 'Err' ? `$.er(${vals[0]})` : `$.ordv(${JSON.stringify(v.name)})`; return `new ${A.name}$(${JSON.stringify(v.name)}${vals.length ? `,{${vals.map((x, i) => `${JSON.stringify(v.f[i].name)}:${x}`).join(',')}}` : ''})`; }
  /** Une place modifiable sans effet de bord : les morceaux calculés sont mis de côté. */
  place(n) {
    if (n.k === 'par') return this.place(n.e); if (n.k === 'path') return this.e(n); if (n.k === 'deref') { const t = R(n.e.t), e = this.place(n.e); return t.k === 'mref' ? (scalar(t.t) ? `${e}.v` : e) : e; } if (n.k === 'fld') return `${this.base(n.e)}${/^\d/.test(n.n) ? `[${n.n}]` : '.' + n.n}`;
    if (n.k === 'idx') { const b = this.base(n.e), t = this.strip(n.e.t), i = this.tmp(); if (t.k === 'map') return `${b}.at(${this.v(n.i)}).v`; this.line(`const ${i}=$.ix(${b},${this.v(n.i)});`, n); return `${b}[${i}]`; } const t = this.tmp(); this.line(`let ${t}=${this.e(n)};`, n); return t;
  }
  base(n) { const t = R(n.t), e = this.isPlace(n) ? this.place(n) : (() => { const x = this.tmp(); this.line(`const ${x}=${this.e(n)};`, n); return x; })(); return t.k === 'mref' && scalar(t.t) ? `${e}.v` : e; }
  mref(n) { const t = R(n.t); const s = t.k === 'mref' ? t : null; if (s) return this.e(n); const p = this.place(n); if (scalar(t)) return `$.ref(()=>${p},v=>{${p}=v;})`; if (t.k === 'any' || t.k === 'var') return `$.ref(()=>${p},v=>{${p}=v;},1)`; return p; }
  e(n) {
    switch (n.k) {
      case 'num': return this.num(n.v); case 'str': case 'char': return JSON.stringify(n.v); case 'bool': return String(n.v); case 'par': return `(${this.e(n.e)})`; case 'tup': return n.a.length ? `$.tup(${this.list(n.a).join(',')})` : 'undefined'; case 'arr': return `[${this.list(n.a).join(',')}]`; case 'rep': { const [e, k] = this.list([n.e, n.n]); return `$.rep(()=>$.clone(${e}),${k})`; }
      case 'range': { const a = this.list([n.lo, n.hi].filter(Boolean)); return `$.range(${n.lo ? a.shift() : 'null'},${n.hi ? a.shift() : 'null'},${!!n.incl})`; }
      case 'path': { if (n.v) return n.v.js; if (n.c) return 'C$' + n.c.name; if (n.ac) return `C$${n.ac.name}$${n.s[n.s.length - 1]}`; if ('num' in n) return Number.isNaN(n.num) ? 'NaN' : this.num(n.num); if (n.f) return 'f_' + n.f.name; if (n.af) return n.af.self ? `((s,...a)=>s.m_${n.af.name}(...a))` : `${n.am.name}$.s_${n.af.name}`; if (n.v3c) return n.v3c === 'UP' ? '$.v3(0,1,0)' : '$.v3(0,0,0)'; if (n.mx) { const g = sig(MAXY_FNS[n.mx]); return `((${g.args.map((_, i) => 'a' + i).join(',')})=>${this.tpl(g.js, '', g.args.map((_, i) => 'a' + i))})`; } if (n.ctor) return `((...a)=>${this.mk(n.A, n.vr, n.vr.f.map((_, i) => `a[${i}]`))})`; return this.mk(n.A, n.vr, []); }
      case 'if': case 'match': case 'while': case 'for': case 'loop': case 'ret': case 'break': case 'cont': return this.hoist(n); case 'block': if (!n.s.length && n.tail) return this.v(n.tail); return this.hoist(n);
      case 'ref': return n.mut ? this.mref(n.e) : (() => { const e = this.e(n.e), t = R(n.e.t); return t.k === 'mref' && scalar(t.t) ? `$.d(${e})` : e; })();
      case 'deref': { const t = R(n.e.t), e = this.e(n.e); return t.k === 'mref' ? (scalar(t.t) ? `${e}.v` : R(t.t).k === 'any' || R(t.t).k === 'var' ? `$.d(${e})` : e) : e; }
      case 'un': { const t = this.strip(n.e.t); let e = this.e(n.e); if (R(n.e.t).k === 'mref' && scalar(t)) e = `$.d(${e})`; if (n.op === '!') return t.k === 'bool' ? `!${e}` : `$.not(${e},${JSON.stringify(this.kind(t))})`; if (n.m) return `${e}.m_neg()`; if (n.v3) return `$.v3(-${e}.x,-${e}.y,-${e}.z)`; return `(-${e})`; }
      case 'bin': return this.binJ(n); case 'asg': return this.asgJ(n);
      case 'as': { const f = R(n.from), t = R(n.to); let e = this.e(n.e); if (R(n.e.t).k === 'mref') e = `$.d(${e})`; if (f.k === 'adt') { const A = this.adts.get(f.n); let k = -1; const m = {}; for (const v of A.v) { k = v.disc ? Number(v.disc.k === 'un' ? -v.disc.e.v : v.disc.v) : k + 1; m[v.name] = k; } return `(${JSON.stringify(m)})[${e}.$]`; } if (t.k === 'char') return `String.fromCodePoint(${e})`; if (f.k === 'char') e = `${e}.codePointAt(0)`; else if (f.k === 'bool') e = `(${e}?1:0)`; if (t.k === 'float') return e; return f.k === 'float' || f.lit === 'float' ? `$.f2i(${e},${JSON.stringify(t.n)})` : `$.i2i(${e},${JSON.stringify(t.n)})`; }
      case 'fld': { const b = this.e(n.e); return /^\d/.test(n.n) ? `${b}[${n.n}]` : `${b}.${n.n}`; }
      case 'idx': { const t = this.strip(n.e.t); const [a, i] = this.list([n.e, n.i], x => this.e(x)); if (n.slice) return t.k === 'str' ? `$.sslice(${a},${i})` : `$.slice(${a},${i})`; return t.k === 'map' ? `${a}.at(${i}).v` : `${/^[\w$.]+$/.test(a) ? `${a}[$.ix(${a},${i})]` : `$.at(${a},${i})`}`; }
      case 'call': return this.callJ(n); case 'mcall': return this.mcallJ(n);
      case 'slit': { const vs = this.list(n.f.map(f => f.e)), m = new Map(n.f.map((f, i) => [f.name, vs[i]])); let b = null; if (n.base) { b = this.tmp(); this.line(`const ${b}=${this.e(n.base)};`, n); } return this.mk(n.A, n.vr, n.vr.f.map(f => (m.has(f.name) ? m.get(f.name) : `$.copy(${b}.${f.name})`))); }
      case 'mac': return this.macJ(n); case 'try': { const t = this.tmp(); this.line(`const ${t}=${this.e(n.e)};`, n); this.line(`if(${t}.$==="None"||${t}.$==="Err")return ${t};`, n); return `${t}[0]`; }
      case 'clo': { const ps = n.a.map(p => (p.pat.k === 'bind' && !p.pat.sub ? p.pat.v.js : this.tmp())), so = this.out, sm = this.map; this.out = []; this.map = []; n.a.forEach((p, i) => { if (!(p.pat.k === 'bind' && !p.pat.sub)) this.destructure(p.pat, ps[i]); }); const rt = R(R(n.t).r); let last; if (rt.k === 'tuple' && !rt.a.length) { this.run1(n.b); last = ''; } else if (R(n.b.t).k === 'never') { this.run1(n.b); last = ''; } else last = `return ${this.v(n.b)};`; const body = this.out.join(' '); this.out = so; this.map = sm; return `((${ps.join(',')})=>{${body}${last}})`; }
    } err(`Expression non traduite (${n.k}).`, n);
  }
  binJ(n) {
    const { op } = n; if (op === '&&' || op === '||') { const a = this.e(n.a), k = this.out.length, b = this.e(n.b); if (this.out.length === k) return `(${a}${op}${b})`; const o = this.out.splice(k), m = this.map.splice(k), t = this.tmp(); this.line(`let ${t}=${a};`, n); this.line(`if(${op === '&&' ? '' : '!'}${t}){`, n); this.out.push(...o); this.map.push(...m); this.line(`${t}=${b};}`, n); return t; }
    let [a, b] = this.list([n.a, n.b]); if (n.da) a = `$.d(${a})`; if (n.db) b = `$.d(${b})`;
    if (n.ct) { const t = R(n.ct); if (scalar(t)) return `(${a}${op === '==' ? '===' : op === '!=' ? '!==' : op}${b})`; if (op === '==') return `$.eq(${a},${b})`; if (op === '!=') return `!$.eq(${a},${b})`; return `($.cmpn(${a},${b})${op}0)`; }
    if (n.m) return `${a}.m_${n.m}(${b})`; if (n.v3) return `$.v3op(${a},${JSON.stringify(op)},${b})`; return this.arith(op, a, b, n.a.t.k === 'mref' ? this.strip(n.a.t) : n.t, n);
  }
  asgJ(n) {
    const l = n.l.k === 'par' ? n.l.e : n.l; if (l.k === 'tup') { const t = this.tmp(); this.line(`const ${t}=${this.v(n.r)};`, n); l.a.forEach((x, i) => { if (!(x.k === 'path' && x.s[0] === '_')) this.line(`${this.place(x)}=${t}[${i}];`, n); }); return 'undefined'; }
    const lt = R(l.t), p = this.place(l); let k = this.out.length, r = this.v(n.r); if (n.db) r = `$.d(${r})`; void k;
    if (n.op === '=') { if (l.k === 'deref') { const it = R(l.e.t), inner = it.k === 'mref' ? R(it.t) : it; if (!scalar(inner)) return `$.set(${p},${r})`; } return `${p}=${r}`; }
    const o = n.op.slice(0, -1), s = this.strip(lt); if (n.m) return `${p}.m_${n.m}(${r})`; if (n.m2) return l.k === 'deref' ? `$.set(${p},${p}.m_${n.m2}(${r}))` : `${p}=${p}.m_${n.m2}(${r})`; if (n.v3) return l.k === 'deref' || lt.k === 'mref' ? `$.set(${p},$.v3op(${p},${JSON.stringify(o)},${r}))` : `${p}=$.v3op(${p},${JSON.stringify(o)},${r})`; return `${p}=${this.arith(o, p, r, s, n)}`;
  }
  tpl(js, r, a, kind) { return js.replace(/\$(\d)/g, (_m, i) => a[+i]).replace(/%/g, m => m).replace(/#/g, () => r); }
  callJ(n) {
    if (n.take) { const a = this.e(n.a[0]); return `$.replace(${a},${this.dflt(n.take, n)})`; } if (n.def) return this.dflt(n.def, n); const a = this.list(n.a, x => this.arg(x)); if (n.js) return this.tpl(n.js, '', a); if (n.fn) { if (n.st) return n.fn.self ? `${a[0]}.m_${n.fn.name}(${a.slice(1).join(',')})` : `${n.st.name}$.s_${n.fn.name}(${a.join(',')})`; return `f_${n.fn.name}(${a.join(',')})`; }
    if (n.f.k === 'path' && n.f.ctor) return this.mk(n.f.A, n.f.vr, a); const f = this.e(n.f); return `${f}(${a.join(',')})`;
  }
  mcallJ(n) {
    const rt = R(n.e.t), t = this.strip(rt), cell = rt.k === 'mref' && scalar(rt.t);
    if (n.place) { const p = cell ? `${this.place(n.e)}.v` : this.place(n.e); const a = this.list(n.a, x => this.arg(x)); if (n.js.includes('@r')) return n.js.replace('@r', `$.ref(()=>${p},v=>{${p}=v;})`); return n.js.replace(/\$(\d)/g, (_m, i) => a[+i]).replace(/@/g, () => p); }
    const all = this.list([n.e, ...n.a], (x, i) => (i ? this.arg(x) : this.e(x))); let r = all[0]; const a = all.slice(1); if (cell) r = `$.d(${r})`;
    if (n.um) return `${r}.m_${n.n}(${a.join(',')})`; if (n.ff) return `${r}.${n.n}(${a.join(',')})`; if (n.dyn) return n.n === 'clone' ? `$.clone(${r})` : `$.call(${r},${JSON.stringify(n.n)},[${a.join(',')}])`;
    if (n.parse) { const k = this.kind(n.parse); if (R(n.parse).k === 'var' && !R(n.parse).lit) err('Précise le type : .parse::<i32>() ou .parse::<f32>().', n); return `$.parse(${r},${JSON.stringify(k)})`; } if (n.into) { const c = R(n.into); return c.k === 'vec' ? `[...${r}]` : c.k === 'map' ? `$.map(0,${r})` : c.k === 'set' ? `$.set(0,${r})` : `[...${r}].join("")`; } if (n.dflt) return n.n === 'or_default' ? `${r}.ins(()=>${this.dflt(n.dflt, n)})` : `$.ord_(${r},()=>${this.dflt(n.dflt, n)})`;
    if ((n.js.match(/#/g) || []).length > 1 && !/^[\w$.]+$/.test(r)) { const x = this.tmp(); this.line(`const ${x}=${r};`, n); r = x; } else if (/^-?\d/.test(r)) r = `(${r})`; let js = n.js; if (t.k === 'int' || t.lit === 'int') js = js.replace(/,%\)/g, `,${JSON.stringify(this.kind(t))})`); if (t.k === 'range') r = `${r}`; return this.tpl(js, r, a);
  }
  macJ(n) {
    switch (n.name) {
      case 'format': return this.fmt(n); case 'println': case 'print': case 'dbg': return `$.print(${this.fmt(n)})`; case 'eprintln': case 'eprint': return `$.warn(${this.fmt(n)})`; case 'write': case 'writeln': { const f = this.e(n.a[0]); return `$.fw(${f},${this.fmt(n)}${n.name === 'writeln' ? '+"\\n"' : ''})`; } case 'panic': case 'todo': case 'unreachable': case 'unimplemented': this.line(`$.panic(${this.fmt(n)});`, n); return 'undefined';
      case 'assert': case 'debug_assert': { const c = this.e(n.a[0]); this.line(`if(!${c})$.panic(${n.parts ? this.fmt(n) : JSON.stringify('assert! : la condition est fausse')});`, n); return 'undefined'; } case 'assert_eq': case 'assert_ne': case 'debug_assert_eq': { const [a, b] = this.list([n.a[0], n.a[1]]), x = this.tmp(), y = this.tmp(); this.line(`const ${x}=${a},${y}=${b};if(${n.name === 'assert_ne' ? '' : '!'}$.eq(${x},${y}))$.panic(${n.parts ? this.fmt(n) + '+' : ''}" ("+$.dbg(${x})+" et "+$.dbg(${y})+")");`, n); return 'undefined'; }
      case 'matches': { const t = this.tmp(); this.line(`const ${t}=${this.e(n.e)};`, n); if (!n.g) return `(${this.patC(n.pat, t)})`; const r = this.tmp(); this.line(`let ${r}=false;if(${this.patC(n.pat, t)}){`, n); this.destructure(n.pat, t); const g = this.e(n.g); this.line(`${r}=${g};}`, n); return r; } case 'prove': if (n.ck) this.line(`if(!(${this.ck(n.ck)}))$.broken("prove!",${JSON.stringify(n.ck.text)},${JSON.stringify(this.rel)});`, n); return 'undefined';
    }
  }
}

/** Traduit un script. Renvoie { js, map, warnings } ou { errors: [{ message, line, col }], warnings }. */
export function compileRattle(src, rel = 'script.rt') {
  const c = new Compiler(String(src).replace(/\r\n?/g, '\n'), rel);
  try { const r = c.run(); return { ...r, errors: [], warnings: c.warnings }; } catch (e) { if (!(e instanceof RattleError)) return { errors: [{ message: 'Erreur interne du traducteur Rattle : ' + (e && e.message || e), line: 1, col: 1 }], warnings: c.warnings, internal: e }; return { errors: e.all || [{ message: e.message, line: e.line, col: e.col }], warnings: c.warnings }; }
}

// ======================================================================= Pendant le jeu
export class RattlePanic extends Error { constructor(m) { super(m); this.name = 'RattlePanic'; } }
const META = new Map();
class Enum { constructor(t, v) { this.$ = t; if (v !== undefined) this[0] = v; } }
class Ref { constructor(g, s) { this.g = g; this.s = s; } get v() { return this.g(); } set v(x) { this.s(x); } }
/** Un tuple : un tableau qui s'affiche avec des parenthèses. */
class Tup extends Array {}
const tup = (...a) => Tup.of(...a);
class Vec3 { constructor(x, y, z) { this.x = x; this.y = y; this.z = z; } }
const key = v => (typeof v === 'object' && v !== null ? JSON.stringify(v, (_k, x) => (x instanceof HMap ? [...x.m.keys()] : x)) : typeof v === 'string' ? 's' + v : v);
class HMap {
  constructor(sorted) { this.m = new Map(); this.s = !!sorted; } get size() { return this.m.size; } ents() { const a = [...this.m.values()]; return this.s ? a.sort((x, y) => $cmpn(x[0], y[0])) : a; }
  put(k, v) { const q = key(k), o = this.m.get(q); if (o) { const r = rt.some(o[1]); o[1] = v; return r; } this.m.set(q, [k, v]); return rt.none(); } get(k) { const o = this.m.get(key(k)); return o ? rt.some(o[1]) : rt.none(); } ref(o) { return rt.ref(() => o[1], v => { o[1] = v; }); } getm(k) { const o = this.m.get(key(k)); return o ? rt.some(this.ref(o)) : rt.none(); }
  at(k) { const o = this.m.get(key(k)); if (!o) rt.panic(`la clé ${rt.dbg(k)} n'existe pas`); return { get v() { return o[1]; }, set v(x) { o[1] = x; } }; } has(k) { return this.m.has(key(k)); } del(k) { const q = key(k), o = this.m.get(q); this.m.delete(q); return o ? rt.some(o[1]) : rt.none(); } clear() { this.m.clear(); } keys() { return this.ents().map(o => o[0]); } values() { return this.ents().map(o => o[1]); } valuesm() { return this.ents().map(o => this.ref(o)); } pairs() { return this.ents().map(o => tup(o[0], o[1])); } pairsm() { return this.ents().map(o => tup(o[0], this.ref(o))); }
  entry(k) { const h = this; return { ins(f) { let o = h.m.get(key(k)); if (!o) { o = [k, f()]; h.m.set(key(k), o); } return h.ref(o); }, mod(f) { const o = h.m.get(key(k)); if (o) f(h.ref(o)); return this; } }; } retain(f) { for (const [q, o] of [...this.m]) if (!f(o[0], this.ref(o))) this.m.delete(q); } add(k) { const n = !this.has(k); if (n) this.m.set(key(k), [k, true]); return n; } rm(k) { return this.m.delete(key(k)); }
}
class It {
  constructor(g) { this.g = g; this.b = []; } [Symbol.iterator]() { return { next: () => this.next() }; } next() { return this.b.length ? this.b.shift() : this.g.next(); } w(f) { const s = this; return new It(f(s)); }
  map(f) { return this.w(function* (s) { for (const x of s) yield f(x); }); } filter(f) { return this.w(function* (s) { for (const x of s) if (f(x)) yield x; }); } filterMap(f) { return this.w(function* (s) { for (const x of s) { const r = f(x); if (r.$ === 'Some') yield r[0]; } }); } flatMap(f) { return this.w(function* (s) { for (const x of s) yield* rt.it(f(x)); }); } enumerate() { return this.w(function* (s) { let i = 0; for (const x of s) yield tup(i++, x); }); } zip(o) { const b = rt.it(o)[Symbol.iterator](); return this.w(function* (s) { for (const x of s) { const y = b.next(); if (y.done) return; yield tup(x, y.value); } }); } chain(o) { return this.w(function* (s) { yield* s; yield* rt.it(o); }); } rev() { return rt.it([...this].reverse()); } take(n) { return this.w(function* (s) { for (let i = 0; i < n; i++) { const x = s.next(); if (x.done) return; yield x.value; } }); } skip(n) { return this.w(function* (s) { for (let i = 0; i < n; i++) if (s.next().done) return; yield* s; }); } step(n) { if (!n) rt.panic('step_by(0)'); return this.w(function* (s) { let i = 0; for (const x of s) if (i++ % n === 0) yield x; }); } takeWhile(f) { return this.w(function* (s) { for (const x of s) { if (!f(x)) return; yield x; } }); } skipWhile(f) { return this.w(function* (s) { let go = false; for (const x of s) if (go || !f(x)) { go = true; yield x; } }); } cycle() { const a = [...this]; return new It((function* () { while (a.length) yield* a; })()); } inspect(f) { return this.map(x => { f(x); return x; }); } fork() { const a = [...this]; this.b = a.slice(); return rt.it(a); }
  nextOpt() { const x = this.next(); return x.done ? rt.none() : rt.some(x.value); } peek() { if (!this.b.length) { const x = this.g.next(); if (x.done) return rt.none(); this.b.push(x); } return rt.some(this.b[0].value); } count() { let n = 0; while (!this.next().done) { n++; rt.tick(); } return n; } lastOpt() { let r = rt.none(); for (const x of this) r = rt.some(x); return r; } nth(n) { return this.skip(n).nextOpt(); } sum() { let s = 0; for (const x of this) s += x; return s; } product() { let s = 1; for (const x of this) s *= x; return s; } by(d, f) { let r = null; for (const x of this) if (!r || (d > 0 ? rt.ord(f(x, r[0])) >= 0 : rt.ord(f(x, r[0])) < 0)) r = [x]; return r ? rt.some(r[0]) : rt.none(); } best(d) { return this.by(d, (a, b) => $cmpn(a, b)); } key(d, f) { return this.by(d, (a, b) => $cmpn(f(a), f(b))); } any(f) { for (const x of this) if (f(x)) return true; return false; } all(f) { for (const x of this) if (!f(x)) return false; return true; } find(f) { for (const x of this) if (f(x)) return rt.some(x); return rt.none(); } position(f) { let i = 0; for (const x of this) { if (f(x)) return rt.some(i); i++; } return rt.none(); } fold(a, f) { for (const x of this) a = f(a, x); return a; } each(f) { for (const x of this) f(x); } partition(f) { const a = [], b = []; for (const x of this) (f(x) ? a : b).push(x); return tup(a, b); }
}
class Range extends It { constructor(a, b, incl) { super((function* () { for (let i = a ?? 0; b == null || (incl ? i <= b : i < b); i++) yield i; })()); this.start = a; this.end = b; this.incl = incl; } has(x) { return (this.start == null || x >= this.start) && (this.end == null || (this.incl ? x <= this.end : x < this.end)); } rev() { const a = this.start ?? 0, b = this.incl ? this.end : this.end - 1; return new It((function* () { for (let i = b; i >= a; i--) yield i; })()); } of(n) { const a = this.start ?? 0, b = this.end == null ? n : this.incl ? this.end + 1 : this.end; if (a > b || b > n) rt.panic(`la tranche ${a}..${b} dépasse la taille ${n}`); return [a, b]; } }
const $cmpn = (a, b) => { a = rt.d(a); b = rt.d(b); if (typeof a !== 'object' || a === null) return a < b ? -1 : a > b ? 1 : 0; if (typeof a.m_cmp === 'function') return rt.ord(a.m_cmp(b)); if (typeof a.m_partial_cmp === 'function') { const r = a.m_partial_cmp(b); return r.$ === 'Some' ? rt.ord(r[0]) : 0; } if (Array.isArray(a)) { for (let i = 0; i < Math.min(a.length, b.length); i++) { const c = $cmpn(a[i], b[i]); if (c) return c; } return a.length - b.length; } const m = META.get(a.constructor); if ('$' in a) { const o = m ? m.order : ['None', 'Some', 'Ok', 'Err', 'Less', 'Equal', 'Greater'], c = o.indexOf(a.$) - o.indexOf(b.$); if (c) return c; for (const k of Object.keys(a)) if (k !== '$') { const d = $cmpn(a[k], b[k]); if (d) return d; } return 0; } for (const k of m ? m.order : Object.keys(a)) { const c = $cmpn(a[k], b[k]); if (c) return c; } return 0; };
let ticks = 0, io = { print() {}, warn() {} }, D2R = Math.PI / 180;
const rt = {
  tup,
  reg(C, m) { META.set(C, m); }, panic(m) { throw new RattlePanic(m); }, broken(w, t, f) { throw new RattlePanic(`contrat non respecté dans ${f}() : ${w} { ${t} }`); }, inv(o, f) { f(o); return o; }, tick() { if (++ticks > 2e7) { ticks = 0; rt.panic('boucle sans fin : vérifie la condition de sortie (break)'); } },
  some: v => new Enum('Some', v), none: () => new Enum('None'), ok: v => new Enum('Ok', v), er: v => new Enum('Err', v), ordv: n => new Enum(n), opt: v => (v == null ? rt.none() : rt.some(v)), okor: (o, e) => (o.$ === 'Some' ? rt.ok(o[0]) : rt.er(e)), omap: (o, f) => (o.$ === 'Some' ? rt.some(f(o[0])) : o), ozip: (a, b) => (a.$ === 'Some' && b.$ === 'Some' ? rt.some(tup(a[0], b[0])) : rt.none()), unwrap(o, m) { if (o.$ === 'Some' || o.$ === 'Ok') return o[0]; rt.panic(m ? m + (o.$ === 'Err' ? ' : ' + rt.dbg(o[0]) : '') : o.$ === 'None' ? 'unwrap() sur None : vérifie d\'abord avec if let Some(x) = …' : `unwrap() sur Err(${rt.dbg(o[0])})`); }, ord_: (o, f) => (o.$ === 'Some' || o.$ === 'Ok' ? o[0] : f()),
  ref(g, s, any) { const v = g(); return !any && v !== null && typeof v === 'object' ? v : any && v !== null && typeof v === 'object' ? v : new Ref(g, s); }, d: x => (x instanceof Ref ? x.v : x), set(o, v) { if (o instanceof Ref) { o.v = v; return; } if (Array.isArray(o)) { const c = v.slice(); o.length = 0; o.push(...c); return; } if (o instanceof HMap) { o.m = new Map(v.m); return; } const c = { ...v }; for (const k of Object.keys(o)) delete o[k]; Object.assign(o, c); }, snap(o) { if (o instanceof Ref) return o.v; if (Array.isArray(o)) return o.slice(); if (o instanceof HMap) { const h = new HMap(o.s); h.m = new Map(o.m); return h; } return Object.assign(Object.create(Object.getPrototypeOf(o)), o); },
  replace(r, v) { const o = rt.snap(r); rt.set(r, v); return o; }, mswap(a, b) { const x = rt.snap(a); rt.set(a, rt.snap(b)); rt.set(b, x); }, take(o) { return rt.replace(o, rt.none()); }, asmut: o => (o.$ === 'Some' ? rt.some(rt.ref(() => o[0], v => { o[0] = v; })) : o), oins(o, v) { rt.set(o, rt.some(v)); return rt.ref(() => o[0], x => { o[0] = x; }); }, ogi(o, f) { if (o.$ === 'None') rt.set(o, rt.some(f())); return rt.ref(() => o[0], x => { o[0] = x; }); },
  copy(v) { if (v === null || typeof v !== 'object') return v; if (Array.isArray(v)) return v.map(rt.copy); if (v instanceof Enum) return v[0] === undefined ? new Enum(v.$) : new Enum(v.$, rt.copy(v[0])); return Object.assign(Object.create(Object.getPrototypeOf(v)), v); },
  clone(v) { if (v instanceof Ref) return v.v; if (v === null || typeof v !== 'object') return v; if (Array.isArray(v)) return v.map(rt.clone); if (v instanceof HMap) { const h = new HMap(v.s); for (const [k, o] of v.m) h.m.set(k, [rt.clone(o[0]), rt.clone(o[1])]); return h; } if (!(v instanceof Enum || v instanceof Vec3 || META.has(v.constructor))) return v; if (typeof v.m_clone === 'function') return v.m_clone(); const r = Object.create(Object.getPrototypeOf(v)); for (const k of Object.keys(v)) r[k] = rt.clone(v[k]); return r; },
  eq(a, b) { a = rt.d(a); b = rt.d(b); if (a === b) return true; if (typeof a !== 'object' || typeof b !== 'object' || !a || !b) return false; if (typeof a.m_eq === 'function') return a.m_eq(b); if (Array.isArray(a)) return a.length === b.length && a.every((x, i) => rt.eq(x, b[i])); if (a instanceof HMap) return a.size === b.size && [...a.m].every(([k, o]) => b.m.has(k) && rt.eq(o[1], b.m.get(k)[1])); if (a.$ !== b.$) return false; return Object.keys(a).every(k => rt.eq(a[k], b[k])); }, cmpn: $cmpn, cmp: (a, b) => new Enum(a < b ? 'Less' : a > b ? 'Greater' : 'Equal'), ord: o => (typeof o === 'number' ? o : o.$ === 'Less' ? -1 : o.$ === 'Greater' ? 1 : 0), min: (a, b) => ($cmpn(b, a) < 0 ? b : a), max: (a, b) => ($cmpn(b, a) >= 0 ? b : a),
  int(v, k) { const r = RANGES[k]; if (v >= r[0] && v <= r[1]) return v === 0 ? 0 : v; rt.panic(v < r[0] && r[0] === 0 ? `résultat négatif (${v}) dans un ${k}, qui ne va pas sous zéro` : `nombre trop grand pour un ${k} (${v})`); }, div(a, b) { if (b === 0) rt.panic('division par zéro'); return Math.trunc(a / b) || 0; }, rem_(a, b) { if (b === 0) rt.panic('division par zéro'); return a % b || 0; }, mod: (a, b) => { const r = a % b; return r < 0 ? r + Math.abs(b) : r; }, bits(a, o, b, k) { const x = BigInt(a), y = BigInt(b); return rt.wrap(o === '&' ? x & y : o === '|' ? x | y : o === '^' ? x ^ y : o === '<<' ? x << y : x >> y, k); }, wrap(b, k) { const n = { i8: 8, u8: 8, i16: 16, u16: 16, i32: 32, u32: 32 }[k] || 64; return Number(k[0] === 'u' ? BigInt.asUintN(n, b) : BigInt.asIntN(n, b)); }, not: (a, k) => rt.wrap(~BigInt(a), k), sat: (v, k) => Math.min(RANGES[k][1], Math.max(RANGES[k][0], v)), chk: (v, k) => (v >= RANGES[k][0] && v <= RANGES[k][1] ? rt.some(v) : rt.none()), f2i: (v, k) => (Number.isNaN(v) ? 0 : Math.trunc(Math.min(RANGES[k][1], Math.max(RANGES[k][0], v))) || 0), i2i: (v, k) => (v >= RANGES[k][0] && v <= RANGES[k][1] ? v : rt.wrap(BigInt(v), k)), ones: a => BigInt(a).toString(2).replace(/[^1]/g, '').length, clamp(v, a, b) { if (a > b) rt.panic(`clamp : le minimum ${a} dépasse le maximum ${b}`); return v < a ? a : v > b ? b : v; }, round: v => Math.sign(v) * Math.round(Math.abs(v)),
  disp(v) { v = rt.d(v); if (v && typeof v === 'object') { if (typeof v.m_fmt === 'function') { const f = { s: '' }; v.m_fmt(f); return f.s; } return 'name' in v && !META.has(v.constructor) ? String(v.name) : rt.dbg(v); } if (typeof v === 'number' && !Number.isFinite(v)) return Number.isNaN(v) ? 'NaN' : v > 0 ? 'inf' : '-inf'; if (typeof v === 'number' && !Number.isInteger(v)) return String(+v.toPrecision(7)); return v === undefined ? '()' : String(v); },
  dbg(v, fl) { v = rt.d(v); if (typeof v === 'string') return JSON.stringify(v); if (v === undefined) return '()'; if (typeof v === 'number') return fl && Number.isInteger(v) ? v + '.0' : rt.disp(v); if (typeof v !== 'object' || v === null) return String(v); if (Array.isArray(v)) { const l = Array.from(v, x => rt.dbg(x, fl)).join(', '); return v instanceof Tup ? `(${l})` : `[${l}]`; } if (v instanceof HMap) return `{${v.ents().map(o => (o[1] === true ? rt.dbg(o[0]) : `${rt.dbg(o[0])}: ${rt.dbg(o[1], fl)}`)).join(', ')}}`; const m = META.get(v.constructor), k = Object.keys(v).filter(x => x !== '$'), n = v.$ || (m ? m.name : v instanceof Vec3 ? 'Vec3' : 'Object'); if (!k.length) return n; if (/^\d/.test(k[0])) return `${n}(${k.map(x => rt.dbg(v[x], fl)).join(', ')})`; return `${n} { ${k.map(x => `${x}: ${rt.dbg(v[x], fl)}`).join(', ')} }`; },
  fmt(v, o, w, p) { v = rt.d(v); let s = p != null && typeof v === 'number' ? v.toFixed(p) : o.dbg ? rt.dbg(v, o.fl) : rt.disp(v); if (p != null && typeof v === 'string') s = [...s].slice(0, p).join(''); if (o.plus && v >= 0) s = '+' + s; if (w != null) { const n = [...s].length; if (n < w) { const k = w - n; if (o.zero) s = /^[+-]/.test(s) ? s[0] + '0'.repeat(k) + s.slice(1) : '0'.repeat(k) + s; else { const f = o.fill || ' ', a = o.al || (typeof v === 'number' ? '>' : '<'); s = a === '<' ? s + f.repeat(k) : a === '>' ? f.repeat(k) + s : f.repeat(k >> 1) + s + f.repeat(k - (k >> 1)); } } } return s; }, fw(f, s) { f.s += s; return rt.ok(undefined); }, print(s) { io.print(s); }, warn(s) { io.warn(s); },
  ix(a, i) { if (i < a.length) return i; rt.panic(`indice ${i} hors du tableau (taille ${a.length})`); }, at(a, i) { return a[rt.ix(a, i)]; }, get: (a, i) => (i >= 0 && i < a.length ? rt.some(a[i]) : rt.none()), getm: (a, i) => (i >= 0 && i < a.length ? rt.some(rt.ref(() => a[i], v => { a[i] = v; })) : rt.none()), pop: a => (a.length ? rt.some(a.pop()) : rt.none()), shift: a => (a.length ? rt.some(a.shift()) : rt.none()), ins(a, i, v) { if (i > a.length) rt.panic(`insert : indice ${i} hors du tableau (taille ${a.length})`); a.splice(i, 0, v); }, rem(a, i) { rt.ix(a, i); return a.splice(i, 1)[0]; }, srem(a, i) { rt.ix(a, i); const v = a[i], l = a.pop(); if (i < a.length) a[i] = l; return v; }, trunc(a, n) { if (n < a.length) a.length = n; }, append(a, b) { a.push(...b); b.length = 0; }, incl: (a, v) => a.some(x => rt.eq(x, v)), dedup(a) { for (let i = a.length - 1; i > 0; i--) if (rt.eq(a[i], a[i - 1])) a.splice(i, 1); }, retain(a, f) { let j = 0; for (const x of a.slice()) if (f(x)) a[j++] = x; a.length = j; }, vswap(a, i, j) { rt.ix(a, i); rt.ix(a, j); const x = a[i]; a[i] = a[j]; a[j] = x; }, drain: (a, r) => { const [x, y] = r.of(a.length); return rt.it(a.splice(x, y - x)); }, windows: (a, n) => rt.it(Array.from({ length: Math.max(0, a.length - n + 1) }, (_, i) => a.slice(i, i + n))), chunks: (a, n) => rt.it(Array.from({ length: Math.ceil(a.length / n) }, (_, i) => a.slice(i * n, i * n + n))), resize(a, n, v) { while (a.length < n) a.push(rt.clone(v)); a.length = n; }, bsearch(a, v) { let l = 0, h = a.length; while (l < h) { const m = (l + h) >> 1, c = $cmpn(a[m], v); if (!c) return rt.ok(m); if (c < 0) l = m + 1; else h = m; } return rt.er(l); }, rep: (f, n) => Array.from({ length: n }, f), slice: (a, r) => a.slice(...r.of(a.length)), range: (a, b, i) => new Range(a, b, i),
  it(x) { x = rt.d(x); if (x instanceof It) return x; if (x instanceof HMap) x = [...x.m.values()].every(o => o[1] === true) ? x.keys() : x.pairs(); if (x instanceof Enum) x = x.$ === 'Some' ? [x[0]] : []; if (typeof x.m_next === 'function') return new It((function* () { for (;;) { const r = x.m_next(); if (r.$ === 'None') return; yield r[0]; } })()); return new It(x[Symbol.iterator]()); }, itm(a) { a = rt.d(a); if (a instanceof HMap) return rt.it(a.pairsm()); return new It((function* () { for (let i = 0; i < a.length; i++) yield rt.ref(() => a[i], v => { a[i] = v; }); })()); }, repeat: v => new It((function* () { for (;;) yield rt.clone(v); })()), map(s, it) { const h = new HMap(s); if (it) for (const [k, v] of it) h.put(k, v); return h; }, set(s, it) { return rt.mkset(s, it); }, mkset(s, it) { const h = new HMap(s); if (it) for (const k of it) h.add(k); return h; },
  bytes: s => new TextEncoder().encode(s), blen(s) { for (let i = 0; i < s.length; i++) if (s.charCodeAt(i) > 127) return rt.bytes(s).length; return s.length; }, sslice(s, r) { const b = rt.bytes(s), [x, y] = r.of(b.length); return new TextDecoder().decode(b.slice(x, y)); }, has: (s, p) => (typeof p === 'function' ? [...s].some(p) : s.includes(p)), starts: (s, p) => (typeof p === 'function' ? !!s && p([...s][0]) : s.startsWith(p)), sfind(s, p) { const i = typeof p === 'function' ? (() => { let k = 0; for (const c of s) { if (p(c)) return k; k += c.length; } return -1; })() : s.indexOf(p); return i < 0 ? rt.none() : rt.some(rt.blen(s.slice(0, i))); }, split(s, p) { if (typeof p !== 'function') return rt.it(s.split(p)); const r = ['']; for (const c of s) if (p(c)) r.push(''); else r[r.length - 1] += c; return rt.it(r); }, once(s, p) { const i = s.indexOf(p); return i < 0 ? rt.none() : rt.some(tup(s.slice(0, i), s.slice(i + p.length))); }, strip: (s, p) => (s.startsWith(p) ? rt.some(s.slice(p.length)) : rt.none()), cidx(s) { const r = []; let k = 0; for (const c of s) { r.push(tup(k, c)); k += rt.blen(c); } return rt.it(r); }, spop(r) { const a = [...r.v]; if (!a.length) return rt.none(); const c = a.pop(); r.v = a.join(''); return rt.some(c); }, digit(c, b) { const v = parseInt(c, b); return Number.isNaN(v) ? rt.none() : rt.some(v); }, parse(s, k) { if (k === 'bool') return s === 'true' || s === 'false' ? rt.ok(s === 'true') : rt.er('ce n\'est pas un bool'); if (k === 'str') return rt.ok(s); if (k === 'f') return /^[+-]?(\d+\.?\d*|\.\d+)([eE][+-]?\d+)?$/.test(s) ? rt.ok(Number(s)) : rt.er(`« ${s} » n'est pas un nombre`); if (!/^[+-]?\d+$/.test(s)) return rt.er(`« ${s} » n'est pas un nombre entier`); const v = Number(s); return v >= RANGES[k][0] && v <= RANGES[k][1] ? rt.ok(v) : rt.er(`${s} ne tient pas dans un ${k}`); },
  clen: x => { x = rt.d(x); return typeof x === 'string' ? [...x].length : x instanceof HMap ? x.size : x.length; }, cat: (a, b) => [...a, ...b], call(o, m, a) { o = rt.d(o); if (o && typeof o['m_' + m] === 'function') return o['m_' + m](...a); if (o && typeof o[m] === 'function') return o[m](...a); rt.panic(`la méthode ${m}() n'existe pas sur cette valeur`); },
  v3: (x, y, z) => new Vec3(x, y, z), v3n(v) { const l = Math.hypot(v.x, v.y, v.z); return l ? new Vec3(v.x / l, v.y / l, v.z / l) : new Vec3(0, 0, 0); }, v3x: (a, b) => new Vec3(a.y * b.z - a.z * b.y, a.z * b.x - a.x * b.z, a.x * b.y - a.y * b.x), v3l: (a, b, t) => new Vec3(a.x + (b.x - a.x) * t, a.y + (b.y - a.y) * t, a.z + (b.z - a.z) * t), v3op(a, o, b) { if (typeof a === 'number') return new Vec3(a * b.x, a * b.y, a * b.z); if (typeof b === 'number') { const k = o === '/' ? 1 / b : b; return new Vec3(a.x * k, a.y * k, a.z * k); } const s = o === '-' ? -1 : 1; return new Vec3(a.x + s * b.x, a.y + s * b.y, a.z + s * b.z); },
  setpos(o, x, y, z) { o.x = x; o.y = y; if ('z' in o && o.position) o.z = z; }, rot: o => (o.rotation ? new Vec3(o.rotation.x / D2R, o.rotation.y / D2R, o.rotation.z / D2R) : new Vec3(0, 0, o.direction)), setrot(o, x, y, z) { if (o.rotation) { o.rotation.x = x * D2R; o.rotation.y = y * D2R; o.rotation.z = z * D2R; } else o.direction = z; }, vel: o => { const v = o.velocity; return v ? new Vec3(v.x, v.y, v.z) : new Vec3(0, 0, 0); }, setvel(o, x, y, z) { const v = o.velocity; if (v) { v.x = x; v.y = y; v.z = z; } else rt.panic('set_velocity : active d\'abord la physique avec me.physics(true)'); },
  save(k, v) { try { localStorage.setItem(`maxy-save:${document.title || 'jeu'}:${k}`, v); } catch { /* stockage indisponible */ } }, load(k) { try { return rt.opt(localStorage.getItem(`maxy-save:${document.title || 'jeu'}:${k}`)); } catch { return rt.none(); } }
};
// « set » sert à la fois à créer un HashSet (premier argument : nombre ou rien) et à écrire à travers une référence
const assign = (o, v) => { if (o instanceof Ref) { o.v = v; return; } if (Array.isArray(o)) { const c = v.slice(); o.length = 0; o.push(...c); return; } if (o instanceof HMap) { o.m = new Map(v.m); return; } const c = { ...v }; for (const k of Object.keys(o)) delete o[k]; Object.assign(o, c); };
rt.set = (a, b) => (a === undefined || typeof a === 'number' ? rt.mkset(a, b) : assign(a, b));

/** Décalage des lignes d'un « new Function » dans la pile d'erreurs : mesuré une fois, il change selon le navigateur. */
let shift = null;
function stackLine(e, url) { const m = String(e && e.stack || '').match(new RegExp(url.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + ':(\\d+)')); return m ? +m[1] : 0; }
function offset() { if (shift === null) { try { new Function('throw new Error("x")\n//# sourceURL=rattle-mesure.js')(); } catch (e) { shift = Math.max(0, stackLine(e, 'rattle-mesure.js') - 1); } } return shift; }

/**
 * Prépare un script pour le moteur : renvoie { start, update, onClick, onMessage } (seulement ceux qui existent), reliés à l'objet « me ».
 * Lève une erreur lisible, avec la ligne du script Rattle.
 */
export function rattleScript({ src, rel, maxy, me, print }) {
  const c = compileRattle(src, rel); if (c.errors.length) throw Object.assign(new Error(c.errors.slice(0, 5).map(e => `ligne ${e.line} : ${e.message}`).join('\n')), { py: true });
  const url = 'rattle-' + rel.replace(/[^\w.]/g, '_') + '.js', off = offset(); const P = new Function('$', 'M', `"use strict";${c.js}\n//# sourceURL=${url}`)(rt, maxy);
  const where = e => { const l = c.map[stackLine(e, url) - off - 1]; return l ? `ligne ${l} : ` : ''; };
  const safe = f => (...a) => { ticks = 0; io = { print: s => print(s, 'log'), warn: s => print(s, 'warn') }; try { return f(...a); } catch (e) { throw Object.assign(new Error(where(e) + (e instanceof RangeError ? 'trop d\'appels imbriqués (récursion sans fin ?)' : e.message)), { py: true }); } };
  const s = safe(() => P.make())(), has = h => P.hooks.includes(h), o = { state: s };
  if (has('start')) o.start = safe(() => s.m_start(me)); if (has('update')) o.update = safe(dt => s.m_update(me, dt)); if (has('on_click')) o.onClick = safe(() => s.m_on_click(me)); if (has('on_message')) o.onMessage = safe(m => s.m_on_message(me, String(m)));
  if (has('fixed_update')) o.fixedUpdate = safe(dt => s.m_fixed_update(me, dt)); if (has('on_collision')) o.onCollision = safe(x => s.m_on_collision(me, x)); if (has('on_destroy')) o.onDestroy = safe(() => s.m_on_destroy(me)); return o;
}

/** Tout ce que le moteur offre à un script Rattle, en signatures Rust : sert au guide, à la saisie assistée et aux IA. */
export function rattleApi() {
  const f = (n, code, self) => { const g = sig(code), t = x => x.replace(/\bstr\b/g, '&str'), r = g.ret === 'str' ? 'String' : g.ret.replace(/<str>/, '<String>'); return `${n}(${[...(self ? ['&mut self'] : []), ...g.args.map(t)].join(', ')})${r === '()' ? '' : ' -> ' + r}`; };
  return { functions: Object.entries(MAXY_FNS).map(([name, c]) => ({ name, sig: f(name, c) })), methods: Object.entries(OBJM).filter(([n]) => n !== 'clone').map(([name, c]) => ({ name, sig: f(name, c, true) })), fields: Object.entries(FIELDS.Object).map(([name, t]) => ({ name, type: tname(t) })) };
}

/** Modèle d'un nouveau script. */
export function rtTemplate(type, name) {
  const b = String(name || 'Joueur').normalize('NFD').replace(/[^A-Za-z0-9]/g, '') || 'Joueur', C = /^[A-Za-z]/.test(b) ? b[0].toUpperCase() + b.slice(1) : 'S' + b;
  const body = type === '3d' ? ['vitesse: 5.0', `        // Flèches ou ZQSD : tourner et avancer. Espace : sauter.
        me.rotate(0.0, -axis("horizontal") * 120.0 * dt, 0.0);
        me.move_forward(axis("vertical") * self.vitesse * dt);
        if key_pressed("Space") {
            me.jump(6.0);
        }`] : ['vitesse: 240.0', `        // Flèches ou ZQSD : se déplacer
        me.x += axis("horizontal") * self.vitesse * dt;
        me.y += axis("vertical") * self.vitesse * dt;`];
  return `// Script Rattle de « ${name} ». Aide : MAXYCODE.md, partie Rattle.
#![dialect(Rust)]
use maxy::*;

pub struct ${C} {
    vitesse: f32,
    points: i32,
}

impl Script for ${C} {
    fn new() -> Self {
        ${C} { ${body[0]}, points: 0 }
    }

    fn update(&mut self, me: &mut Object, dt: f32) {
${body[1]}
    }

    fn on_click(&mut self, me: &mut Object) {
        self.points = ajouter(self.points, 10);
        println!("{} : {} points", me.name(), self.points);
    }
}

/// Un contrat dit ce que la fonction attend et ce qu'elle garantit : le moteur le contrôle pendant le jeu.
fn ajouter(points: i32, gain: i32) -> i32
    requires { 0 ≤ gain }
    ensures { result ≡ points + gain }
{
    points + gain
}
`;
}
