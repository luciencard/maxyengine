// ScratchCode 3D : code partagé entre la vue Scène de l'éditeur et le moteur de jeu.
// Une scène est un fichier JSON (scenes/*.scene) : { environment, objects: [...] }.
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { OBJLoader } from 'three/addons/loaders/OBJLoader.js';
import { FBXLoader } from 'three/addons/loaders/FBXLoader.js';
import { STLLoader } from 'three/addons/loaders/STLLoader.js';
import { PLYLoader } from 'three/addons/loaders/PLYLoader.js';
import { RGBELoader } from 'three/addons/loaders/RGBELoader.js';
import { ColladaLoader } from 'three/addons/loaders/ColladaLoader.js';
import * as SkeletonUtils from 'three/addons/utils/SkeletonUtils.js';
import { applyNature, buildWater, defaultNature, defaultWater, buildTree, defaultTree, terrainMaterial, setSkyEffect, updateNature as natureImage, waterAt, WEATHER } from './sc3d-nature.js';
import { majSons, fermeSons } from './sc3d-sons.js';
/** À chaque image : la nature, puis ses sons (seulement en jeu et si la scène les demande). */
export function updateNature(world, dt, o = {}) { natureImage(world, dt, o); majSons(world, dt, o, { waterAt, meteo: WEATHER, sol: (x, z) => { let h = null; for (const t of world.sons.terrains) { const y = terrainHeightWorld(t, x, z); if (y != null && (h == null || y > h)) h = y; } return h; } }); }
import { buildRock, defaultRock, rockHalves, ROCK_STYLES } from './sc3d-rock.js';
import { freeWorld as freeAll, freeObjects, markShared } from './sc3d-free.js';
export { pickObject, prepare as preparePick } from './sc3d-pick.js';
export { cacheShadows } from './sc3d-shadows.js';
export { batchScene } from './sc3d-batch.js';
export { lodScene, lodReady } from './sc3d-lod.js';
export { collisionGrid } from './sc3d-grid.js';
export { pathSearch, pathLength, walkers } from './sc3d-nav.js';
import { defaultPost, drawWorld, setImageEffect as effetImage, POST_NAMES } from './sc3d-post.js';
export { defaultPost, drawWorld, POST_NAMES };
/** Règle pendant le jeu un effet d'image (halo, air, flaques…) ou un effet de la nature (aurore, arc-en-ciel, éclair, nuages, marée, plancton). */
export function setImageEffect(world, name, value) { return setSkyEffect(world, name, value) || effetImage(world, name, value); }
export { loadRapier, rapierWorld } from './sc3d-rapier.js';
import { Particles, PARTICLE_PRESETS, PARTICLE_NAMES, particlePreset, updateEffects } from './sc3d-fx.js';
export { PARTICLE_PRESETS, PARTICLE_NAMES, particlePreset, Particles, updateEffects };
import { keepDry } from './sc3d-weather.js';
import { pickObject, lastHit } from './sc3d-pick.js';
import { PRESETS2, heights2, relief, hollows } from './sc3d-terrain.js';
import { applique, couches, enregistre, peint, remplit } from './sc3d-peinture.js';
import { Plantes, PLANTES, plante, hauteurPlante } from './sc3d-plantes.js';
import { eauDouce } from './sc3d-rivieres.js';
export { PLANTES, plante, hauteurPlante };
import { setCascades } from './sc3d-cascades.js';
import { loadKtx2, ktx2ForModels } from './sc3d-ktx2.js';
export { buildRock, defaultRock, rockHalves, ROCK_STYLES };
export { waterAt, splash, trail, spray, setWeather, setTime, timeOfDay, setWaveHeight, setWavesOn, WEATHER_NAMES, defaultNature, defaultWater, SEA_STATES, SEA_NAMES, seaState, setWind, windAt, defaultTree, TREE_SPECIES, setOrigin, buildTree, isUnderwater, disturb, frappeEclair, CLOUD_TYPES, WATER_TYPES, WATER_TYPE_NAMES, waterType, setSkyEffect } from './sc3d-nature.js';

export { THREE };

export const MODEL_EXT = ['glb', 'gltf', 'obj', 'fbx', 'stl', 'ply', 'dae'];
export const IMAGE_EXT = ['png', 'jpg', 'jpeg', 'webp', 'gif', 'svg'];
/** Images utilisables sur un objet 3D : les KTX2 ne servent pas en 2D. */
export const TEXTURE_EXT = [...IMAGE_EXT, 'ktx2'];
export const SOUND_EXT = ['mp3', 'wav', 'ogg', 'm4a'];
export const SHAPES = ['cube', 'sphere', 'cylinder', 'cone', 'capsule', 'plane', 'torus'];
export const SHAPE_NAMES = { cube: 'Cube', sphere: 'Sphère', cylinder: 'Cylindre', cone: 'Cône', capsule: 'Capsule', plane: 'Plan', torus: 'Tore' };
export const extOf = p => String(p).split('.').pop().toLowerCase();

export function newId() {
  return Math.random().toString(36).slice(2, 10);
}

export function defaultEnvironment() {
  return {
    skyTop: '#5d9fe8', skyBottom: '#dcecfb', ambient: 0.55,
    sun: { color: '#fff6e5', intensity: 1.6, direction: [-0.6, -1, -0.4], shadows: true },
    fog: { enabled: false, color: '#dcecfb', near: 40, far: 160 },
    gravity: 9.81,
    nature: defaultNature(), post: defaultPost()
  };
}

export function defaultObject(kind, name, extra = {}) {
  const o = {
    id: newId(), name: name || kind, kind, parent: null, active: true,
    position: [0, 0, 0], rotation: [0, 0, 0], scale: [1, 1, 1], script: '', collider: !['light', 'camera', 'empty', 'particles', 'water'].includes(kind),
    rigidbody: { enabled: false, gravity: 1, bounce: 0 }
  };
  if (SHAPES.includes(kind)) o.mesh = { color: '#c9ccd4', texture: '', opacity: 1, metalness: 0, roughness: 0.75, castShadow: true, receiveShadow: true };
  if (kind === 'model') o.model = '';
  if (kind === 'light') o.light = { type: 'point', color: '#ffffff', intensity: 2, range: 12 };
  if (kind === 'camera') o.camera = { fov: 60, main: true };
  if (kind === 'plane') o.scale = [10, 1, 10];
  if (kind === 'terrain') { o.terrain = defaultTerrain(); generateTerrain(o.terrain); }
  if (kind === 'particles') o.particles = particlePreset('feu');
  if (kind === 'water') o.water = defaultWater();
  if (kind === 'tree') o.tree = defaultTree();
  if (kind === 'rock') { o.rock = defaultRock(); o.rigidbody = { enabled: false, gravity: 1, bounce: 0.05 }; }
  return Object.assign(o, extra);
}

// Données communes à plusieurs objets : gardées quand un seul de ces objets est supprimé.
const shared = new WeakSet();
export const freeRemoved = (list, scene) => freeObjects(list, scene, shared);
/** Monde fermé : ses formes répétées ne comptent plus. */
export function freeWorld(world, keep) {
  fermeSons(world);
  for (const o of world.byId.values()) if (o.userData.tileKey) { const t = o.geometry.userData.tile; if (t && --t.uses <= 0) tiles.delete(t.key); }
  freeAll(world, keep);
}
// Fichiers chargés : gardés pour la scène affichée et la précédente, puis oubliés.
let round = 0; const lastUse = new Map();
const used = (kind, key) => lastUse.set(kind + key, round);
export function trimFiles() {
  round++;
  const old = (kind, key) => (lastUse.get(kind + key) ?? 0) < round - 1 && lastUse.delete(kind + key);
  for (const [k, t] of texCache) if (old('t', k)) { texCache.delete(k); t.dispose(); }
  for (const [k, p] of hdrCache) if (old('h', k)) { hdrCache.delete(k); p.then(t => t.dispose(), () => {}); }
  for (const k of modelCache.keys()) if (old('m', k)) modelCache.delete(k);   // ses données sont rendues avec la scène qui l'affichait
}

const geoCache = new Map();
export function geometryFor(shape) {
  if (geoCache.has(shape)) return geoCache.get(shape);
  let g;
  switch (shape) {
    case 'sphere': g = new THREE.SphereGeometry(0.5, 32, 20); break;
    case 'cylinder': g = new THREE.CylinderGeometry(0.5, 0.5, 1, 32); break;
    case 'cone': g = new THREE.ConeGeometry(0.5, 1, 32); break;
    case 'capsule': g = new THREE.CapsuleGeometry(0.5, 1, 8, 20); break;
    case 'plane': g = new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2); break;
    case 'torus': g = new THREE.TorusGeometry(0.4, 0.15, 16, 40); break;
    default: g = new THREE.BoxGeometry(1, 1, 1);
  }
  geoCache.set(shape, g); shared.add(g);
  return g;
}

const texLoader = new THREE.TextureLoader();
const texCache = new Map();
/** data : image de données (relief, rugosité, métal), sans correction de couleur. */
export function loadTexture(url, data = false) {
  if (!url) return null;
  const key = (data ? 'd|' : '') + url; used('t', key);
  if (!texCache.has(key)) {
    const t = /\.ktx2(\?|$)/i.test(url) ? loadKtx2(url) : texLoader.load(url);
    if (!data) t.colorSpace = THREE.SRGBColorSpace;
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.anisotropy = 8;
    texCache.set(key, t);
  }
  return texCache.get(key);
}

// ---------------- Matières : répétition en mètres ----------------
// mesh.tile = taille d'un motif en mètres (0 : l'image est étirée sur l'objet). Les coordonnées sont recalculées
// selon l'échelle : un mur de 8 m et un mur de 2 m ont des briques de la même taille.
// Deux murs de même taille partagent la même forme : elle est comptée, et rendue quand plus aucun objet ne s'en sert.
const tiles = new Map();
function tiledGeometry(shape, scale, tile) {
  const key = `${shape}|${tile}|${scale.map(Math.abs).join()}`; let g = tiles.get(key);
  if (!g) { tiles.set(key, g = makeTiled(shape, scale, tile)); g.userData.tile = { key, uses: 0 }; }
  g.userData.tile.uses++; return g;
}
function dropTiled(g) { const t = g.userData.tile; if (!t || --t.uses > 0) return; if (tiles.get(t.key) === g) tiles.delete(t.key); g.dispose(); }
function makeTiled(shape, scale, tile) {
  const src = geometryFor(shape), g = src.clone(), uv = g.attributes.uv, n = src.attributes.normal;
  const [sx, sy, sz] = scale.map(v => Math.max(0.001, Math.abs(v)) / tile);
  const round = (sx + sz) / 2;
  for (let i = 0; i < uv.count; i++) {
    let u = sx, v = sy;
    if (shape === 'plane') v = sz;
    else if (shape === 'cube') { if (Math.abs(n.getY(i)) > 0.5) v = sz; else if (Math.abs(n.getX(i)) > 0.5) u = sz; }
    else if (shape === 'torus') { u = round * Math.PI * 0.8; v = round * Math.PI * 0.3; }
    else if (shape === 'cylinder' || shape === 'cone') { if (Math.abs(n.getY(i)) > 0.99) { u = sx; v = sz; } else u = Math.max(1, Math.round(round * Math.PI)); }
    else { u = Math.max(1, Math.round(round * Math.PI)); v = shape === 'capsule' ? sy * 2 : sy * Math.PI / 2; }
    uv.setXY(i, uv.getX(i) * u, uv.getY(i) * v);
  }
  return g;
}
function retile(obj, def) {
  const tile = def.mesh && SHAPES.includes(def.kind) ? +def.mesh.tile || 0 : 0;
  if (!tile || !obj.isMesh) return;
  const key = tile + '|' + def.scale.join(',');
  if (obj.userData.tileKey === key) return;
  if (obj.userData.tileKey) dropTiled(obj.geometry);
  obj.geometry = tiledGeometry(def.kind, def.scale.map(Number), tile);
  obj.userData.tileKey = key;
}

// ---------------- Ciels photographiques (.hdr) ----------------
const hdrCache = new Map();
/** Charge un ciel, trouve son soleil (direction, couleur), puis limite l'éclat : la lumière du soleil vient de la lampe, qui fait les ombres. */
export function loadSky(url) {
  used('h', url);
  if (hdrCache.has(url)) return hdrCache.get(url);
  const p = new Promise((resolve, reject) => new RGBELoader().load(url, tex => {
    const { data, width, height } = tex.image, half = THREE.DataUtils.fromHalfFloat;
    let best = 0, at = 0, sum = 0, cnt = 0;
    const lum = i => half(data[i]) * 0.2126 + half(data[i + 1]) * 0.7152 + half(data[i + 2]) * 0.0722;
    const step = Math.max(1, Math.round(width / 1024));
    for (let y = 0; y < height / 2; y += step) for (let x = 0; x < width; x += step) { const i = (y * width + x) * 4, l = lum(i); sum += Math.min(l, 20); cnt++; if (l > best) { best = l; at = i; } }
    const px = (at / 4) % width, py = Math.floor(at / 4 / width);
    const el = (0.5 - (py + 0.5) / height) * Math.PI, az = ((px + 0.5) / width - 0.5) * Math.PI * 2;
    const c = [half(data[at]), half(data[at + 1]), half(data[at + 2])], m = Math.max(...c, 1e-6);
    tex.userData.sun = { dir: new THREE.Vector3(Math.cos(el) * Math.cos(az), Math.sin(el), Math.cos(el) * Math.sin(az)), lum: best, mean: sum / Math.max(1, cnt), color: c.map(v => 0.35 + 0.65 * v / m) };
    const max = THREE.DataUtils.toHalfFloat(16);
    for (let i = 0; i < data.length; i++) if ((i & 3) !== 3 && data[i] > max) data[i] = max;
    tex.mapping = THREE.EquirectangularReflectionMapping; tex.needsUpdate = true;
    resolve(tex);
  }, undefined, reject));
  hdrCache.set(url, p);
  p.catch(() => hdrCache.delete(url));
  return p;
}
/** env.hdri : chemin du ciel. Il donne le fond, l'éclairage, les reflets et (sauf hdriSun = false) la place du soleil. */
function applyHdri(world, env) {
  const { scene } = world, want = env.hdri && !(env.nature && env.nature.realistic) ? env.hdri : '';
  world.hdriWant = want;
  if (!want) {
    if (world.hdriOn) { scene.background = null; scene.environment = null; scene.environmentIntensity = 1; scene.backgroundBlurriness = 0; world.hdriOn = false; }
    return;
  }
  const put = tex => {
    if (world.hdriWant !== want) return;
    const rot = THREE.MathUtils.degToRad(+env.hdriRotation || 0), power = env.hdriIntensity == null ? 1 : +env.hdriIntensity;
    world.hdriOn = true; world.sky.visible = false;
    scene.background = tex; scene.environment = tex;
    scene.backgroundRotation.set(0, rot, 0); scene.environmentRotation.set(0, rot, 0);
    scene.backgroundIntensity = power; scene.environmentIntensity = power;
    scene.backgroundBlurriness = +env.hdriBlur || 0;
    world.hemi.intensity = 0;
    const sun = tex.userData.sun;
    if (env.hdriSun !== false) {
      const clear = sun.lum > 60 && sun.dir.y > 0.02;
      if (clear) { world.sun.position.copy(sun.dir).applyAxisAngle(THREE.Object3D.DEFAULT_UP, rot).multiplyScalar(60); world.sun.color.setRGB(...sun.color); }
      world.sunBase.copy(world.sun.position);
      world.sun.intensity = +env.sun.intensity * (clear ? 1.6 : 0.12);   // ciel couvert : presque pas d'ombres
    }
  };
  loadSky(world.resolveUrl ? world.resolveUrl(want) : want).then(put, e => world.onError && world.onError(`Ciel introuvable ou illisible : ${want} (${e.message || e})`));
}

// Les modèles sont chargés une fois puis clonés (SkeletonUtils garde les squelettes animés).
const modelCache = new Map();
function loadModelSource(url) {
  used('m', url);
  if (modelCache.has(url)) return modelCache.get(url);
  const ext = extOf(url.split('?')[0]);
  const p = new Promise((resolve, reject) => {
    const done = (root, animations = []) => { markShared(root, shared); resolve({ root, animations }); };
    if (ext === 'glb' || ext === 'gltf') new GLTFLoader().setKTX2Loader(ktx2ForModels).load(url, g => done(g.scene, g.animations), undefined, reject);
    else if (ext === 'fbx') new FBXLoader().load(url, o => { o.scale.multiplyScalar(0.01); done(o, o.animations || []); }, undefined, reject);
    else if (ext === 'obj') new OBJLoader().load(url, o => done(o), undefined, reject);
    else if (ext === 'dae') new ColladaLoader().load(url, c => done(c.scene, c.scene.animations || []), undefined, reject);
    else if (ext === 'stl' || ext === 'ply') {
      (ext === 'stl' ? new STLLoader() : new PLYLoader()).load(url, geo => {
        geo.computeVertexNormals();
        const mat = new THREE.MeshStandardMaterial({ color: 0xc9ccd4, roughness: 0.7, vertexColors: !!geo.attributes.color });
        done(new THREE.Mesh(geo, mat));
      }, undefined, reject);
    } else reject(new Error('Format de modèle non pris en charge : .' + ext));
  });
  modelCache.set(url, p);
  p.catch(() => modelCache.delete(url));
  return p;
}
export async function loadModel(url) {
  const src = await loadModelSource(url);
  const root = SkeletonUtils.clone(src.root);
  root.traverse(o => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; if (o.isSkinnedMesh && !('MAXY_SEC' in ([].concat(o.material)[0].defines || {}))) keepDry(o.material); } });      // pas de neige figée sur un personnage qui bouge
  return { root, animations: src.animations };
}

function makeMaterial(m, resolveUrl) {
  const mat = new THREE.MeshStandardMaterial({
    color: new THREE.Color(m.color || '#c9ccd4'), metalness: +m.metalness || 0, roughness: m.roughness == null ? 0.75 : +m.roughness,
    transparent: (m.opacity ?? 1) < 1, opacity: m.opacity ?? 1
  });
  if (m.texture) mat.map = loadTexture(resolveUrl(m.texture));
  if (m.normalMap) { mat.normalMap = loadTexture(resolveUrl(m.normalMap), true); const f = m.relief == null ? 1 : +m.relief; mat.normalScale.set(f, mat.normalMap.repeat.y < 0 ? -f : f); }   // KTX2 : image rangée de haut en bas
  if (m.roughnessMap) { mat.roughnessMap = loadTexture(resolveUrl(m.roughnessMap), true); if (m.roughness == null) mat.roughness = 1; }
  if (m.metalnessMap) mat.metalnessMap = loadTexture(resolveUrl(m.metalnessMap), true);
  if (m.aoMap) mat.aoMap = loadTexture(resolveUrl(m.aoMap), true);
  if (+m.emission > 0) { mat.emissive.set(m.emissionColor || m.color || '#ffffff'); mat.emissiveIntensity = +m.emission; if (mat.map) mat.emissiveMap = mat.map; }      // néon, lave, écran
  return mat;
}

export function applyTransform(obj, def) {
  obj.position.fromArray(def.position.map(Number));
  obj.rotation.set(...def.rotation.map(d => THREE.MathUtils.degToRad(+d)));
  obj.scale.fromArray(def.scale.map(Number));
  retile(obj, def);
}

// Crée l'objet three.js qui correspond à une définition de la scène.
export async function buildObject(def, resolveUrl, opts = {}) {
  let obj;
  if (def.mesh && SHAPES.includes(def.kind)) {
    obj = new THREE.Mesh(geometryFor(def.kind), makeMaterial(def.mesh, resolveUrl));
    if (def.rigidbody && def.rigidbody.enabled) keepDry(obj.material);      // il roule : une couche de neige resterait collée en haut
    obj.castShadow = def.mesh.castShadow !== false;
    obj.receiveShadow = def.mesh.receiveShadow !== false;
  } else if (def.kind === 'model') {
    obj = new THREE.Group();
    if (def.model) {
      try {
        const { root, animations } = await loadModel(resolveUrl(def.model));
        obj.add(root);
        obj.userData.animations = animations;
        if (def.mesh && def.mesh.tint) root.traverse(o => { if (o.isMesh && o.material && o.material.color) { o.material = o.material.clone(); o.material.color.set(def.mesh.tint); } });
      } catch (e) {
        obj.add(new THREE.Mesh(geometryFor('cube'), new THREE.MeshStandardMaterial({ color: 0xdb5c5c, wireframe: true })));
        opts.onError && opts.onError(`Modèle introuvable ou illisible : ${def.model} (${e.message || e})`);
      }
    }
  } else if (def.kind === 'light') {
    const l = def.light || {};
    const color = new THREE.Color(l.color || '#ffffff');
    if (l.type === 'spot') { obj = new THREE.SpotLight(color, +l.intensity || 2, +l.range || 15, Math.PI / 6, 0.4); obj.target.position.set(0, -1, 0); obj.add(obj.target); }
    else if (l.type === 'directional') { obj = new THREE.DirectionalLight(color, +l.intensity || 1); obj.target.position.set(0, -1, 0); obj.add(obj.target); }
    else obj = new THREE.PointLight(color, +l.intensity || 2, +l.range || 12);
    obj.castShadow = !!l.shadows;
  } else if (def.kind === 'water') {
    obj = buildWater(def);
  } else if (def.kind === 'terrain') {
    if (!def.terrain) { def.terrain = defaultTerrain(); generateTerrain(def.terrain); }
    obj = new THREE.Mesh(buildTerrainGeometry(def.terrain), terrainMaterial(def.terrain, def.terrain.gen === 2 && def.terrain.preset !== 'plage' ? relief(def.terrain).ochre : 0));
    obj.castShadow = true; obj.receiveShadow = true;
    { const t = def.terrain, res = terrainRes(t); obj.userData.plantes = new Plantes(obj, { H: () => terrainHeights(t), N: res + 1, size: +t.size || 60, terrain: t }); }
    { const eau = def.terrain.gen === 2 ? eauDouce(def.terrain) : null; if (eau) obj.add(eau); }
    if (def.terrain.gen === 2 && def.terrain.horizon !== false && (def.terrain.main || !['plat', 'plage'].includes(def.terrain.preset))) obj.add(buildHorizon(obj.geometry, def.terrain, obj.material));
  } else if (def.kind === 'tree') {
    obj = buildTree(def.tree || (def.tree = defaultTree())); markShared(obj, shared);
  } else if (def.kind === 'rock') {
    obj = buildRock(def.rock || (def.rock = defaultRock()));
  } else if (def.kind === 'particles') {
    // Un préréglage seul ({ preset: 'feu' }, écrit par un assistant IA) est complété avec ses valeurs
    if (!def.particles || def.particles.rate == null) def.particles = { ...particlePreset(def.particles && def.particles.preset), ...(def.particles || {}) };
    obj = new THREE.Group();
    const fx = new Particles(def.particles);
    obj.userData.fx = fx; if (fx.lamp) obj.add(fx.lamp);
    obj.add(fx.points);
  } else if (def.kind === 'camera') {
    obj = new THREE.PerspectiveCamera(def.camera ? +def.camera.fov || 60 : 60, 4 / 3, 0.05, 2000);
  } else {
    obj = new THREE.Group();
  }
  obj.name = def.name;
  obj.userData.id = def.id;
  obj.userData.def = def;
  applyTransform(obj, def);
  obj.visible = def.active !== false;
  return obj;
}

// Ciel en dégradé : une grande sphère dessinée à l'intérieur.
export function makeSky(top, bottom) {
  const mat = new THREE.ShaderMaterial({
    side: THREE.BackSide, depthWrite: false, fog: false,
    uniforms: { top: { value: new THREE.Color(top) }, bottom: { value: new THREE.Color(bottom) }, uHdr: { value: 0 } },
    vertexShader: 'varying vec3 vP; void main(){ vP = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
    // uHdr (effets d'image) : la lumière qui, une fois la courbe de couleurs appliquée à la fin, redonne exactement ce dégradé
    fragmentShader: `uniform vec3 top; uniform vec3 bottom; uniform float uHdr; varying vec3 vP;
      vec3 light(vec3 d){
        vec3 c = mix(d / 12.92, pow((d + 0.055) / 1.055, vec3(2.4)), step(0.04045, d));
        c = clamp(mat3(0.64304, 0.05927, 0.00596, 0.31119, 0.93144, 0.06393, 0.04578, 0.00929, 0.93012) * c, 0.0, 0.985);
        vec3 a = 1.0 - 0.983729 * c, b = 0.0245786 - 0.4329510 * c, k = 0.000090537 + 0.238081 * c; vec3 v = (-b + sqrt(b * b + 4.0 * a * k)) / (2.0 * a);
        return max(mat3(1.76474, -0.14703, -0.03634, -0.67578, 1.16025, -0.16244, -0.08896, -0.01322, 1.19877) * v, 0.0) * 0.6 / uHdr; }
      void main(){ float h = clamp(vP.y * 1.6 + 0.25, 0.0, 1.0); vec3 c = mix(bottom, top, h); gl_FragColor = vec4(uHdr > 0.0 ? light(c) : c, 1.0); }`
  });
  const sky = new THREE.Mesh(new THREE.SphereGeometry(900, 32, 16), mat);
  sky.name = '__sky';
  sky.renderOrder = -1;
  return sky;
}

export function applyEnvironment(world, env) {
  env = Object.assign(defaultEnvironment(), env || {});
  const { scene } = world;
  if (!world.sky) { world.sky = makeSky(env.skyTop, env.skyBottom); scene.add(world.sky); }
  world.sky.material.uniforms.top.value.set(env.skyTop);
  world.sky.material.uniforms.bottom.value.set(env.skyBottom);
  if (!world.hemi) { world.hemi = new THREE.HemisphereLight(0xffffff, 0x445566, 1); scene.add(world.hemi); }
  world.hemi.color.set(env.skyTop).lerp(new THREE.Color('#ffffff'), 0.6);
  world.hemi.groundColor.set('#5a5048');
  world.hemi.intensity = +env.ambient;
  if (!world.sun) {
    world.sun = new THREE.DirectionalLight(0xffffff, 1);
    world.sun.shadow.mapSize.set(2048, 2048);
    Object.assign(world.sun.shadow.camera, { left: -30, right: 30, top: 30, bottom: -30, near: 0.5, far: 200 });
    world.sun.shadow.bias = -0.0004;
    scene.add(world.sun, world.sun.target);
  }
  const d = new THREE.Vector3(...env.sun.direction).normalize();
  world.sun.position.copy(d).multiplyScalar(-60);
  world.sun.color.set(env.sun.color);
  world.sun.intensity = +env.sun.intensity;
  world.sun.castShadow = env.sun.shadows !== false;
  world.sunBase = world.sun.position.clone(); setCascades(world.sun, env.sun.cascades);
  scene.fog = env.fog && env.fog.enabled ? new THREE.Fog(env.fog.color, +env.fog.near, +env.fog.far) : null;
  world.env = env;
  // Nature réaliste (ciel physique, jour/nuit, météo) : remplace le ciel en dégradé quand elle est activée
  applyNature(world, env);
  applyHdri(world, env);
}

// Construit toute la scène. Retourne { scene, byId: Map(id -> Object3D), env }.
export async function buildWorld(sceneDef, resolveUrl, opts = {}) {
  const scene = new THREE.Scene();
  const world = { scene, byId: new Map(), env: null, resolveUrl, onError: opts.onError };
  applyEnvironment(world, sceneDef.environment);
  const defs = sceneDef.objects || [];
  let ready = 0;
  const built = await Promise.all(defs.map(d => buildObject(d, resolveUrl, opts).then(o => { ready++; if (opts.onProgress) opts.onProgress(ready, defs.length); return o; })));
  defs.forEach((d, i) => world.byId.set(d.id, built[i]));
  defs.forEach((d, i) => {
    const parent = d.parent && world.byId.get(d.parent);
    (parent || scene).add(built[i]);
  });
  world.roots = () => world.byId.values();      // le jeu la remplace par ses propres objets (ceux créés en cours de partie compris)
  world.surface = (from, dir, far) => surfaceHit(world, from, dir, far);
  return world;
}

const _ray = new THREE.Raycaster();
/** Surfaces où un effet peut laisser une marque : ni l'eau, ni les arbres, ni un personnage animé, ni un objet caché. */
function solidOwner(o) {
  if (o.isSkinnedMesh || o.userData.isFx) return null;
  for (let q = o; q; q = q.parent) if (!q.visible) return null;
  while (o && !o.userData.def) o = o.parent;
  return o && !['water', 'particles', 'tree'].includes(o.userData.def.kind) ? o : null;
}
/** Première surface rencontrée : { point, normal, object, distance } ou null. Sert aux effets (sol, taches). */
function surfaceHit(world, from, dir, far) {
  _ray.ray.origin.copy(from); _ray.ray.direction.copy(dir); _ray.near = 0; _ray.far = far;
  if (!pickObject(_ray, world.roots(), solidOwner)) return null;
  const normal = lastHit.normal.clone(); if (normal.dot(dir) > 0) normal.negate();
  return { point: new THREE.Vector3().copy(from).addScaledVector(dir, lastHit.distance), normal, object: lastHit.mesh, distance: lastHit.distance };
}

// Boîte englobante en coordonnées du monde (un plan reçoit une épaisseur pour servir de sol).
const _box = new THREE.Box3();
export function worldBox(obj, out = new THREE.Box3()) {
  out.makeEmpty();
  obj.updateWorldMatrix(true, true);
  obj.traverse(o => {
    if (!o.isMesh || !o.geometry) return;
    if (!o.geometry.boundingBox) o.geometry.computeBoundingBox();
    // L'eau : sa grille suit la caméra, sa vraie taille est dans userData.box
    _box.copy(o.userData.box || o.geometry.boundingBox).applyMatrix4(o.matrixWorld);
    out.union(_box);
  });
  if (!out.isEmpty() && out.max.y - out.min.y < 0.05) out.min.y -= 0.2;
  return out;
}

// ---------------- Terrain ----------------
// Hauteurs d'une grille (res + 1) x (res + 1), enregistrées en base64 (entiers 16 bits, au centimètre).
export const TERRAIN_PRESETS = PRESETS2;
/** Réglages d'un relief qui a sa propre échelle : la grande île fait 1,2 km, avec ses forêts et sa rivière. */
export const REGLAGES_RELIEF = { grandeile: () => ({ size: 1200, res: 512, height: 235, erosion: 0.5, main: false, horizon: true, colors: { sand: '#e3cda0', grass: '#5c8038', rock: '#a09789', snow: '#f4f6f9' }, levels: { sand: 1.6, snow: 101 }, foret: { densite: 0.45 } }) };
export const newSeed = () => 1 + Math.floor(Math.random() * 99998);
export function defaultTerrain() {
  return {
    gen: 2, rel: 3, preset: 'plat', main: true, seed: newSeed(), size: 200, res: 192, height: 18, erosion: 0.5, horizon: true,
    colors: { sand: '#d9b98a', grass: '#5f7f3c', rock: '#857c70', snow: '#f2f4f7' },
    levels: { sand: -60, snow: 60 }, data: ''
  };
}
function hash2(x, y, seed) {
  let h = Math.imul(x | 0, 374761393) ^ Math.imul(y | 0, 668265263) ^ Math.imul((seed | 0) + 1013, 2246822519);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  h ^= h >>> 16;
  return (h >>> 0) / 4294967296;
}
function vnoise(x, y, seed) {
  const xi = Math.floor(x), yi = Math.floor(y), xf = x - xi, yf = y - yi;
  const u = xf * xf * (3 - 2 * xf), v = yf * yf * (3 - 2 * yf);
  const a = hash2(xi, yi, seed), b = hash2(xi + 1, yi, seed), c = hash2(xi, yi + 1, seed), d = hash2(xi + 1, yi + 1, seed);
  return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
}
export function fbm(x, y, seed, octaves = 5) {
  let sum = 0, amp = 0.5, freq = 1, norm = 0;
  for (let i = 0; i < octaves; i++) { sum += amp * vnoise(x * freq, y * freq, seed + i * 31); norm += amp; amp *= 0.5; freq *= 2; }
  return sum / norm;
}
const smooth = (a, b, x) => { const t = Math.max(0, Math.min(1, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
function terrainShape(preset, u, v, seed, height, size = 120) {
  const n = fbm(u * 4, v * 4, seed, 5);
  switch (preset) {
    case 'plat': return 0;
    case 'montagnes': { const r = 1 - Math.abs(2 * fbm(u * 3, v * 3, seed + 7, 6) - 1); return (r * r * 1.6 + n * 0.4 - 0.55) * height * 1.6; }
    case 'ile': { const d = Math.hypot(u - 0.5, v - 0.5) * 2; return ((n * 1.2 + 0.25) * (1 - smooth(0.35, 0.95, d)) - 0.15) * height * 1.2; }
    case 'dunes': return (Math.sin((u * 9 + n * 2.2) * Math.PI) * 0.5 + 0.5) * height * 0.35 + (n - 0.5) * height * 0.3;
    case 'plage': {
      // Vraie plage : pente douce au bord de l'eau, dunes derrière, creux puis banc de sable où les vagues déferlent, grand large
      const k = height / 6, al = u * size;
      const sO = (v - 0.46) * size + 3.6 * Math.sin(al * 0.036 + seed) + 1.3 * Math.cos(al * 0.083 + 0.6 + seed) + (fbm(u * 3, v * 3, seed + 3, 3) - 0.5) * 3;
      let h = -0.072 * sO;
      const back = Math.max(0, -sO - 7);
      h += 0.0075 * back ** 1.3 * (0.6 + 0.9 * n) + smooth(4, 22, back) * ((fbm(u * 9, v * 9, seed + 11, 4) - 0.42) * 1.9 + n * 0.5);
      if (sO > 2.5) h -= 0.065 * (sO - 2.5) * smooth(0, 12, sO - 2.5);
      h += 0.52 * Math.exp(-(((sO - 22) / 7) ** 2)) * smooth(3, 11, sO) - smooth(22, 170, sO) * 0.24 * Math.max(0, sO - 22);
      return h * k;
    }
    case 'falaises': {
      const plateau = smooth(0.48, 0.53, fbm(u * 2.5, v * 2.5, seed + 4, 5) + (0.5 - v) * 0.6);
      return (plateau * 0.9 + n * 0.12 - 0.2) * height * 1.5;
    }
    case 'canyon': {
      const path = Math.abs(u - 0.5 - (fbm(v * 2, 0.3, seed + 6, 4) - 0.5) * 0.6);
      const walls = smooth(0.04, 0.13, path);
      return (walls * 0.85 + n * 0.2 + Math.floor(n * 6) / 6 * 0.08 * walls) * height * 1.4 - height * 0.4;
    }
    case 'vallee': {
      const d = Math.abs(u - 0.5 + (fbm(v * 1.5, 0.7, seed + 8, 3) - 0.5) * 0.4) * 2;
      const r = 1 - Math.abs(2 * fbm(u * 3, v * 3, seed + 7, 5) - 1);
      return (d * d * 1.2 + r * 0.35 * d + n * 0.15 - 0.25) * height * 1.4;
    }
    case 'volcan': {
      const d = Math.hypot(u - 0.5, v - 0.5) * 2 + (n - 0.5) * 0.12;
      const cone = Math.max(0, 1 - d) ** 1.6, crater = smooth(0.16, 0.06, d) * 0.55;
      return (cone - crater + n * 0.08 - 0.1) * height * 2.2;
    }
    default: return (n - 0.32) * height * 1.5;
  }
}
function encodeHeights(arr) {
  const i16 = new Int16Array(arr.length);
  for (let i = 0; i < arr.length; i++) i16[i] = Math.max(-32768, Math.min(32767, Math.round(arr[i] * 100)));
  const b = new Uint8Array(i16.buffer);
  let s = '';
  for (let i = 0; i < b.length; i += 0x8000) s += String.fromCharCode.apply(null, b.subarray(i, i + 0x8000));
  return btoa(s);
}
function decodeHeights(str) {
  const bin = atob(str);
  const b = new Uint8Array(bin.length & ~1);
  for (let i = 0; i < b.length; i++) b[i] = bin.charCodeAt(i);
  const i16 = new Int16Array(b.buffer);
  const out = new Float32Array(i16.length);
  for (let i = 0; i < i16.length; i++) out[i] = i16[i] / 100;
  return out;
}
function resampleHeights(arr, N) {
  const M = Math.round(Math.sqrt(arr.length));
  if (M * M !== arr.length || M < 2) return null;
  const out = new Float32Array(N * N);
  for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
    const gx = i / (N - 1) * (M - 1), gz = j / (N - 1) * (M - 1);
    const x0 = Math.min(M - 2, Math.floor(gx)), z0 = Math.min(M - 2, Math.floor(gz)), fx = gx - x0, fz = gz - z0;
    const a = arr[z0 * M + x0], b = arr[z0 * M + x0 + 1], c = arr[(z0 + 1) * M + x0], d = arr[(z0 + 1) * M + x0 + 1];
    out[j * N + i] = (a * (1 - fx) + b * fx) * (1 - fz) + (c * (1 - fx) + d * fx) * fz;
  }
  return out;
}
/** Type de relief réellement affiché (« Au hasard » dépend de la graine). */
export const terrainKind = t => (t.gen === 2 && t.preset !== 'plage' ? relief(t).preset : t.preset);
function shapeHeights(t, N) {
  if (t.gen === 2 && t.preset !== 'plage') return heights2(t, N);
  const arr = new Float32Array(N * N);
  for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) arr[j * N + i] = terrainShape(t.preset, i / (N - 1), j / (N - 1), t.seed | 0, +t.height || 8, +t.size || 60);
  const er = Math.max(0, Math.min(1, +t.erosion || 0));
  if (er > 0) erode(arr, N, (+t.size || 60) / (N - 1), er, t.seed | 0);
  return arr;
}
/**
 * Érosion hydraulique : des milliers de gouttes coulent sur le relief, arrachent du sol sur les pentes
 * et le déposent plus bas. Donne des ravines, des cônes de dépôt et des pentes naturelles.
 */
function erode(H, N, cell, amount, seed) {
  const drops = Math.round(N * N * 1.6 * amount), inertia = 0.05, capF = 4, minSlope = 0.01, depo = 0.3, ero = 0.3, evap = 0.02, grav = 4, life = 40;
  let s = (seed * 2654435761) >>> 0 || 1;
  const rand = () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296);
  const grad = (x, z) => {
    const i = Math.floor(x), j = Math.floor(z), u = x - i, v = z - j, k = j * N + i;
    const a = H[k], b = H[k + 1], c = H[k + N], d = H[k + N + 1];
    return { h: a * (1 - u) * (1 - v) + b * u * (1 - v) + c * (1 - u) * v + d * u * v, gx: (b - a) * (1 - v) + (d - c) * v, gz: (c - a) * (1 - u) + (d - b) * u };
  };
  for (let n = 0; n < drops; n++) {
    let x = rand() * (N - 2), z = rand() * (N - 2), dx = 0, dz = 0, speed = 1, water = 1, sed = 0;
    for (let l = 0; l < life; l++) {
      const i = Math.floor(x), j = Math.floor(z), u = x - i, v = z - j, k = j * N + i;
      const g = grad(x, z);
      dx = dx * inertia - g.gx * (1 - inertia); dz = dz * inertia - g.gz * (1 - inertia);
      const len = Math.hypot(dx, dz); if (len < 1e-6) break;
      dx /= len; dz /= len;
      const nx = x + dx, nz = z + dz;
      if (nx < 0 || nz < 0 || nx >= N - 2 || nz >= N - 2) break;
      const dh = grad(nx, nz).h - g.h;
      const cap = Math.max(-dh / cell, minSlope) * speed * water * capF * cell * 0.15;
      if (sed > cap || dh > 0) {
        const put = dh > 0 ? Math.min(dh, sed) : (sed - cap) * depo;
        sed -= put;
        H[k] += put * (1 - u) * (1 - v); H[k + 1] += put * u * (1 - v); H[k + N] += put * (1 - u) * v; H[k + N + 1] += put * u * v;
      } else {
        const take = Math.min((cap - sed) * ero, -dh);
        H[k] -= take * (1 - u) * (1 - v); H[k + 1] -= take * u * (1 - v); H[k + N] -= take * (1 - u) * v; H[k + N + 1] -= take * u * v;
        sed += take;
      }
      speed = Math.sqrt(Math.max(0, speed * speed - dh * grav));
      water *= 1 - evap;
      x = nx; z = nz;
    }
  }
}
/**
 * Sol qui se déforme : creuse (depth > 0) ou bombe (depth < 0) le terrain autour de (x, z), en coordonnées locales.
 * mode « creux » : trou rond aux bords relevés (empreinte, trace d'un rocher qu'on traîne).
 */
export function deformTerrain(t, x, z, radius, depth, mode = 'creux') {
  const res = terrainRes(t), N = res + 1, size = +t.size || 60, H = terrainHeights(t), cell = size / res;
  const ci = (x / size + 0.5) * res, cj = (z / size + 0.5) * res, rc = Math.max(0.5, radius / cell) * 1.6;
  let changed = false;
  for (let j = Math.max(0, Math.floor(cj - rc)); j <= Math.min(res, Math.ceil(cj + rc)); j++) {
    for (let i = Math.max(0, Math.floor(ci - rc)); i <= Math.min(res, Math.ceil(ci + rc)); i++) {
      const d = Math.hypot(i - ci, j - cj) * cell / Math.max(0.05, radius);
      if (d > 1.6) continue;
      // creux au centre, petit bourrelet de sable repoussé autour (comme une vraie empreinte)
      const k = d < 1 ? Math.cos(d * Math.PI / 2) ** 2 : (mode === 'creux' ? -0.25 * Math.sin((d - 1) / 0.6 * Math.PI) : 0);
      H[j * N + i] -= depth * k;
      changed = true;
    }
  }
  if (changed) setTerrainHeights(t, H);
  return changed;
}
const terrainCache = new WeakMap();
const terrainRes = t => Math.max(8, Math.min(512, Math.round(+t.res || 96)));
/** Hauteurs du terrain (tableau partagé : le modifier puis appeler setTerrainHeights pour l'enregistrer). */
export function terrainHeights(t) {
  const N = terrainRes(t) + 1;
  const c = terrainCache.get(t);
  if (c && c.data === t.data && c.arr.length === N * N) return c.arr;
  let arr = null;
  if (t.data) { try { arr = decodeHeights(t.data); } catch { arr = null; } }
  if (arr && arr.length !== N * N) arr = resampleHeights(arr, N);
  if (!arr) arr = shapeHeights(t, N);
  setTerrainHeights(t, arr);
  return arr;
}
export function setTerrainHeights(t, arr) {
  t.data = encodeHeights(arr);
  terrainCache.set(t, { data: t.data, arr });
}
export function generateTerrain(t) { setTerrainHeights(t, shapeHeights(t, terrainRes(t) + 1)); }

export function buildTerrainGeometry(t) {
  const res = terrainRes(t), size = +t.size || 60;
  const g = new THREE.PlaneGeometry(size, size, res, res).rotateX(-Math.PI / 2);
  g.setAttribute('color', new THREE.BufferAttribute(new Float32Array(g.attributes.position.count * 3), 3));
  for (const a of ['aMat', 'aMat2']) g.setAttribute(a, new THREE.BufferAttribute(new Float32Array(g.attributes.position.count * 4), 4));
  refreshTerrainGeometry(g, t);
  return g;
}
const _ca = new THREE.Color(), _cs = new THREE.Color(), _cg = new THREE.Color(), _cr = new THREE.Color(), _cn = new THREE.Color();
const dryness = t => (t.gen === 2 && t.preset !== 'plage' ? (t.kind2 && t.kind2.key === t.preset + t.seed ? t.kind2 : Object.defineProperty(t, 'kind2', { value: { key: t.preset + t.seed, dry: relief(t).dry }, configurable: true, writable: true }).kind2).dry : 0);
/** Matière du sol en un point : sable (bas ou désert), roche (pentes et crêtes), neige (haut et creux). Les limites suivent un bruit, jamais une ligne droite. */
function groundAt(k, h, ny, hol, x, z, sandL, snowL, span, dry, mat, col, neigeux = false) {
  const j = vnoise(x * 0.11 + 40, z * 0.11 + 40, 5) - 0.5, j2 = vnoise(x * 0.43 + 9, z * 0.43 + 9, 6) - 0.5;
  const ks = Math.max(1 - smooth(sandL - 0.2, sandL + 0.7, h - (j + j2) * 0.5), dry >= 0.9 ? 1 : dry * smooth(0.1, 0.5, dry + j * 0.5 + (1 - ny) * 0.4)), kr = dry >= 1 ? 0 : smooth(0.84, 0.66, ny + hol * 0.07 + (j + j2) * 0.07);
  const kn = dry > 0.7 ? 0 : smooth(-span, span, h - snowL + j * span * 2.2 + hol * span * 0.9) * smooth(neigeux ? 0.40 : 0.52, neigeux ? 0.62 : 0.74, ny + hol * (neigeux ? 0.16 : 0.08) + j2 * 0.08);
  _ca.copy(_cg).lerp(_cs, ks); _ca.lerp(_cr, kr); _ca.lerp(_cn, kn);
  if (mat) mat.setXYZW(k, ks * (1 - kr) * (1 - kn), kr * (1 - kn), kn, hol);
  col.setXYZ(k, _ca.r, _ca.g, _ca.b);
}
/**
 * Horizon : le relief continue au loin (décor sans collision), de plus en plus large. Le premier anneau suit exactement le bord du terrain.
 */
function buildHorizon(g, t, material) {
  const M = terrainRes(t), size = +t.size || 60, R = relief(t), rings = 30, side = 4 * M, N = M + 1, pos = new Float32Array((rings + 1) * side * 3), idx = [];
  const edge = i => { const s = Math.floor(i / M), q = i % M; return s === 0 ? [q, 0] : s === 1 ? [M, q] : s === 2 ? [M - q, M] : [0, M - q]; };
  const H = terrainHeights(t), far = size * 7, at = [];
  for (let r = 0; r <= rings; r++) { const f = r / rings, d = far * (Math.pow(60, f) - 1) / 59; for (let i = 0; i < side; i++) {
    const [a, b] = edge(i), u = a / M, v = b / M, s = 1 + 2 * d / size, U = 0.5 + (u - 0.5) * s, V = 0.5 + (v - 0.5) * s, k = r * side + i;
    if (!r) at.push([b * N + a, R.h(u, v)]);
    pos[k * 3] = (U - 0.5) * size; pos[k * 3 + 2] = (V - 0.5) * size; pos[k * 3 + 1] = r ? R.h(U, V) + (H[at[i][0]] - at[i][1]) * Math.exp(-d / (size * 0.04)) : H[at[i][0]];
    if (r < rings) { const i2 = (i + 1) % side, A = k, B = r * side + i2, C = A + side, D = B + side; idx.push(A, B, C, B, D, C); }
  } }
  const f = new THREE.BufferGeometry(); f.setAttribute('position', new THREE.BufferAttribute(pos, 3)); f.setIndex(idx); f.computeVertexNormals();
  const n = f.attributes.position.count, col = new THREE.BufferAttribute(new Float32Array(n * 3), 3), mat = new THREE.BufferAttribute(new Float32Array(n * 4), 4), nrm = f.attributes.normal;
  const lv = t.levels || {}, sandL = lv.sand == null ? 0.4 : +lv.sand, snowL = lv.snow == null ? 12 : +lv.snow, span = Math.max(1.5, snowL * 0.16), dry = dryness(t), up = nrm.getY(side * 4) < 0 ? -1 : 1;
  if (up < 0) { f.setIndex(idx.map((v, i) => (i % 3 === 1 ? idx[i + 1] : i % 3 === 2 ? idx[i - 1] : v))); f.computeVertexNormals(); }
  const bn = g.attributes.normal; for (let i = 0; i < side; i++) nrm.setXYZ(i, bn.getX(at[i][0]), bn.getY(at[i][0]), bn.getZ(at[i][0]));
  for (let k = 0; k < n; k++) groundAt(k, pos[k * 3 + 1], nrm.getY(k), 0, pos[k * 3], pos[k * 3 + 2], sandL, snowL, span, dry, mat, col);
  const mat2 = new THREE.BufferAttribute(new Float32Array(n * 4), 4); f.setAttribute('color', col); f.setAttribute('aMat', mat); f.setAttribute('aMat2', mat2); const auto = mat.array.slice();
  g.userData.farPaint = () => {
    const A = g.attributes.aMat.array, B = g.attributes.aMat2.array, W = new Float32Array(side * 8), moy = new Float32Array(8);
    for (let i = 0; i < side; i++) { const k = at[i][0] * 4; for (let q = 0; q < 4; q++) { W[i * 8 + q] = A[k + q]; W[i * 8 + 4 + q] = B[k + q]; moy[q] += A[k + q] / side; moy[4 + q] += B[k + q] / side; } }
    if (!t.paint && !t.main) { mat.array.set(auto); mat2.array.fill(0); mat.needsUpdate = mat2.needsUpdate = true; return; }
    const lisse = new Float32Array(side * 8); for (let q = 0; q < 8; q++) { let s = 0; const R = 14; for (let i = -R; i <= R; i++) s += W[((i + side) % side) * 8 + q]; for (let i = 0; i < side; i++) { lisse[i * 8 + q] = s / (2 * R + 1); s += W[((i + R + 1) % side) * 8 + q] - W[((i - R + side) % side) * 8 + q]; } }
    for (let r = 0; r <= rings; r++) { const d = far * (Math.pow(60, r / rings) - 1) / 59, e = Math.exp(-d / (size * 0.02)), loin = 1 - Math.exp(-d / (size * 0.9)); for (let i = 0; i < side; i++) { const k = r * side + i; for (let q = 0; q < 4; q++) { const v = o => (W[i * 8 + o] * e + lisse[i * 8 + o] * (1 - e)) * (1 - loin) + moy[o] * loin; if (q < 3) mat.array[k * 4 + q] = t.main ? v(q) : auto[k * 4 + q] * loin + v(q) * (1 - loin); mat2.array[k * 4 + q] = v(4 + q) * (t.main ? 1 : 1 - loin); } } }
    mat.needsUpdate = mat2.needsUpdate = true;
  };
  g.userData.farPaint();
  const m = new THREE.Mesh(f, material); m.name = '__horizon'; m.receiveShadow = true; m.raycast = THREE.Object3D.prototype.raycast; m.userData.box = new THREE.Box3(); m.userData.isFx = true;
  g.userData.far = h => { for (let i = 0; i < side; i++) pos[i * 3 + 1] = h[at[i][0]]; f.attributes.position.needsUpdate = true; };
  return m;
}
/** Recalcule le relief et les couleurs (sable en bas, roche sur les pentes, neige en haut). */
export function refreshTerrainGeometry(g, t) {
  const H = terrainHeights(t), pos = g.attributes.position, col = g.attributes.color;
  for (let k = 0; k < pos.count; k++) pos.setY(k, H[k]);
  pos.needsUpdate = true;
  g.computeVertexNormals(); g.computeBoundingBox(); g.computeBoundingSphere();
  const nrm = g.attributes.normal, c = t.colors || {}, lv = t.levels || {};
  _cs.set(c.sand || '#d9c58f'); _cg.set(c.grass || '#5b9a3e'); _cr.set(c.rock || '#857e72'); _cn.set(c.snow || '#f2f4f7');
  const sandL = lv.sand == null ? 0.4 : +lv.sand, snowL = lv.snow == null ? 12 : +lv.snow;
  const mat = g.attributes.aMat, N = terrainRes(t) + 1, hol = hollows(H, N, (+t.size || 60) / (N - 1)), dry = dryness(t), span = Math.max(1.5, snowL * 0.16);
  for (let k = 0; k < pos.count; k++) groundAt(k, H[k], nrm.getY(k), hol[k], pos.getX(k), pos.getZ(k), sandL, snowL, span, dry, mat, col, t.preset === 'grandeile');
  g.userData.auto = mat.array.slice(); applique(t, N, g.userData.auto, mat, g.attributes.aMat2);
  const far = g.userData.far; if (far) { far(H); g.userData.farPaint(); }
  col.needsUpdate = true;
  if (mat) mat.needsUpdate = true;
}
// ---------- Pinceau ----------
/** Peint une matière sous (x, z), en mètres dans le repère du terrain, et met à jour le dessin. */
export function paintTerrain(obj, matiere, x, z, rayon, force) {
  const t = obj.userData.def.terrain, g = obj.geometry, N = terrainRes(t) + 1; if (!g.userData.auto) return;
  peint(t, N, +t.size || 60, matiere, x, z, rayon, force); applique(t, N, g.userData.auto, g.attributes.aMat, g.attributes.aMat2); if (obj.userData.plantes) obj.userData.plantes.change('herbe');
}
export function fillTerrain(t, matiere) { remplit(t, terrainRes(t) + 1, matiere); }
export function savePaint(t) { enregistre(t, terrainRes(t) + 1); }
export function terrainPaint(t) { return couches(t, terrainRes(t) + 1); }
/**
 * Un coup de pinceau sur le relief. outil : raise, lower, smooth, flatten, montagne, dune, canyon ; k = force x temps ; plat = hauteur au début du trait.
 */
export function sculptTerrain(t, outil, x, z, r, k, plat = 0) {
  const H = terrainHeights(t), res = terrainRes(t), N = res + 1, size = +t.size || 60, step = size / res, ci = (x / size + 0.5) * res, cj = (z / size + 0.5) * res, rc = r / step;
  for (let j = Math.max(0, Math.floor(cj - rc)); j <= Math.min(res, Math.ceil(cj + rc)); j++) for (let i = Math.max(0, Math.floor(ci - rc)); i <= Math.min(res, Math.ceil(ci + rc)); i++) {
    const d = Math.hypot((i - ci) * step, (j - cj) * step); if (d > r) continue;
    const w = 0.5 + 0.5 * Math.cos(Math.PI * d / r), q = j * N + i, X = (i / res - 0.5) * size, Z = (j / res - 0.5) * size;
    if (outil === 'raise') H[q] += 4 * k * w;
    else if (outil === 'lower') H[q] -= 4 * k * w;
    else if (outil === 'flatten') H[q] += (plat - H[q]) * Math.min(1, 6 * k * w);
    else if (outil === 'smooth') { const m = (H[j * N + Math.max(0, i - 1)] + H[j * N + Math.min(res, i + 1)] + H[Math.max(0, j - 1) * N + i] + H[Math.min(res, j + 1) * N + i]) / 4; H[q] += (m - H[q]) * Math.min(1, 8 * k * w); }
    else if (outil === 'montagne') {      // crêtes : un bruit plié, de plus en plus fin
      const f = 1 / Math.max(14, r * 1.1), n1 = 1 - Math.abs(fbm(X * f + 50, Z * f + 50, 17, 3) * 2 - 1), n2 = 1 - Math.abs(fbm(X * f * 3 + 9, Z * f * 3 + 9, 23, 3) * 2 - 1); H[q] += 7 * k * w * w * (0.15 + n1 * n1 * 1.1 + n2 * n2 * 0.35);
    } else if (outil === 'dune') {      // dunes : pente douce au vent, versant raide derrière
      const u = (X * 0.8 + Z * 0.6) / 26 + (fbm(X / 60 + 7, Z / 60 + 7, 31, 2) - 0.5) * 3, f = u - Math.floor(u), p = f < 0.7 ? f / 0.7 : (1 - f) / 0.3; H[q] += 3.2 * k * w * (p * p * (3 - 2 * p));
    } else if (outil === 'canyon') {      // canyon : parois en marches, fond plat
      const bord = (fbm(X / 9 + 3, Z / 9 + 3, 41, 3) - 0.5) * 0.55, e = Math.min(1, Math.max(0, (1 - d / r + bord * (d / r)) * 1.7)), m = e * 4, a = Math.floor(m), marche = Math.min(1, (a + smooth(0.55, 1, m - a)) / 4), cible = plat - Math.min(26, r * 0.95) * marche;
      if (H[q] > cible) H[q] += (cible - H[q]) * Math.min(1, 5 * k);
    }
  }
}
/** Hauteur exacte (sur les triangles) en coordonnées locales, ou null hors du terrain. */
export function terrainHeightLocal(t, x, z) {
  const res = terrainRes(t), N = res + 1, size = +t.size || 60, H = terrainHeights(t);
  const gx = (x / size + 0.5) * res, gz = (z / size + 0.5) * res;
  if (!(gx >= 0 && gz >= 0 && gx <= res && gz <= res)) return null;
  const i = Math.min(res - 1, Math.floor(gx)), j = Math.min(res - 1, Math.floor(gz)), fx = gx - i, fz = gz - j;
  const A = H[j * N + i], D = H[j * N + i + 1], B = H[(j + 1) * N + i], C = H[(j + 1) * N + i + 1];
  return fx + fz <= 1 ? A + (D - A) * fx + (B - A) * fz : C + (B - C) * (1 - fx) + (D - C) * (1 - fz);
}
const _tv = new THREE.Vector3(), _tw = new THREE.Vector3();
/** Hauteur du sol d'un objet terrain sous le point (x, z) du monde, ou null. */
export function terrainHeightWorld(obj, x, z) {
  const t = obj.userData.def && obj.userData.def.terrain;
  if (!t) return null;
  obj.updateWorldMatrix(true, false);
  const p = obj.worldToLocal(_tv.set(x, obj.getWorldPosition(_tw).y, z));
  const h = terrainHeightLocal(t, p.x, p.z);
  if (h == null) return null;
  p.y = h;
  return obj.localToWorld(p).y;
}
