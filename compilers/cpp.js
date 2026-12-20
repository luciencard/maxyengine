// Scripts C++ : compilation en WebAssembly, erreurs lisibles, garde des boucles, table des lignes.
// Utilisé par l'éditeur (main.js), le serveur MCP (maxy-tools.js) et les essais.
const { fork } = require('child_process'), fs = require('fs'), path = require('path'), crypto = require('crypto');
const { guard, strip, lineMap } = require('./wasm-guard.js');

const PKG = { name: '@yowasp/clang', version: '22.0.0-git20695-13' };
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
  [/hides overloaded virtual function|non-virtual member function marked 'override'|marked 'override' but does not override/, () => 'cette méthode ne correspond à aucune méthode de Script. Méthodes : start(), update(float dt), fixed_update(float dt), on_collision(Object autre), on_message(text message), on_click(), on_destroy()'],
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
  start() {
    if (this.proc) return this.ready;
    const p = this.proc = fork(path.join(__dirname, 'clang-worker.mjs'), [this.dir()], { execPath: this.node, execArgv: [], env: { ...process.env, ELECTRON_RUN_AS_NODE: '1' }, stdio: ['ignore', 'ignore', 'pipe', 'ipc'], windowsHide: true });
    let err = ''; p.stderr.on('data', d => { err = (err + d).slice(-2000); });
    this.ready = new Promise((ok, no) => {
      p.on('message', m => { if (m.ready) ok(); else { const w = this.wait.get(m.id); this.wait.delete(m.id); if (w) w.ok(m); } });
      p.on('exit', () => { if (this.proc === p) this.proc = null; const e = new Error('Le compilateur C++ s\'est arrêté. ' + err.trim().split('\n').pop()); no(e); for (const w of this.wait.values()) w.no(e); this.wait.clear(); });
    });
    this.ready.catch(() => { /* rendu à celui qui attend */ });
    return this.ready;
  }
  stop() { if (this.proc) this.proc.kill(); this.proc = null; }
  async run(job) { await this.start(); const id = ++this.n; return new Promise((ok, no) => { this.wait.set(id, { ok, no }); this.proc.send({ id, ...job }); }); }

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
   * source : texte non enregistré de l'éditeur, à la place du fichier.
   */
  compile(project, rel, source) {
    const key = project + '|' + rel, last = this.running.get(key) || Promise.resolve();
    const p = last.catch(() => {}).then(() => this.compile1(project, rel, source)); this.running.set(key, p); p.finally(() => { if (this.running.get(key) === p) this.running.delete(key); }).catch(() => {}); return p;
  }
  async compile1(project, rel, source) {
    rel = rel.replace(/\\/g, '/'); const files = this.gather(project, rel); if (source != null) files[rel] = source;
    if (files[rel] == null) throw new Error(`Fichier introuvable : ${rel}`);
    const head = HEADERS(), hash = crypto.createHash('sha256').update(JSON.stringify([PKG.version, 3, head, rel, files])).digest('hex').slice(0, 32), base = path.join(this.cache, hash);
    try { const meta = JSON.parse(fs.readFileSync(base + '.json', 'utf8')); return { ...meta, hash, cached: true, wasm: meta.ok ? fs.readFileSync(base + '.wasm') : null }; } catch { /* pas encore compilé */ }
    if (!this.installed()) return { ok: false, missing: true, errors: [{ file: rel, line: 1, col: 1, message: 'le C++ n\'est pas installé : menu Plugins > Langages, puis « Installer le C++ » (27 Mo)' }], warnings: [] };
    const tree = { include: head }; const put = (r, t) => { const ps = ('src/' + r).split('/'); let d = tree; for (const p of ps.slice(0, -1)) d = d[p] = d[p] || {}; d[ps[ps.length - 1]] = t; }; for (const [r, t] of Object.entries(files)) put(r, t);
    const r = await this.run({ files: tree, main: '/src/' + rel }), diag = diagnostics(r.log, rel), errors = diag.filter(d => !d.warning), warnings = diag.filter(d => d.warning);
    if (!r.wasm && !errors.length) errors.push({ file: rel, line: 1, col: 1, message: r.log.trim().split('\n').slice(-3).join(' ') || 'compilation impossible' });
    let meta = { ok: false, errors, warnings, ms: r.ms }, wasm = null;
    if (r.wasm) {
      const raw = new Uint8Array(Buffer.from(r.wasm, 'base64'));
      if (!/\bMAXY_SCRIPT\s*\(/.test(files[rel])) meta.errors = [{ file: rel, line: files[rel].split('\n').length, col: 1, message: 'il manque MAXY_SCRIPT(NomDeTaClasse) à la fin du fichier : cette ligne relie la classe au jeu' }];
      else {
        const g = guard(raw), map = lineMap(raw, g.moved, f => f.startsWith('/src/')); map.files = map.files.map(f => f.slice(5));
        // les noms et le débogage sont en sections séparées, après le code : les retirer ne change pas les adresses du code
        wasm = Buffer.from(strip(g.bytes)); const shift = codeStart(g.bytes) - codeStart(wasm); if (shift) map.at = map.at.map(a => a - shift);
        meta = { ok: true, errors, warnings, ms: r.ms, lines: map };
      }
    }
    fs.mkdirSync(this.cache, { recursive: true }); if (wasm) fs.writeFileSync(base + '.wasm', wasm); fs.writeFileSync(base + '.json', JSON.stringify(meta));
    return { ...meta, hash, wasm };
  }
}
const { sections } = require('./wasm-guard.js');
const codeStart = b => { const s = sections(b).find(x => x.id === 10); return s ? s.start : 0; };
module.exports = { CppCompiler, diagnostics, PKG };
