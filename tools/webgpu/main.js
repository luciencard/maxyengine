// Mesure WebGL2 contre WebGPU sur les mêmes scènes simples (matériaux standard, ombre) : node_modules/electron/dist/electron.exe tools/webgpu [--essais=3] [--sortie=fichier.json] [--captures=dossier]
// Chaque mesure a sa propre fenêtre, l'une après l'autre, dans un ordre alterné. Ne rien lancer d'autre pendant ce temps.
const { app, BrowserWindow, protocol, net } = require('electron'), path = require('path'), fs = require('fs'), { pathToFileURL } = require('url');
const opt = (n, d) => { const a = process.argv.find(x => x.startsWith(`--${n}=`)); return a ? a.slice(n.length + 3) : d; };
const ROOT = path.join(__dirname, '..', '..'), tries = +opt('essais', 3), shots = opt('captures', ''), out = opt('sortie', '');
protocol.registerSchemesAsPrivileged([{ scheme: 'mesure', privileges: { standard: true, secure: true, supportFetchAPI: true } }]);
const median = l => { const s = l.slice().sort((a, b) => a - b); return s[s.length >> 1]; }, r2 = x => Math.round(x * 100) / 100;

async function one(scene, api, shot) {
  const w = new BrowserWindow({ width: 1280, height: 720, useContentSize: true, show: true, webPreferences: { backgroundThrottling: false } });
  try {
    await w.loadURL(`mesure://m/tools/webgpu/page.html?scene=${scene}&api=${api}`);
    const r = await Promise.race([w.webContents.executeJavaScript('window.mesure'), new Promise((_, no) => setTimeout(() => no(new Error('trop long')), 60000))]);
    if (shot) fs.writeFileSync(shot, (await w.webContents.capturePage()).toPNG());
    return r;
  } finally { w.destroy(); }
}
app.on('window-all-closed', () => {});
app.whenReady().then(async () => {
  protocol.handle('mesure', q => { const f = path.join(ROOT, decodeURIComponent(new URL(q.url).pathname)); return f.startsWith(ROOT) ? net.fetch(pathToFileURL(f).href) : new Response('', { status: 403 }); });
  const res = {}; let bad = 0; if (shots) fs.mkdirSync(shots, { recursive: true });
  for (const scene of ['objets-500', 'objets-2000', 'instances-20000']) {
    const got = { webgl: [], webgpu: [] };
    for (let k = 0; k < tries; k++) for (const api of k % 2 ? ['webgpu', 'webgl'] : ['webgl', 'webgpu']) {
      try { got[api].push(await one(scene, api, shots && !k ? path.join(shots, `${scene}-${api}.png`) : '')); } catch (e) { bad++; console.log(`${scene} ${api} : ${e.message || e}`); }
    }
    res[scene] = {};
    for (const api of ['webgl', 'webgpu']) {
      const l = got[api]; if (!l.length) continue; const t = l.map(x => x.total);
      const x = res[scene][api] = { backend: l[0].backend, cpu: r2(median(l.map(x => x.cpu))), total: r2(median(t)), ecart: Math.round((Math.max(...t) - Math.min(...t)) / median(t) * 100), essais: t.map(r2) };
      console.log(`${scene.padEnd(16)} ${api.padEnd(7)} ${x.backend.padEnd(8)} processeur ${x.cpu} ms, image finie ${x.total} ms, écart entre essais ${x.ecart} %`);
    }
  }
  if (out) fs.writeFileSync(out, JSON.stringify({ date: new Date().toISOString().slice(0, 10), electron: process.versions.electron, three: require(path.join(ROOT, 'node_modules/three/package.json')).version, essais: tries, res }, null, 1));
  app.exit(bad ? 1 : 0);
});
