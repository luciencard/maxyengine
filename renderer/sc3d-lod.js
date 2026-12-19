// LOD : un modèle lourd vu de loin est dessiné avec moins de triangles. Réglage de la scène : environment.lod.
// Le choix se fait sur l'écran, pas en mètres : une version allégée ne sert que si son écart avec l'original fait moins d'un pixel.
// Les scripts, la souris et la physique gardent le modèle complet : l'échange ne dure que le temps du dessin.
import * as THREE from 'three';
import { arrays } from './sc3d-pick.js';

const MIN = 1500, PIXEL = 0.9, BACK = 1.1;
const levels = new WeakMap(), waiting = new Map(); let worker = null, broken = false, next = 0;
function copy(a, size) {
  if (!a || a.itemSize < size) return null;
  const out = new Float32Array(a.count * size); for (let i = 0; i < a.count; i++) for (let k = 0; k < size; k++) out[i * size + k] = a.getComponent(i, k); return out;
}
/** Versions allégées d'une géométrie : null tant qu'elles ne sont pas prêtes (calculées une seule fois). */
function levelsOf(g) {
  const e = levels.get(g), version = g.attributes.position.version ?? 0;
  if (e) return e.version === version ? e.list : null;
  if (broken) return null;
  try { if (!worker) { worker = new Worker(new URL('./sc3d-lod-worker.js', import.meta.url), { type: 'module' }); worker.onmessage = done; worker.onerror = () => { broken = true; waiting.clear(); }; } } catch { broken = true; return null; }
  const entry = { version, list: null }, a = arrays(g); levels.set(g, entry);
  if (!a || !a.index) return null;
  const normal = copy(g.attributes.normal, 3), uv = copy(g.attributes.uv, 2);
  waiting.set(++next, { g, entry }); worker.postMessage({ id: next, pos: a.pos, normal, uv, index: a.index }, [a.pos.buffer, a.index.buffer, ...[normal, uv].filter(Boolean).map(x => x.buffer)]);
  return null;
}
function done({ data }) {
  const w = waiting.get(data.id); waiting.delete(data.id); if (!w) return;
  w.entry.list = data.levels.map(l => {
    const g = new THREE.BufferGeometry(); for (const k in w.g.attributes) g.setAttribute(k, w.g.attributes[k]);      // mêmes sommets en mémoire, seule la liste des triangles change
    g.setIndex(new THREE.BufferAttribute(l.index, 1)); if (!w.g.boundingSphere) w.g.computeBoundingSphere(); g.boundingSphere = w.g.boundingSphere.clone(); g.boundingBox = w.g.boundingBox && w.g.boundingBox.clone();
    return { geometry: g, error: l.error };
  });
}
export const levelsFor = g => (levels.get(g) || {}).list;
export const lodReady = () => waiting.size === 0;

/** À créer une fois par scène. begin(camera, hauteur en pixels) avant le dessin, end() après. */
export function lodScene(scene) {
  const state = new WeakMap(), swapped = [], used = new Set(), stats = { light: 0 }, eye = new THREE.Vector3();
  const heavy = o => o.isMesh && !o.isSkinnedMesh && !o.isInstancedMesh && !o.isBatchedMesh && !Array.isArray(o.material) && o.geometry.index && o.geometry.index.count >= MIN * 3 && !o.geometry.morphAttributes.position
    && o.geometry.drawRange.start === 0 && o.geometry.drawRange.count === Infinity && o.raycast === THREE.Mesh.prototype.raycast && o.material.onBeforeCompile === THREE.Material.prototype.onBeforeCompile;
  function end() { for (const s of swapped) s.o.geometry = s.full; swapped.length = 0; }
  return {
    stats, end,
    begin(camera, height) {
      end(); stats.light = 0; eye.setFromMatrixPosition(camera.matrixWorld);
      const px = camera.isPerspectiveCamera ? height / (2 * Math.tan(THREE.MathUtils.degToRad(camera.getEffectiveFOV()) / 2)) : height * camera.zoom / Math.max(1e-6, camera.top - camera.bottom);
      scene.traverseVisible(o => {
        if (!heavy(o)) return;
        const list = levelsOf(o.geometry); if (!list || !list.length) return;
        const g = o.geometry; if (g.boundingSphere === null) g.computeBoundingSphere();
        const c = g.boundingSphere.center, w = o.matrixWorld.elements, scale = o.matrixWorld.getMaxScaleOnAxis();
        const x = w[0] * c.x + w[4] * c.y + w[8] * c.z + w[12] - eye.x, y = w[1] * c.x + w[5] * c.y + w[9] * c.z + w[13] - eye.y, z = w[2] * c.x + w[6] * c.y + w[10] * c.z + w[14] - eye.z;
        const near = camera.isPerspectiveCamera ? Math.max(camera.near, Math.hypot(x, y, z) - g.boundingSphere.radius * scale) : 1;
        const was = state.get(o) ?? -1; let pick = -1;
        for (let i = list.length - 1; i >= 0; i--) if (list[i].error * scale * px / near < (i <= was ? BACK : PIXEL)) { pick = i; break; }
        if (pick !== was) state.set(o, pick);
        if (pick < 0) return;
        swapped.push({ o, full: g }); o.geometry = list[pick].geometry; used.add(list[pick].geometry); stats.light++;
      });
    },
    dispose() { end(); for (const g of used) g.dispose(); used.clear(); }
  };
}
