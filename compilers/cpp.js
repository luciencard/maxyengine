// Scripts C++ : compilation en WebAssembly, erreurs lisibles, garde des boucles, table des lignes.
// Utilisé par l'éditeur (main.js), le serveur MCP (maxy-tools.js) et les essais.
const { fork } = require('child_process'), fs = require('fs'), path = require('path'), crypto = require('crypto');
const zlib = require('zlib'), { guard, strip, lineMap, sections, attach } = require('./wasm-guard.js');

/** Clang et LLD en WebAssembly (licence ISC ; LLVM : Apache 2.0 avec exception). Version fixe, vérifiée par son empreinte. */
const PKG = { name: '@yowasp/clang', version: '22.0.0-git20695-13', url: 'https://registry.npmjs.org/@yowasp/clang/-/clang-22.0.0-git20695-13.tgz', size: 26954747, sha256: '1fb5582be2ef27b0d2452ea5972b59bbc64b6cbbf99c33c4ac3510c60f3f56d6' };
const KEEP = /^package\/(gen\/(bundle\.js|llvm-resources\.tar|llvm\.core\d?\.wasm)|package\.json)$/;
const HERE = __dirname.replace(/app\.asar(?=[\\/])/, 'app.asar.unpacked');      // application installée : le processus de compilation est hors de l'archive
const isCpp = r => /\.cpp$/i.test(r || '');
const INCLUDE = path.join(__dirname, 'include');
const HEADERS = () => Object.fromEntries(['maxy_abi.h', 'maxy.hpp'].map(f => [f, fs.readFileSync(path.join(INCLUDE, f), 'utf8')]));

/** Phrases simples pour les erreurs les plus fréquentes ; le message de Clang reste derrière. */
const HINTS = [
  [/use of undeclared identifier '(.+?)'/, m => `« ${m[1]} » n'existe pas. Déclare-le avant, ou vérifie son orthographe`],
  [/expected ';'/, () => 'il manque un point-virgule « ; »'],
  [/expected '}'/, () => 'il manque une accolade fermante « } »'],
  [/no member named '(.+?)' in '(.+?)'/, m => `« ${m[1]} » n'existe pas dans ${m[2]}`],
  [/no matching function for call to '(.+?)'/, m => `${m[1]}() ne s'appelle pas avec ces valeurs`],
  [/cannot use '(throw|try)' with exceptions disabled/, () => 'les exceptions (try, throw) n\'existent pas ici : utilise panic("message") pour arrêter le script'],
  [/non-void function does not return a value/, () => 'cette fonction doit renvoyer une valeur (return)'],
  [/'(.+?)' file not found/, m => `le fichier « ${m[1]} » est introuvable`],
  [/hides overloaded virtual function|non-virtual member function marked 'override'|marked 'override' but does not override/, () => 'cette méthode ne correspond à aucune méthode de Script. Méthodes : start(), update(float dt), fixed_update(float dt), on_collision(Object autre), on_message(Text message), on_click(), on_destroy()'],
  [/redefinition of '(.+?)'/, m => `« ${m[1]} » est déclaré deux fois`]
];
const explain = m => { for (const [re, f] of HINTS) { const x = re.exec(m); if (x) return `${f(x)} (${m})`; } return m; };
/** « /src/scripts/A.cpp:3:5: error: … » → { file, line, col, message, warning } */
function diagnostics(log, main) {
  const out = [], seen = new Set();
  for (const l of String(log).split('\n')) {
    const m = /^(?:\/src\/)?(.+?):(\d+):(\d+): (?:fatal )?(error|warning): (.*)$/.exec(l.trim());
    if (m) { const k = m.slice(1, 4).join(':') + m[5]; if (seen.has(k)) continue; seen.add(k); const own = !/^\/(include|usr)/.test(m[1]); out.push({ file: own ? m[1] : main, line: own ? +m[2] : 1, col: own ? +m[3] : 1, message: explain(m[5].replace(/ \[-W[^\]]*\]$/, '')), warning: m[4] === 'warning' }); continue; }
    const u = /wasm-ld: error: .*undefined symbol: (.*)$/.exec(l); if (u && !seen.has(u[1])) { seen.add(u[1]); out.push({ file: main, line: 1, col: 1, message: `« ${u[1]} » est annoncé mais n'est écrit nulle part` }); }
  }
  return out;
}

class CppCompiler {
  /** tools : dossier des outils installés ; node : programme qui lance le processus (Electron en mode Node). */
  constructor({ tools, cache, node = process.execPath }) { this.tools = tools; this.cache = cache; this.node = node; this.wait = new Map(); this.n = 0; this.proc = null; this.running = new Map(); }
  dir() { return path.join(this.tools, 'clang-' + PKG.version); }
  installed() { return fs.existsSync(path.join(this.dir(), 'gen', 'llvm.core.wasm')) && fs.existsSync(path.join(this.dir(), 'gen', 'bundle.js')); }
  /** Télécharge Clang, vérifie son empreinte, puis l'installe. Un téléchargement coupé ne laisse rien à moitié installé. */
  install(progress = () => {}, url = PKG.url) {
    if (this.installing) return this.installing;
    const work = async () => {
      if (this.installed()) return true;
      const r = await fetch(url, { redirect: 'follow' }); if (!r.ok) throw new Error(`Le serveur a répondu ${r.status}. Réessaie plus tard.`);
      const parts = [], h = crypto.createHash('sha256'); let n = 0;
      for await (const c of r.body) { parts.push(Buffer.from(c)); h.update(c); n += c.length; if (n > PKG.size) break; progress(Math.min(1, n / PKG.size) * 0.9); }
      if (n !== PKG.size || h.digest('hex') !== PKG.sha256) throw new Error('Le fichier reçu est incomplet ou différent de celui attendu : rien n\'a été installé.');
      const tar = zlib.gunzipSync(Buffer.concat(parts)), tmp = this.dir() + '.part'; fs.rmSync(tmp, { recursive: true, force: true }); fs.mkdirSync(path.join(tmp, 'gen'), { recursive: true });
      for (let i = 0; i + 512 <= tar.length && tar[i];) {
        const str = (a, l) => tar.toString('utf8', i + a, i + a + l).replace(/\0.*$/s, ''), name = str(0, 100), size = parseInt(str(124, 12).trim() || '0', 8);
        if (KEEP.test(name)) fs.writeFileSync(path.join(tmp, name.slice(8)), tar.subarray(i + 512, i + 512 + size));
        i += 512 + Math.ceil(size / 512) * 512;
      }
      fs.rmSync(this.dir(), { recursive: true, force: true }); fs.renameSync(tmp, this.dir()); progress(1);
      if (!this.installed()) throw new Error('L\'installation est incomplète.'); return true;
    };
    this.installing = work().finally(() => { this.installing = null; }); return this.installing;
  }
  /** Démarre Clang d'avance : la première compilation est la plus longue. */
  warm() { if (this.installed() && !this.proc) this.start().then(() => this.run({ files: { include: HEADERS(), src: { 'a.cpp': 'class A : public maxy::Script { void start() override { log("a", 1.5f); } };\nMAXY_SCRIPT(A)\n' } }, main: '/src/a.cpp' })).catch(() => { /* sera redit à la compilation */ }); }
  tree(files) { const t = { include: HEADERS() }; for (const [r, s] of Object.entries(files)) { const ps = ('src/' + r).split('/'); let d = t; for (const p of ps.slice(0, -1)) d = d[p] = d[p] || {}; d[ps[ps.length - 1]] = s; } return t; }
  /** Fautes d'un script pendant l'écriture. null : le C++ n'est pas installé. */
  async check(project, rel, source) {
    if (!this.installed()) return null; rel = rel.replace(/\\/g, '/'); const files = this.gather(project, rel); if (source != null) files[rel] = source; if (files[rel] == null) throw new Error(`Fichier introuvable : ${rel}`);
    const d = diagnostics((await this.run({ files: this.tree(files), main: '/src/' + rel, check: true })).log, rel), errors = d.filter(x => !x.warning); if (!errors.length && !/\bMAXY_SCRIPT\s*\(/.test(files[rel])) errors.push(noScript(rel, files[rel]));
    return { errors, warnings: d.filter(x => x.warning) };
  }
  /** Export : ajoute à côté de chaque script .cpp son fichier .wasm. Une faute arrête l'export avec sa ligne. */
  async addCompiled(project, files, { mobile = false } = {}) {
    for (const rel of Object.keys(files)) {
      if (!isCpp(rel) || !/\bMAXY_SCRIPT\s*\(/.test(files[rel].toString('utf8'))) continue;
      const r = await this.compile(project, rel, null, !mobile); if (!r.ok) throw new Error(`Script C++ ${r.errors[0].file}, ligne ${r.errors[0].line} : ${r.errors[0].message}`); files[rel + '.wasm'] = r.wasm;
    }
    return files;
  }
  start() {
    if (this.proc) return this.ready;
    const p = this.proc = fork(path.join(HERE, 'clang-worker.mjs'), [this.dir()], { execPath: this.node, execArgv: [], env: { ...process.env, ELECTRON_RUN_AS_NODE: '1' }, stdio: ['ignore', 'ignore', 'pipe', 'ipc'], windowsHide: true });
    let err = ''; p.stderr.on('data', d => { err = (err + d).slice(-2000); });
    this.ready = new Promise((ok, no) => {
      p.on('message', m => { if (m.ready) ok(); else { const w = this.wait.get(m.id); this.wait.delete(m.id); if (w) w.ok(m); } });
      p.on('exit', () => { if (this.proc === p) this.proc = null; const e = new Error('Le compilateur C++ s\'est arrêté. ' + err.trim().split('\n').pop()); no(e); for (const w of this.wait.values()) w.no(e); this.wait.clear(); });
    });
    this.ready.catch(() => { /* rendu à celui qui attend */ });
    this.hold(0);
    return this.ready;
  }
  /** Au repos, Clang n'empêche pas le programme qui l'a lancé de se fermer. */
  hold(n) { this.busy = (this.busy || 0) + n; const p = this.proc; if (!p) return; const k = this.busy > 0 ? 'ref' : 'unref'; p[k](); if (p.channel) p.channel[k](); if (p.stderr && p.stderr[k]) p.stderr[k](); }
  stop() { if (this.proc) this.proc.kill(); this.proc = null; }
  async run(job) {
    this.start(); this.hold(1);
    try { await this.ready; const id = ++this.n; return await new Promise((ok, no) => { this.wait.set(id, { ok, no }); this.proc.send({ id, ...job }); }); } finally { this.hold(-1); }
  }

  /** Fichiers inclus par le script (#include "outils.hpp"), cherchés dans son dossier puis dans scripts/. */
  gather(project, rel) {
    const files = {}, read = r => { try { return fs.readFileSync(path.join(project, r), 'utf8').replace(/^\uFEFF/, ''); } catch { return null; } };
    const walk = r => {
      if (files[r] != null) return; const src = read(r); if (src == null) return; files[r] = src;
      for (const m of src.matchAll(/^[ \t]*#[ \t]*include[ \t]*"([^"]+)"/gm)) { if (/^maxy(_abi)?\.h(pp)?$/.test(m[1])) continue; const near = path.posix.normalize(path.posix.join(path.posix.dirname(r), m[1])); if (!near.startsWith('..')) walk(near); }
    };
    walk(rel); return files;
  }
  /**
   * Compile un script. Renvoie { errors, warnings, wasm, lines } ; le résultat est gardé tant que les fichiers ne changent pas.
   * source : texte non enregistré de l'éditeur, à la place du fichier. simd : calcule 4 nombres à la fois ; absent des iPhone avant iOS 16.4.
   */
  compile(project, rel, source, simd = true) {
    const key = project + '|' + rel, last = this.running.get(key) || Promise.resolve();
    const p = last.catch(() => {}).then(() => this.compile1(project, rel, source, simd)); this.running.set(key, p); p.finally(() => { if (this.running.get(key) === p) this.running.delete(key); }).catch(() => {}); return p;
  }
  async compile1(project, rel, source, simd) {
    rel = rel.replace(/\\/g, '/'); const files = this.gather(project, rel); if (source != null) files[rel] = source;
    if (files[rel] == null) throw new Error(`Fichier introuvable : ${rel}`);
    const head = HEADERS(), hash = crypto.createHash('sha256').update(JSON.stringify([PKG.version, 7, simd, head, rel, files])).digest('hex').slice(0, 32), base = path.join(this.cache, hash);
    try { const meta = JSON.parse(fs.readFileSync(base + '.json', 'utf8')); return { ...meta, hash, cached: true, wasm: meta.ok ? fs.readFileSync(base + '.wasm') : null }; } catch { /* pas encore compilé */ }
    if (!this.installed()) return { ok: false, missing: true, errors: [{ file: rel, line: 1, col: 1, message: 'le C++ n\'est pas installé : ouvre ce script dans MaxyEngine et accepte l\'installation (27 Mo à télécharger)' }], warnings: [] };
    const r = await this.run({ files: this.tree(files), main: '/src/' + rel, simd }), diag = diagnostics(r.log, rel), errors = diag.filter(d => !d.warning), warnings = diag.filter(d => d.warning);
    if (!r.wasm && !errors.length) errors.push({ file: rel, line: 1, col: 1, message: r.log.trim().split('\n').slice(-3).join(' ') || 'compilation impossible' });
    let meta = { ok: false, errors, warnings, ms: r.ms }, wasm = null;
    if (r.wasm) {
      const raw = new Uint8Array(Buffer.from(r.wasm, 'base64'));
      if (!/\bMAXY_SCRIPT\s*\(/.test(files[rel])) meta.errors = [noScript(rel, files[rel])];
      else {
        const g = guard(raw), map = lineMap(raw, g.moved, f => f.startsWith('/src/')); map.files = map.files.map(f => f.slice(5));
        // les noms et le débogage sont en sections séparées, après le code : les retirer ne change pas les adresses du code
        wasm = Buffer.from(strip(g.bytes)); const shift = codeStart(g.bytes) - codeStart(wasm); if (shift) map.at = map.at.map(a => a - shift);
        wasm = Buffer.from(attach(wasm, 'maxy.lines', JSON.stringify(map))); meta = { ok: true, errors, warnings, ms: r.ms };
      }
    }
    fs.mkdirSync(this.cache, { recursive: true }); if (wasm) fs.writeFileSync(base + '.wasm', wasm); fs.writeFileSync(base + '.json', JSON.stringify(meta));
    return { ...meta, hash, wasm };
  }
}
const noScript = (rel, src) => ({ file: rel, line: src.split('\n').length, col: 1, message: 'il manque MAXY_SCRIPT(NomDeTaClasse) à la fin du fichier : cette ligne relie la classe au jeu' });
const codeStart = b => { const s = sections(b).find(x => x.id === 10); return s ? s.start : 0; };
/** Modèle d'un nouveau script. */
function cppTemplate(type, name) {
  const C = String(name || 'Script').normalize('NFD').replace(/[^A-Za-z0-9_]/g, '').replace(/^(\d)/, '_$1') || 'MonScript', d3 = type === '3d';
  return `#include <maxy.hpp>
using namespace maxy;

class ${C} : public Script {
  float vitesse = ${d3 ? '5' : '200'};

  void start() override {
    log("Bonjour, je suis ", me.name());
  }

  // Appelée à chaque image ; dt = temps écoulé en secondes
  void update(float dt) override {
${d3 ? '    me.move(axis("horizontal") * vitesse * dt, 0, -axis("vertical") * vitesse * dt);\n    if (key_pressed("space")) me.jump();' : '    me.x += axis("horizontal") * vitesse * dt;\n    me.y += axis("vertical") * vitesse * dt;'}
  }

  void on_collision(Object autre) override {
    log("Je touche ", autre.name());
  }
};
MAXY_SCRIPT(${C})
`;
}
/** Fonctions et méthodes lues dans maxy.hpp, pour la saisie assistée et le guide. */
function cppApi() {
  const src = fs.readFileSync(path.join(INCLUDE, 'maxy.hpp'), 'utf8'), part = (a, b) => src.slice(src.indexOf(a), src.indexOf(b, src.indexOf(a))), out = { methods: [], functions: [] };
  const read = (t, re) => { const o = new Map(); for (const m of t.matchAll(re)) { const n = m[2]; if (!/^(operator|get|set|call|with|if|return)$/.test(n) && !o.has(n)) o.set(n, { name: n, sig: `${m[1].trim()} ${n}(${m[3]})`, args: !!m[3].trim() }); } return [...o.values()]; };
  out.methods = read(part('class Object {', 'inline Text to_text(const Object &o)').split('public:')[1], /^  (?:template <[^>]*> )?((?:Vec3|Text|bool|float|void|int)) (\w+)\(([^)]*)\) const/gm);
  out.functions = [...read(part('// ---------- Le jeu', '/// Variables de la Scène'), /^inline (\w+) (\w+)\(([^)]*)\)/gm), { name: 'log', sig: 'void log(valeurs…)', args: true }, { name: 'warn', sig: 'void warn(valeurs…)', args: true }, { name: 'panic', sig: 'void panic(valeurs…)', args: true }, { name: 'ui', sig: 'Ui ui(TextRef nom)', args: true }];
  return out;
}
module.exports = { CppCompiler, diagnostics, cppTemplate, cppApi, isCpp, PKG };
