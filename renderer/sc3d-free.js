// Mémoire graphique : rend ce qu'une scène fermée (ou un objet supprimé) est seul à utiliser.
// « dispose » ne casse rien : three.js renvoie la donnée à la carte graphique si elle sert encore plus tard.

const textureOf = v => (v && v.isTexture ? v : null);
function eachMaterial(o, fn) {
  for (const m of [].concat(o.material || [])) if (m && m.isMaterial) fn(m);
  for (const k of ['customDepthMaterial', 'customDistanceMaterial']) if (o[k]) fn(o[k]);
  if (o.userData && o.userData.march && o.userData.march.isMaterial) fn(o.userData.march);     // nuages en volume : seconde matière
}
function eachTexture(m, fn) {
  for (const k in m) { const t = textureOf(m[k]); if (t) fn(t); }
  if (m.uniforms) for (const k in m.uniforms) { const v = m.uniforms[k] && m.uniforms[k].value; for (const x of Array.isArray(v) ? v : [v]) if (textureOf(x)) fn(x); }
}
/** Tout ce qu'un arbre d'objets utilise. */
export function usedBy(roots) {
  const geometries = new Set(), materials = new Set(), textures = new Set(), others = new Set();
  const visit = o => {
    if (o.geometry && o.geometry.isBufferGeometry) geometries.add(o.geometry);
    eachMaterial(o, m => { if (!materials.has(m)) { materials.add(m); eachTexture(m, t => textures.add(t)); } });
    if (o.isSkinnedMesh && o.skeleton) others.add(o.skeleton);                                  // texture des os
    if (o.isLight || o.isInstancedMesh || o.isBatchedMesh || o.isLensflare) others.add(o);       // images d'ombre, tableaux d'instances
    if (o.isScene) for (const t of [o.background, o.environment]) if (textureOf(t)) textures.add(t);
  };
  for (const r of roots) if (r) r.traverse(visit);
  return { geometries, materials, textures, others };
}
/** Un monde (buildWorld) entier : ses objets, son ciel, et les images calculées pour l'eau, les nuages et les reflets. */
function worldUse(world) {
  const u = usedBy([world.scene, world.envScene, world.sim && world.sim.scene]);
  if (world.cielCarte) { const C = world.cielCarte; for (const x of [C.nuages, C.fini, C.mat, C.sc.children[0].geometry]) u.others.add(x); }
  world.scene.traverse(o => { if (o.userData.freeGpu) u.others.add({ dispose: o.userData.freeGpu }); });
  if (world.envRT) u.others.add(world.envRT);
  if (world.pmrem) u.others.add(world.pmrem);
  if (world.air) u.others.add(world.air);
  if (world.sim && world.sim.a) { u.others.add(world.sim.a); u.others.add(world.sim.b); }
  return u;
}
const drop = x => { try { if (x.dispose) x.dispose(); } catch (e) { console.warn('Mémoire graphique :', e); } };
/** Ferme un monde. `keep` : le monde affiché maintenant ; ce qu'il utilise aussi reste en place. */
export function freeWorld(world, keep) {
  const u = worldUse(world), k = keep ? worldUse(keep) : null;
  for (const kind of ['others', 'geometries', 'materials', 'textures']) for (const x of u[kind]) if (!k || !k[kind].has(x)) drop(x);
}
/**
 * Objets supprimés pendant le jeu : rend leurs modèles 3D et leurs textures propres. Ce qui vient d'un fichier ou d'une forme
 * commune (shared) reste prêt pour le prochain objet, et les matières aussi : les refaire demanderait de recompiler.
 */
export function freeObjects(list, scene, shared) {
  const gone = list.filter(o => { let p = o; while (p.parent) p = p.parent; return p !== scene; });
  if (!gone.length) return;
  const u = usedBy(gone), k = usedBy([scene]);
  for (const g of u.geometries) if (!k.geometries.has(g) && !shared.has(g)) drop(g);
  for (const x of u.others) if (!k.others.has(x)) drop(x);
}
/** Note comme communes les données d'un modèle chargé. */
export function markShared(root, shared) { root.traverse(o => { if (o.geometry) shared.add(o.geometry); }); }
