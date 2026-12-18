// Essaie les exports sans ouvrir MaxyStudio : node tools/essai-export.js <projet ou « demo »> <dossier de sortie> <cibles…>
'use strict';
const fs = require('fs'), path = require('path'), X = require('../export/stores');
const R = path.join(__dirname, '..'), [src, out, ...targets] = process.argv.slice(2), files = {};
if (src === 'demo') Object.assign(files, {
  'project.maxycode': Buffer.from(JSON.stringify({ name: 'Démo Été', type: '3d', mainScene: 'scenes/Main.scene' })),
  'scripts/Cube.js': Buffer.from("class Cube extends Maxy.Script {\n  update(dt) { this.object.rotation.y += dt; if (Maxy.input.isKeyPressed && Maxy.input.axis('horizontal')) this.object.position.x += dt; }\n}\n"),
  'scenes/Main.scene': Buffer.from(JSON.stringify({ environment: {}, objects: [{ id: 'c', name: 'Main Camera', kind: 'camera', position: [0, 2, 6], rotation: [-10, 0, 0], scale: [1, 1, 1] }, { id: 'b', name: 'Cube', kind: 'cube', position: [0, 1, 0], rotation: [0, 0, 0], scale: [2, 2, 2], color: '#e8622c' }, { id: 's', name: 'Sol', kind: 'plane', position: [0, 0, 0], rotation: [0, 0, 0], scale: [20, 1, 20], color: '#4f8a4a' }] }))
}); else (function w(d, r) { for (const e of fs.readdirSync(d, { withFileTypes: true })) { const f = path.join(d, e.name); e.isDirectory() ? w(f, r + e.name + '/') : (files[r + e.name] = fs.readFileSync(f)); } })(src, '');
const cfg = JSON.parse(files['project.maxycode']), n = 256, rgba = Buffer.alloc(n * n * 4);
for (let i = 0; i < n * n; i++) { const x = i % n, y = (i / n) | 0, d = Math.hypot(x - 128, y - 128) < 70; rgba.set(d ? [245, 200, 70, 255] : [30, 90 + (y >> 2), 160, 255], i * 4); }
const game = { name: cfg.name, exe: cfg.name, type: cfg.type, id: 'com.haydar.demo', version: '1.2.3', code: 7, orientation: 'paysage', madeWith: 'MaxyStudio', author: 'Haydar', ms: { identite: 'Maxy.Demo', editeur: 'CN=MaxyTest', nomEditeur: 'Haydar' }, steam: 480, steamSys: ['windows', 'linux'] };
const ctx = { root: R, ui: path.join(R, 'renderer'), three: path.join(R, 'node_modules/three'), pyodide: path.join(R, 'node_modules/pyodide'), cache: process.env.MOTEURS || path.join(out, 'moteurs'), autres: process.env.LOCALAPPDATA ? [path.join(process.env.LOCALAPPDATA, 'electron/Cache')] : [], platform: process.platform, fetch };
(async () => { for (const t of targets) { const t0 = Date.now(), r = await X.exportTo(ctx, t, { files, game, icon: { size: n, rgba }, keys: /apk|aab/.test(t) ? X.newKey(game.name) : null, out, send: () => {} }); console.log(t, r.main, r.taille ? (r.taille / 1e6).toFixed(1) + ' Mo' : '', ((Date.now() - t0) / 1000).toFixed(1) + ' s'); } })().catch(e => { console.error(e); process.exit(1); });
