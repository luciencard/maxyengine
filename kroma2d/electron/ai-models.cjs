/**
 * Kroma2D Studio — modèles IA : fournis dans l'application (version complète) ou installés une seule fois
 * dans le dossier utilisateur. Chaque fichier est contrôlé par SHA-256 avant d'être accepté.
 */
const { app, ipcMain, dialog, net } = require('electron');
const path = require('node:path');
const fs = require('node:fs');
const fsp = require('node:fs/promises');
const crypto = require('node:crypto');

const BASE_URL = process.env.KROMA2D_MODELS_URL || 'https://github.com/luciencard/kroma2d-studio/releases/download/contenu-v6/';
const resRoot = () => (app.isPackaged ? (globalThis.kromaRessources || process.resourcesPath) : path.join(__dirname, '../vendor'));

function manifest() {
  const dir = app.isPackaged ? path.join((globalThis.kromaRessources || process.resourcesPath), 'licenses') : resRoot();
  return JSON.parse(fs.readFileSync(path.join(dir, 'manifest-ai.json'), 'utf8')).map((m) => ({ name: m.file.replace(/^ai-models\//, ''), bytes: m.bytes, sha256: m.sha256 }));
}
const sizeOf = (p) => { try { return fs.statSync(p).size; } catch { return -1; } };
let list = null;
const models = () => (list = list || manifest());
const present = (dir, m) => sizeOf(path.join(dir, m.name)) === m.bytes;

/** Dossier utilisé par le moteur IA : celui de l'application s'il est complet, sinon celui de l'utilisateur. */
function modelsDir() {
  const bundled = path.join(resRoot(), 'ai-models');
  if (models().every((m) => present(bundled, m))) return bundled;
  for (const d of globalThis.kromaModeles || []) if (models().some((m) => present(d, m))) return d;
  return path.join(app.getPath('userData'), 'ai-models');
}
function status() {
  const dir = modelsDir(), missing = models().filter((m) => !present(dir, m)), core = missing.filter((m) => !m.name.startsWith('tts/')), sum = (l) => l.reduce((a, b) => a + b.bytes, 0);
  return { ready: !core.length, voicesReady: core.length === missing.length, dir, total: models().length, missing: missing.length, totalBytes: sum(models()), missingBytes: sum(missing) };
}
async function sha256(file) {
  const h = crypto.createHash('sha256');
  for await (const c of fs.createReadStream(file, { highWaterMark: 1 << 20 })) h.update(c);
  return h.digest('hex');
}

function registerModels({ send, onChanged }) {
  let abort = null;
  const start = () => { if (abort) throw new Error('Une installation est déjà en cours.'); abort = new AbortController(); return abort.signal; };
  /** Suit les octets reçus et prévient l'interface quatre fois par seconde au plus. */
  const tracker = (total) => {
    let done = 0, last = 0;
    return (n, name) => { done += n; if (Date.now() - last > 250 || done >= total) { last = Date.now(); send('models:progress', { done, total, name }); } };
  };

  async function fetchOne(m, dir, signal, tick) {
    const dest = path.join(dir, m.name), part = `${dest}.part`;
    await fsp.mkdir(path.dirname(dest), { recursive: true });
    let have = Math.max(0, sizeOf(part));
    if (have > m.bytes) { await fsp.rm(part, { force: true }); have = 0; }
    if (have < m.bytes) {
      const r = await net.fetch(BASE_URL + path.basename(m.name), { signal, headers: have ? { Range: `bytes=${have}-` } : {} });
      if (!r.ok) throw new Error(`Le serveur a répondu ${r.status} pour ${m.name}.`);
      if (have && r.status !== 206) have = 0; // reprise refusée : on repart du début
      tick(have, m.name);
      const out = await fsp.open(part, have ? 'a' : 'w');
      try { for await (const c of r.body) { if (signal.aborted) throw new Error('annulé'); await out.write(c); tick(c.length, m.name); } } finally { await out.close(); }
    } else tick(have, m.name);
    if (sizeOf(part) !== m.bytes) throw new Error(`Téléchargement incomplet : ${m.name}. Relancez pour reprendre.`);
    if ((await sha256(part)) !== m.sha256) { await fsp.rm(part, { force: true }); throw new Error(`Fichier abîmé pendant le transfert : ${m.name}. Relancez pour le reprendre.`); }
    await fsp.rename(part, dest);
  }

  ipcMain.handle('models:status', () => ({ ...status(), busy: Boolean(abort) }));
  ipcMain.handle('models:cancel', () => { abort?.abort(); return { ok: true }; });
  ipcMain.handle('models:download', async () => {
    try {
      const signal = start(), dir = modelsDir(), todo = models().filter((m) => !present(dir, m));
      await fsp.mkdir(dir, { recursive: true });
      const tick = tracker(todo.reduce((a, b) => a + b.bytes, 0));
      for (const m of todo) await fetchOne(m, dir, signal, tick);
      onChanged();
      return { ok: true, ...status() };
    } catch (e) {
      if (abort?.signal.aborted) return { ok: false, canceled: true, ...status() };
      const offline = /net::ERR_/.test(String(e.message));
      return { ok: false, error: offline ? 'Connexion internet interrompue. Relancez pour reprendre là où ça s’est arrêté.' : String(e.message || e), ...status() };
    } finally { abort = null; }
  });
  /** Installation sans internet : l'utilisateur désigne un dossier contenant les fichiers .onnx (clé USB, autre PC). */
  ipcMain.handle('models:import', async (_e, folder) => {
    let from = folder;
    if (!from) {
      const r = await dialog.showOpenDialog({ title: 'Dossier contenant les modèles IA (.onnx)', properties: ['openDirectory'] });
      if (r.canceled) return { ok: false, canceled: true, ...status() };
      from = r.filePaths[0];
    }
    try {
      const signal = start(), dir = modelsDir(), sub = path.join(from, 'ai-models');
      if (fs.existsSync(sub)) from = sub;
      const todo = models().filter((m) => !present(dir, m)), found = todo.filter((m) => present(from, m));
      if (todo.length && !found.length) throw new Error('Aucun modèle Kroma2D dans ce dossier. Choisissez le dossier « ai-models » extrait du pack IA.');
      await fsp.mkdir(dir, { recursive: true });
      const tick = tracker(found.reduce((a, b) => a + b.bytes, 0));
      for (const m of found) {
        if (signal.aborted) break;
        const src = path.join(from, m.name), dest = path.join(dir, m.name);
        if ((await sha256(src)) !== m.sha256) throw new Error(`Fichier abîmé : ${m.name}.`);
        await fsp.mkdir(path.dirname(dest), { recursive: true }); await fsp.copyFile(src, `${dest}.part`); await fsp.rename(`${dest}.part`, dest); tick(m.bytes, m.name);
      }
      onChanged();
      return { ok: true, ...status() };
    } catch (e) { return { ok: false, error: String(e.message || e), ...status() }; } finally { abort = null; }
  });
  app.on('will-quit', () => abort?.abort());
}

module.exports = { registerModels, modelsDir, modelsStatus: status };
