// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Haydar (MaxyEngine). Licence MIT : voir LICENCE-NATURE-MIT.txt
// Plantes peintes sur un terrain : arbres, buissons, cactus et rochers (posés un par un par le pinceau), herbe haute et fleurs (semées autour de la caméra
// là où la peinture en demande). Tout est dessiné par lots ; de loin, un arbre garde sa silhouette avec beaucoup moins de feuilles.
// Enregistré dans terrain.plantes : { chene: [x, z, taille, angle, …] } en centimètres, pour cent et degrés.
import * as THREE from 'three';
import { treeGeometry, treeMaterials, meshBuf, matiereFeuille, TREES, SUIVIS } from './sc3d-nature.js';
import { FLEURS, fleur, fleurLoin, matiereFleur, buisson, fougere, touffeHerbe, matiereHerbe } from './sc3d-fleurs.js';
import { buildRock } from './sc3d-rock.js';
import { couches } from './sc3d-peinture.js';
import { coursEau, trace } from './sc3d-terrain.js';
import { brumeUniforms } from './sc3d-air.js';

const mobile = /Android|iPhone|iPad/i.test(navigator.userAgent);
export const PLANTES = [['chene', 'Chêne', 9], ['erable', 'Érable', 10], ['bouleau', 'Bouleau', 10], ['cerisier', 'Cerisier', 6], ['saule', 'Saule pleureur', 9], ['pin', 'Pin', 12], ['sapin', 'Sapin', 12], ['palmier', 'Palmier', 8], ['buisson', 'Buisson', 1.3], ['fougere', 'Fougère', 0.7], ['cactus', 'Cactus', 3.2], ['rocher', 'Rocher', 1.1], ...FLEURS];
const PETITES = new Set(['fougere', ...FLEURS.map(f => f[0])]), loinPetite = t => (t === 'tournesol' ? 170 : t === 'fougere' ? 95 : 75) * (mobile ? 0.6 : 1);
const HAUT = Object.fromEntries(PLANTES.map(([k, , h]) => [k, h])), VARIANTES = 4;
const PRES = mobile ? 22 : 38, MOYEN = mobile ? 65 : 130, LOIN = mobile ? 420 : 1100, TRESLOIN = mobile ? 700 : 3200;      // un arbre à l'horizon : quelques touffes, sans tronc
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
// Au-delà de la portée des ombres, un arbre garde une tache d'ombre douce à son pied : il ne flotte pas sur la colline.
// Elle s'efface dans la brume comme l'arbre et le sol : sinon elle resterait seule, noire, au milieu du brouillard
let gTache = null, matTache = null;
const _n = new THREE.Vector3(), _q2 = new THREE.Quaternion();
function tache() {
  if (gTache) return; gTache = new THREE.CircleGeometry(1, 14).rotateX(-Math.PI / 2);
  matTache = new THREE.ShaderMaterial({ fog: true, uniforms: { fogColor: { value: new THREE.Color() }, fogNear: { value: 1 }, fogFar: { value: 1000 }, fogDensity: { value: 0 }, ...brumeUniforms() }, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -8,
    vertexShader: '#include <fog_pars_vertex>\nvarying vec2 vU; varying float vF; void main() { vU = position.xz; vec4 w = modelMatrix * instanceMatrix * vec4(position, 1.0); vF = smoothstep(55.0, 100.0, distance(w.xyz, cameraPosition)) * (1.0 - smoothstep(450.0, 800.0, distance(w.xyz, cameraPosition))); vec4 mvPosition = viewMatrix * w; gl_Position = projectionMatrix * mvPosition;\n#include <fog_vertex>\n}',
    fragmentShader: '#include <fog_pars_fragment>\nvarying vec2 vU; varying float vF; void main() { float r = length(vU), a = 0.52 * vF * (1.0 - smoothstep(0.25, 1.0, r)); gl_FragColor = vec4(0.0);\n#include <fog_fragment>\n#ifdef USE_FOG\na *= 1.0 - fogFactor;\n#endif\ngl_FragColor = vec4(0.02, 0.03, 0.015, a);\n}' });
}
let matBuisson = null, matFougere = null, matCactus = null; const FORMES = new Map();
/** Une plante : pour chaque distance (près, moyen, loin), la liste des morceaux à dessiner. */
function forme(type, v) {
  const cle = type + v; if (FORMES.has(cle)) return FORMES.get(cle);
  let f;
  if (TREES[type]) {
    const g = treeGeometry({ species: type, seed: v * 7 + 3, height: HAUT[type] }), m = treeMaterials(TREES[type]), r = g.r0, palme = type === 'palmier';
    const feu = (pas, k) => (palme ? g.leaves : allege(g.leaves, pas, k)), n = g.leaves.attributes.position.count / 8, p1 = Math.max(1, Math.round(n / 420)), p2 = Math.max(2, Math.round(n / 90)), p3 = Math.max(3, Math.round(n / 30));
    f = [[[g.bark, m.bark], [g.leaves, m.leaf]], [[gros(g.bark, r * 0.25), m.bark], [feu(p1, Math.min(2.4, Math.pow(p1, 0.42))), m.leaf]], [[gros(g.bark, r * 0.7), m.bark], [feu(p2, Math.min(4.2, Math.pow(p2, 0.42))), m.leaf]], [[feu(p3, Math.min(5.6, Math.pow(p3, 0.44))), m.leaf]]];
    f.rayon = r * 1.25; f.haut = Math.min(g.H, Math.max(2, g.H * 0.45));
  } else if (type === 'buisson') {
    matBuisson = matBuisson || matiereFeuille('ovale');
    const g = buisson(v + 1); f = [[[g, matBuisson]], [[allege(g, 3, 1.5), matBuisson]], [[allege(g, 9, 2.4), matBuisson]]];
  } else if (type === 'fougere') {
    matFougere = matFougere || matiereFeuille('fougere'); const a = fougere(v + 1, 1), b = fougere(v + 1, 0); f = [[[a, matFougere]], [[b, matFougere]], [[b, matFougere]]];
  } else if (PETITES.has(type)) {
    const m = matiereFleur(loinPetite(type)); f = [[[fleur(type, v, 1), m]], [[fleur(type, v, 0), m]], [[fleurLoin(type, v), m]]];
  } else if (type === 'cactus') {
    matCactus = matCactus || new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.7 }); const g = cactus(v + 1); f = [[[g, matCactus]], [[g, matCactus]], [[g, matCactus]]]; f.rayon = 0.22; f.haut = 3;
  } else {
    const m = buildRock({ style: v % 2 ? 'casse' : 'galet', seed: v * 13 + 5, size: HAUT.rocher, color: '#8a8378' }); f = [[[m.geometry, m.material]], [[m.geometry, m.material]], [[m.geometry, m.material]]]; f.rayon = 0.5; f.haut = 0.7;
  }
  f.boule = f[0].reduce((r, [g]) => { if (!g.boundingSphere) g.computeBoundingSphere(); return Math.max(r, g.boundingSphere.center.length() + g.boundingSphere.radius); }, 0);
  FORMES.set(cle, f); return f;
}

// ---------------------------------------------------------------- Herbe et fleurs
let gHerbe = null, mHerbe = null, mFleur = null;
const TUILE = 10, PAS = mobile ? 0.8 : 0.40, COTE = Math.round(TUILE / PAS), ANNEAU = mobile ? 3 : 6, PORTEE = TUILE * (ANNEAU - 0.4);
/** Ce qui pousse tout seul dans une prairie fleurie ; chaque carré de 10 m en mélange trois, par taches. */
const PRE = ['marguerite', 'coquelicot', 'bleuet', 'boutondor', 'pissenlit', 'trefle', 'digitale'], VUE_FLEURS = mobile ? 24 : 46;

// ---------------------------------------------------------------- Le champ de plantes d'un terrain
const _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _p = new THREE.Vector3(), _s = new THREE.Vector3(), _y = new THREE.Vector3(0, 1, 0), _c = new THREE.Color(), _oeil = new THREE.Vector3(), _f = new THREE.Frustum(), _b = new THREE.Sphere(), _pv = new THREE.Matrix4(), _dir = new THREE.Vector3();
const VIVANTS = new Set();
const lisse = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
const nuage = (x, y, k) => { const i = Math.floor(x), j = Math.floor(y), u = x - i, v = y - j, a = u * u * (3 - 2 * u), b = v * v * (3 - 2 * v); return (hasard(i, j, k) * (1 - a) + hasard(i + 1, j, k) * a) * (1 - b) + (hasard(i, j + 1, k) * (1 - a) + hasard(i + 1, j + 1, k) * a) * b; };
const taches = (x, z, k) => nuage(x, z, k) * 0.55 + nuage(x * 2.1 + 4, z * 2.1, k + 1) * 0.3 + nuage(x * 4.3, z * 4.3 + 9, k + 2) * 0.15;
/**
 * Forêts qui poussent toutes seules (terrain.foret = { densite: 0 à 1 }) : serrées au pied des monts, clairières en plaine, sapins en altitude, buissons aux
 * lisières et près du rivage, rien sur le sable, la roche raide, la neige ni dans l'eau. Rien n'est enregistré : le même terrain redonne la même forêt.
 */
export function pousse(t, H, N, hauteur) {
  const o = [], size = +t.size || 60, dens = Math.min(1, Math.max(0, +(t.foret || {}).densite || 0)); if (!dens) return o;
  const lv = t.levels || {}, sable = Math.max(lv.sand == null ? 0.4 : +lv.sand, -50) + 1.6, neige = lv.snow == null ? 60 : +lv.snow, max = mobile ? 3500 : 16000, pas = Math.max(5.0, Math.sqrt(size * size * 0.42 / max)), n = Math.floor(size / pas), g = t.seed | 0, cell = size / (N - 1);
  const c = coursEau(t), eau = c && t.eau !== false ? [...trace(c.riviere, 7).map(p => [p[0], p[2], p[3] * 1.4 + 3]), ...c.lacs.map(l => [l[0], l[2], l[3] * 1.32 + 2])] : [];
  for (let j = 0; j < n && o.length < max; j++) for (let i = 0; i < n && o.length < max; i++) {
    const x = (i + 0.08 + hasard(i, j, g) * 0.84) * pas - size / 2, z = (j + 0.08 + hasard(i, j, g + 1) * 0.84) * pas - size / 2, h = hauteur(x, z); if (h < sable || h > neige * 1.02) continue;
    const e = cell * 1.2, px = (hauteur(x + e, z) - hauteur(x - e, z)) / (2 * e), pz = (hauteur(x, z + e) - hauteur(x, z - e)) / (2 * e), raide = Math.hypot(px, pz), a = hasard(i, j, g + 2);
    if (eau.some(q => Math.abs(q[0] - x) < q[2] && Math.hypot(q[0] - x, q[1] - z) < q[2])) continue;
    const alt = lisse(neige * 0.45, neige * 0.95, h), m = taches(x / 95 + 3, z / 95, g & 1023), dru = lisse(0.47, 0.57, m + Math.min(0.26, raide * 0.40) + (dens - 0.6) * 0.55) * (1 - lisse(0.95, 1.35, raide)) * (1 - lisse(neige * 0.62, neige, h + (m - 0.5) * neige * 0.4));
    const t0 = 0.72 + hasard(i, j, g + 3) * 0.5, pose = (type, s) => o.push({ type, v: Math.floor(hasard(i, j, g + 4) * VARIANTES), x, y: h - 0.05 - raide * 0.35, z, s, r: hasard(i, j, g + 5) * 6.2832, t: hasard(i, j, g + 6), b: 0.58 + 0.34 * nuage(x / 38 + 70, z / 38, (g & 1023) + 60) });
    if (a < dru * (0.55 + dens * 0.45)) { const k = hasard(i, j, g + 7), f = taches(x / 60 + 40, z / 60 + 9, (g & 1023) + 40); pose(k < alt * 1.15 ? (f > 0.52 ? 'pin' : 'sapin') : f < 0.42 ? 'chene' : f < 0.52 ? (k < 0.6 ? 'chene' : 'erable') : f < 0.60 ? (k < 0.5 ? 'bouleau' : 'chene') : k < 0.35 ? 'pin' : 'chene', t0 * (1 - alt * 0.25) * (0.75 + 0.25 * lisse(sable, sable + 6, h))); }
    else if (a > 1 - 0.16 * dens && raide < 1.2 && h < neige * 0.8) pose('buisson', 0.8 + t0);
    else if (raide > 0.25 && raide < 0.8 && a > 0.955) { const s = 0.7 + t0 * 1.3; pose('rocher', s); o[o.length - 1].y -= 0.35 * s + raide * s * 0.8; }
  }
  return o;
}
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
    if (quoi !== 'herbe' && this.sol.terrain.foret) this.liste.push(...pousse(this.sol.terrain, this.sol.H(), this.sol.N, (x, z) => this.hauteur(x, z)));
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
      const f = forme(p.type, p.v), petite = PETITES.has(p.type); _b.center.set(p.x, p.y + HAUT[p.type] * p.s * 0.5, p.z).applyMatrix4(W); const R = f.boule * p.s * k, d = _b.center.distanceTo(_oeil); _b.radius = R * 1.25 + d * 0.10;
      if (d - R > (petite ? loinPetite(p.type) : TREES[p.type] ? TRESLOIN : LOIN) || (d > 45 + R && !_f.intersectsSphere(_b))) continue;
      const g = Math.min(2.2, Math.max(0.6, HAUT[p.type] * p.s / 9)), niv = petite ? (d < 7 + R ? 0 : d < 24 + R * 4 ? 1 : 2) : d < PRES * g ? 0 : d < MOYEN * g ? 1 : d < MOYEN * 2.6 * g || !TREES[p.type] ? 2 : 3, cle = p.type + '|' + p.v + '|' + niv; let l = tas.get(cle); if (!l) tas.set(cle, l = []); l.push(p);
    }
    for (const l of this.lots.values()) l.count = 0;
    for (const [cle, l] of tas) {
      const [type, v, niv] = cle.split('|'); forme(type, +v)[+niv].forEach(([geo, mat], m) => {
        const lot = this.lot(cle + '|' + m, geo, mat, PETITES.has(type) ? +niv === 0 : +niv < 3, l.length); lot.count = l.length;
        l.forEach((p, i) => { lot.setMatrixAt(i, _m.compose(_p.set(p.x, p.y, p.z), _q.setFromAxisAngle(_y, p.r), _s.setScalar(p.s))); const c = 0.86 + p.t * 0.26; lot.setColorAt(i, type === 'rocher' || PETITES.has(type) ? _c.setRGB(c, c, c) : p.b ? _c.setRGB(c * p.b * (0.86 + p.t * 0.30), c * p.b, c * p.b * (0.98 - p.t * 0.2)) : _c.setRGB(c * (0.92 + p.t * 0.2), c, c * 0.95)); });
        lot.instanceMatrix.needsUpdate = lot.instanceColor.needsUpdate = true;
      });
    }
    const loin = []; for (const [cle, l] of tas) if (cle.at(-1) !== '0' && TREES[cle.split('|')[0]]) loin.push(...l);
    if (loin.length) {
      tache(); const lot = this.lot('ombre', gTache, matTache, false, loin.length); lot.receiveShadow = false; lot.renderOrder = 1; lot.count = loin.length;
      loin.forEach((p, i) => { const f = forme(p.type, p.v), r = f.boule * p.s * 0.42, e = 1.5; _n.set(this.hauteur(p.x - e, p.z) - this.hauteur(p.x + e, p.z), 2 * e, this.hauteur(p.x, p.z - e) - this.hauteur(p.x, p.z + e)).normalize(); lot.setMatrixAt(i, _m.compose(_p.set(p.x, p.y + 0.12, p.z), _q2.setFromUnitVectors(_y, _n), _s.set(r, 1, r))); });
      lot.instanceMatrix.needsUpdate = true;
    }
  }
  prairie(oeil, sol) {
    const { N, size } = this.sol, L = couches(sol, N), a = L.hautes, b = L.fleurs;
    if (!a && !b) { if (this.tuiles.size) { for (const t of this.tuiles.values()) this.vide(t); this.tuiles.clear(); } return; }
    if (!mHerbe) { gHerbe = [0, 1, 2].map(touffeHerbe); mHerbe = matiereHerbe(PORTEE); mFleur = matiereFleur(VUE_FLEURS); }
    mHerbe.userData.sol.value.set((sol.colors || {}).grass || '#5f7f3c'); mHerbe.userData.oeil.value.setFromMatrixPosition(this.obj.matrixWorld).add(oeil);
    const ci = Math.floor(oeil.x / TUILE), cj = Math.floor(oeil.z / TUILE), M = Math.ceil(size / 2 / TUILE); let reste = this.tuiles.size ? 5 : 400;
    for (const [k, t] of this.tuiles) if (Math.abs(t.i - ci) > ANNEAU + 1 || Math.abs(t.j - cj) > ANNEAU + 1) { this.vide(t); this.tuiles.delete(k); }
    for (let r = 0; r <= ANNEAU && reste > 0; r++) for (let j = cj - r; j <= cj + r && reste > 0; j++) for (let i = ci - r; i <= ci + r && reste > 0; i++) {
      if (Math.max(Math.abs(i - ci), Math.abs(j - cj)) !== r || i < -M || j < -M || i >= M || j >= M) continue;
      const k = i + ',' + j, t = this.tuiles.get(k); if (t && !t.vieille) continue;
      if (t) this.vide(t); this.tuiles.set(k, this.seme(i, j, a, b)); reste--;
    }
    // finesse selon la distance : brins courbes et pétales de près, silhouettes au loin
    for (const t of this.tuiles.values()) {
      const d = Math.hypot((t.i + 0.5) * TUILE - oeil.x, (t.j + 0.5) * TUILE - oeil.z), n = d < (mobile ? 0 : 13) ? 2 : d < (mobile ? 12 : 30) ? 1 : 0, f = d < (mobile ? 6 : 9) ? 0 : d < 24 ? 1 : 2; if (t.n === n && t.f === f && t.v === d < VUE_FLEURS + 8) continue; t.n = n; t.f = f; t.v = d < VUE_FLEURS + 8;
      for (const m of t.m) if (m.userData.finesse) { m.geometry = m.userData.finesse[f]; m.visible = t.v; } else m.geometry = gHerbe[n];
    }
  }
  vide(t) { for (const m of t.m) { this.g.remove(m); m.dispose(); } t.m.length = 0; }
  seme(ti, tj, A, B) {
    const { N, size } = this.sol, t = { i: ti, j: tj, m: [], vieille: false };
    const poids = (L, x, z) => { const u = (x / size + 0.5) * (N - 1), v = (z / size + 0.5) * (N - 1), i = Math.min(N - 2, Math.max(0, u | 0)), j = Math.min(N - 2, Math.max(0, v | 0)), a = u - i, b = v - j, k = j * N + i; return (L[k] * (1 - a) + L[k + 1] * a) * (1 - b) + (L[k + N] * (1 - a) + L[k + N + 1] * a) * b; };
    const lots = [];
    const pose = (L, g, chance, garde) => {
      const places = []; if (!L) return places;
      for (let j = 0; j < COTE; j++) for (let i = 0; i < COTE; i++) {
        const X = ti * COTE + i, Z = tj * COTE + j, x = ti * TUILE + (i + hasard(X, Z, g)) * PAS, z = tj * TUILE + (j + hasard(X, Z, g + 1)) * PAS; if (Math.abs(x) > size / 2 || Math.abs(z) > size / 2) continue;
        const w = poids(L, x, z); if (w < 0.06 || hasard(X, Z, g + 2) > w * 1.35 * chance || (garde && !garde(X, Z, x, z))) continue; places.push(x, this.hauteur(x, z) - 0.02, z, (0.55 + 0.45 * Math.min(1, w * 1.2)) * (0.75 + hasard(X, Z, g + 3) * 0.6), hasard(X, Z, g + 4) * 6.283);
      }
      return places;
    };
    lots.push([pose(A, 0, 1), mHerbe, null]);
    if (B) for (let e = 0; e < 3; e++) {      // des taches, une espèce par tache, qui se mêlent sur les bords
      const type = PRE[Math.floor(hasard(ti >> 1, tj >> 1, 70 + e) * 0.999 * PRE.length)], v = Math.floor(hasard(ti, tj, 80 + e) * VARIANTES);
      lots.push([pose(B, 40 + e * 7, type === 'digitale' ? 0.028 : mobile ? 0.12 : 0.17, (X, Z, x, z) => Math.sin(x * 0.55 + e * 2.1) + Math.cos(z * 0.47 + e * 1.3 + x * 0.2) + hasard(X, Z, 99) * 1.6 > 0.3), mFleur, [fleur(type, v, 1), fleur(type, v, 0), fleurLoin(type, v)]]);
    }
    for (const [places, mat, finesse] of lots) {
      if (!places.length) continue;
      const n = places.length / 5, m = new THREE.InstancedMesh(finesse ? finesse[2] : gHerbe[0], mat, n); let bas = 1e9, haut = -1e9;
      for (let i = 0; i < n; i++) { const q = i * 5; bas = Math.min(bas, places[q + 1]); haut = Math.max(haut, places[q + 1]); m.setMatrixAt(i, _m.compose(_p.set(places[q], places[q + 1], places[q + 2]), _q.setFromAxisAngle(_y, places[q + 4]), _s.setScalar(places[q + 3]))); }
      m.boundingSphere = new THREE.Sphere(new THREE.Vector3((ti + 0.5) * TUILE, (bas + haut) / 2, (tj + 0.5) * TUILE), TUILE * 0.75 + (haut - bas) / 2 + 1);
      m.receiveShadow = true; m.castShadow = false; m.raycast = THREE.Object3D.prototype.raycast; m.userData.isFx = true; m.userData.finesse = finesse; m.userData.box = new THREE.Box3(); this.g.add(m); t.m.push(m);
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
