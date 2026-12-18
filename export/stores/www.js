// Les fichiers web d'un jeu exporté : moteur, lecteur et jeu. Les mêmes pour toutes les plateformes.
'use strict';
const fs = require('fs'), path = require('path');
const { writeZip } = require('./zip');
// Tous les modules du moteur (sc3d-core importe sc3d-nature, maxyjs importe maxynet) : un oubli empêche le jeu de démarrer
const MODULES = ['sc3d-core.js', 'sc3d-nature.js', 'sc3d-rock.js', 'sc3d-ocean.js', 'sc3d-ext.js', 'scui-ext.js', 'maxy-ext.js', 'maxycode.js', 'maxyjs.js', 'maxypy.js', 'maxynet.js'];
const IGNORE = r => /\.sb3$/i.test(r) || /^(types\/|jsconfig\.json$|exports?\/)/.test(r) || /(^|\/)(\.|Thumbs\.db$)/.test(r);

/**
 * ctx : dossiers de MaxyStudio { root, ui, three, pyodide } ; files : { chemin: Buffer } du projet ; game : { name, type, ... }.
 * natif : téléphone (les fichiers du jeu sont livrés un par un et servis par l'application) ; sinon une archive game.maxycode.
 */
function buildWww(ctx, files, game, { natif = false } = {}) {
  const out = {}, read = (...p) => fs.readFileSync(path.join(...p));
  const tree = (from, to) => { for (const e of fs.readdirSync(from, { withFileTypes: true })) e.isDirectory() ? tree(path.join(from, e.name), `${to}${e.name}/`) : (out[to + e.name] = read(from, e.name)); };
  for (const d of ['assets', 'lib', 'icons']) tree(path.join(ctx.root, 'engine', d), d + '/');
  out['moteur.html'] = read(ctx.root, 'engine', 'index.html'); out['favicon.svg'] = read(ctx.root, 'engine', 'favicon.svg');
  for (const f of MODULES) out['studio/' + f] = read(ctx.ui, f);
  out['three/build/three.module.min.js'] = read(ctx.three, 'build', 'three.module.min.js');
  tree(path.join(ctx.root, 'vendor', 'three-addons'), 'three/examples/jsm/');
  const proj = Object.fromEntries(Object.entries(files).filter(([r]) => !IGNORE(r)));
  // Scripts Python : Python 3 (Pyodide) est livré avec le jeu, seulement s'il en a besoin
  if (Object.keys(proj).some(r => /\.py$/i.test(r))) for (const f of ['pyodide.mjs', 'pyodide.asm.mjs', 'pyodide.asm.wasm', 'python_stdlib.zip', 'pyodide-lock.json']) out['pyodide/' + f] = read(ctx.pyodide, f);
  tree(path.join(ctx.root, 'export', 'www'), '');
  const info = { ...game };
  if (natif) { info.natif = true; info.files = Object.keys(proj); for (const [r, d] of Object.entries(proj)) out['jeux-cache/jeu/' + r] = d; delete out['sw.js']; }
  else out['game.maxycode'] = writeZip(proj);
  out['game.json'] = Buffer.from(JSON.stringify(info, null, 1));
  return out;
}
module.exports = { buildWww, MODULES };
