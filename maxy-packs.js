// Magasin de packs : gros contenus (matières, ciels, modèles, projets) téléchargés depuis MaxyEngine.
// Un pack est un .zip publié dans les versions GitHub du moteur. La liste (packs.json) donne sa taille et son empreinte SHA-256.
// Installé dans <données de l'appli>/packs/<id>/ : pack.json (contenu) et ses fichiers. Aucun programme dans un pack.
'use strict';
const fs = require('fs'), fsp = fs.promises, path = require('path'), zlib = require('zlib'), crypto = require('crypto');
const { pipeline } = require('stream/promises');
const { Transform, Readable } = require('stream');

const ONLINE = 'https://github.com/luciencard/maxyengine/releases/download/';

const ID = /^[a-z0-9][a-z0-9-]{1,40}$/;
const ALLOWED = /\.(json|txt|md|jpg|jpeg|png|webp|hdr|glb|gltf|bin|ogg|mp3|wav|maxycode)$/i;

module.exports = function createPacks({ dir, bundled, base: BASE = ONLINE }) {
  const LIST = BASE + 'packs/packs.json';
  const root = () => dir();
  const listFile = () => path.join(root(), 'packs.json');
  const jobs = new Map();
  let merged = null;

  const readJson = async f => JSON.parse(await fsp.readFile(f, 'utf8'));
  const clean = list => (Array.isArray(list && list.packs) ? list.packs : []).filter(p => p && ID.test(p.id || '') && /^[0-9a-f]{64}$/.test(p.sha256 || '') && String(p.url || '').startsWith(BASE) && p.size > 0);

  /** Liste du magasin : en ligne d'abord, sinon la dernière lue, sinon celle livrée avec le moteur. */
  async function catalog(local) {
    let list = null, online = false;
    if (!local) try {
      const r = await fetch(LIST, { redirect: 'follow', signal: AbortSignal.timeout(12000) });
      if (r.ok) { list = await r.json(); online = clean(list).length > 0; if (online) { await fsp.mkdir(root(), { recursive: true }); await fsp.writeFile(listFile(), JSON.stringify(list)); } }
    } catch { /* pas de connexion */ }
    if (!online) list = await readJson(listFile()).catch(() => readJson(bundled)).catch(() => ({ packs: [] }));
    const have = await installed();
    return { online, packs: clean(list).map(p => ({ ...p, installed: have.get(p.id) || null, job: jobs.has(p.id) ? jobs.get(p.id).state : null, partial: partial(p.id) })) };
  }
  const partFile = id => path.join(root(), id + '.part');
  const partial = id => { try { return fs.statSync(partFile(id)).size; } catch { return 0; } };

  async function installed() {
    const out = new Map();
    for (const e of await fsp.readdir(root(), { withFileTypes: true }).catch(() => [])) {
      if (!e.isDirectory() || !ID.test(e.name)) continue;
      try { out.set(e.name, (await readJson(path.join(root(), e.name, 'pack.json'))).version || 1); } catch { /* installation interrompue */ }
    }
    return out;
  }

  /** Téléchargement qui reprend où il s'était arrêté, avec de nouveaux essais quand la connexion coupe. */
  async function download(pack, job, progress) {
    const file = partFile(pack.id);
    for (let fail = 0; ;) {
      let at = partial(pack.id);
      if (at > pack.size) { await fsp.rm(file, { force: true }); at = 0; }
      if (at === pack.size) return file;
      try {
        const stall = new AbortController();
        let timer; const alive = () => { clearTimeout(timer); timer = setTimeout(() => stall.abort(new Error('connexion interrompue')), 45000); };
        alive();
        try {
          const r = await fetch(pack.url, { redirect: 'follow', headers: at ? { range: `bytes=${at}-` } : {}, signal: AbortSignal.any([job.abort.signal, stall.signal]) });
          if (!r.ok) throw new Error(`réponse ${r.status} du serveur`);
          if (at && r.status !== 206) at = 0;
          const before = at;
          const count = new Transform({ transform(chunk, _e, cb) { alive(); at += chunk.length; progress('download', at / pack.size, at); cb(null, chunk); } });
          await pipeline(Readable.fromWeb(r.body), count, fs.createWriteStream(file, { flags: before ? 'a' : 'w' }));
          if (at > before) fail = 0;
        } finally { clearTimeout(timer); }
      } catch (e) {
        if (job.abort.signal.aborted) throw new Error('Téléchargement mis en pause.');
        if (e.code === 'ENOSPC') throw new Error('Plus de place sur le disque.');
        if (++fail > 6) throw new Error(`Connexion perdue (${e.message}). Reprends plus tard : ce qui est téléchargé est gardé.`);
        progress('wait', at / pack.size, at);
        await new Promise(r => { const t = setTimeout(r, Math.min(30000, 1500 * 2 ** fail)); job.abort.signal.addEventListener('abort', () => { clearTimeout(t); r(); }, { once: true }); });
        if (job.abort.signal.aborted) throw new Error('Téléchargement mis en pause.');
      }
    }
  }

  async function checksum(file, size, progress) {
    const h = crypto.createHash('sha256'); let at = 0;
    for await (const c of fs.createReadStream(file, { highWaterMark: 1 << 20 })) { h.update(c); at += c.length; progress('check', at / size, at); }
    return h.digest('hex');
  }

  async function install(id, onProgress) {
    if (!ID.test(id || '')) throw new Error('Pack inconnu.');
    if (jobs.has(id)) throw new Error('Ce pack est déjà en cours de téléchargement.');
    const job = { abort: new AbortController(), state: { step: 'download', ratio: 0 } };
    jobs.set(id, job);
    let last = 0;
    const progress = (step, ratio, bytes) => { const changed = step !== job.state.step; job.state = { step, ratio, bytes }; const now = Date.now(); if (changed || now - last > 200 || ratio >= 1) { last = now; onProgress({ id, step, ratio, bytes }); } };
    try {
      const pack = (await catalog()).packs.find(p => p.id === id);
      if (!pack) throw new Error('Pack introuvable dans le magasin.');
      await fsp.mkdir(root(), { recursive: true });
      const free = await fsp.statfs(root()).then(s => s.bavail * s.bsize, () => Infinity);
      const need = pack.size - partial(id) + (pack.unpacked || pack.size);
      if (free < need + 2e8) throw new Error(`Il faut ${(need / 1e9).toFixed(1)} Go libres sur le disque, il en reste ${(free / 1e9).toFixed(1)}.`);
      const file = await download(pack, job, progress);
      if (await checksum(file, pack.size, progress) !== pack.sha256) { await fsp.rm(file, { force: true }); throw new Error('Le fichier reçu est abîmé. Relance le téléchargement.'); }
      const tmp = path.join(root(), '.' + id + '.tmp'), dest = path.join(root(), id);
      await fsp.rm(tmp, { recursive: true, force: true });
      await unzip(file, tmp, r => progress('unpack', r));
      const m = await readJson(path.join(tmp, 'pack.json')).catch(() => null);
      if (!m || m.id !== id) throw new Error('Contenu du pack illisible.');
      await fsp.rm(dest, { recursive: true, force: true });
      await fsp.rename(tmp, dest);
      await fsp.rm(file, { force: true });
      merged = null;
      onProgress({ id, step: 'done', ratio: 1 });
      return { id, name: pack.name };
    } catch (e) {
      await fsp.rm(path.join(root(), '.' + id + '.tmp'), { recursive: true, force: true }).catch(() => {});
      onProgress({ id, step: 'stopped', ratio: 0, error: e.message });
      throw e;
    } finally { jobs.delete(id); }
  }
  const pause = id => { const j = jobs.get(id); if (j) j.abort.abort(); return !!j; };
  async function remove(id) {
    if (!ID.test(id || '')) throw new Error('Pack inconnu.');
    pause(id);
    await fsp.rm(path.join(root(), id), { recursive: true, force: true });
    await fsp.rm(partFile(id), { force: true }).catch(() => {});
    merged = null;
    return true;
  }

  /** Contenu des packs installés, au format de la bibliothèque : chaque fichier commence par « packs/<id>/ ». */
  async function items() {
    if (merged) return merged;
    const out = { packs: [], items: [] };
    for (const id of (await installed()).keys()) {
      const m = await readJson(path.join(root(), id, 'pack.json')).catch(() => null);
      if (!m || !Array.isArray(m.items)) continue;
      out.packs.push({ id, name: m.name, count: m.items.length, source: m.source || '' });
      for (const it of m.items) out.items.push({ ...it, pack: id, packName: m.name, file: `packs/${id}/${it.file}`, thumb: it.thumb ? `packs/${id}/${it.thumb}` : null });
    }
    return (merged = out);
  }
  /** Chemin réel d'un fichier « packs/<id>/... » (jamais hors du dossier du pack). */
  function resolve(rel) {
    const [head, id, ...rest] = String(rel).split('/');
    if (head !== 'packs' || !ID.test(id || '') || !rest.length) return null;
    const base = path.join(root(), id), full = path.resolve(base, rest.join('/'));
    return full.startsWith(path.resolve(base) + path.sep) ? full : null;
  }
  return { catalog, install, pause, remove, items, resolve, root, reset: () => { merged = null; } };
};

/** Décompresse un .zip sans le charger en mémoire (entrées stockées ou « deflate », moins de 4 Go). */
async function unzip(file, dest, onRatio) {
  const fd = await fsp.open(file, 'r');
  try {
    const { size } = await fd.stat(), tail = Buffer.alloc(Math.min(size, 65557));
    await fd.read(tail, 0, tail.length, size - tail.length);
    const e = tail.lastIndexOf(Buffer.from([0x50, 0x4b, 5, 6]));
    if (e < 0) throw new Error('Archive illisible.');
    const count = tail.readUInt16LE(e + 10), len = tail.readUInt32LE(e + 12), cd = Buffer.alloc(len);
    await fd.read(cd, 0, len, tail.readUInt32LE(e + 16));
    const base = path.resolve(dest);
    await fsp.mkdir(base, { recursive: true });
    for (let i = 0, p = 0, done = 0; i < count; i++) {
      if (p + 46 > len || cd.readUInt32LE(p) !== 0x02014b50) throw new Error('Archive illisible.');
      const method = cd.readUInt16LE(p + 10), csize = cd.readUInt32LE(p + 20), usize = cd.readUInt32LE(p + 24), nl = cd.readUInt16LE(p + 28), off = cd.readUInt32LE(p + 42);
      const name = cd.toString('utf8', p + 46, p + 46 + nl);
      p += 46 + nl + cd.readUInt16LE(p + 30) + cd.readUInt16LE(p + 32);
      done += csize;
      if (name.endsWith('/')) continue;
      const full = path.resolve(base, name);
      if (!full.startsWith(base + path.sep) || !ALLOWED.test(name)) throw new Error(`Fichier refusé dans le pack : ${name}`);
      const h = Buffer.alloc(30); await fd.read(h, 0, 30, off);
      const start = off + 30 + h.readUInt16LE(26) + h.readUInt16LE(28);
      await fsp.mkdir(path.dirname(full), { recursive: true });
      if (!csize) { await fsp.writeFile(full, ''); continue; }
      let got = 0;
      const limit = new Transform({ transform(c, _e, cb) { got += c.length; cb(got > usize ? new Error('Archive abîmée.') : null, c); } });
      const src = fs.createReadStream(file, { start, end: start + csize - 1, highWaterMark: 1 << 18 });
      if (method === 0) await pipeline(src, limit, fs.createWriteStream(full));
      else if (method === 8) await pipeline(src, zlib.createInflateRaw(), limit, fs.createWriteStream(full));
      else throw new Error('Compression non prise en charge.');
      if (got !== usize) throw new Error('Archive abîmée.');
      onRatio(done / size);
    }
  } finally { await fd.close(); }
}
module.exports.unzip = unzip;
