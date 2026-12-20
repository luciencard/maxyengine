// Essais de la physique Rapier, sans fenêtre : node tools/test-rapier.mjs
import * as THREE from 'three';
import { rapierWorld, loadRapier, STEP } from '../renderer/sc3d-rapier.js';

let ok = 0, bad = 0;
const check = (name, good, more = '') => { good ? ok++ : bad++; console.log(`${good ? 'ok ' : 'RATÉ'} ${name}${more !== '' ? ' : ' + more : ''}`); };
const n3 = v => `(${v.x.toFixed(3)}, ${v.y.toFixed(3)}, ${v.z.toFixed(3)})`, close = (a, b, t = 0.03) => Math.abs(a - b) <= t;
const R = await loadRapier();
const GEO = { cube: new THREE.BoxGeometry(1, 1, 1), sphere: new THREE.SphereGeometry(0.5, 32, 20), cylinder: new THREE.CylinderGeometry(0.5, 0.5, 1, 32), cone: new THREE.ConeGeometry(0.5, 1, 32), capsule: new THREE.CapsuleGeometry(0.5, 1, 8, 20), plane: new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2), torus: new THREE.TorusGeometry(0.4, 0.15, 16, 40) };

/** Un petit jeu : mêmes données que celles que le moteur donne à Rapier. */
function game(opts = {}) {
  const scene = new THREE.Scene(), g = { objects: new Map(), bodies: new Map(), gravity: () => 9.81, hits: [], hit: (a, b) => g.hits.push([a.name, b.name].sort().join('+')), scene, ...opts };
  g.add = (name, kind, p, s = [1, 1, 1], body = null, parent = scene) => {
    const m = new THREE.Mesh(GEO[kind] || kind); m.name = name; m.position.set(...p); m.scale.set(...s); m.userData.id = name; m.userData.def = { kind: GEO[kind] ? kind : 'model', mesh: GEO[kind] ? {} : undefined, collider: true };
    parent.add(m); g.objects.set(name, m); if (body) g.bodies.set(m, { v: new THREE.Vector3(), grounded: false, gravity: 1, bounce: 0, ...body }); return m;
  };
  g.remove = o => { o.parent.remove(o); g.objects.delete(o.name); g.bodies.delete(o); };
  g.start = () => g.w = rapierWorld(R, g);
  g.run = (seconds, fps = 60) => { for (let i = 0, n = Math.round(seconds * fps); i < n; i++) g.w.step(1 / fps); };
  return g;
}
const floor = g => g.add('sol', 'cube', [0, -0.5, 0], [60, 1, 60]);
const blocked = () => ({ x: false, y: false, z: false });

{ // Chaque forme se pose à la bonne hauteur
  const g = game(); floor(g); const half = { cube: 0.5, sphere: 0.5, cylinder: 0.5, cone: 0.5, capsule: 1 }; let i = 0;
  for (const k of Object.keys(half)) g.add(k, k, [i++ * 4 - 8, 3, 0], [1, 1, 1], { v: new THREE.Vector3() });
  g.add('aplati', 'sphere', [12, 3, 0], [2, 0.6, 1], { v: new THREE.Vector3() }); g.start(); for (const [o] of g.bodies) o.userData.def.rigidbody = { upright: true };
  g.run(3); for (const k in half) { const o = g.objects.get(k); check(`${k} posé au sol`, close(o.position.y, half[k]) && g.bodies.get(o).grounded, n3(o.position)); }
  check('sphère aplatie : sa vraie forme est gardée', close(g.objects.get('aplati').position.y, 0.3), n3(g.objects.get('aplati').position)); g.w.dispose();
}
{ // Rebond
  const g = game(); floor(g); const b = g.add('balle', 'sphere', [0, 3, 0], [1, 1, 1], { bounce: 0.8 }); g.start(); let low = false, top = 0;
  for (let i = 0; i < 180; i++) { g.w.step(STEP); if (b.position.y < 0.6) low = true; if (low) top = Math.max(top, b.position.y); } check('rebond de 0,8', top > 1.6 && top < 2.4, 'remonte à ' + top.toFixed(2)); g.w.dispose();
}
{ // Pile et bascule
  const g = game(); floor(g); for (let i = 0; i < 6; i++) g.add('p' + i, 'cube', [0, 0.5 + i, 0], [1, 1, 1], {}); const c = g.add('bord', 'cube', [10.7, 1.6, 0], [1, 1, 1], {}); g.add('socle', 'cube', [10, 0.5, 0], [1, 1, 1]); g.start(); g.run(5);
  const top = g.objects.get('p5').position; check('pile de 6 cubes stable après 5 s', close(top.y, 5.5, 0.05) && Math.hypot(top.x, top.z) < 0.05, n3(top));
  check('un cube en équilibre au bord bascule et tombe', close(c.position.y, 0.5) && Math.abs(c.quaternion.w) < 0.8, n3(c.position) + ' tourné de ' + Math.round(2 * Math.acos(Math.min(1, Math.abs(c.quaternion.w))) * 180 / Math.PI) + '°'); g.w.dispose();
}
{ // Même trajectoire quel que soit le nombre d'images par seconde
  const path = frames => {
    const g = game(), log = new Map(); let t = 0; g.fixed = () => { t++; if (t > 1 && t <= 240) log.set(t, [...g.w.recs.values()].filter(r => r.dynamic).flatMap(r => { const p = r.body.translation(), q = r.body.rotation(); return [p.x, p.y, p.z, q.x, q.y, q.z, q.w]; })); };
    floor(g); for (let i = 0; i < 30; i++) g.add('c' + i, i % 2 ? 'cube' : 'sphere', [Math.sin(i) * 2, 2 + i * 0.7, Math.cos(i * 3) * 2], [1, 1, 1], { bounce: 0.3, v: new THREE.Vector3(Math.sin(i * 7) * 3, 0, 0) });
    g.start(); let s = 0; while (s < 4.3) { const dt = frames(s); g.w.step(dt); s += dt; } g.w.dispose(); return log;
  };
  const ref = path(() => 1 / 60), r = new Float64Array(1), same = log => { for (let t = 2; t <= 240; t++) { const a = ref.get(t), b = log.get(t); if (!b || a.some((v, i) => !Object.is(v, b[i]))) return t; } return 0; }; let k = 0;
  for (const [name, f] of [['30', () => 1 / 30], ['144', () => 1 / 144], ['240', () => 1 / 240], ['irrégulier', () => 0.004 + (k++ * 7919 % 100) / 2500]]) { const at = same(path(f)); check(`30 corps, 4 s : trajectoire identique au bit près à 60 et à ${name} FPS`, !at, at ? 'différente au pas ' + at : '240 pas'); }
}
{ // Terrain : la forme correspond à l'image (ni miroir, ni quart de tour)
  const res = 40, size = 40, N = res + 1, H = new Float32Array(N * N), h = (x, z) => 0.1 * x + 0.02 * z + Math.sin(x * 0.3) * 0.8; for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) H[j * N + i] = h((i / res - 0.5) * size, (j / res - 0.5) * size);
  const g = game({ terrain: () => ({ res, size, heights: H }) }), t = g.add('terrain', 'plane', [3, 1, -2]); t.userData.def = { kind: 'terrain', collider: true }; t.scale.set(1, 1.5, 1); const pts = [[-10.3, -12.6], [9.4, 4.2], [2.7, 14.1], [-14.2, 6.3], [12.6, -9.8]];
  g.start(); g.run(0.05); const errors = pts.map(([x, z]) => { const hit = g.w.world.castRay(new R.Ray({ x: x + 3, y: 50, z: z - 2 }, { x: 0, y: -1, z: 0 }), 100, true); return hit ? Math.abs(50 - hit.timeOfImpact - (1 + 1.5 * h(x, z))) : 99; });
  check('terrain : hauteur juste en 5 points', Math.max(...errors) < 0.05, 'écart maximal ' + Math.max(...errors).toFixed(3) + ' m');
  const b = g.add('balle', 'sphere', [3 + 2, 6, -2 + 3], [0.5, 0.5, 0.5], {}); b.userData.def.rigidbody = { upright: true }; g.run(1.2); check('une balle se pose sur le terrain', g.bodies.get(b).grounded || b.position.y > 0, n3(b.position));
  H.fill(-3); g.w.terrainChanged(t); g.run(3); check('terrain creusé : la balle descend', b.position.y < -3, n3(b.position)); g.w.dispose();
}
{ // Personnage conduit par un script
  const g = game(); floor(g); g.add('mur', 'cube', [3, 1, 0], [1, 2, 10]); const p = g.add('joueur', 'capsule', [0, 1.05, 0], [0.8, 0.8, 0.8], {}); g.start(); g.run(0.5);
  let wall = false; for (let i = 0; i < 120; i++) { const b = blocked(), x = p.position.x; g.w.slide(p, new THREE.Vector3(0.05, 0, 0.02), b, g.bodies.get(p)); if (i === 0) check('move() répond tout de suite', close(p.position.x - x, 0.05, 0.002), (p.position.x - x).toFixed(4)); wall = b.x; g.w.step(STEP); }
  check('le joueur s’arrête au mur et glisse le long', wall && close(p.position.x, 2.1, 0.06) && p.position.z > 2, n3(p.position));
  check('le joueur reste debout', new THREE.Vector3(0, 1, 0).applyQuaternion(p.quaternion).y > 0.999 && close(p.position.y, 0.8, 0.05), n3(p.position));
  g.bodies.get(p).v.y = 6; let top = 0; for (let i = 0; i < 60; i++) { g.w.step(STEP); top = Math.max(top, p.position.y); } check('saut par la vitesse', top > 2.2 && top < 2.9, 'monte à ' + top.toFixed(2));
  const crate = g.add('caisse', 'cube', [-3, 0.5, 2], [1, 1, 1], {}); p.position.set(-5, 0.82, 2); g.run(0.2); const x0 = crate.position.x; for (let i = 0; i < 90; i++) { g.w.slide(p, new THREE.Vector3(0.04, 0, 0), blocked(), g.bodies.get(p)); g.w.step(STEP); }
  check('téléporté par un script, puis il pousse une caisse', crate.position.x > x0 + 0.3, `caisse ${x0.toFixed(2)} → ${crate.position.x.toFixed(2)}`); g.w.dispose();
}
{ // Objets modifiés pendant le jeu
  const g = game(); floor(g); const lift = g.add('ascenseur', 'cube', [0, 0.5, 0], [3, 1, 3]), box = g.add('caisse', 'cube', [0, 1.5, 0], [1, 1, 1], {}); g.start(); g.run(0.3);
  for (let i = 0; i < 120; i++) { lift.position.y += 0.02; g.w.step(STEP); } check('une plateforme déplacée par un script porte la caisse', close(box.position.y, lift.position.y + 1, 0.06), `${lift.position.y.toFixed(2)} et ${box.position.y.toFixed(2)}`);
  g.remove(lift); g.run(2); check('plateforme supprimée : la caisse tombe', close(box.position.y, 0.5, 0.05), n3(box.position));
  box.scale.set(2, 2, 2); box.position.y = 3; g.run(2); check('caisse agrandie par un script', close(box.position.y, 1, 0.05), n3(box.position));
  g.bodies.delete(box); box.position.y = 4; g.run(1); check('physique coupée : elle reste en l’air', box.position.y === 4, box.position.y); g.bodies.set(box, { v: new THREE.Vector3(), gravity: 1, bounce: 0, grounded: false }); g.run(2); check('physique remise : elle retombe', close(box.position.y, 1, 0.05), n3(box.position));
  const sol = g.objects.get('sol'); sol.visible = false; g.run(1); check('sol caché : on tombe à travers', box.position.y < -1, n3(box.position)); g.w.dispose();
}
{ // Enfants, gravité propre, contacts
  const g = game(); floor(g); const a = g.add('barre', 'cube', [0, 3, 0], [1, 1, 1], {}), kid = g.add('boule', 'sphere', [0, -1, 0], [1, 1, 1], null, a); g.start(); a.userData.def.rigidbody = { upright: true }; g.run(2);
  check('un enfant suit son parent et compte dans sa forme', close(a.position.y, 1.5, 0.05) && close(kid.getWorldPosition(new THREE.Vector3()).y, 0.5, 0.05), n3(a.position)); check('contacts signalés avec le bon objet', g.hits.includes('boule+sol') || g.hits.includes('barre+sol'), g.hits.join(' '));
  const c = g.add('ballon', 'sphere', [8, 3, 0], [1, 1, 1], { gravity: 0 }); g.run(1); check('gravité 0 : il flotte', close(c.position.y, 3), n3(c.position));
  const s = g.add('rond', 'sphere', [20, 0.5, 0]), k = g.add('carré', 'cube', [20.9, 1.4, 0]); k.position.z = 0.0; g.run(0.1); check('touching() regarde la forme, pas la boîte', g.w.touch(s, k, 0.03) === false, 'les boîtes se croisent, les formes non'); k.position.set(20.99, 0.5, 0); g.run(0.05); check('touching() vrai au contact', g.w.touch(s, k, 0.03) === true); g.w.dispose();
}
{ // Forme quelconque (modèle) : creuse si elle est fixe
  const g = game(); floor(g); const ring = g.add('anneau', GEO.torus, [0, 0.3, 0], [6, 6, 2]); ring.rotation.x = Math.PI / 2; const b = g.add('bille', 'sphere', [0, 3, 0], [0.6, 0.6, 0.6], {}); g.start(); g.run(2); check('une bille passe dans le trou d’un anneau fixe', close(b.position.y, 0.3, 0.05), n3(b.position)); g.w.dispose();
}
{ // Vitesse, comparée à un calcul étalon fait au même moment : le processeur d'un portable change sans arrêt de vitesse
  const etalon = () => { const t = performance.now(); let x = 0; for (let i = 0; i < 1e6; i++) x += Math.sqrt(i) * (i % 7); return x > 0 ? performance.now() - t : 0; }; for (let i = 0; i < 5; i++) etalon();
  const g = game(); floor(g); for (let i = 0; i < 460; i++) g.add('o' + i, 'cube', [(i % 23 - 11) * 2, 0.5, (Math.floor(i / 23) - 10) * 2]); for (let i = 0; i < 60; i++) g.add('c' + i, i % 2 ? 'cube' : 'sphere', [(i % 8 - 4) * 1.5, 4 + i * 0.3, (i % 5 - 2) * 1.5], [1, 1, 1], {}); g.start(); g.run(0.3);
  const r = [], ms = []; for (let i = 0; i < 10; i++) { const a = etalon(), t = performance.now(); g.run(0.2); const m = (performance.now() - t) / 12; ms.push(m); r.push(m / ((a + etalon()) / 2)); } r.sort((a, b) => a - b); ms.sort((a, b) => a - b);
  check('60 corps et 460 obstacles : un pas coûte moins de 0,75 étalon', r[5] < 0.75, `${r[5].toFixed(2)} étalon, ${ms[5].toFixed(2)} ms par pas`); g.w.dispose();
}
console.log(`${ok} réussis, ${bad} ratés`); process.exit(bad ? 1 : 0);
