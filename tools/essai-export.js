// Essaie les exports sans ouvrir MaxyEngine : node tools/essai-export.js <projet, « demo », « mer » ou « langages »> <dossier de sortie> <cibles…>
'use strict';
const fs = require('fs'), path = require('path'), X = require('../export/stores');
const R = path.join(__dirname, '..'), [src, out, ...targets] = process.argv.slice(2), files = {}; let dir = src;
if (src === 'demo') Object.assign(files, {
  'project.maxycode': Buffer.from(JSON.stringify({ name: 'Démo Été', type: '3d', mainScene: 'scenes/Main.scene' })),
  'assets/Été à 100% #1.txt': Buffer.from('ok'),
  'scripts/Cube.js': Buffer.from("export default class Cube extends Maxy.Script {\n  update(dt) { this.rotate(0, 60 * dt, 0); this.x += Maxy.axis('horizontal') * 3 * dt; }\n}\n"),
  'scenes/Main.scene': Buffer.from(JSON.stringify({ environment: {}, objects: [{ id: 'c', name: 'Main Camera', kind: 'camera', active: true, parent: null, script: '', camera: { fov: 60, main: true }, position: [0, 2, 6], rotation: [-10, 0, 0], scale: [1, 1, 1] }, { id: 'b', name: 'Cube', kind: 'cube', position: [0, 1, 0], rotation: [0, 0, 0], scale: [2, 2, 2], active: true, parent: null, script: 'scripts/Cube.js', collider: true, rigidbody: { enabled: false }, mesh: { color: '#e8622c', texture: '', opacity: 1, metalness: 0, roughness: 0.75, castShadow: true, receiveShadow: true } }, { id: 's', name: 'Sol', kind: 'plane', position: [0, 0, 0], rotation: [0, 0, 0], scale: [20, 1, 20], active: true, parent: null, script: '', collider: true, rigidbody: { enabled: false }, mesh: { color: '#4f8a4a', texture: '', opacity: 1, metalness: 0, roughness: 0.75, castShadow: true, receiveShadow: true } }] }))
}); else if (src === 'langages') {      // modèle « Six langages » : le témoin écrit RELAIS_OK quand les six scripts se sont passé le relais. Ciel simple : les machines d'essai n'ont pas de carte graphique
  const t = require('../templates.js').build('3d', 'langages').files, sc = JSON.parse(t['scenes/Main.scene']); sc.environment = {}; sc.objects.find(o => o.name === 'Sol').mesh.color = '#2f9e44'; sc.objects.push({ ...sc.objects.find(o => o.name === 'Sol'), id: 'decor', name: 'Décor', position: [0, 2, -4], scale: [6, 4, 1], mesh: { color: '#e01010', roughness: 0.9 } }); sc.worldScript = 'scripts/Temoin.js';
  Object.assign(t, { 'scenes/Main.scene': JSON.stringify(sc), 'project.maxycode': JSON.stringify({ name: 'Démo Été', type: '3d', mainScene: 'scenes/Main.scene' }), 'scripts/Temoin.js': "export default class Temoin extends Maxy.Script {\n  update() { if (!this.dit && +Maxy.vars.tours >= 2) { this.dit = true; console.log('RELAIS_OK'); } }\n}\n" });
  dir = path.join(out, 'projet'); for (const k in t) { files[k] = Buffer.from(t[k]); fs.mkdirSync(path.dirname(path.join(dir, k)), { recursive: true }); fs.writeFileSync(path.join(dir, k), t[k]); }      // les compilateurs lisent sur le disque
} else if (src === 'mer') {      // la mer et les nuages en volume : MER_OK après quelques images, si la carte graphique a tout accepté
  const o = (id, name, kind, position, plus) => ({ id, name, kind, position, rotation: [0, 0, 0], scale: [1, 1, 1], active: true, parent: null, script: '', ...plus });
  Object.assign(files, {
    'project.maxycode': Buffer.from(JSON.stringify({ name: 'Démo Été', type: '3d', mainScene: 'scenes/Main.scene' })),
    'scripts/Temoin.js': Buffer.from("export default class Temoin extends Maxy.Script {\n  update() { this.n = (this.n || 0) + 1; if (this.n === 20) console.log('MER_OK'); }\n}\n"),
    'scenes/Main.scene': Buffer.from(JSON.stringify({ worldScript: 'scripts/Temoin.js', environment: { nature: { realistic: true, time: 15, clouds: true, volumetric: true, wind: 8 } }, objects: [
      o('c', 'Main Camera', 'camera', [0, 4, 0], { rotation: [8, 180, 0], camera: { fov: 65, main: true } }), o('m', 'Mer', 'water', [0, 0, 0], { water: {} }),
      o('b', 'Bouée', 'cube', [0, 1.5, 12], { scale: [2, 2, 2], mesh: { color: '#e8622c', roughness: 0.7 } })] }))
  });
} else (function w(d, r) { for (const e of fs.readdirSync(d, { withFileTypes: true })) { const f = path.join(d, e.name); e.isDirectory() ? w(f, r + e.name + '/') : (files[r + e.name] = fs.readFileSync(f)); } })(src, '');
const cfg = JSON.parse(files['project.maxycode']), n = 256, rgba = Buffer.alloc(n * n * 4);
for (let i = 0; i < n * n; i++) { const x = i % n, y = (i / n) | 0, d = Math.hypot(x - 128, y - 128) < 70; rgba.set(d ? [245, 200, 70, 255] : [30, 90 + (y >> 2), 160, 255], i * 4); }
const game = { name: cfg.name, exe: cfg.name, type: cfg.type, id: 'com.haydar.demo', version: '1.2.3', code: 7, orientation: 'paysage', madeWith: 'MaxyEngine', author: 'Haydar', ms: { identite: 'Maxy.Demo', editeur: 'CN=MaxyTest', nomEditeur: 'Haydar' }, steam: 480, steamSys: ['windows', 'linux'] };
const ctx = { root: R, ui: path.join(R, 'renderer'), three: path.join(R, 'node_modules/three'), pyodide: path.join(R, 'node_modules/pyodide'), cache: process.env.MOTEURS || path.join(out, 'moteurs'), autres: process.env.LOCALAPPDATA ? [path.join(process.env.LOCALAPPDATA, 'electron/Cache')] : [], platform: process.platform, fetch };
(async () => {
  // Scripts C++ : compilés d'abord, comme dans MaxyEngine (MAXY_TOOLS = dossier des outils)
  const C = new (require('../compilers/cpp.js').CppCompiler)({ tools: process.env.MAXY_TOOLS || path.resolve(out, 'outils'), cache: path.join(out, 'cache-cpp') });
  const CS = new (require('../compilers/csharp.js').CsharpCompiler)({ tools: process.env.MAXY_TOOLS || path.resolve(out, 'outils'), cache: path.join(out, 'cache-cs') }); ctx.dotnet = n => CS.runtimeFile(n);
  if (src === 'langages') for (const c of [C, CS]) if (!c.installed()) await c.install();
  for (const t of targets) { const t0 = Date.now(); await C.addCompiled(dir, files, { mobile: /apk|aab|ios/.test(t) }); await CS.addCompiled(dir, files); const r = await X.exportTo(ctx, t, { files, game, icon: { size: n, rgba }, keys: /apk|aab/.test(t) ? X.newKey(game.name) : null, out, send: () => {} }); console.log(t, r.main, r.taille ? (r.taille / 1e6).toFixed(1) + ' Mo' : '', ((Date.now() - t0) / 1000).toFixed(1) + ' s'); } C.stop(); CS.stop(); })().catch(e => { console.error(e); process.exit(1); });
