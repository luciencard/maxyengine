// MaxyEngine 2.0 - processus principal Electron
// Un projet est un vrai dossier sur le disque :
//   MonJeu/
//     project.maxycode      configuration (type 2d, 3d ou app, scène principale...) ; project.scratchcode avant la 2.1
//     scenes/Main.scene     objets de la scène (JSON)
//     scripts/*.sc          un script par objet, en MaxyCode
//     assets/               modèles 3D, images, sons importés
//     MAXYCODE.md           guide de syntaxe (utile aux assistants IA) ; SCRATCHCODE.md avant la 2.1
// Un projet entier peut aussi être échangé en un seul fichier .maxycode (archive zip ; .scratchcode avant la 2.1).

const electron = require('electron'), langue = require('./langue.js');
const { app, BrowserWindow, ipcMain, protocol, shell, Menu, safeStorage, nativeImage } = electron, dialog = langue.dialogs(electron.dialog);

// Carte graphique puissante : sur les PC à deux cartes (NVIDIA RTX, AMD), on demande la carte dédiée plutôt que celle du processeur
app.commandLine.appendSwitch('force_high_performance_gpu');
app.commandLine.appendSwitch('ignore-gpu-blocklist');
const path = require('path');
const fs = require('fs');
// MaxyEngine s'appelait MaxyStudio : les données déjà sur l'ordinateur (projets récents, plugins, compte, clés Android chiffrées) restent où elles sont
if (!app.commandLine.hasSwitch('user-data-dir')) {
  const old = path.join(app.getPath('appData'), 'MaxyStudio');
  app.setPath('userData', fs.existsSync(old) ? old : path.join(app.getPath('appData'), 'MaxyEngine'));
}
const fsp = fs.promises;
const zlib = require('zlib');
const crypto = require('crypto');
const http = require('http');
const os = require('os');
const T = require('./templates');

// ---------- Zip (écriture et lecture, sans dépendance) ----------
const crcTable = new Uint32Array(256);
for (let n = 0; n < 256; n++) {
  let c = n;
  for (let k = 0; k < 8; k++) c = (c & 1) ? (0xedb88320 ^ (c >>> 1)) : (c >>> 1);
  crcTable[n] = c >>> 0;
}
const crc32 = (buf) => {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) c = crcTable[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
};

function createZipBuffer(entries) {
  const localParts = [], centralParts = [];
  let offset = 0;
  for (const [name, raw] of Object.entries(entries)) {
    const data = Buffer.isBuffer(raw) ? raw : Buffer.from(String(raw), 'utf8');
    const nameBuf = Buffer.from(name, 'utf8');
    const crc = crc32(data);
    const compressed = zlib.deflateRawSync(data);
    const local = Buffer.alloc(30 + nameBuf.length);
    local.writeUInt32LE(0x04034b50, 0); local.writeUInt16LE(20, 4); local.writeUInt16LE(0x0800, 6);
    local.writeUInt16LE(8, 8); local.writeUInt32LE(crc, 14); local.writeUInt32LE(compressed.length, 18);
    local.writeUInt32LE(data.length, 22); local.writeUInt16LE(nameBuf.length, 26); nameBuf.copy(local, 30);
    const central = Buffer.alloc(46 + nameBuf.length);
    central.writeUInt32LE(0x02014b50, 0); central.writeUInt16LE(20, 4); central.writeUInt16LE(20, 6);
    central.writeUInt16LE(0x0800, 8); central.writeUInt16LE(8, 10); central.writeUInt32LE(crc, 16);
    central.writeUInt32LE(compressed.length, 20); central.writeUInt32LE(data.length, 24);
    central.writeUInt16LE(nameBuf.length, 28); central.writeUInt32LE(offset, 42); nameBuf.copy(central, 46);
    localParts.push(local, compressed); centralParts.push(central);
    offset += local.length + compressed.length;
  }
  const centralBuf = Buffer.concat(centralParts);
  const eocd = Buffer.alloc(22);
  const count = Object.keys(entries).length;
  eocd.writeUInt32LE(0x06054b50, 0); eocd.writeUInt16LE(count, 8); eocd.writeUInt16LE(count, 10);
  eocd.writeUInt32LE(centralBuf.length, 12); eocd.writeUInt32LE(offset, 16);
  return Buffer.concat([...localParts, centralBuf, eocd]);
}

function readZipBuffer(buf) {
  let eocd = -1;
  for (let i = buf.length - 22; i >= Math.max(0, buf.length - 65557); i--) if (buf.readUInt32LE(i) === 0x06054b50) { eocd = i; break; }
  if (eocd < 0) throw new Error("Ce fichier n'est pas une archive .maxycode valide.");
  const count = buf.readUInt16LE(eocd + 10);
  let p = buf.readUInt32LE(eocd + 16);
  const out = {};
  for (let i = 0; i < count; i++) {
    if (buf.readUInt32LE(p) !== 0x02014b50) break;
    const method = buf.readUInt16LE(p + 10);
    const csize = buf.readUInt32LE(p + 20);
    const nlen = buf.readUInt16LE(p + 28), xlen = buf.readUInt16LE(p + 30), clen = buf.readUInt16LE(p + 32);
    const local = buf.readUInt32LE(p + 42);
    const name = buf.slice(p + 46, p + 46 + nlen).toString('utf8');
    const lnlen = buf.readUInt16LE(local + 26), lxlen = buf.readUInt16LE(local + 28);
    const data = buf.slice(local + 30 + lnlen + lxlen, local + 30 + lnlen + lxlen + csize);
    if (!name.endsWith('/')) out[name] = method === 8 ? zlib.inflateRawSync(data) : data;
    p += 46 + nlen + xlen + clen;
  }
  return out;
}

// ---------- Chemins et protocole app:// ----------
const ROOT = __dirname;
const ENGINE_DIR = path.join(ROOT, 'engine');
const UI_DIR = path.join(ROOT, 'renderer');
const MONACO_DIR = path.join(ROOT, 'node_modules', 'monaco-editor', 'min');
const PYODIDE_DIR = path.join(ROOT, 'node_modules', 'pyodide');
const THREE_DIR = path.join(ROOT, 'node_modules', 'three');
const openDirs = new Set();

const MIME = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8', '.json': 'application/json', '.svg': 'image/svg+xml', '.png': 'image/png',
  '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.gif': 'image/gif', '.webp': 'image/webp', '.wav': 'audio/wav', '.mp3': 'audio/mpeg',
  '.ogg': 'audio/ogg', '.m4a': 'audio/mp4', '.ttf': 'font/ttf', '.woff': 'font/woff', '.woff2': 'font/woff2', '.wasm': 'application/wasm',
  '.webmanifest': 'application/manifest+json', '.glb': 'model/gltf-binary', '.gltf': 'model/gltf+json', '.bin': 'application/octet-stream'
};

protocol.registerSchemesAsPrivileged([
  { scheme: 'app', privileges: { standard: true, secure: true, supportFetchAPI: true, corsEnabled: true, stream: true } }
]);

const encDir = dir => Buffer.from(dir, 'utf8').toString('base64url');
const decDir = s => Buffer.from(s, 'base64url').toString('utf8');

// Toutes les pages partagent l'origine app://studio pour que l'éditeur puisse piloter le moteur.
// Bibliothèque d'assets intégrée (Kenney et Quaternius, licence CC0) : library/library.json + fichiers.
const LIB_DIR = path.join(ROOT, 'library');
const packs = require('./maxy-packs.js')({ dir: () => path.join(app.getPath('userData'), 'packs'), bundled: path.join(ROOT, 'packs.json'), ...(!app.isPackaged && process.env.MAXY_PACKS ? { base: process.env.MAXY_PACKS } : {}) });

function resolveAppPath(urlPath) {
  const p = decodeURIComponent(urlPath);
  if (p.startsWith('/library/packs/')) return packs.resolve(p.slice('/library/'.length));
  if (p.startsWith('/library/')) return safeJoin(LIB_DIR, p.slice('/library/'.length));
  if (p.startsWith('/studio/')) return path.join(UI_DIR, p.slice('/studio/'.length));
  if (p.startsWith('/monaco/')) return path.join(MONACO_DIR, p.slice('/monaco/'.length));
  // Python 3 (Pyodide, WebAssembly) pour les scripts .py
  if (p.startsWith('/dotnet/')) return cs().runtimeFile(p.slice('/dotnet/'.length));
  if (p.startsWith('/pyodide/')) return safeJoin(PYODIDE_DIR, p.slice('/pyodide/'.length));
  // Les modules « examples » de three.js sont copiés dans vendor/ : electron-builder exclut les dossiers examples de node_modules.
  if (p.startsWith('/three/examples/jsm/')) return path.join(ROOT, 'vendor', 'three-addons', p.slice('/three/examples/jsm/'.length));
  if (p.startsWith('/three/')) return path.join(THREE_DIR, p.slice('/three/'.length));
  // Plugins installés : /plugins/<id>/plugin.js (chaque plugin reste dans son propre dossier).
  if (p.startsWith('/plugins/')) {
    const [, , id, ...rest] = p.split('/');
    if (!PLUGIN_ID.test(id || '')) return null;
    return safeJoin(path.join(pluginsDir(), id), rest.join('/'));
  }
  // Vignettes des projets récents (écran d'accueil)
  if (p.startsWith('/vignettes/')) return /^\/vignettes\/[0-9a-f]{32}\.jpg$/.test(p) ? path.join(vignettesDir(), p.slice(11)) : null;
  if (p.startsWith('/project/')) {
    const [, , key, ...rest] = p.split('/');
    const dir = decDir(key);
    if (!openDirs.has(dir)) return null;
    return safeJoin(dir, rest.join('/'));
  }
  return path.join(ENGINE_DIR, p === '/' ? 'index.html' : p.slice(1));
}

const { guardLoops } = require('./maxy-guard.js');
// Scripts C++ : Clang en WebAssembly, installé à la demande dans <données de l'appli>/outils. Les .wasm déjà faits sont gardés dans cache-cpp.
const { CppCompiler, cppTemplate, cppApi } = require('./compilers/cpp.js');
const { CsharpCompiler, csTemplate, csApi, CS_DATA, CS_SIZE } = require('./compilers/csharp.js');
let cppInst = null, csInst = null;
const toolDirs = cache => ({ tools: !app.isPackaged && process.env.MAXY_TOOLS || path.join(app.getPath('userData'), 'outils'), cache: path.join(app.getPath('userData'), cache) });
const cpp = () => cppInst || (cppInst = new CppCompiler(toolDirs('cache-cpp')));
// Scripts C# : .NET et Roslyn, installés de la même façon. Tous les .cs du projet donnent un seul fichier.
const cs = () => csInst || (csInst = new CsharpCompiler(toolDirs('cache-cs')));
app.on('will-quit', () => { for (const c of [cppInst, csInst]) if (c) c.stop(); });
/** /project/<clé>/scripts/A.cpp.wasm : compilé à la demande ; les fautes sont renvoyées en liste (422). */
async function compiledScript(pathname) {      // resolveAppPath a déjà vérifié que le projet est ouvert et que le fichier est dedans
  const [, , key, ...rest] = decodeURIComponent(pathname).split('/'), rel = rest.join('/').replace(/\.wasm$/i, '');
  const r = await cpp().compile(decDir(key), rel).catch(e => ({ ok: false, errors: [{ file: rel, line: 1, message: e.message }] }));
  return r.ok ? new Response(r.wasm, { headers: { 'content-type': 'application/wasm', 'cache-control': 'no-cache' } }) : new Response(JSON.stringify(r.errors), { status: 422, headers: { 'content-type': 'application/json' } });
}
/** /project/<clé>/scripts/csharp.compiled.json : compilé à la demande ; les fautes sont dans le fichier, et les scripts sans faute marchent quand même. */
async function compiledCsharp(pathname) {
  const dir = decDir(decodeURIComponent(pathname).split('/')[2]), r = await cs().compile(dir).catch(e => ({ errors: [{ file: 'scripts', line: 1, message: e.message }], classes: {} }));
  return new Response(JSON.stringify(r), { headers: { 'content-type': 'application/json', 'cache-control': 'no-cache' } });
}
function registerProtocol() {
  protocol.handle('app', async (request) => {
    const url = new URL(request.url);
    let file;
    try { file = resolveAppPath(url.pathname); } catch { file = null; }
    if (!file) return new Response('Not found', { status: 404 });
    if (url.pathname.startsWith('/project/') && /\.cpp\.wasm$/i.test(file)) return compiledScript(url.pathname);
    if (url.pathname.startsWith('/project/') && url.pathname.endsWith('/' + CS_DATA)) return compiledCsharp(url.pathname);
    try {
      const stat = await fsp.stat(file).catch(() => null);
      if (stat && stat.isDirectory()) file = path.join(file, 'index.html');
      let data = await fsp.readFile(file);
      if (url.pathname.startsWith('/project/') && /\.m?js$/i.test(file)) data = guardLoops(data.toString('utf8'));
      return new Response(data, { headers: { 'content-type': MIME[path.extname(file).toLowerCase()] || 'application/octet-stream', 'cache-control': 'no-cache' } });
    } catch {
      return new Response('Not found', { status: 404 });
    }
  });
}

// ---------- Projets récents ----------
const recentFile = () => path.join(app.getPath('userData'), 'recent-projects.json');
// Encore avant, il s'appelait ScratchCode Studio : son dossier de données change, on reprend la liste des projets récents.
async function migrateFromScratchCodeStudio() {
  const old = path.join(app.getPath('appData'), 'ScratchCode Studio', 'recent-projects.json');
  if (fs.existsSync(recentFile()) || !fs.existsSync(old)) return;
  await fsp.mkdir(path.dirname(recentFile()), { recursive: true });
  await fsp.copyFile(old, recentFile());
}

// ---------- Plugins ----------
// Un plugin est un dossier : plugin.json (id, name, version, author, description, main) et son fichier JavaScript.
// Installés dans <données de l'appli>/plugins/<id>. Le catalogue intégré est dans plugins-catalog/ (exemples fournis).
const PLUGIN_ID = /^[a-z0-9][a-z0-9-]{1,40}$/;
const pluginsDir = () => path.join(app.getPath('userData'), 'plugins');
const pluginsStateFile = () => path.join(app.getPath('userData'), 'plugins-state.json');
const CATALOG_DIR = path.join(ROOT, 'plugins-catalog');

function checkManifest(m) {
  if (!m || typeof m !== 'object') throw new Error('plugin.json est illisible.');
  if (!PLUGIN_ID.test(m.id || '')) throw new Error('« id » doit contenir seulement des minuscules, chiffres et tirets (2 à 41 caractères).');
  if (!m.name || String(m.name).length > 60) throw new Error('« name » est obligatoire (60 caractères au plus).');
  const main = m.main || 'plugin.js';
  if (!/^[\w.-]+(\/[\w.-]+)*\.m?js$/.test(main) || main.includes('..')) throw new Error('« main » doit désigner un fichier .js du plugin.');
  return { id: m.id, name: String(m.name), version: String(m.version || '1.0.0'), author: String(m.author || ''), description: String(m.description || '').slice(0, 300), main, icon: m.icon || 'plug' };
}
async function readManifest(dir) {
  return checkManifest(JSON.parse(await fsp.readFile(path.join(dir, 'plugin.json'), 'utf8')));
}
async function pluginsState() {
  try { return JSON.parse(await fsp.readFile(pluginsStateFile(), 'utf8')); } catch { return {}; }
}
async function listPlugins() {
  const state = await pluginsState();
  const out = [];
  for (const e of await fsp.readdir(pluginsDir(), { withFileTypes: true }).catch(() => [])) {
    if (!e.isDirectory()) continue;
    try { const m = await readManifest(path.join(pluginsDir(), e.name)); out.push({ ...m, enabled: state[m.id] !== false }); } catch (err) { out.push({ id: e.name, name: e.name, broken: String(err.message || err), enabled: false }); }
  }
  return out.sort((a, b) => a.name.localeCompare(b.name));
}
async function copyDir(from, to) {
  await fsp.mkdir(to, { recursive: true });
  for (const e of await fsp.readdir(from, { withFileTypes: true })) {
    if (e.name === 'node_modules' || e.name === '.git') continue;
    if (e.isDirectory()) await copyDir(path.join(from, e.name), path.join(to, e.name));
    else await fsp.copyFile(path.join(from, e.name), path.join(to, e.name));
  }
}
async function installPluginDir(src) {
  const m = await readManifest(src);
  const dest = path.join(pluginsDir(), m.id);
  await fsp.rm(dest, { recursive: true, force: true });
  await copyDir(src, dest);
  return m;
}
async function installPluginArchive(file) {
  const files = readZipBuffer(await fsp.readFile(file));
  // L'archive peut contenir le plugin à la racine ou dans un seul dossier.
  const names = Object.keys(files);
  const manifestName = names.find(n => n === 'plugin.json') || names.find(n => /^[^/]+\/plugin\.json$/.test(n));
  if (!manifestName) throw new Error('Aucun plugin.json dans ce fichier.');
  const prefix = manifestName.slice(0, -'plugin.json'.length);
  const m = checkManifest(JSON.parse(files[manifestName].toString('utf8')));
  const dest = path.join(pluginsDir(), m.id);
  await fsp.rm(dest, { recursive: true, force: true });
  for (const [name, data] of Object.entries(files)) {
    if (!name.startsWith(prefix)) continue;
    const target = safeJoin(dest, name.slice(prefix.length));
    await fsp.mkdir(path.dirname(target), { recursive: true });
    await fsp.writeFile(target, data);
  }
  return m;
}
async function readRecent() {
  try { return JSON.parse(await fsp.readFile(recentFile(), 'utf8')); } catch { return []; }
}
async function writeRecent(list) {
  await fsp.mkdir(path.dirname(recentFile()), { recursive: true });
  await fsp.writeFile(recentFile(), JSON.stringify(list, null, 2));
}
async function addRecent(dir, name, type) {
  const old = await readRecent(), had = old.find(p => p.path === dir);
  const list = [{ path: dir, name, type, openedAt: Date.now(), moteur: app.getVersion(), ...(had && had.favori ? { favori: true } : {}) }, ...old.filter(p => p.path !== dir)];
  // 60 projets au plus ; un favori ne disparaît jamais de la liste
  await writeRecent(list.filter((p, i) => i < 60 || p.favori));
}
// Vignette d'un projet : la dernière image de sa vue Scène ou Jeu, gardée hors du projet.
const vignettesDir = () => path.join(app.getPath('userData'), 'vignettes');
const vignetteFile = dir => path.join(vignettesDir(), crypto.createHash('md5').update(path.resolve(dir).toLowerCase()).digest('hex') + '.jpg');

// ---------- Création, lecture et migration ----------
const safeName = n => String(n || 'MonProjet').replace(/[<>:"/\\|?*\x00-\x1f]/g, '').trim() || 'MonProjet';

async function createProject({ parentDir, name, type, template }) {
  const safe = safeName(name);
  const dir = path.join(parentDir, safe);
  if (fs.existsSync(dir) && (await fsp.readdir(dir)).length) throw new Error(`Le dossier "${dir}" existe déjà et n'est pas vide.`);
  const tpl = T.build(type, template, safe);
  for (const [rel, content] of Object.entries(tpl.files)) {
    const full = path.join(dir, rel);
    await fsp.mkdir(path.dirname(full), { recursive: true });
    await fsp.writeFile(full, content);
  }
  for (const f of tpl.copie) await require('./maxy-tools.js').importLibraryFile(LIB_DIR, dir, f, packs.resolve);
  await fsp.mkdir(path.join(dir, 'assets'), { recursive: true });
  const config = {
    format: 'scratchcode', version: 2, engine: '1.2', name: safe, type: tpl.type, template: template || 'vide',
    mainScene: 'scenes/Main.scene', settings: { title: safe }, created: new Date().toISOString()
  };
  await fsp.writeFile(path.join(dir, CFG), JSON.stringify(config, null, 2));
  await fsp.writeFile(path.join(dir, 'MAXYCODE.md'), T.guide(tpl.type));
  await fsp.writeFile(path.join(dir, 'CLAUDE.md'), T.assistant());
  return dir;
}

// Les projets 1.0 / 1.1 (stage.sc + sprites/*.sc + .sb3) deviennent des projets 2D avec une scène.
async function migrate(dir, config) {
  const scenePath = path.join(dir, config.mainScene || 'scenes/Main.scene');
  if (config.version >= 2 && fs.existsSync(scenePath)) {
    // Projets convertis par la 1.2.2 : leurs lutins n'avaient pas reçu de costume
    if (config.migratedFrom) {
      try {
        const scene = JSON.parse(await fsp.readFile(scenePath, 'utf8'));
        const bare = (scene.objects || []).filter(o => o.kind === 'sprite' && !(o.costumes || []).length);
        if (bare.length) {
          if (!fs.existsSync(path.join(dir, 'assets', 'Lutin.svg'))) {
            await fsp.mkdir(path.join(dir, 'assets'), { recursive: true });
            await fsp.writeFile(path.join(dir, 'assets', 'Lutin.svg'), T.SVG.lutin);
          }
          for (const o of bare) o.costumes = ['assets/Lutin.svg'];
          await fsp.writeFile(scenePath, JSON.stringify(scene, null, 2));
        }
      } catch { /* scène illisible : l'éditeur affichera l'erreur */ }
    }
    return config;
  }
  const spritesDir = path.join(dir, 'sprites');
  const names = fs.existsSync(spritesDir) ? (await fsp.readdir(spritesDir)).filter(f => f.endsWith('.sc')).map(f => f.slice(0, -3)) : [];
  const scene = T.legacyScene(names, fs.existsSync(path.join(dir, 'stage.sc')));
  await fsp.mkdir(path.join(dir, 'scenes'), { recursive: true });
  await fsp.mkdir(path.join(dir, 'assets'), { recursive: true });
  // Les anciens lutins n'avaient pas de costume enregistré : ils reçoivent le costume par défaut
  if (names.length) {
    if (!fs.existsSync(path.join(dir, 'assets', 'Lutin.svg'))) await fsp.writeFile(path.join(dir, 'assets', 'Lutin.svg'), T.SVG.lutin);
    for (const o of scene.objects) o.costumes = ['assets/Lutin.svg'];
  }
  await fsp.writeFile(path.join(dir, 'scenes', 'Main.scene'), JSON.stringify(scene, null, 2));
  const next = { format: 'scratchcode', version: 2, engine: '1.2', name: config.name || path.basename(dir), type: '2d', mainScene: 'scenes/Main.scene', settings: { title: config.title || config.name }, created: config.created || new Date().toISOString(), migratedFrom: config.version || 1 };
  await fsp.writeFile(path.join(dir, CFG), JSON.stringify(next, null, 2));
  return next;
}

// Format des projets : project.maxycode depuis MaxyEngine 2.1 (project.scratchcode avant).
const CFG = 'project.maxycode', OLD_CFG = 'project.scratchcode';
const isProjectDir = dir => fs.existsSync(path.join(dir, CFG)) || fs.existsSync(path.join(dir, OLD_CFG));
/** Chemin du fichier de configuration ; un ancien project.scratchcode est renommé en project.maxycode. */
async function configFile(dir) {
  const cfg = path.join(dir, CFG), old = path.join(dir, OLD_CFG);
  if (!fs.existsSync(cfg) && fs.existsSync(old)) await fsp.rename(old, cfg).catch(() => {});
  return fs.existsSync(cfg) ? cfg : old;
}

/**
 * Les scripts MaxyCode s'appellent maintenant .mc (avant : .sc). À l'ouverture, les .sc du projet sont renommés
 * et leurs références mises à jour : scripts des objets et de la scène (.scene, .prefab) et lignes import [...].
 */
async function migrateScriptsToMc(dir) {
  const files = [];
  const walk = async rel => {
    for (const e of await fsp.readdir(path.join(dir, rel), { withFileTypes: true })) {
      if (e.name.startsWith('.') || e.name === 'node_modules') continue;
      const r = rel ? `${rel}/${e.name}` : e.name;
      if (e.isDirectory()) await walk(r); else files.push(r);
    }
  };
  await walk('');
  const renames = new Map();
  for (const r of files) if (/\.sc$/i.test(r)) { const to = r.replace(/\.sc$/i, '.mc'); if (!files.includes(to)) renames.set(r, to); }
  if (!renames.size) return 0;
  for (const [from, to] of renames) await fsp.rename(path.join(dir, from), path.join(dir, to));
  const fix = v => (typeof v === 'string' ? (renames.get(v) || v) : Array.isArray(v) ? v.map(fix) : v && typeof v === 'object' ? Object.fromEntries(Object.entries(v).map(([k, x]) => [k, fix(x)])) : v);
  const after = files.map(r => renames.get(r) || r);
  for (const r of after) {
    const full = path.join(dir, r);
    if (/\.(scene|prefab)$/i.test(r)) {
      try {
        const txt = await fsp.readFile(full, 'utf8');
        const out = JSON.stringify(fix(JSON.parse(txt)), null, 2);
        if (out !== JSON.stringify(JSON.parse(txt), null, 2)) await fsp.writeFile(full, out);
      } catch { /* fichier illisible : laissé tel quel */ }
    } else if (/\.mc$/i.test(r)) {
      let txt = await fsp.readFile(full, 'utf8'), changed = false;
      for (const [from, to] of renames) if (txt.includes(from)) { txt = txt.split(from).join(to); changed = true; }
      if (changed) await fsp.writeFile(full, txt);
    }
  }
  return renames.size;
}

async function readProject(dir) {
  const cfgPath = await configFile(dir);
  if (!fs.existsSync(cfgPath)) throw new Error('Ce dossier ne contient pas de projet MaxyEngine (project.maxycode).');
  let config = JSON.parse(await fsp.readFile(cfgPath, 'utf8'));
  config = await migrate(dir, config);
  await migrateScriptsToMc(dir).catch(e => console.warn('migration .mc', e));
  openDirs.add(dir);
  return { dir, config, tree: await listTree(dir), assetBase: `app://studio/project/${encDir(dir)}/` };
}

async function listTree(dir, rel = '') {
  const out = [];
  const entries = await fsp.readdir(path.join(dir, rel), { withFileTypes: true });
  entries.sort((a, b) => (b.isDirectory() - a.isDirectory()) || a.name.localeCompare(b.name));
  for (const e of entries) {
    if (e.name.startsWith('.') || e.name === 'node_modules') continue;
    const r = rel ? rel + '/' + e.name : e.name;
    if (e.isDirectory()) out.push({ type: 'dir', path: r, name: e.name, children: await listTree(dir, r) });
    else {
      const st = await fsp.stat(path.join(dir, r)).catch(() => null);
      out.push({ type: 'file', path: r, name: e.name, size: st ? st.size : 0 });
    }
  }
  return out;
}

function safeJoin(dir, rel) {
  const full = path.resolve(dir, rel);
  if (full !== path.resolve(dir) && !full.startsWith(path.resolve(dir) + path.sep)) throw new Error('Chemin invalide');
  return full;
}

async function walkFiles(dir, rel = '', out = []) {
  for (const e of await fsp.readdir(path.join(dir, rel), { withFileTypes: true })) {
    if (e.name === 'node_modules' || e.name === '.git') continue;
    const r = rel ? rel + '/' + e.name : e.name;
    if (e.isDirectory()) await walkFiles(dir, r, out); else out.push(r);
  }
  return out;
}

// ---------- Archive Scratch construite en mémoire pour le mode Jeu ----------
const EMPTY_SVG = '<svg version="1.1" width="2" height="2" viewBox="0 0 2 2" xmlns="http://www.w3.org/2000/svg"></svg>';
function imageSize(buf, ext) {
  try {
    if (ext === 'png') return [buf.readUInt32BE(16), buf.readUInt32BE(20)];
    if (ext === 'gif') return [buf.readUInt16LE(6), buf.readUInt16LE(8)];
    if (ext === 'jpg' || ext === 'jpeg') {
      let i = 2;
      while (i < buf.length) {
        if (buf[i] !== 0xff) { i++; continue; }
        const m = buf[i + 1];
        if (m >= 0xc0 && m <= 0xcf && ![0xc4, 0xc8, 0xcc].includes(m)) return [buf.readUInt16BE(i + 7), buf.readUInt16BE(i + 5)];
        i += 2 + buf.readUInt16BE(i + 2);
      }
    }
    if (ext === 'svg') {
      const s = buf.toString('utf8', 0, 4000);
      const vb = s.match(/viewBox\s*=\s*"\s*[-\d.]+[ ,]+[-\d.]+[ ,]+([\d.]+)[ ,]+([\d.]+)/);
      const w = s.match(/\swidth\s*=\s*"([\d.]+)/), h = s.match(/\sheight\s*=\s*"([\d.]+)/);
      if (w && h) return [+w[1], +h[1]];
      if (vb) return [+vb[1], +vb[2]];
    }
  } catch { /* taille inconnue */ }
  return [96, 96];
}
/** Le lecteur Scratch affiche un SVG sans viewBox avec une taille nulle : on l'ajoute d'après width et height. Le fichier du joueur ne change pas. */
function withViewBox(svg) {
  const tag = (svg.match(/<svg\b[^>]*>/) || [''])[0]; if (!tag || /\sviewBox\s*=/.test(tag)) return svg;
  const w = tag.match(/\swidth\s*=\s*["']\s*([\d.]+)(px)?\s*["']/), h = tag.match(/\sheight\s*=\s*["']\s*([\d.]+)(px)?\s*["']/);
  return w && h && +w[1] && +h[1] ? svg.replace(tag, tag.replace(/<svg\b/, `<svg viewBox="0 0 ${+w[1]} ${+h[1]}"`)) : svg;
}
async function buildPlayArchive(dir, spec) {
  // project.json doit être le premier fichier de l'archive pour le lecteur de projets Scratch
  const files = { 'project.json': '' };
  const addAsset = async (rel, kind) => {
    let data, ext;
    if (rel) {
      try { data = await fsp.readFile(safeJoin(dir, rel)); ext = path.extname(rel).slice(1).toLowerCase(); } catch { data = null; }
    }
    if (!data) { data = Buffer.from(kind === 'sound' ? '' : EMPTY_SVG); ext = 'svg'; }
    if (ext === 'jpeg') ext = 'jpg';
    if (ext === 'svg') data = Buffer.from(withViewBox(data.toString('utf8')));
    const md5 = crypto.createHash('md5').update(data).digest('hex');
    files[`${md5}.${ext}`] = data;
    return { md5, ext, data };
  };
  const costume = async (c) => {
    const a = await addAsset(c.rel, 'image');
    const [w, h] = imageSize(a.data, a.ext);
    return { name: c.name || 'costume', dataFormat: a.ext, assetId: a.md5, md5ext: `${a.md5}.${a.ext}`, bitmapResolution: 1, rotationCenterX: w / 2, rotationCenterY: h / 2 };
  };
  const sound = async (s) => {
    const a = await addAsset(s.rel, 'sound');
    return { name: s.name || 'son', dataFormat: a.ext === 'mp3' ? 'mp3' : 'wav', assetId: a.md5, md5ext: `${a.md5}.${a.ext}`, rate: 48000, sampleCount: 0 };
  };
  const stageCostumes = [];
  for (const c of (spec.stage && spec.stage.costumes && spec.stage.costumes.length ? spec.stage.costumes : [{ name: 'fond' }])) stageCostumes.push(await costume(c));
  const targets = [{
    isStage: true, name: 'Stage', variables: {}, lists: {}, broadcasts: {}, blocks: {}, comments: {}, currentCostume: 0, costumes: stageCostumes,
    sounds: [], volume: 100, layerOrder: 0, tempo: 60, videoTransparency: 50, videoState: 'off', textToSpeechLanguage: null
  }];
  let layer = 1;
  for (const sp of spec.sprites || []) {
    const costumes = [];
    for (const c of (sp.costumes && sp.costumes.length ? sp.costumes : [{ name: 'vide' }])) costumes.push(await costume(c));
    const sounds = [];
    for (const s of sp.sounds || []) if (s.rel && fs.existsSync(safeJoin(dir, s.rel))) sounds.push(await sound(s));
    targets.push({
      isStage: false, name: sp.name, variables: {}, lists: {}, broadcasts: {}, blocks: {}, comments: {}, currentCostume: 0, costumes, sounds,
      volume: 100, layerOrder: layer++, visible: sp.visible !== false, x: +sp.x || 0, y: +sp.y || 0, size: sp.size == null ? 100 : +sp.size,
      direction: sp.direction == null ? 90 : +sp.direction, draggable: !!sp.draggable, rotationStyle: sp.rotationStyle || 'all around'
    });
  }
  files['project.json'] = JSON.stringify({ targets, monitors: [], extensions: [], meta: { semver: '3.0.0', vm: '0.2.0', agent: 'MaxyEngine 2.0' } });
  return createZipBuffer(files).toString('base64');
}

// ---------- Fenêtres ----------
let hubWin = null;
const kroma = require('./kroma.js');
const watchers = new Map();
const projectWins = new Map(); // id de fenêtre -> dossier du projet
let lastProjectWin = null;

function createHub() {
  if (hubWin && !hubWin.isDestroyed()) { hubWin.focus(); return; }
  hubWin = new BrowserWindow({
    width: 1240, height: 780, minWidth: 940, minHeight: 600, title: 'MaxyEngine',
    ...(process.platform === 'darwin' ? { titleBarStyle: 'hiddenInset' } : { titleBarStyle: 'hidden', titleBarOverlay: { color: '#1e1f22', symbolColor: '#bcbec4', height: 36 } }),
    backgroundColor: '#1e1f22', icon: path.join(ROOT, 'build', 'icon.png'),
    webPreferences: { preload: path.join(ROOT, 'preload.js'), contextIsolation: true }
  });
  hubWin.loadURL('app://studio/studio/hub.html');
  hubWin.on('closed', () => { hubWin = null; });
}

async function openProjectWindow(dir) {
  const project = await readProject(dir);
  await addRecent(dir, project.config.name, project.config.type);
  const win = new BrowserWindow({
    width: 1500, height: 920, minWidth: 1080, minHeight: 680, title: `${project.config.name} - MaxyEngine`,
    backgroundColor: '#1e1f22', icon: path.join(ROOT, 'build', 'icon.png'),
    webPreferences: { preload: path.join(ROOT, 'preload.js'), contextIsolation: true, webviewTag: true }
  });
  kroma.accueille(win, dir);
  win.loadURL('app://studio/studio/studio.html?dir=' + encodeURIComponent(dir));
  projectWins.set(win.id, dir); lastProjectWin = win;
  win.on('focus', () => { lastProjectWin = win; });
  // Les changements faits par un autre outil (éditeur, assistant IA) sont envoyés à l'éditeur.
  let timer = null; const changed = new Set();
  try {
    const w = fs.watch(dir, { recursive: true }, (_evt, file) => {
      if (!file) return;
      changed.add(String(file).split(path.sep).join('/'));
      clearTimeout(timer);
      timer = setTimeout(() => {
        if (!win.isDestroyed()) win.webContents.send('project:changed', [...changed]);
        changed.clear();
      }, 150);
    });
    watchers.set(win.id, w);
  } catch (e) { console.warn('watch', e); }
  win.on('closed', () => { const w = watchers.get(win.id); if (w) w.close(); watchers.delete(win.id); projectWins.delete(win.id); if (lastProjectWin === win) lastProjectWin = null; });
  if (hubWin && !hubWin.isDestroyed()) hubWin.close();
}

async function importArchive(file, parentDir) {
  const entries = readZipBuffer(await fsp.readFile(file));
  const cfgName = Object.keys(entries).find(k => [CFG, OLD_CFG].some(c => k === c || k.endsWith('/' + c)));
  if (!cfgName) throw new Error("Cette archive ne contient pas de projet MaxyEngine (project.maxycode manquant).");
  const prefix = cfgName.slice(0, cfgName.lastIndexOf('project.'));
  let cfg = {};
  try { cfg = JSON.parse(entries[cfgName].toString('utf8')); } catch { /* nom par défaut */ }
  const base = safeName(cfg.name || path.basename(file, path.extname(file)));
  let dir = path.join(parentDir, base), i = 2;
  while (fs.existsSync(dir) && (await fsp.readdir(dir)).length) dir = path.join(parentDir, `${base} (${i++})`);
  for (const [name, data] of Object.entries(entries)) {
    if (!name.startsWith(prefix)) continue;
    const full = safeJoin(dir, name.slice(prefix.length));
    await fsp.mkdir(path.dirname(full), { recursive: true });
    await fsp.writeFile(full, data);
  }
  return dir;
}

async function openPathArg(p) {
  if (!p || !fs.existsSync(p)) return false;
  const st = await fsp.stat(p);
  if (st.isDirectory()) { await openProjectWindow(p); return true; }
  if ([CFG, OLD_CFG].includes(path.basename(p))) { await openProjectWindow(path.dirname(p)); return true; }
  if (/\.(maxycode|scratchcode)$/i.test(p)) {
    const dir = await importArchive(p, defaultLocation());
    await openProjectWindow(dir);
    return true;
  }
  return false;
}

// ---------- IPC ----------
// Le dossier d'avant le changement de nom reste utilisé s'il existe : les projets ne bougent pas
const accueilFile = () => path.join(app.getPath('userData'), 'accueil.json');
const readAccueil = () => { try { return JSON.parse(fs.readFileSync(accueilFile(), 'utf8')); } catch { return {}; } };
const defaultLocation = () => { const choisi = readAccueil().projets; if (choisi && fs.existsSync(choisi)) return choisi; const d = app.getPath('documents'), old = path.join(d, 'MaxyStudio Projects'); return fs.existsSync(old) ? old : path.join(d, 'MaxyEngine Projects'); };
ipcMain.handle('recent:list', async () => Promise.all((await readRecent()).filter(p => isProjectDir(p.path)).map(async p => {
  const f = vignetteFile(p.path), v = await fsp.stat(f).catch(() => null);
  return { ...p, vignette: v ? `/vignettes/${path.basename(f)}?${Math.round(v.mtimeMs)}` : '' };
})));
/** Taille d'un projet et date de sa dernière modification (20 000 fichiers au plus). */
ipcMain.handle('recent:infos', async (_e, dir) => {
  if (!(await readRecent()).some(p => p.path === dir)) return null;
  let size = 0, modifie = 0, n = 0; const pile = [dir];
  while (pile.length && n < 20000) {
    const d = pile.pop();
    for (const e of await fsp.readdir(d, { withFileTypes: true }).catch(() => [])) {
      const f = path.join(d, e.name);
      if (e.isDirectory()) { pile.push(f); continue; }
      if (!e.isFile() || ++n > 20000) continue;
      const s = await fsp.stat(f).catch(() => null); if (s) { size += s.size; modifie = Math.max(modifie, s.mtimeMs); }
    }
  }
  return { size, modifie };
});
ipcMain.handle('recent:favori', async (_e, dir, on) => { await writeRecent((await readRecent()).map(p => p.path === dir ? { ...p, favori: !!on } : p)); return true; });
ipcMain.handle('project:duplicate', async (_e, dir) => {
  const src = (await readRecent()).find(p => p.path === dir); if (!src || !isProjectDir(dir)) throw new Error('Projet introuvable.');
  let i = 2, to; const base = path.basename(dir).replace(/ \(\d+\)$/, ''); do to = path.join(path.dirname(dir), `${base} (${i++})`); while (fs.existsSync(to));
  await copyDir(dir, to);
  const f = await configFile(to), cfg = JSON.parse(await fsp.readFile(f, 'utf8')); cfg.name = path.basename(to); await fsp.writeFile(f, JSON.stringify(cfg, null, 2));
  await fsp.copyFile(vignetteFile(dir), vignetteFile(to)).catch(() => {});
  await addRecent(to, cfg.name, src.type);
  return to;
});
/** Met un projet de la liste à la corbeille (récupérable), après la confirmation de l'écran d'accueil. */
ipcMain.handle('project:trash', async (_e, dir) => {
  if (!(await readRecent()).some(p => p.path === dir) || !isProjectDir(dir)) throw new Error('Projet introuvable.');
  if ([...projectWins.values()].includes(dir)) throw new Error('Ce projet est ouvert : ferme-le d\'abord.');
  await shell.trashItem(dir);
  await writeRecent((await readRecent()).filter(p => p.path !== dir));
  return true;
});
ipcMain.handle('project:vignette', async (e, rect) => {
  const win = BrowserWindow.fromWebContents(e.sender), dir = win && projectWins.get(win.id); if (!dir || win.isMinimized()) return false;
  const r = Object.fromEntries(['x', 'y', 'width', 'height'].map(k => [k, Math.max(0, Math.round(+rect[k] || 0))])); if (r.width < 80 || r.height < 60) return false;
  const img = await e.sender.capturePage(r); if (img.isEmpty()) return false;
  await fsp.mkdir(vignettesDir(), { recursive: true });
  await fsp.writeFile(vignetteFile(dir), img.resize({ width: 480, quality: 'good' }).toJPEG(82));
  return true;
});
ipcMain.handle('accueil:reglages', async (_e, set) => {
  if (set) { const f = accueilFile(); await fsp.mkdir(path.dirname(f), { recursive: true }); await fsp.writeFile(f, JSON.stringify({ ...readAccueil(), ...set }, null, 2)); }
  return { projets: defaultLocation(), moteur: path.dirname(process.execPath), donnees: app.getPath('userData') };
});
ipcMain.handle('accueil:dossier', (_e, quoi) => { const d = { projets: defaultLocation(), moteur: path.dirname(process.execPath), donnees: app.getPath('userData') }[quoi]; return d ? shell.openPath(d) : null; });
/** Dernière version publiée du moteur (numéro seulement : le téléchargement se fait sur le site). */
ipcMain.handle('app:derniere', async () => {
  const r = await fetch('https://api.github.com/repos/luciencard/maxyengine/releases/latest', { headers: { accept: 'application/vnd.github+json' }, signal: AbortSignal.timeout(12000) });
  if (!r.ok) throw new Error(`réponse ${r.status} du serveur`);
  const v = String((await r.json()).tag_name || '').replace(/^v/, ''); if (!/^\d+\.\d+\.\d+$/.test(v)) throw new Error('Version illisible.');
  return v;
});
ipcMain.handle('recent:remove', async (_e, dir) => {
  await writeRecent((await readRecent()).filter(p => p.path !== dir));
  return true;
});
ipcMain.handle('dialog:pickFolder', async (e, title) => {
  const r = await dialog.showOpenDialog(BrowserWindow.fromWebContents(e.sender), { title: title || 'Choisir un dossier', properties: ['openDirectory', 'createDirectory'] });
  return r.canceled ? null : r.filePaths[0];
});
ipcMain.handle('app:defaultLocation', () => defaultLocation());
ipcMain.handle('app:version', () => app.getVersion());
ipcMain.on('app:langue', (_e, code) => langue.set(code));
ipcMain.handle('project:create', async (_e, opts) => {
  await fsp.mkdir(opts.parentDir, { recursive: true });
  const dir = await createProject(opts);
  await openProjectWindow(dir);
  return dir;
});
ipcMain.handle('project:open', async (_e, dir) => { await openProjectWindow(dir); return true; });
ipcMain.handle('project:openAny', async (e) => {
  const r = await dialog.showOpenDialog(BrowserWindow.fromWebContents(e.sender), {
    title: 'Ouvrir un projet MaxyEngine', properties: ['openFile'],
    filters: [{ name: 'Projet MaxyEngine (.maxycode)', extensions: ['maxycode', 'scratchcode'] }]
  });
  if (r.canceled || !r.filePaths[0]) return false;
  return openPathArg(r.filePaths[0]);
});
ipcMain.handle('project:read', (_e, dir) => readProject(dir));
ipcMain.handle('project:export', async (e, dir, name) => {
  const r = await dialog.showSaveDialog(BrowserWindow.fromWebContents(e.sender), {
    title: 'Exporter le projet', defaultPath: path.join(app.getPath('documents'), `${safeName(name)}.maxycode`),
    filters: [{ name: 'Projet MaxyEngine (.maxycode)', extensions: ['maxycode'] }]
  });
  if (r.canceled || !r.filePath) return null;
  await fsp.writeFile(r.filePath, await projectArchive(dir));
  return r.filePath;
});
/** Le projet en archive .maxycode (zip). */
async function projectArchive(dir) {
  const entries = {};
  for (const rel of await walkFiles(dir)) {
    if (/\.sb3$/i.test(rel)) continue;
    entries[rel] = await fsp.readFile(path.join(dir, rel));
  }
  return createZipBuffer(entries);
}
ipcMain.handle('cs:status', () => ({ installed: cs().installed(), api: csApi(), size: CS_SIZE }));
ipcMain.handle('cs:install', e => cs().install(p => { if (!e.sender.isDestroyed()) e.sender.send('cs:progress', p); }));
ipcMain.handle('cs:warm', () => cs().warm());
ipcMain.handle('cs:template', (_e, type, name) => csTemplate(type, name));
ipcMain.handle('cs:check', (_e, dir, rel, source) => { safeJoin(dir, rel); return cs().check(dir, rel, source); });
ipcMain.handle('cs:compile', async (_e, dir, rel) => { safeJoin(dir, rel); const { dll, lines, ...r } = await cs().compile(dir); return r; });
ipcMain.handle('cpp:status', () => ({ installed: cpp().installed(), api: cppApi() }));
ipcMain.handle('cpp:install', e => cpp().install(p => { if (!e.sender.isDestroyed()) e.sender.send('cpp:progress', p); }));
ipcMain.handle('cpp:warm', () => cpp().warm());
ipcMain.handle('cpp:template', (_e, type, name) => cppTemplate(type, name));
ipcMain.handle('cpp:check', (_e, dir, rel, source) => { safeJoin(dir, rel); return cpp().check(dir, rel, source); });
ipcMain.handle('cpp:compile', async (_e, dir, rel) => { safeJoin(dir, rel); const { wasm, ...r } = await cpp().compile(dir, rel); return r; });
ipcMain.handle('play:archive', (_e, dir, spec) => buildPlayArchive(dir, spec));

// ---------- Export du jeu : Windows, Microsoft Store, Linux, Steam, Android, iPhone, macOS ----------
require('./maxy-export.js')({ app, ipcMain, dialog, shell, safeStorage, nativeImage, BrowserWindow, dirs: { root: ROOT, ui: UI_DIR, three: THREE_DIR, pyodide: PYODIDE_DIR }, cfgName: CFG, openDirs, walkFiles, safeName, cpp, cs });
ipcMain.handle('assets:import', async (e, dir, folder) => {
  const r = await dialog.showOpenDialog(BrowserWindow.fromWebContents(e.sender), {
    title: 'Importer des assets', properties: ['openFile', 'multiSelections'],
    filters: [
      { name: 'Tous les assets', extensions: ['glb', 'gltf', 'bin', 'obj', 'mtl', 'fbx', 'stl', 'ply', 'dae', 'png', 'jpg', 'jpeg', 'webp', 'gif', 'svg', 'ktx2', 'mp3', 'wav', 'ogg', 'm4a', 'sc'] },
      { name: 'Modèles 3D', extensions: ['glb', 'gltf', 'bin', 'obj', 'mtl', 'fbx', 'stl', 'ply', 'dae'] },
      { name: 'Images', extensions: ['png', 'jpg', 'jpeg', 'webp', 'gif', 'svg', 'ktx2'] },
      { name: 'Sons', extensions: ['mp3', 'wav', 'ogg', 'm4a'] }
    ]
  });
  if (r.canceled) return [];
  return copyAssets(dir, folder, r.filePaths);
});
ipcMain.handle('assets:importPaths', (_e, dir, folder, paths) => copyAssets(dir, folder, paths));
async function copyAssets(dir, folder, paths) {
  const out = [];
  for (const src of paths) {
    if (!fs.existsSync(src) || (await fsp.stat(src)).isDirectory()) continue;
    const ext = path.extname(src);
    const base = path.basename(src, ext);
    let rel = `${folder || 'assets'}/${base}${ext}`, i = 2;
    while (fs.existsSync(safeJoin(dir, rel))) rel = `${folder || 'assets'}/${base} ${i++}${ext}`;
    await fsp.mkdir(path.dirname(safeJoin(dir, rel)), { recursive: true });
    await fsp.copyFile(src, safeJoin(dir, rel));
    out.push(rel);
  }
  return out;
}
ipcMain.handle('file:read', (_e, dir, rel) => fsp.readFile(safeJoin(dir, rel), 'utf8'));
ipcMain.handle('file:write', async (_e, dir, rel, content) => {
  const full = safeJoin(dir, rel);
  await fsp.mkdir(path.dirname(full), { recursive: true });
  await fsp.writeFile(full, content, 'utf8');
  return true;
});
// ---------- Bibliothèque d'assets ----------
let libIndex = null;
ipcMain.handle('library:index', async () => {
  if (!libIndex) libIndex = JSON.parse(await fsp.readFile(path.join(LIB_DIR, 'library.json'), 'utf8'));
  const extra = await packs.items();
  return { ...libIndex, packs: [...extra.packs, ...libIndex.packs], items: [...extra.items, ...libIndex.items] };
});
// ---------- Magasin de packs ----------
ipcMain.handle('packs:catalog', (_e, local) => packs.catalog(!!local));
ipcMain.handle('packs:install', (_e, id) => packs.install(id, p => { for (const w of BrowserWindow.getAllWindows()) if (!w.isDestroyed()) w.webContents.send('packs:progress', p); }));
ipcMain.handle('packs:pause', (_e, id) => packs.pause(id));
ipcMain.handle('packs:remove', (_e, id) => packs.remove(id));
ipcMain.handle('packs:openFolder', async () => { await fsp.mkdir(packs.root(), { recursive: true }); return shell.openPath(packs.root()); });
/** Projet d'exemple d'un pack : copié dans le dossier des projets, puis ouvert. */
ipcMain.handle('packs:newProject', async (_e, rel) => {
  const file = packs.resolve(rel);
  if (!file || !/\.maxycode$/i.test(file) || !fs.existsSync(file)) throw new Error('Projet introuvable dans le pack.');
  await fsp.mkdir(defaultLocation(), { recursive: true });
  const dir = await importArchive(file, defaultLocation());
  await openProjectWindow(dir);
  return dir;
});
/** Copie un élément de la bibliothèque dans le projet (assets/bibliotheque/...), avec ses textures et fichiers liés. Renvoie son chemin. */
ipcMain.handle('library:import', async (_e, dir, file) => {
  if (!openDirs.has(dir)) throw new Error('Projet non ouvert.');
  return require('./maxy-tools.js').importLibraryFile(LIB_DIR, dir, file, packs.resolve);
});

ipcMain.handle('file:writeBinary', async (_e, dir, rel, base64) => {
  const full = safeJoin(dir, rel);
  await fsp.mkdir(path.dirname(full), { recursive: true });
  await fsp.writeFile(full, Buffer.from(base64, 'base64'));
  return full;
});
ipcMain.handle('file:mkdir', (_e, dir, rel) => fsp.mkdir(safeJoin(dir, rel), { recursive: true }));
ipcMain.handle('file:delete', (_e, dir, rel) => shell.trashItem(safeJoin(dir, rel)).catch(() => fsp.rm(safeJoin(dir, rel), { recursive: true, force: true })));
ipcMain.handle('file:rename', async (_e, dir, from, to) => {
  await fsp.mkdir(path.dirname(safeJoin(dir, to)), { recursive: true });
  return fsp.rename(safeJoin(dir, from), safeJoin(dir, to));
});
ipcMain.handle('shell:reveal', (_e, dir, rel) => rel ? shell.showItemInFolder(safeJoin(dir, rel)) : shell.openPath(dir));
ipcMain.handle('hub:show', () => createHub());

ipcMain.handle('plugins:list', () => listPlugins());
ipcMain.handle('plugins:catalog', async () => {
  const installed = new Map((await listPlugins()).map(p => [p.id, p.version]));
  const out = [];
  for (const e of await fsp.readdir(CATALOG_DIR, { withFileTypes: true }).catch(() => [])) {
    if (!e.isDirectory()) continue;
    try { const m = await readManifest(path.join(CATALOG_DIR, e.name)); out.push({ ...m, installed: installed.get(m.id) || null }); } catch { /* exemple invalide : ignoré */ }
  }
  return out;
});
ipcMain.handle('plugins:installCatalog', async (_e, id) => {
  if (!PLUGIN_ID.test(id || '')) throw new Error('Plugin inconnu.');
  return installPluginDir(path.join(CATALOG_DIR, id));
});
ipcMain.handle('plugins:installFrom', async (e, kind) => {
  const win = BrowserWindow.fromWebContents(e.sender);
  if (kind === 'folder') {
    const r = await dialog.showOpenDialog(win, { title: 'Dossier du plugin (avec plugin.json)', properties: ['openDirectory'] });
    return r.canceled ? null : installPluginDir(r.filePaths[0]);
  }
  const r = await dialog.showOpenDialog(win, { title: 'Ajouter un plugin', properties: ['openFile'], filters: [{ name: 'Plugin MaxyEngine', extensions: ['maxyplugin', 'zip'] }] });
  return r.canceled ? null : installPluginArchive(r.filePaths[0]);
});
ipcMain.handle('plugins:remove', async (_e, id) => {
  if (!PLUGIN_ID.test(id || '')) throw new Error('Plugin inconnu.');
  await fsp.rm(path.join(pluginsDir(), id), { recursive: true, force: true });
});
ipcMain.handle('plugins:setEnabled', async (_e, id, on) => {
  const state = await pluginsState();
  state[id] = !!on;
  await fsp.mkdir(path.dirname(pluginsStateFile()), { recursive: true });
  await fsp.writeFile(pluginsStateFile(), JSON.stringify(state, null, 2));
});
ipcMain.handle('plugins:openFolder', async () => { await fsp.mkdir(pluginsDir(), { recursive: true }); return shell.openPath(pluginsDir()); });
ipcMain.handle('shell:openExternal', (_e, url) => /^https:\/\//.test(url) ? shell.openExternal(url) : null);


// ---------- Assistants IA (MCP) : Claude Desktop, Codex (ChatGPT), Antigravity (Gemini) ----------
// mcp-server.js est lancé par l'assistant ; il parle à MaxyEngine par ce pont local (127.0.0.1 + jeton aléatoire).
const bridgeFile = () => path.join(app.getPath('userData'), 'mcp-bridge.json');
const mcpWaits = new Map();
let mcpSeq = 0;
function activeProjectWin() {
  if (lastProjectWin && !lastProjectWin.isDestroyed()) return lastProjectWin;
  const id = [...projectWins.keys()].pop();
  return id ? BrowserWindow.fromId(id) : null;
}
function askRenderer(win, method, params, timeout = 25000) {
  return new Promise((resolve, reject) => {
    const id = ++mcpSeq;
    const t = setTimeout(() => { mcpWaits.delete(id); reject(new Error('MaxyEngine ne répond pas.')); }, timeout);
    mcpWaits.set(id, { resolve: v => { clearTimeout(t); resolve(v); }, reject: e => { clearTimeout(t); reject(e); } });
    win.webContents.send('mcp:req', id, method, params);
  });
}
ipcMain.handle('mcp:res', (_e, id, ok, value) => {
  const w = mcpWaits.get(id); if (!w) return;
  mcpWaits.delete(id);
  ok ? w.resolve(value) : w.reject(new Error(String(value)));
});
// ---------- Services en ligne : bibliothèques de modèles 3D et création de modèles par IA (panneau MCP) ----------
const ia = require('./maxy-ia.js')({
  userData: () => app.getPath('userData'), safeStorage, version: app.getVersion(), readZip: readZipBuffer,
  ...(!app.isPackaged && process.env.MAXY_IA_ESSAI ? { bases: JSON.parse(process.env.MAXY_IA_ESSAI) } : {}),      // essais : un faux serveur local
  avis: t => { for (const [id, dir] of projectWins) { const w = BrowserWindow.fromId(id); if (dir === t.dir && w && !w.isDestroyed()) w.webContents.send('ia:tache', t); } }
});
const dossierDe = e => { const w = BrowserWindow.fromWebContents(e.sender), d = w && projectWins.get(w.id); if (!d) throw new Error('Ouvre un projet.'); return d; };
let pontPort = 0;
const etatIa = () => ({ services: ia.resume(), depense: ia.depense(), pont: pontPort });
ipcMain.handle('ia:etat', etatIa);
ipcMain.handle('ia:regle', (_e, id, r) => { ia.regle(id, r); return etatIa(); });
ipcMain.handle('ia:cle', (_e, id, k, v) => { ia.metCle(id, k, v); return etatIa(); });
ipcMain.handle('ia:depense', (_e, on) => { ia.depense(!!on); return etatIa(); });
ipcMain.handle('ia:page', (_e, id) => { const s = ia.SERVICES[id]; if (s) shell.openExternal(s.page || s.site); });
ipcMain.handle('ia:solde', (_e, id) => ia.solde(id));
ipcMain.handle('ia:cherche', (_e, id, q) => ia.cherche(id, q));
ipcMain.handle('ia:importe', (e, id, modele, o) => ia.importe(dossierDe(e), id, modele, o));
ipcMain.handle('ia:genere', (e, o) => ia.genere(dossierDe(e), o));
ipcMain.handle('ia:annule', (_e, id) => ia.annule(id));
ipcMain.handle('ia:place', (_e, id, objet) => ia.place3d(id, objet));
ipcMain.handle('ia:taches', e => { const d = dossierDe(e); return ia.liste().filter(t => t.dir === d); });
/** Les mêmes services pour les assistants IA. Une création payante demande la case « Les assistants peuvent utiliser mes crédits ». */
async function appelIa(win, method, p) {
  const dir = projectWins.get(win.id);
  if (method === 'ia:etat') return ia.resume().map(({ id, nom, genre, actif, pret, modeles, modele }) => ({ id, nom, genre, actif, pret, modele, modeles: modeles.map(m => m[0]) }));
  if (method === 'ia:cherche') return ia.cherche(p.service, p.query);
  if (method === 'ia:importe') return ia.etatTache(ia.importe(dir, p.service, p.id, { nom: p.name, placer: p.placer }).id, 25000);
  if (method === 'ia:tache') return ia.etatTache(p.id, 25000);
  if (method === 'ia:genere') {
    if (!ia.depense()) throw new Error("La personne n'a pas encore permis aux assistants d'utiliser ses crédits : dans MaxyEngine, onglet MCP à droite, elle doit cocher « Les assistants IA peuvent utiliser mes crédits ».");
    return ia.genere(dir, p);
  }
  if (method === 'kroma') {
    if (p.action === 'list') return require('./kroma2d/electron/mcp-server.cjs').MCP_TOOLS.map(t => ({ name: t.name, description: t.description, inputSchema: t.inputSchema }));
    await askRenderer(win, 'kroma', {}, 60000); if (p.action === 'send') return askRenderer(win, 'kromaEnvoie', { vers: p.to, nom: p.name, objet: p.object, taille: p.tile_size }, 90000);
    if (p.tool === 'export_asset' && !(p.args && p.args.outputPath) && (!p.args || !p.args.format || p.args.format === 'png')) return `Image enregistrée dans le projet : ${await kroma.enregistre()}`;
    const r = await kroma.outil(String(p.tool), p.args || {}); if (r && r.isError) throw new Error((r.content || []).map(c => c.text || '').join('\n') || 'Kroma2D a refusé.');
    return r && Array.isArray(r.content) ? r.content.map(c => c.text || `(${c.type})`).join('\n') : r;
  }
  return askRenderer(win, method, p, method === 'son' ? 120000 : 60000);
}
/** Actions dans une fenêtre de projet : lancer, arrêter, console, capture (serveur MCP). */
async function bridgeCall(win, method, params = {}) {
  if (/^(ia:(etat|cherche|importe|tache|genere)|kroma|peindre|son)$/.test(method)) return appelIa(win, method, params);
  if (method === 'screenshot') {
    const r = await askRenderer(win, 'viewRect', {});
    const img = await win.webContents.capturePage(r.rect);
    return { png: img.toPNG().toString('base64'), view: r.view };
  }
  if (!['play', 'stop', 'console', 'enregistre'].includes(method)) throw new Error('Méthode inconnue.');
  return askRenderer(win, method, params);
}
function startBridge() {
  const token = crypto.randomBytes(24).toString('hex');
  const server = http.createServer((req, res) => {
    const reply = (code, obj) => { res.writeHead(code, { 'content-type': 'application/json' }); res.end(JSON.stringify(obj)); };
    if (req.method !== 'POST' || req.url !== '/mcp' || req.headers.origin) return reply(404, { error: 'introuvable' });
    let body = '';
    req.on('data', c => { body += c; if (body.length > 1e6) req.destroy(); });
    req.on('end', async () => {
      let msg;
      try { msg = JSON.parse(body); } catch { return reply(400, { error: 'JSON invalide' }); }
      if (!msg || typeof msg.token !== 'string' || msg.token.length !== token.length || !crypto.timingSafeEqual(Buffer.from(msg.token), Buffer.from(token))) return reply(403, { error: 'Jeton refusé.' });
      try {
        if (msg.method === 'status') {
          const win = activeProjectWin();
          return reply(200, { result: { active: win ? projectWins.get(win.id) || null : null, open: [...projectWins.values()], version: app.getVersion() } });
        }
        const win = activeProjectWin();
        if (!win) throw new Error("Aucun projet n'est ouvert dans MaxyEngine.");
        reply(200, { result: await bridgeCall(win, msg.method, msg.params || {}) });
      } catch (e) { reply(200, { error: e.message || String(e) }); }
    });
  });
  server.listen(0, '127.0.0.1', () => {
    pontPort = server.address().port; const info = { port: pontPort, token, recent: recentFile(), pid: process.pid };
    try { fs.writeFileSync(bridgeFile(), JSON.stringify(info), { mode: 0o600 }); } catch (e) { console.warn('bridge', e); }
  });
  app.on('will-quit', () => { try { const b = JSON.parse(fs.readFileSync(bridgeFile(), 'utf8')); if (b.pid === process.pid) fs.unlinkSync(bridgeFile()); } catch { /* déjà supprimé */ } });
}
// Commande que l'assistant lance : MaxyEngine lui-même en mode Node, avec mcp-server.js
function mcpCommand() {
  const script = path.join(ROOT, 'mcp-server.js');
  const args = app.isPackaged ? [script] : [script];
  return { command: process.execPath, args, env: { ELECTRON_RUN_AS_NODE: '1', MAXY_BRIDGE: bridgeFile() } };
}
// Commandes installées dans le PATH (claude, gemini)
function whichCmd(name) {
  const { spawnSync } = require('child_process');
  const r = process.platform === 'win32' ? spawnSync('where', [name], { encoding: 'utf8', windowsHide: true }) : spawnSync('which', [name], { encoding: 'utf8' });
  const lines = (r.stdout || '').split(/\r?\n/).map(x => x.trim()).filter(Boolean);
  return lines.find(l => /\.(cmd|exe)$/i.test(l)) || lines[0] || null;
}
function claudeAppInstalled() {
  if (process.platform === 'win32') {
    try { if (fs.readdirSync(path.join(process.env.LOCALAPPDATA || '', 'Packages')).some(n => /^Claude_/i.test(n))) return true; } catch { /* pas de paquets */ }
    return fs.existsSync(path.join(process.env.LOCALAPPDATA || '', 'AnthropicClaude'));
  }
  if (process.platform === 'darwin') return fs.existsSync('/Applications/Claude.app');
  return fs.existsSync(path.join(os.homedir(), '.config', 'Claude'));
}
function codexAppInstalled() {
  if (process.platform !== 'win32') return process.platform === 'darwin' && fs.existsSync('/Applications/Codex.app');
  try { return fs.readdirSync(path.join(process.env.LOCALAPPDATA || '', 'Packages')).some(n => /^OpenAI\.Codex_/i.test(n)); } catch { return false; }
}
/** Codex (application et CLI) : bloc [mcp_servers.maxyengine] dans ~/.codex/config.toml, le reste du fichier est gardé tel quel. */
function tomlSansMaxy(txt) {
  const out = []; let skip = false;
  for (const line of txt.split(/\r?\n/)) {
    const h = line.match(/^\s*\[([^\]]+)\]\s*(#.*)?$/);
    if (h) skip = /^mcp_servers\."?(maxystudio|maxyengine)"?(\.|$)/.test(h[1].trim());
    if (!skip) out.push(line);
  }
  return out.join('\n');
}
function editToml(file, cmd) {
  const old = fs.existsSync(file) ? fs.readFileSync(file, 'utf8') : '';
  if (old) fs.writeFileSync(file + '.avant-maxyengine.bak', old);
  let txt = tomlSansMaxy(old).replace(/\s*$/, '');
  if (cmd) {
    const q = v => JSON.stringify(String(v));
    txt += (txt ? '\n\n' : '') + '[mcp_servers.maxyengine]\ncommand = ' + q(cmd.command) + '\nargs = [' + cmd.args.map(q).join(', ') + ']\n';
    const env = Object.entries(cmd.env || {});
    if (env.length) txt += '\n[mcp_servers.maxyengine.env]\n' + env.map(([k, v]) => k + ' = ' + q(v)).join('\n') + '\n';
  } else txt += '\n';
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, txt);
}
/** Assistants pris en charge, par famille. Claude Code (application et CLI) partagent ~/.claude.json. */
function aiTargets() {
  const home = os.homedir();
  const claudeCli = whichCmd('claude');
  const geminiCli = whichCmd('gemini');
  const codexCli = whichCmd('codex');
  const codexFile = path.join(home, '.codex', 'config.toml');
  const claudeFile = path.join(home, '.claude.json');
  return [
    { id: 'claude-code', group: 'Claude', label: 'Claude Code (application)', installed: claudeAppInstalled() || fs.existsSync(claudeFile), file: claudeFile, kind: 'claude', cli: claudeCli, note: 'Ouvre une nouvelle session Claude Code : les outils maxyengine y sont.' },
    { id: 'claude-cli', group: 'Claude', label: 'Claude Code CLI', installed: !!claudeCli, file: claudeFile, kind: 'claude', cli: claudeCli, note: 'Relance claude dans ton terminal : les outils maxyengine y sont (/mcp pour vérifier).' },
    { id: 'antigravity', group: 'Gemini', label: 'Antigravity', installed: fs.existsSync(path.join(home, '.gemini', 'antigravity')) || fs.existsSync(path.join(home, '.gemini', 'config')), file: path.join(home, '.gemini', 'config', 'mcp_config.json'), kind: 'json', note: 'Redémarre Antigravity pour voir les outils maxyengine.' },
    { id: 'gemini-cli', group: 'Gemini', label: 'Gemini CLI', installed: !!geminiCli, file: path.join(home, '.gemini', 'settings.json'), kind: 'json', note: 'Relance gemini dans ton terminal : les outils maxyengine y sont (/mcp pour vérifier).' },
    { id: 'codex-app', group: 'ChatGPT', label: 'Codex (application)', installed: codexAppInstalled() || fs.existsSync(path.join(home, '.codex')), file: codexFile, kind: 'toml', note: 'Ouvre une nouvelle conversation dans Codex : les outils maxyengine y sont.' },
    { id: 'codex-cli', group: 'ChatGPT', label: 'Codex CLI', installed: !!codexCli, file: codexFile, kind: 'toml', note: 'Relance codex dans ton terminal : les outils maxyengine y sont (/mcp pour vérifier).' }
  ];
}
function aiConnected(t) {
  if (!fs.existsSync(t.file)) return false;
  if (t.kind === 'toml') { try { return /^\s*\[mcp_servers\."?(maxystudio|maxyengine)"?\]/m.test(fs.readFileSync(t.file, 'utf8')); } catch { return false; } }
  try { const m = JSON.parse(fs.readFileSync(t.file, 'utf8')).mcpServers || {}; return !!(m.maxyengine || m.maxystudio); } catch { return false; }
}
function editJson(file, fn) {
  const old = fs.existsSync(file) ? fs.readFileSync(file, 'utf8') : '';
  let cfg = {};
  if (old.trim()) { try { cfg = JSON.parse(old); } catch { throw new Error(`Ce fichier de configuration n'est pas un JSON valide, rien n'a été modifié : ${file}`); } }
  if (old) fs.writeFileSync(file + '.avant-maxyengine.bak', old);
  fn(cfg);
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, JSON.stringify(cfg, null, 2));
}
/** Claude Code : par la commande officielle « claude mcp add » (portée utilisateur), sinon dans ~/.claude.json. */
function claudeCliRun(cli, args) {
  const { spawnSync } = require('child_process');
  const q = a => (/[\s"&|<>^]/.test(a) ? `"${a.replace(/"/g, '\\"')}"` : a);
  const r = process.platform === 'win32' && /\.cmd$/i.test(cli)
    ? spawnSync(`"${cli}" ${args.map(q).join(' ')}`, { shell: true, encoding: 'utf8', windowsHide: true, timeout: 30000 })
    : spawnSync(cli, args, { encoding: 'utf8', timeout: 30000 });
  return r.status === 0;
}
function connectAi(id) {
  const t = aiTargets().find(x => x.id === id);
  if (!t) throw new Error('Assistant inconnu.');
  if (!t.installed) throw new Error(`${t.label} n'est pas installé sur cet ordinateur.`);
  const cmd = mcpCommand();
  if (t.kind === 'toml') { editToml(t.file, cmd); return { ok: true, label: t.label, file: t.file, note: t.note }; }
  if (t.kind === 'claude' && t.cli) {
    for (const n of ['maxystudio', 'maxyengine']) claudeCliRun(t.cli, ['mcp', 'remove', '-s', 'user', n]);
    const args = ['mcp', 'add', '-s', 'user', ...Object.entries(cmd.env).flatMap(([k, v]) => ['-e', `${k}=${v}`]), 'maxyengine', '--', cmd.command, ...cmd.args];
    if (claudeCliRun(t.cli, args) && aiConnected(t)) return { ok: true, label: t.label, file: t.file, note: t.note };
  }
  editJson(t.file, cfg => {
    cfg.mcpServers = cfg.mcpServers || {};
    delete cfg.mcpServers.maxystudio;
    cfg.mcpServers.maxyengine = t.kind === 'claude' ? { type: 'stdio', command: cmd.command, args: cmd.args, env: cmd.env } : { command: cmd.command, args: cmd.args, env: cmd.env };
  });
  return { ok: true, label: t.label, file: t.file, note: t.note };
}
function disconnectAi(id) {
  const t = aiTargets().find(x => x.id === id);
  if (!t || !fs.existsSync(t.file)) return { ok: true };
  if (t.kind === 'toml') { editToml(t.file, null); return { ok: true }; }
  if (t.kind === 'claude' && t.cli) { for (const n of ['maxystudio', 'maxyengine']) claudeCliRun(t.cli, ['mcp', 'remove', '-s', 'user', n]); if (!aiConnected(t)) return { ok: true }; }
  editJson(t.file, cfg => { if (cfg.mcpServers) { delete cfg.mcpServers.maxystudio; delete cfg.mcpServers.maxyengine; } });
  return { ok: true };
}
/** Après le changement de nom (MaxyStudio.exe n'existe plus), les assistants déjà connectés sont reliés au nouveau programme. */
function repairAi() {
  if (!app.isPackaged) return;
  const done = new Set();
  for (const t of aiTargets()) {
    if (done.has(t.file) || !t.installed) continue;
    done.add(t.file);
    try {
      const txt = fs.readFileSync(t.file, 'utf8');
      const old = t.kind === 'toml' ? /^\s*\[mcp_servers\."?maxystudio"?\]/m.test(txt) : !!(JSON.parse(txt).mcpServers || {}).maxystudio;
      if (old) connectAi(t.id);
    } catch { /* assistant jamais configuré, ou fichier illisible : on n'y touche pas */ }
  }
}
require('./maxy-publish.js')({ app, ipcMain, shell, safeStorage, BrowserWindow, nativeImage, buildArchive: projectArchive });
ipcMain.handle('ai:list', () => aiTargets().map(t => ({ id: t.id, group: t.group, label: t.label, installed: t.installed, connected: aiConnected(t), file: t.file })));
ipcMain.handle('ai:connect', (_e, id) => connectAi(id));
ipcMain.handle('ai:disconnect', (_e, id) => disconnectAi(id));
ipcMain.handle('ai:config', () => { const c = mcpCommand(); return JSON.stringify({ mcpServers: { maxyengine: c } }, null, 2); });

// ---------- Éditeurs de code externes (VS Code, VS Code Insiders, Visual Studio 2022) ----------
function findEditors() {
  const out = [];
  const add = (id, label, exe, kind) => { if (exe && fs.existsSync(exe) && !out.some(e => e.id === id)) out.push({ id, label, exe, kind }); };
  if (process.platform === 'win32') {
    const local = process.env.LOCALAPPDATA || '', pf = process.env.ProgramFiles || 'C:\Program Files', pf86 = process.env['ProgramFiles(x86)'] || 'C:\Program Files (x86)';
    for (const base of [path.join(local, 'Programs'), pf]) {
      add('code', 'VS Code', path.join(base, 'Microsoft VS Code', 'Code.exe'), 'code');
      add('insiders', 'VS Code Insiders', path.join(base, 'Microsoft VS Code Insiders', 'Code - Insiders.exe'), 'code');
    }
    for (const base of [pf, pf86]) for (const ed of ['Community', 'Professional', 'Enterprise', 'Preview']) {
      add('vs2022', 'Visual Studio 2022', path.join(base, 'Microsoft Visual Studio', '2022', ed, 'Common7', 'IDE', 'devenv.exe'), 'vs');
    }
  } else if (process.platform === 'darwin') {
    add('code', 'VS Code', '/Applications/Visual Studio Code.app', 'mac');
    add('insiders', 'VS Code Insiders', '/Applications/Visual Studio Code - Insiders.app', 'mac');
  } else {
    for (const p of ['/usr/bin/code', '/usr/share/code/bin/code', '/snap/bin/code', '/var/lib/flatpak/exports/bin/com.visualstudio.code']) add('code', 'VS Code', p, 'code');
    for (const p of ['/usr/bin/code-insiders', '/usr/share/code-insiders/bin/code-insiders', '/snap/bin/code-insiders']) add('insiders', 'VS Code Insiders', p, 'code');
  }
  return out;
}
ipcMain.handle('editors:list', () => findEditors().map(({ id, label }) => ({ id, label })));
ipcMain.handle('editors:open', (_e, id, dir, rel, line) => {
  const ed = findEditors().find(x => x.id === id);
  if (!ed) throw new Error('Éditeur introuvable.');
  if (!fs.existsSync(path.join(dir, CFG))) throw new Error('Projet introuvable.');
  const file = rel ? safeJoin(dir, rel) : null;
  const env = { ...process.env };
  delete env.ELECTRON_RUN_AS_NODE;
  let cmd = ed.exe, args;
  if (ed.kind === 'mac') { cmd = 'open'; args = ['-a', ed.exe, dir, ...(file ? [file] : [])]; }
  else if (ed.kind === 'vs') args = [dir];
  else args = [dir, ...(file ? ['-g', `${file}:${line || 1}`] : [])];
  const child = require('child_process').spawn(cmd, args, { detached: true, stdio: 'ignore', env, windowsHide: false });
  child.on('error', err => console.warn('editor', err));
  child.unref();
  return true;
});

// ---------- Aperçu natif : le futur moteur (Rust et Vulkan) ouvre la scène du projet dans sa propre fenêtre. Windows seulement pour l'instant. ----------
const natifExe = () => path.join(app.isPackaged ? path.join(process.resourcesPath, 'natif') : path.join(__dirname, 'natif', 'livre'), 'maxy-natif.exe');
let natif = null;
ipcMain.handle('natif:present', () => process.platform === 'win32' && fs.existsSync(natifExe()));
ipcMain.handle('natif:ouvrir', (_e, dir) => new Promise((res, rej) => {
  if (!fs.existsSync(path.join(dir, CFG))) return rej(new Error('Projet introuvable.'));
  if (natif) { natif.kill(); natif = null; }
  const d = require('electron').screen.getPrimaryDisplay(), t = `${Math.round(d.size.width * d.scaleFactor)}x${Math.round(d.size.height * d.scaleFactor)}`;
  const p = natif = require('child_process').spawn(natifExe(), [dir, '--rayons', '--regarder', '--synchro', `--taille=${t}`], { stdio: ['ignore', 'ignore', 'pipe'], windowsHide: true });
  let dit = ''; p.stderr.setEncoding('utf8'); p.stderr.on('data', x => { dit = (dit + x).slice(-4000); if (dit.includes('Envoyé à la carte graphique')) res({ ok: true }); });
  p.on('error', e => res({ ok: false, erreur: e.message }));
  p.on('exit', code => { if (natif === p) natif = null; res(code ? { ok: false, erreur: dit.trim().split('\n').pop() || `code ${code}` } : { ok: true }); });
}));
app.on('will-quit', () => { if (natif) natif.kill(); });

app.whenReady().then(async () => {
  await migrateFromScratchCodeStudio().catch(() => {});
  registerProtocol();
  Menu.setApplicationMenu(null);
  startBridge();
  const arg = process.argv.slice(1).find(a => /\.(maxycode|scratchcode)$/i.test(a));
  if (!(arg && await openPathArg(arg).catch(() => false))) createHub();
  setTimeout(repairAi, 6000);
  app.on('activate', () => { if (BrowserWindow.getAllWindows().length === 0) createHub(); });
});
app.on('open-file', (e, p) => { e.preventDefault(); app.whenReady().then(() => openPathArg(p).catch(() => createHub())); });
app.on('window-all-closed', () => { if (process.platform !== 'darwin') app.quit(); });
