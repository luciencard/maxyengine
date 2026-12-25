// Labo photo : dessine des scènes avec le vrai moteur, sans fenêtre, et enregistre des images.
//   npx electron tools/labo <plans.mjs> <dossier de sortie> [filtre]
// plans.mjs exporte une liste de { nom, scene: {environment, objects}, camera: [x,y,z], cible: [x,y,z], fov, temps: [s,…], avant(world, core), pas(world, core, t) }.
'use strict';
const { app, BrowserWindow, protocol, ipcMain } = require('electron'), fs = require('fs'), os = require('os'), path = require('path');
const ROOT = path.join(__dirname, '..', '..'), [plans, out, filtre = ''] = process.argv.slice(2).filter(a => !a.startsWith('--'));
const avant = (process.argv.find(a => a.startsWith('--moteur=')) || '').slice(9) || ROOT;   // un autre dossier du moteur, pour comparer
app.setPath('userData', fs.mkdtempSync(path.join(os.tmpdir(), 'maxy-labo-')));
for (const s of ['force_high_performance_gpu', 'ignore-gpu-blocklist', 'disable-renderer-backgrounding']) app.commandLine.appendSwitch(s);
app.commandLine.appendSwitch('force-device-scale-factor', '1');
protocol.registerSchemesAsPrivileged([{ scheme: 'app', privileges: { standard: true, secure: true, supportFetchAPI: true, corsEnabled: true, stream: true } }]);
const L = +process.env.L || 960, H = +process.env.H || 540;   // taille des photos
const PAGE = `<!doctype html><meta charset="utf-8"><script type="importmap">{"imports":{"three":"/three/build/three.module.min.js","three/addons/":"/three/examples/jsm/"}}</script><canvas id="c" width="${L}" height="${H}"></canvas><script type="module" src="/labo/page.js"></script>`;
const TYPES = { js: 'text/javascript', mjs: 'text/javascript', json: 'application/json', png: 'image/png', jpg: 'image/jpeg', wasm: 'application/wasm' };
app.whenReady().then(() => {
  fs.mkdirSync(out, { recursive: true });
  protocol.handle('app', req => {
    const p = decodeURIComponent(new URL(req.url).pathname);
    if (p === '/') return new Response(PAGE, { headers: { 'content-type': 'text/html' } });
    const f = p === '/plans.mjs' ? path.resolve(plans) : p.startsWith('/labo/') ? path.join(__dirname, p.slice(6)) : p.startsWith('/three/') ? path.join(ROOT, 'node_modules', p) : path.join(avant, 'renderer', p);
    try { return new Response(fs.readFileSync(f), { headers: { 'content-type': TYPES[f.split('.').pop()] || 'application/octet-stream' } }); } catch { return new Response('', { status: 404 }); }
  });
  ipcMain.on('photo', (e, nom, data) => { fs.writeFileSync(path.join(out, nom + '.png'), Buffer.from(data.split(',')[1], 'base64')); console.log('photo', nom); });
  ipcMain.on('dire', (e, t) => console.log(t)); ipcMain.on('fini', (e, code) => app.exit(code));
  const w = new BrowserWindow({ show: false, width: 980, height: 560, webPreferences: { nodeIntegration: true, contextIsolation: false, backgroundThrottling: false, webSecurity: false } });
  w.webContents.on('console-message', (e, l, m, line, src) => { if (l >= 2) console.log(`[${l}] ${m} (${src.split('/').pop()}:${line})`.slice(0, 1500)); });
  w.loadURL('app://labo/#' + encodeURIComponent(filtre)); setTimeout(() => { console.log('trop long'); app.exit(2); }, 240000);
});
