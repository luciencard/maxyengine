// Essais de la physique, sans fenêtre : node tools/test-physique.mjs
// « Classique » : l'ancien calcul (chaque objet comparé à tous les autres) et la grille doivent donner exactement les mêmes nombres.
import * as THREE from 'three';
import { collisionGrid } from '../renderer/sc3d-grid.js';

let ok = 0, bad = 0;
const check = (name, good, more = '') => { good ? ok++ : bad++; console.log(`${good ? 'ok ' : 'RATÉ'} ${name}${more ? ' : ' + more : ''}`); };
const _box = new THREE.Box3();
// Copie de worldBox (sc3d-core.js)
function worldBox(obj, out = new THREE.Box3()) {
  out.makeEmpty(); obj.updateWorldMatrix(true, true);
  obj.traverse(o => { if (!o.isMesh || !o.geometry) return; if (!o.geometry.boundingBox) o.geometry.computeBoundingBox(); _box.copy(o.userData.box || o.geometry.boundingBox).applyMatrix4(o.matrixWorld); out.union(_box); });
  if (!out.isEmpty() && out.max.y - out.min.y < 0.05) out.min.y -= 0.2;
  return out;
}

// ---------- Ancien calcul, gardé ici comme référence ----------
function old() {
  const objects = new Map(), boxes = new Map();
  function others(obj) {
    const out = [];
    for (const o of objects.values()) {
      if (o === obj || !o.visible || !o.userData.def.collider || o.userData.def.kind === 'terrain') continue;
      let p = o, related = false;
      while (p) { if (p === obj) { related = true; break; } p = p.parent; }
      p = obj; while (p) { if (p === o) { related = true; break; } p = p.parent; }
      if (related) continue;
      let b = boxes.get(o); if (!b) { b = worldBox(o); boxes.set(o, b); }
      if (!b.isEmpty()) out.push([o, b]);
    }
    return out;
  }
  function slide(obj, delta, blocked, body) {
    const list = others(obj);
    for (const ax of ['x', 'y', 'z']) {
      const d = delta[ax]; if (!d) continue;
      const before = worldBox(obj), overlapping = new Set(list.filter(([, b]) => before.intersectsBox(b)).map(([o]) => o));
      obj.position[ax] += d; const me = worldBox(obj); if (me.isEmpty()) continue;
      for (const [o, b] of list) {
        if (!me.intersectsBox(b)) continue;
        const g1 = obj.userData.def.breakGroup, g2 = o.userData.def && o.userData.def.breakGroup; if (g1 && g1 === g2) continue;
        if (overlapping.has(o) && ax !== 'y') continue;
        if (overlapping.has(o) && d > 0) continue;
        const push = d > 0 ? b.min[ax] - me.max[ax] - 1e-4 : b.max[ax] - me.min[ax] + 1e-4;
        obj.position[ax] += push; me.min[ax] += push; me.max[ax] += push; blocked[ax] = true;
        if (body && ax === 'y' && d < 0) body.grounded = true;
      }
    }
  }
  const touching = (obj, me) => others(obj).filter(([, b]) => me.intersectsBox(b)).map(([o]) => o.name);
  return { objects, slide, touching, reset: () => boxes.clear(), forget: o => boxes.delete(o) };
}
function grid() {
  const g = collisionGrid(worldBox);
  return { ...g, touching: (obj, me) => { g.update(obj); return g.near(obj, me).map(e => e.obj.name); } };
}

// ---------- Un monde plein de cas difficiles, toujours le même pour une graine ----------
function random(seed) { return () => { seed = (seed + 0x6D2B79F5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
function world(sys, seed, count, movers) {
  const r = random(seed), scene = new THREE.Scene(), bodies = [], all = [], cube = new THREE.BoxGeometry(1, 1, 1), ball = new THREE.SphereGeometry(0.5, 12, 8);
  const add = (name, parent, geo, p, s, def = {}) => {
    const m = geo ? new THREE.Mesh(geo, undefined) : new THREE.Group(); m.name = name; m.position.set(...p); m.scale.set(...s); m.userData.def = { collider: true, kind: 'cube', ...def };
    parent.add(m); sys.objects.set(name, m); all.push(m); return m;
  };
  add('sol', scene, cube, [0, -0.5, 0], [200, 1, 200]);
  for (let i = 0; i < count; i++) {
    const m = add('o' + i, scene, r() < 0.3 ? ball : cube, [(r() - 0.5) * 40, r() * 3, (r() - 0.5) * 40], [0.5 + r() * 2, 0.5 + r() * 2, 0.5 + r() * 2], { collider: r() > 0.05, breakGroup: r() < 0.1 ? 'g' : undefined });
    if (r() < 0.3) m.rotation.set(r() * 3, r() * 3, r() * 3); if (r() < 0.05) m.visible = false;
    if (r() < 0.1) add(m.name + '-enfant', m, cube, [1, 0.5, 0], [0.5, 0.5, 0.5]);
  }
  for (let i = 0; i < movers; i++) {
    const m = add('c' + i, scene, r() < 0.5 ? ball : cube, [(r() - 0.5) * 36, 4 + r() * 10, (r() - 0.5) * 36], [0.6, 0.6 + r(), 0.6], { breakGroup: r() < 0.1 ? 'g' : undefined });
    if (r() < 0.2) add(m.name + '-enfant', m, cube, [0.8, 0, 0], [0.4, 0.4, 0.4]);
    bodies.push([m, { v: new THREE.Vector3((r() - 0.5) * 8, 0, (r() - 0.5) * 8), grounded: false, bounce: r() * 0.9 }]);
  }
  return { r, scene, bodies, all, add, cube };
}
function play(sys, w, frames) {
  const log = [], dt = 1 / 60;
  for (let f = 0; f < frames; f++) {
    // Scripts : ils déplacent, tournent, cachent, changent de taille, créent et suppriment pendant le jeu
    for (let k = 0; k < 4; k++) {
      const o = w.all[1 + Math.floor(w.r() * (w.all.length - 1))], what = w.r(), a = w.r(), b = w.r();
      if (what < 0.3) o.position.x += a - 0.5; else if (what < 0.5) o.rotation.y += a; else if (what < 0.6) o.visible = !o.visible; else if (what < 0.7) o.scale.y = 0.5 + a * 2; else if (what < 0.75) o.userData.def.collider = !o.userData.def.collider;
      else if (what < 0.8 && !w.bodies.some(([m]) => m === o) && o.parent === w.scene) { w.scene.remove(o); sys.objects.delete(o.name); o.traverse(c => sys.objects.delete(c.name)); }
      else if (what < 0.85) w.add('n' + f + '-' + k, w.scene, w.cube, [(a - 0.5) * 30, b * 2, (b - 0.5) * 30], [1, 1 + a, 1]);
      else { const blocked = { x: false, y: false, z: false }; sys.slide(o, new THREE.Vector3(a - 0.5, 0, b - 0.5), blocked, null); log.push(blocked.x, blocked.z); }
      if (what > 0.95) { sys.reset(); log.push(sys.touching(o, worldBox(o).expandByScalar(0.03)).join()); }
    }
    sys.reset();
    for (const [m, body] of w.bodies) {
      body.v.y -= 9.81 * dt; body.grounded = false; const blocked = { x: false, y: false, z: false };
      if (m.userData.def.collider) sys.slide(m, body.v.clone().multiplyScalar(dt), blocked, body); else m.position.addScaledVector(body.v, dt);
      for (const ax of ['x', 'y', 'z']) if (blocked[ax]) body.v[ax] = -body.v[ax] * body.bounce;
      sys.forget(m); log.push(m.position.x, m.position.y, m.position.z, body.grounded);
    }
  }
  return log;
}
for (const seed of [1, 2, 3, 4, 5, 6]) {
  const A = old(), B = grid(), a = play(A, world(A, seed, 150, 30), 240), b = play(B, world(B, seed, 150, 30), 240);
  let first = a.length === b.length ? -1 : 0; for (let i = 0; i < a.length && first < 0; i++) if (!Object.is(a[i], b[i])) first = i;
  check(`Classique, monde ${seed} : grille et ancien calcul identiques au bit près`, first < 0, first < 0 ? `${a.length} valeurs` : `première différence à la valeur ${first} : ${a[first]} / ${b[first]}`);
}
{
  const time = make => { const s = make(), w = world(s, 9, 460, 60); play(s, w, 20); const t = performance.now(); play(s, w, 60); return (performance.now() - t) / 60; };
  const a = time(old), b = time(grid);
  check('Classique, 60 corps et 460 obstacles : plus rapide qu’avant', b < a, `${a.toFixed(2)} ms → ${b.toFixed(2)} ms par image`);
}
export { check, THREE };
if (process.argv[1] && process.argv[1].endsWith('test-physique.mjs')) { console.log(`${ok} réussis, ${bad} ratés`); process.exit(bad ? 1 : 0); }
