// Programme principal d'un jeu exporté par MaxyEngine (Windows, macOS, Linux).
// Donne au moteur les fichiers du jeu, livrés à côté, et ouvre une fenêtre.
'use strict';
const { app, BrowserWindow, Menu, protocol, shell } = require('electron');

// Carte graphique puissante : sur les PC à deux cartes (NVIDIA RTX, AMD), on demande la carte dédiée plutôt que celle du processeur
app.commandLine.appendSwitch('force_high_performance_gpu');
app.commandLine.appendSwitch('ignore-gpu-blocklist');
const fs = require('fs');
const path = require('path');

const WWW = path.join(__dirname, 'www');
const GAME = JSON.parse(fs.readFileSync(path.join(WWW, 'game.json'), 'utf8'));
const ICONE = path.join(__dirname, 'icone.png');
const MIME = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.mjs': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8',
  '.json': 'application/json', '.svg': 'image/svg+xml', '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.gif': 'image/gif', '.webp': 'image/webp',
  '.wav': 'audio/wav', '.mp3': 'audio/mpeg', '.ogg': 'audio/ogg', '.m4a': 'audio/mp4', '.woff': 'font/woff', '.woff2': 'font/woff2', '.ttf': 'font/ttf',
  '.wasm': 'application/wasm', '.glb': 'model/gltf-binary', '.gltf': 'model/gltf+json'
};
// Version Steam : l'interface de Steam (Maj+Tab) se dessine par-dessus le jeu seulement avec ces réglages
if (GAME.steam) { app.commandLine.appendSwitch('in-process-gpu'); app.commandLine.appendSwitch('disable-direct-composition'); }
app.setName(GAME.name || 'Jeu');
// Le nom du jeu entre dans l'identité du navigateur, qui n'accepte pas les accents : sans ceci, « Été » ne démarre pas
app.userAgentFallback = app.userAgentFallback.replace(/[^\x20-\x7e]/g, '');
// Le jeu a une adresse fixe (app://jeu/) : ses sauvegardes restent d'un lancement à l'autre, et aucun port n'est ouvert sur l'ordinateur
protocol.registerSchemesAsPrivileged([{ scheme: 'app', privileges: { standard: true, secure: true, supportFetchAPI: true, corsEnabled: true, stream: true, codeCache: true } }]);
async function serve(req) {
  let p;
  try { p = decodeURIComponent(new URL(req.url).pathname); } catch { return new Response(null, { status: 400 }); }
  const file = path.normalize(path.join(WWW, p === '/' ? 'jouer.html' : p));
  if (!file.startsWith(WWW + path.sep)) return new Response(null, { status: 403 });
  let data; try { data = await fs.promises.readFile(file); } catch { return new Response('Fichier introuvable', { status: 404 }); }
  const headers = { 'content-type': MIME[path.extname(file).toLowerCase()] || 'application/octet-stream', 'cache-control': 'no-cache', 'accept-ranges': 'bytes' };
  // Les sons et vidéos demandent le fichier par morceaux
  const r = /^bytes=(\d*)-(\d*)$/.exec(req.headers.get('range') || '');
  if (r && (r[1] || r[2])) {
    const n = data.length, from = r[1] ? +r[1] : Math.max(0, n - +r[2]), to = r[1] && r[2] ? Math.min(+r[2], n - 1) : n - 1;
    if (from > to) return new Response(null, { status: 416, headers: { 'content-range': `bytes */${n}` } });
    return new Response(data.subarray(from, to + 1), { status: 206, headers: { ...headers, 'content-range': `bytes ${from}-${to}/${n}` } });
  }
  return new Response(data, { headers });
}

let win = null;
function start() {
  Menu.setApplicationMenu(null);
  protocol.handle('app', serve);
  win = new BrowserWindow({
    width: 1280, height: 900, minWidth: 480, minHeight: 360, title: GAME.name || 'Jeu', backgroundColor: '#0d0f14', ...(fs.existsSync(ICONE) ? { icon: ICONE } : {}),
    autoHideMenuBar: true, webPreferences: { contextIsolation: true, sandbox: true }
  });
  win.loadURL('app://jeu/jouer.html');
  win.on('page-title-updated', e => e.preventDefault());
  // F11 : plein écran ; Échap : en sortir
  win.webContents.on('before-input-event', (e, input) => {
    if (input.type !== 'keyDown') return;
    if (input.key === 'F11') { win.setFullScreen(!win.isFullScreen()); e.preventDefault(); }
    else if (input.key === 'Escape' && win.isFullScreen()) win.setFullScreen(false);
  });
  // Liens externes : dans le navigateur
  win.webContents.setWindowOpenHandler(({ url }) => { if (/^https:\/\//.test(url)) shell.openExternal(url); return { action: 'deny' }; });
  win.webContents.on('will-navigate', (e, url) => { if (!url.startsWith('app://jeu/')) e.preventDefault(); });
  if (GAME.fullscreen) win.setFullScreen(true);
  // Sauvegardes écrites sur le disque régulièrement : une coupure de courant ne fait pas perdre la partie
  setInterval(() => { if (win && !win.isDestroyed()) win.webContents.session.flushStorageData(); }, 5000);
}
// Jeu déjà ouvert : sa fenêtre revient devant, et ce deuxième lancement s'arrête
if (!app.requestSingleInstanceLock()) app.exit(0);
else {
  app.on('second-instance', () => { if (win && !win.isDestroyed()) { if (win.isMinimized()) win.restore(); win.focus(); } });
  app.whenReady().then(start);
}
app.on('window-all-closed', () => app.quit());
