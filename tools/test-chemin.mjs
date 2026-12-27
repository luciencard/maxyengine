// Essais de la recherche de chemin et des liaisons, sans fenêtre : node tools/test-chemin.mjs
import * as THREE from 'three';
import { pathSearch, pathLength, walkers } from '../renderer/sc3d-nav.js';
import { rapierWorld, loadRapier, STEP } from '../renderer/sc3d-rapier.js';
let ok = 0, bad = 0; const check = (n, good, more = '') => { good ? ok++ : bad++; console.log(`${good ? 'ok ' : 'RATÉ'} ${n}${more !== '' ? ' : ' + more : ''}`); };
/** Un monde de boîtes : [x0, y0, z0, x1, y1, z1]. */
const boxes = (list, r = 0.3, h = 1.8, step = 0.5) => ({
  floor: (x, y, z) => { let b = null; for (const q of list) if (x >= q[0] && x <= q[3] && z >= q[2] && z <= q[5] && q[4] <= y + step + 1e-3 && (b == null || q[4] > b)) b = q[4]; return b; },
  free: (x, y, z) => !list.some(q => x + r > q[0] && x - r < q[3] && z + r > q[2] && z - r < q[5] && y + step + 0.03 < q[4] && y + h > q[1])
});
const sol = [-30, -1, -30, 30, 0, 30], clear = (path, list, r) => { for (let i = 1; i < path.length; i++) for (let k = 0; k <= 20; k++) { const a = path[i - 1], b = path[i], x = a.x + (b.x - a.x) * k / 20, z = a.z + (b.z - a.z) * k / 20; if (list.some(q => q[4] > 0.6 && x + r > q[0] && x - r < q[3] && z + r > q[2] && z - r < q[5] && a.y < q[4] - 0.6)) return false; } return true; };
{ const s = pathSearch(boxes([sol]), { x: 0, y: 0, z: 0 }, { x: 8, y: 0, z: 3 }); s.run(); const p = s.path(); check('terrain vide : tout droit', s.found && p.length <= 3 && Math.abs(pathLength(p) - Math.hypot(8, 3)) < 0.3, p.length + ' points, ' + pathLength(p).toFixed(2) + ' m'); }
{ // Le but est à moins d'une case du dernier point libre, mais dans le mur.
  const mur = [0.9, 0, -2, 1.1, 3, 2], probe = boxes([sol, mur], 0.05);
  const s = pathSearch(probe, { x: 0, y: 0, z: 0 }, { x: 1, y: 0, z: 0 }); s.run();
  const p = s.path(), fin = p.at(-1);
  check('but dans le mur : arrêt au dernier point libre', !s.found && Math.abs(fin.x - 0.8) < 1e-6 && clear(p, [mur], 0.05), `arrivée à ${fin.x} m, atteint = ${s.found}`);
}
{ // Même si le but est libre, le dernier petit segment ne doit pas franchir un obstacle.
  const mur = [0.89, 0, -2, 0.91, 3, 2], s = pathSearch(boxes([sol, mur], 0.02), { x: 0, y: 0, z: 0 }, { x: 1, y: 0, z: 0 });
  s.run(); check('dernier segment coupé par un mur fin', !s.found && clear(s.path(), [mur], 0.02));
}
{ const mur = [3, 0, -6, 3.4, 3, 6], w = [sol, mur], s = pathSearch(boxes(w), { x: 0, y: 0, z: 0 }, { x: 8, y: 0, z: 0 }); s.run(); const p = s.path(); check('contourne un mur de 12 m', s.found && clear(p, [mur], 0.22) && pathLength(p) > 12.5 && pathLength(p) < 17, pathLength(p).toFixed(1) + ' m'); }
{ // labyrinthe en chicane
  const w = [sol, [-10, 0, -10, 10, 3, -9.6], [-10, 0, 9.6, 10, 3, 10], [-10, 0, -10, -9.6, 3, 10], [9.6, 0, -10, 10, 3, 10]]; for (let i = 0; i < 6; i++) { const x = -7 + i * 2.7; w.push(i % 2 ? [x, 0, -10, x + 0.3, 3, 7.5] : [x, 0, -7.5, x + 0.3, 3, 10]); }
  const s = pathSearch(boxes(w), { x: -9, y: 0, z: 0 }, { x: 9, y: 0, z: 0 }), t = performance.now(); s.run(); const ms = performance.now() - t, p = s.path(); check('labyrinthe de 6 murs', s.found && clear(p, w.slice(1), 0.22), `${pathLength(p).toFixed(0)} m, ${s.count} cases, ${ms.toFixed(1)} ms`); }
{ const w = [sol, [4, 0, -2, 4.3, 3, 2], [4, 0, -2, 8, 3, -1.7], [4, 0, 1.7, 8, 3, 2], [7.7, 0, -2, 8, 3, 2]], s = pathSearch(boxes(w), { x: 0, y: 0, z: 0 }, { x: 6, y: 0, z: 0 }); s.run(); const e = s.path().pop(); check('but enfermé : il s\'approche et le dit', !s.found && Math.hypot(e.x - 6, e.z) < 3, `arrive à (${e.x.toFixed(1)}, ${e.z.toFixed(1)})`); }
{ const w = [sol]; for (let i = 0; i < 8; i++) w.push([3 + i * 0.4, 0, -1, 3.4 + i * 0.4, 0.3 * (i + 1), 1]); w.push([6.2, 2.1, -3, 12, 2.4, 3]); const s = pathSearch(boxes(w), { x: 0, y: 0, z: 0 }, { x: 9, y: 2.4, z: 0 }); s.run(); const p = s.path(); check('monte un escalier', s.found && Math.abs(p[p.length - 1].y - 2.4) < 0.01, 'arrivée à ' + p[p.length - 1].y.toFixed(2) + ' m'); }
{ const w = [[-30, -1, -30, 2, 0, 30], [3.5, -1, -30, 30, 0, 30]], s = pathSearch(boxes(w), { x: 0, y: 0, z: 0 }, { x: 8, y: 0, z: 0 }); s.run(); check('ne saute pas dans le vide', !s.found); }

const R = await loadRapier(), GEO = { cube: new THREE.BoxGeometry(1, 1, 1), capsule: new THREE.CapsuleGeometry(0.5, 1, 8, 24), sphere: new THREE.SphereGeometry(0.5, 24, 16) };
function game() {
  const scene = new THREE.Scene(), g = { objects: new Map(), bodies: new Map(), gravity: () => 9.81, scene };
  g.add = (name, kind, p, s = [1, 1, 1], body = null) => { const m = new THREE.Mesh(GEO[kind]); m.name = name; m.position.set(...p); m.scale.set(...s); m.userData.id = name; m.userData.def = { kind, mesh: {}, collider: true }; scene.add(m); g.objects.set(name, m); if (body) g.bodies.set(m, { v: new THREE.Vector3(), grounded: false, gravity: 1, bounce: 0, ...body }); return m; };
  g.start = () => (g.w = rapierWorld(R, g)); g.run = (s, f) => { for (let i = 0, n = Math.round(s * 60); i < n; i++) { if (f) f(STEP); g.w.step(STEP); } }; return g;
}
const marche = g => walkers({ size: o => { const b = new THREE.Box3().setFromObject(o); const r = (b.max.x - b.min.x) / 2; return { r: r + 0.05, rMin: r + 0.03, h: b.max.y - b.min.y, foot: o.position.y - b.min.y }; }, alive: o => g.objects.get(o.name) === o, at: o => o.position.clone(), body: o => g.bodies.get(o) || null, probe: (o, r, h, but) => g.w.probe(o, r, h, but, 0.5), move: (o, x, z) => { const b = { x: false, y: false, z: false }; g.w.slide(o, new THREE.Vector3(x, 0, z), b, g.bodies.get(o)); return b; }, lift: (o, y) => { o.position.y += y; }, turn: () => {} });
{ // Rapier : un ennemi rejoint le joueur derrière un mur et un escalier
  const g = game(); g.add('sol', 'cube', [0, -0.5, 0], [60, 1, 60]); g.add('mur', 'cube', [3, 1.5, 0], [0.4, 3, 10]); for (let i = 0; i < 5; i++) g.add('m' + i, 'cube', [7 + i * 0.5, 0.15 * (i + 1), 0], [0.5, 0.3 * (i + 1), 3]); g.add('palier', 'cube', [12, 0.75, 0], [5.1, 1.5, 6]);
  const e = g.add('ennemi', 'capsule', [0, 1, 0], [0.8, 0.9, 0.8], {}), j = g.add('joueur', 'capsule', [12, 2.5, 0], [0.8, 0.9, 0.8], {}); g.start(); const m = marche(g); m.walk(e, j, 4); let t = 0, worst = 0;
  g.run(12, dt => { const a = performance.now(); m.step(dt); worst = Math.max(worst, performance.now() - a); if (m.walking(e)) t += dt; });
  const d = Math.hypot(e.position.x - j.position.x, e.position.z - j.position.z); check('Rapier : rejoint le joueur en haut de l\'escalier', !m.walking(e) && d < 1.5 && e.position.y > 2, `en ${t.toFixed(1)} s, à ${d.toFixed(2)} m, hauteur ${e.position.y.toFixed(2)}, au pire ${worst.toFixed(1)} ms par image`);
  j.position.set(-10, 1, 8); g.run(10, dt => m.step(dt)); const d2 = Math.hypot(e.position.x - j.position.x, e.position.z - j.position.z); check('le joueur se déplace : il repart et le rejoint', d2 < 1.6, d2.toFixed(2) + ' m'); check('longueur du chemin', Math.abs(m.measure(e, j)) < 3, m.measure(e, j).toFixed(2)); g.w.dispose();
}
const pendule = (type, s = 3) => { const g = game(); g.add('poteau', 'cube', [0, 5, 0], [0.3, 0.3, 0.3]); const b = g.add('boule', 'sphere', [2, 5, 0], [0.6, 0.6, 0.6], {}); g.start(); const yes = g.w.join(b, g.objects.get('poteau'), type); let max = 0, min = 9, low = 9; g.run(s, () => { const d = b.position.distanceTo(g.objects.get('poteau').position); max = Math.max(max, d); min = Math.min(min, d); low = Math.min(low, b.position.y); }); return { g, b, yes, max, min, low }; };
{ const r = pendule('corde'); check('corde : jamais plus longue que 2 m, et elle balance', r.yes && r.max < 2.08 && r.low < 3.3, `au plus ${r.max.toFixed(2)} m, descend à ${r.low.toFixed(2)}`); r.g.w.unjoin(r.b); r.g.run(2); check('détacher : elle tombe', r.b.position.y < 0 && r.g.w.joints === 0, r.b.position.y.toFixed(1)); r.g.w.dispose(); }
{ const r = pendule('rotule'); check('rotule : distance gardée', r.max < 2.06 && r.min > 1.94 && r.low < 3.3, `${r.min.toFixed(2)} à ${r.max.toFixed(2)} m`); r.g.w.dispose(); }
{ const r = pendule('fixe'); check('fixe : ne bouge pas', Math.abs(r.b.position.y - 5) < 0.06 && Math.abs(r.b.position.x - 2) < 0.06, r.b.position.y.toFixed(3)); r.g.w.dispose(); }
{ const r = pendule('ressort', 6); check('ressort : s\'étire puis tient', r.max > 2.02 && r.max < 4 && r.b.position.y > 1, `${r.min.toFixed(2)} à ${r.max.toFixed(2)} m`); r.g.w.dispose(); }
{ // porte : charnière verticale
  const g = game(); g.add('montant', 'cube', [0, 1, 0], [0.1, 2, 0.1]); const p = g.add('porte', 'cube', [0.6, 1, 0], [1, 2, 0.08], { gravity: 1 }); g.start(); g.w.join(p, g.objects.get('montant'), 'charniere y'); g.bodies.get(p).v.set(0, 0, 2); let turn = 0; g.run(1.5, () => { turn = Math.max(turn, 2 * Math.acos(Math.min(1, Math.abs(p.quaternion.w)))); });
  check('porte : tourne sans tomber', turn > 0.5 && Math.abs(p.position.y - 1) < 0.05 && Math.abs(Math.hypot(p.position.x, p.position.z) - 0.6) < 0.06, `${Math.round(turn * 57.3)}°, hauteur ${p.position.y.toFixed(2)}`); g.objects.delete('montant'); g.scene.remove(g.scene.getObjectByName('montant')); g.run(1); check('montant supprimé : la porte se libère', p.position.y < 0 && g.w.joints === 0, p.position.y.toFixed(1)); g.w.dispose(); }
{ // charnière entre deux objets déjà tournés
  const g = game(); const a = g.add('axe', 'cube', [0, 3, 0], [0.2, 0.2, 0.2]); a.rotation.set(0.6, 0.4, 0.2); const p = g.add('trappe', 'cube', [1, 3, 0], [1, 0.1, 1], {}); g.start(); g.w.join(p, a, 'charniere z'); let z = 0; g.run(2, () => { z = Math.max(z, Math.abs(p.position.z)); }); check('charnière z entre objets tournés : reste dans son plan', z < 0.05 && p.position.y < 2.9, `écart ${z.toFixed(3)} m`); g.w.dispose(); }
console.log(`${ok} réussis, ${bad} ratés`); process.exit(bad ? 1 : 0);
