// Outils de MaxyEngine pour les assistants IA : utilisés par le serveur MCP (mcp-server.js)
// Aucune dépendance externe.
'use strict';
const fs = require('fs');
const fsp = fs.promises;
const path = require('path');

const CFG = 'project.maxycode';
const TEXT_EXT = /\.(mc|sc|js|py|rt|cpp|hpp|h|cs|json|scene|prefab|anim|md|txt|maxycode|ts|svg|css|html)$/i;
const JSON_EXT = /\.(json|scene|prefab|anim|maxycode)$/i;
const SHAPES = ['cube', 'sphere', 'cylinder', 'cone', 'capsule', 'plane', 'torus'];
const KINDS_3D = [...SHAPES, 'empty', 'light', 'camera', 'model', 'terrain', 'water', 'tree', 'particles'];
const ARBRES = ['chene', 'erable', 'bouleau', 'cerisier', 'saule', 'pin', 'sapin', 'palmier'];
const TERRAINS = ['hasard', 'plat', 'collines', 'montagnes', 'alpes', 'vallee', 'canyon', 'mesas', 'dunes', 'plage', 'ile', 'grandeile', 'archipel', 'falaises', 'volcan'];
const PARTICLES = ['feu', 'fumee', 'etincelles', 'pluie', 'neige', 'explosion', 'sang', 'magie', 'poussiere'];

// ---------- Fichiers du projet ----------
/** Chemin d'un fichier du projet ; refuse tout ce qui sort du dossier (.., chemins absolus, liens). */
function safe(dir, rel) {
  const root = fs.realpathSync(dir);
  const inside = p => p === root || p.startsWith(root + path.sep);
  const full = path.resolve(root, String(rel || '').replace(/^[/\\]+/, ''));
  if (!inside(full) || full === root) throw new Error('Chemin en dehors du projet refusé.');
  let p = full;
  while (!fs.existsSync(p)) p = path.dirname(p);
  if (!inside(fs.realpathSync(p))) throw new Error('Chemin en dehors du projet refusé.');
  return full;
}
function listFiles(dir, base = '') {
  const out = [];
  for (const e of fs.readdirSync(path.join(dir, base), { withFileTypes: true })) {
    if (e.name.startsWith('.') || e.name === 'node_modules') continue;
    const rel = base ? `${base}/${e.name}` : e.name;
    if (e.isDirectory()) out.push(...listFiles(dir, rel)); else out.push(rel);
  }
  return out;
}
const readJson = file => JSON.parse(fs.readFileSync(file, 'utf8'));
const newId = () => Math.random().toString(36).slice(2, 10);
function projectInfo(dir) {
  const cfg = readJson(path.join(dir, CFG));
  return { cfg, type: cfg.type === '3d' || cfg.type === 'app' ? cfg.type : '2d', main: cfg.mainScene || 'scenes/Main.scene' };
}
function scenePath(dir, scene) {
  if (!scene) return projectInfo(dir).main;
  const s = String(scene);
  if (s.endsWith('.scene')) return s;
  return `scenes/${s}.scene`;
}
function loadScene(dir, scene) {
  const rel = scenePath(dir, scene);
  const full = safe(dir, rel);
  if (!fs.existsSync(full)) throw new Error(`Scène introuvable : ${rel}`);
  return { rel, full, data: readJson(full) };
}
function saveScene(s) { fs.writeFileSync(s.full, JSON.stringify(s.data, null, 2)); }
// Ne jamais tronquer un fichier en place. Le nouveau contenu doit être complet avant le remplacement.
function replaceFile(full, data) {
  const tmp = path.join(path.dirname(full), '.maxy-' + newId() + '.tmp');
  const fd = fs.openSync(tmp, 'wx');
  try {
    try { fs.writeFileSync(fd, data); } finally { fs.closeSync(fd); }
    fs.renameSync(tmp, full);
  } finally { fs.rmSync(tmp, { force: true }); }
}
function findObject(sc, name) {
  const list = sc.data.objects || [];
  const o = list.find(x => x.name === name) || list.find(x => x.name.toLowerCase() === String(name).toLowerCase());
  if (!o) throw new Error(`Objet « ${name} » introuvable dans ${sc.rel}. Objets : ${list.map(x => x.name).join(', ') || 'aucun'}.`);
  return o;
}
function uniqueName(sc, name) {
  const used = new Set((sc.data.objects || []).map(o => o.name.toLowerCase()));
  if (!used.has(name.toLowerCase())) return name;
  for (let i = 2; ; i++) if (!used.has(`${name} (${i})`.toLowerCase())) return `${name} (${i})`;
}
/** Fusion profonde (les tableaux sont remplacés). */
function merge(into, from) {
  for (const [k, v] of Object.entries(from || {})) {
    if (v && typeof v === 'object' && !Array.isArray(v) && into[k] && typeof into[k] === 'object' && !Array.isArray(into[k])) merge(into[k], v);
    else into[k] = v;
  }
  return into;
}
function object3D(kind, name) {
  const o = { id: newId(), name, kind, parent: null, active: true, position: [0, 0, 0], rotation: [0, 0, 0], scale: [1, 1, 1], script: '', collider: !['light', 'camera', 'empty', 'particles', 'water'].includes(kind), rigidbody: { enabled: false, gravity: 1, bounce: 0 } };
  if (SHAPES.includes(kind)) o.mesh = { color: '#c9ccd4', texture: '', opacity: 1, metalness: 0, roughness: 0.75, castShadow: true, receiveShadow: true };
  if (kind === 'model') o.model = '';
  if (kind === 'light') o.light = { type: 'point', color: '#ffffff', intensity: 2, range: 12 };
  if (kind === 'camera') o.camera = { fov: 60, main: false };
  if (kind === 'plane') o.scale = [10, 1, 10];
  if (kind === 'terrain') o.terrain = { gen: 2, rel: 3, preset: 'hasard', seed: 1 + Math.floor(Math.random() * 99998), size: 160, res: 192, height: 18, erosion: 0.5, horizon: true, colors: { sand: '#d9b98a', grass: '#5f7f3c', rock: '#857c70', snow: '#f2f4f7' }, levels: { sand: 0.4, snow: 24 }, data: '' };
  if (kind === 'particles') o.particles = { preset: 'feu' };
  if (kind === 'water') o.water = { size: 300, detail: 'ultra', waves: true, height: 0.15, length: 16, speed: 1, direction: 0, choppiness: 0.3, ripples: 1, deep: '#06324f', shallow: '#1b8a8f', foam: true, opacity: 0.95, floating: true, splashes: true, startSplash: true, reactive: true, horizon: true, reflections: true };
  if (kind === 'tree') o.tree = { species: 'chene', seed: 1 + Math.floor(Math.random() * 9998), height: 9 };
  return o;
}
async function ensureJsTypes(dir, rootDir) {
  // Le fichier est un module ES du rendu : on l'évalue comme texte (marche aussi depuis l'archive app.asar)
  const src = fs.readFileSync(path.join(rootDir, 'renderer', 'maxyjs-types.js'), 'utf8').replace(/^export (const|function) /gm, '$1 ');
  const types = new Function(`${src}
return { MAXY_DTS, JSCONFIG, jsTemplate, pyTemplate };`)();
  const dts = path.join(dir, 'types', 'maxy.d.ts');
  fs.mkdirSync(path.dirname(dts), { recursive: true });
  if (!fs.existsSync(dts) || fs.readFileSync(dts, 'utf8') !== types.MAXY_DTS) fs.writeFileSync(dts, types.MAXY_DTS);
  const jc = path.join(dir, 'jsconfig.json');
  if (!fs.existsSync(jc)) fs.writeFileSync(jc, types.JSCONFIG);
  return types;
}

// ---------- Scripts Rattle ----------
let RT = null;
function rattle(rootDir) {
  if (!RT) RT = new Function(fs.readFileSync(path.join(rootDir, 'renderer', 'rattle.js'), 'utf8').replace(/^export (const|function|class) /gm, '$1 ') + '\nreturn { compileRattle, rtTemplate, rattleApi };')();
  return RT;
}
/** Résultat de la vérification, écrit pour qu'une IA puisse corriger toute seule. */
function rattleReport(rootDir, rel, src) {
  const c = rattle(rootDir).compileRattle(src, rel), lines = String(src).split(/\r?\n/);
  const show = e => `${rel}:${e.line}:${e.col || 1} : ${e.message}\n    ${(lines[e.line - 1] || '').trim()}`;
  return [c.errors.length ? `${c.errors.length} erreur${c.errors.length > 1 ? 's' : ''} à corriger (le script ne se lancera pas) :\n${c.errors.map(show).join('\n')}` : 'Vérification Rattle : aucune erreur.', c.warnings.length ? `À savoir :\n${c.warnings.map(show).join('\n')}` : ''].filter(Boolean).join('\n');
}

// ---------- Scripts C++ et C# ----------
const COMPILERS = {};
const compiledLang = rel => { const m = /\.(cpp|cs)$/i.exec(rel || ''); return m ? m[1].toLowerCase() : null; };
function compiler(ctx, k) {
  if (COMPILERS[k]) return COMPILERS[k];
  const m = require(path.join(ctx.rootDir, 'compilers', k === 'cs' ? 'csharp.js' : 'cpp.js')), o = { tools: path.join(ctx.dataDir, 'outils'), cache: path.join(ctx.dataDir, 'cache-' + k) };
  return COMPILERS[k] = Object.assign(k === 'cs' ? new m.CsharpCompiler(o) : new m.CppCompiler(o), { template: k === 'cs' ? m.csTemplate : m.cppTemplate });
}
async function compiledReport(ctx, dir, rel, source) {
  const k = compiledLang(rel), label = k === 'cs' ? 'C#' : 'C++', r = await compiler(ctx, k).check(dir, rel, source);
  if (!r) return `Vérification ${label} impossible : le compilateur n'est pas installé. Dans MaxyEngine, l'utilisateur doit créer un script ${label} et accepter le téléchargement de ${k === 'cs' ? 47 : 27} Mo.`;
  const show = e => `${e.file}:${e.line}:${e.col} : ${e.message}`;
  return [r.errors.length ? `${r.errors.length} erreur${r.errors.length > 1 ? 's' : ''} à corriger (le script ne se lancera pas) :\n${r.errors.map(show).join('\n')}` : `Vérification ${label} : aucune erreur.`,
    k === 'cs' && !r.errors.length && !r.script ? 'Ce fichier n\'a aucune classe qui hérite de Script : il peut aider les autres scripts, mais pas être attaché à un objet.' : '', r.warnings.length ? `À savoir :\n${r.warnings.map(show).join('\n')}` : ''].filter(Boolean).join('\n');
}

// ---------- Bibliothèque d'assets (Kenney et Quaternius, CC0) ----------
let libCache = null;
function libIndex(libDir) {
  if (!libCache) libCache = readJson(path.join(libDir, 'library.json'));
  return libCache;
}
/** Élément d'un pack installé : « packs/<id>/<type>/<nom> ». Une matière est un dossier d'images, le reste un seul fichier. */
async function importPackFile(dir, file, packPath) {
  const src = packPath && packPath(file);
  if (!src || !fs.existsSync(src) || !/^packs\/[^/]+\/(matieres|ciels|modeles|sons|images)\//.test(file)) throw new Error('Élément introuvable : son pack n\'est pas installé.');
  const rel = 'assets/' + file.split('/').slice(2).join('/');
  const copy = async (from, to) => { const dest = safe(dir, to); if (fs.existsSync(dest)) return; await fsp.mkdir(path.dirname(dest), { recursive: true }); await fsp.copyFile(from, dest); };
  if (fs.statSync(src).isDirectory()) { for (const f of await fsp.readdir(src)) if (/\.(jpg|png)$/i.test(f)) await copy(path.join(src, f), `${rel}/${f}`); } else await copy(src, rel);
  return rel;
}
/** Réglages « mesh » d'une matière importée dans le projet (dossier rel). */
const materialPatch = (item, rel) => ({ ...Object.fromEntries(Object.entries(item.maps || {}).map(([k, f]) => [k, `${rel}/${f}`])), tile: item.tile || 1 });

/** Copie un élément de la bibliothèque dans le projet (assets/bibliotheque/...), avec ses textures. */
async function importLibraryFile(libDir, dir, file, packPath) {
  if (file.startsWith('packs/')) return importPackFile(dir, file, packPath);
  const src = path.resolve(libDir, file);
  if (!src.startsWith(path.resolve(libDir) + path.sep) || !fs.existsSync(src) || !/^(modeles|sons|images)\//.test(file)) throw new Error('Élément introuvable dans la bibliothèque.');
  const rel = 'assets/bibliotheque/' + file;
  const copy = async (from, to) => {
    const dest = safe(dir, to);
    if (fs.existsSync(dest)) return;
    await fsp.mkdir(path.dirname(dest), { recursive: true });
    await fsp.copyFile(from, dest);
  };
  await copy(src, rel);
  if (file.startsWith('modeles/')) {
    const packDir = path.dirname(src), relDir = path.posix.dirname(rel);
    const tex = path.join(packDir, 'Textures');
    if (fs.existsSync(tex)) for (const t of await fsp.readdir(tex)) await copy(path.join(tex, t), `${relDir}/Textures/${t}`);
    if (/\.gltf$/i.test(file)) {
      const gltf = JSON.parse(await fsp.readFile(src, 'utf8'));
      for (const b of [...(gltf.buffers || []), ...(gltf.images || [])]) {
        if (b.uri && !/^data:/.test(b.uri) && !b.uri.includes('..')) { const from = path.join(packDir, decodeURIComponent(b.uri)); if (fs.existsSync(from)) await copy(from, `${relDir}/${decodeURIComponent(b.uri)}`); }
      }
    }
    for (const t of await fsp.readdir(packDir)) if (/\.(png|jpg)$/i.test(t)) await copy(path.join(packDir, t), `${relDir}/${t}`);
  }
  return rel;
}

// ---------- Définition des outils ----------
const P = { project: { type: 'string', description: 'Dossier du projet. Facultatif : par défaut, le projet ouvert dans MaxyEngine.' } };
const SC = { scene: { type: 'string', description: 'Scène (nom comme "Main" ou chemin scenes/Main.scene). Par défaut : la scène de départ.' } };
const obj = (properties, required = []) => ({ type: 'object', properties, required, additionalProperties: false });
const TOOLS = [
  { name: 'maxyengine_status', description: 'Projets ouverts dans MaxyEngine et projets récents. À appeler en premier.', schema: obj({}) },
  { name: 'get_guide', description: "Guide complet de MaxyEngine : syntaxe MaxyCode (blocs Scratch en texte), API JavaScript (classe Maxy.Script), langage Rattle et toutes ses fonctions, blocs 3D, interface, animation, scènes. À lire avant d'écrire un script.", schema: obj({ type: { type: 'string', enum: ['2d', '3d', 'app'], description: 'Type de projet (par défaut celui du projet).' } }) },
  { name: 'get_project', description: 'Résumé du projet : nom, type (2d, 3d, app), scènes avec leurs objets (nom, type, script), interface, fichiers.', schema: obj({ ...P }) },
  { name: 'list_files', description: "Liste les fichiers du projet (ou d'un dossier).", schema: obj({ ...P, folder: { type: 'string', description: 'Dossier relatif, par exemple scripts' } }) },
  { name: 'read_file', description: 'Lit un fichier texte du projet : script .mc (MaxyCode), .js (JavaScript), .rt (Rattle), .cpp (C++), .cs (C#) ou .py (Python 3, paquet maxycode : from maxycode import Script, maxy), scène .scene (JSON), prefab, clip .anim.', schema: obj({ ...P, path: { type: 'string', description: 'Chemin relatif, par exemple scripts/Joueur.mc' } }, ['path']) },
  { name: 'write_file', description: 'Crée ou remplace un fichier texte du projet (MaxyEngine recharge tout seul). Les fichiers JSON (.scene, .json, .anim, .prefab) sont vérifiés avant écriture. Pour un script, préfère create_script ; pour les objets, add_object et update_object.', schema: obj({ ...P, path: { type: 'string' }, content: { type: 'string' } }, ['path', 'content']), eager: true },
  { name: 'create_script', description: "Crée un script et l'attache à un objet (ou à la Scène). Langage maxycode (fichier .mc, blocs en texte), javascript (fichier .js : export default class extends Maxy.Script { start() {} update(dt) {} }) rattle (fichier .rt, proche de Rust : types et contrats vérifiés, les erreurs sont renvoyées aussitôt avec leur ligne ; recommandé pour une IA), cpp (fichier .cpp, C++20 compilé, utile pour les calculs lourds sur des nombres à virgule : #include <maxy.hpp>, classe qui hérite de maxy::Script avec start(), update(float dt), on_collision(Object autre), on_message(Text message), on_click(), puis MAXY_SCRIPT(NomDeLaClasse) à la fin ; les fautes sont renvoyées avec leur ligne), csharp (fichier .cs dans scripts/ : using Maxy; public class Joueur : Script avec public override void Start(), Update(float dt), OnCollision(GameObject autre), OnMessage(string message), OnClick() ; Me.X, Me.Move(x, y, z), Axis(\"horizontal\"), Vars[\"score\"] += 1 ; les fautes sont renvoyées avec leur ligne) ou python (fichier .py, Python 3 : from maxycode import Script, maxy, vars ; class Joueur(Script) avec start(self), update(self, dt), on_click(self), on_message(self, msg, data) ; self.x, self.move_forward(), maxy.key('d'), maxy.axis('horizontal'), vars['score']).", schema: obj({ ...P, ...SC, replace: { type: 'boolean', default: false, description: 'Remplacer explicitement un script existant. Par défaut, la création refuse tout écrasement.' }, name: { type: 'string', description: 'Nom du script, par exemple Joueur' }, language: { type: 'string', enum: ['maxycode', 'javascript', 'python', 'rattle', 'cpp', 'csharp'] }, code: { type: 'string', description: 'Contenu du script (facultatif : un modèle est écrit sinon).' }, attach_to: { type: 'string', description: "Nom de l'objet qui exécute le script, ou \"stage\" pour la Scène. Facultatif." } }, ['name', 'language']), eager: true },
  { name: 'check_script', description: "Vérifie un script Rattle (.rt), C++ (.cpp) ou C# (.cs) sans lancer le jeu : erreurs de type et de syntaxe avec leur ligne, contrats non contrôlés. À refaire après chaque modification jusqu'à zéro erreur.", schema: obj({ ...P, path: { type: 'string', description: 'Par exemple scripts/Joueur.rt' } }, ['path']) },
  { name: 'add_object', description: `Ajoute un objet à une scène. 2D : kind "sprite" (x, y en pixels, scène de 480 x 360 centrée en 0,0), "tilemap" (carte de tuiles : sol, murs, plateformes) ou "light2d" (lumière 2D qui fait des ombres ; allume les lumières 2D de la scène). 3D : kind parmi ${KINDS_3D.join(', ')} (position [x, y, z]). Pour un modèle 3D, donne model (chemin d'un .glb du projet, voir import_library_asset). Pour des particules, preset parmi ${PARTICLES.join(', ')}. Pour un terrain, preset parmi ${TERRAINS.join(', ')} ; seed change tout le relief, height et size sont en mètres. Pour water, size en mètres fait un lac (sans size : une mer jusqu'à l'horizon) et height est la hauteur des vagues (0 : eau calme). Pour tree, preset parmi ${ARBRES.join(', ')} et height en mètres.`, schema: obj({ ...P, ...SC, kind: { type: 'string' }, name: { type: 'string' }, x: { type: 'number' }, y: { type: 'number' }, position: { type: 'array', items: { type: 'number' }, description: '3D : [x, y, z]' }, costume: { type: 'string', description: "2D : image du projet (sinon le lutin par défaut)" }, model: { type: 'string' }, preset: { type: 'string' }, seed: { type: 'number', description: 'Terrain : graine du relief' }, forest: { type: 'number', description: 'Terrain : forêts automatiques, 0 à 1 (0.6 conseillé)' }, color: { type: 'string', description: '3D : couleur #rrggbb' }, physics: { type: 'boolean', description: '3D : active la physique (gravité, collisions)' } }, ['kind', 'name']) },
  { name: 'update_object', description: "Modifie un objet d'une scène : les champs donnés sont fusionnés (par exemple {\"position\": [0, 2, 0]}, {\"mesh\": {\"color\": \"#ff0000\"}}, {\"x\": 100, \"size\": 50}, {\"rigidbody\": {\"enabled\": true}}). Lis d'abord la scène pour connaître les champs.", schema: obj({ ...P, ...SC, name: { type: 'string' }, changes: { type: 'object', description: 'Champs à modifier' } }, ['name', 'changes']) },
  { name: 'remove_object', description: "Supprime un objet d'une scène (et ses enfants en 3D).", schema: obj({ ...P, ...SC, name: { type: 'string' } }, ['name']) },
  { name: 'create_scene', description: 'Crée une nouvelle scène (un niveau). En jeu, le bloc go to scene [Nom] (MaxyCode) ou Maxy.goToScene("Nom") (JavaScript) y mène.', schema: obj({ ...P, name: { type: 'string' } }, ['name']) },
  { name: 'search_library', description: "Cherche dans la bibliothèque d'assets gratuits (Kenney et personnages humains animés de Quaternius, CC0) et dans les packs installés par l'utilisateur (Poly Haven, ambientCG) : modèles 3D, matières réalistes, ciels photographiques, sons, images. Renvoie les fichiers à passer à import_library_asset.", schema: obj({ query: { type: 'string', description: 'Mots en anglais ou en français (car, tree, coin…)' }, type: { type: 'string', enum: ['modele', 'matiere', 'ciel', 'son', 'image', 'texture'] }, limit: { type: 'number' } }, ['query']) },
  { name: 'import_library_asset', description: 'Copie un asset de la bibliothèque dans le projet (avec ses textures) et renvoie son chemin, à utiliser dans add_object (model ou costume) ou un script.', schema: obj({ ...P, file: { type: 'string', description: 'Champ file renvoyé par search_library' } }, ['file']) },
  { name: 'search_models', description: "Cherche des modèles 3D sur internet : Poly Haven (CC0, très réaliste, sans clé), Sketchfab et Poly Pizza (la personne met sa clé dans l'onglet MCP de MaxyEngine). Mots en anglais. Sans query : liste les services prêts, et ceux qui créent des modèles par IA (Meshy, Tripo, Rodin, Hunyuan, Atlas).", schema: obj({ service: { type: 'string', enum: ['polyhaven', 'sketchfab', 'polypizza'] }, query: { type: 'string' } }) },
  { name: 'import_model', description: "Télécharge un modèle trouvé par search_models dans le projet ouvert et le pose sur le sol de la scène ouverte. size : plus grande dimension en mètres (0 : taille d'origine, déjà juste chez Poly Haven).", schema: obj({ service: { type: 'string', enum: ['polyhaven', 'sketchfab', 'polypizza'] }, id: { type: 'string' }, name: { type: 'string' }, size: { type: 'number' }, position: { type: 'array', items: { type: 'number' }, description: '[x, hauteur du sol, z]' }, add_to_scene: { type: 'boolean', description: 'true par défaut (projet 3D)' } }, ['service', 'id']) },
  { name: 'generate_3d', description: "Crée un modèle 3D par IA (texte ou image du projet) et le pose dans la scène. PAYANT : utilise les crédits de la personne chez le service. Seulement si elle le demande, un objet à la fois, et jamais une deuxième fois pour le même objet sans son accord. Un seul objet par création (atlas : un lieu entier). Renvoie un numéro à suivre avec task_status, 1 à 5 minutes.", schema: obj({ service: { type: 'string', enum: ['meshy', 'tripo', 'rodin', 'hunyuan', 'atlas'] }, prompt: { type: 'string' }, image: { type: 'string', description: "Image du projet, par exemple assets/robot.png. Remplace le texte." }, name: { type: 'string' }, size: { type: 'number', description: 'Plus grande dimension en mètres (1.5 par défaut)' }, position: { type: 'array', items: { type: 'number' }, description: '[x, hauteur du sol, z]' }, texture: { type: 'boolean' }, triangles: { type: 'number' }, add_to_scene: { type: 'boolean' } }, ['service']) },
  { name: 'task_status', description: "État d'un import ou d'une création 3D : encours (avec le pourcentage), fini (fichier et nom de l'objet posé), erreur. Attend jusqu'à 25 secondes.", schema: obj({ id: { type: 'string' } }, ['id']) },
  { name: 'paint_terrain', description: "Peint le terrain de la scène ouverte, comme à la main : relief, sols, plantes. fill remplit d'abord tout le sol. Chaque trait : brush, points [[x, z], …] en mètres depuis le centre du terrain (un point : une touche ; plusieurs : un chemin), radius. Pinceaux de relief : raise, lower, smooth, flatten (height : hauteur voulue), montagne, canyon, dune. Sols : herbe, sable, terre, desert, roche, gravier, neige, canyon avec soil true, hautes (herbes hautes), fleurs, auto (gomme). Plantes : chene, erable, bouleau, cerisier, saule, pin, sapin, palmier, buisson, fougere, cactus, rocher. Fleurs une par une (spacing 0.6) : marguerite, coquelicot, bleuet, boutondor, lavande, tulipe, tournesol, jonquille, rose, digitale, pissenlit, trefle (spacing : distance entre deux, size : 1 par défaut), gomme.", schema: obj({ terrain: { type: 'string', description: "Nom du terrain. Par défaut : le premier." }, fill: { type: 'string', enum: ['herbe', 'sable', 'terre', 'desert', 'canyon', 'roche', 'gravier', 'neige', 'auto'] }, strokes: { type: 'array', items: { type: 'object', properties: { brush: { type: 'string' }, points: { type: 'array', items: { type: 'array', items: { type: 'number' } } }, radius: { type: 'number' }, strength: { type: 'number' }, spacing: { type: 'number' }, size: { type: 'number' }, height: { type: 'number' }, soil: { type: 'boolean' } }, required: ['brush', 'points'] } } }) },
  { name: 'kroma2d', description: "Kroma2D Studio, le logiciel de dessin, d'animation et d'effets 2D intégré à MaxyEngine. action list : ses outils et leurs paramètres. action call : lance un outil (tool, args) dans l'onglet Kroma2D. action send : met le dessin ouvert dans la scène, to sprite (lutin avec toute son animation et son script), costume (object : le lutin), tileset (carte de tuiles, tile_size en pixels) ou texture (object : l'objet 3D, avec son relief). Les fichiers qu'il enregistre arrivent dans les assets du projet, avec leur source .k2d dans assets/kroma2d.", schema: obj({ action: { type: 'string', enum: ['list', 'call', 'send'] }, tool: { type: 'string' }, args: { type: 'object' }, to: { type: 'string', enum: ['sprite', 'costume', 'tileset', 'texture'] }, object: { type: 'string' }, name: { type: 'string' }, tile_size: { type: 'number' } }, ['action']) },
  { name: 'create_sound', description: "Crée un bruitage réaliste calculé sur l'ordinateur (gratuit, sans internet) et l'enregistre en WAV dans assets/sons. sound parmi : explosion, explosionLoin, pistolet, fusil, rafale, rechargement, epee, lames, fleche, whoosh, coupPoing, chocBois, chocMetal, chocPierre, verreBrise, caisse, plouf, eboulement, pasHerbe, pasGravier, pasSable, pasNeige, pasBoue, pasEau, pasBois, pasPierre, pasMetal, course, pluie, tonnerre, vent, mer, riviere, feu, oiseaux, grillons, moteurVoiture, moteurDemarre, avionHelice, reacteur, helicoptere, porteGrince, porteClaque, interrupteur, alarme, uiClic, uiValide, uiErreur, uiAlerte, piece, niveauGagne, sort, teleport, laser, bouclier, bonus, rugissement, coeur, fantome. takes : plusieurs prises différentes du même son, à tirer au hasard en jeu (pas, tirs, chocs). Les ambiances et les moteurs sont des boucles sans coupure.", schema: obj({ sound: { type: 'string' }, name: { type: 'string' }, takes: { type: 'number', description: '1 par défaut, 8 au plus' }, size: { type: 'number', description: 'Taille de la source, 0.4 à 2.5 (1 : normale)' }, hardness: { type: 'number', description: '0 à 1' }, brightness: { type: 'number', description: '0 à 1' }, force: { type: 'number', description: '0 à 1' }, distance: { type: 'number', description: '0 (tout près) à 1 (loin)' }, pitch: { type: 'number', description: 'Demi-tons, -12 à 12' }, length: { type: 'number', description: 'Durée, 0.4 à 3 fois la normale' }, place: { type: 'string', enum: ['sec', 'piece', 'salle', 'grotte', 'cathedrale', 'dehors', 'ville'], description: 'Écho du lieu' }, object: { type: 'string', description: 'Lutin 2D qui reçoit le son' } }, ['sound']) },
  { name: 'compose_music', description: "Compose une musique de jeu (gratuit, sans internet) et l'enregistre en WAV, en boucle parfaite, dans assets/sons, avec sa partition .maxysong modifiable dans le Studio son. style parmi : aventure, epique, action, boss, mystere, horreur, calme, village, tristesse, victoire, menu, electro, synthwave, lofi, rock, jazz, oriental, afrique, japon, espace, retro.", schema: obj({ style: { type: 'string' }, name: { type: 'string' }, bars: { type: 'number', description: 'Mesures : 4, 8, 16, 24 ou 32' }, intensity: { type: 'number', description: '0 à 1' }, tempo: { type: 'number' }, seed: { type: 'number' }, object: { type: 'string', description: 'Lutin 2D qui reçoit la musique' } }, ['style']) },
  { name: 'run_game', description: 'Lance le jeu dans MaxyEngine (le projet doit y être ouvert), attend quelques secondes et renvoie la console (erreurs de compilation comprises, avec fichier et ligne).', schema: obj({ seconds: { type: 'number', description: '2 par défaut, 10 au plus' } }) },
  { name: 'stop_game', description: 'Arrête le jeu dans MaxyEngine.', schema: obj({}) },
  { name: 'get_console', description: 'Dernières lignes de la console de MaxyEngine.', schema: obj({ limit: { type: 'number', description: '50 par défaut' } }) },
  { name: 'screenshot', description: "Capture d'écran de la vue Jeu (ou Scène si le jeu est arrêté) pour voir le résultat.", schema: obj({}) }
];

/**
 * Exécute un outil. ctx : { rootDir, libDir, project(given) -> dossier, bridge(method, params) -> résultat, status() }.
 * Renvoie { text } ou { image: { data, mimeType }, text }.
 */
/** L'état d'un import ou d'une création 3D, en clair pour l'assistant. */
function tacheTexte(t) {
  if (t.etat === 'erreur' || t.etat === 'annule') throw new Error(t.erreur || 'Annulé.');
  if (t.etat !== 'fini') return { id: t.id, etat: 'encours', pourcent: t.pct, suite: 'Appelle task_status avec cet id.' };
  return { id: t.id, etat: 'fini', fichier: t.rel, ...(t.objet ? { objet: t.objet } : {}), ...(t.credit ? { credit_a_afficher: t.credit } : {}), ...(t.credits !== undefined ? { credits_utilises: t.credits } : {}) };
}
const TOUCHE_SCENE = new Set(['get_project', 'read_file', 'write_file', 'create_script', 'add_object', 'update_object', 'remove_object', 'create_scene']);
async function callTool(ctx, name, a = {}) {
  if (TOUCHE_SCENE.has(name) && ctx.enregistre) await ctx.enregistre();
  const J = v => ({ text: typeof v === 'string' ? v : JSON.stringify(v, null, 2) });
  switch (name) {
    case 'maxyengine_status': case 'maxystudio_status': return J(await ctx.status());
    case 'get_guide': {
      let type = a.type;
      if (!type) { try { type = projectInfo(await ctx.project()).type; } catch { type = '2d'; } }
      return J(require(path.join(ctx.rootDir, 'templates.js')).guide(type));
    }
    case 'get_project': {
      const dir = await ctx.project(a.project);
      const { cfg, type, main } = projectInfo(dir);
      const files = listFiles(dir);
      const scenes = files.filter(f => f.endsWith('.scene')).map(rel => {
        try {
          const sc = readJson(path.join(dir, rel));
          return { path: rel, start: rel === main, stageScript: sc.worldScript || (sc.stage && sc.stage.script) || '', objects: (sc.objects || []).map(o => ({ name: o.name, kind: o.kind, script: o.script || '', ...(o.parent ? { parent: (sc.objects.find(p => p.id === o.parent) || {}).name } : {}) })), ui: (sc.ui || []).map(e => ({ name: e.name, type: e.type })) };
        } catch (e) { return { path: rel, error: e.message }; }
      });
      return J({ dir, name: cfg.name, type, scenes, files });
    }
    case 'list_files': {
      const dir = await ctx.project(a.project);
      const all = listFiles(dir);
      const f = String(a.folder || '').replace(/^\/+|\/+$/g, '');
      return J(f ? all.filter(x => x.startsWith(f + '/')) : all);
    }
    case 'read_file': {
      const dir = await ctx.project(a.project);
      const full = safe(dir, a.path);
      if (!TEXT_EXT.test(full)) throw new Error('Seuls les fichiers texte se lisent ici (scripts, scènes, JSON…).');
      if (!fs.existsSync(full)) throw new Error(`Fichier introuvable : ${a.path}`);
      return J(fs.readFileSync(full, 'utf8'));
    }
    case 'write_file': {
      const dir = await ctx.project(a.project);
      const rel = String(a.path || '');
      if (!TEXT_EXT.test(rel)) throw new Error("Seuls les fichiers texte s'écrivent ici (.mc, .js, .scene, .json…).");
      const content = String(a.content ?? '');
      if (JSON_EXT.test(rel)) { try { JSON.parse(content); } catch (e) { throw new Error(`JSON invalide, rien n'a été écrit : ${e.message}`); } }
      const full = safe(dir, rel);
      if (ctx.before) ctx.before(dir, rel);
      fs.mkdirSync(path.dirname(full), { recursive: true });
      fs.writeFileSync(full, content, 'utf8');
      return J(`Écrit : ${rel} (${Buffer.byteLength(content)} octets). MaxyEngine l'a rechargé.${/\.rt$/i.test(rel) ? '\n' + rattleReport(ctx.rootDir, rel, content) : compiledLang(rel) ? '\n' + await compiledReport(ctx, dir, rel) : ''}`);
    }
    case 'check_script': {
      const dir = await ctx.project(a.project), full = safe(dir, a.path);
      if (compiledLang(full)) { if (!fs.existsSync(full)) throw new Error(`Fichier introuvable : ${a.path}`); return J(await compiledReport(ctx, dir, String(a.path).replace(/\\/g, '/'))); }
      if (!/\.rt$/i.test(full)) throw new Error('check_script vérifie les scripts Rattle (.rt), C++ (.cpp) et C# (.cs). Pour les autres langages, lance run_game et lis la console.');
      if (!fs.existsSync(full)) throw new Error(`Fichier introuvable : ${a.path}`);
      return J(rattleReport(ctx.rootDir, a.path, fs.readFileSync(full, 'utf8')));
    }
    case 'create_script': {
      const dir = await ctx.project(a.project);
      const { type } = projectInfo(dir);
      const js = a.language === 'javascript', py = a.language === 'python', rt = a.language === 'rattle', cc = a.language === 'cpp' ? 'cpp' : a.language === 'csharp' ? 'cs' : null;
      const base = typeof a.name === 'string' && a.name.trim().replace(/\.(mc|sc|js|py|rt|cpp|cs)$/i, '').trim();
      if (!base || /[<>:"/\\|?*\x00-\x1f]|\.$/.test(base) || /^(con|prn|aux|nul|com[1-9]|lpt[1-9])(\.|$)/i.test(base)) throw new Error('Nom de script invalide. Donne un nom de fichier simple, sans dossier.');
      const rel = `scripts/${base}.${js ? 'js' : py ? 'py' : rt ? 'rt' : cc || 'mc'}`;
      const full = safe(dir, rel), exists = fs.existsSync(full);
      const duplicate = () => new Error(`Le script ${rel} existe déjà. Pour le remplacer, indique replace: true.`);
      if (exists && a.replace !== true) throw duplicate();
      const sc = a.attach_to ? loadScene(dir, a.scene) : null;
      let attached = '';
      if (sc) {
        if (/^(stage|scène|scene|world|monde)$/i.test(a.attach_to)) {
          if (type === '3d') sc.data.worldScript = rel; else { sc.data.stage = sc.data.stage || { backdrops: [], script: '' }; sc.data.stage.script = rel; }
          attached = ' Attaché à la Scène.';
        } else { findObject(sc, a.attach_to).script = rel; attached = ` Attaché à « ${a.attach_to} » dans ${sc.rel}.`; }
      }
      const previous = exists ? fs.readFileSync(full) : null, sceneBefore = sc && fs.readFileSync(sc.full);
      let code = a.code;
      if (js) { const t = await ensureJsTypes(dir, ctx.rootDir); if (!code) code = t.jsTemplate(type, base); }
      else if (py) { if (!code) code = (await ensureJsTypes(dir, ctx.rootDir)).pyTemplate(type, base); }
      else if (rt) { if (!code) code = rattle(ctx.rootDir).rtTemplate(type, base); }
      else if (cc) { if (!code) code = compiler(ctx, cc).template(type, base); }
      else if (!code) code = 'when app run\n';
      const report = rt ? rattleReport(ctx.rootDir, rel, code) : cc ? await compiledReport(ctx, dir, rel, code) : '';
      // Une autre demande a pu modifier le projet pendant la vérification.
      if ((sc && !sceneBefore.equals(fs.readFileSync(sc.full))) || (exists && !previous.equals(fs.readFileSync(full)))) throw new Error('Le projet a changé pendant la création du script. Réessaie.');
      if (ctx.before) { ctx.before(dir, rel); if (sc) ctx.before(dir, sc.rel); }
      fs.mkdirSync(path.dirname(full), { recursive: true });
      if (exists) replaceFile(full, code);
      else {
        let fd;
        try { fd = fs.openSync(full, 'wx'); } catch (e) { if (e.code === 'EEXIST') throw duplicate(); throw e; }
        try { try { fs.writeFileSync(fd, code); } finally { fs.closeSync(fd); } }
        catch (e) { fs.unlinkSync(full); throw e; }
      }
      if (sc) {
        try { replaceFile(sc.full, JSON.stringify(sc.data, null, 2)); }
        catch (e) { if (exists) replaceFile(full, previous); else fs.unlinkSync(full); throw e; }
      }
      return J(`Script créé : ${rel}.${attached}${report ? '\n' + report : ''}`);
    }
    case 'add_object': {
      const dir = await ctx.project(a.project);
      const { type } = projectInfo(dir);
      const sc = loadScene(dir, a.scene);
      if (ctx.before) ctx.before(dir, sc.rel);
      sc.data.objects = sc.data.objects || [];
      const name = uniqueName(sc, String(a.name || a.kind));
      let o;
      if (type === '3d') {
        const kind = String(a.kind || 'cube').toLowerCase();
        if (!KINDS_3D.includes(kind)) throw new Error(`Type d'objet 3D inconnu : ${kind}. Types : ${KINDS_3D.join(', ')}.`);
        o = object3D(kind, name);
        if (Array.isArray(a.position) && a.position.length === 3) o.position = a.position.map(Number);
        if (a.model) o.model = String(a.model);
        if (a.color && o.mesh) o.mesh.color = String(a.color);
        if (kind === 'particles' && a.preset) o.particles = { preset: PARTICLES.includes(a.preset) ? a.preset : 'feu' };
        if (kind === 'terrain' || kind === 'water') {      // comme dans l'éditeur : un terrain va avec un vrai ciel, allumé une seule fois
          const e = sc.data.environment = sc.data.environment || {}; if (!e.hdri && !(e.nature && (e.nature.realistic || e.nature.choisi))) e.nature = { ...(e.nature || {}), realistic: true };
        }
        if (kind === 'terrain') for (const x of sc.data.objects) if (x.kind === 'plane' && x.name === 'Sol' && !x.parent && x.active !== false && !x.script && !(x.mesh && x.mesh.texture) && x.position.every(v => v === 0)) x.active = false;      // le sol plat de départ se mélangerait au terrain
        if (kind === 'terrain') { if (a.preset) { if (!TERRAINS.includes(a.preset)) throw new Error(`Relief inconnu : ${a.preset}. Reliefs : ${TERRAINS.join(', ')}.`); o.terrain.preset = a.preset; if (a.preset === 'grandeile') Object.assign(o.terrain, { size: 1200, res: 512, height: 235, erosion: 0.5, main: false, horizon: true, colors: { sand: '#e3cda0', grass: '#5c8038', rock: '#a09789', snow: '#f4f6f9' }, levels: { sand: 1.6, snow: 101 }, foret: { densite: 0.45 } }); } if (a.forest !== undefined) o.terrain.foret = { densite: Math.max(0, Math.min(1, +a.forest || 0)) }; if (a.seed) o.terrain.seed = Math.round(+a.seed) || 1; }
        if (kind === 'water') { if (a.size > 0) { o.water.size = +a.size; o.water.horizon = false; } if (a.height >= 0) { o.water.height = +a.height; o.water.waves = a.height > 0; } }      // une taille donnée : un lac, pas une mer sans fin
        if (kind === 'tree') { if (a.preset) { if (!ARBRES.includes(a.preset)) throw new Error(`Arbre inconnu : ${a.preset}. Arbres : ${ARBRES.join(', ')}.`); o.tree.species = a.preset; } if (a.height > 0) o.tree.height = +a.height; }
        if (a.physics) { o.rigidbody.enabled = true; o.collider = true; }
        if (kind === 'camera' && !sc.data.objects.some(x => x.kind === 'camera')) o.camera.main = true;
      } else if (a.kind === 'tilemap' || a.kind === 'light2d') {
        if (type !== '2d') throw new Error('Les cartes de tuiles et les lumières 2D sont pour les projets 2D.');
        if (a.kind === 'tilemap') {
          // mêmes valeurs que defaultTilemap (renderer/sc2d.js) : 20 x 15 tuiles de 24 px, herbe puis terre en bas
          const tileset = 'assets/Tuiles.png', full = safe(dir, tileset);
          if (!fs.existsSync(full)) { fs.mkdirSync(path.dirname(full), { recursive: true }); fs.copyFileSync(path.join(ctx.rootDir, 'renderer', 'tuiles', 'base.png'), full); }
          const cols = 20, rows = 15, cells = Array.from({ length: cols * rows }, (_, i) => (i >= 14 * cols ? 1 : i >= 13 * cols ? 0 : -1));
          o = { id: newId(), name, kind: 'tilemap', x: -240, y: 180, visible: true, tileset, tile: 32, size: 24, cols, rows, cells, solid: [0, 1, 2, 3, 4, 5, 7, 9, 11, 12, 15], shadows: true, script: '' };
          sc.data.objects.unshift(o); saveScene(sc);      // derrière les lutins
          return J(`Carte de tuiles « ${name} » ajoutée à ${sc.rel}. cells[rangée * cols + colonne] : -1 vide, 0 herbe, 1 terre, 2 pierre, 3 brique, 4 bois, 5 sable, 6 eau, 7 glace, 8 lave, 9 métal, 10 feuillage, 11 pavés, 12 roche, 13 pics, 14 échelle, 15 caisse. solid : les tuiles pleines. ${JSON.stringify(o)}`);
        }
        o = { id: newId(), name, kind: 'light2d', x: +a.x || 0, y: +a.y || 0, visible: true, color: a.color ? String(a.color) : '#ffd9a0', radius: 160, intensity: 1, glow: 0.3, flicker: 0, follow: '', shadows: true };
        const st = sc.data.stage = sc.data.stage || {}; st.lighting = Object.assign({ ambient: '#141a2e', darkness: 0.8 }, st.lighting || {}, { enabled: true });
      } else {
        let costume = a.costume;
        if (!costume) {
          costume = 'assets/Lutin.svg';
          const full = safe(dir, costume);
          if (!fs.existsSync(full)) { fs.mkdirSync(path.dirname(full), { recursive: true }); fs.writeFileSync(full, require(path.join(ctx.rootDir, 'templates.js')).SVG.lutin); }
        }
        o = { id: newId(), name, kind: 'sprite', x: +a.x || 0, y: +a.y || 0, size: 100, direction: 90, visible: true, rotationStyle: 'all around', draggable: false, costumes: [costume], sounds: [], script: '' };
      }
      sc.data.objects.push(o);
      saveScene(sc);
      return J(`Objet « ${name} » ajouté à ${sc.rel} : ${JSON.stringify(o)}`);
    }
    case 'update_object': {
      const dir = await ctx.project(a.project);
      const sc = loadScene(dir, a.scene);
      const o = findObject(sc, a.name);
      if (!a.changes || typeof a.changes !== 'object') throw new Error('changes doit être un objet JSON.');
      const { id, ...changes } = a.changes;
      if (ctx.before) ctx.before(dir, sc.rel);
      merge(o, changes);
      // Relief changé par l'assistant : les anciennes hauteurs sont effacées, le moteur les recalcule
      const nt = changes.terrain; if (nt && o.terrain && !nt.data && ['preset', 'seed', 'height', 'erosion', 'size', 'res'].some(k => k in nt)) { o.terrain.data = ''; if (nt.preset || nt.seed) { o.terrain.gen = 2; o.terrain.rel = 3; } }
      saveScene(sc);
      return J(`Objet « ${o.name} » modifié : ${JSON.stringify(o)}`);
    }
    case 'remove_object': {
      const dir = await ctx.project(a.project);
      const sc = loadScene(dir, a.scene);
      const o = findObject(sc, a.name);
      const gone = new Set([o.id]);
      let grew = true;
      while (grew) { grew = false; for (const x of sc.data.objects) if (x.parent && gone.has(x.parent) && !gone.has(x.id)) { gone.add(x.id); grew = true; } }
      if (ctx.before) ctx.before(dir, sc.rel);
      sc.data.objects = sc.data.objects.filter(x => !gone.has(x.id));
      saveScene(sc);
      return J(`Supprimé : ${gone.size} objet${gone.size > 1 ? 's' : ''}.`);
    }
    case 'create_scene': {
      const dir = await ctx.project(a.project);
      const { type, main } = projectInfo(dir);
      const base = String(a.name || 'Niveau').replace(/[<>:"/\\|?*]/g, '').trim() || 'Niveau';
      const rel = `scenes/${base}.scene`;
      const full = safe(dir, rel);
      if (fs.existsSync(full)) throw new Error(`La scène ${rel} existe déjà.`);
      let data;
      try {
        const m = readJson(path.join(dir, main));
        data = type === '3d'
          ? { environment: m.environment, worldScript: '', objects: (m.objects || []).filter(o => o.kind === 'camera' || o.kind === 'light').map(o => ({ ...o, id: newId(), script: '' })), ui: [] }
          : { stage: { backdrops: (m.stage && m.stage.backdrops) || [], script: '' }, objects: [], ui: [] };
      } catch { data = type === '3d' ? { objects: [], ui: [] } : { stage: { backdrops: [], script: '' }, objects: [], ui: [] }; }
      if (ctx.before) ctx.before(dir, rel);
      fs.mkdirSync(path.dirname(full), { recursive: true });
      fs.writeFileSync(full, JSON.stringify(data, null, 2));
      return J(`Scène créée : ${rel}`);
    }
    case 'search_library': {
      const base = libIndex(ctx.libDir), extra = ctx.packs ? await ctx.packs.items() : { items: [] };
      const idx = { ...base, items: [...extra.items, ...base.items] };
      const words = String(a.query || '').toLowerCase().split(/\s+/).filter(Boolean);
      const max = Math.max(1, Math.min(60, +a.limit || 20));
      const hits = idx.items.filter(it => (!a.type || it.type === a.type) && words.every(w => `${it.name} ${it.pack} ${it.packName} ${it.file}`.toLowerCase().includes(w))).slice(0, max);
      return J({ count: hits.length, items: hits.map(it => ({ name: it.name, type: it.type, pack: it.packName, file: it.file })), licence: idx.source });
    }
    case 'import_library_asset': {
      const dir = await ctx.project(a.project);
      const file = String(a.file || ''), rel = await importLibraryFile(ctx.libDir, dir, file, ctx.packs && ctx.packs.resolve);
      const it = ctx.packs && file.startsWith('packs/') ? (await ctx.packs.items()).items.find(i => i.file === file) : null;
      if (it && it.type === 'matiere') return J(`Matière importée dans ${rel}. Pour la poser sur une forme (cube, plane, sphere...) : update_object avec {"mesh": ${JSON.stringify({ color: '#ffffff', roughness: 1, metalness: it.maps.metalnessMap ? 1 : 0, ...materialPatch(it, rel) })}}. « tile » est la taille du motif en mètres.`);
      if (it && it.type === 'ciel') return J(`Ciel importé : ${rel}. Pour l'utiliser : dans la scène, "environment": {"hdri": "${rel}"} (et nature.realistic à false). Il éclaire la scène et place le soleil.`);
      return J(`Importé : ${rel}`);
    }
    case 'search_models': return J(a.query ? { service: a.service || 'polyhaven', results: await ctx.bridge('ia:cherche', { service: a.service || 'polyhaven', query: String(a.query) }, 70000) } : await ctx.bridge('ia:etat', {}));
    case 'import_model': case 'generate_3d': {
      const placer = a.add_to_scene === false ? null : { nom: a.name ? String(a.name) : '', taille: a.size !== undefined ? +a.size : name === 'import_model' && a.service === 'polyhaven' ? 0 : 1.5, ...(Array.isArray(a.position) && a.position.length === 3 ? { position: a.position.map(Number) } : {}) };
      const t = name === 'import_model' ? await ctx.bridge('ia:importe', { service: a.service, id: a.id, name: a.name, placer }, 70000) : await ctx.bridge('ia:genere', { service: a.service, texte: a.prompt, image: a.image, nom: a.name, texture: a.texture, faces: a.triangles, placer });
      return J(tacheTexte(t));
    }
    case 'task_status': return J(tacheTexte(await ctx.bridge('ia:tache', { id: a.id }, 40000)));
    case 'paint_terrain': return J(await ctx.bridge('peindre', { terrain: a.terrain, fill: a.fill, strokes: Array.isArray(a.strokes) ? a.strokes : [] }, 70000));
    case 'kroma2d': { if (a.action === 'call' && !a.tool) throw new Error('Donne le nom de l\'outil (tool).'); return J(await ctx.bridge('kroma', { action: a.action, tool: a.tool, args: a.args, to: a.to, object: a.object, name: a.name, tile_size: a.tile_size }, 130000)); }
    case 'create_sound': { const r = {}; for (const [k, n, a0, b0] of [['size', 'taille', .4, 2.5], ['hardness', 'durete', 0, 1], ['brightness', 'brillance', 0, 1], ['force', 'force', 0, 1], ['distance', 'distance', 0, 1], ['pitch', 'hauteur', -12, 12], ['length', 'duree', .4, 3]]) if (Number.isFinite(+a[k]) && a[k] !== undefined) r[n] = Math.max(a0, Math.min(b0, +a[k])); if (a.place) r.lieu = String(a.place); return J(await ctx.bridge('son', { id: String(a.sound || ''), nom: a.name, prises: a.takes, reglages: r, objet: a.object }, 130000)); }
    case 'compose_music': { const r = {}; if (+a.bars) r.mesures = Math.max(2, Math.min(32, Math.round(+a.bars))); if (a.intensity !== undefined) r.intensite = Math.max(0, Math.min(1, +a.intensity)); if (+a.tempo) r.tempo = Math.max(40, Math.min(240, +a.tempo)); if (+a.seed) r.graine = Math.round(+a.seed); return J(await ctx.bridge('son', { musique: true, id: String(a.style || ''), nom: a.name, reglages: r, objet: a.object }, 130000)); }
    case 'run_game': return J(await ctx.bridge('play', { seconds: Math.max(0.5, Math.min(10, +a.seconds || 2)) }));
    case 'stop_game': return J(await ctx.bridge('stop', {}));
    case 'get_console': return J(await ctx.bridge('console', { limit: Math.max(1, Math.min(300, +a.limit || 50)) }));
    case 'screenshot': { const r = await ctx.bridge('screenshot', {}); return { image: { data: r.png, mimeType: 'image/png' }, text: r.view }; }
    default: throw new Error(`Outil inconnu : ${name}`);
  }
}

module.exports = { TOOLS, callTool, importLibraryFile, materialPatch, safe, CFG };
