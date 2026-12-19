// Ombres : une lampe ne redessine ses ombres que si quelque chose a changé pour elle (objet, squelette, modèle, matière, lampe).
// L'image est la même : une ombre ne dépend pas de la caméra. Dans le doute (cas non prévu), l'ombre est redessinée.
import * as THREE from 'three';

const _s = new THREE.Sphere(), _v = new THREE.Vector3();
const same = (a, b, o = 0) => { for (let i = 0; i < b.length; i++) if (a[o + i] !== b[i]) return false; return true; };

/** Ce qui compte pour l'ombre d'une matière (mêmes réglages que getDepthMaterial de three.js). */
function materialKey(m) {
  if (Array.isArray(m)) return m.map(materialKey).join('/');
  const cut = m.alphaTest > 0, tex = t => (t ? `${t.id}.${t.version}.${t.offset.x},${t.offset.y},${t.repeat.x},${t.repeat.y},${t.rotation}` : '');
  return `${m.visible}|${m.side}|${m.shadowSide}|${m.wireframe}|${cut ? `${m.alphaTest}|${tex(m.map)}|${tex(m.alphaMap)}` : ''}|${m.displacementMap ? `${tex(m.displacementMap)}|${m.displacementScale}|${m.displacementBias}` : ''}`;
}
/** Cas courant (une matière opaque) : comparaison directe, sans créer de texte à chaque image. */
function sameMaterial(o, r) {
  const m = o.material;
  if (r.mat !== m || Array.isArray(m) || r.alpha !== m.alphaTest || m.alphaTest > 0 || m.displacementMap || r.disp) return false;
  return r.vis === m.visible && r.side === m.side && r.shSide === m.shadowSide && r.wire === m.wireframe;
}
const noop = THREE.Object3D.prototype.onBeforeShadow;
const always = o => !!(o.customDepthMaterial || o.customDistanceMaterial || o.isBatchedMesh || o.onBeforeShadow !== noop || [].concat(o.material).some(m => m.clipShadows));
const version = a => (a ? (a.isInterleavedBufferAttribute ? a.data.version : a.version) : -1);

/** À appeler une fois par scène. Renvoie { force() : tout redessiner à la prochaine image, stats }. */
export function cacheShadows(scene) {
  const casters = new Map(), lamps = new Map(); let frame = 0, forced = true, current = null;
  const stats = { lamps: 0, drawn: 0 }, changed = [], before = scene.onBeforeRender, after = scene.onAfterRender;
  // Zones où une ombre a pu changer : une sphère, ou null quand on ne sait pas (toutes les lampes)
  const touch = (r, sphere) => changed.push(sphere ? r.sphere.clone() : null);
  const bounds = (o, r) => {
    if (!o.frustumCulled || o.isSkinnedMesh || o.isInstancedMesh || r.morph || always(o)) return false;
    if (o.geometry.boundingSphere === null) o.geometry.computeBoundingSphere();
    r.sphere.copy(o.geometry.boundingSphere).applyMatrix4(o.matrixWorld); return Number.isFinite(r.sphere.radius);
  };
  function caster(o) {
    const g = o.geometry, m = o.matrixWorld.elements; let r = casters.get(o), isNew = false;
    if (!r) { casters.set(o, r = { m: new Float64Array(16), sphere: new THREE.Sphere(), bounded: false, g: null, pv: 0, iv: 0, from: 0, count: 0, key: '', bones: null, morph: null, inst: -1, seen: 0 }); isNew = true; }
    r.seen = frame;
    const key = o.layers.mask === r.layers && sameMaterial(o, r) ? r.key : `${o.layers.mask}|${g.groups.length}|${materialKey(o.material)}`, pv = version(g.attributes.position), iv = version(g.index);
    let moved = isNew || !same(m, r.m), shape = isNew || r.g !== g || r.pv !== pv || r.iv !== iv || r.from !== g.drawRange.start || r.count !== g.drawRange.count;
    if (o.isSkinnedMesh && o.skeleton) {
      const b = o.skeleton.bones; if (!r.bones || r.bones.length !== b.length * 16) { r.bones = new Float64Array(b.length * 16); shape = true; }
      for (let i = 0; i < b.length; i++) if (b[i] && !same(r.bones, b[i].matrixWorld.elements, i * 16)) { r.bones.set(b[i].matrixWorld.elements, i * 16); shape = true; }
    }
    if (o.morphTargetInfluences && o.morphTargetInfluences.length) { if (!r.morph || r.morph.length !== o.morphTargetInfluences.length || !same(o.morphTargetInfluences, r.morph)) { r.morph = o.morphTargetInfluences.slice(); shape = true; } }
    if (o.isInstancedMesh) { const v = o.instanceMatrix.version * 1e6 + o.count; if (r.inst !== v) { r.inst = v; shape = true; } }
    if (!moved && !shape && r.key === key && !always(o)) return;
    if (!isNew) touch(r, r.bounded && !shape);          // là où il était
    r.m.set(m); r.g = g; r.pv = pv; r.iv = iv; r.from = g.drawRange.start; r.count = g.drawRange.count; r.key = key;
    const mt = o.material; r.layers = o.layers.mask; r.mat = mt; r.alpha = mt.alphaTest; r.disp = !!mt.displacementMap; r.vis = mt.visible; r.side = mt.side; r.shSide = mt.shadowSide; r.wire = mt.wireframe;
    r.bounded = bounds(o, r); touch(r, r.bounded && (!shape || isNew));   // là où il est
  }
  function lampKey(l) {
    const c = l.shadow.camera, s = l.shadow, e = l.matrixWorld.elements, t = l.target ? l.target.matrixWorld.elements : e;
    return [e[12], e[13], e[14], t[12], t[13], t[14], l.distance, l.angle, s.mapSize.x, s.mapSize.y, s.focus, s.aspect, c.left, c.right, c.top, c.bottom, c.near, c.far, c.zoom, c.fov].join();
  }
  const concerns = (l, s) => {
    if (!s) return true;
    if (l.isDirectionalLight) return l.shadow.getFrustum().intersectsSphere(s);
    const range = l.distance || l.shadow.camera.far; return _v.setFromMatrixPosition(l.matrixWorld).distanceTo(s.center) <= range + s.radius;
  };
  scene.onBeforeRender = function (renderer, sc, camera, target) {
    before.call(this, renderer, sc, camera, target);
    const sm = renderer.shadowMap;
    if (!sm.enabled || !sm.autoUpdate) return;           // reflet ou réfraction de l'eau : ombres déjà faites
    frame++; changed.length = 0; const lights = [];
    scene.traverseVisible(o => {
      if (o.isLight) { if (o.castShadow && o.shadow) lights.push(o); }
      else if (o.castShadow && o.geometry && o.material && (o.isMesh || o.isLine || o.isPoints)) caster(o);
    });
    for (const [o, r] of casters) if (r.seen !== frame) { touch(r, r.bounded); casters.delete(o); }   // retiré ou caché
    if (sm.type === THREE.VSMShadowMap) forced = true;   // ce type dessine aussi les objets qui reçoivent
    const view = camera.layers.mask; stats.lamps = lights.length; stats.drawn = 0;
    for (const l of lights) {
      const key = lampKey(l) + '|' + view + '|' + sm.type; let r = lamps.get(l);
      if (!r) lamps.set(l, r = { key: '', seen: -1 });
      const draw = forced || !l.shadow.map || r.key !== key || r.seen !== frame - 1 || changed.some(s => concerns(l, s));
      r.key = key; r.seen = frame; if (draw) stats.drawn++;
      if (r.auto === undefined) r.auto = l.shadow.autoUpdate;   // déjà retenu si le rendu précédent s'est arrêté sur une erreur
      l.shadow.autoUpdate = false; if (draw && r.auto) l.shadow.needsUpdate = true;
    }
    for (const [l, r] of lamps) if (r.seen !== frame) lamps.delete(l);
    forced = false; current = lights;
  };
  scene.onAfterRender = function (renderer, sc, camera) {
    after.call(this, renderer, sc, camera);
    if (!renderer.shadowMap.autoUpdate || !current) return;
    for (const l of current) { const r = lamps.get(l); if (r && r.auto !== undefined) { l.shadow.autoUpdate = r.auto; r.auto = undefined; } }
    current = null;
  };
  return { force: () => { forced = true; }, stats };
}
