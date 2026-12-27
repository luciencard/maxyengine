// Kroma2D Studio dans MaxyEngine : l'application de dessin, d'animation et d'effets s'ouvre dans un onglet de l'éditeur.
// Ses fonctions système (kroma2d/electron) tournent telles quelles, avec une copie isolée du module « electron » :
// ses messages restent sur l'onglet, sa fenêtre est l'onglet, et ses fichiers arrivent dans les assets du projet.
const Module = require('module'), path = require('path'), fs = require('fs'), os = require('os'), { EventEmitter } = require('events');
const electron = require('electron'), { app, dialog, BrowserWindow, ipcMain, shell } = electron;
const K = path.join(__dirname, 'kroma2d'), PRELOAD = path.join(K, 'electron', 'preload.cjs'), PORT = 43310;

let lance = false, invite = null, hote = null, dossier = null, facade = null, ouvrir = null, fini = null;
const poignees = new Map(), ecoutes = [], appels = new Map(), contenus = new Set(), modifiees = new Set();      // modifiees : images du projet ouvertes ici, que l'enregistrement remplace
const IMAGES = /\.(png|jpe?g|webp|gif|bmp|svg)$/i;

/** L'application Kroma2D installée sur cet ordinateur prête ses ressources lourdes : sons, modèles 3D, FFmpeg, IA. */
function installee() {
  const l = process.platform === 'win32' ? [path.join(process.env.LOCALAPPDATA || '', 'Programs', 'Kroma2D-Studio', 'resources'), path.join(process.env.LOCALAPPDATA || '', 'Programs', 'Kroma2D Studio', 'resources')]
    : process.platform === 'darwin' ? ['/Applications/Kroma2D Studio.app/Contents/Resources'] : ['/opt/Kroma2D Studio/resources'];
  return l.find(d => fs.existsSync(path.join(d, 'studio-vault'))) || null;
}
const assets = () => path.join(dossier, 'assets');
function libre(nom) {      // un nouveau nom si le fichier existe déjà : rien n'est écrasé sans le dire
  const ext = path.extname(nom), b = path.basename(nom, ext).replace(/[<>:"/\\|?*\x00-\x1f]/g, '_').trim() || 'image'; let p = path.join(assets(), b + ext), i = 2;
  for (const m of modifiees) if (path.basename(m).toLowerCase() === (b + ext).toLowerCase()) return m;
  while (fs.existsSync(p)) p = path.join(assets(), `${b}-${i++}${ext}`);
  return p;
}
const dis = (canal, x) => { if (hote && !hote.isDestroyed()) hote.webContents.send(canal, x); };
function relie(contents) {
  if (contenus.has(contents)) return; contenus.add(contents);
  for (const [c, f] of poignees) contents.ipc.handle(c, f);
  for (const [c, f] of ecoutes) contents.ipc.on(c, f);
  contents.once('destroyed', () => contenus.delete(contents));
}
const fausseIpc = {
  handle(c, f) { poignees.set(c, f); for (const w of contenus) { try { w.ipc.removeHandler(c); w.ipc.handle(c, f); } catch { /* fermé */ } } },
  removeHandler(c) { poignees.delete(c); for (const w of contenus) w.ipc.removeHandler(c); },
  on(c, f) { ecoutes.push([c, f]); for (const w of contenus) w.ipc.on(c, f); return fausseIpc; },
  removeListener() { return fausseIpc; }
};
/** La « fenêtre » de Kroma2D est l'onglet ; ses autres fenêtres (file de rendu) restent de vraies fenêtres. */
class Facade extends EventEmitter {
  constructor() { super(); this.webContents = invite; this.mort = false; facade = this; }
  isDestroyed() { return this.mort || this.webContents.isDestroyed(); }
  loadFile(f, o) { return this.webContents.loadFile(f, o); } loadURL(u) { return this.webContents.loadURL(u); }
  show() {} focus() { if (hote) hote.focus(); } hide() {} setTitle() {} setProgressBar(v) { if (hote && !hote.isDestroyed()) hote.setProgressBar(v); } flashFrame() {} isVisible() { return true; } isFocused() { return !!hote && hote.isFocused(); } isMinimized() { return !!hote && hote.isMinimized(); } restore() {} close() {} destroy() {}
}
const FausseFenetre = new Proxy(BrowserWindow, {
  construct(C, [o]) { if (invite && !facade) return new Facade(); const w = new C(o); relie(w.webContents); return w; },
  get(C, k) { if (k === 'getAllWindows') return () => (facade ? [facade] : []); if (k === 'fromWebContents') return c => (c === invite ? facade : C.fromWebContents(c)); const v = C[k]; return typeof v === 'function' ? v.bind(C) : v; }
});
const vraie = w => (w instanceof BrowserWindow ? w : hote);
const fauxDialogue = new Proxy(dialog, { get(d, k) {
  if (k === 'showSaveDialog') return async (w, o = {}) => {
    const nom = path.basename(o.defaultPath || 'image.png');
    if (dossier) { const p = libre(nom); fini = p; return { canceled: false, filePath: p }; }
    return d.showSaveDialog(vraie(w), { ...o, defaultPath: dossier && !path.isAbsolute(o.defaultPath || '') ? path.join(assets(), nom) : o.defaultPath });
  };
  if (k === 'showOpenDialog') return async (w, o = {}) => {
    if (dossier && (o.properties || []).includes('openDirectory')) { const p = path.join(assets(), 'kroma2d'); fs.mkdirSync(p, { recursive: true }); return { canceled: false, filePaths: [p] }; }
    return d.showOpenDialog(vraie(w), { ...o, defaultPath: o.defaultPath || (dossier ? assets() : undefined) });
  };
  if (k === 'showMessageBox') return (w, o) => d.showMessageBox(vraie(w), o || w);
  const v = d[k]; return typeof v === 'function' ? v.bind(d) : v;
} });
const VERSION = () => { try { return JSON.parse(fs.readFileSync(path.join(K, 'version.json'), 'utf8')).version; } catch { return ''; } };
const cache = {};
const fausseApp = new Proxy(app, { get(a, k) {
  if (k === 'whenReady') return () => Promise.resolve();
  if (k === 'on' || k === 'once') return (e, f) => { if (e === 'activate') ouvrir = f; else if (e === 'will-quit') a.on(e, f); else if (e === 'window-all-closed') cache.ferme = f; return fausseApp; };
  if (k === 'quit' || k === 'exit' || k === 'relaunch' || k === 'setPath') return () => {};
  if (k === 'getPath') return n => { if (n !== 'userData') return a.getPath(n); const d = path.join(a.getPath('userData'), 'kroma2d'); fs.mkdirSync(d, { recursive: true }); return d; };
  if (k === 'getVersion') return VERSION;
  if (k === 'isPackaged') return !!globalThis.kromaRessources;
  const v = a[k]; return typeof v === 'function' ? v.bind(a) : v;
} });
const faux = new Proxy(electron, { get: (e, k) => (k === 'app' ? fausseApp : k === 'ipcMain' ? fausseIpc : k === 'BrowserWindow' ? FausseFenetre : k === 'dialog' ? fauxDialogue : e[k]) });
const charge = Module._load;
Module._load = function (nom, parent, ...r) { return nom === 'electron' && parent && parent.filename && parent.filename.startsWith(K + path.sep) ? faux : charge.call(this, nom, parent, ...r); };

function demarre() {
  if (lance) { if (ouvrir) ouvrir(); return; }
  lance = true; const res = installee();
  if (res) { globalThis.kromaRessources = res; process.env.KROMA_ORT = path.join(res, 'app.asar', 'node_modules', 'onnxruntime-node'); }
  globalThis.kromaModeles = ['kroma2d-studio', 'Kroma2D Studio'].map(n => path.join(app.getPath('appData'), n, 'ai-models'));
  process.env.KROMA_MCP_PORT = String(PORT);
  poignees.clear(); require(path.join(K, 'electron', 'main.cjs'));
  // L'écriture d'un fichier dans le projet est annoncée à l'éditeur, qui le montre dans les assets
  for (const c of ['fs:writeFile', 'fs:writeMultipleFiles', 'video:finish']) { const f = poignees.get(c); if (f) poignees.set(c, async (...a) => { const r = await f(...a), p = (r && (r.filePath || r.outputPath || r.folderPath)) || fini; if (p && dossier && String(p).startsWith(dossier)) dis('kroma:ecrit', path.relative(dossier, String(p)).split(path.sep).join('/')); return r; }); }
}
/** Un outil de Kroma2D (dessin, animation, export…), exécuté dans l'onglet ouvert. */
function outil(name, args) {
  return new Promise((ok, non) => {
    if (!invite || invite.isDestroyed()) return non(new Error("Ouvre d'abord l'onglet Kroma2D."));
    const callId = 'maxy-' + Date.now() + '-' + Math.random().toString(36).slice(2), t = setTimeout(() => { appels.delete(callId); non(new Error('Kroma2D ne répond pas (' + name + ')')); }, 60000);
    appels.set(callId, r => { clearTimeout(t); ok(r); }); invite.send('mcp:tool-call', { callId, name, args });
  });
}
fausseIpc.on('mcp:tool-result', (_e, p) => { const f = p && appels.get(p.callId); if (f) { appels.delete(p.callId); f(p.result); } });

/** À appeler pour chaque fenêtre de projet : l'onglet y est permis, et seulement avec la page de Kroma2D. */
function accueille(win, dir) {
  win.webContents.on('will-attach-webview', (e, prefs, params) => {
    if (params.src !== 'about:blank#kroma2d') { e.preventDefault(); return; }
    delete prefs.preloadURL; Object.assign(prefs, { preload: PRELOAD, contextIsolation: true, nodeIntegration: false, sandbox: false, backgroundThrottling: false, webSecurity: true });
  });
  win.webContents.on('did-attach-webview', (_e, contents) => {
    invite = contents; hote = win; dossier = dir; facade = null; modifiees.clear(); if (!lance) demarre2(contents); else { relie(contents); demarre(); }
    contents.once('destroyed', () => {
      if (invite !== contents) return; const f = facade; invite = null; facade = null; hote = null;
      if (f) { f.mort = true; try { f.emit('closed'); } catch { /* déjà fermée */ } } if (cache.ferme) { try { cache.ferme(); } catch { /* rien à nettoyer */ } }
    });
  });
}
function demarre2(contents) { demarre(); relie(contents); }

const texte = r => ((r && r.content) || []).map(c => c.text || '').join('');
/** Outil de Kroma2D qui doit réussir : son message d'erreur remonte tel quel. */
async function exige(name, args, fichier) { const r = await outil(name, args); if ((r && r.isError) || (fichier && !fs.existsSync(fichier))) throw new Error(texte(r) || `Kroma2D ne répond pas (${name})`); return r; }
/** Le projet Kroma2D d'une image : calques et animation restent modifiables. assets/perso/Heros.png a sa source dans assets/kroma2d/perso/Heros.k2d. */
const source = p => path.join(assets(), 'kroma2d', path.relative(assets(), p).replace(/\.[^.\\/]+$/, '') + '.k2d');
async function gardeSource(p) {
  const s = source(p); fs.mkdirSync(path.dirname(s), { recursive: true });
  try { await exige('exchange_file', { action: 'export', format: 'k2d', filePath: s }, s); } catch { return ''; }
  return path.relative(dossier, s).split(path.sep).join('/');
}
const infos = async () => { try { return JSON.parse(texte(await outil('get_project_info', {}))); } catch { return {}; } };
/** Le dessin ouvert, prêt pour le jeu : toutes ses images en planche, leurs durées, leurs étiquettes et leur relief. */
async function planche(o = {}) {
  const i = await infos(), nom = String(o.name || i.projectName || 'Dessin').replace(/[<>:"/\\|?*\x00-\x1f]/g, '_').trim().slice(0, 60) || 'Dessin', d = fs.mkdtempSync(path.join(os.tmpdir(), 'maxy-kroma-')), f = n => path.join(d, n);
  await exige('export_atlas', { engine: 'generic', layout: 'grid', scale: Math.max(1, Math.min(8, Math.round(+o.scale || 1))), outputPngPath: f('p.png'), outputMetaPath: f('p.json'), ...(o.relief ? { outputNormalPath: f('n.png') } : {}) }, f('p.png'));
  const lis = n => (fs.existsSync(f(n)) ? fs.readFileSync(f(n)).toString('base64') : ''), meta = JSON.parse(fs.readFileSync(f('p.json'), 'utf8'));
  fs.mkdirSync(assets(), { recursive: true }); const src = await gardeSource(path.join(assets(), nom + '.png'));
  return { nom, source: src, image: lis('p.png'), relief: lis('n.png'), images: meta.frames.map(x => ({ ...x.frame, ms: x.duration || 125 })), etiquettes: (meta.tags || []).map(t => ({ nom: t.name, de: t.from, a: t.to })) };
}
ipcMain.handle('kroma:etat', e => ({ occupe: !!(invite && !invite.isDestroyed() && hote && hote.webContents !== e.sender), version: VERSION(), ressources: !!installee() }));
/** Le dessin ouvert devient une image dans les assets ; l'enregistrer de nouveau remplace la même image. */
async function enregistre() {
  const nom = (await infos()).projectName || 'Dessin';
  fs.mkdirSync(assets(), { recursive: true }); const p = libre(nom + '.png'), r = await outil('export_asset', { format: 'png', outputPath: p });
  if ((r && r.isError) || !fs.existsSync(p)) throw new Error(texte(r) || 'Kroma2D ne répond pas (export_asset)');
  await gardeSource(p); modifiees.add(p); const rel = path.relative(dossier, p).split(path.sep).join('/'); dis('kroma:ecrit', rel); return rel;
}
ipcMain.handle('kroma:enregistre', e => { if (!dossier || !hote || hote.webContents !== e.sender) throw new Error("Ouvre d'abord l'onglet Kroma2D."); return enregistre(); });
ipcMain.handle('kroma:modifie', async (e, rel) => {
  const p = path.resolve(dossier || '', String(rel || '')); if (!dossier || !hote || hote.webContents !== e.sender || !p.startsWith(dossier + path.sep) || !(IMAGES.test(p) || /\.k2d$/i.test(p))) throw new Error('Image introuvable');
  // La source avec ses calques, sauf si l'image a été changée depuis par un autre logiciel
  const s = IMAGES.test(p) && p.startsWith(assets() + path.sep) ? source(p) : '', recent = s && fs.existsSync(s) && fs.statSync(p).mtimeMs < fs.statSync(s).mtimeMs + 15000;
  const r = await exige('exchange_file', { action: 'import', filePath: recent ? s : p }); if (IMAGES.test(p)) modifiees.add(p); return { source: !!recent, r };
});
ipcMain.handle('kroma:planche', (e, o) => { if (!dossier || !hote || hote.webContents !== e.sender) throw new Error("Ouvre d'abord l'onglet Kroma2D."); return planche(o); });
ipcMain.handle('kroma:site', () => shell.openExternal('https://kroma2d.web.app'));

module.exports = { accueille, outil, enregistre, installee, get ouvert() { return !!invite && !invite.isDestroyed(); } };
