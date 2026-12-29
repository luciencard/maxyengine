// Compare le moteur natif, Godot et le moteur actuel (WebGL) sur la même scène, dans la même session, en alternant les trois.
//   node natif/banc/comparer.mjs [scènes...] [--essais=3] [--images=600] [--sortie=fichier.json] [--sans=actuel]
// Scènes : cubes-N (immobiles), foule-N (chacun tourne), spheres-N (20 000 triangles chacune, pas dans le moteur actuel).
// Chaque essai dure quelques secondes. Ne touche pas à l'ordinateur pendant ce temps : la fenêtre mesurée doit rester devant.
import { spawnSync } from 'node:child_process'; import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path'; import { fileURLToPath } from 'node:url'; import { createRequire } from 'node:module';
const ICI = path.dirname(fileURLToPath(import.meta.url)), APP = path.join(ICI, '..', '..'), args = process.argv.slice(2), opt = (n, d) => (args.find(a => a.startsWith(`--${n}=`)) || '').slice(n.length + 3) || d;
const scenes = args.filter(a => !a.startsWith('--')), ESSAIS = +opt('essais', 3), IMAGES = +opt('images', 600), SANS = opt('sans', '').split(','), GODOT = process.env.MAXY_GODOT || path.join(APP, '..', 'outils-natif', 'godot', 'Godot_v4.8-stable_win64_console.exe');
const lance = (exe, a, cwd, ms = 110000) => { const r = spawnSync(exe, a, { cwd, encoding: 'utf8', timeout: ms, maxBuffer: 1 << 26 }); return (r.stdout || '') + (r.stderr || ''); };
const lis = (t, avant = '') => { const l = t.split('\n').find(x => x.startsWith(avant + '{')); if (!l) throw new Error('Pas de résultat :\n' + t.slice(-1500)); return JSON.parse(l.slice(avant.length)); };

function projetFoule(n) {      // le même travail dans le moteur actuel : un script JavaScript par cube, comme dans un jeu ordinaire
  const d = path.join(os.tmpdir(), 'maxy-foule', `Foule-${n}`), cote = Math.ceil(Math.sqrt(n)), m = { color: '#b08060', roughness: 0.8, metalness: 0, castShadow: true, receiveShadow: true };
  const o = (id, kind, position, plus) => ({ id, name: id, kind, active: true, parent: null, script: '', collider: false, position, rotation: [0, 0, 0], scale: [1, 1, 1], ...plus });
  const objects = [o('cam', 'camera', [0, 18, 46], { rotation: [-20, 0, 0], camera: { fov: 60, main: true } }), o('sol', 'cube', [0, -0.5, 0], { scale: [120, 1, 120], mesh: m })];
  for (let i = 0; i < n; i++) objects.push(o('c' + i, 'cube', [(i % cote - cote / 2) * 2.2, 0.5, (Math.floor(i / cote) - cote / 2) * 2.2], { mesh: m, script: 'scripts/T.js' }));
  for (const [f, t] of [['project.maxycode', JSON.stringify({ name: 'Foule', type: '3d', mainScene: 'scenes/Main.scene' })], ['scenes/Main.scene', JSON.stringify({ environment: {}, objects })], ['scripts/T.js', 'export default class T extends Maxy.Script {\n  update(dt) { this.rotation.y += 60 * dt; }\n}\n']]) { fs.mkdirSync(path.dirname(path.join(d, f)), { recursive: true }); fs.writeFileSync(path.join(d, f), t); }
  return path.dirname(d);
}
const MOTEURS = {
  natif: s => lis(lance(path.join(ICI, '..', 'sortie', 'maxy-natif.exe'), [s, `--images=${IMAGES}`], path.join(ICI, '..', 'sortie'))),
  godot: s => lis(lance(GODOT, ['--path', path.join(ICI, 'godot'), '--', s, `--images=${IMAGES}`], ICI), 'RESULTAT '),
  actuel: s => {
    const [g, n] = s.split('-'); if (g === 'spheres') return null; const sortie = path.join(os.tmpdir(), `maxy-actuel-${process.pid}.json`), a = [path.join(APP, 'tools', 'banc'), g === 'foule' ? `Foule-${n}` : `Cubes-${n}-0`, '--essais=1', `--images=${Math.min(IMAGES, 300)}`, `--sortie=${sortie}`]; if (g === 'foule') a.push('--projets=' + projetFoule(+n));
    const t = lance(createRequire(import.meta.url)(path.join(APP, 'node_modules', 'electron')), a, APP); if (!fs.existsSync(sortie)) throw new Error(t.slice(-1200)); const j = JSON.parse(fs.readFileSync(sortie, 'utf8')); fs.rmSync(sortie); const m = Object.values(j.scenes)[0].actuel;
    return { moteur: 'MaxyEngine ' + j.version + ' (WebGL 2)', scene: s, fps: m.fps.v, low1: m.low1.v, ms: m.ms.v, processeur: m.cpuMedian.v, carte: m.gpu && m.gpu.v, dessins: m.calls.v, triangles: m.triangles.v, gpu: j.carte };
  },
};
const noms = Object.keys(MOTEURS).filter(m => !SANS.includes(m)), med = v => { const s = v.filter(x => x != null).sort((a, b) => a - b); return s.length ? s[s.length >> 1] : null; }, fr = (v, d = 2) => v == null ? '-' : v.toLocaleString('fr-FR', { minimumFractionDigits: d, maximumFractionDigits: d });
const tout = {};
for (const s of scenes.length ? scenes : ['cubes-2000', 'cubes-20000', 'foule-20000', 'spheres-1000']) {
  const got = Object.fromEntries(noms.map(m => [m, []]));
  for (let i = 0; i < ESSAIS; i++) for (const m of i % 2 ? noms.slice().reverse() : noms) { const r = MOTEURS[m](s); if (r) got[m].push(r); }
  tout[s] = got; console.log(`\n${s}\n| Moteur | FPS (étendue) | 1 % low | Processeur | Carte graphique | Dessins | Triangles |\n|---|---|---|---|---|---|---|`);
  for (const m of noms) { const l = got[m]; if (!l.length) continue; const f = l.map(x => x.fps); console.log(`| ${l[0].moteur} | ${fr(med(f), 0)} (${fr(Math.min(...f), 0)} à ${fr(Math.max(...f), 0)}) | ${fr(med(l.map(x => x.low1)), 0)} | ${fr(med(l.map(x => x.processeur)))} ms | ${fr(med(l.map(x => x.carte)))} ms | ${fr(l[0].dessins, 0)} | ${fr(l[0].triangles, 0)} |`); }
}
if (opt('sortie', '')) { const f = path.resolve(opt('sortie')), vieux = fs.existsSync(f) ? JSON.parse(fs.readFileSync(f, 'utf8')) : { scenes: {} }; fs.writeFileSync(f, JSON.stringify({ date: new Date().toISOString(), processeur: os.cpus()[0].model.trim(), systeme: os.release(), images: IMAGES, essais: ESSAIS, scenes: { ...vieux.scenes, ...tout } }, null, 1) + '\n'); }
