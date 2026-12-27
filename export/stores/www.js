// Les fichiers web d'un jeu exporté : moteur, lecteur et jeu. Les mêmes pour toutes les plateformes.
'use strict';
const fs = require('fs'), path = require('path');
const { cppScripts } = require('../../compilers/cpp.js');
const { isProjectCs, CS_DATA } = require('../../compilers/csharp.js');
// Les modules du moteur. Ceux qu'ils importent sont ajoutés tout seuls (modules) : un oubli empêcherait le jeu de démarrer
const MODULES = ['sc3d-core.js', 'sc3d-nature.js', 'sc3d-terrain.js', 'sc3d-fx.js', 'sc3d-marks.js', 'sc3d-weather.js', 'sc3d-rock.js', 'sc3d-ocean.js', 'sc3d-fft.js', 'sc3d-nuages.js', 'sc3d-ciel.js', 'sc3d-air.js', 'sc3d-peinture.js', 'sc3d-flore.js', 'sc3d-fleurs.js', 'sc3d-plantes.js', 'sc3d-rivieres.js', 'sc3d-pick.js', 'sc3d-bvh-worker.js', 'sc3d-shadows.js', 'sc3d-free.js', 'sc3d-batch.js', 'sc3d-lod.js', 'sc3d-lod-worker.js', 'meshopt-simplifier.js', 'sc3d-cascades.js', 'sc3d-ktx2.js', 'sc3d-grid.js', 'sc3d-rapier.js', 'sc3d-nav.js', 'sc3d-post.js', 'sc3d-ext.js', 'sc2d.js', 'sc2d-ext.js', 'scui-ext.js', 'maxy-ext.js', 'maxycode.js', 'maxyjs.js', 'maxypy.js', 'rattle.js', 'maxywasm.js', 'maxycs.js', 'maxynet.js'];
const IGNORE = r => /\.(sb3|cpp|hpp|h|cs)$/i.test(r) || /^(types\/|jsconfig\.json$|exports?\/)/.test(r) || /(^|\/)(\.|Thumbs\.db$)/.test(r);

/** La liste, plus tout fichier voisin importé par l'un d'eux. */
function modules(ui) {
  const list = [...MODULES];
  for (const f of list) for (const m of fs.readFileSync(path.join(ui, f), 'utf8').matchAll(/\b(?:from|import)\s*\(?\s*['"]\.\/([\w-]+\.js)['"]/g)) if (!list.includes(m[1])) list.push(m[1]);
  return list;
}

/**
 * ctx : dossiers de MaxyEngine { root, ui, three, pyodide }, et dotnet(nom) → fichier du moteur .NET ; files : { chemin: Buffer } du projet ; game : { name, type, ... }.
 * Les fichiers du jeu sont livrés un par un : c'est l'application (PC ou téléphone) qui les donne au moteur.
 */
function buildWww(ctx, files, game) {
  const out = {}, read = (...p) => fs.readFileSync(path.join(...p));
  const tree = (from, to) => { for (const e of fs.readdirSync(from, { withFileTypes: true })) e.isDirectory() ? tree(path.join(from, e.name), `${to}${e.name}/`) : (out[to + e.name] = read(from, e.name)); };
  for (const d of ['assets', 'lib', 'icons']) tree(path.join(ctx.root, 'engine', d), d + '/');
  out['moteur.html'] = read(ctx.root, 'engine', 'index.html'); out['favicon.svg'] = read(ctx.root, 'engine', 'favicon.svg');
  for (const f of modules(ctx.ui)) out['studio/' + f] = read(ctx.ui, f);
  out['three/build/three.module.min.js'] = read(ctx.three, 'build', 'three.module.min.js');
  tree(path.join(ctx.root, 'vendor', 'three-addons'), 'three/examples/jsm/');
  const proj = Object.fromEntries(Object.entries(files).filter(([r]) => !IGNORE(r)));
  // Scripts C++ : le jeu reçoit seulement le fichier compilé (compilers/cpp.js, addCompiled)
  for (const r of cppScripts(files)) if (!files[r + '.wasm']) throw new Error(`Le script ${r} n'a pas été compilé.`);
  // Scripts C# : une bibliothèque compilée (compilers/csharp.js, addCompiled) et les seules parties de .NET dont elle a besoin
  const cs = proj[CS_DATA];
  if (!cs && Object.keys(files).some(isProjectCs)) throw new Error('Les scripts C# n\'ont pas été compilés.');
  if (cs) for (const f of ['dotnet.js', 'dotnet.native.js', 'dotnet.runtime.js', 'dotnet.native.wasm', ...JSON.parse(cs.toString('utf8')).libs.map(l => l + '.bin')]) out['dotnet/' + f] = read(ctx.dotnet(f));
  // Scripts Python : Python 3 (Pyodide) est livré avec le jeu, seulement s'il en a besoin
  if (Object.keys(proj).some(r => /\.py$/i.test(r))) for (const f of ['pyodide.mjs', 'pyodide.asm.mjs', 'pyodide.asm.wasm', 'python_stdlib.zip', 'pyodide-lock.json']) out['pyodide/' + f] = read(ctx.pyodide, f);
  // Physique Rapier (4 Mo) : seulement si une scène du jeu la demande
  if (Object.entries(proj).some(([r, d]) => /\.(scene|json)$/i.test(r) && /"physics"\s*:\s*"rapier"/.test(d.toString('utf8')))) tree(path.join(ctx.ui, 'rapier'), 'studio/rapier/');
  tree(path.join(ctx.root, 'export', 'www'), '');
  const info = { ...game, natif: true, files: Object.keys(proj) };
  for (const [r, d] of Object.entries(proj)) out['jeux-cache/jeu/' + r] = d;
  delete out['sw.js'];
  out['game.json'] = Buffer.from(JSON.stringify(info, null, 1));
  return out;
}
module.exports = { buildWww, MODULES };
