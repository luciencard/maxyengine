// Ce que les compilateurs C++ et C# ont en commun : installer un outil à la demande (empreinte vérifiée) et lui parler dans un autre processus.
const { fork } = require('child_process'), fs = require('fs'), path = require('path'), crypto = require('crypto'), zlib = require('zlib');
const HERE = __dirname.replace(/app\.asar(?=[\\/])/, 'app.asar.unpacked');      // application installée : le processus de compilation est hors de l'archive

/** Télécharge un paquet { url, size, sha256 } ; refuse un fichier incomplet ou différent. */
async function download(pkg, url, progress) {
  const r = await fetch(url, { redirect: 'follow' }); if (!r.ok) throw new Error(`Le serveur a répondu ${r.status}. Réessaie plus tard.`);
  const parts = [], h = crypto.createHash('sha256'); let n = 0;
  for await (const c of r.body) { parts.push(Buffer.from(c)); h.update(c); n += c.length; if (n > pkg.size) break; progress(n); }
  if (n !== pkg.size || h.digest('hex') !== pkg.sha256) throw new Error('Le fichier reçu est incomplet ou différent de celui attendu : rien n\'a été installé.');
  return Buffer.concat(parts);
}
/** Fichiers d'une archive .tgz : [nom, contenu]. */
function* untar(data) {
  const tar = zlib.gunzipSync(data);
  for (let i = 0; i + 512 <= tar.length && tar[i];) { const str = (a, l) => tar.toString('utf8', i + a, i + a + l).replace(/\0.*$/s, ''), size = parseInt(str(124, 12).trim() || '0', 8); yield [str(0, 100), () => tar.subarray(i + 512, i + 512 + size)]; i += 512 + Math.ceil(size / 512) * 512; }
}
/** Fichiers d'une archive .zip ou .nupkg : [nom, contenu]. */
function* unzip(b) {
  let e = b.length - 22; while (e >= 0 && b.readUInt32LE(e) !== 0x06054b50) e--; if (e < 0) throw new Error('archive illisible');
  for (let k = 0, p = b.readUInt32LE(e + 16), n = b.readUInt16LE(e + 10); k < n; k++) {
    const method = b.readUInt16LE(p + 10), size = b.readUInt32LE(p + 20), ln = b.readUInt16LE(p + 28), at = b.readUInt32LE(p + 42), name = b.toString('utf8', p + 46, p + 46 + ln);
    yield [name, () => { const s = at + 30 + b.readUInt16LE(at + 26) + b.readUInt16LE(at + 28), d = b.subarray(s, s + size); return method ? zlib.inflateRawSync(d) : d; }];
    p += 46 + ln + b.readUInt16LE(p + 30) + b.readUInt16LE(p + 32);
  }
}

class Tool {
  /** tools : dossier des outils installés ; node : programme qui lance le processus (Electron en mode Node). */
  constructor({ tools, cache, node = process.execPath }) { this.tools = tools; this.cache = cache; this.node = node; this.wait = new Map(); this.n = 0; this.proc = null; this.busy = 0; }
  /** À définir : label, worker (fichier), args(), packages [{ url, size, sha256, files(data), to(nom) → chemin ou null }], folder, proofs [chemins]. */
  dir() { return path.join(this.tools, this.folder); }
  installed() { return this.proofs.every(f => fs.existsSync(path.join(this.dir(), f))); }
  /** Un téléchargement coupé ne laisse rien à moitié installé. urls : adresses de remplacement, pour les essais. */
  install(progress = () => {}, urls = []) {
    if (this.installing) return this.installing;
    const work = async () => {
      if (this.installed()) return true;
      const total = this.packages.reduce((a, p) => a + p.size, 0), tmp = this.dir() + '.part'; let before = 0; fs.rmSync(tmp, { recursive: true, force: true });
      try {
        for (const [i, p] of this.packages.entries()) {
          const data = await download(p, [].concat(urls)[i] || p.url, n => progress((before + n) / total * 0.95)); before += p.size;
          for (const [name, get] of p.files(data)) { const to = p.to(name); if (!to) continue; const f = path.join(tmp, to); fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, get()); }
        }
        this.finish(tmp); fs.rmSync(this.dir(), { recursive: true, force: true }); fs.renameSync(tmp, this.dir());
      } finally { fs.rmSync(tmp, { recursive: true, force: true }); }
      progress(1); if (!this.installed()) throw new Error('L\'installation est incomplète.'); return true;
    };
    this.installing = work().finally(() => { this.installing = null; }); return this.installing;
  }
  finish() { /* rien de plus */ }
  start() {
    if (this.proc) return this.ready;
    const p = this.proc = fork(path.join(HERE, this.worker), this.args(), { execPath: this.node, execArgv: [], env: { ...process.env, ELECTRON_RUN_AS_NODE: '1' }, stdio: ['ignore', 'ignore', 'pipe', 'ipc'], windowsHide: true });
    let err = ''; p.stderr.on('data', d => { err = (err + d).slice(-2000); });
    this.ready = new Promise((ok, no) => {
      p.on('message', m => { if (m.ready) ok(); else { const w = this.wait.get(m.id); this.wait.delete(m.id); if (w) w.ok(m); } });
      p.on('exit', () => { const e = new Error(`Le compilateur ${this.label} s'est arrêté. ` + err.trim().split('\n').pop()); no(e); if (this.proc !== p) return; this.proc = null; for (const w of this.wait.values()) w.no(e); this.wait.clear(); });
    });
    this.ready.catch(() => { /* rendu à celui qui attend */ });
    this.hold(0);
    return this.ready;
  }
  /** Au repos, le compilateur n'empêche pas le programme qui l'a lancé de se fermer. */
  hold(n) { this.busy += n; const p = this.proc; if (!p) return; const k = this.busy > 0 ? 'ref' : 'unref'; p[k](); if (p.channel) p.channel[k](); if (p.stderr && p.stderr[k]) p.stderr[k](); }
  stop() { const p = this.proc; if (!p) return; this.proc = null; for (const w of this.wait.values()) w.no(new Error('compilation arrêtée')); this.wait.clear(); p.kill(); }
  async run(job) {
    this.start(); this.hold(1);
    try { await this.ready; const id = ++this.n; return await new Promise((ok, no) => { this.wait.set(id, { ok, no }); this.proc.send({ id, ...job }); }); } finally { this.hold(-1); }
  }
}
module.exports = { Tool, untar, unzip };
