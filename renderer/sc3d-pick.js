// Visée : quel objet est sous la souris (ou devant une manette VR).
// Même réponse que Raycaster.intersectObjects, mais sans tester tous les triangles : les gros modèles ont un arbre de boîtes, calculé une seule fois
// par sc3d-bvh-worker.js. Tant qu'il n'est pas prêt (ou si le modèle change), le calcul normal de three.js est utilisé.
import * as THREE from 'three';

const MIN = 500;                  // en dessous, tester tous les triangles coûte moins cher que l'arbre
const trees = new WeakMap();      // géométrie : { pv, iv, tree, at }
const waiting = new Map();
let worker = null, broken = false, next = 0;

function start() {
  if (worker || broken) return worker;
  try {
    worker = new Worker(new URL('./sc3d-bvh-worker.js', import.meta.url));
    worker.onmessage = ({ data }) => { const e = waiting.get(data.id); waiting.delete(data.id); if (e) e.tree = data.error ? null : data; };
    worker.onerror = () => { broken = true; worker = null; waiting.clear(); };
  } catch { broken = true; }
  return worker;
}
const versions = g => [g.attributes.position.isInterleavedBufferAttribute ? g.attributes.position.data.version : g.attributes.position.version, g.index ? g.index.version : -1];
/** Positions et index en tableaux simples ; null si la géométrie a une forme particulière. */
export function arrays(g) {
  const p = g.attributes.position; let pos;
  if (!p || p.itemSize !== 3) return null;
  if (p.array instanceof Float32Array && !p.isInterleavedBufferAttribute && !p.normalized) pos = p.array.slice(0, p.count * 3);
  else { pos = new Float32Array(p.count * 3); for (let i = 0; i < p.count; i++) { pos[i * 3] = p.getX(i); pos[i * 3 + 1] = p.getY(i); pos[i * 3 + 2] = p.getZ(i); } }
  return { pos, index: g.index ? Uint32Array.from(g.index.array.subarray(0, g.index.count)) : null };
}
function treeOf(g) {
  const [pv, iv] = versions(g), e = trees.get(g), now = performance.now();
  if (e && e.pv === pv && e.iv === iv) return e.tree;
  if (e && now - e.at < 2000) return null;      // sol creusé en continu : pas de nouveau calcul à chaque image
  if (!start()) return null;
  const a = arrays(g), entry = { pv, iv, tree: null, at: now };
  trees.set(g, entry);
  if (a) { waiting.set(++next, entry); worker.postMessage({ id: next, pos: a.pos, index: a.index }, a.index ? [a.pos.buffer, a.index.buffer] : [a.pos.buffer]); }
  return null;
}
/** Pour les essais : donne un arbre déjà calculé. */
export function setTree(g, tree) { const [pv, iv] = versions(g); trees.set(g, { pv, iv, tree, at: 0 }); }
const meshRaycast = THREE.Mesh.prototype.raycast, nothing = THREE.Object3D.prototype.raycast;
const simple = o => o.isMesh && o.raycast === meshRaycast && !o.isSkinnedMesh && !o.isInstancedMesh && !o.isBatchedMesh && o.material && !Array.isArray(o.material)
  && o.geometry.attributes.position && !o.geometry.morphAttributes.position && o.geometry.drawRange.start === 0 && o.geometry.drawRange.count === Infinity;
const size = g => (g.index ? g.index.count : g.attributes.position.count) / 3;
/** Prépare les arbres des gros modèles, sans attendre. */
export function prepare(roots) { for (const r of roots) r.traverse(o => { if (simple(o) && size(o.geometry) >= MIN) treeOf(o.geometry); }); }
/** Vrai quand plus aucun arbre n'est en cours de calcul. */
export const ready = () => waiting.size === 0;

const _ray = new THREE.Ray(), _inv = new THREE.Matrix4(), _hit = new THREE.Vector3(), _a = new THREE.Vector3(), _b = new THREE.Vector3(), _c = new THREE.Vector3(), _p = new THREE.Vector3();
const _stack = new Uint32Array(256), _n = new THREE.Vector3(), _nm = new THREE.Matrix3();
/** Dernier point trouvé par pickObject : maillage, distance, et normale dans le monde. */
export const lastHit = { mesh: null, distance: 0, normal: new THREE.Vector3() };
/** Distance du premier triangle touché, ou `best` si rien n'est plus proche. */
function cast(o, tree, raycaster, best) {
  const g = o.geometry, from = raycaster.ray.origin;
  _ray.copy(raycaster.ray).applyMatrix4(_inv.copy(o.matrixWorld).invert());
  const { box, meta, order } = tree, pos = g.attributes.position, idx = g.index, side = o.material.side;
  const d = _ray.direction, ox = _ray.origin.x, oy = _ray.origin.y, oz = _ray.origin.z, ix = 1 / d.x, iy = 1 / d.y, iz = 1 / d.z;
  // Distance le long du rayon en repère local ; `scale` la ramène en mètres du monde
  const scale = _p.copy(_ray.origin).add(d).applyMatrix4(o.matrixWorld).distanceTo(from);
  let limit = best / scale;
  const enter = n => {
    const k = n * 6; let lo = 0, hi = limit * 1.000001 + 1e-6;
    let t1 = (box[k] - ox) * ix, t2 = (box[k + 3] - ox) * ix; if (t1 === t1 && t2 === t2) { lo = Math.max(lo, Math.min(t1, t2)); hi = Math.min(hi, Math.max(t1, t2)); }
    t1 = (box[k + 1] - oy) * iy; t2 = (box[k + 4] - oy) * iy; if (t1 === t1 && t2 === t2) { lo = Math.max(lo, Math.min(t1, t2)); hi = Math.min(hi, Math.max(t1, t2)); }
    t1 = (box[k + 2] - oz) * iz; t2 = (box[k + 5] - oz) * iz; if (t1 === t1 && t2 === t2) { lo = Math.max(lo, Math.min(t1, t2)); hi = Math.min(hi, Math.max(t1, t2)); }
    return lo <= hi * 1.000001 + 1e-6 ? lo : Infinity;      // marge : les boîtes sont en 32 bits
  };
  let top = 0; _stack[top++] = 0;
  while (top) {
    const n = _stack[--top]; if (enter(n) === Infinity) continue;
    const first = meta[n * 2], count = meta[n * 2 + 1];
    if (!count) { const l = n + 1, tl = enter(l), tr = enter(first); if (tl <= tr) { if (tr !== Infinity) _stack[top++] = first; if (tl !== Infinity) _stack[top++] = l; } else { if (tl !== Infinity) _stack[top++] = l; _stack[top++] = first; } continue; }
    for (let i = first; i < first + count; i++) {
      const t = order[i] * 3;
      _a.fromBufferAttribute(pos, idx ? idx.getX(t) : t); _b.fromBufferAttribute(pos, idx ? idx.getX(t + 1) : t + 1); _c.fromBufferAttribute(pos, idx ? idx.getX(t + 2) : t + 2);
      const h = side === THREE.BackSide ? _ray.intersectTriangle(_c, _b, _a, true, _hit) : _ray.intersectTriangle(_a, _b, _c, side === THREE.FrontSide, _hit);
      if (!h) continue;
      const dist = from.distanceTo(_hit.applyMatrix4(o.matrixWorld));
      if (dist >= raycaster.near && dist < best) { best = dist; limit = best / scale; _n.crossVectors(_c.sub(_b), _a.sub(_b)); }
    }
  }
  return best;
}
/** Distance à laquelle le rayon entre dans la sphère du maillage ; Infinity s'il passe à côté. */
function reach(o, ray) {
  const g = o.geometry; if (g.boundingSphere === null) g.computeBoundingSphere();
  const c = g.boundingSphere.center, e = o.matrixWorld.elements, from = ray.origin, d = ray.direction;
  const r2 = g.boundingSphere.radius ** 2 * Math.max(e[0] * e[0] + e[1] * e[1] + e[2] * e[2], e[4] * e[4] + e[5] * e[5] + e[6] * e[6], e[8] * e[8] + e[9] * e[9] + e[10] * e[10]);
  const x = e[0] * c.x + e[4] * c.y + e[8] * c.z + e[12] - from.x, y = e[1] * c.x + e[5] * c.y + e[9] * c.z + e[13] - from.y, z = e[2] * c.x + e[6] * c.y + e[10] * c.z + e[14] - from.z;
  const dist2 = x * x + y * y + z * z; if (dist2 <= r2) return 0;
  const t = x * d.x + y * d.y + z * d.z; if (t < 0) return Infinity;
  const h = r2 * 1.000001 - (dist2 - t * t); return h < 0 ? Infinity : Math.max(0, (t - Math.sqrt(h)) * 0.999999);
}
const _hits = [], _found = [];
/**
 * Premier objet touché. roots : objets du jeu ; owner(maillage) : l'objet du jeu auquel il appartient, ou null s'il ne compte pas (caché).
 * Les maillages sont testés du plus proche au plus loin : dès qu'un triangle est touché, tout ce qui est derrière est ignoré.
 */
export function pickObject(raycaster, roots, owner) {
  let best = raycaster.far, found = null, rank = 0; const far = raycaster.far, seen = new Set();
  _found.length = 0;
  const visit = o => {
    if (seen.has(o)) return; seen.add(o);
    if (o.layers.test(raycaster.layers)) {
      if (o.isMesh && o.raycast === meshRaycast && !o.isSkinnedMesh && o.material && o.geometry.attributes.position) { const t = reach(o, raycaster.ray); if (t < far) _found.push({ o, t, n: _found.length }); }
      else if (o.raycast !== nothing && !(o.isSprite && !raycaster.camera)) _found.push({ o, t: 0, n: _found.length });      // lignes, points, eau, personnages animés : leur propre calcul. Une image toujours tournée vers la caméra (icônes de la vue Scène) ne se touche pas sans caméra
    }
    for (const c of o.children) visit(c);
  };
  for (const r of roots) visit(r);
  _found.sort((a, b) => a.t - b.t || a.n - b.n);
  try {
    for (const { o, t, n } of _found) {
      if (t > best) break;
      const who = owner(o); if (!who) continue;
      const tree = simple(o) && size(o.geometry) >= MIN ? treeOf(o.geometry) : null;
      // un peu plus loin que le meilleur : à distance égale, c'est l'objet le premier dans la liste qui gagne
      const limit = Math.min(far, best * 1.0000001); let d = Infinity;
      if (tree) d = cast(o, tree, raycaster, limit);
      else { raycaster.far = limit; _hits.length = 0; o.raycast(raycaster, _hits); for (const h of _hits) if (h.distance < d) { d = h.distance; if (h.face) _n.copy(h.face.normal); } }
      if (d < limit && (d < best || (d === best && found && n < rank))) { best = d; found = who; rank = n; lastHit.mesh = o; lastHit.distance = d; lastHit.normal.copy(_n).applyNormalMatrix(_nm.getNormalMatrix(o.matrixWorld)); }
    }
  } finally { raycaster.far = far; _hits.length = 0; _found.length = 0; }
  return found;
}
