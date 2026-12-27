// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Haydar (MaxyEngine). Licence MIT : voir LICENCE-NATURE-MIT.txt
// Arbres de MaxyEngine. Tout est calculé ici, sans aucune photo ni image de quelqu'un d'autre :
//   écorces : un relief (plaques, crevasses, anneaux) d'où viennent la couleur et le grain ;
//   feuilles : de vrais rameaux dessinés feuille par feuille, avec leurs nervures et leur pliure ;
//   branches : elles poussent vers la lumière disponible, puis grossissent selon ce qu'elles portent ;
//   lumière : le soleil traverse les feuilles, l'intérieur de la couronne reste à l'ombre.
import * as THREE from 'three';
import { CSH, GLSL_OMBRE } from './sc3d-nuages.js';

const MOBILE = typeof navigator !== 'undefined' && /Android|iPhone|iPad|Mobile/i.test(navigator.userAgent);
export const FLORA_SUN = { value: 1 };
export const FLORA = {
  uTime: { value: 0 }, uWind: { value: new THREE.Vector3(1.2, 1.2, 0.35) },
  uShoreOn: { value: 0 }, uShoreLevel: { value: 0 }
};
export const tirage = s => () => { s |= 0; s = s + 0x6D2B79F5 | 0; let t = Math.imul(s ^ s >>> 15, 1 | s); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };
const borne = (v, a = 0, b = 1) => (v < a ? a : v > b ? b : v), pas = (a, b, x) => { x = borne((x - a) / (b - a)); return x * x * (3 - 2 * x); }, mel = (a, b, t) => a + (b - a) * t;

// ---------------------------------------------------------------- Espèces
// base : hauteur des premières branches ; large : rayon de la couronne (part de la hauteur) ; bas : couronne large en bas (< 1) ou en haut (> 1)
export const TREE_SPECIES = [['chene', 'Chêne'], ['erable', 'Érable'], ['bouleau', 'Bouleau'], ['cerisier', 'Cerisier en fleurs'], ['saule', 'Saule pleureur'], ['pin', 'Pin'], ['sapin', 'Sapin'], ['palmier', 'Palmier']];
export function defaultTree() { return { species: 'chene', seed: 1, height: 9 }; }
export const TREES = {
  chene: { base: 0.24, large: 0.47, bas: 0.80, points: 560, rad: 0.030, bark: 'chene', leaf: 'chene', leafSize: 1.15, groupes: 1150, retombe: 0.12, lobes: 0.42 },
  erable: { base: 0.22, large: 0.36, bas: 0.72, points: 460, rad: 0.024, bark: 'erable', leaf: 'erable', leafSize: 1.10, groupes: 940, retombe: 0.10, lobes: 0.44 },
  bouleau: { base: 0.20, large: 0.22, bas: 0.66, points: 330, rad: 0.014, bark: 'bouleau', leaf: 'bouleau', leafSize: 0.95, groupes: 820, retombe: 0.55, lobes: 0.36, tronc: 0.92 },
  cerisier: { base: 0.24, large: 0.50, bas: 0.95, points: 420, rad: 0.027, bark: 'cerisier', leaf: 'cerisier', leafSize: 0.85, groupes: 1250, retombe: 0.05, lobes: 0.38 },
  saule: { base: 0.30, large: 0.44, bas: 1.0, points: 340, rad: 0.032, bark: 'saule', leaf: 'saule', leafSize: 2.1, groupes: 620, retombe: 5, lobes: 0.22 },
  pin: { base: 0.46, large: 0.27, bas: 0.95, points: 300, rad: 0.020, bark: 'pin', leaf: 'pin', leafSize: 0.95, groupes: 760, retombe: -0.25, lobes: 0.55, tronc: 0.95, amas: 11 },
  sapin: { conic: true, rad: 0.019, leaf: 'sapin', bark: 'sapin' },
  palmier: { palm: true, rad: 0.024, bark: 'palmier', leaf: 'palme' }
};

// ---------------------------------------------------------------- Bruits qui se répètent (pour des écorces sans couture)
function valeurs(cx, cy, g) {
  const R = tirage(g), G = Float32Array.from({ length: cx * cy }, R);
  return (u, v) => { const a = u * cx, b = v * cy; let i = Math.floor(a), j = Math.floor(b), f = a - i, h = b - j; f = f * f * (3 - 2 * f); h = h * h * (3 - 2 * h); i = ((i % cx) + cx) % cx; j = ((j % cy) + cy) % cy; const k = (i + 1) % cx, l = (j + 1) % cy; return (G[j * cx + i] * (1 - f) + G[j * cx + k] * f) * (1 - h) + (G[l * cx + i] * (1 - f) + G[l * cx + k] * f) * h; };
}
function fract(cx, cy, g, n = 4) { const o = []; let a = 0.5, s = 0; for (let k = 0; k < n; k++) { o.push([valeurs(cx << k, cy << k, g + k * 31), a]); s += a; a *= 0.5; } return (u, v) => { let r = 0; for (const [f, w] of o) r += f(u, v) * w; return r / s; }; }
/** Cellules : [distance à la crevasse, tirage de la plaque]. */
function plaques(cx, cy, g) {
  const R = tirage(g), P = Float32Array.from({ length: cx * cy * 3 }, R), o = [0, 0];
  return (u, v) => {
    const a = u * cx, b = v * cy, i = Math.floor(a), j = Math.floor(b); let d1 = 9, d2 = 9, id = 0;
    for (let y = -1; y < 2; y++) for (let x = -1; x < 2; x++) { const q = ((((j + y) % cy) + cy) % cy * cx + (((i + x) % cx) + cx) % cx) * 3, dx = i + x + P[q] - a, dy = j + y + P[q + 1] - b, d = dx * dx + dy * dy; if (d < d1) { d2 = d1; d1 = d; id = P[q + 2]; } else if (d < d2) d2 = d; }
    o[0] = Math.sqrt(d2) - Math.sqrt(d1); o[1] = id; return o;
  };
}
/** Image depuis des octets, avec ses versions réduites. */
function image(data, w, h, srgb) {
  const t = new THREE.DataTexture(data, w, h, THREE.RGBAFormat, THREE.UnsignedByteType); t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  t.wrapS = t.wrapT = THREE.RepeatWrapping; t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter; t.generateMipmaps = true; t.anisotropy = 8; t.needsUpdate = true; return t;
}

// ---------------------------------------------------------------- Écorces
const ECORCES = {
  // Crevasses profondes, longues crêtes liégeuses qui se rejoignent
  chene: () => crevasse(11, 9, 3, 0.13, [66, 54, 43], [120, 106, 88], [164, 151, 131], [122, 130, 98]),
  erable: () => crevasse(41, 13, 3, 0.09, [74, 65, 57], [124, 115, 104], [162, 154, 142], [130, 136, 112]),
  saule: () => crevasse(61, 7, 3, 0.18, [68, 56, 41], [122, 107, 82], [164, 148, 118], [114, 124, 82]),
  // Peau blanche, traits couchés, losanges noirs crevassés
  bouleau: () => {
    const g = fract(3, 4, 81, 4), s = fract(2, 90, 82, 3), t = fract(5, 26, 83, 4), f = fract(30, 40, 84, 3), P = plaques(9, 16, 85), R = tirage(86), T = Array.from({ length: 74 }, () => [R(), R(), 0.02 + R() * R() * 0.15, 0.0014 + R() * 0.0032, R()]);
    return (u, v, c) => {
      const st = s(u, v), gr = g(u, v), fi = f(u, v); let h = 0.60 + (st - 0.5) * 0.10 + (gr - 0.5) * 0.12, d = 0;
      for (const [x, y, l, e, k] of T) { let dv = v - y; dv -= Math.round(dv); if (dv > 0.012 || dv < -0.012) continue; let du = u - x; du -= Math.round(du); const q = (du / l) ** 2 + ((dv - du * 0.02 * (k - 0.5)) / e) ** 2; if (q < 1.6) d = Math.max(d, 1 - pas(0.5, 1.6, q)); }
      const n = pas(0.655, 0.74, gr + (t(u, v) - 0.5) * 0.34), pl = pas(0.03, 0.25, P(u, v)[0]), rose = pas(0.52, 0.72, t(u, v)) * 0.55;
      const b = [mel(226, 214, rose) - (1 - st) * 26, mel(221, 190, rose) - (1 - st) * 28, mel(210, 168, rose) - (1 - st) * 30], k = Math.max(d * 0.86, n);
      h = mel(h, 0.12 + pl * 0.42 + fi * 0.10, n) - d * 0.10; c[0] = mel(b[0], 38 + pl * 46 + fi * 18, k); c[1] = mel(b[1], 34 + pl * 42 + fi * 17, k); c[2] = mel(b[2], 31 + pl * 38 + fi * 16, k); return h;
    };
  },
  // Grandes plaques rousses en feuillets superposés, joints sombres et déchirés
  pin: () => {
    const w = fract(5, 6, 91, 5), w2 = fract(6, 5, 97, 5), A = plaques(5, 4, 92), B = plaques(9, 9, 98), f = fract(24, 40, 93, 4), l = fract(5, 9, 94, 5), g = fract(3, 4, 95, 3);
    return (u, v, c) => {
      const x = (w(u, v) - 0.5) * 0.34, y = (w2(u, v) - 0.5) * 0.26, a = A(u + x, v + y), d = a[0], id = a[1], b = B(u + x * 0.6, v + y * 0.6)[0], fi = f(u, v), e = pas(0.02, 0.20, d + (fi - 0.5) * 0.10), e2 = 0.72 + 0.28 * pas(0.0, 0.14, b);
      const F = l(u, v) * 5 + borne(d * 1.6) * 1.4 + id * 3, m = F - Math.floor(F), et = Math.floor(F), fe = 1 - pas(0.0, 0.10, m), r = tirage((id * 9973 | 0) + et * 71)(), gris = pas(0.42, 0.72, g(u, v)) * 0.75;
      const h = e * (0.40 + 0.28 * borne(d * 1.3) + 0.16 * m) * e2 - fe * 0.06 * e + fi * 0.13;
      for (let k = 0; k < 3; k++) { const q = mel([158, 108, 78][k] + r * [30, 24, 22][k], [146, 132, 118][k], gris * (0.35 + 0.65 * r)); c[k] = mel([84, 60, 47][k], q, e) * (0.76 + 0.40 * fi) * (1 - 0.20 * fe) * e2; } return h;
    };
  },
  // Petites écailles grises et brunes
  sapin: () => {
    const w = fract(5, 8, 101, 4), A = plaques(13, 17, 102), B = plaques(27, 36, 105), f = fract(30, 40, 103, 3), g = fract(3, 4, 104, 3);
    return (u, v, c) => { const q = (w(u, v) - 0.5) * 0.10, a = A(u + q, v + q * 0.7), d = a[0], id = a[1], b = pas(0.02, 0.22, B(u, v)[0]), e = pas(0.02, 0.22, d), fi = f(u, v), r = 0.78 + 0.44 * id, ro = pas(0.5, 0.8, g(u, v)); for (let k = 0; k < 3; k++) c[k] = mel([70, 58, 49][k], mel([118, 106, 96][k], [128, 96, 76][k], ro) * r * (0.78 + 0.36 * fi) * (0.80 + 0.20 * b), e); return e * (0.55 + id * 0.18) + b * 0.12 + fi * 0.14; };
  },
  // Cicatrices des anciennes palmes en anneaux, fibres en long
  palmier: () => {
    const w = fract(5, 7, 111, 4), f = fract(46, 7, 112, 3), g = fract(4, 5, 113, 4), k0 = fract(20, 30, 114, 3);
    return (u, v, c) => { const F = v * 15 + (w(u, v) - 0.5) * 0.85, m = F - Math.floor(F), an = 1 - pas(0.02, 0.17, m), fi = f(u, v), gr = g(u, v), h = 0.28 + 0.44 * Math.pow(m, 0.6) - an * 0.16 + fi * 0.16 + k0(u, v) * 0.08, cr = pas(0.74, 0.84, fi) * 0.5, r = 0.74 + 0.36 * fi + 0.16 * (gr - 0.5); for (let k = 0; k < 3; k++) c[k] = mel(mel([150, 138, 120][k], [116, 98, 78][k], gr) * r, [56, 45, 34][k], Math.max(an * 0.82, cr)); return h; };
  },
  // Peau lisse et satinée, lenticelles claires couchées
  cerisier: () => {
    const s = fract(2, 70, 121, 4), g = fract(3, 5, 122, 4), f = fract(30, 40, 123, 3), R = tirage(126), T = Array.from({ length: 150 }, () => [R(), R(), 0.015 + R() * 0.07, 0.0016 + R() * 0.0030]);
    return (u, v, c) => { const st = s(u, v), gr = g(u, v), fi = f(u, v); let d = 0; for (const [x, y, l, e] of T) { let dv = v - y; dv -= Math.round(dv); if (dv > 0.007 || dv < -0.007) continue; let du = u - x; du -= Math.round(du); const q = (du / l) ** 2 + (dv / e) ** 2; if (q < 1.5) d = Math.max(d, 1 - pas(0.4, 1.5, q)); } const r = 0.72 + st * 0.40 + (fi - 0.5) * 0.18; for (let k = 0; k < 3; k++) c[k] = mel(mel([104, 74, 66][k], [128, 112, 104][k], pas(0.4, 0.75, gr)) * r, [172, 138, 116][k], d * 0.75); return 0.45 + (st - 0.5) * 0.26 + d * 0.22 + fi * 0.10; };
  }
};
/** Écorce crevassée : des crêtes de bruit étirées en hauteur, tordues par un autre bruit, et des fentes en travers. */
function crevasse(g, cx, cy, large, creux, corps, crete, lichen) {
  const w = fract(4, 5, g, 5), a = valeurs(cx, cy, g + 1), b = valeurs(cx * 2 + 1, cy * 2 + 1, g + 2), d = valeurs(cx * 4, cy * 5, g + 3), t = fract(cx, 14, g + 4, 3), f = fract(26, 18, g + 5, 5), n = fract(3, 3, g + 6, 4), R = x => Math.abs(x * 2 - 1);
  return (u, v, c) => {
    const o = (w(u, v) - 0.5) * 0.30, q = (w(u + 0.31, v + 0.57) - 0.5) * 0.30, x = u + o, y = v + q, A = R(a(x, y)), B = R(b(x + 0.13, y)), D = R(d(x, y + 0.2)), fi = f(u, v), gr = n(u, v), T = R(t(x, y));
    const e = pas(0, large * 2.6, A + (fi - 0.5) * 0.16), e2 = pas(0, 0.42, B + (fi - 0.5) * 0.12), e3 = pas(0, 0.5, D), fen = pas(0.0, 0.11, T + (1 - B) * 0.08), corp = Math.pow(e, 0.8) * (0.55 + 0.45 * e2) * (0.80 + 0.20 * e3) * (0.86 + 0.14 * fen);
    const h = corp * (0.66 + 0.18 * A) + fi * 0.17, k1 = borne(corp * 0.75 + (fi - 0.5) * 0.75), l = pas(0.58, 0.72, gr + (fi - 0.5) * 0.35) * corp * 0.45;
    for (let k = 0; k < 3; k++) c[k] = mel(mel(creux[k], mel(corps[k], crete[k], k1), corp) * (0.80 + 0.38 * fi), lichen[k], l); return h;
  };
}
const BARKS = new Map();
/** { map, normalMap } : une largeur d'image vaut environ 50 cm de tour, sa hauteur 1,2 m. */
export function ecorce(kind) {
  if (BARKS.has(kind)) return BARKS.get(kind);
  const W = MOBILE ? 256 : 512, H = W * 2, F = (ECORCES[kind] || ECORCES.chene)(), h = new Float32Array(W * H), a = new Uint8Array(W * H * 4), b = new Uint8Array(W * H * 4), c = [0, 0, 0], K = W / 256 * 3.4;
  for (let j = 0, i = 0; j < H; j++) for (let k = 0; k < W; k++, i++) { h[i] = F((k + 0.5) / W, (j + 0.5) / H, c); a[i * 4] = borne(c[0], 0, 255); a[i * 4 + 1] = borne(c[1], 0, 255); a[i * 4 + 2] = borne(c[2], 0, 255); a[i * 4 + 3] = 255; }
  for (let j = 0, i = 0; j < H; j++) for (let k = 0; k < W; k++, i++) { const x = (h[j * W + (k + W - 1) % W] - h[j * W + (k + 1) % W]) * K, y = (h[((j + H - 1) % H) * W + k] - h[((j + 1) % H) * W + k]) * K, l = 1 / Math.sqrt(x * x + y * y + 1); b[i * 4] = (x * l * 0.5 + 0.5) * 255; b[i * 4 + 1] = (y * l * 0.5 + 0.5) * 255; b[i * 4 + 2] = (l * 0.5 + 0.5) * 255; b[i * 4 + 3] = 255; }
  const o = { map: image(a, W, H, true), normalMap: image(b, W, H, false) }; BARKS.set(kind, o); return o;
}

// ---------------------------------------------------------------- Feuilles : rameaux dessinés feuille par feuille
// Demi-contours, du pied (0) à la pointe (1) : largeur de chaque côté de la nervure
const CONTOURS = {
  chene: t => 0.31 * Math.pow(Math.sin(Math.PI * Math.min(1, 0.02 + 0.98 * Math.pow(t, 1.45))), 0.60) * (0.58 + 0.42 * Math.pow(Math.abs(Math.sin(Math.PI * (t * 4.6 + 0.35))), 0.55)) + 0.012,
  bouleau: t => 0.40 * Math.pow(Math.min(1, t / 0.28), 0.7) * Math.pow(Math.max(0, 1 - t), 0.95) * (1 + 0.10 * (((t * 17) % 1) - 0.5)) * 1.15,
  ovale: t => 0.27 * Math.pow(Math.sin(Math.PI * Math.pow(t, 0.86)), 0.85) * (1 + 0.05 * (((t * 21) % 1) - 0.5)),
  saule: t => 0.075 * Math.pow(Math.sin(Math.PI * Math.pow(t, 0.8)), 0.8)
};
const ERABLE = [[0, 0.02], [0.02, 0.13], [-0.10, 0.30], [0.05, 0.31], [0.07, 0.40], [0.20, 0.33], [0.24, 0.24], [0.34, 0.50], [0.46, 0.42], [0.56, 0.55], [0.58, 0.40], [0.70, 0.40], [0.55, 0.20], [0.62, 0.15], [0.72, 0.21], [0.74, 0.12], [0.86, 0.13], [1, 0]];
const rgb = (c, k = 1) => `rgb(${borne(c[0] * k, 0, 255) | 0},${borne(c[1] * k, 0, 255) | 0},${borne(c[2] * k, 0, 255) | 0})`;
/** Deux dessins menés ensemble : la couleur (g) et l'orientation de la surface (q). */
class Planche {
  constructor(S) { this.S = S; const f = () => { const c = document.createElement('canvas'); c.width = c.height = S; const g = c.getContext('2d', { willReadFrequently: true }); g.scale(S, S); g.lineCap = g.lineJoin = 'round'; return g; }; this.g = f(); this.q = f(); }
  pente(x, y) { const l = Math.sqrt(x * x + y * y + 1); return `rgb(${(x / l * 0.5 + 0.5) * 255 | 0},${(y / l * 0.5 + 0.5) * 255 | 0},${(1 / l * 0.5 + 0.5) * 255 | 0})`; }
  trait(pts, l0, l1, c, plat = false) { const { g, q } = this; for (let i = 1; i < pts.length; i++) { const w = mel(l0, l1, i / pts.length), a = pts[i - 1], b = pts[i], n = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1; for (const [x, s] of plat ? [[g, c]] : [[g, c], [q, this.pente(-(b[1] - a[1]) / n * 0.3, (b[0] - a[0]) / n * 0.3)]]) { x.strokeStyle = s; x.lineWidth = w; x.beginPath(); x.moveTo(a[0], a[1]); x.lineTo(b[0], b[1]); x.stroke(); } } }
  /** Une feuille. forme : contour ; pli : ouverture des deux moitiés ; dx, dy : inclinaison. */
  feuille(x, y, L, ang, forme, col, R, nerv = 7, pli = 0.45) {
    const { g, q } = this, ca = Math.cos(ang), sa = Math.sin(ang), co = CONTOURS[forme], tx = (R() - 0.5) * 0.9, ty = (R() - 0.5) * 0.9, cou = (R() - 0.5) * 0.22, ser = 0.80 + R() * 0.24;
    const P = (t, w) => { const yy = w + cou * t * t; return [x + (t * ca - yy * sa) * L, y + (t * sa + yy * ca) * L]; };
    const bord = []; if (forme === 'erable') for (const [t, w] of ERABLE) bord.push([t, w * 0.95]); else for (let i = 0; i <= 52; i++) bord.push([i / 52, co(i / 52) * ser]);
    for (const s of [1, -1]) {
      for (const [c, st] of [[g, null], [q, this.pente(tx - sa * -pli * s, ty + ca * -pli * s)]]) {
        c.beginPath(); c.moveTo(...P(0, 0)); for (const [t, w] of bord) c.lineTo(...P(t, w * s)); for (let i = 6; i >= 0; i--) c.lineTo(...P(i / 6, 0)); c.closePath();
        if (st) c.fillStyle = st; else { const a = P(0, 0), b = P(1, 0), d = g.createLinearGradient(a[0], a[1], b[0], b[1]), k = s > 0 ? 1.07 : 0.90; d.addColorStop(0, rgb(col, k * 0.86)); d.addColorStop(0.55, rgb(col, k)); d.addColorStop(1, rgb([col[0] * 1.10, col[1] * 1.04, col[2]], k)); c.fillStyle = d; } c.fill();
      }
      g.strokeStyle = rgb([col[0] * 1.35 + 14, col[1] * 1.22 + 12, col[2] * 1.2 + 8], 1); g.globalAlpha = 0.42; g.lineWidth = L * 0.010;
      const larg = t => { if (forme !== 'erable') return co(t) * ser; return 0.4 * Math.sin(Math.PI * Math.min(1, t + 0.1)); };
      g.beginPath(); for (let i = 1; i <= nerv; i++) { const t = i / (nerv + 1) * 0.82; g.moveTo(...P(t, 0)); const t2 = Math.min(0.97, t + 0.15); g.lineTo(...P(t2, larg(t2) * 0.82 * s)); } g.stroke(); g.globalAlpha = 1;
    }
    g.strokeStyle = rgb([col[0] * 1.5 + 22, col[1] * 1.32 + 18, col[2] * 1.3 + 14]); g.globalAlpha = 0.75; g.lineWidth = L * 0.022; g.beginPath(); g.moveTo(...P(-0.14, 0)); for (let i = 1; i <= 6; i++) g.lineTo(...P(i / 6 * 0.96, 0)); g.stroke(); g.globalAlpha = 1;
  }
  textures() {
    const S = this.S, A = this.g.getImageData(0, 0, S, S).data, B = this.q.getImageData(0, 0, S, S).data, m = [0, 0, 0]; let n = 0;
    for (let i = 0; i < A.length; i += 4) if (A[i + 3] > 200) { m[0] += A[i]; m[1] += A[i + 1]; m[2] += A[i + 2]; n++; }
    for (let i = 0; i < A.length; i += 4) { if (A[i + 3] < 128) for (let k = 0; k < 3; k++) A[i + k] = m[k] / Math.max(1, n); if (B[i + 3] < 128) { B[i] = B[i + 1] = 128; B[i + 2] = 255; } B[i + 3] = 255; }      // pas de liseré noir autour des feuilles
    const o = { map: image(new Uint8Array(A.buffer), S, S, true), relief: image(new Uint8Array(B.buffer), S, S, false) }; o.map.wrapS = o.map.wrapT = o.relief.wrapS = o.relief.wrapT = THREE.ClampToEdgeWrapping; return o;
  }
}
const VERTS = {
  chene: [[94, 127, 43], [110, 144, 49], [79, 112, 38], [125, 154, 58], [101, 132, 38]], erable: [[101, 142, 45], [118, 156, 52], [86, 124, 40], [134, 166, 60]], bouleau: [[139, 178, 58], [156, 193, 69], [120, 161, 52], [168, 198, 81]],
  saule: [[139, 166, 74], [154, 178, 85], [120, 149, 63], [166, 185, 99]], ovale: [[84, 122, 43], [101, 139, 49], [72, 107, 38], [118, 151, 60]]
};
/** Un rameau : tige, brindilles de chaque côté, feuilles alternées. Le pied est en haut de l'image (y = 0). */
function rameau(p, R, { forme, pal, L, pasB = 0.12, ouv = 0.85, lb = 0.40, nerv = 7, bois = [92, 74, 52], parB = 5 }) {
  const lot = [], X = t => 0.5 + Math.sin(t * 3 + 0.4) * 0.025, axe = []; for (let i = 0; i <= 12; i++) axe.push([X(i / 12), i / 12 * 0.86]); p.trait(axe, 0.012, 0.004, rgb(bois));
  const pose = (x, y, a, k) => { const c = pal[R() * pal.length | 0]; lot.push([x, y, L * (0.72 + R() * 0.42) * k, a, [c[0] * (0.94 + R() * 0.12), c[1], c[2]], R()]); };
  let s = R() < 0.5 ? 1 : -1;
  for (let t = 0.07; t < 0.86; t += pasB * (0.8 + R() * 0.4)) {
    s = -s; const l = lb * (1 - 0.55 * t) * (0.8 + R() * 0.35), a0 = Math.PI / 2 - s * ouv * (0.8 + R() * 0.4), b = [[X(t), t]]; let a = a0; for (let i = 1; i <= 5; i++) { a += s * 0.07; b.push([b[i - 1][0] + Math.cos(a) * l / 5, b[i - 1][1] + Math.sin(a) * l / 5]); } p.trait(b, 0.006, 0.0025, rgb(bois, 1.1));
    for (let i = 0; i < parB; i++) { const f = (i + 0.7) / parB * 5, k = Math.min(4, f | 0), x = mel(b[k][0], b[k + 1][0], f - k), y = mel(b[k][1], b[k + 1][1], f - k), c = i % 2 ? 1 : -1; pose(x, y, i === parB - 1 ? a : a + c * (0.75 + R() * 0.45), 1 - 0.1 * (i / parB)); }
  }
  for (let t = 0.2; t < 0.9; t += 0.10) pose(X(t), t * 0.86, Math.PI / 2 + (R() < 0.5 ? 1 : -1) * (0.5 + R() * 0.6), 0.95); pose(X(1), 0.80, Math.PI / 2, 1);
  lot.sort((a, b) => a[5] - b[5]); lot.forEach(([x, y, l, a, c], i) => { const k = 0.66 + 0.40 * i / lot.length; p.feuille(x, y, l, a, forme, [c[0] * k, c[1] * k, c[2] * k], R, nerv); });      // celles de derrière d'abord, plus sombres
}
const FEUILLES = {
  chene: (p, R) => rameau(p, R, { forme: 'chene', pal: VERTS.chene, L: 0.140, pasB: 0.092, lb: 0.43, parB: 6 }),
  erable: (p, R) => rameau(p, R, { forme: 'erable', pal: VERTS.erable, L: 0.145, pasB: 0.105, lb: 0.43, parB: 5, nerv: 4 }),
  bouleau: (p, R) => rameau(p, R, { forme: 'bouleau', pal: VERTS.bouleau, L: 0.105, pasB: 0.075, lb: 0.44, parB: 7, bois: [74, 52, 42] }),
  ovale: (p, R) => rameau(p, R, { forme: 'ovale', pal: VERTS.ovale, L: 0.125, pasB: 0.085, lb: 0.44, parB: 6 }),
  saule: (p, R) => { for (let k = 0; k < 9; k++) { let x = 0.5 + (k - 4) * 0.075 + (R() - 0.5) * 0.04, y = 0; const b = [[x, y]], n = 26, l = 0.72 + R() * 0.26; for (let i = 0; i < n; i++) { x += (R() - 0.5) * 0.012; y += l / n; b.push([x, y]); } p.trait(b, 0.0045, 0.002, rgb([150, 142, 74])); for (let i = 1; i < b.length; i++) for (const s of [1, -1]) if (R() < 0.86) { const c = VERTS.saule[R() * 4 | 0]; p.feuille(b[i][0], b[i][1], 0.075 + R() * 0.045, Math.PI / 2 - s * (0.28 + R() * 0.42), 'saule', [c[0] * (0.75 + R() * 0.35), c[1] * (0.78 + R() * 0.3), c[2] * 0.9], R, 0); } } },
  cerisier: (p, R) => {      // fleurs roses en bouquets, quelques jeunes feuilles bronze
    const bois = [], axe = []; for (let i = 0; i <= 10; i++) axe.push([0.5 + Math.sin(i * 0.5) * 0.02, i / 10 * 0.86]); p.trait(axe, 0.013, 0.004, rgb([88, 60, 52]));
    for (let t = 0.08; t < 0.86; t += 0.10) { const s = bois.length % 2 ? 1 : -1, l = 0.36 * (1 - 0.45 * t) * (0.8 + R() * 0.4), a = Math.PI / 2 - s * (0.7 + R() * 0.4), b = [[0.5, t]]; for (let i = 1; i <= 4; i++) b.push([0.5 + Math.cos(a) * l * i / 4, t + Math.sin(a) * l * i / 4]); p.trait(b, 0.007, 0.003, rgb([96, 66, 56])); bois.push(b); }
    for (let k = 0; k < 16; k++) { const b = bois[R() * bois.length | 0], q = b[1 + (R() * 4 | 0)]; p.feuille(q[0], q[1], 0.09 + R() * 0.04, R() * 6.28, 'ovale', [126, 112, 52], R, 5); }
    const fl = []; for (const b of [...bois, axe]) for (const q of b.slice(1)) for (let k = 0; k < 5; k++) fl.push([q[0] + (R() - 0.5) * 0.11, q[1] + (R() - 0.5) * 0.11, R()]);
    fl.sort((a, b) => a[2] - b[2]).forEach(([x, y], n) => {
      const r = 0.034 + R() * 0.012, a0 = R() * 6.28, k = 0.80 + 0.22 * n / fl.length, c = [mel(236, 250, R()) * k, mel(172, 214, R()) * k, mel(190, 222, R()) * k], ec = 0.72 + R() * 0.28;
      for (let i = 0; i < 5; i++) { const a = a0 + i * 1.2566; for (const [g, st] of [[p.g, rgb(c, 0.94 + 0.08 * (i % 2))], [p.q, p.pente(Math.cos(a) * 0.5, Math.sin(a) * 0.5)]]) { g.fillStyle = st; g.save(); g.translate(x + Math.cos(a) * r * 0.55, y + Math.sin(a) * r * 0.55 * ec); g.rotate(a); g.beginPath(); g.ellipse(0, 0, r * 0.58, r * 0.46, 0, 0, 6.283); g.fill(); g.restore(); } }
      p.g.fillStyle = rgb([206, 92, 118], k); p.g.beginPath(); p.g.arc(x, y, r * 0.24, 0, 6.283); p.g.fill(); p.g.fillStyle = rgb([238, 208, 110], k); for (let i = 0; i < 7; i++) { const a = R() * 6.28, d = r * (0.25 + R() * 0.3); p.g.beginPath(); p.g.arc(x + Math.cos(a) * d, y + Math.sin(a) * d, r * 0.06, 0, 6.283); p.g.fill(); }
    });
  },
  sapin: (p, R) => {      // rameau plat de sapin : aiguilles courtes et serrées sur chaque brindille
    const aig = (b, l) => { for (let i = 1; i < b.length; i++) { const [x0, y0] = b[i - 1], [x1, y1] = b[i], a = Math.atan2(y1 - y0, x1 - x0), n = Math.ceil(Math.hypot(x1 - x0, y1 - y0) / 0.0052); for (let k = 0; k < n; k++) for (const s of [1, -1]) { const f = k / n, x = mel(x0, x1, f), y = mel(y0, y1, f), e = a + s * (0.62 + R() * 0.55), v = 0.62 + R() * 0.55, L = l * (0.75 + R() * 0.4); p.trait([[x, y], [x + Math.cos(e) * L, y + Math.sin(e) * L]], 0.0036, 0.0026, rgb([mel(74, 100, R()) * v, mel(108, 128, R()) * v, mel(62, 70, R()) * v])); } } };
    const axe = [[0.5, 0]]; for (let i = 1; i <= 10; i++) axe.push([0.5 + Math.sin(i * 0.7) * 0.008, i * 0.094]);
    for (let t = 0.05; t < 0.88; t += 0.074) for (const s of [1, -1]) { const l = 0.44 * Math.pow(1 - t, 0.75) * (0.8 + R() * 0.3) * Math.min(1, 0.55 + t * 3), b = [[0.5, t]]; let a = Math.PI / 2 - s * (0.95 + R() * 0.15); for (let i = 1; i <= 5; i++) { a += s * 0.05; b.push([b[i - 1][0] + Math.cos(a) * l / 5, b[i - 1][1] + Math.sin(a) * l / 5]); } p.trait(b, 0.006, 0.003, rgb([92, 70, 48])); aig(b, 0.021); }
    p.trait(axe, 0.012, 0.004, rgb([96, 74, 52])); aig(axe, 0.024);
  },
  pin: (p, R) => {      // longues aiguilles en pinceaux au bout des brindilles
    const touffe = (x, y, a, n, l) => { for (let i = 0; i < n; i++) { const e = a + (R() + R() - 1) * 1.25, L = l * (0.7 + R() * 0.4), c = (R() - 0.5) * 0.5, v = 0.62 + 0.5 * i / n + R() * 0.12, d = (R() - 0.5) * 0.02; p.trait([[x + d, y], [x + d + Math.cos(e) * L * 0.55, y + Math.sin(e) * L * 0.55], [x + d + Math.cos(e + c * 0.4) * L, y + Math.sin(e + c * 0.4) * L]], 0.0032, 0.0020, rgb([mel(96, 124, R()) * v, mel(126, 148, R()) * v, mel(70, 86, R()) * v])); } };
    const axe = []; for (let i = 0; i <= 8; i++) axe.push([0.5 + Math.sin(i * 0.8) * 0.012, i * 0.08]); p.trait(axe, 0.016, 0.007, rgb([120, 88, 62]));
    for (let t = 0.10; t < 0.62; t += 0.088) for (const s of [1, -1]) { const l = 0.26 * (1 - 0.35 * t), a = Math.PI / 2 - s * (0.75 + R() * 0.3), x = 0.5 + Math.cos(a) * l, y = t + Math.sin(a) * l; p.trait([[0.5, t], [x, y]], 0.009, 0.005, rgb([124, 92, 64])); touffe(mel(0.5, x, 0.6), mel(t, y, 0.6), a, 20, 0.14); touffe(x, y, a, 34, 0.16); }
    touffe(0.5, 0.50, Math.PI / 2, 28, 0.18); touffe(0.5, 0.66, Math.PI / 2, 50, 0.22);
  },
  palme: (p, R) => {      // folioles longues et pliées, de chaque côté de la nervure
    const L = []; for (let y = 0.05; y < 0.95; y += 0.0105) for (const s of [1, -1]) L.push([y + (R() - 0.5) * 0.004, s]);
    for (const [y, s] of L) { const l = 0.47 * Math.pow(Math.sin(Math.PI * Math.min(1, (y + 0.10) / 1.12)), 0.7) * (0.88 + R() * 0.14), a = mel(1.25, 0.55, y) + (R() - 0.5) * 0.10, v = 0.72 + R() * 0.42, b = [[0.5 + s * 0.004, y]]; let e = a; for (let i = 1; i <= 6; i++) { b.push([b[i - 1][0] + s * Math.sin(e) * l / 6, Math.min(0.995, b[i - 1][1] + Math.cos(e) * l / 6)]); e -= 0.05; } const sec = R() < 0.05 ? 1 : 0; p.trait(b, 0.0100, 0.0030, rgb([mel(98, 168, sec) * v, mel(122, 142, sec) * v, mel(48, 78, sec) * v])); p.trait(b.slice(0, 5), 0.0018, 0.001, rgb([mel(138, 178, sec) * v, 158 * v, 82 * v]), true); }
    p.trait([[0.5, 0], [0.5, 0.5], [0.5, 0.97]], 0.018, 0.004, rgb([150, 146, 78]));
  },
  fougere: (p, R) => {
    for (let y = 0.10; y < 0.97; y += 0.026) for (const s of [1, -1]) { const l = 0.46 * Math.pow(Math.sin(Math.PI * Math.pow((y - 0.02) / 0.99, 0.72)), 0.9), n = Math.max(4, l / 0.016 | 0), a = 1.12 - y * 0.3, v = 0.80 + R() * 0.3, b = [[0.5, y]]; for (let i = 1; i <= n; i++) b.push([0.5 + s * Math.sin(a) * l * i / n, y + Math.cos(a) * l * i / n]); for (let i = 1; i <= n; i++) for (const q of [1, -1]) { const L = 0.026 * (1 - 0.75 * i / n) * (l / 0.4 + 0.4), c = [78 * v, 116 * v, 40 * v]; p.feuille(b[i][0], b[i][1], L, Math.atan2(Math.cos(a), s * Math.sin(a)) + q * 1.05, 'ovale', c, R, 0, 0.3); } p.trait(b, 0.003, 0.0015, rgb([128, 142, 66])); }
    p.trait([[0.5, 0], [0.5, 0.5], [0.5, 0.98]], 0.010, 0.002, rgb([134, 128, 62]));
  }
};
const LEAVES = new Map();
/** { map, relief } : couleur et transparence, puis orientation de la surface. */
export function feuillage(kind) {
  if (LEAVES.has(kind)) return LEAVES.get(kind);
  const p = new Planche(MOBILE ? 512 : 1024); (FEUILLES[kind] || FEUILLES.ovale)(p, tirage(kind.length * 331 + kind.charCodeAt(0))); const o = p.textures(); LEAVES.set(kind, o); return o;
}

// ---------------------------------------------------------------- Matières
/** Balancement dans le vent (troncs, branches, feuilles) : même calcul pour tous, décalé selon la place de l'arbre. aW = (souplesse, décalage). */
export function swayShader(sh, leaf) {
  sh.uniforms.uFTime = FLORA.uTime; sh.uniforms.uFWind = FLORA.uWind;
  sh.vertexShader = 'attribute vec2 aW; uniform float uFTime; uniform vec3 uFWind; varying vec3 vFlP;\n' + sh.vertexShader.replace('#include <begin_vertex>', `#include <begin_vertex>
  {
    #ifdef USE_INSTANCING
    mat4 mxM = modelMatrix * instanceMatrix;
    #else
    mat4 mxM = modelMatrix;
    #endif
    vec3 org = (mxM * vec4(0.0, 0.0, 0.0, 1.0)).xyz;
    float ph = dot(org.xz, vec2(0.13, 0.17)) + aW.y;
    float sw = sin(uFTime * 1.05 + ph) * 0.55 + sin(uFTime * 2.3 + ph * 1.7) * 0.25;
    vec2 wd = length(uFWind.xy) > 0.01 ? normalize(uFWind.xy) : vec2(0.0);
    mat3 inv = transpose(mat3(mxM)); inv /= max(1e-4, dot(inv[1], inv[1]));
    vec3 lw = inv * vec3(wd.x, 0.0, wd.y);
    transformed += lw * (0.6 + 0.4 * sw) * aW.x * uFWind.z * 0.22;
    ${leaf ? 'transformed += vec3(sin(uFTime * 6.7 + aW.y * 9.0), sin(uFTime * 5.3 + aW.y * 4.0) * 0.6, cos(uFTime * 7.3 + aW.y * 6.0)) * 0.030 * uFWind.z * min(1.0, aW.x + 0.3);' : ''}
    vFlP = (mxM * vec4(transformed, 1.0)).xyz;
  }`);
}
const OMBRE_FIN = '#include <aomap_fragment>\n  { float om = ombreNuage(vFlP); reflectedLight.directDiffuse *= om; reflectedLight.directSpecular *= om; }';
/** Lumière d'une matière fine (feuille, pétale, brin d'herbe) : une part du soleil la traverse. uTrav : couleur et force de ce qui passe. */
export const GLSL_TRAVERSE = /* glsl */`
uniform vec3 uTrav; vec3 mxCouronne = vec3(0.0); float mxAbri = 1.0;      // couronne : côté de l'arbre où se trouve la feuille ; abri : 0 au cœur, 1 au bord
void RE_Direct_Fine(const in IncidentLight lumiere, const in vec3 geometryPosition, const in vec3 geometryNormal, const in vec3 geometryViewDir, const in vec3 geometryClearcoatNormal, const in PhysicalMaterial material, inout ReflectedLight reflectedLight) {
  IncidentLight directLight = lumiere; if (dot(mxCouronne, mxCouronne) > 0.1) directLight.color *= mix(0.20, 1.0, smoothstep(-0.45, 0.60, dot(mxCouronne, lumiere.direction))) * mix(0.45, 1.0, mxAbri * mxAbri);      // l'arbre se fait de l'ombre à lui-même, même au loin
  RE_Direct_Physical(directLight, geometryPosition, geometryNormal, geometryViewDir, geometryClearcoatNormal, material, reflectedLight);
  float dos = saturate(0.45 - 0.55 * dot(geometryNormal, directLight.direction)), face = pow(saturate(dot(-geometryViewDir, directLight.direction)), 5.0), pres = mix(1.0, 0.30, smoothstep(60.0, 420.0, -geometryPosition.z));      // au loin, une feuille en cache une autre : moins de lumière traverse
  reflectedLight.directDiffuse += directLight.color * material.diffuseColor * uTrav * pres * (dos * 0.75 + face * 1.1) * RECIPROCAL_PI;
}
#undef RE_Direct
#define RE_Direct RE_Direct_Fine
`;
/** Matière d'un feuillage dessiné sur des cartes. */
export function matiereFeuille(kind, { trav = [1.15, 1.35, 0.42], masse = 0.22 } = {}) {
  const T = feuillage(kind), m = new THREE.MeshStandardMaterial({ map: T.map, alphaTest: 0.40, alphaToCoverage: true, vertexColors: true, side: THREE.DoubleSide, roughness: 0.58, metalness: 0, envMapIntensity: 0.85 });
  m.onBeforeCompile = sh => {
    swayShader(sh, true); Object.assign(sh.uniforms, CSH, { uTrav: { value: new THREE.Vector3(...trav) }, uRelief: { value: T.relief } });
    sh.fragmentShader = `varying vec3 vFlP; uniform sampler2D uRelief;\n${GLSL_OMBRE}\n` + sh.fragmentShader
      .replace('#include <lights_physical_pars_fragment>', '#include <lights_physical_pars_fragment>\n' + GLSL_TRAVERSE)
      // au loin, les petites images perdent des feuilles : on leur rend leur masse
      .replace('#include <map_fragment>', `#include <map_fragment>\n  { vec2 tx = vMapUv * vec2(textureSize(map, 0)); vec2 dx = dFdx(tx), dy = dFdy(tx); diffuseColor.a = min(1.0, diffuseColor.a * (1.0 + ${masse} * max(0.0, 0.5 * log2(max(dot(dx, dx), dot(dy, dy)))))); }`)
      // lumière d'ensemble de la couronne, plus la pliure de chaque feuille ; jamais retournée quand on la voit de dos
      .replace('#include <normal_fragment_begin>', `#include <normal_fragment_begin>
  { vec3 q0 = dFdx(-vViewPosition), q1 = dFdy(-vViewPosition); vec2 s0 = dFdx(vMapUv), s1 = dFdy(vMapUv); vec3 tt = q0 * s1.y - q1 * s0.y, bb = q1 * s0.x - q0 * s1.x; float dt = max(dot(tt, tt), dot(bb, bb)); vec2 rl = texture2D(uRelief, vMapUv).xy * 2.0 - 1.0;
    normal = normalize(normalize(vNormal) + (dt > 0.0 ? (tt * rl.x + bb * rl.y) * inversesqrt(dt) : vec3(0.0)) * 0.95); mxCouronne = normalize(vNormal); mxAbri = clamp(vColor.g, 0.0, 1.0); }`)
      .replace('#include <lights_physical_fragment>', '#include <lights_physical_fragment>\n  material.specularF90 = 0.35;')
      .replace('#include <aomap_fragment>', OMBRE_FIN + '\n  reflectedLight.directSpecular *= 0.40; reflectedLight.indirectSpecular *= 0.45 * min(vColor.g, 1.0);');
  };
  m.customProgramCacheKey = () => 'maxy-feuille-3|' + masse; return m;
}
const MATS = {};
export function treeMaterials(P) {
  const key = P.bark + '|' + P.leaf; if (MATS[key]) return MATS[key];
  const E = ecorce(P.bark), bark = new THREE.MeshStandardMaterial({ map: E.map, normalMap: E.normalMap, normalScale: new THREE.Vector2(1.5, 1.5), vertexColors: true, roughness: 0.92, metalness: 0 });
  bark.onBeforeCompile = sh => { swayShader(sh, false); Object.assign(sh.uniforms, CSH); sh.fragmentShader = `varying vec3 vFlP;\n${GLSL_OMBRE}\n` + sh.fragmentShader.replace('#include <aomap_fragment>', OMBRE_FIN); }; bark.customProgramCacheKey = () => 'maxy-ecorce-2';
  const leaf = matiereFeuille(P.leaf, P.leaf === 'cerisier' ? { trav: [1.25, 0.95, 1.0] } : P.leaf === 'sapin' || P.leaf === 'pin' ? { trav: [0.5, 0.62, 0.22], masse: 0.05 } : {});
  return (MATS[key] = { bark, leaf });
}

// ---------------------------------------------------------------- Formes
/** Petit constructeur de maillage : sommets, normales, uv, balancement (aW), triangles. */
export function meshBuf() {
  const b = { p: [], n: [], uv: [], w: [], c: [], i: [] };
  b.v = (p, n, u, v, sway, ph, col = 1) => { b.p.push(p.x, p.y, p.z); b.n.push(n.x, n.y, n.z); b.uv.push(u, v); b.w.push(sway, ph); if (typeof col === 'number') b.c.push(col, col, col); else b.c.push(col[0], col[1], col[2]); return b.p.length / 3 - 1; };
  b.geo = () => {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(b.p, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(b.n, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(b.uv, 2)); g.setAttribute('aW', new THREE.Float32BufferAttribute(b.w, 2)); g.setAttribute('color', new THREE.Float32BufferAttribute(b.c, 3));
    g.setIndex(b.i); g.computeBoundingBox(); g.computeBoundingSphere();
    return g;
  };
  return b;
}
const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z), HAUT = V(0, 1, 0), _a = V(), _b = V(), _c = V();
/** Un rameau : deux cartes croisées le long de « dir », accrochées par le pied. Toujours 8 sommets (les versions allégées en dépendent). */
export function carte(b, p, dir, taille, n, tour, col, w, ph, large = 1, retombe = 0) {
  const ax = _a.crossVectors(dir, Math.abs(dir.y) < 0.95 ? HAUT : V(1, 0, 0)).normalize().clone(), ay = V().crossVectors(ax, dir).normalize();
  for (let q = 0; q < 2; q++) {
    const a = tour + q * 1.5708, s = ax.clone().multiplyScalar(Math.cos(a)).addScaledVector(ay, Math.sin(a)).multiplyScalar(taille * large / 2), e = p.clone().addScaledVector(dir, taille); e.y -= retombe * taille; const k = b.p.length / 3;
    b.v(_b.copy(p).sub(s), n, 0, 0, w, ph, col); b.v(_b.copy(p).add(s), n, 1, 0, w, ph, col); b.v(_b.copy(e).add(s), n, 1, 1, w * 1.25, ph, col); b.v(_b.copy(e).sub(s), n, 0, 1, w * 1.25, ph, col); b.i.push(k, k + 1, k + 2, k, k + 2, k + 3);
  }
}
const TREE_CACHE = new Map();
/** Arbre complet : { bark, leaves, r0, H }. */
export function treeGeometry(t) {
  const P = TREES[t.species] || TREES.chene, H = Math.max(1.5, Math.min(40, +t.height || 9)), seed = (t.seed | 0) || 1, key = `${t.species}|${seed}|${H.toFixed(2)}`;
  if (TREE_CACHE.has(key)) return TREE_CACHE.get(key);
  const R = tirage(seed * 7919 + 17 + (t.species || '').length * 131 + (t.species || '').charCodeAt(0)), E = H / 9, seg = [], bark = meshBuf(), leaves = meshBuf(), r0 = H * P.rad * (0.88 + R() * 0.26), souple = y => Math.pow(Math.max(0, y) / H, 1.5) * (H / 10), ph0 = R() * 6.28;
  // Tube continu le long de points : le repère tourne sans à-coup, l'écorce n'a donc pas de cassure. pied : racines évasées
  const tube = (pts, rads, sides, pied = false) => {
    const base = bark.p.length / 3, i0 = bark.i.length, rep = Math.max(1, Math.round(rads[Math.min(2, rads.length - 1)] * 12)), nx = V(), tg0 = V(); let L = R() * 3;
    for (let k = 0; k < pts.length; k++) {
      const tg = _a.subVectors(pts[Math.min(pts.length - 1, k + 1)], pts[Math.max(0, k - 1)]).normalize();
      if (!k) nx.crossVectors(tg, Math.abs(tg.y) < 0.9 ? HAUT : V(1, 0, 0)).normalize(); else nx.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(tg0, tg)).addScaledVector(tg, -nx.dot(tg)).normalize(); tg0.copy(tg);
      const ny = _c.crossVectors(nx, tg).normalize(); if (k) L += pts[k].distanceTo(pts[k - 1]);
      const sol = borne(pts[k].y / (H * 0.10)), om = 0.62 + 0.38 * sol, mousse = pied ? (1 - pas(0, 1, pts[k].y / (0.9 * E))) * 0.55 : 0, col = [om * (1 - 0.35 * mousse), om * (1 + 0.05 * mousse), om * (1 - 0.5 * mousse)], w = souple(pts[k].y), ev = pied ? Math.exp(-Math.max(0, pts[k].y) / (r0 * 1.5)) : 0;
      for (let j = 0; j <= sides; j++) { const a = j / sides * Math.PI * 2, n = V().addScaledVector(nx, Math.cos(a)).addScaledVector(ny, Math.sin(a)), rr = rads[k] * (1 + ev * (0.55 + 0.75 * Math.pow(0.5 + 0.5 * Math.cos(a * 5 + ph0 + Math.sin(a * 2 + ph0)), 1.6)) + (pied ? 0.05 * Math.sin(a * 3 + pts[k].y * 1.3 + ph0) : 0)); bark.v(_b.copy(pts[k]).addScaledVector(n, rr), n, j / sides * rep, L / 1.2, w, 0, col); }
      if (k) for (let j = 0; j < sides; j++) { const a = base + (k - 1) * (sides + 1) + j, b = a + sides + 1; bark.i.push(a, b, a + 1, a + 1, b, b + 1); }
    }
    seg.push([i0, bark.i.length, rads[Math.min(1, rads.length - 1)]]);
  };
  const teinte = (ao, k = 0.16) => { const h = 1 - k + R() * 2 * k, c = 1 - k * 0.5 + R() * k; return [ao * h * c, ao * c, ao * (2 - h) * c * 0.98]; };
  if (P.palm) palmier(P, H, R, r0, tube, leaves, souple); else if (P.conic) sapin(P, H, R, r0, tube, leaves, souple, teinte); else feuillu(P, H, R, r0, tube, leaves, souple, teinte);
  const out = { bark: bark.geo(), leaves: leaves.geo(), r0, H }; out.bark.userData.seg = seg;
  if (TREE_CACHE.size > 60) TREE_CACHE.delete(TREE_CACHE.keys().next().value); TREE_CACHE.set(key, out); return out;
}
/** Feuillus et pins : des points de lumière remplissent la couronne, chaque branche pousse vers ceux qui sont proches, puis les prend. */
function feuillu(P, H, R, r0, tube, leaves, souple, teinte) {
  const yb = H * P.base * (0.9 + R() * 0.2), hc = H - yb, RX = H * P.large, D = H * 0.036, A = [], pen = V((R() - 0.5) * 0.10, 0, (R() - 0.5) * 0.10), bosses = valeurs(7, 5, (R() * 1e6) | 0), bout = Math.min(0.96, P.tronc || 0);
  const profil = u => Math.pow(Math.max(0, Math.sin(Math.PI * Math.pow(borne(u), P.bas))), 0.62), centres = P.amas ? Array.from({ length: P.amas }, (_, i) => { const u = (i + 0.6) / P.amas, a = i * 2.4 + R(), r = RX * (0.35 + 0.45 * R()) * (1.15 - 0.75 * u); return [Math.cos(a) * r, yb + hc * u * 0.94, Math.sin(a) * r, RX * (0.34 + 0.16 * R())]; }) : null;
  while (A.length < P.points) {
    if (centres) { const c = centres[R() * centres.length | 0], a = R() * 6.283, e = Math.acos(1 - 2 * R()), r = c[3] * Math.cbrt(R()); A.push(V(c[0] + Math.sin(e) * Math.cos(a) * r, c[1] + Math.cos(e) * r * 0.42, c[2] + Math.sin(e) * Math.sin(a) * r)); continue; }
    const u = R(), a = R() * 6.283, lob = 1 - P.lobes + 2 * P.lobes * bosses(a / 6.283, u), r = RX * profil(u) * lob * Math.sqrt(0.16 + 0.84 * R()); if (R() > profil(u) + 0.15) continue; A.push(V(Math.cos(a) * r + pen.x * u * hc, yb + u * hc, Math.sin(a) * r + pen.z * u * hc));
  }
  const N = [{ p: V(), d: V(0, 1, 0), pa: -1, k: [] }], pres = new Int32Array(A.length), dis = new Float32Array(A.length).fill(1e9), vif = new Uint8Array(A.length).fill(1), kd = D * 1.9, di = D * 7.5;
  const ajoute = (pa, d) => { const p = N[pa].p.clone().addScaledVector(d, D), i = N.length; N.push({ p, d, pa, k: [] }); N[pa].k.push(i); for (let a = 0; a < A.length; a++) if (vif[a]) { const q = A[a].distanceToSquared(p); if (q < dis[a]) { dis[a] = q; pres[a] = i; } if (q < kd * kd) vif[a] = 0; } return i; };
  // le tronc, droit et à peine ondulé ; il file plus haut chez le bouleau et le pin
  { let i = 0, d = V((R() - 0.5) * 0.08, 1, (R() - 0.5) * 0.08).normalize(); const haut = Math.max(yb, H * bout * 0.93); while (N[i].p.y < haut && N.length < 60) { d = d.clone().add(V((R() - 0.5) * 0.15 + pen.x * 0.1, 0.12, (R() - 0.5) * 0.15 + pen.z * 0.1)).normalize(); i = ajoute(i, d); } }
  for (let tour = 0; tour < 90 && N.length < 1500; tour++) {
    const som = new Map(); for (let a = 0; a < A.length; a++) if (vif[a] && dis[a] < di * di) { const i = pres[a]; let s = som.get(i); if (!s) som.set(i, s = V()); s.add(_a.subVectors(A[a], N[i].p).normalize()); }
    if (!som.size) break; let pousse = 0;
    for (const [i, s] of som) { if (s.lengthSq() < 1e-6) continue; const n = N[i], d = s.normalize().addScaledVector(n.d, 0.55).add(_a.set((R() - 0.5) * 0.35, 0.10 + (R() - 0.5) * 0.25, (R() - 0.5) * 0.35)).normalize().clone(); if (n.k.some(c => N[c].d.dot(d) > 0.94) || n.k.length > 3) continue; ajoute(i, d); pousse++; }
    if (!pousse) break;
  }
  // Grosseur : chaque branche porte la somme de ses rameaux
  const n = N.length, rr = new Float32Array(n), loin = new Uint16Array(n), ex = 2.35, bt = 0.0085 * H / 9; for (let i = n - 1; i >= 0; i--) { let s = 0; for (const c of N[i].k) { s += Math.pow(rr[c], ex); loin[i] = Math.max(loin[i], loin[c] + 1); } rr[i] = s ? Math.pow(s + Math.pow(bt * 0.35, ex), 1 / ex) : bt; }
  { const k = r0 / rr[0]; for (let i = 0; i < n; i++) rr[i] *= Math.max(0.6, 1 + (k - 1) * Math.pow(rr[i] / (r0 / k), 0.7)); }
  for (let q = 0; q < 2; q++) { const np = N.map(x => x.p.clone()); for (let i = 1; i < n; i++) if (N[i].k.length) { let m = N[i].k[0]; for (const c of N[i].k) if (rr[c] > rr[m]) m = c; np[i].multiplyScalar(0.5).addScaledVector(N[N[i].pa].p, 0.25).addScaledVector(N[m].p, 0.25); } for (let i = 1; i < n; i++) N[i].p.copy(np[i]); }
  const file = [[0, -1]];
  while (file.length) {
    const [deb, pa] = file.pop(), pts = [], rads = []; let i = deb;
    if (pa >= 0) { pts.push(N[pa].p.clone()); rads.push(Math.min(rr[pa] * 0.8, rr[deb] * 1.35)); } else { pts.push(V(0, -0.25, 0)); rads.push(rr[0] * 1.05); for (const y of [0, 0.35, 0.8, 1.6, 3]) if (y * r0 < D * 0.9) { pts.push(V(N[1].p.x * y * r0 / D, y * r0, N[1].p.z * y * r0 / D)); rads.push(rr[0]); } i = N[0].k[0]; }
    while (i != null) { pts.push(N[i].p); rads.push(rr[i]); let m = null; for (const c of N[i].k) if (m == null || rr[c] > rr[m]) m = c; for (const c of N[i].k) if (c !== m) file.push([c, i]); i = m; }
    rads[rads.length - 1] *= 0.4; const g = rads[Math.min(1, rads.length - 1)] / (H / 9); tube(pts, rads, pa < 0 ? 18 : g > 0.07 ? 9 : g > 0.025 ? 6 : 4, pa < 0);
  }
  // Feuillage au bout des rameaux
  const bouts = []; for (let i = 1; i < n; i++) if (loin[i] <= 3 && N[i].p.y > yb * 0.8) bouts.push(i);
  const C = V(pen.x * hc * 0.5, yb + hc * 0.42, pen.z * hc * 0.5), G = Math.round(P.groupes * borne(H / 9, 0.45, 1.6)), T = P.leafSize * Math.pow(H / 9, 0.55);
  for (let g = 0; g < G; g++) {
    const b = N[bouts[(g * 0.61803 % 1) * bouts.length | 0]], pere = N[b.pa], p = b.p.clone().lerp(pere.p, R()), ex = V((p.x - C.x) / RX, (p.y - C.y) / (hc * 0.55), (p.z - C.z) / RX), d = Math.min(1.25, ex.length()), dehors = V(p.x - C.x, (p.y - C.y) * 0.8, p.z - C.z).normalize();
    const az = R() * 6.283, el = Math.acos(1 - 2 * R()), al = V(Math.sin(el) * Math.cos(az), Math.cos(el), Math.sin(el) * Math.sin(az)), saule = P.retombe > 2, dir = saule ? V(dehors.x * 0.10 + al.x * 0.08, -1, dehors.z * 0.10 + al.z * 0.08).normalize() : b.d.clone().multiplyScalar(0.55).addScaledVector(al, 0.72).addScaledVector(dehors, 0.35).add(V(0, -P.retombe, 0)).normalize();
    const nn = dehors.clone().multiplyScalar(0.85).addScaledVector(dir, 0.25).add(V(0, 0.28, 0)).normalize(), ao = (0.40 + 0.60 * pas(0.30, 1.0, d)) * (0.80 + 0.20 * borne((p.y - yb) / hc * 1.4)); let s = T * (0.72 + R() * 0.5); if (saule) { s = Math.min(s, Math.max(0.6, p.y - H * 0.10)); p.addScaledVector(dehors, 0.1); }
    carte(leaves, p, dir, s, nn, R() * 3.14, teinte(ao), souple(p.y) + (saule ? 0.35 : 0), R() * 6.28, saule ? 0.42 : 1, saule ? 0 : 0.05 + 0.10 * Math.max(0, P.retombe));
  }
}
/** Sapin : étages de branches couvertes de rameaux plats, les basses ploient, les hautes se dressent. */
function sapin(P, H, R, r0, tube, leaves, souple, teinte) {
  const pts = [V(0, -0.2, 0)], rads = [r0 * 1.05]; for (let k = 0; k <= 16; k++) { const f = k / 16; pts.push(V(Math.sin(f * 5) * 0.006 * H, H * f * 0.985, Math.cos(f * 4) * 0.006 * H)); rads.push(r0 * Math.pow(1 - f, 0.85) + 0.012); } tube(pts, rads, 14, true);
  const et = Math.round(17 + H * 1.15);
  for (let w = 0; w < et; w++) {
    const f = 0.09 + 0.895 * Math.pow(w / et, 0.93), y = H * f, n = 5 + (R() * 3 | 0), off = R() * 6.28;
    for (let b = 0; b < n; b++) {
      const L = (Math.pow(1 - f, 0.86) * H * 0.245 + 0.22) * (0.78 + R() * 0.4), az = off + (b + (R() - 0.5) * 0.5) / n * 6.283, dx = Math.sin(az), dz = Math.cos(az), chute = mel(0.42, -0.55, Math.pow(f, 0.8)) + (R() - 0.5) * 0.18, q = []; for (let k = 0; k <= 5; k++) { const u = k / 5; q.push(V(dx * L * u, y - L * chute * u + L * 0.26 * u * u * (f < 0.7 ? 1 : 0.3), dz * L * u)); }
      const rb = 0.014 + r0 * 0.16 * (1 - f); tube(q, q.map((_, k) => rb * (1 - 0.8 * k / 5)), 4);
      const cote = V(-dz, 0, dx), m = Math.max(2, Math.round(L / 0.55));
      for (let k = 0; k < m; k++) {
        const u = 0.10 + 0.74 * k / Math.max(1, m - 1), i = Math.min(4, u * 5 | 0), p = q[i].clone().lerp(q[i + 1], u * 5 - i), tg = q[i + 1].clone().sub(q[i]).normalize(), ao = (0.42 + 0.58 * pas(0.1, 0.9, u)) * (0.86 + 0.14 * f), nn = V(dx * 0.75, 0.62, dz * 0.75).normalize(), s = Math.min(1.5, L * 0.62) * (1.05 - 0.35 * u) + 0.12;
        carte(leaves, p, tg, s * 1.15, nn, (R() - 0.5) * 0.5, teinte(ao, 0.12), souple(y) + u * 0.12, R() * 6.28, 0.72, 0.05);
        for (const c of [1, -1]) if (u < 0.75) carte(leaves, p, tg.clone().multiplyScalar(0.72).addScaledVector(cote, c * (0.62 + R() * 0.2)).normalize(), s * 0.92, nn, (R() - 0.5) * 0.6, teinte(ao * 0.94, 0.12), souple(y) + u * 0.12, R() * 6.28, 0.70, 0.12);
      }
    }
  }
  for (let k = 0; k < 4; k++) carte(leaves, V(0, H * (0.93 + k * 0.012), 0), V((R() - 0.5) * 0.35, 1, (R() - 0.5) * 0.35).normalize(), 0.32 * Math.pow(H / 9, 0.4), HAUT, R() * 3, teinte(1), souple(H), 0, 0.7);
}
/** Palmier : stipe courbe, palmes pliées en toit, dressées au centre, retombantes et sèches en bas. */
function palmier(P, H, R, r0, tube, leaves, souple) {
  const lean = 0.10 + R() * 0.22, la = R() * 6.28, pts = [V(0, -0.2, 0)], rads = [r0 * 1.3]; for (let k = 0; k <= 22; k++) { const f = k / 22; pts.push(V(Math.sin(la) * lean * H * Math.pow(f, 1.8), H * f, Math.cos(la) * lean * H * Math.pow(f, 1.8))); rads.push(r0 * (1.12 - 0.36 * f + 0.10 * pas(0.93, 1, f))); } tube(pts, rads, 16, true);
  const top = pts[pts.length - 1], nF = 30 + (R() * 7 | 0);
  for (let f = 0; f < nF; f++) {
    const age = f / nF, az = f * 2.39996 + R() * 0.25, L = H * (0.36 + R() * 0.08) * (0.78 + 0.32 * Math.sin(Math.PI * Math.min(1, age * 1.15 + 0.12))), mont = mel(1.25, -0.72, Math.pow(age, 0.85)), d = V(Math.sin(az), 0, Math.cos(az)), cote = V(d.z, 0, -d.x), SEG = 12, s0 = leaves.p.length / 3, ph = R() * 6.28, sec = age > 0.90 ? 1 : age > 0.82 ? 0.45 : 0, tor = (R() - 0.5) * 0.9;
    let p = top.clone().add(V(0, -0.02 * H * age, 0)).addScaledVector(d, r0 * 0.5), an = mont;
    for (let k = 0; k <= SEG; k++) {
      const u = k / SEG, tg = V(d.x * Math.cos(an), Math.sin(an), d.z * Math.cos(an)), up = V().crossVectors(cote, tg).normalize(); if (up.y < 0 && an > -1.2) up.negate(); const w = L * 0.20 * Math.pow(Math.sin(Math.PI * Math.min(1, u * 0.92 + 0.08)), 0.6), to = tor * u, sd = cote.clone().multiplyScalar(Math.cos(to)).addScaledVector(up, Math.sin(to)), pli = 0.55 + 0.35 * u;
      const ao = (0.60 + 0.40 * pas(0, 0.35, u)) * (0.92 + 0.08 * Math.sin(ph)), col = [ao * mel(1, 1.75, sec), ao * mel(1, 1.12, sec), ao * mel(1, 1.05, sec)], sw = souple(p.y) + u * u * 0.55;
      leaves.v(p.clone().addScaledVector(sd, -w).addScaledVector(up, -w * pli), sd.clone().multiplyScalar(-0.55).add(up).normalize(), 0.02, u, sw, ph, col); leaves.v(p, up, 0.5, u, sw, ph, col); leaves.v(p.clone().addScaledVector(sd, w).addScaledVector(up, -w * pli), sd.clone().multiplyScalar(0.55).add(up).normalize(), 0.98, u, sw, ph, col);
      if (k) { const a = s0 + (k - 1) * 3; for (const e of [0, 1]) leaves.i.push(a + e, a + e + 1, a + e + 4, a + e, a + e + 4, a + e + 3); }
      p = p.clone().addScaledVector(tg, L / SEG); an -= (0.10 + 0.13 * u) * (1.05 - 0.45 * age) * (an < -1.35 ? 0 : 1);
    }
  }
}
/** L'objet « tree » de la scène (rebâti à l'identique à partir de l'espèce, de la graine et de la hauteur). */
export function buildTree(t) {
  const P = TREES[t.species] || TREES.chene, g = treeGeometry(t), m = treeMaterials(P), grp = new THREE.Group(), trunk = new THREE.Mesh(g.bark, m.bark), crown = new THREE.Mesh(g.leaves, m.leaf);
  trunk.castShadow = crown.castShadow = true; trunk.receiveShadow = crown.receiveShadow = true;
  // Collision : seulement le tronc (on passe sous les branches)
  const r = g.r0 * 1.4;
  trunk.userData.box = new THREE.Box3(new THREE.Vector3(-r, 0, -r), new THREE.Vector3(r, Math.min(g.H, Math.max(2, g.H * 0.45)), r));
  crown.userData.box = trunk.userData.box;
  grp.add(trunk, crown);
  return grp;
}
