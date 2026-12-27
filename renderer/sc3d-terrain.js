// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Haydar (MaxyEngine). Licence MIT : voir LICENCE-NATURE-MIT.txt
// Génération de terrain (version 2). Aucune dépendance : des nombres en entrée, des hauteurs en sortie.
// La graine ne change pas que le tirage : elle change aussi l'orientation, l'échelle, le tracé et le caractère du relief.
// Les anciennes scènes (terrain sans « gen: 2 ») gardent leur relief exact, calculé dans sc3d-core.js.

export const PRESETS2 = [['hasard', 'Au hasard'], ['plat', 'Plat'], ['collines', 'Collines'], ['montagnes', 'Montagnes'], ['alpes', 'Hautes montagnes'], ['vallee', 'Vallée et rivière'], ['canyon', 'Canyon'],
  ['mesas', 'Désert de mesas'], ['dunes', 'Dunes'], ['plage', 'Plage et mer'], ['ile', 'Île'], ['grandeile', 'Grande île'], ['archipel', 'Archipel'], ['falaises', 'Falaises'], ['volcan', 'Volcan']];
const DRAW = ['collines', 'montagnes', 'alpes', 'vallee', 'canyon', 'mesas', 'dunes', 'ile', 'archipel', 'falaises', 'volcan'];
/** Part de sol sans herbe (sable ou terre sèche) selon le relief. */
const DRY = { dunes: 1, mesas: 0.94, canyon: 0.8, volcan: 0.35 };

const clamp = (x, a = 0, b = 1) => (x < a ? a : x > b ? b : x), lerp = (a, b, t) => a + (b - a) * t;
const smooth = (a, b, x) => { const t = clamp((x - a) / (b - a)); return t * t * (3 - 2 * t); };
function random(seed) { let s = (Math.imul((seed | 0) ^ 0x5bd1e995, 2654435761) >>> 0) || 1; const r = () => { s ^= s << 13; s >>>= 0; s ^= s >>> 17; s ^= s << 5; s >>>= 0; return s / 4294967296; }; for (let i = 0; i < 4; i++) r(); return r; }

/** Bruit de gradient (valeurs entre -1 et 1 environ), avec sa pente dans dx et dy. */
class Noise {
  constructor(r) {
    const p = new Uint8Array(512), gx = this.gx = new Float32Array(256), gy = this.gy = new Float32Array(256);
    for (let i = 0; i < 256; i++) { p[i] = i; const a = r() * Math.PI * 2; gx[i] = Math.cos(a) * 1.5; gy[i] = Math.sin(a) * 1.5; }
    for (let i = 255; i > 0; i--) { const j = Math.floor(r() * (i + 1)), t = p[i]; p[i] = p[j]; p[j] = t; }
    for (let i = 0; i < 256; i++) p[256 + i] = p[i];
    this.p = p; this.dx = 0; this.dy = 0;
  }
  at(x, y) {
    const xi = Math.floor(x), yi = Math.floor(y), u = x - xi, v = y - yi, X = xi & 255, Y = yi & 255, { p, gx, gy } = this;
    const a = p[p[X] + Y], b = p[p[(X + 1) & 255] + Y], c = p[p[X] + ((Y + 1) & 255)], d = p[p[(X + 1) & 255] + ((Y + 1) & 255)];
    const na = gx[a] * u + gy[a] * v, nb = gx[b] * (u - 1) + gy[b] * v, nc = gx[c] * u + gy[c] * (v - 1), nd = gx[d] * (u - 1) + gy[d] * (v - 1);
    const s = u * u * u * (u * (u * 6 - 15) + 10), t = v * v * v * (v * (v * 6 - 15) + 10), ds = 30 * u * u * (u * (u - 2) + 1), dt = 30 * v * v * (v * (v - 2) + 1);
    const k = na - nb - nc + nd;
    this.dx = gx[a] + s * (gx[b] - gx[a]) + t * (gx[c] - gx[a]) + s * t * (gx[a] - gx[b] - gx[c] + gx[d]) + ds * (nb - na + t * k);
    this.dy = gy[a] + s * (gy[b] - gy[a]) + t * (gy[c] - gy[a]) + s * t * (gy[a] - gy[b] - gy[c] + gy[d]) + dt * (nc - na + s * k);
    return na + s * (nb - na) + t * (nc - na) + s * t * k;
  }
  /** Somme d'octaves tournées : pas d'alignement visible sur la grille. */
  fbm(x, y, n = 5, gain = 0.5) { let s = 0, a = 1, m = 0; for (let i = 0; i < n; i++) { s += a * this.at(x, y); m += a; a *= gain; const X = 1.62 * x - 1.21 * y + 17.3; y = 1.21 * x + 1.62 * y - 9.1; x = X; } return s / m; }
  /** Comme fbm, mais les pentes fortes reçoivent moins de détails : crêtes nettes et versants lisses, comme un relief usé par l'eau. */
  worn(x, y, n = 7, k = 1) { let s = 0, a = 1, m = 0, dx = 0, dy = 0; for (let i = 0; i < n; i++) { const v = this.at(x, y); dx += this.dx * a; dy += this.dy * a; s += a * v / (1 + k * (dx * dx + dy * dy)); m += a; a *= 0.5; const X = 1.62 * x - 1.21 * y + 5.7; y = 1.21 * x + 1.62 * y + 3.3; x = X; } return s / m * 1.5; }
  /** Crêtes (0 à 1) : arêtes fines qui se ramifient. */
  ridge(x, y, n = 6, sharp = 2) { let s = 0, a = 0.5, w = 1, m = 0; for (let i = 0; i < n; i++) { let r = 1 - Math.abs(this.at(x, y) * 1.25); r = Math.pow(Math.max(0, r), sharp) * w; w = clamp(r * 1.9); s += a * r; m += a; a *= 0.5; const X = 1.62 * x - 1.21 * y + 11.9; y = 1.21 * x + 1.62 * y - 4.4; x = X; } return s / m; }
}

/**
 * Prépare un relief : renvoie { h(u, v) : hauteur en mètres (u, v de 0 à 1, et au-delà pour l'horizon), dry, preset, hydro }.
 * Tout ce qui dépend de la graine est tiré ici, une fois.
 */
export function relief(t) {
  const seed = t.seed | 0, R = random(seed), preset = t.preset === 'hasard' || !DRAWABLE.has(t.preset) ? DRAW[Math.floor(random(seed ^ 0x2f6e2b1)() * DRAW.length)] : t.preset;
  const N = new Noise(R), M = new Noise(R), H = +t.height || 8, size = +t.size || 60;
  const ang = R() * Math.PI * 2, ca = Math.cos(ang), sa = Math.sin(ang), K = 0.75 + R() * 0.75, ox = R() * 200, oy = R() * 200;
  const w0 = 0.25 + R() * 0.75, c1 = R(), c2 = R(), c3 = R(), c4 = R(), c5 = R();
  // place du point (x, y) dans le bruit : tourné, déplacé, puis tordu
  let x = 0, y = 0, X = 0, Y = 0;
  const place = (u, v, k, warp) => {
    const a = u - 0.5, b = v - 0.5; X = (a * ca - b * sa); Y = (a * sa + b * ca); x = X * k * K + ox; y = Y * k * K + oy;
    if (warp) { const q = M.fbm(x * 0.7 + 3, y * 0.7, 3), r = M.fbm(x * 0.7, y * 0.7 + 40, 3); x += q * warp; y += r * warp; }
  };
  /** Tracé sinueux (rivière, canyon) qui traverse le terrain selon l'angle de la graine : distance signée, en part de la largeur du terrain. */
  const wind = 0.10 + c1 * 0.16, freq = 1.6 + c2 * 2.2;
  const river = () => X - (M.at(Y * freq + 7, 1.5) * wind + M.at(Y * freq * 2.7 + 30, 8.5) * wind * 0.28);
  const F = {
    plat: () => 0,
    collines(u, v) { place(u, v, 2.6, 0.5 * w0); const n = N.fbm(x, y, 6, 0.42 + c1 * 0.08), l = M.at(x * 0.45, y * 0.45); let h = 0.5 + n * 0.75 + l * 0.35; h = Math.pow(clamp(h, 0, 2), 1.2 + c2 * 0.9); return h * H * 1.15 - H * 0.04; },
    montagnes(u, v) { place(u, v, 2.1, 0.55 * w0); const big = smooth(-0.55, 0.55, M.at(x * 0.5 + 9, y * 0.5) + c3 * 0.3); const r = N.ridge(x, y, 7, 1.7 + c1 * 0.8), n = N.worn(x * 0.8 + 50, y * 0.8, 7, 0.7); return (r * 1.25 * (0.25 + 0.75 * big) + n * 0.42 + 0.02) * H * 1.25; },
    alpes(u, v) { place(u, v, 1.7, 0.8 * w0); const r = N.ridge(x, y, 8, 2.1 + c1), n = N.worn(x * 1.3 + 20, y * 1.3, 7, 1), m = smooth(-0.7, 0.5, M.at(x * 0.6, y * 0.6 + 5)); return (Math.pow(r, 1.15) * 1.7 * (0.35 + 0.65 * m) + n * 0.3 + 0.02) * H * 1.4; },
    vallee(u, v) {
      place(u, v, 2.3, 0.4); const d = Math.abs(river()), lit = 0.016 + c3 * 0.016, plain = lit + 0.05 + c4 * 0.08; const r = N.ridge(x, y, 7, 1.8), n = N.fbm(x * 1.6, y * 1.6, 5);
      const side = smooth(plain, 0.5 + plain, d), hill = Math.pow(side, 0.85) * (0.55 + r * 1.35) + side * n * 0.3;
      return (hill * 1.35 + 0.075 + n * 0.035 * smooth(lit, plain, d)) * H - H * 0.085 * smooth(lit * 1.5, lit * 0.35, d) - H * 0.02;
    },
    canyon(u, v) {
      place(u, v, 3.2, 0.35); const n = N.fbm(x, y, 6), gullies = N.ridge(x * 1.5 + 30, y * 1.5, 5, 2.2); let d = Math.abs(river()) + n * 0.035 - gullies * 0.075 * smooth(0.03, 0.2, Math.abs(X));
      const bed = 0.022 + c3 * 0.02, width = 0.10 + c4 * 0.12; const s = clamp((d - bed) / width);
      // parois en marches : chaque couche dure fait une falaise, chaque couche tendre un talus
      const steps = 3 + Math.floor(c5 * 3), f = s * steps, i = Math.floor(f), g = f - i; const wall = (i + lerp(smooth(0.0, 0.34, g), g, 0.22)) / steps;
      return (Math.min(1, wall) * 1.02 + (s >= 1 ? n * 0.13 : 0.015 * n) + smooth(0.9, 1.4, d / (bed + width)) * Math.max(0, n) * 0.28) * H * 1.5 - H * 0.12;
    },
    mesas(u, v) {
      place(u, v, 3.0 + c1 * 1.4, 0.5); const n = N.fbm(x, y, 5, 0.46), fine = N.fbm(x * 5, y * 5, 4), e = n + fine * 0.045 - (0.10 + c2 * 0.12);
      const cliff = smooth(0.0, 0.035, e), talus = smooth(-0.20, 0.0, e), second = smooth(0.15, 0.185, e) * step(c3 > 0.35), tower = smooth(0.46, 0.50, M.fbm(x * 1.9, y * 1.9, 4) + fine * 0.05) * smooth(0.02, -0.12, e);
      const sand = M.fbm(x * 0.8, y * 0.8, 4) * 0.07 + 0.05;
      return (sand + talus * talus * 0.3 + cliff * (0.62 + fine * 0.03) + second * 0.42 + tower * (0.55 + c4 * 0.5) + fine * 0.02) * H * 1.3;
    },
    dunes(u, v) {
      place(u, v, 1, 0); const waves = 2.5 + c1 * 3, lam = size / waves / K, amp = Math.min(H * 0.8, lam * 0.17);
      const one = (px, py, k, s) => { const q = M.fbm(px * 0.9 * k + s, py * 0.55 * k, 3) * (0.8 + c2 * 1.3) / 1, f = py * waves * K * k + q * 2.1 + M.at(px * 3 * k, s) * 0.5, p = f - Math.floor(f); const top = 0.74, r = p < top ? Math.pow(Math.sin(p / top * Math.PI / 2), 1.6) : Math.pow(1 - (p - top) / (1 - top), 1.12); return r * (0.5 + 0.75 * smooth(-0.6, 0.6, M.at(px * 2.2 * k + s, Math.floor(f) * 0.63 + p * 0.12 + s))); };
      const big = one(X, Y, 1, ox), small = one(X * ca * 1.0 - Y * 0.35, Y + X * 0.35, 3.1, oy);
      return amp * (big * 1.25 + small * 0.22 * (1 - big * 0.5)) + N.fbm(X * 3 + ox, Y * 3, 3) * H * 0.22;
    },
    ile(u, v) {
      place(u, v, 2.4, 0.4); const cx = (c1 - 0.5) * 0.16, cy = (c2 - 0.5) * 0.16, px = (X - cx) * (1 + c3 * 0.55), py = Y - cy; const n = N.fbm(x, y, 6), coast = M.fbm(x * 0.9 + 5, y * 0.9, 4);
      const d = Math.hypot(px, py) * 2 + coast * (0.35 + 0.3 * c4), m = 1 - smooth(0.30, 0.86, d), r = N.ridge(x * 1.1 + 9, y * 1.1, 6, 2);
      return lerp(-0.42 - 0.12 * smooth(0.9, 1.6, d), 0.10, smooth(0.95, 0.60, d)) * H + Math.pow(m, 1.5) * (0.5 + r * 0.95 + n * 0.3) * H * 1.35;
    },
    archipel(u, v) {
      place(u, v, 3.4, 0.7); const n = N.fbm(x, y, 5, 0.47), r = N.ridge(x * 1.6, y * 1.6, 5, 2), edge = smooth(0.62, 0.40, Math.hypot(u - 0.5, v - 0.5)), e = n * 1.2 + 0.02 + c1 * 0.12 - (1 - edge) * 0.8;
      return (e < 0 ? Math.max(-0.5, e * 1.5) : e * 0.28 + Math.pow(e, 1.35) * (1.3 + r * 1.2)) * H * 1.25;
    },
    falaises(u, v) {
      place(u, v, 2.6, 0.45); const n = N.fbm(x, y, 6), coast = X + M.fbm(x * 0.8 + 4, y * 0.8, 4) * (0.30 + c1 * 0.25) + N.ridge(x * 2.3, y * 2.3, 4, 2) * 0.05; const top = smooth(-0.012, 0.018, coast), ledge = smooth(-0.06, -0.035, coast) * 0.16, stack = smooth(0.5, 0.53, M.fbm(x * 2.2 + 8, y * 2.2, 3)) * smooth(-0.22, -0.1, coast) * (1 - top);
      return (top * (0.82 + n * 0.22 + smooth(0, 0.5, coast) * 0.25) + ledge * (1 - top) + stack * (0.45 + c2 * 0.35) - 0.22 - smooth(-0.04, -0.6, coast) * 0.35 + n * 0.02) * H * 1.5;
    },
    volcan(u, v) {
      place(u, v, 2.2, 0.35); const n = N.fbm(x, y, 5), a = Math.atan2(Y, X), dist = Math.hypot(X, Y) * 2, lobe = M.at(Math.cos(a) * 1.5 + 3, Math.sin(a) * 1.5) * 0.13, d = dist + n * 0.06 + lobe * smooth(0.1, 0.6, dist);
      const crest = 0.15 + c1 * 0.09, gully = N.ridge(Math.cos(a) * 3.4 + dist * 0.6, Math.sin(a) * 3.4 + 9, 4, 1.6) * smooth(crest * 1.1, 0.4, d) * smooth(1.05, 0.5, d);
      const cone = d > crest ? Math.pow(clamp(1 - (d - crest) / (1.02 - crest)), 1.9 + c2 * 0.6) : 1 - smooth(crest, crest * 0.35, d) * (0.26 + c3 * 0.2), breach = smooth(0.5, 0.95, Math.cos(a - c4 * 6.28)) * smooth(crest * 1.8, crest * 0.7, d) * 0.2;
      return (cone - breach - gully * 0.13 * cone + n * 0.05 + 0.07) * H * 2.0;
    }
  };
  // Relief 3 (terrains créés à partir de la version 3.1) : pentes de vraies montagnes, arêtes ramifiées, fonds de vallée larges
  if (t.rel >= 3) {
    const Hm = Math.min(H, size * 0.42);
    F.alpes = (u, v) => { place(u, v, 1.45, 0.42 * w0); const r = N.ridge(x, y, 8, 1.25 + c1 * 0.25), n = N.worn(x * 0.9 + 20, y * 0.9, 8, 0.6), m = smooth(-0.75, 0.5, M.at(x * 0.55, y * 0.55 + 5)); return (Math.pow(r, 1.75) * 1.45 * (0.30 + 0.70 * m) + n * 0.34 * (0.35 + 0.65 * r) + 0.04) * Hm * 1.3; };
    F.montagnes = (u, v) => { place(u, v, 1.7, 0.45 * w0); const big = smooth(-0.6, 0.55, M.at(x * 0.5 + 9, y * 0.5) + c3 * 0.3), r = N.ridge(x, y, 7, 1.15 + c1 * 0.3), n = N.worn(x * 0.8 + 50, y * 0.8, 8, 0.6); return (Math.pow(r, 1.5) * 1.15 * (0.25 + 0.75 * big) + n * 0.40 * (0.4 + 0.6 * r) + 0.04) * Hm * 1.2; };
  }
  if (preset === 'grandeile') { const G = grandeIle(R, N, M, H, size, seed); F.grandeile = G.h; }
  F.plage = F.ile;
  return { h: F[preset], preset, dry: DRY[preset] || 0, ochre: preset === 'mesas' ? 0.5 + c5 * 0.5 : preset === 'canyon' ? 0.35 + c2 * 0.65 : preset === 'volcan' ? -0.6 : 0, hydro: preset === 'plat' ? 0 : preset === 'dunes' ? 0 : preset === 'mesas' || preset === 'canyon' ? 0.35 : preset === 'falaises' || preset === 'archipel' ? 0.5 : 1 };
}
const step = b => (b ? 1 : 0);
const DRAWABLE = new Set([...DRAW, 'plat', 'grandeile']);

/**
 * Grande île : un haut sommet enneigé, des crêtes rocheuses, des lacs, une rivière avec sa cascade, des baies de sable et des îlots.
 * Le plan est fixe ; la graine déplace un peu chaque élément et change tout le détail. Coordonnées du plan : de -1 à 1, l'avant de l'île vers +z.
 */
const PLAN = {
  terre: [[0, -.30, .60, .52], [0, .18, .58, .50], [-.55, -.28, .40, .30], [.55, -.22, .42, .36], [.66, .16, .30, .27], [-.62, .16, .20, .17], [-.12, .42, .34, .28], [.06, .74, .22, .20], [.55, .36, .22, .19], [-.86, -.20, .14, .10], [.84, -.36, .20, .14], [0, -.72, .42, .20]],
  baies: [[-.40, .30, .185, .13], [-.52, .43, .14, .10], [.36, .53, .185, .15], [.47, .66, .16, .13], [-.76, .00, .17, .10], [.93, .16, .13, .10], [.80, -.13, .22, .065], [-.18, .72, .13, .10]],
  plages: [[-.32, .24, .20], [.24, .47, .22], [-.68, -.02, .14], [.88, .12, .12], [.25, .68, .10]],
  monts: [[.02, -.52, .56, 1, 1], [-.10, -.40, .24, .13, 0], [-.17, -.36, .25, .50, 1], [.32, -.30, .24, .47, 1], [-.34, -.52, .26, .36, 1], [.34, -.60, .26, .34, 1], [-.37, -.12, .19, .30, 1], [-.08, .04, .19, .29, 1], [.62, .07, .23, .33, 1], [.76, .16, .16, .24, 1], [.13, .72, .13, .13, 1], [-.70, -.36, .18, .18, 1], [.76, -.40, .16, .17, 1], [-.60, .18, .13, .12, 1], [.60, .34, .13, .13, 1], [.23, .00, .12, .13, 1], [-.20, .62, .13, .07, 0]],
  ilots: [[-.93, .22, .085, .065], [-.42, .56, .062, .055], [-.24, .74, .045, .05], [.14, 1.02, .058, .055], [.05, 1.07, .026, .03], [.24, 1.05, .020, .025], [.72, .66, .032, .035], [.97, .36, .050, .040], [1.04, .24, .028, .03], [-.82, .10, .040, .035], [-.78, .42, .020, .025], [-.70, .50, .022, .025], [-.60, .56, .018, .02], [-.50, .64, .018, .02], [.56, .76, .018, .02], [-.74, -.66, .040, .045], [-.66, -.68, .022, .03], [1.0, -.42, .038, .045], [1.04, -.18, .026, .03]],
  lacs: [[.045, -.205, .062, .185], [-.52, -.24, .034, .10]],
  riviere: [[.055, -.16, .184, .010], [.075, -.10, .176, .010], [.055, -.05, .168, .010], [.085, .00, .160, .011], [.110, .045, .152, .012], [.122, .062, .147, .014], [.127, .073, .092, .015], [.150, .115, .084, .013], [.195, .165, .070, .012], [.185, .225, .056, .012], [.215, .285, .042, .012], [.190, .345, .028, .013], [.150, .395, .016, .014], [.180, .440, .006, .017], [.225, .485, -.004, .022]]
};
const planDe = new Map();
function bouge(seed) {
  let p = planDe.get(seed); if (p) return p; const R = random(seed ^ 0x3c1a), g = seed === 1 ? 0 : 1, d = k => (R() - 0.5) * k * g;
  p = {}; for (const k in PLAN) p[k] = PLAN[k].map(a => a.slice());
  for (const k of ['terre', 'monts', 'ilots']) for (const a of p[k]) { a[0] += d(.07); a[1] += d(.07); if (k === 'monts' && a !== p.monts[0]) a[3] *= 1 + d(.5); }
  if (planDe.size > 20) planDe.clear(); planDe.set(seed, p); return p;
}
const GI = 0.42;      // demi-largeur de l'île, en part du terrain
function grandeIle(R, N, M, H, size, seed) {
  const P = bouge(seed), q = (a, x, z) => 1 - Math.hypot((x - a[0]) / a[2], (z - a[1]) / a[3]), smax = (a, b, k) => { const h = clamp(0.5 + 0.5 * (a - b) / k); return lerp(b, a, h) + k * h * (1 - h); }, o = R() * 90;
  const h = (u, v) => {
    const X = (u - 0.5) / GI, Z = (v - 0.5) / GI, wx = M.fbm(X * 2.6 + o, Z * 2.6, 4), wz = M.fbm(X * 2.6, Z * 2.6 + o + 31, 4), fin = N.fbm(X * 11 + 7, Z * 11 + o, 5), x = X + wx * 0.085 + fin * 0.016 + N.ridge(X * 9 + o, Z * 9, 4, 1.5) * 0.030 - 0.012, z = Z + wz * 0.085 + fin * 0.014;
    // distance à la côte (positive sur terre), en part de la demi-largeur
    let d = -9; for (const a of P.terre) d = smax(d, q(a, x, z) * Math.min(a[2], a[3]), 0.07);
    let b = 9; for (const a of P.baies) b = Math.min(b, -q(a, x * 0.75 + X * 0.25, z * 0.75 + Z * 0.25) * Math.min(a[2], a[3])); const db = b; d = -smax(-d, -b, 0.03);
    let il = -9; for (const a of P.ilots) il = Math.max(il, q(a, X + wx * .035 + fin * .012, Z + wz * .035 + fin * .010) * Math.min(a[2], a[3]));
    let pl = 0; for (const a of P.plages) pl = Math.max(pl, smooth(a[2] * 1.05, a[2] * 0.62, Math.hypot(X - a[0], Z - a[1]))); pl *= smooth(0.10, 0.02, db);
    // fonds : talus doux devant les plages, plus raide sous les falaises
    const iles = Math.max(d, il); if (iles <= 0) { const s = -iles; return -H * (pl * 0.05 * smooth(0, 0.16, s) + (1 - pl) * 0.055 * smooth(0, 0.05, s) + 0.17 * smooth(0.03, 0.34, s) + 0.10 * smooth(0.3, 0.9, s)) - 0.15; }
    const r = N.ridge(X * 5.2 + o, Z * 5.2 + 9, 6, 1.4), bas = N.fbm(X * 4.5 + 60, Z * 4.5 + o, 5);
    if (il > d) { const e = N.ridge(X * 24 + o, Z * 24, 4, 1.3); return H * (smooth(0, 0.011, il + (e - 0.5) * 0.008) * (0.020 + e * 0.045) + smooth(0.006, 0.030, il) * (0.022 + r * 0.05 + e * 0.02)); }
    const cote = N.fbm(X * 2.3 + 90, Z * 2.3 + o, 4), larg = lerp(0.050, 0.014, smooth(-0.3, 0.35, cote)), falaise = smooth(0, larg, d) * (0.030 + 0.085 * smooth(-0.35, 0.5, cote) + r * 0.035) + smooth(0.015, 0.16, d) * 0.05, plage = smooth(0, 0.055, d) * 0.012 + smooth(0.045, 0.20, d) * 0.06; let y = lerp(falaise, plage, pl) + bas * 0.030 * smooth(0.02, 0.14, d);
    let m = 0; for (const a of P.monts) { const e = Math.hypot(X + wx * .05 - a[0], Z + wz * .05 - a[1]) / a[2]; if (e < 1.5) { const c = Math.pow(clamp(1 - e / 1.5), a[3] > .9 ? 1.75 : a[3] > .4 ? 1.9 : 1.7), k = a[4] ? c * (0.50 + r * 0.72) : c * 0.8; m = smax(m, k * a[3], 0.05); } }
    y += Math.max(0, m - 0.012) * smooth(0, 0.07, d); return H * y;
  };
  return { h };
}
/** Tracé de l'eau douce de la grande île, en mètres : { lacs: [[x, y, z, rayon]], riviere: [[x, y, z, largeur]] }. Vide pour les autres reliefs. */
export function coursEau(t) {
  if (t.preset !== 'grandeile') return null; const P = bouge(t.seed | 0), s = (+t.size || 60) * GI, H = +t.height || 8;
  return { lacs: P.lacs.map(a => [a[0] * s, a[3] * H, a[1] * s, a[2] * s]), riviere: P.riviere.map(a => [a[0] * s, a[2] * H, a[1] * s, a[3] * s]) };
}
/** Courbe passant par les points du tracé : [x, y, z, largeur] tous les « pas » mètres. */
export function trace(pts, pas) {
  const o = []; for (let i = 0; i < pts.length - 1; i++) {
    const a = pts[Math.max(0, i - 1)], b = pts[i], c = pts[i + 1], d = pts[Math.min(pts.length - 1, i + 2)], n = Math.max(1, Math.ceil(Math.hypot(c[0] - b[0], c[1] - b[1], c[2] - b[2]) / pas));
    for (let k = 0; k < n; k++) { const t = k / n, f = q => 0.5 * (2 * b[q] + (c[q] - a[q]) * t + (2 * a[q] - 5 * b[q] + 4 * c[q] - d[q]) * t * t + (3 * b[q] - a[q] - 3 * c[q] + d[q]) * t * t * t); o.push([f(0), Math.min(b[1], Math.max(c[1], lerp(b[1], c[1], t))), f(2), lerp(b[3], c[3], t)]); }
  }
  o.push(pts[pts.length - 1].slice()); return o;
}
/** Creuse le lit de la rivière et la cuvette des lacs dans le relief fini. */
function creuse(A, N, t) {
  const size = +t.size || 60, c = coursEau(t), cell = size / (N - 1), M = t.height * 0.0045 + 0.4;
  const sur = (X, Z, r, f) => { const i0 = Math.max(0, Math.floor((X - r) / cell + (N - 1) / 2)), i1 = Math.min(N - 1, Math.ceil((X + r) / cell + (N - 1) / 2)), j0 = Math.max(0, Math.floor((Z - r) / cell + (N - 1) / 2)), j1 = Math.min(N - 1, Math.ceil((Z + r) / cell + (N - 1) / 2)); for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) f(j * N + i, (i - (N - 1) / 2) * cell, (j - (N - 1) / 2) * cell); };
  const NB = new Noise(random((t.seed | 0) ^ 0x71)), pts = trace(c.riviere, cell * 0.7), D = new Float32Array(A.length).fill(1e9), Y = new Float32Array(A.length);
  for (const [x, y, z, w] of pts) sur(x, z, w * 7 + cell * 2, (k, X, Z) => { const v = Math.hypot(X - x, Z - z), d = Math.max(0, v - w); if (d < D[k] || (v < w * 1.35 + cell && y < Y[k])) { D[k] = Math.min(D[k], d); Y[k] = y; } });
  for (let k = 0; k < A.length; k++) if (D[k] < 1e8) { const w = c.riviere[0][3] * 6, d = D[k], lit = Y[k] - M * 1.1 * smooth(cell * 1.2, 0, d), rive = lit + d * 0.62 + M * 0.5 * smooth(0, cell * 2, d); if (A[k] > rive) A[k] = lerp(rive, A[k], smooth(0, w, d) ** 1.5); else if (A[k] < lit + M * 0.6) A[k] = lerp(d < cell ? lit : Math.max(A[k], lit + M * 0.6), A[k], smooth(w * 0.35, w, d)); }
  for (const [x, y, z, r] of c.lacs) sur(x, z, r * 2.6, (k, X, Z) => { const e = Math.hypot(X - x, Z - z) / (r * (1 + 0.30 * NB.fbm(X / r * 1.1 + 5, Z / r * 1.1, 3))); if (e < 1) A[k] = Math.min(y - M * (0.5 + 3.5 * smooth(1, 0.4, e)), Math.max(A[k], y - M * 4)); else { const b = y + M * 0.8 + (e - 1) * r * 0.55; A[k] = lerp(A[k] > b ? b : D[k] < cell * 2 ? A[k] : Math.max(A[k], y + M * 0.8), A[k], smooth(1.05, 2.4, e)); } });
}

/** Hauteurs d'un terrain « gen: 2 » : N x N points, avec l'usure de l'eau et les éboulis. */
export function heights2(t, N) {
  const r = relief(t), A = new Float32Array(N * N), size = +t.size || 60, cell = size / (N - 1), er = t.erosion == null ? 0.5 : clamp(+t.erosion || 0);
  for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) A[j * N + i] = r.h(i / (N - 1), j / (N - 1));
  if (er > 0 && t.rel >= 3 && (r.preset === 'alpes' || r.preset === 'montagnes')) { rivieres(A, N, cell, er, r.preset === 'alpes' ? 1.25 : 0.95, t.seed | 0); return A; }
  if (r.preset === 'grandeile') {
    // L'eau creuse la terre, pas le fond de la mer
    if (er > 0) { const B = A.slice(); const Hg = +t.height || 8; rivieres(A, N, cell, er, 0.82, t.seed | 0); for (let k = 0; k < A.length; k++) A[k] = B[k] <= 0 ? B[k] : lerp(B[k], Math.max(Math.min(A[k], B[k] * 1.15 + Hg * 0.02), Math.min(B[k], 0.6)), 0.78 * smooth(Hg * 0.10, Hg * 0.36, B[k])); crumble(A, N, cell, 1.45, 12, true); }
    creuse(A, N, t); return A;
  }
  if (er > 0 && r.preset !== 'plat') {
    if (r.hydro) rain(A, N, cell, er * r.hydro, t.seed | 0);
    const raide = r.preset === 'canyon' || r.preset === 'mesas' || r.preset === 'falaises';
    crumble(A, N, cell, r.preset === 'dunes' ? 0.64 : lerp(1.9, 0.75, er) * (raide ? 3.2 : r.preset === 'alpes' ? (t.rel >= 3 ? 0.95 : 1.3) : 1), Math.round(raide ? 4 : 10 + er * 90), t.rel >= 3);
  }
  return A;
}
const VX = [1, 1, 0, -1, -1, -1, 0, 1], VY = [0, 1, 1, 1, 0, -1, -1, -1], VD = [1, Math.SQRT2, 1, Math.SQRT2, 1, Math.SQRT2, 1, Math.SQRT2];
/**
 * Rivières : la montagne se soulève pendant que l'eau la creuse. Chaque point coule vers son voisin le plus bas ; plus il reçoit d'eau, plus il se creuse.
 * Il en sort des vallées qui se ramifient et des arêtes entre elles, comme sur une vraie carte. pente : raideur la plus forte des versants (m par m).
 */
function rivieres(H, N, cell, force, pente, seed) {
  const n = N * N, R = random(seed ^ 0x51ed), NO = new Noise(R), dur = Float32Array.from({ length: n }, (_, i) => clamp(1 + NO.fbm((i % N) * cell * 0.022, ((i / N) | 0) * cell * 0.022, 4) * 0.95, 0.5, 1.5)), alea = new Float32Array(n), base = Float32Array.from(H), rec = new Int32Array(n), dis = new Float32Array(n), eau = new Float32Array(n), nb = new Int32Array(n + 1), don = new Int32Array(n), pile = new Int32Array(n), haut = H.reduce((a, b) => Math.max(a, b), -1e9), bord = i => { const x = i % N, y = (i / N) | 0; return x < 1 || y < 1 || x > N - 2 || y > N - 2; };
  comble(H, N, cell * 0.004);
  const tours = 34, kd = 0.034 * (0.4 + 1.2 * force);
  for (let t = 0; t < tours; t++) {
    nb.fill(0); for (let i = 0; i < n; i++) alea[i] = 0.78 + R() * 0.44;
    for (let i = 0; i < n; i++) { rec[i] = i; if (bord(i)) continue; let p = 0; for (let e = 0; e < 8; e++) { const c = i + N * VY[e] + VX[e], v = (H[i] - H[c]) / VD[e] * alea[c]; if (v > p) { p = v; rec[i] = c; dis[i] = VD[e] * cell; } } nb[rec[i] + 1] += rec[i] === i ? 0 : 1; }
    for (let i = 0; i < n; i++) nb[i + 1] += nb[i]; const pos = nb.slice(); for (let i = 0; i < n; i++) if (rec[i] !== i) don[pos[rec[i]]++] = i;
    let m = 0; for (let i = 0; i < n; i++) if (rec[i] === i) { pile[m++] = i; for (let q = m - 1; q < m; q++) { const a = pile[q]; for (let k = nb[a]; k < nb[a + 1]; k++) pile[m++] = don[k]; } }
    eau.fill(cell * cell); for (let q = m - 1; q >= 0; q--) { const a = pile[q]; if (rec[a] !== a) eau[rec[a]] += eau[a]; }
    for (let q = 0; q < m; q++) {      // de l'aval vers l'amont
      const a = pile[q], b = rec[a]; if (a === b) { if (!bord(a)) H[a] += base[a] * 0.010; continue; }
      const F = kd * Math.pow(eau[a], 0.45) / dis[a] * 2; let h = (H[a] + Math.max(0, base[a]) * 0.016 * dur[a] + F * H[b]) / (1 + F); const lim = H[b] + pente * dur[a] * dis[a]; if (h > lim) h = lim + (h - lim) * 0.35; H[a] = Math.max(h, H[b] + 1e-4);
    }
    for (let j = 1; j < N - 1; j++) for (let i = 1; i < N - 1; i++) { const a = j * N + i; H[a] += ((H[a - 1] + H[a + 1] + H[a - N] + H[a + N]) / 4 - H[a]) * (t === tours - 1 ? 0.35 : 0.13); }
  }
  const h2 = H.reduce((a, b) => Math.max(a, b), -1e9), k = haut / Math.max(1e-3, h2);      // même hauteur de sommet que demandé, raccord doux avec l'horizon
  for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) { const a = j * N + i, d = Math.min(i, j, N - 1 - i, N - 1 - j) / N, w = smooth(0, 0.07, d); H[a] = lerp(base[a], H[a] * k, w); }
}
/** Bouche les trous sans sortie, pour que toute l'eau puisse couler jusqu'au bord. */
function comble(H, N, eps) {
  const n = N * N, vu = new Uint8Array(n), T = [], K = []; const monte = i => { while (i) { const p = (i - 1) >> 1; if (K[p] <= K[i]) break; [K[p], K[i]] = [K[i], K[p]]; [T[p], T[i]] = [T[i], T[p]]; i = p; } }, met = (i, h) => { vu[i] = 1; T.push(i); K.push(h); monte(T.length - 1); };
  for (let i = 0; i < N; i++) for (const a of [i, (N - 1) * N + i, i * N, i * N + N - 1]) if (!vu[a]) met(a, H[a]);
  while (T.length) {
    const a = T[0], h = K[0], t = T.pop(), k = K.pop(); if (T.length) { T[0] = t; K[0] = k; let i = 0; for (;;) { let c = i * 2 + 1; if (c >= T.length) break; if (c + 1 < T.length && K[c + 1] < K[c]) c++; if (K[i] <= K[c]) break; [K[c], K[i]] = [K[i], K[c]]; [T[c], T[i]] = [T[i], T[c]]; i = c; } }
    const x = a % N, y = (a / N) | 0; for (let e = 0; e < 8; e++) { const X = x + VX[e], Y = y + VY[e]; if (X < 0 || Y < 0 || X >= N || Y >= N) continue; const c = Y * N + X; if (vu[c]) continue; if (H[c] < h + eps) H[c] = h + eps; met(c, H[c]); }
  }
}
/** Éboulis : ce qui est plus raide que l'angle de repos glisse vers le bas. */
function crumble(H, N, cell, slope, turns, rond = false) {
  const max = slope * cell;
  for (let k = 0; k < turns; k++) for (let j = 1; j < N - 1; j++) for (let q = 1; q < N - 1; q++) {
    const i = k & 1 ? N - 1 - q : q, a = j * N + i; let b = a, low = H[a];
    if (rond) { let p = 0, L = 1; for (let e = 0; e < 8; e++) { const c = a + N * VY[e] + VX[e], v = (H[a] - H[c]) / VD[e]; if (v > p) { p = v; b = c; L = VD[e]; } } const d = (p - max) * L; if (d > 0) { H[a] -= d * 0.4; H[b] += d * 0.4; } continue; }      // huit directions : les pentes ne suivent plus la grille
    for (const c of [a - 1, a + 1, a - N, a + N]) if (H[c] < low) { low = H[c]; b = c; }
    const d = H[a] - low - max; if (d > 0) { H[a] -= d * 0.45; H[b] += d * 0.45; }
  }
}
/** Pluie : des gouttes coulent, arrachent le sol sur un petit rayon et le déposent plus bas. Donne des ravines et des cônes de dépôt. */
function rain(H, N, cell, amount, seed) {
  const R = random(seed ^ 0x77aa), drops = Math.round(N * N * 1.3 * amount), rad = 2, br = [];
  { let s = 0; for (let y = -rad; y <= rad; y++) for (let x = -rad; x <= rad; x++) { const w = Math.max(0, rad + 0.4 - Math.hypot(x, y)); if (w) { br.push([y * N + x, w]); s += w; } } for (const b of br) b[1] /= s; }
  let floor = Infinity; for (const h of H) if (h < floor) floor = h;      // l'eau ne creuse pas plus bas que le point le plus bas
  const scale = 1 / cell;      // pentes en mètres par mètre : le résultat ne dépend pas du nombre de points
  for (let n = 0; n < drops; n++) {
    let x = rad + R() * (N - 2 * rad - 2), y = rad + R() * (N - 2 * rad - 2), dx = 0, dy = 0, v = 1, w = 1, sed = 0;
    for (let l = 0; l < 48; l++) {
      const i = Math.floor(x), j = Math.floor(y), fx = x - i, fy = y - j, k = j * N + i, a = H[k], b = H[k + 1], c = H[k + N], d = H[k + N + 1];
      const gx = (b - a) * (1 - fy) + (d - c) * fy, gy = (c - a) * (1 - fx) + (d - b) * fx, h = a * (1 - fx) * (1 - fy) + b * fx * (1 - fy) + c * (1 - fx) * fy + d * fx * fy;
      dx = dx * 0.08 - gx * scale * 0.92; dy = dy * 0.08 - gy * scale * 0.92; const len = Math.hypot(dx, dy); if (len < 1e-5) break; dx /= len; dy /= len;
      const nx = x + dx, ny = y + dy; if (nx < rad || ny < rad || nx >= N - rad - 2 || ny >= N - rad - 2) break;
      const I = Math.floor(nx), J = Math.floor(ny), p = nx - I, q = ny - J, m = J * N + I, dh = (H[m] * (1 - p) * (1 - q) + H[m + 1] * p * (1 - q) + H[m + N] * (1 - p) * q + H[m + N + 1] * p * q - h) * scale;
      const cap = Math.min(1.2, Math.max(-dh, 0.012)) * v * w * 2.6;
      if (sed > cap || dh > 0) { const put = dh > 0 ? Math.min(dh, sed) : (sed - cap) * 0.25, g = put * cell; sed -= put; H[k] += g * (1 - fx) * (1 - fy); H[k + 1] += g * fx * (1 - fy); H[k + N] += g * (1 - fx) * fy; H[k + N + 1] += g * fx * fy; }
      else { const take = Math.min((cap - sed) * 0.28, -dh, 0.35); for (const [o, f] of br) { const q = k + o, h2 = H[q] - take * f * cell; if (h2 > floor) H[q] = h2; } sed += take; }
      v = Math.sqrt(Math.max(0, v * v - dh * 3)); if (v > 4) v = 4; w *= 0.975; x = nx; y = ny;
    }
  }
}
/** Creux et bosses : positif dans un creux, négatif sur une crête, sans unité. Sert à placer l'herbe, la roche et la neige. */
export function hollows(H, N, cell) {
  const O = new Float32Array(N * N), r = Math.max(1, Math.round(1.5 / cell));
  for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
    const l = H[j * N + Math.max(0, i - r)], R = H[j * N + Math.min(N - 1, i + r)], u = H[Math.max(0, j - r) * N + i], d = H[Math.min(N - 1, j + r) * N + i];
    O[j * N + i] = clamp(((l + R + u + d) / 4 - H[j * N + i]) / (r * cell) * 2.2, -1, 1);
  }
  return O;
}
