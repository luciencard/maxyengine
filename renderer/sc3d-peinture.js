// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Haydar (MaxyEngine). Licence MIT : voir LICENCE-NATURE-MIT.txt
// Peinture du terrain : chaque point du sol garde ce que la personne a peint à la main (herbe, sable, terre, désert, canyon…).
// Là où rien n'est peint, la matière reste automatique (selon la hauteur et la pente).
// Enregistré dans terrain.paint : un texte court, une couche par matière utilisée.
export const COUCHES = ['herbe', 'sable', 'roche', 'neige', 'terre', 'desert', 'canyon', 'gravier', 'hautes', 'fleurs'];
const SOLS = 8, cache = new WeakMap();

function serre(a) {
  const out = []; let i = 0;
  while (i < a.length) {
    const v = Math.round(a[i] * 15); let n = 1; while (i + n < a.length && n < 271 && Math.round(a[i + n] * 15) === v) n++;
    if (n < 16) out.push(v << 4 | (n - 1)); else out.push(v << 4 | 15, n - 16);
    i += n;
  }
  let s = ''; for (let k = 0; k < out.length; k += 0x8000) s += String.fromCharCode.apply(null, out.slice(k, k + 0x8000));
  return btoa(s);
}
function etend(txt, len) {
  const s = atob(txt), a = new Float32Array(len); let p = 0;
  for (let k = 0; k < s.length && p < len; k++) { const b = s.charCodeAt(k), v = (b >> 4) / 15; let n = (b & 15) + 1; if (n === 16) n = 16 + (s.charCodeAt(++k) || 0); a.fill(v, p, p + n); p += n; }
  return a;
}
function ajuste(a, M, N) {
  if (M === N) return a;
  const o = new Float32Array(N * N), f = (M - 1) / (N - 1);
  for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
    const x = i * f, y = j * f, x0 = Math.min(M - 2, x | 0), y0 = Math.min(M - 2, y | 0), u = x - x0, v = y - y0, k = y0 * M + x0;
    o[j * N + i] = (a[k] * (1 - u) + a[k + 1] * u) * (1 - v) + (a[k + M] * (1 - u) + a[k + M + 1] * u) * v;
  }
  return o;
}
/** Les couches peintes du terrain : { herbe: Float32Array N x N, … }. Partagées : après les avoir changées, appeler enregistre(t). */
export function couches(t, N) {
  const c = cache.get(t);
  if (c && c.txt === (t.paint || '') && c.N === N) return c.L;
  const L = {}; let M = N;
  for (const bout of String(t.paint || '').split(';')) {
    const i = bout.indexOf(':'); if (i < 0) continue; const k = bout.slice(0, i), v = bout.slice(i + 1);
    try { if (k === 'n') M = Math.max(2, +v || N); else if (COUCHES.includes(k)) L[k] = ajuste(etend(v, M * M), M, N); } catch { /* couche illisible : ignorée */ }
  }
  cache.set(t, { txt: t.paint || '', N, L }); return L;
}
export function enregistre(t, N) {
  const L = couches(t, N), out = [`n:${N}`];
  for (const k of COUCHES) if (L[k]) { if (L[k].some(v => v > 0.03)) out.push(`${k}:${serre(L[k])}`); else delete L[k]; }
  t.paint = out.length > 1 ? out.join(';') : ''; cache.set(t, { txt: t.paint, N, L });
}
const adoucit = (a, b, x) => { x = Math.min(1, Math.max(0, (x - a) / (b - a))); return x * x * (3 - 2 * x); };
/**
 * Un coup de pinceau. matiere : une couche, « auto » (gomme : le sol redevient automatique) ou « nu » (retire herbes et fleurs).
 * x, z et rayon en mètres dans le repère du terrain ; force de 0 à 1.
 */
export function peint(t, N, size, matiere, x, z, rayon, force) {
  const L = couches(t, N), cell = size / (N - 1), ci = (x / size + 0.5) * (N - 1), cj = (z / size + 0.5) * (N - 1), rc = Math.max(0.75, rayon / cell), plante = COUCHES.indexOf(matiere) >= SOLS;
  if (matiere !== 'auto' && matiere !== 'nu' && !L[matiere]) { if (!COUCHES.includes(matiere)) return; L[matiere] = new Float32Array(N * N); }
  for (let j = Math.max(0, Math.floor(cj - rc)); j <= Math.min(N - 1, Math.ceil(cj + rc)); j++) for (let i = Math.max(0, Math.floor(ci - rc)); i <= Math.min(N - 1, Math.ceil(ci + rc)); i++) {
    const d = Math.hypot(i - ci, j - cj) / rc; if (d >= 1) continue;
    const f = Math.min(1, force) * (1 - adoucit(0.55, 1, d)), k = j * N + i;
    if (matiere === 'nu' || plante) { for (const n of ['hautes', 'fleurs']) if (L[n]) { if (n === matiere) L[n][k] += (1 - L[n][k]) * f; else if (matiere === 'nu') L[n][k] *= 1 - f; } continue; }
    for (const n in L) {
      const s = COUCHES.indexOf(n) < SOLS;
      if (n === matiere) L[n][k] += (1 - L[n][k]) * f; else if (s || matiere === 'auto' || matiere !== 'herbe') L[n][k] *= 1 - f;
    }
  }
}
/** Tout le terrain d'une seule matière. */
export function remplit(t, N, matiere) {
  const L = couches(t, N); for (const k in L) delete L[k];
  if (matiere !== 'auto' && COUCHES.includes(matiere)) L[matiere] = new Float32Array(N * N).fill(1);
  enregistre(t, N);
}
/** Mélange la peinture à la matière automatique. auto : Float32Array 4 x n (sable, roche, neige, creux). */
export function applique(t, N, auto, mat, mat2) {
  const L = couches(t, N), n = N * N, a = mat.array, b = mat2.array, h = L.herbe, s = L.sable, r = L.roche, g = L.neige, te = L.terre, d = L.desert, c = L.canyon, gr = L.gravier;
  if (!h && !s && !r && !g && !te && !d && !c && !gr) { a.set(auto); b.fill(0); }
  else for (let k = 0; k < n; k++) {
    const vs = s ? s[k] : 0, vr = r ? r[k] : 0, vg = g ? g[k] : 0, w1 = te ? te[k] : 0, w2 = d ? d[k] : 0, w3 = c ? c[k] : 0, w4 = gr ? gr[k] : 0, q = k * 4, reste = Math.max(0, 1 - (h ? h[k] : 0) - vs - vr - vg - w1 - w2 - w3 - w4);
    a[q] = auto[q] * reste + vs; a[q + 1] = auto[q + 1] * reste + vr; a[q + 2] = auto[q + 2] * reste + vg; a[q + 3] = auto[q + 3];
    b[q] = w1; b[q + 1] = w2; b[q + 2] = w3; b[q + 3] = w4;
  }
  mat.needsUpdate = mat2.needsUpdate = true;
}
