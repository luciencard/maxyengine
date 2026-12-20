// Génération de terrain (version 2). Aucune dépendance : des nombres en entrée, des hauteurs en sortie.
// La graine ne change pas que le tirage : elle change aussi l'orientation, l'échelle, le tracé et le caractère du relief.
// Les anciennes scènes (terrain sans « gen: 2 ») gardent leur relief exact, calculé dans sc3d-core.js.

export const PRESETS2 = [['hasard', 'Au hasard'], ['plat', 'Plat'], ['collines', 'Collines'], ['montagnes', 'Montagnes'], ['alpes', 'Hautes montagnes'], ['vallee', 'Vallée et rivière'], ['canyon', 'Canyon'],
  ['mesas', 'Désert de mesas'], ['dunes', 'Dunes'], ['plage', 'Plage et mer'], ['ile', 'Île'], ['archipel', 'Archipel'], ['falaises', 'Falaises'], ['volcan', 'Volcan']];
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
  F.plage = F.ile;
  return { h: F[preset], preset, dry: DRY[preset] || 0, ochre: preset === 'mesas' ? 0.5 + c5 * 0.5 : preset === 'canyon' ? 0.35 + c2 * 0.65 : preset === 'volcan' ? -0.6 : 0, hydro: preset === 'plat' ? 0 : preset === 'dunes' ? 0 : preset === 'mesas' || preset === 'canyon' ? 0.35 : preset === 'falaises' || preset === 'archipel' ? 0.5 : 1 };
}
const step = b => (b ? 1 : 0);
const DRAWABLE = new Set([...DRAW, 'plat']);

/** Hauteurs d'un terrain « gen: 2 » : N x N points, avec l'usure de l'eau et les éboulis. */
export function heights2(t, N) {
  const r = relief(t), A = new Float32Array(N * N), size = +t.size || 60, cell = size / (N - 1), er = t.erosion == null ? 0.5 : clamp(+t.erosion || 0);
  for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) A[j * N + i] = r.h(i / (N - 1), j / (N - 1));
  if (er > 0 && r.preset !== 'plat') {
    if (r.hydro) rain(A, N, cell, er * r.hydro, t.seed | 0);
    const raide = r.preset === 'canyon' || r.preset === 'mesas' || r.preset === 'falaises';
    crumble(A, N, cell, r.preset === 'dunes' ? 0.64 : lerp(1.9, 0.75, er) * (raide ? 3.2 : r.preset === 'alpes' ? 1.3 : 1), Math.round(raide ? 4 : 10 + er * 90));
  }
  return A;
}
/** Éboulis : ce qui est plus raide que l'angle de repos glisse vers le bas. */
function crumble(H, N, cell, slope, turns) {
  const max = slope * cell;
  for (let k = 0; k < turns; k++) for (let j = 1; j < N - 1; j++) for (let q = 1; q < N - 1; q++) {
    const i = k & 1 ? N - 1 - q : q, a = j * N + i; let b = a, low = H[a];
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
