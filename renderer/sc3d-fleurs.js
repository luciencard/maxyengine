// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Haydar (MaxyEngine). Licence MIT : voir LICENCE-NATURE-MIT.txt
// Fleurs, fougères, buissons et herbe de MaxyEngine. Chaque fleur est modelée : tige, feuilles, pétales courbes, cœur.
// Deux finesses par espèce : de près tout est là, au loin il reste la silhouette et la couleur.
import * as THREE from 'three';
import { FLORA, meshBuf, carte, swayShader, tirage, GLSL_TRAVERSE } from './sc3d-flore.js';
import { CSH, GLSL_OMBRE } from './sc3d-nuages.js';

/** [clé, nom, hauteur en mètres] */
export const FLEURS = [['marguerite', 'Marguerite', 0.45], ['coquelicot', 'Coquelicot', 0.55], ['bleuet', 'Bleuet', 0.55], ['boutondor', "Bouton d'or", 0.38], ['lavande', 'Lavande', 0.55], ['tulipe', 'Tulipe', 0.42], ['tournesol', 'Tournesol', 1.7], ['jonquille', 'Jonquille', 0.38], ['rose', 'Rose', 0.75], ['digitale', 'Digitale', 1.05], ['pissenlit', 'Pissenlit', 0.24], ['trefle', 'Trèfle', 0.22]];
const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z), HAUT = V(0, 1, 0), mel = (a, b, t) => a + (b - a) * t, borne = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v));
const _k = new THREE.Color(), C = (h, k = 1) => { _k.set(h); return [_k.r * k, _k.g * k, _k.b * k]; }, melc = (a, b, t) => [mel(a[0], b[0], t), mel(a[1], b[1], t), mel(a[2], b[2], t)];

/** Outils de modelage : b = maillage, q = finesse (1 de près, 0 au loin), R = tirage, H = hauteur de la plante. */
class Modele {
  constructor(q, seed, H) { this.b = meshBuf(); this.q = q; this.R = tirage(seed * 7717 + 31); this.H = H; this.ph = 0; }
  w(p) { return Math.pow(borne(p.y / this.H, 0, 1.4), 1.6) * (0.20 + this.H * 0.18); }
  s(p, n, col) { return this.b.v(p, n, 0, 0, this.w(p), this.ph, col); }
  bande(a, c, n) { for (let i = 0; i < n; i++) this.b.i.push(a + i, a + i + 1, c + i, a + i + 1, c + i + 1, c + i); }
  /** Tige courbe ; renvoie le bout et sa direction. */
  tige(x, z, h, pen, az, r, col) {
    const N = this.q ? 6 : 2, S = this.q ? 5 : 3, f = t => V(x + Math.sin(az) * pen * t * t * h, h * t * (1 - pen * pen * 0.3 * t), z + Math.cos(az) * pen * t * t * h); let av = 0;
    for (let k = 0; k <= N; k++) { const t = k / N, p = f(t), s0 = this.b.p.length / 3, e = 0.45 + 0.55 * borne(p.y / Math.min(0.25, this.H * 0.5)); for (let j = 0; j <= S; j++) { const a = j / S * 6.2832, n = V(Math.cos(a), 0, Math.sin(a)); this.s(p.clone().addScaledVector(n, r * (this.q ? 1 : 1.7) * (1 - 0.35 * t)), n, [col[0] * e, col[1] * e, col[2] * e]); } if (k) this.bande(av, s0, S); av = s0; }
    return { p: f(1), d: f(1).sub(f(0.86)).normalize(), f };
  }
  /** Feuille : lame pliée le long de sa nervure. el : angle de départ, chute : courbure ; forme : largeur selon t. */
  lame(p0, az, L, W, el, chute, col, forme = t => Math.pow(Math.sin(Math.PI * Math.pow(t * 0.93 + 0.05, 0.75)), 0.8), pli = 0.35) {
    const N = this.q ? 6 : 2, rd = V(Math.sin(az), 0, Math.cos(az)), tg = V(rd.z, 0, -rd.x); let p = p0.clone(), a = el, av = 0;
    for (let k = 0; k <= N; k++) {
      const t = k / N, s0 = this.b.p.length / 3, w = W * (k === N ? 0.04 : forme(t)), n = V().addScaledVector(rd, -Math.sin(a)).addScaledVector(HAUT, Math.cos(a)), e = 0.5 + 0.5 * borne(p.y / 0.12 + t * 0.4), c = [col[0] * e, col[1] * e, col[2] * e];
      this.s(p.clone().addScaledVector(tg, -w).addScaledVector(n, w * pli), n.clone().addScaledVector(tg, 0.5).normalize(), c); this.s(p, n, [c[0] * 1.25, c[1] * 1.18, c[2] * 1.15]); this.s(p.clone().addScaledVector(tg, w).addScaledVector(n, w * pli), n.clone().addScaledVector(tg, -0.5).normalize(), c);
      if (k) this.bande(av, s0, 2); av = s0; p = p.clone().addScaledVector(rd, Math.cos(a) * L / N).addScaledVector(HAUT, Math.sin(a) * L / N); a -= chute / N;
    }
  }
  base(U) { const X = V().crossVectors(Math.abs(U.y) < 0.95 ? HAUT : V(1, 0, 0), U).normalize(); return [X, V().crossVectors(U, X).normalize()]; }
  /** Pétale. L, W : taille ; r0 : distance au cœur ; e0, e1 : ouverture au pied et au bout ; cou : creux en travers ; pointe : bout pointu. */
  petale(c, U, X, Y, az, { L, W, r0 = 0, e0 = 0.4, e1 = 0, cou = 0.25, c0, c1, pointe = 0, nT = 3, nS = 2, frise = 0 }) {
    if (!this.q) { nT = Math.min(nT, 2); nS = 1; } const rd = X.clone().multiplyScalar(Math.cos(az)).addScaledVector(Y, Math.sin(az)), tg = X.clone().multiplyScalar(-Math.sin(az)).addScaledVector(Y, Math.cos(az)); let p = c.clone().addScaledVector(rd, r0), av = 0;
    for (let k = 0; k <= nT; k++) {
      const t = k / nT, el = mel(e0, e1, t), n = U.clone().multiplyScalar(Math.cos(el)).addScaledVector(rd, -Math.sin(el)), w = W * mel(Math.pow(Math.sin(Math.PI * Math.pow(0.10 + 0.72 * t, 0.9)), 0.75), Math.sin(Math.PI * (0.12 + 0.86 * t)), pointe), s0 = this.b.p.length / 3, col = melc(c0, c1, Math.pow(t, 0.8));
      for (let j = 0; j <= nS; j++) { const s = j / nS * 2 - 1, y = cou * w * s * s + frise * w * Math.sin(s * 6 + t * 7 + az * 3) * t, m = 0.92 + 0.12 * Math.abs(s); this.s(p.clone().addScaledVector(tg, s * w).addScaledVector(n, y).addScaledVector(rd, -L * 0.10 * s * s * t), n.clone().addScaledVector(tg, -s * cou * 1.4).normalize(), [col[0] * m, col[1] * m, col[2] * m]); }
      if (k) this.bande(av, s0, nS); av = s0; p = p.clone().addScaledVector(rd, Math.cos(el) * L / nT).addScaledVector(U, Math.sin(el) * L / nT);
    }
  }
  /** Cœur bombé, granuleux. */
  coeur(c, U, X, Y, r, h, c0, c1, N = 10, K = 3) {
    if (!this.q) { N = 6; K = 1; } const i0 = this.s(c.clone().addScaledVector(U, h), U, c0); let av = i0;
    for (let k = 1; k <= K; k++) { const a = k / K * 1.45, s0 = this.b.p.length / 3; for (let j = 0; j <= N; j++) { const e = j / N * 6.2832, d = X.clone().multiplyScalar(Math.cos(e)).addScaledVector(Y, Math.sin(e)), g = 0.82 + 0.36 * ((j * 7 + k * 5) % 3) / 2, col = melc(c0, c1, k / K); this.s(c.clone().addScaledVector(d, Math.sin(a) * r).addScaledVector(U, Math.cos(a) * h), d.clone().multiplyScalar(Math.sin(a)).addScaledVector(U, Math.cos(a)).normalize(), [col[0] * g, col[1] * g, col[2] * g]); } if (k === 1) for (let j = 0; j < N; j++) this.b.i.push(i0, s0 + j, s0 + j + 1); else this.bande(av, s0, N); av = s0; }
  }
  /** Clochette (digitale) ou trompette (jonquille), ouverte vers D. */
  cloche(c, D, L, r0, r1, c0, c1, N = 7, evase = 0.35) {
    if (!this.q) N = 4; const [X, Y] = this.base(D), P = this.q ? [[0, 0.45], [0.25, 0.9], [0.8, 1], [1, 1 + evase]] : [[0, 0.5], [1, 1 + evase]]; let av = 0;
    P.forEach(([t, r], k) => { const s0 = this.b.p.length / 3; for (let j = 0; j <= N; j++) { const a = j / N * 6.2832, d = X.clone().multiplyScalar(Math.cos(a)).addScaledVector(Y, Math.sin(a)), rr = mel(r0, r1, t) * r * (k === P.length - 1 ? 1 + 0.10 * Math.cos(a * 5) : 1); this.s(c.clone().addScaledVector(D, L * t).addScaledVector(d, rr), d, melc(c0, c1, t)); } if (k) this.bande(av, s0, N); av = s0; });
  }
}
const VERT = '#5c7a33', VERTC = '#7d9a45', VERTG = '#8b9b74';
const penche = (R, k) => V((R() - 0.5) * k, 1, (R() - 0.5) * k).normalize();
/** Plusieurs tiges fleuries autour du pied : f(tige, tirage, numéro). */
function touffe(m, n, h, r, large, col, f, pen = 0.22) { const { R } = m; for (let i = 0; i < n; i++) { const a = i * 2.39996 + R(), d = large * Math.sqrt((i + 0.3) / n), hh = h * (0.72 + R() * 0.36); m.ph = i * 0.7; f(m.tige(Math.sin(a) * d * 0.45, Math.cos(a) * d * 0.45, hh, pen * (0.4 + R()), a, r, col), R, i, hh); } }

const ESPECES = {
  marguerite(m, v) {
    const jaune = [C('#f2b705'), C('#c98a08')], bl = v % 4 === 3 ? [C('#f0c9d8'), C('#d983ab')] : [C('#eef0e2'), C('#fbfaf4')];
    touffe(m, m.q ? 4 : 3, m.H, 0.0022, 0.16, C(VERT), (t, R) => { const U = t.d.clone().addScaledVector(HAUT, 0.7).addScaledVector(penche(R, 1.1), 0.5).normalize(), [X, Y] = m.base(U), n = m.q ? 19 : 8, L = 0.026 + R() * 0.006; for (let i = 0; i < n; i++) m.petale(t.p, U, X, Y, i / n * 6.2832 + R() * 0.12, { L, W: m.q ? 0.0052 : 0.011, r0: 0.007, e0: 0.32, e1: -0.28 + R() * 0.3, cou: 0.15, c0: bl[0], c1: bl[1], nT: 3, nS: 1 }); m.coeur(t.p, U, X, Y, 0.0105, 0.0065, jaune[0], jaune[1]); });
    for (let i = 0; i < 7; i++) m.lame(V(), i * 2.4, 0.13 + m.R() * 0.05, 0.010, 0.9, 1.3, C(VERT));
  },
  coquelicot(m, v) {
    const r = [['#a80f08', '#e0301a'], ['#b01208', '#ea3a20'], ['#c23a12', '#f0642a'], ['#9c0c0a', '#d42418']][v % 4];
    touffe(m, 3, m.H, 0.0017, 0.13, C('#74863f'), (t, R, i) => {
      const U = t.d.clone().addScaledVector(HAUT, 0.5).addScaledVector(penche(R, 1.2), 0.4).normalize(), [X, Y] = m.base(U), a = R() * 6;
      if (i === 2 && m.q) { m.coeur(t.p, U.negate(), X, Y, 0.009, 0.022, C('#6f8a3c'), C('#7e8f4a'), 7); return; }      // un bouton encore fermé, qui pend
      const ou = 0.15 + R() * 0.5; for (let k = 0; k < 4; k++) m.petale(t.p, U, X, Y, a + k * 1.5708 + (k % 2) * 0.1, { L: 0.044 - (k % 2) * 0.004, W: 0.034, r0: 0.002, e0: 1.15, e1: ou - (k % 2) * 0.15, cou: 0.32, c0: k % 2 ? C('#1a0a10') : C(r[0], 0.7), c1: C(r[1]), nT: 4, nS: 4, frise: 0.10 });
      m.coeur(t.p, U, X, Y, 0.0075, 0.013, C('#5d6a3a'), C('#15101a'), 8);
    }, 0.35);
    for (let i = 0; i < 9; i++) { const a = i * 2.4, L = 0.12 + m.R() * 0.08; m.lame(V(), a, L, 0.007, 0.8, 1.1, C('#6d8440')); if (m.q) for (const s of [1, -1]) m.lame(V(Math.sin(a) * L * 0.4, L * 0.32, Math.cos(a) * L * 0.4), a + s * 0.9, L * 0.45, 0.005, 0.5, 0.9, C('#6d8440')); }
  },
  bleuet(m, v) {
    const b = [['#2743c4', '#5b7ff0'], ['#2b3fb8', '#6a7ff2'], ['#4a35b0', '#8f78ec'], ['#2748c8', '#4f8cf4']][v % 4];
    touffe(m, 4, m.H, 0.0015, 0.15, C(VERTG), (t, R) => { const U = t.d.clone().addScaledVector(HAUT, 0.7).normalize(), [X, Y] = m.base(U), n = m.q ? 10 : 6; m.coeur(t.p.clone().addScaledVector(U, -0.013), U, X, Y, 0.0075, 0.015, C('#7a8a4a'), C('#5d6b3c'), 7); for (let i = 0; i < n; i++) for (const s of m.q ? [-0.28, 0, 0.28] : [0]) m.petale(t.p, U, X, Y, i / n * 6.2832 + s, { L: 0.024 + R() * 0.004, W: m.q ? 0.0042 : 0.010, r0: 0.003, e0: 0.85, e1: 0.15, cou: 0.4, c0: C(b[0]), c1: C(b[1]), pointe: 1, nT: 2, nS: 1 }); for (let i = 0; i < (m.q ? 9 : 4); i++) m.petale(t.p, U, X, Y, i * 2.4, { L: 0.013, W: 0.0018, e0: 1.3, e1: 1.0, c0: C('#3a1f7a'), c1: C('#7a4ad0'), pointe: 1, nT: 1, nS: 1 }); });
    for (let i = 0; i < 9; i++) m.lame(V(0, m.R() * 0.12, 0), i * 2.4, 0.17, 0.0050, 1.15, 0.9, C(VERTG), t => 1 - 0.8 * t);
  },
  boutondor(m) {
    touffe(m, m.q ? 6 : 4, m.H, 0.0012, 0.17, C(VERT), (t, R) => { const U = t.d.clone().addScaledVector(HAUT, 0.6).normalize(), [X, Y] = m.base(U), a = R() * 6; for (let i = 0; i < 5; i++) m.petale(t.p, U, X, Y, a + i * 1.2566, { L: 0.0155, W: 0.0092, r0: 0.0015, e0: 0.95, e1: 0.25, cou: 0.35, c0: C('#e0a000'), c1: C('#ffd21a'), nT: 3 }); m.coeur(t.p, U, X, Y, 0.0042, 0.0045, C('#b9b02a'), C('#e8b414'), 7, 2); }, 0.4);
    for (let i = 0; i < 8; i++) { const a = i * 2.4, L = 0.08 + m.R() * 0.05, p = V(Math.sin(a) * L * 0.6, L * 0.7, Math.cos(a) * L * 0.6); if (m.q) for (const s of [-0.75, 0, 0.75]) m.lame(p, a + s, 0.040, 0.011, 0.35, 0.8, C(VERT)); else m.lame(p, a, 0.05, 0.02, 0.35, 0.8, C(VERT)); m.lame(V(), a, L * 1.05, 0.0018, 0.95, 0.3, C(VERTC)); }
  },
  lavande(m, v) {
    const f = [['#5a3f9e', '#8d74d6'], ['#4d3a98', '#7c6ad0'], ['#6b4aa8', '#a084dc'], ['#53419c', '#8470d2']][v % 4];
    touffe(m, m.q ? 15 : 9, m.H, 0.0012, 0.26, C(VERTG), (t, R) => { const n = m.q ? 8 : 3, l = 0.075 + R() * 0.03; for (let k = 0; k < n; k++) { const u = k / (n - 1), c = t.p.clone().addScaledVector(t.d, (u - 0.25) * l), [X, Y] = m.base(t.d), nb = m.q ? 5 : 3, g = 0.0095 * (1 - 0.55 * u * u) * (m.q ? 1 : 1.35); for (let i = 0; i < nb; i++) m.petale(c, t.d, X, Y, i / nb * 6.2832 + k * 0.7, { L: g * 1.35, W: g * 0.62, r0: 0.001, e0: 0.75, e1: 0.35, cou: -0.5, c0: C(f[0]), c1: C(f[1]), nT: 2, nS: 1 }); } }, 0.45);
    for (let i = 0; i < (m.q ? 26 : 12); i++) m.lame(V((m.R() - 0.5) * 0.08, 0.02, (m.R() - 0.5) * 0.08), i * 2.4, 0.15 + m.R() * 0.10, 0.0030, 1.15, 0.7, C('#8d9a7c'), t => 1 - 0.7 * t);
  },
  tulipe(m, v) {
    const c = [['#8e0d14', '#d8242a'], ['#d99a08', '#f8cf2e'], ['#b83a78', '#ee8fb8'], ['#5a1a5e', '#9a4aa0']][v % 4], { R } = m;
    const t = m.tige(0, 0, m.H, 0.08, R() * 6, 0.0040, C(VERTC)), U = t.d, [X, Y] = m.base(U), o = 0.05 + R() * 0.25;
    for (let i = 0; i < 6; i++) m.petale(t.p, U, X, Y, i * 1.0472 + (i % 2) * 0.05, { L: 0.066, W: 0.0235, r0: i % 2 ? 0.003 : 0.005, e0: 0.35, e1: 1.72 - o - (i % 2) * 0.05, cou: 0.55, c0: C(c[0]), c1: C(c[1]), pointe: 0.45, nT: 5, nS: 4 });
    m.coeur(t.p, U, X, Y, 0.005, 0.028, C('#c9b84a'), C('#3a2a18'), 6, 2);
    for (let i = 0; i < 3; i++) m.lame(V(0, 0.01, 0), i * 2.2 + R(), 0.26 + R() * 0.06, 0.024 - i * 0.004, 1.28, 0.95, C('#5f8350'), undefined, 0.6);
  },
  tournesol(m) {
    const { R } = m, t = m.tige(0, 0, m.H, 0.05, R() * 6, 0.014, C('#7a8f44')), az = R() * 6.28, U = V(Math.sin(az) * 0.9, 0.48, Math.cos(az) * 0.9).normalize(), [X, Y] = m.base(U), c = t.p.clone().addScaledVector(U, 0.03), n = m.q ? 24 : 12;
    m.tige(t.p.x, t.p.z, 0, 0, 0, 0.001, C(VERT));
    for (let k = 0; k < 2; k++) for (let i = 0; i < n; i++) m.petale(c, U, X, Y, (i + k * 0.5) / n * 6.2832 + R() * 0.08, { L: 0.098 + R() * 0.02 - k * 0.012, W: m.q ? 0.0165 : 0.026, r0: 0.072, e0: 0.22 + k * 0.28, e1: -0.10 + k * 0.25 + (R() - 0.5) * 0.4, cou: 0.35, c0: C('#d88400'), c1: C('#ffc414'), pointe: 0.8, nT: 4, nS: 2 });
    m.coeur(c.clone().addScaledVector(U, -0.012), U, X, Y, 0.088, 0.030, C('#5a3c18'), C('#24140a'), 20, 5); m.coeur(c.clone().addScaledVector(U, -0.004), U.clone().negate(), X, Y, 0.082, 0.035, C('#6f8a3c'), C('#7c963f'), 10, 2);
    for (let i = 0; i < 10; i++) { const h = m.H * (0.18 + 0.68 * i / 10), a = i * 2.39996, p = t.f(h / m.H), L = 0.27 * (1 - 0.35 * i / 10); m.lame(p, a, 0.11, 0.004, 0.75, 0.3, C(VERTC), () => 1); m.lame(p.clone().add(V(Math.sin(a) * 0.082, 0.068, Math.cos(a) * 0.082)), a, L, L * 0.40, 0.42, 1.5, C('#56762c'), u => Math.pow(Math.sin(Math.PI * Math.pow(u * 0.9 + 0.09, 0.62)), 0.8), 0.18); }
  },
  jonquille(m, v) {
    const p = v % 2 ? [C('#f4eec0'), C('#fbf8e4')] : [C('#e8b80a'), C('#ffdc2e')], tr = v % 2 ? [C('#e08a10'), C('#f5a81c')] : [C('#dc9a06'), C('#f7b412')];
    touffe(m, 3, m.H, 0.0028, 0.11, C(VERTC), (t, R, i) => { const a = i * 2.39996 + R(), U = V(Math.sin(a), 0.32, Math.cos(a)).normalize(), [X, Y] = m.base(U), c = t.p.clone().addScaledVector(U, 0.016); m.cloche(t.p, U, 0.018, 0.004, 0.005, C(VERTC), p[0], 5, 0); for (let k = 0; k < 6; k++) m.petale(c, U, X, Y, k * 1.0472, { L: 0.030, W: 0.0125, r0: 0.004, e0: 0.10, e1: k % 2 ? 0.25 : -0.05, cou: 0.25, c0: p[0], c1: p[1], pointe: 0.7, nT: 3 }); m.cloche(c, U, 0.027, 0.008, 0.0105, tr[0], tr[1], 11, 0.45); }, 0.10);
    for (let i = 0; i < 9; i++) m.lame(V((m.R() - 0.5) * 0.05, 0, (m.R() - 0.5) * 0.05), i * 2.4, 0.30 + m.R() * 0.06, 0.0062, 1.35, 0.55, C('#6b8a52'), t => 1 - 0.55 * t * t);
  },
  rose(m, v) {
    const c = [['#7a0a16', '#c41a2c'], ['#d9849a', '#f6c3ce'], ['#eadfca', '#fbf5ea'], ['#d88a4a', '#f7bf88']][v % 4], { R } = m;
    touffe(m, m.q ? 5 : 4, m.H, 0.0038, 0.34, C('#5e6a38'), (t, R, i, h) => {
      const U = t.d.clone().addScaledVector(HAUT, 0.7).addScaledVector(penche(R, 1), 0.4).normalize(), [X, Y] = m.base(U), n = m.q ? 24 : 9;
      for (let k = 0; k < n; k++) { const f = k / (n - 1), e = mel(1.62, 0.35, Math.pow(f, 1.25)); m.petale(t.p, U, X, Y, k * 2.39996, { L: mel(0.022, 0.040, f), W: mel(0.010, 0.027, f), r0: mel(0.0005, 0.007, f), e0: Math.min(1.5, e + 0.35), e1: e - 0.55 * f, cou: 0.55, c0: C(c[0], 0.75 + 0.25 * f), c1: melc(C(c[0]), C(c[1]), 0.35 + 0.65 * f), nT: 3, nS: 2 }); }
      for (let k = 0; k < 5; k++) m.petale(t.p.clone().addScaledVector(U, -0.004), U, X, Y, k * 1.2566, { L: 0.022, W: 0.005, r0: 0.004, e0: -0.2, e1: -0.7, c0: C(VERT), c1: C(VERT), pointe: 1, nT: 2, nS: 1 });
      for (let k = 1; k < 6; k++) { const p = t.f(k / 6.5), a = k * 2.4 + i; for (const s of m.q ? [-0.8, 0, 0.8] : [0]) m.lame(p.clone().add(V(Math.sin(a) * 0.03, 0.006, Math.cos(a) * 0.03)), a + s, 0.055, m.q ? 0.017 : 0.030, 0.35, 0.9, C(R() < 0.25 ? '#6b5a34' : '#3f5f2a')); m.lame(p, a, 0.035, 0.0014, 0.4, 0, C(VERT), () => 1); }
    }, 0.4);
  },
  digitale(m, v) {
    const c = [['#8a2a78', '#c95ab0'], ['#a04a90', '#e08ac8'], ['#e6d8dc', '#f8f0f0'], ['#93347a', '#d06ab4']][v % 4];
    touffe(m, 2, m.H, 0.0050, 0.12, C(VERTC), (t, R, i, h) => { const n = m.q ? 26 : 12; for (let k = 0; k < n; k++) { const u = k / (n - 1), y = 0.40 + 0.58 * u, p = t.f(y), a = k * 2.39996, s = mel(1, 0.30, Math.pow(u, 1.3)), D = V(Math.sin(a), mel(-0.75, 0.25, u), Math.cos(a)).normalize(); if (u > 0.86) m.coeur(p, D, ...m.base(D), 0.005, 0.009, C('#a8b070'), C('#8fa055'), 5, 1); else m.cloche(p.clone().addScaledVector(D, 0.006), D, 0.043 * s, 0.0065 * s, 0.0110 * s, C(c[0]), C(c[1]), 7, 0.45); } }, 0.06);
    for (let i = 0; i < 9; i++) m.lame(V(0, 0.01 + i * 0.02, 0), i * 2.4, 0.24 - i * 0.012, 0.036 - i * 0.002, 0.62, 1.2, C('#61803a'), undefined, 0.25);
  },
  pissenlit(m, v) {
    touffe(m, 4, m.H, 0.0019, 0.11, C('#94a055'), (t, R, i) => {
      const U = t.d.clone().addScaledVector(HAUT, 0.8).normalize(), [X, Y] = m.base(U);
      if (i === 1 + v % 3) { const n = m.q ? 90 : 22, c = t.p.clone().addScaledVector(U, 0.004); m.coeur(c, U, X, Y, 0.004, 0.004, C('#b8a888'), C('#8a7a5c'), 6, 1); for (let k = 0; k < n; k++) { const y = 1 - 1.86 * (k + 0.5) / n, a = k * 2.39996, r = Math.sqrt(1 - y * y), D = X.clone().multiplyScalar(Math.cos(a) * r).addScaledVector(Y, Math.sin(a) * r).addScaledVector(U, y), [P, Q] = m.base(D); for (let j = 0; j < (m.q ? 3 : 1); j++) m.petale(c.clone().addScaledVector(D, 0.014), D, P, Q, j * 2.09 + k, { L: m.q ? 0.0062 : 0.012, W: m.q ? 0.0009 : 0.005, e0: 0.7, e1: 0.35, c0: C('#cfcdc4'), c1: C('#f4f3ee'), pointe: 1, nT: 1, nS: 1 }); } return; }      // en graines : la boule de duvet
      for (let r = 0; r < 4; r++) { const n = m.q ? 17 - r * 3 : 7 - r; for (let k = 0; k < n; k++) m.petale(t.p, U, X, Y, k / n * 6.2832 + r * 0.5, { L: 0.019 - r * 0.0035, W: m.q ? 0.0019 : 0.0048, r0: 0.001, e0: 0.35 + r * 0.30, e1: 0.02 + r * 0.32, c0: C('#e69c00'), c1: C('#ffcf10'), nT: 2, nS: 1 }); }
    }, 0.35);
    for (let i = 0; i < 11; i++) m.lame(V(), i * 2.4, 0.13 + m.R() * 0.05, 0.013, 0.55, 1.0, C('#587a2c'), t => (0.35 + 0.65 * Math.pow(t, 0.8)) * (0.62 + 0.38 * Math.cos(t * 24)) * (t > 0.93 ? 0.5 : 1));
  },
  trefle(m, v) {
    const c = v % 2 ? [C('#d8cfc4'), C('#f6f3ec')] : [C('#a03a78'), C('#e08ab8')];
    touffe(m, 4, m.H, 0.0013, 0.13, C(VERT), (t, R) => { const U = t.d.clone().addScaledVector(HAUT, 0.5).normalize(), [X, Y] = m.base(U), n = m.q ? 44 : 14; for (let k = 0; k < n; k++) { const y = 1 - 1.55 * (k + 0.5) / n, a = k * 2.39996, r = Math.sqrt(Math.max(0, 1 - y * y)), D = X.clone().multiplyScalar(Math.cos(a) * r).addScaledVector(Y, Math.sin(a) * r).addScaledVector(U, y).normalize(), [P, Q] = m.base(D); m.petale(t.p.clone().addScaledVector(D, 0.003), D, P, Q, k, { L: 0.0115, W: m.q ? 0.0021 : 0.005, e0: 1.35, e1: 1.05, c0: c[0], c1: c[1], nT: 2, nS: 1 }); } }, 0.4);
    for (let i = 0; i < (m.q ? 13 : 8); i++) { const a = i * 2.4, h = 0.06 + m.R() * 0.08, d = 0.03 + 0.09 * Math.sqrt(m.R()), p = V(Math.sin(a) * d, h, Math.cos(a) * d); m.lame(V(), a, Math.hypot(h, d), 0.0012, Math.atan2(h, d), 0, C(VERTC), () => 1); for (let k = 0; k < 3; k++) m.lame(p, a + k * 2.094, 0.021, 0.0092, 0.25, 0.4, C('#4e7a2c'), t => Math.pow(Math.sin(Math.PI * Math.pow(t * 0.85 + 0.10, 1.2)), 0.6), 0.2); }
  }
};
const GEO = new Map();
/** Maillage d'une fleur. v : variante (couleur, forme), q : 1 de près, 0 au loin. */
export function fleur(type, v, q) {
  const k = `${type}|${v}|${q}`; if (GEO.has(k)) return GEO.get(k);
  const H = (FLEURS.find(f => f[0] === type) || [0, 0, 0.5])[2], m = new Modele(q, v * 13 + type.length + type.charCodeAt(1), H); ESPECES[type](m, v); const g = m.b.geo(); GEO.set(k, g); return g;
}
/** La même fleur vue de loin : une tige, une tache de couleur à la bonne place. */
const DE_LOIN = { marguerite: [4, 0.030, ['#f4f2ea', '#f4f2ea', '#f4f2ea', '#e6a9c4']], coquelicot: [3, 0.042, ['#c8200f', '#d42a14', '#dc4a1c', '#b8180f']], bleuet: [4, 0.026, ['#4060e0', '#4a58dc', '#7058d0', '#3e6ce6']], boutondor: [6, 0.017, ['#f7c010']], lavande: [13, 0.013, ['#7058b8', '#6250b4', '#8866c0', '#6a58b4'], 0.10], tulipe: [1, 0.034, ['#b81a20', '#edb81c', '#d8689a', '#7c3482'], 0.07], tournesol: [1, 0.17, ['#f0a80c']], jonquille: [3, 0.032, ['#f6cc1c', '#f6ecc0']], rose: [5, 0.040, ['#a8162a', '#eaa8b8', '#f2e8d8', '#e8a468']], digitale: [2, 0.024, ['#8f3c80', '#a45896', '#a89ea4', '#944484'], 0.55], pissenlit: [4, 0.021, ['#f4b606']], trefle: [4, 0.017, ['#c86498', '#ece6dc']] };
export function fleurLoin(type, v) {
  const k = `${type}|${v}|loin`; if (GEO.has(k)) return GEO.get(k);
  const [n, r, cs, haut = 0] = DE_LOIN[type], H = (FLEURS.find(f => f[0] === type) || [0, 0, 0.5])[2], b = meshBuf(), R = tirage(v * 31 + type.length), c = C(cs[v % cs.length]), ve = C(VERT, 0.8), large = n > 1 ? 0.06 + 0.02 * n : 0;
  for (let i = 0; i < n; i++) {
    const a = i * 2.39996 + R(), h = H * (0.72 + R() * 0.36), x = Math.sin(a) * large, z = Math.cos(a) * large, w = 0.10, e = Math.max(0.004, r * 0.16), k0 = b.v(V(x * 0.4 - e, 0, z * 0.4), HAUT, 0, 0, 0, i, [ve[0] * 0.5, ve[1] * 0.5, ve[2] * 0.5]), k1 = b.v(V(x * 0.4 + e, 0, z * 0.4), HAUT, 0, 0, 0, i, [ve[0] * 0.5, ve[1] * 0.5, ve[2] * 0.5]), k2 = b.v(V(x, h, z), HAUT, 0, 0, w, i, ve); b.i.push(k0, k1, k2);
    if (haut) for (const s of [0, 1.57]) { const dx = Math.cos(s) * r, dz = Math.sin(s) * r, y0 = h - H * haut * (type === 'digitale' ? 1 : 0.2) - haut * 0.3, p = b.p.length / 3; for (const [u, y, q] of [[-1, y0, 0.85], [1, y0, 0.85], [0.45, h, 1.1], [-0.45, h, 1.1]]) b.v(V(x + dx * u, y, z + dz * u), HAUT, 0, 0, w, i, [c[0] * q, c[1] * q, c[2] * q]); b.i.push(p, p + 1, p + 2, p, p + 2, p + 3); }
    else { const p = b.v(V(x, h + r * 0.1, z), HAUT, 0, 0, w, i, type === 'marguerite' ? C('#e8b010') : type === 'tournesol' ? C('#3a2210') : c), t = R() * 6; for (let j = 0; j < 5; j++) { const q = t + j * 1.2566; b.v(V(x + Math.cos(q) * r, h + Math.sin(q + a) * r * 0.45, z + Math.sin(q) * r), HAUT, 0, 0, w, i, c); } for (let j = 0; j < 5; j++) b.i.push(p, p + 1 + (j + 1) % 5, p + 1 + j); }
  }
  if (type === 'tournesol' || type === 'rose' || type === 'tulipe') for (let i = 0; i < 6; i++) { const a = i * 2.4, y = H * (0.15 + 0.1 * i), l = H * 0.17, p = b.v(V(0, y, 0), HAUT, 0, 0, 0, 0, ve); b.v(V(Math.sin(a - 0.4) * l, y + l * 0.3, Math.cos(a - 0.4) * l), HAUT, 0, 0, 0.02, 0, ve); b.v(V(Math.sin(a + 0.4) * l, y + l * 0.2, Math.cos(a + 0.4) * l), HAUT, 0, 0, 0.02, 0, ve); b.i.push(p, p + 1, p + 2); }
  const g = b.geo(); GEO.set(k, g); return g;
}
const matFleurs = new Map();
/** portee : distance (m) à partir de laquelle la fleur a fini de disparaître. */
export function matiereFleur(portee = 75) {
  if (matFleurs.has(portee)) return matFleurs.get(portee); const m = new THREE.MeshStandardMaterial({ vertexColors: true, side: THREE.DoubleSide, roughness: 0.62, metalness: 0, envMapIntensity: 0.7 }); matFleurs.set(portee, m);
  m.onBeforeCompile = sh => {
    swayShader(sh, false); sh.vertexShader = sh.vertexShader.replace('#include <begin_vertex>', `#include <begin_vertex>\n  #ifdef USE_INSTANCING\n  transformed *= 1.0 - smoothstep(${(portee * 0.7).toFixed(1)}, ${portee.toFixed(1)}, distance(cameraPosition.xz, (modelMatrix * instanceMatrix * vec4(0.0, 0.0, 0.0, 1.0)).xz));\n  #endif`);
    Object.assign(sh.uniforms, CSH, { uTrav: { value: new THREE.Vector3(0.75, 0.75, 0.70) } });
    sh.fragmentShader = `varying vec3 vFlP;\n${GLSL_OMBRE}\n` + sh.fragmentShader.replace('#include <lights_physical_pars_fragment>', '#include <lights_physical_pars_fragment>\n' + GLSL_TRAVERSE)
      .replace('#include <normal_fragment_begin>', '#include <normal_fragment_begin>\n  normal = normalize(normal + (viewMatrix * vec4(0.0, 1.0, 0.0, 0.0)).xyz * 0.45);')
      .replace('#include <aomap_fragment>', '#include <aomap_fragment>\n  { float om = ombreNuage(vFlP); reflectedLight.directDiffuse *= om; reflectedLight.directSpecular *= om; reflectedLight.indirectSpecular *= 0.5; }');
  };
  m.customProgramCacheKey = () => 'maxy-fleur-1|' + portee; return m;
}

// ---------------------------------------------------------------- Buisson et fougère (cartes de rameaux, matière de sc3d-flore.js)
export function buisson(seed) {
  const b = meshBuf(), R = tirage(seed * 991 + 5), H = 1.3, n = 210;
  for (let k = 0; k < n; k++) {
    const a = k * 2.39996 + R() * 0.6, e = Math.pow((k + 0.5) / n, 0.75) * 1.5, l = 0.70 + 0.30 * Math.sin(a * 3 + seed) * Math.cos(e * 4 + seed), r = 0.44 * Math.sqrt(0.25 + 0.75 * R()) * l, d = V(Math.cos(a) * Math.cos(e), Math.sin(e), Math.sin(a) * Math.cos(e)), c = V(d.x * r * 1.2, 0.05 + d.y * H * 0.52 * l * (0.5 + 0.5 * R()), d.z * r * 1.2);
    const dir = d.clone().addScaledVector(V(R() - 0.5, R() - 0.35, R() - 0.5), 1.1).normalize(), N = d.clone().add(V(0, 0.35, 0)).normalize(), f = Math.hypot(c.x / 0.55, c.y / 0.8, c.z / 0.55), ao = 0.38 + 0.62 * borne((f - 0.2) / 0.8), t = ao * (0.88 + R() * 0.24);
    carte(b, c, dir, 0.34 + R() * 0.16, N, R() * 3.14, [t * (0.9 + R() * 0.22), t, t * 0.95], c.y * 0.12, k, 1, 0.06);
  }
  return b.geo();
}
export function fougere(seed, q = 1) {
  const b = meshBuf(), R = tirage(seed * 577 + 9), n = q ? 15 : 8, SEG = q ? 9 : 3;
  for (let f = 0; f < n; f++) {
    const az = f * 2.39996 + R() * 0.4, L = 0.62 + R() * 0.24, d = V(Math.sin(az), 0, Math.cos(az)), c = V(d.z, 0, -d.x), s0 = b.p.length / 3, ph = R() * 6.28, j = f / n; let p = V(d.x * 0.03, 0, d.z * 0.03), an = mel(0.75, 1.32, j) + (R() - 0.5) * 0.15; const tt = 0.85 + R() * 0.3;
    for (let k = 0; k <= SEG; k++) {
      const u = k / SEG, tg = V(d.x * Math.cos(an), Math.sin(an), d.z * Math.cos(an)), up = V(-d.x * Math.sin(an), Math.cos(an), -d.z * Math.sin(an)), w = L * 0.24, ao = (0.38 + 0.62 * borne(u * 1.6)) * tt, col = [ao, ao, ao * 0.95];
      b.v(p.clone().addScaledVector(c, -w).addScaledVector(up, -w * 0.10), up.clone().addScaledVector(c, -0.3).normalize(), 0.02, u, u * u * 0.35, ph, col); b.v(p, up, 0.5, u, u * u * 0.35, ph, col); b.v(p.clone().addScaledVector(c, w).addScaledVector(up, -w * 0.10), up.clone().addScaledVector(c, 0.3).normalize(), 0.98, u, u * u * 0.35, ph, col);
      if (k) { const a = s0 + (k - 1) * 3; for (const e of [0, 1]) b.i.push(a + e, a + e + 1, a + e + 4, a + e, a + e + 4, a + e + 3); } p = p.clone().addScaledVector(tg, L / SEG); an -= (0.7 + 1.5 * u) * 1.35 / SEG;
    }
  }
  return b.geo();
}

// ---------------------------------------------------------------- Herbe
/** Vert de l'herbe à cet endroit, le même pour les brins et pour le sol : on ne voit pas où l'herbe s'arrête. sol : couleur choisie ; n : 0 sec, 1 gras. */
export const GLSL_VERT = /* glsl */`
vec3 mxVert(vec3 sol, float n) { float l = dot(sol, vec3(0.22, 0.71, 0.07)); return mix(sol, l * vec3(0.78, 1.0, 0.27), 0.60) * 0.60 * mix(vec3(1.46, 1.14, 0.95), vec3(0.74, 0.95, 0.70), n); }`;
/** Une touffe. fin : 2 de près (brins courbes, épis), 1 à mi-distance, 0 au loin. aB = (hauteur dans le brin, tirage du brin, 1 pour un épi). */
export function touffeHerbe(fin) {
  const p = [], n = [], w = [], ix = [], R = tirage(12), nb = [10, 20, 34][fin], N = [1, 2, 4][fin], ep = [0.015, 0.0068, 0.0038][fin];
  for (let k = 0; k < nb; k++) {
    const epi = fin === 2 && k >= nb - 3, a = R() * 6.283, d = Math.sqrt(R()) * 0.30, x = Math.cos(a) * d, z = Math.sin(a) * d, b = R() * 6.283, h = epi ? 0.40 + R() * 0.18 : 0.33 * (0.40 + 0.85 * Math.pow(R(), 0.8)), e = ep * (0.75 + R() * 0.6) * (epi ? 0.35 : 1), pl = epi ? 0.06 + R() * 0.12 : 0.10 + R() * 0.30, c = Math.cos(b), s = Math.sin(b), q = p.length / 3, id = k / nb, tor = (R() - 0.5) * 1.4;
    const pt = (u, t, m) => { const f = pl * t * t, cc = Math.cos(b + tor * t), ss = Math.sin(b + tor * t); p.push(x + cc * u - s * f, h * t * (1 - 0.45 * pl * t), z + ss * u + c * f); const g = 2 * pl * t, ny = 0.35 + g * 0.8; n.push(cc * m * 0.75 + s * 0.9, ny, ss * m * 0.75 - c * 0.9); w.push(t, id, epi ? 1 : 0); };
    for (let i = 0; i < N; i++) { const t = i / N, l = e * (epi ? (t > 0.7 ? 3.4 : 1) : Math.pow(1 - t, 0.55) * (0.75 + 0.5 * Math.min(1, t * 4))); pt(-l, t, -1); pt(l, t, 1); if (i) ix.push(q + i * 2 - 2, q + i * 2 - 1, q + i * 2, q + i * 2 - 1, q + i * 2 + 1, q + i * 2); } pt(0, 1, 0); ix.push(q + N * 2 - 2, q + N * 2 - 1, q + N * 2);
  }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(n, 3)); g.setAttribute('aB', new THREE.Float32BufferAttribute(w, 3)); g.setIndex(ix); g.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 0.2, 0), 0.6); return g;
}
export function matiereHerbe(portee) {
  const m = new THREE.MeshStandardMaterial({ side: THREE.DoubleSide, roughness: 0.50, metalness: 0, envMapIntensity: 0.6 });
  m.userData.sol = { value: new THREE.Color('#5f7f3c') }; m.userData.oeil = { value: new THREE.Vector3() };
  m.onBeforeCompile = sh => {
    Object.assign(sh.uniforms, { uFTime: FLORA.uTime, uFWind: FLORA.uWind, uSol: m.userData.sol, uOeil: m.userData.oeil, uTrav: { value: new THREE.Vector3(1.15, 1.30, 0.45) } }, CSH);
    sh.vertexShader = `attribute vec3 aB; varying vec4 vBr; varying vec3 vBw; uniform float uFTime; uniform vec3 uFWind; uniform vec3 uSol; uniform vec3 uOeil;
float hH(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float hN(vec2 p) { vec2 i = floor(p), f = fract(p); vec2 u = f * f * (3.0 - 2.0 * f); return mix(mix(hH(i), hH(i + vec2(1, 0)), u.x), mix(hH(i + vec2(0, 1)), hH(i + vec2(1, 1)), u.x), u.y); }
float hF(vec2 p) { return hN(p) * 0.55 + hN(p * 2.07 + 5.3) * 0.3 + hN(p * 4.3 + 1.7) * 0.15; }
${GLSL_VERT}
` + sh.vertexShader.replace('#include <begin_vertex>', `#include <begin_vertex>
  {
    vec3 o = (modelMatrix * instanceMatrix * vec4(0.0, 0.0, 0.0, 1.0)).xyz; float t = aB.x, dist = distance(uOeil.xz, o.xz), alea = hH(o.xz + aB.y), n1 = smoothstep(0.32, 0.68, hF(o.xz * 0.045));
    float fe = smoothstep(${(portee * 0.62).toFixed(1)}, ${portee.toFixed(1)}, dist * (0.88 + 0.24 * alea)); transformed.y *= (0.72 + 0.50 * n1) * (1.0 - fe);      // l'herbe rentre dans le sol au loin, touffe par touffe
    vec2 wd = length(uFWind.xy) > 0.01 ? normalize(uFWind.xy) : vec2(1.0, 0.0);
    float raf = hN(o.xz * 0.11 - wd * uFTime * 1.5) * 1.35 + hN(o.xz * 0.43 - wd * uFTime * 2.6) * 0.5 - 0.35;      // rafales : des vagues qui courent sur la prairie
    float pl = (raf * 0.22 + sin(uFTime * 5.1 + alea * 40.0) * 0.022) * uFWind.z * t * t; vec3 lw = transpose(mat3(instanceMatrix)) * vec3(wd.x, 0.0, wd.y);
    transformed += lw * pl; transformed.y *= 1.0 - min(0.4, abs(pl) * 0.9);
    vBw = o; vec3 gr = mxVert(uSol, clamp(n1 + (hH(o.zx * 1.7) - 0.5) * 0.35, 0.0, 1.0));
    float sec = step(0.93, alea); gr = mix(gr, dot(gr, vec3(0.3, 0.6, 0.1)) * vec3(1.65, 1.38, 0.72), sec * 0.8);      // quelques brins secs
    gr = mix(gr, gr * vec3(1.35, 1.12, 0.75), t * t * 0.5) * (0.80 + 0.42 * hH(o.zx + aB.y * 7.0));      // pointes plus jaunes
    if (aB.z > 0.5) gr = mix(gr, vec3(0.34, 0.25, 0.13), smoothstep(0.55, 0.75, t));
    vBr = vec4(gr, mix(mix(0.16, 1.0, smoothstep(0.0, 0.75, t)) * mix(1.0, 1.12, t), 0.95, fe));      // le pied de l'herbe est à l'ombre des autres brins
  }`);
    sh.fragmentShader = `varying vec4 vBr; varying vec3 vBw;\n${GLSL_OMBRE}\n` + sh.fragmentShader.replace('#include <lights_physical_pars_fragment>', '#include <lights_physical_pars_fragment>\n' + GLSL_TRAVERSE)
      .replace('#include <color_fragment>', '#include <color_fragment>\n  diffuseColor.rgb = vBr.rgb;')
      .replace('#include <normal_fragment_begin>', '#include <normal_fragment_begin>\n  normal = normalize((viewMatrix * vec4(0.0, 1.0, 0.0, 0.0)).xyz * 0.95 + normal * 0.55);')
      .replace('#include <lights_physical_fragment>', '#include <lights_physical_fragment>\n  material.specularF90 = 0.4;')
      .replace('#include <aomap_fragment>', '#include <aomap_fragment>\n  { float om = ombreNuage(vBw) * vBr.a; reflectedLight.directDiffuse *= om; reflectedLight.directSpecular *= om * 0.8; reflectedLight.indirectDiffuse *= vBr.a; reflectedLight.indirectSpecular *= 0.35 * vBr.a; }');
  };
  m.customProgramCacheKey = () => 'maxy-herbe-3'; return m;
}
