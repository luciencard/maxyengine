// Plantes peintes sur un terrain : arbres, buissons, cactus et rochers (posés un par un par le pinceau), herbe haute et fleurs (semées autour de la caméra
// là où la peinture en demande). Tout est dessiné par lots ; de loin, un arbre garde sa silhouette avec beaucoup moins de feuilles.
// Enregistré dans terrain.plantes : { chene: [x, z, taille, angle, …] } en centimètres, pour cent et degrés.
import * as THREE from 'three';
import { FLORA, treeGeometry, treeMaterials, meshBuf, leafTexture, TREES, SUIVIS } from './sc3d-nature.js';
import { CSH, GLSL_OMBRE } from './sc3d-nuages.js';
import { buildRock } from './sc3d-rock.js';
import { couches } from './sc3d-peinture.js';

export const PLANTES = [['chene', 'Chêne', 9], ['bouleau', 'Bouleau', 10], ['pin', 'Pin', 12], ['sapin', 'Sapin', 12], ['palmier', 'Palmier', 8], ['buisson', 'Buisson', 1.3], ['cactus', 'Cactus', 3.2], ['rocher', 'Rocher', 1.1]];
const HAUT = Object.fromEntries(PLANTES.map(([k, , h]) => [k, h])), VARIANTES = 4, mobile = /Android|iPhone|iPad/i.test(navigator.userAgent);
const PRES = mobile ? 22 : 38, MOYEN = mobile ? 65 : 130, LOIN = mobile ? 420 : 1100;
const alea = s => () => { s |= 0; s = s + 0x6D2B79F5 | 0; let t = Math.imul(s ^ s >>> 15, 1 | s); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };
const hasard = (x, y, k) => { let h = Math.imul(x | 0, 374761393) ^ Math.imul(y | 0, 668265263) ^ Math.imul(k + 1013, 2246822519); h = Math.imul(h ^ h >>> 13, 1274126177); return ((h ^ h >>> 16) >>> 0) / 4294967296; };

// ---------------------------------------------------------------- Formes
/** Feuillage allégé : un bouquet sur « pas », agrandi pour garder la même masse. */
function allege(g, pas, k) {
  const p = g.attributes.position, groupes = Math.floor(p.count / 8); if (groupes < pas * 6) return g;
  const n = Math.floor(groupes / pas), o = new THREE.BufferGeometry(), src = ['position', 'normal', 'uv', 'aW', 'color'], idx = [];
  for (const a of src) { const A = g.attributes[a], s = A.itemSize, out = new Float32Array(n * 8 * s); for (let i = 0; i < n; i++) out.set(A.array.subarray(i * pas * 8 * s, (i * pas + 1) * 8 * s), i * 8 * s); o.setAttribute(a, new THREE.BufferAttribute(out, s)); }
  const q = o.attributes.position.array;
  for (let i = 0; i < n * 2; i++) {
    let x = 0, y = 0, z = 0; for (let v = 0; v < 4; v++) { x += q[(i * 4 + v) * 3] / 4; y += q[(i * 4 + v) * 3 + 1] / 4; z += q[(i * 4 + v) * 3 + 2] / 4; }
    for (let v = 0; v < 4; v++) { const w = (i * 4 + v) * 3; q[w] = x + (q[w] - x) * k; q[w + 1] = y + (q[w + 1] - y) * k; q[w + 2] = z + (q[w + 2] - z) * k; }
    idx.push(i * 4, i * 4 + 1, i * 4 + 2, i * 4, i * 4 + 2, i * 4 + 3);
  }
  o.setIndex(idx); o.computeBoundingSphere(); return o;
}
/** Tronc allégé : seulement les branches assez grosses pour se voir. */
function gros(g, k) {
  const seg = g.userData.seg; if (!seg) return g;
  const src = g.index.array, idx = []; for (const [a, b, r] of seg) if (r >= k) for (let i = a; i < b; i++) idx.push(src[i]);
  const o = new THREE.BufferGeometry(); for (const n in g.attributes) o.setAttribute(n, g.attributes[n]); o.setIndex(idx); o.boundingSphere = g.boundingSphere.clone(); return o;
}
const V = (x, y, z) => new THREE.Vector3(x, y, z);
function buisson(seed) {
  const b = meshBuf(), R = alea(seed * 991 + 5), H = 1.3, n = 74;
  for (let k = 0; k < n; k++) {
    const a = R() * 6.283, e = Math.pow(R(), 0.6) * 1.35, r = 0.55 * (0.75 + R() * 0.4), c = V(Math.cos(a) * Math.cos(e) * r * 1.15, 0.12 + Math.sin(e) * H * 0.62 + R() * 0.12, Math.sin(a) * Math.cos(e) * r * 1.15), N = c.clone().sub(V(0, 0.25, 0)).normalize();
    const q = new THREE.Quaternion().setFromEuler(new THREE.Euler((R() - 0.5) * 1.8, R() * 6.28, (R() - 0.5) * 1.8)), s = 0.34 + R() * 0.24, ao = 0.45 + 0.6 * Math.min(1, c.y / H + 0.25), t = ao * (0.85 + R() * 0.3);
    for (let i = 0; i < 2; i++) {
      const ax = V(i ? 0 : 1, 0, i ? 1 : 0).applyQuaternion(q).multiplyScalar(s), ay = V(0, 1, 0).applyQuaternion(q).multiplyScalar(s), s0 = b.p.length / 3, w = c.y * 0.10;
      [[-1, -1, 0, 0], [1, -1, 1, 0], [1, 1, 1, 1], [-1, 1, 0, 1]].forEach(([u, v, tu, tv]) => b.v(c.clone().addScaledVector(ax, u).addScaledVector(ay, v), N, tu, tv, w, k, [t, t * (0.95 + R() * 0.1), t * 0.9]));
      b.i.push(s0, s0 + 1, s0 + 2, s0, s0 + 2, s0 + 3);
    }
  }
  return b.geo();
}
function cactus(seed) {
  const b = meshBuf(), R = alea(seed * 677 + 3), H = 3.2, cotes = 26;
  const tige = (pts, r0) => {
    const base = b.p.length / 3, n = pts.length;
    for (let k = 0; k < n; k++) {
      const tg = pts[Math.min(n - 1, k + 1)].clone().sub(pts[Math.max(0, k - 1)]).normalize(), nx = V(0, 0, 1).cross(tg).normalize(), ny = tg.clone().cross(nx).normalize(), f = k / (n - 1), rr = r0 * (k === n - 1 ? 0.02 : Math.sqrt(Math.max(0.05, 1 - Math.pow(Math.max(0, f - 0.72) / 0.28, 2)))) * (0.82 + 0.18 * Math.min(1, f * 6));
      for (let j = 0; j <= cotes; j++) { const a = j / cotes * Math.PI * 2, c = Math.cos(a * 13), q = rr * (1 + 0.13 * c), N = nx.clone().multiplyScalar(Math.cos(a)).addScaledVector(ny, Math.sin(a)); const s = 0.62 + 0.38 * (c * 0.5 + 0.5); b.v(pts[k].clone().addScaledVector(N, q), N, 0, 0, 0, 0, [0.20 * s + 0.03, 0.30 * s + 0.02, 0.13 * s]); }
      if (k) for (let j = 0; j < cotes; j++) { const a = base + (k - 1) * (cotes + 1) + j, c = a + cotes + 1; b.i.push(a, a + 1, c, a + 1, c + 1, c); }
    }
  };
  const ligne = (n, f) => Array.from({ length: n + 1 }, (_, i) => f(i / n));
  const pen = (R() - 0.5) * 0.12; tige(ligne(16, t => V(pen * t * t * H, H * t, 0)), 0.19);
  const bras = Math.floor(R() * 3.4); let cote = R() < 0.5 ? 0 : Math.PI;
  for (let k = 0; k < bras; k++) {
    const y = H * (0.3 + R() * 0.25), a = cote + (R() - 0.5), l = 0.42 + R() * 0.16, h = H * (0.25 + R() * 0.25); cote += Math.PI;
    tige(ligne(14, t => { const u = Math.min(1, t / 0.35), v = Math.max(0, (t - 0.35) / 0.65), c = Math.sin(u * Math.PI / 2) * l; return V(Math.cos(a) * c, y + (1 - Math.cos(u * Math.PI / 2)) * l * 0.55 + v * h, Math.sin(a) * c); }), 0.115);
  }
  return b.geo();
}
let matBuisson = null, matCactus = null; const FORMES = new Map();
/** Une plante : pour chaque distance (près, moyen, loin), la liste des morceaux à dessiner. */
function forme(type, v) {
  const cle = type + v; if (FORMES.has(cle)) return FORMES.get(cle);
  let f;
  if (TREES[type]) {
    const g = treeGeometry({ species: type, seed: v * 7 + 3, height: HAUT[type] }), m = treeMaterials(TREES[type]), r = g.r0, palme = type === 'palmier';
    const feu = (pas, k) => (palme ? g.leaves : allege(g.leaves, pas, k)), n = g.leaves.attributes.position.count / 8, p1 = Math.max(1, Math.round(n / 420)), p2 = Math.max(2, Math.round(n / 90));
    f = [[[g.bark, m.bark], [g.leaves, m.leaf]], [[gros(g.bark, r * 0.25), m.bark], [feu(p1, Math.min(2.4, Math.pow(p1, 0.42))), m.leaf]], [[gros(g.bark, r * 0.7), m.bark], [feu(p2, Math.min(4.2, Math.pow(p2, 0.42))), m.leaf]]];
    f.rayon = r * 1.25; f.haut = Math.min(g.H, Math.max(2, g.H * 0.45));
  } else if (type === 'buisson') {
    const m = treeMaterials(TREES.chene); if (!matBuisson) { matBuisson = new THREE.MeshStandardMaterial({ map: leafTexture('feuillu'), alphaTest: 0.42, alphaToCoverage: true, vertexColors: true, side: THREE.DoubleSide, roughness: 0.75 }); matBuisson.onBeforeCompile = m.leaf.onBeforeCompile; matBuisson.customProgramCacheKey = () => 'maxy-buisson'; }
    const g = buisson(v + 1); f = [[[g, matBuisson]], [[allege(g, 3, 1.5), matBuisson]], [[allege(g, 9, 2.4), matBuisson]]];
  } else if (type === 'cactus') {
    matCactus = matCactus || new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.7 }); const g = cactus(v + 1); f = [[[g, matCactus]], [[g, matCactus]], [[g, matCactus]]]; f.rayon = 0.22; f.haut = 3;
  } else {
    const m = buildRock({ style: v % 2 ? 'casse' : 'galet', seed: v * 13 + 5, size: HAUT.rocher, color: '#8a8378' }); f = [[[m.geometry, m.material]], [[m.geometry, m.material]], [[m.geometry, m.material]]]; f.rayon = 0.5; f.haut = 0.7;
  }
  f.boule = f[0].reduce((r, [g]) => { if (!g.boundingSphere) g.computeBoundingSphere(); return Math.max(r, g.boundingSphere.center.length() + g.boundingSphere.radius); }, 0);
  FORMES.set(cle, f); return f;
}

// ---------------------------------------------------------------- Herbe et fleurs
let gHerbe = null, gFleur = null, mHerbe = null, mFleur = null;
function brins(n, fleur) {
  const p = [], w = [], i = [], R = alea(fleur ? 77 : 12);
  for (let k = 0; k < n; k++) {
    const a = R() * 6.283, d = Math.sqrt(R()) * (fleur ? 0.20 : 0.30), x = Math.cos(a) * d, z = Math.sin(a) * d, b = R() * 6.283, h = (fleur ? 0.44 : 0.34) * (0.55 + R() * 0.75), e = fleur ? 0.004 : 0.0075 + R() * 0.006, pl = 0.10 + R() * 0.22, c = Math.cos(b), s = Math.sin(b), q = p.length / 3;
    const pt = (u, t) => { const f = pl * t * t; p.push(x + c * u - s * f, h * t * (1 - 0.25 * pl * t), z + s * u + c * f); w.push(t, R() * 0.0 + k / n, 0); };
    pt(-e, 0); pt(e, 0); pt(-e * 0.8, 0.5); pt(e * 0.8, 0.5); pt(0, 1); i.push(q, q + 1, q + 2, q + 1, q + 3, q + 2, q + 2, q + 3, q + 4);
    if (fleur) {      // corolle : cinq pétales autour du cœur
      const fx = x - s * pl, fz = z + c * pl, fy = h * (1 - 0.25 * pl), r = 0.034 + R() * 0.022, q0 = p.length / 3; p.push(fx, fy + 0.002, fz); w.push(1, k / n, 2);
      for (let j = 0; j < 10; j++) { const t = j / 10 * 6.283, rr = r * (j % 2 ? 1 : 0.42); p.push(fx + Math.cos(t) * rr, fy + (j % 2 ? 0.010 : 0.003), fz + Math.sin(t) * rr); w.push(1, k / n, 1); }
      for (let j = 0; j < 10; j++) i.push(q0, q0 + 1 + (j + 1) % 10, q0 + 1 + j);
    }
  }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(p.map((_, k) => (k % 3 === 1 ? 1 : 0)), 3)); g.setAttribute('aB', new THREE.Float32BufferAttribute(w, 3)); g.setIndex(i); g.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 0.2, 0), 0.5); return g;
}
const TUILE = 10, PAS = mobile ? 0.8 : 0.46, COTE = Math.round(TUILE / PAS), ANNEAU = mobile ? 3 : 6, PORTEE = TUILE * (ANNEAU - 0.4);
function matiereBrins(fleur) {
  const m = new THREE.MeshStandardMaterial({ side: THREE.DoubleSide, roughness: 0.62, metalness: 0 });
  m.onBeforeCompile = sh => {
    Object.assign(sh.uniforms, { uFTime: FLORA.uTime, uFWind: FLORA.uWind, uSol: m.userData.sol, uOeil: m.userData.oeil }, CSH);
    sh.vertexShader = `attribute vec3 aB; varying vec3 vBr; varying vec3 vBw; uniform float uFTime; uniform vec3 uFWind; uniform vec3 uSol; uniform vec3 uOeil;
float hH(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float hN(vec2 p) { vec2 i = floor(p), f = fract(p); vec2 u = f * f * (3.0 - 2.0 * f); return mix(mix(hH(i), hH(i + vec2(1, 0)), u.x), mix(hH(i + vec2(0, 1)), hH(i + vec2(1, 1)), u.x), u.y); }
float hF(vec2 p) { return hN(p) * 0.55 + hN(p * 2.07 + 5.3) * 0.3 + hN(p * 4.3 + 1.7) * 0.15; }
` + sh.vertexShader.replace('#include <begin_vertex>', `#include <begin_vertex>
  {
    vec3 o = (modelMatrix * instanceMatrix * vec4(0.0, 0.0, 0.0, 1.0)).xyz; float t = aB.x, dist = distance(uOeil.xz, o.xz), alea = hH(o.xz + aB.y);
    transformed.y *= 1.0 - smoothstep(${(PORTEE * 0.62).toFixed(1)}, ${PORTEE.toFixed(1)}, dist * (0.88 + 0.24 * alea));      // l'herbe rentre dans le sol au loin, touffe par touffe
    transformed.xz *= 1.0 + smoothstep(8.0, 45.0, dist) * ${fleur ? '0.25' : '0.9'};
    vec2 wd = length(uFWind.xy) > 0.01 ? normalize(uFWind.xy) : vec2(1.0, 0.0);
    float raf = hN(o.xz * 0.11 - wd * uFTime * 1.5) * 1.35 + hN(o.xz * 0.43 - wd * uFTime * 2.6) * 0.5 - 0.35;      // rafales : des vagues qui courent sur la prairie
    float pl = (raf * 0.22 + sin(uFTime * 5.1 + alea * 40.0) * 0.022) * uFWind.z * t * t; vec3 lw = transpose(mat3(instanceMatrix)) * vec3(wd.x, 0.0, wd.y);
    transformed += lw * pl; transformed.y *= 1.0 - min(0.4, abs(pl) * 0.9);
    vBw = o; float n1 = hF(o.xz * 0.045), gl = dot(uSol, vec3(0.22, 0.71, 0.07));
    vec3 gr = mix(uSol, gl * vec3(1.12, 1.0, 0.36), 0.5) * mix(vec3(1.42, 1.12, 0.78), vec3(0.72, 0.86, 0.62), smoothstep(0.32, 0.68, n1));
    gr = mix(gr, gl * vec3(1.9, 1.5, 0.62), step(0.86, alea) * 0.75);      // quelques brins secs
    vBr = gr * mix(0.30, 1.28, t) * (0.78 + 0.44 * hH(o.zx + aB.y * 7.0));
    ${fleur ? `if (aB.z > 0.5) { float k = clamp(hN(o.xz * 0.35 + 3.0) * 0.6 + hH(o.xz * 3.1) * 0.55 - 0.08, 0.0, 1.0); vec3 pet = k < 0.30 ? vec3(0.86, 0.85, 0.80) : k < 0.48 ? vec3(0.90, 0.62, 0.04) : k < 0.64 ? vec3(0.78, 0.045, 0.03) : k < 0.80 ? vec3(0.36, 0.17, 0.70) : vec3(0.88, 0.30, 0.46); vBr = aB.z > 1.5 ? vec3(0.55, 0.30, 0.02) : pet * 0.85; }` : ''}
  }`);
    sh.fragmentShader = `varying vec3 vBr; varying vec3 vBw;\n${GLSL_OMBRE}\n` + sh.fragmentShader
      .replace('#include <color_fragment>', '#include <color_fragment>\n  diffuseColor.rgb = vBr;')
      .replace('#include <normal_fragment_begin>', '#include <normal_fragment_begin>\n  normal = normalize((viewMatrix * vec4(0.0, 1.0, 0.0, 0.0)).xyz + normal * 0.25);')
      .replace('#include <aomap_fragment>', '#include <aomap_fragment>\n  { float om = ombreNuage(vBw); reflectedLight.directDiffuse *= om; reflectedLight.directSpecular *= om * 0.35; reflectedLight.indirectSpecular *= 0.3; }');
  };
  m.userData.sol = { value: new THREE.Color('#5f7f3c') }; m.userData.oeil = { value: new THREE.Vector3() }; m.customProgramCacheKey = () => 'maxy-brins-1' + (fleur ? 'f' : 'h'); return m;
}

// ---------------------------------------------------------------- Le champ de plantes d'un terrain
const _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _p = new THREE.Vector3(), _s = new THREE.Vector3(), _y = new THREE.Vector3(0, 1, 0), _c = new THREE.Color(), _oeil = new THREE.Vector3(), _f = new THREE.Frustum(), _b = new THREE.Sphere(), _pv = new THREE.Matrix4(), _dir = new THREE.Vector3();
const VIVANTS = new Set();
export class Plantes {
  /** sol : { H() : hauteurs, N, size, terrain } */
  constructor(obj, sol) {
    this.obj = obj; this.sol = sol; this.lots = new Map(); this.tuiles = new Map(); this.oeil = new THREE.Vector3(1e9, 0, 0); this.vue = new THREE.Vector3(); this.perdu = 0;
    const g = this.g = new THREE.Group(); g.name = '__plantes'; g.userData.isFx = true; g.userData.box = new THREE.Box3(); obj.add(g); this.change(); VIVANTS.add(this);
  }
  hauteur(x, z) {
    const { N, size } = this.sol, H = this.sol.H(), a = Math.min(N - 1.001, Math.max(0, (x / size + 0.5) * (N - 1))), b = Math.min(N - 1.001, Math.max(0, (z / size + 0.5) * (N - 1))), i = a | 0, j = b | 0, u = a - i, v = b - j, k = j * N + i;
    return (H[k] * (1 - u) + H[k + 1] * u) * (1 - v) + (H[k + N] * (1 - u) + H[k + N + 1] * u) * v;
  }
  /** À appeler quand la liste, le relief ou la peinture change. */
  change(quoi = 'tout') { this.troncs = null;
    if (quoi !== 'herbe') {
      this.liste = []; const P = this.sol.terrain.plantes || {};
      for (const type in P) { if (!HAUT[type]) continue; const a = P[type]; for (let i = 0; i + 3 < a.length; i += 4) { const x = a[i] / 100, z = a[i + 1] / 100; this.liste.push({ type, v: Math.floor(hasard(a[i], a[i + 1], 1) * VARIANTES), x, y: this.hauteur(x, z) - (type === 'rocher' ? 0.42 * a[i + 2] / 100 : 0.05), z, s: a[i + 2] / 100, r: a[i + 3] * Math.PI / 180, t: hasard(a[i], a[i + 1], 2) }); } }
    }
    for (const t of this.tuiles.values()) t.vieille = true;
    this.oeil.x = 1e9;
  }
  /** Troncs et rochers qui arrêtent les objets : { x, y, z, r, h } dans le repère du terrain. */
  obstacles() { return this.liste.map(p => { const f = forme(p.type, p.v); return f.rayon ? { x: p.x, y: p.y, z: p.z, r: f.rayon * p.s, h: f.haut * p.s } : null; }).filter(Boolean); }
  lot(cle, geo, mat, ombre, besoin) {
    let l = this.lots.get(cle);
    if (!l || l.instanceMatrix.count < besoin) {
      if (l) { this.g.remove(l); l.dispose(); }
      l = new THREE.InstancedMesh(geo, mat, Math.ceil(besoin * 1.4) + 8); l.frustumCulled = false; l.castShadow = ombre; l.receiveShadow = true; l.raycast = THREE.Object3D.prototype.raycast; l.userData.isFx = true; l.userData.box = new THREE.Box3(); l.setColorAt(0, _c.set(1, 1, 1)); this.g.add(l); this.lots.set(cle, l);
    }
    return l;
  }
  update(camera) {
    const o = this.obj, sol = this.sol.terrain; o.updateWorldMatrix(true, false); camera.updateWorldMatrix(true, false);
    _oeil.setFromMatrixPosition(camera.matrixWorld); camera.getWorldDirection(_dir);
    const bouge = _oeil.distanceToSquared(this.oeil) > 2.2 || _dir.dot(this.vue) < 0.997;
    if (bouge && this.liste.length) this.arbres(camera); else if (bouge) for (const l of this.lots.values()) l.count = 0;
    if (bouge) { this.oeil.copy(_oeil); this.vue.copy(_dir); }
    this.prairie(o.worldToLocal(_oeil.clone()), sol);
  }
  arbres(camera) {
    _f.setFromProjectionMatrix(_pv.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse)); const W = this.obj.matrixWorld, k = W.getMaxScaleOnAxis(), tas = new Map();
    for (const p of this.liste) {
      const f = forme(p.type, p.v); _b.center.set(p.x, p.y + HAUT[p.type] * p.s * 0.5, p.z).applyMatrix4(W); const R = f.boule * p.s * k, d = _b.center.distanceTo(_oeil); _b.radius = R * 1.25 + d * 0.10;
      if (d - R > LOIN || (d > 45 + R && !_f.intersectsSphere(_b))) continue;
      const g = Math.min(2.2, Math.max(0.6, HAUT[p.type] * p.s / 9)), niv = d < PRES * g ? 0 : d < MOYEN * g ? 1 : 2, cle = p.type + '|' + p.v + '|' + niv; let l = tas.get(cle); if (!l) tas.set(cle, l = []); l.push(p);
    }
    for (const l of this.lots.values()) l.count = 0;
    for (const [cle, l] of tas) {
      const [type, v, niv] = cle.split('|'); forme(type, +v)[+niv].forEach(([geo, mat], m) => {
        const lot = this.lot(cle + '|' + m, geo, mat, true, l.length); lot.count = l.length;
        l.forEach((p, i) => { lot.setMatrixAt(i, _m.compose(_p.set(p.x, p.y, p.z), _q.setFromAxisAngle(_y, p.r), _s.setScalar(p.s))); const c = 0.86 + p.t * 0.26; lot.setColorAt(i, type === 'rocher' ? _c.setRGB(c, c, c) : _c.setRGB(c * (0.92 + p.t * 0.2), c, c * 0.95)); });
        lot.instanceMatrix.needsUpdate = lot.instanceColor.needsUpdate = true;
      });
    }
  }
  prairie(oeil, sol) {
    const { N, size } = this.sol, L = couches(sol, N), a = L.hautes, b = L.fleurs;
    if (!a && !b) { if (this.tuiles.size) { for (const t of this.tuiles.values()) this.vide(t); this.tuiles.clear(); } return; }
    if (!gHerbe) { gHerbe = brins(mobile ? 9 : 16, false); gFleur = brins(5, true); mHerbe = matiereBrins(false); mFleur = matiereBrins(true); }
    for (const m of [mHerbe, mFleur]) { m.userData.sol.value.set((sol.colors || {}).grass || '#5f7f3c'); m.userData.oeil.value.setFromMatrixPosition(this.obj.matrixWorld).add(oeil); }
    const ci = Math.floor(oeil.x / TUILE), cj = Math.floor(oeil.z / TUILE), M = Math.ceil(size / 2 / TUILE); let reste = this.tuiles.size ? 5 : 400;
    for (const [k, t] of this.tuiles) if (Math.abs(t.i - ci) > ANNEAU + 1 || Math.abs(t.j - cj) > ANNEAU + 1) { this.vide(t); this.tuiles.delete(k); }
    for (let r = 0; r <= ANNEAU && reste > 0; r++) for (let j = cj - r; j <= cj + r && reste > 0; j++) for (let i = ci - r; i <= ci + r && reste > 0; i++) {
      if (Math.max(Math.abs(i - ci), Math.abs(j - cj)) !== r || i < -M || j < -M || i >= M || j >= M) continue;
      const k = i + ',' + j, t = this.tuiles.get(k); if (t && !t.vieille) continue;
      if (t) this.vide(t); this.tuiles.set(k, this.seme(i, j, a, b)); reste--;
    }
  }
  vide(t) { for (const m of t.m) { this.g.remove(m); m.dispose(); } t.m.length = 0; }
  seme(ti, tj, A, B) {
    const { N, size } = this.sol, t = { i: ti, j: tj, m: [], vieille: false };
    const poids = (L, x, z) => { const u = (x / size + 0.5) * (N - 1), v = (z / size + 0.5) * (N - 1), i = Math.min(N - 2, Math.max(0, u | 0)), j = Math.min(N - 2, Math.max(0, v | 0)), a = u - i, b = v - j, k = j * N + i; return (L[k] * (1 - a) + L[k + 1] * a) * (1 - b) + (L[k + N] * (1 - a) + L[k + N + 1] * a) * b; };
    for (const [L, geo, mat, g] of [[A, gHerbe, mHerbe, 0], [B, gFleur, mFleur, 40]]) {
      if (!L) continue; const pas = 1, places = [];
      for (let j = 0; j < COTE; j += pas) for (let i = 0; i < COTE; i += pas) {
        const X = ti * COTE + i, Z = tj * COTE + j, x = ti * TUILE + (i + hasard(X, Z, g)) * PAS, z = tj * TUILE + (j + hasard(X, Z, g + 1)) * PAS; if (Math.abs(x) > size / 2 || Math.abs(z) > size / 2) continue;
        const w = poids(L, x, z); if (w < 0.06 || hasard(X, Z, g + 2) > w * 1.35) continue; places.push(x, this.hauteur(x, z) - 0.025, z, (0.55 + 0.45 * Math.min(1, w * 1.2)) * (0.75 + hasard(X, Z, g + 3) * 0.6), hasard(X, Z, g + 4) * 6.283);
      }
      if (!places.length) continue;
      const n = places.length / 5, m = new THREE.InstancedMesh(geo, mat, n); let bas = 1e9, haut = -1e9;
      for (let i = 0; i < n; i++) { const q = i * 5; bas = Math.min(bas, places[q + 1]); haut = Math.max(haut, places[q + 1]); m.setMatrixAt(i, _m.compose(_p.set(places[q], places[q + 1], places[q + 2]), _q.setFromAxisAngle(_y, places[q + 4]), _s.setScalar(places[q + 3]))); }
      m.boundingSphere = new THREE.Sphere(new THREE.Vector3((ti + 0.5) * TUILE, (bas + haut) / 2, (tj + 0.5) * TUILE), TUILE * 0.75 + (haut - bas) / 2 + 1);
      m.receiveShadow = true; m.castShadow = false; m.raycast = THREE.Object3D.prototype.raycast; m.userData.isFx = true; m.userData.box = new THREE.Box3(); this.g.add(m); t.m.push(m);
    }
    return t;
  }
  dispose() { VIVANTS.delete(this); for (const t of this.tuiles.values()) this.vide(t); for (const l of this.lots.values()) l.dispose(); this.lots.clear(); this.tuiles.clear(); }
}
SUIVIS.push((world, camera) => {
  if (!camera) return;
  for (const p of VIVANTS) { let r = p.obj; while (r.parent) r = r.parent; if (r === world.scene) { p.perdu = 0; if (p.obj.visible) p.update(camera); } else if (!r.isScene && ++p.perdu > 900) p.dispose(); }
});

/** Pinceau à plantes : en pose de nouvelles dans le rond (rayon en m, espace = distance entre deux), ou en retire si type est « gomme ». Renvoie vrai si la liste a changé. */
export function plante(t, type, x, z, rayon, espace, taille = 1, essais = 6) {
  const P = t.plantes = t.plantes || {}, lim = t.size / 2 - 0.5; let n = 0;
  if (type === 'gomme') { for (const k in P) { const a = P[k], o = []; for (let i = 0; i + 3 < a.length; i += 4) if (Math.hypot(a[i] / 100 - x, a[i + 1] / 100 - z) > rayon) o.push(a[i], a[i + 1], a[i + 2], a[i + 3]); if (o.length !== a.length) { n++; if (o.length) P[k] = o; else delete P[k]; } } return n > 0; }
  if (!HAUT[type]) return false;
  for (let e = 0; e < essais; e++) {
    const a = Math.random() * 6.283, d = Math.sqrt(Math.random()) * rayon, px = x + Math.cos(a) * d, pz = z + Math.sin(a) * d; if (Math.abs(px) > lim || Math.abs(pz) > lim) continue;
    let libre = true; for (const k in P) { const q = P[k], m = k === type ? espace : Math.min(espace, 1.2); for (let i = 0; i < q.length && libre; i += 4) if (Math.hypot(q[i] / 100 - px, q[i + 1] / 100 - pz) < m) libre = false; if (!libre) break; }
    if (!libre) continue; const s = taille * (0.72 + Math.random() * 0.56) * (type === 'rocher' ? 0.5 + Math.random() * 1.1 : 1);
    (P[type] = P[type] || []).push(Math.round(px * 100), Math.round(pz * 100), Math.max(5, Math.round(s * 100)), Math.round(Math.random() * 360)); n++;
  }
  return n > 0;
}
export const hauteurPlante = k => HAUT[k];
