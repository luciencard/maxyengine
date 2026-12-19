// Regroupement : les objets de même forme et de même matière sont dessinés en une seule fois (InstancedMesh).
// Le jeu ne voit rien : chaque objet garde sa place dans la scène, sa matière et ses réglages. Les groupes n'existent que pendant le dessin.
// Un objet qui bouge reste dans son groupe ; un objet dont la matière change (couleur, texture…) en sort à l'image suivante.
// Dans le doute (transparence, squelette, shader particulier, objet déformé), l'objet est dessiné seul, comme avant.
import * as THREE from 'three';

const MIN = 3;            // en dessous, un groupe ne fait rien gagner
const LIGHT = 64;         // triangles : forme légère, un seul groupe pour tout le monde
const CELL = 24;          // mètres : les formes plus lourdes sont groupées par zone, pour ne pas dessiner ce qui est hors de l'écran
const WORTH = 16, REST = 60;   // moins de 16 dessins économisés : chercher les groupes coûte plus que ça ne rapporte, on regarde à nouveau 60 images plus tard
const ENTRY = Symbol('regroupement');
const base = THREE.Object3D.prototype, plain = THREE.Material.prototype;

// ---------- Matières ----------
const SKIP = new Set(['uuid', 'name', 'version', 'userData', '_listeners', 'id', 'type']);
function valueKey(v) {
  if (v === null || v === undefined || typeof v === 'function') return '';
  if (typeof v !== 'object') return String(v);
  if (v.isTexture) return 't' + v.id;
  if (v.isColor) return `${v.r},${v.g},${v.b}`;
  if (typeof v.toArray === 'function') return v.toArray().join();
  return JSON.stringify(v);
}
/** Deux matières qui ont la même clé donnent la même image. */
function fullKey(m) { let k = m.type; for (const p of Object.keys(m)) if (!SKIP.has(p)) k += '|' + valueKey(m[p]); return k; }
const groupable = m => m && (m.isMeshStandardMaterial || m.isMeshBasicMaterial || m.isMeshLambertMaterial || m.isMeshPhongMaterial) && !m.transparent && !m.alphaHash && !(m.transmission > 0)
  && m.onBeforeCompile === plain.onBeforeCompile && m.onBeforeRender === plain.onBeforeRender && m.customProgramCacheKey === plain.customProgramCacheKey && !(m.clippingPlanes && m.clippingPlanes.length);
/** Les réglages qu'un script change d'habitude, relus à chaque image. Les autres sont relus à tour de rôle (voir TURN). */
function quick(m, s) {
  const c = m.color, e = m.emissive; let i = 0, same = true;
  const put = v => { if (s[i] !== v) { s[i] = v; same = false; } i++; };
  put(m.version); put(m.visible); put(m.side); put(m.transparent); put(m.opacity); put(m.alphaTest); put(m.wireframe); put(m.depthTest); put(m.depthWrite);
  put(c.r); put(c.g); put(c.b); put(m.map); put(m.normalMap); put(m.roughness); put(m.metalness); put(m.envMap); put(m.envMapIntensity);
  put(e ? e.r : 0); put(e ? e.g : 0); put(e ? e.b : 0); put(m.emissiveIntensity); put(m.emissiveMap); put(m.roughnessMap); put(m.metalnessMap); put(m.aoMap);
  return same;
}
const TURN = 30;

/** À créer une fois par scène. begin() juste avant le dessin, end() juste après (même en cas d'erreur). */
export function batchScene(scene) {
  const root = new THREE.Group(); root.matrixAutoUpdate = false; root.name = '__groupes';
  const groups = new Map(), materials = new Map(), hidden = []; let frame = 0, open = false, keys = 0, rest = 0;
  const keyIds = new Map(), stats = { groups: 0, grouped: 0, alone: 0 };

  /** État d'une matière cette image : { id (0 : ne se regroupe pas) }. */
  function material(m) {
    let r = materials.get(m);
    if (!r) materials.set(m, r = { id: 0, seen: -1, state: [], turn: keys++ % TURN, key: '' });
    if (r.seen === frame) return r;
    const first = r.seen < 0; r.seen = frame;
    if (!groupable(m)) { r.id = 0; r.key = ''; return r; }
    if (!quick(m, r.state) || first || !r.key || frame % TURN === r.turn) {
      const key = fullKey(m); if (key !== r.key) { r.key = key; let id = keyIds.get(key); if (!id) keyIds.set(key, id = keyIds.size + 1); r.id = id; }
    }
    return r;
  }
  const triangles = g => (g.index ? g.index.count : g.attributes.position.count) / 3;
  const fits = o => o.isMesh && !o.isSkinnedMesh && !o.isInstancedMesh && !o.isBatchedMesh && !Array.isArray(o.material) && o.frustumCulled && !o.customDepthMaterial && !o.customDistanceMaterial
    && o.onBeforeRender === base.onBeforeRender && o.onAfterRender === base.onAfterRender && o.onBeforeShadow === base.onBeforeShadow && o.onAfterShadow === base.onAfterShadow
    && o.geometry.attributes.position && !o.geometry.isInstancedBufferGeometry && !o.geometry.morphAttributes.position && o.geometry.drawRange.start === 0 && o.geometry.drawRange.count === Infinity;
  /** Objet penché par un parent étiré, ou en miroir : le calcul des groupes donnerait un autre éclairage. */
  function straight(e) {
    const ax = e[0], ay = e[1], az = e[2], bx = e[4], by = e[5], bz = e[6], cx = e[8], cy = e[9], cz = e[10];
    const a = ax * ax + ay * ay + az * az, b = bx * bx + by * by + bz * bz, c = cx * cx + cy * cy + cz * cz, t = 1e-8;
    const ab = ax * bx + ay * by + az * bz, ac = ax * cx + ay * cy + az * cz, bc = bx * cx + by * cy + bz * cz;
    return a > 0 && b > 0 && c > 0 && ab * ab <= t * a * b && ac * ac <= t * a * c && bc * bc <= t * b * c
      && ax * (by * cz - bz * cy) - ay * (bx * cz - bz * cx) + az * (bx * cy - by * cx) > 0;
  }

  // ---------- Groupes ----------
  // Un groupe : des entrées (une par objet), et un InstancedMesh quand elles sont assez nombreuses.
  function leave(e) {
    const g = e.group; if (!g) return;
    const last = g.list.pop(); if (last !== e) { g.list[e.slot] = last; last.slot = e.slot; write(g, last); }
    e.group = null; g.dirty = true; if (!g.list.length) { drop(g); groups.delete(g.key); }
  }
  function drop(g) { if (g.mesh) { root.remove(g.mesh); g.mesh.dispose(); g.mesh = null; } }
  function write(g, e) { if (g.mesh) { g.mesh.instanceMatrix.array.set(e.m, e.slot * 16); g.from = Math.min(g.from, e.slot); g.to = Math.max(g.to, e.slot + 1); } g.dirty = true; }
  function join(e, key, o) {
    let g = groups.get(key); if (!g) groups.set(key, g = { key, list: [], mesh: null, from: Infinity, to: 0, dirty: true, sphere: new THREE.Sphere() });
    e.group = g; e.slot = g.list.length; g.list.push(e); g.model = o; write(g, e);
  }
  function settle(g) {
    const n = g.list.length; if (n < MIN) { drop(g); return; }
    const o = g.list[0].o;
    if (!g.mesh || g.mesh.instanceMatrix.count < n) {
      drop(g); g.mesh = new THREE.InstancedMesh(o.geometry, o.material, Math.max(16, Math.ceil(n * 1.5))); g.mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      g.mesh.matrixAutoUpdate = false; g.mesh.boundingSphere = g.sphere; root.add(g.mesh);
      for (const e of g.list) g.mesh.instanceMatrix.array.set(e.m, e.slot * 16); g.from = 0; g.to = n;
    }
    const m = g.mesh; m.count = n; m.geometry = o.geometry; m.material = o.material; m.castShadow = o.castShadow; m.receiveShadow = o.receiveShadow; m.renderOrder = o.renderOrder; m.layers.mask = g.list[0].mask;
    if (g.to > g.from) { const a = m.instanceMatrix; a.clearUpdateRanges(); a.addUpdateRange(g.from * 16, (Math.min(g.to, n) - g.from) * 16); a.needsUpdate = true; g.from = Infinity; g.to = 0; }
    if (g.dirty) {
      // Zone occupée par le groupe : milieu de ses objets, puis le rayon qui les contient tous
      let x0 = Infinity, y0 = Infinity, z0 = Infinity, x1 = -Infinity, y1 = -Infinity, z1 = -Infinity;
      for (const e of g.list) { x0 = Math.min(x0, e.x - e.r); y0 = Math.min(y0, e.y - e.r); z0 = Math.min(z0, e.z - e.r); x1 = Math.max(x1, e.x + e.r); y1 = Math.max(y1, e.y + e.r); z1 = Math.max(z1, e.z + e.r); }
      const c = g.sphere.center.set((x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2); let r = 0; for (const e of g.list) r = Math.max(r, Math.hypot(e.x - c.x, e.y - c.y, e.z - c.z) + e.r);
      g.sphere.radius = r * 1.0001; g.dirty = false;
    }
  }

  function look(o) {
    let e = o[ENTRY];
    if (!e) { e = { o, m: new Float64Array(16), group: null, slot: 0, seen: 0, mask: 0, geometry: null, mat: 0, flags: -1, order: 0, fits: false, straight: false, x: 0, y: 0, z: 0, r: 0, gid: 0, tri: 0, gv: -1 }; Object.defineProperty(o, ENTRY, { value: e, configurable: true }); }
    e.seen = frame;
    const ok = fits(o), mat = ok ? material(o.material) : null;
    if (!ok || !mat.id) { if (e.group) leave(e); e.flags = -1; stats.alone++; return; }
    const g = o.geometry, flags = (o.castShadow ? 1 : 0) + (o.receiveShadow ? 2 : 0), w = o.matrixWorld.elements, gv = g.attributes.position.version ?? 0; let moved = e.geometry !== g || e.flags < 0 || e.gv !== gv;
    if (!moved) for (let i = 0; i < 16; i++) if (e.m[i] !== w[i]) { moved = true; break; }
    const changed = e.geometry !== g || e.mat !== mat.id || e.flags !== flags || e.order !== o.renderOrder || e.mask !== o.layers.mask;
    if (moved) {
      e.m.set(w); e.straight = straight(w);
      if (g.boundingSphere === null) g.computeBoundingSphere();
      const c = g.boundingSphere.center;
      e.x = w[0] * c.x + w[4] * c.y + w[8] * c.z + w[12]; e.y = w[1] * c.x + w[5] * c.y + w[9] * c.z + w[13]; e.z = w[2] * c.x + w[6] * c.y + w[10] * c.z + w[14];
      e.r = g.boundingSphere.radius * Math.sqrt(Math.max(w[0] * w[0] + w[1] * w[1] + w[2] * w[2], w[4] * w[4] + w[5] * w[5] + w[6] * w[6], w[8] * w[8] + w[9] * w[9] + w[10] * w[10]));
    }
    if (changed) { e.geometry = g; e.mat = mat.id; e.flags = flags; e.order = o.renderOrder; e.mask = o.layers.mask; e.tri = triangles(g); }
    e.gv = gv;
    if (!e.straight || !Number.isFinite(e.r)) { if (e.group) leave(e); stats.alone++; return; }
    if (changed || moved || !e.group) {
      const zone = e.tri <= LIGHT ? '' : `|${Math.floor(e.x / CELL)},${Math.floor(e.y / CELL)},${Math.floor(e.z / CELL)}`;
      if (changed || !e.group || zone !== e.zone) { if (e.group) leave(e); e.zone = zone; join(e, `${g.id}|${e.mat}|${flags}|${e.order}|${e.mask}${zone}`, o); }
      else write(e.group, e);
    }
  }

  function begin() {
    if (open) end();
    if (rest > 0 && !api.always) { rest--; return; }
    frame++; stats.alone = stats.grouped = stats.groups = 0;
    scene.traverseVisible(o => { if (o.isMesh) look(o); });
    let saved = 0; for (const g of groups.values()) { let n = 0; for (const e of g.list) if (e.seen === frame) n++; if (n >= MIN) saved += n - 1; }
    if (saved < WORTH && !api.always) { rest = REST; materials.clear(); for (const g of groups.values()) { drop(g); for (const e of g.list) { e.group = null; e.flags = -1; } } groups.clear(); return; }
    open = true;
    for (const g of [...groups.values()]) {
      for (let i = g.list.length - 1; i >= 0; i--) if (g.list[i] && g.list[i].seen !== frame) leave(g.list[i]);   // retiré ou caché
      if (!g.list.length) continue;
      settle(g);
      if (!g.mesh) { stats.alone += g.list.length; continue; }
      stats.groups++; stats.grouped += g.list.length;
      for (const e of g.list) { hidden.push(e); e.o.layers.mask = 0; }
    }
    if (frame % 600 === 0) for (const [m, r] of materials) if (r.seen < frame - 600) materials.delete(m);
    scene.children.push(root);
  }
  function end() {
    if (!open) return;
    open = false;
    const i = scene.children.lastIndexOf(root); if (i >= 0) scene.children.splice(i, 1);
    for (const e of hidden) e.o.layers.mask = e.mask;
    hidden.length = 0;
  }
  const api = { begin, end, stats, always: false, dispose() { end(); for (const g of groups.values()) drop(g); groups.clear(); materials.clear(); } };
  return api;
}
