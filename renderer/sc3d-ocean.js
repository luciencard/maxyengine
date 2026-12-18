// Océan côtier de MaxyStudio : houle qui se réfracte et déferle sur la plage, nappe d'eau qui monte sur le sable,
// absorption de la lumière dans l'eau, écume, caustiques, sable mouillé. Les mêmes calculs sont faits par la carte
// graphique (relief, reflets) et par le processeur (flottaison), pour que les objets suivent exactement les vagues.
import * as THREE from 'three';

export const N_WIND = 7, N_CAP = 10;
const OMEGA = [0.76, 0.96, 0.58, 1.22], AMP = [0.32, 0.19, 0.23, 0.11], PEEL = [-0.055, 0.072, 0.038, -0.095], PH0 = [0.4, 2.3, 4.1, 1.2];
const WIND_K = [0.48, 0.63, 0.83, 1.09, 1.43, 1.87, 2.45], WIND_A = [0.30, -0.42, 0.11, 0.72, -0.18, -0.66, 0.46];
const CAP_A = [0.24, -0.62, 0.95, -0.15, 0.55, -1.05, 0.02, 0.8, -0.45, 0.35];
const TAU = Math.PI * 2, mod = v => ((v % TAU) + TAU) % TAU;
const phase = i => mod(Math.sin(i * 12.9898 + 1) * 43758.5453);

// ---------------------------------------------------------------- Réglages (partagés par l'eau et le sable)
export function oceanUniforms() {
  return {
    ocOn: { value: 1 }, ocT: { value: 0 }, ocTide: { value: 0 }, ocSwell: { value: 1 }, ocChop: { value: 1.05 }, ocRun: { value: 0.4 },
    ocWind: { value: new THREE.Vector3(0, 1, 5) }, ocAlong: { value: new THREE.Vector3(1, 0, 0) }, ocOrig: { value: new THREE.Vector2() },
    ocOm: { value: new THREE.Vector4() }, ocAmp: { value: new THREE.Vector4() }, ocFx: { value: new THREE.Vector4() }, ocFz: { value: new THREE.Vector4() }, ocFp: { value: new THREE.Vector4() },
    ocW: { value: Array.from({ length: N_WIND }, () => new THREE.Vector4()) }, ocWp: { value: Array.from({ length: N_WIND }, () => new THREE.Vector2()) },
    ocC: { value: Array.from({ length: N_CAP }, () => new THREE.Vector4()) }, ocCp: { value: Array.from({ length: N_CAP }, () => new THREE.Vector2()) },
    ocTer: { value: null }, ocTerOn: { value: 0 }, ocTerInv: { value: new THREE.Matrix4() }, ocTerInfo: { value: new THREE.Vector4(60, 96, 0, 1) },
    ocLight: { value: new THREE.Vector3(1.6, 1.55, 1.45) }, ocLDir: { value: new THREE.Vector3(0.3, 0.8, 0.4).normalize() }, ocRain: { value: 0 },
    ocSig: { value: new THREE.Vector3(0.468, 0.083, 0.054) }
  };
}

/** Calcule toutes les vagues d'un plan d'eau à partir de ses réglages, du vent et de la météo. */
export function oceanSetup(st, shore, origin) {
  const w = st.def, u = st.uniforms, f = st.factor || 1, wind = st.wind || { speed: 5.2, dir: 0 };
  const H = w.waves === false ? 0 : Math.max(0, +w.height || 0) * f, L = Math.max(2, +w.length || 36);
  const swell = Math.pow(H / 1.2, 0.7), ws = Math.max(0, wind.speed), boost = 0.58 + Math.min(1.45, ws * 0.064), amp = swell * boost;
  const chop = 0.3 + Math.max(0, Math.min(1, +w.choppiness || 0)) * 1.36, om = Math.sqrt(36 / L);
  const O = { swell, amp, chop, ws, speed: +w.speed || 1, run: (0.14 + 0.38 * amp) * (0.75 + 0.25 * Math.min(1.8, ws * 0.08)) * Math.min(1, swell * 2.5) };
  // Axe de la côte (moyenne autour du rivage) ; sans côte, la houle suit la direction réglée
  const dirA = ((+w.direction || 0) * Math.PI) / 180, user = [Math.sin(dirA), Math.cos(dirA)];
  const off = shore && shore.off ? shore.off : [-user[0], -user[1]], T = [-off[1], off[0]];
  O.T = T; O.al0 = T[0] * origin.x + T[1] * origin.z; O.ox = origin.x; O.oz = origin.z;
  O.om = OMEGA.map(v => v * om); O.a = AMP.map(v => v * amp);
  const k0 = shore && shore.off ? 0.55 : 1;
  O.far = PEEL.map((p, i) => {
    let x = -off[0] * (1 - k0) + user[0] * k0 + T[0] * p * 3.5, z = -off[1] * (1 - k0) + user[1] * k0 + T[1] * p * 3.5;
    let l = Math.hypot(x, z); if (l < 0.2) { x = user[0]; z = user[1]; l = 1; }
    const k = (O.om[i] * O.om[i]) / 9.81; x *= k / l; z *= k / l;
    return [x, z, mod(-(x * origin.x + z * origin.z))];
  });
  // Mer du vent : 7 vagues courtes autour du vent
  O.wv = WIND_K.map((k, i) => {
    const a = wind.dir + WIND_A[i], A = 0.065 * 0.8 * Math.min(2.2, ws * 0.115) * swell * Math.pow(k / 0.48, -1.07);
    const dx = Math.sin(a), dz = Math.cos(a);
    return { dx, dz, k, A, om: Math.sqrt(9.81 * k), ph: mod(phase(i) + k * (dx * origin.x + dz * origin.z)) };
  });
  // Rides fines (seulement dans la lumière, pas dans le relief)
  let s = (0.052 + Math.min(0.17, ws * 0.009)) * 0.93 * (w.waves === false ? 0.35 : Math.min(1, 0.35 + swell)), k = 2.9;
  O.cap = CAP_A.map((da, i) => {
    const a = wind.dir + da, dx = Math.sin(a), dz = Math.cos(a), r = { dx, dz, k, s, om: Math.sqrt(9.81 * k + 0.000074 * k * k * k), ph: mod(phase(i + 20) + k * (dx * origin.x + dz * origin.z)) };
    k *= 1.6; s *= 0.74; return r;
  });
  O.wd = [Math.sin(wind.dir), Math.cos(wind.dir)];
  st.oc = O;
  u.ocSwell.value = swell; u.ocChop.value = chop; u.ocRun.value = O.run; u.ocWind.value.set(O.wd[0], O.wd[1], ws);
  u.ocAlong.value.set(T[0], T[1], O.al0); u.ocOrig.value.set(origin.x, origin.z);
  u.ocOm.value.set(...O.om); u.ocAmp.value.set(...O.a);
  u.ocFx.value.set(...O.far.map(v => v[0])); u.ocFz.value.set(...O.far.map(v => v[1])); u.ocFp.value.set(...O.far.map(v => v[2]));
  O.wv.forEach((v, i) => { u.ocW.value[i].set(v.dx, v.dz, v.k, v.A); u.ocWp.value[i].set(v.om, v.ph); });
  O.cap.forEach((v, i) => { u.ocC.value[i].set(v.dx, v.dz, v.k, v.s); u.ocCp.value[i].set(v.om, v.ph); });
}

// ---------------------------------------------------------------- Rivage : distance à la côte, calculée depuis le terrain
function edt1(f, n, out, v, z) {
  let k = 0; v[0] = 0; z[0] = -1e20; z[1] = 1e20;
  for (let q = 1; q < n; q++) {
    let s;
    do { const p = v[k]; s = ((f[q] + q * q) - (f[p] + p * p)) / (2 * q - 2 * p); } while (s <= z[k] && --k > -1);
    k++; v[k] = q; z[k] = s; z[k + 1] = 1e20;
  }
  k = 0;
  for (let q = 0; q < n; q++) { while (z[k + 1] < q) k++; const d = q - v[k]; out[q] = d * d + f[v[k]]; }
}
function edt(mask, n) {   // distance (en cases) à la case la plus proche où mask vaut 1
  const g = new Float64Array(n * n), f = new Float64Array(n), o = new Float64Array(n), v = new Int32Array(n), z = new Float64Array(n + 1);
  for (let i = 0; i < n * n; i++) g[i] = mask[i] ? 0 : 1e9;
  for (let x = 0; x < n; x++) { for (let y = 0; y < n; y++) f[y] = g[y * n + x]; edt1(f, n, o, v, z); for (let y = 0; y < n; y++) g[y * n + x] = o[y]; }
  for (let y = 0; y < n; y++) { for (let x = 0; x < n; x++) f[x] = g[y * n + x]; edt1(f, n, o, v, z); for (let x = 0; x < n; x++) g[y * n + x] = Math.sqrt(o[x]); }
  return g;
}
/** heights : hauteurs du terrain en mètres du monde ; renvoie { data (RGBA : hauteur locale, distance, pente de la distance), off }. */
export function shoreField(local, n, cell, baseY, scaleY, level, cosY = 1, sinY = 0) {
  const sea = new Uint8Array(n * n), land = new Uint8Array(n * n); let ns = 0;
  for (let i = 0; i < n * n; i++) { const w = baseY + local[i] * scaleY < level; sea[i] = w ? 1 : 0; land[i] = w ? 0 : 1; ns += sea[i]; }
  let s = new Float32Array(n * n), off = null;
  if (!ns) s.fill(-60); else if (ns === n * n) s.fill(200);
  else {
    const dl = edt(land, n), ds = edt(sea, n);
    for (let i = 0; i < n * n; i++) s[i] = (sea[i] ? dl[i] - 0.5 : 0.5 - ds[i]) * cell;
    for (let pass = 0; pass < 3; pass++) {   // adoucit les marches d'escalier du rivage
      const t = new Float32Array(n * n), r = 2;
      for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) { let a = 0; for (let d = -r; d <= r; d++) a += s[y * n + Math.max(0, Math.min(n - 1, x + d))]; t[y * n + x] = a / 5; }
      for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) { let a = 0; for (let d = -r; d <= r; d++) a += t[Math.max(0, Math.min(n - 1, y + d)) * n + x]; s[y * n + x] = a / 5; }
    }
  }
  const data = new Float32Array(n * n * 4); let mx = 0, mz = 0, c = 0;
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
    const i = y * n + x, x0 = Math.max(0, x - 1), x1 = Math.min(n - 1, x + 1), y0 = Math.max(0, y - 1), y1 = Math.min(n - 1, y + 1);
    const lx = (s[y * n + x1] - s[y * n + x0]) / ((x1 - x0) * cell), lz = (s[y1 * n + x] - s[y0 * n + x]) / ((y1 - y0) * cell);
    const gx = cosY * lx + sinY * lz, gz = -sinY * lx + cosY * lz;
    data[i * 4] = local[i]; data[i * 4 + 1] = s[i]; data[i * 4 + 2] = gx; data[i * 4 + 3] = gz;
    if (Math.abs(s[i]) < 15) { mx += gx; mz += gz; c++; }
  }
  const l = c ? Math.hypot(mx, mz) / c : 0;
  if (l > 0.25) off = [mx / c / l, mz / c / l];
  return { data, off };
}

// ---------------------------------------------------------------- Calcul sur le processeur (flottaison, caméra sous l'eau)
const fr = v => v - Math.floor(v), clamp = (v, a, b) => (v < a ? a : v > b ? b : v), mix = (a, b, t) => a + (b - a) * t;
const ss = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
function hash(x, y) {
  let a = fr(x * 0.1031), b = fr(y * 0.1031), c = fr(x * 0.1031);
  const d = a * (b + 33.33) + b * (c + 33.33) + c * (a + 33.33); a += d; b += d; c += d;
  return fr((a + b) * c);
}
function noise(x, y) {
  const i = Math.floor(x), j = Math.floor(y), f = x - i, g = y - j, u = f * f * f * (f * (f * 6 - 15) + 10), v = g * g * g * (g * (g * 6 - 15) + 10);
  return mix(mix(hash(i, j), hash(i + 1, j), u), mix(hash(i, j + 1), hash(i + 1, j + 1), u), v);
}
const _p = new THREE.Vector3();
function field(F, x, z, level) {
  if (!F || !F.on) return { bed: level - 100, s: 200 };
  _p.set(x, 0, z).applyMatrix4(F.inv);
  const n1 = F.n - 1, gx = (_p.x / F.size + 0.5) * n1, gz = (_p.z / F.size + 0.5) * n1, cx = clamp(gx, 0, n1 - 1e-3), cz = clamp(gz, 0, n1 - 1e-3);
  const i = Math.floor(cx), j = Math.floor(cz), fx = cx - i, fz = cz - j, D = F.data, at = (a, b, c) => D[((j + b) * F.n + i + a) * 4 + c];
  const A = at(0, 0, 0), B = at(1, 0, 0), C = at(0, 1, 0), E = at(1, 1, 0);
  const h = fx + fz <= 1 ? A + (B - A) * fx + (C - A) * fz : E + (C - E) * (1 - fx) + (B - E) * (1 - fz);
  let bed = F.y + h * F.sy, s = mix(mix(at(0, 0, 1), at(1, 0, 1), fx), mix(at(0, 1, 1), at(1, 1, 1), fx), fz);
  const out = Math.hypot(gx - cx, gz - cz) * F.size / n1;
  if (Math.abs(F.level - level) > 0.05) s = (level - bed) * 12;
  if (out > 0) { s = mix(s, 120, ss(0, 80, out)); bed = mix(bed, Math.min(bed, level - 30), ss(0, 30, out)); }
  return { bed, s };
}
/** Hauteur de la surface au point (x, z) du monde. fine = false : la houle seule. */
export function oceanHeight(st, x, z, level, fine = true) {
  const O = st.oc; if (!O) return level;
  const t = st.uniforms.ocT.value, { bed, s } = field(st.field, x, z, level), depth = level - bed;
  const xw = x + O.ox, zw = z + O.oz, along = O.T[0] * x + O.T[1] * z + O.al0;
  const sw = ss(6.2, -0.4, s), dd = Math.max(0.26, depth), shoal = clamp(Math.pow(6.2 / Math.max(0.55, dd), 0.25), 0.95, 1.52);
  const skew = clamp((0.24 + 0.5 * ss(12, 1.1, dd)) * O.chop, 0.15, 0.76), maxA = Math.max(0.022, Math.max(0, depth) * 0.58 + 0.045);
  const far = ss(22, 105, s), eik = (Math.sqrt(0.24 + 0.085 * Math.max(0, s)) - Math.sqrt(0.24)) * (2 / (Math.sqrt(9.81) * 0.085)) + Math.min(0, s) / Math.sqrt(0.24 * 9.81);
  const warp = (noise(xw * 0.022 + t * 0.03, zw * 0.022) - 0.5) * 1.45 * ss(2, 22, s), grp = 0.72 + 0.56 * noise(xw * 0.011 - t * 0.021, zw * 0.011 + t * 0.013);
  let y = 0;
  for (let m = 0; m < 4; m++) {
    const psi = mix(O.om[m] * eik + along * PEEL[m] + warp * (0.7 + 0.2 * m), -(x * O.far[m][0] + z * O.far[m][1]) + O.far[m][2] + warp, far);
    const phi = psi + O.om[m] * t + PH0[m], c = Math.cos(phi + skew * Math.cos(phi)), raw = O.a[m] * shoal * grp;
    y += Math.min(raw, maxA * (m ? 0.52 : 0.8)) * (c + 0.22 * skew * (2 * c * c - 1));
  }
  if (fine && depth > 0.08) {
    const deep = ss(0.08, 2.5, depth);
    for (const v of O.wv) { const ph = v.k * (v.dx * x + v.dz * z) + v.ph - v.om * t; y += v.A * deep * Math.cos(ph + 0.3 * O.chop * Math.cos(ph)); }
  }
  const offH = level + y * ss(-0.8, 1.8, depth);
  if (sw <= 0.001) return offH;
  return mix(offH, Math.max(offH, swash(O, xw, zw, along, t, level)), ss(5.5, 1.5, s));
}
function swash(O, xw, zw, u, t, level) {
  const p = (a, e) => Math.pow(Math.max(0, Math.sin(a + 0.5 * Math.cos(a))), e);
  const pulse = 0.54 * p(t * 0.76 - u * 0.055 + 0.4, 1.5) + 0.3 * p(t * 0.58 + u * 0.038 + 2.1, 1.6) + 0.16 * p(t * 1.03 - u * 0.082 + 4.3, 1.45);
  const jag = (noise(xw * 0.21, zw * 0.21) - 0.5) * 0.5 + (noise(xw * 0.83, zw * 0.83) - 0.5) * 0.22;
  return level - 0.03 + O.run * pulse * (1 + jag);
}

// ---------------------------------------------------------------- Code commun des shaders
export const GLSL_OCEAN = /* glsl */`
uniform float ocOn, ocT, ocTide, ocSwell, ocChop, ocRun, ocRain, ocTerOn;
uniform vec3 ocWind, ocAlong, ocLight, ocLDir, ocSig; uniform vec2 ocOrig; uniform vec4 ocOm, ocAmp, ocTerInfo, ocFx, ocFz, ocFp;
uniform vec4 ocW[${N_WIND}]; uniform vec2 ocWp[${N_WIND}]; uniform vec4 ocC[${N_CAP}]; uniform vec2 ocCp[${N_CAP}];
uniform highp sampler2D ocTer; uniform mat4 ocTerInv;
float ocH1(vec2 p) { vec3 q = fract(vec3(p.xyx) * 0.1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
float ocN(vec2 p) {
  vec2 i = floor(p), f = fract(p), u = f * f * f * (f * (f * 6.0 - 15.0) + 10.0);
  return mix(mix(ocH1(i), ocH1(i + vec2(1.0, 0.0)), u.x), mix(ocH1(i + vec2(0.0, 1.0)), ocH1(i + vec2(1.0, 1.0)), u.x), u.y);
}
float ocFbm(vec2 p) {
  float s = 0.0, a = 0.5; mat2 r = mat2(0.80, -0.60, 0.60, 0.80);
  for (int i = 0; i < 4; i++) { s += a * ocN(p); p = r * p * 2.02 + vec2(13.7, 29.3); a *= 0.5; }
  return s;
}
// Écume en dentelle : motif déformé, jamais répété
float ocFroth(vec2 p, float fin) {
  vec2 w = vec2(ocFbm(p * 0.85 + vec2(3.1, 7.4)), ocFbm(p * 0.85 + vec2(12.8, -4.9))) - 0.5, q = p + w * 1.35;
  float st = ocFbm(vec2(q.x * 1.6, q.y * 0.95)), wi = 1.0 - abs(ocN(q * 3.8) * 2.0 - 1.0);
  float mi = mix(0.62, ocN(q * 14.5) * 0.55 + ocN(q * 34.0) * 0.45, fin);
  return smoothstep(0.44, 0.78, st * 0.65 + wi * 0.35) * (0.55 + 0.45 * mi);
}
// Fond et rivage sous le point p : hauteur du sol (mêmes triangles que le terrain), distance à la côte et sa pente
float ocBed, ocS, ocEdge; vec2 ocG;
void ocField(vec2 p) {
  ocBed = ocTide - 100.0; ocS = 200.0; ocG = vec2(0.0); ocEdge = 1.0;
  if (ocTerOn < 0.5) return;
  vec2 l = (ocTerInv * vec4(p.x, 0.0, p.y, 1.0)).xz, g = (l / ocTerInfo.x + 0.5) * ocTerInfo.y, gc = clamp(g, vec2(0.0), vec2(ocTerInfo.y - 1e-3));
  float cell = ocTerInfo.x / ocTerInfo.y, dOut = length(g - gc) * cell;
  ivec2 i = ivec2(gc); vec2 f = gc - vec2(i);
  vec4 a = texelFetch(ocTer, i, 0), b = texelFetch(ocTer, i + ivec2(1, 0), 0), c = texelFetch(ocTer, i + ivec2(0, 1), 0), d = texelFetch(ocTer, i + ivec2(1, 1), 0);
  float h = f.x + f.y <= 1.0 ? a.x + (b.x - a.x) * f.x + (c.x - a.x) * f.y : d.x + (c.x - d.x) * (1.0 - f.x) + (b.x - d.x) * (1.0 - f.y);
  vec4 m = mix(mix(a, b, f.x), mix(c, d, f.x), f.y);
  ocBed = ocTerInfo.z + h * ocTerInfo.w; ocS = m.y; ocG = m.zw;
  if (ocTerOn > 1.5) { ocS = (ocTide - ocBed) * 12.0; ocG = vec2(0.0); }
  vec2 e = min(gc, ocTerInfo.y - gc) * cell;
  ocEdge = 1.0 - smoothstep(0.0, ocTerInfo.x * 0.14, min(e.x, e.y));
  if (dOut > 0.01) { ocEdge = 1.0; ocS = mix(ocS, 120.0, smoothstep(0.0, 80.0, dOut)); ocBed = mix(ocBed, min(ocBed, ocTide - 30.0), smoothstep(0.0, 30.0, dOut)); ocG *= 1.0 - smoothstep(0.0, 20.0, dOut); }
}
float ocAl(vec2 p) { return dot(p, ocAlong.xy) + ocAlong.z; }
// Nappe d'eau qui monte vite sur la plage et redescend lentement ; bord irrégulier
float ocPulse(float a, float e) { return pow(max(0.0, sin(a + 0.5 * cos(a))), e); }
float ocJag(vec2 p) { vec2 w = p + ocOrig; return 1.0 + (ocN(w * 0.21) - 0.5) * 0.5 + (ocN(w * 0.83) - 0.5) * 0.22; }
float ocSwash(float u, float t, float jag) {
  float pulse = 0.54 * ocPulse(t * 0.76 - u * 0.055 + 0.4, 1.5) + 0.30 * ocPulse(t * 0.58 + u * 0.038 + 2.1, 1.6) + 0.16 * ocPulse(t * 1.03 - u * 0.082 + 4.3, 1.45);
  return ocTide - 0.03 + ocRun * pulse * jag;
}
// Hauteur de l'eau au point p. fp : taille du pixel (ou de la maille) : une vague plus petite s'efface au lieu de scintiller
float ocBore, ocLace, ocThin, ocVar;
float ocWave(vec2 p, float s, float u, float bed, float fp) {
  ocBore = 0.0; ocLace = 0.0; ocThin = 0.0; ocVar = 0.0;
  float depth = ocTide - bed, dd = max(0.26, depth);
  float sw = smoothstep(6.2, -0.4, s);
  float shoal = clamp(pow(6.2 / max(0.55, dd), 0.25), 0.95, 1.52);
  float skew = clamp((0.24 + 0.50 * smoothstep(12.0, 1.1, dd)) * ocChop, 0.15, 0.76);
  float maxA = max(0.022, max(0.0, depth) * 0.58 + 0.045), sum = 0.0, far = smoothstep(22.0, 105.0, s);
  float eik = (sqrt(0.24 + 0.085 * max(0.0, s)) - sqrt(0.24)) * (2.0 / (3.1321 * 0.085)) + min(0.0, s) / sqrt(0.24 * 9.81);
  vec2 w = p + ocOrig;
  float warp = (ocN(w * 0.022 + vec2(ocT * 0.03, 0.0)) - 0.5) * 1.45 * smoothstep(2.0, 22.0, s);
  float grp = 0.72 + 0.56 * ocN(w * 0.011 + vec2(-ocT * 0.021, ocT * 0.013));   // les vagues arrivent par séries
  // Quatre trains de houle calculés ensemble
  vec4 phi = mix(ocOm * eik + u * vec4(-0.055, 0.072, 0.038, -0.095) + warp * vec4(0.7, 0.9, 1.1, 1.3), -(p.x * ocFx + p.y * ocFz) + ocFp + warp, far) + ocOm * ocT + vec4(0.4, 2.3, 4.1, 1.2);
  vec4 tp = phi + skew * cos(phi), c4 = cos(tp), s4 = sin(tp), raw = ocAmp * (shoal * grp), A4 = min(raw, maxA * vec4(0.80, 0.52, 0.52, 0.52));
  vec4 vis4 = smoothstep(vec4(fp * 1.7), vec4(fp * 4.6), 61.6 / (ocOm * ocOm)), cp = max(c4, 0.0);
  sum = dot(A4 * vis4, c4 + 0.22 * skew * (2.0 * c4 * c4 - 1.0));
  if (depth > -0.10) {
    vec4 ex = max(raw - A4, 0.0) / max(raw, vec4(0.04)); ex *= step(0.02, ex);
    ocBore = dot(ex * pow(clamp(-s4, 0.0, 1.0), vec4(1.3)) * smoothstep(0.02, 0.72, c4), vec4(1.15, 0.65, 0.65, 0.65));   // rouleau blanc sur la face raide
    ocLace = dot(ex, smoothstep(0.28, 0.94, c4)) * smoothstep(18.0, 0.5, s) * 0.36;                                     // écume qui traîne derrière
  }
  ocThin = dot(cp * sqrt(cp), A4) * (1.1 + skew);
  if (depth > 0.08) {
    float deep = smoothstep(0.08, 2.5, depth), gale = smoothstep(8.5, 25.0, ocWind.z);
    for (int i = 0; i < ${N_WIND}; i++) {
      float lam = 6.2832 / ocW[i].z, vis = smoothstep(fp * 1.7, fp * 4.6, lam), A = ocW[i].w * deep;
      ocVar += (1.0 - vis * vis) * A * A * ocW[i].z * ocW[i].z * 0.5;
      if (vis < 0.002) continue;
      float ph = ocW[i].z * dot(ocW[i].xy, p) + ocWp[i].y - ocWp[i].x * ocT, c = cos(ph + 0.30 * ocChop * cos(ph));
      sum += A * vis * c; ocThin += max(0.0, c) * A * 1.15;
      if (gale > 0.0 && i < 3) ocBore += gale * smoothstep(0.72, 0.99, c) * smoothstep(4.0, 16.0, s) * 0.5 * smoothstep(0.52, 0.74, ocN(w * 0.045 + vec2(ocT * 0.05, float(i) * 7.0)));
    }
  }
  float offH = ocTide + sum * smoothstep(-0.8, 1.8, depth), y = offH;
  if (sw > 0.001) y = mix(offH, max(offH, ocSwash(u, ocT, ocJag(p))), smoothstep(5.5, 1.5, s));
  ocBore = clamp(ocBore, 0.0, 1.2); ocLace = clamp(ocLace, 0.0, 1.0);
  return y;
}
// Lumière concentrée par les vagues sur le fond : un filet clair qui se déforme sans cesse (deux échelles, aucun motif répété visible)
float ocCausL(vec2 uv, float t) {
  vec2 p = mod(uv * 6.28319, 6.28319) - 250.0, i = p; float c = 1.0;
  for (int n = 0; n < 4; n++) {
    float tt = t * (1.0 - 3.5 / float(n + 1));
    i = p + vec2(cos(tt - i.x) + sin(tt + i.y), sin(tt - i.y) + cos(tt + i.x));
    c += 1.0 / length(vec2(p.x / (sin(i.x + tt) / 0.005), p.y / (cos(i.y + tt) / 0.005)));
  }
  return pow(abs(1.17 - pow(c / 4.0, 1.4)), 8.0);
}
vec3 ocCaustics(vec3 b, float waterY, float px) {
  float d = max(0.0, waterY - b.y);
  if (d <= 0.05) return vec3(0.0);
  vec3 r = refract(-ocLDir, vec3(0.0, 1.0, 0.0), 0.75);
  vec2 p = b.xz + ocOrig - r.xz * (d / min(-0.22, r.y)), o = normalize(r.xz + vec2(1e-4)) * min(0.05, 0.012 * d);
  p += (vec2(ocN(p * 0.35 + ocT * 0.07), ocN(p * 0.35 + 9.0 - ocT * 0.08)) - 0.5) * 0.9;
  float t = ocT * 0.55, net = 1.0 - smoothstep(0.03, 0.14, px), v = 1.0 - smoothstep(0.5, 2.5, d) * 0.3;
  vec2 q = mat2(0.8, -0.6, 0.6, 0.8) * p;
  vec3 c = vec3(min(ocCausL((p - o) / 2.3, t), ocCausL((q - o) / 3.1, t + 3.0)), 0.0, min(ocCausL((p + o) / 2.3, t), ocCausL((q + o) / 3.1, t + 3.0)));
  c.g = (c.r + c.b) * 0.5;
  return mix(vec3(0.12), min(c, 2.5) * v, net) * exp(-d * 0.14) * smoothstep(0.05, 0.7, d) * 1.5;
}`;

// ---------------------------------------------------------------- Ronds, sillages et gouttes : simulation de surface sur la carte graphique
const SIM = 512, SIM_SIZE = 68, TEXEL = SIM_SIZE / SIM, N_IMP = 8;
export const SIMU = { ocSim: { value: null }, ocSimC: { value: new THREE.Vector3(0, 0, 0) } };
export const GLSL_SIM = /* glsl */`
uniform sampler2D ocSim; uniform vec3 ocSimC;
// Lecture lissée (B-spline) : aucun carreau visible
vec4 ocSimAt(vec2 p) {
  if (ocSimC.z < 0.5) return vec4(0.0);
  vec2 uv = (p - ocSimC.xy) / ${SIM_SIZE.toFixed(1)} + 0.5, e = min(uv, 1.0 - uv);
  float mask = smoothstep(0.015, 0.09, min(e.x, e.y));
  if (mask <= 0.0001) return vec4(0.0);
  vec2 tc = uv * ${SIM}.0 - 0.5, b = floor(tc), f = tc - b, f2 = f * f, f3 = f2 * f, o = 1.0 - f;
  vec2 w0 = o * o * o / 6.0, w1 = (3.0 * f3 - 6.0 * f2 + 4.0) / 6.0, w3 = f3 / 6.0, w2 = 1.0 - w0 - w1 - w3, g0 = w0 + w1, g1 = w2 + w3;
  vec2 h0 = (b - 0.5 + w1 / max(g0, vec2(1e-5))) / ${SIM}.0, h1 = (b + 1.5 + w3 / max(g1, vec2(1e-5))) / ${SIM}.0;
  vec4 r0 = mix(textureLod(ocSim, vec2(h1.x, h0.y), 0.0), textureLod(ocSim, h0, 0.0), g0.x), r1 = mix(textureLod(ocSim, h1, 0.0), textureLod(ocSim, vec2(h0.x, h1.y), 0.0), g0.x);
  return mix(r1, r0, g0.y) * mask;
}`;
/** Pousse la surface au point (x, z) : sillage d'un objet qui avance, ou impact (drop). */
export function disturb(world, x, z, radius = 0.6, strength = 0.2, drop = false, x0 = x, z0 = z) {
  const S = world.sim || (world.sim = { imp: [], until: 0 });
  if (S.imp.length < 48) S.imp.push({ x, z, x0, z0, r: Math.max(0.3, Math.min(4, radius)), s: Math.max(-1, Math.min(1, strength)), drop });
  S.until = (world.waterTime || 0) + 12;
}
export function updateSim(world, renderer, camera, dt) {
  const S = world.sim;
  if (!S || !renderer || !camera || (renderer.xr && renderer.xr.isPresenting) || (world.waterTime || 0) > S.until) { SIMU.ocSimC.value.z = 0; if (S) S.cold = true; return; }
  if (!S.mat) {
    const rt = () => new THREE.WebGLRenderTarget(SIM, SIM, { type: THREE.HalfFloatType, depthBuffer: false, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter });
    S.a = rt(); S.b = rt(); S.c = new THREE.Vector2(); S.acc = 0; S.cold = true;
    S.mat = new THREE.ShaderMaterial({
      depthTest: false, depthWrite: false, toneMapped: false,
      uniforms: { uPrev: { value: null }, uShift: { value: new THREE.Vector2() }, uC: { value: S.c }, uSeg: { value: Array.from({ length: N_IMP }, () => new THREE.Vector4()) }, uPar: { value: Array.from({ length: N_IMP }, () => new THREE.Vector4()) } },
      vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }',
      fragmentShader: `uniform sampler2D uPrev; uniform vec2 uShift, uC; uniform vec4 uSeg[${N_IMP}], uPar[${N_IMP}]; varying vec2 vUv;
        vec4 at(ivec2 c) { ivec2 s = c + ivec2(uShift); if (s.x < 1 || s.y < 1 || s.x >= ${SIM - 1} || s.y >= ${SIM - 1}) return vec4(0.0); return texelFetch(uPrev, s, 0); }
        void main() {
          ivec2 c = ivec2(gl_FragCoord.xy); vec4 C = at(c);
          float n = 0.20 * (at(c + ivec2(0, 1)).r + at(c - ivec2(0, 1)).r + at(c + ivec2(1, 0)).r + at(c - ivec2(1, 0)).r)
            + 0.05 * (at(c + ivec2(1, 1)).r + at(c + ivec2(-1, 1)).r + at(c + ivec2(1, -1)).r + at(c - ivec2(1, 1)).r);
          float h = mix(C.r, n, 0.035), v = C.g, b = C.b * 0.985; vec2 p = uC + (vUv - 0.5) * ${SIM_SIZE.toFixed(1)};
          for (int i = 0; i < ${N_IMP}; i++) {
            if (uPar[i].w < 0.5) continue;
            vec2 a = uSeg[i].xy, ba = uSeg[i].zw - a, pa = p - a; float d = length(pa - ba * clamp(dot(pa, ba) / max(dot(ba, ba), 1e-5), 0.0, 1.0)), r = uPar[i].x;
            if (d > r * 2.6) continue;
            float g = exp(-d * d / (r * r * 0.55));
            v += uPar[i].z > 0.5 ? (1.0 - 1.5 * d * d / (r * r)) * g * uPar[i].y : -g * uPar[i].y;
            b = min(1.5, b + g * abs(uPar[i].y) * 1.4);
          }
          v = (v + 0.23 * (n - C.r)) * 0.987; h = (h + v) * 0.9965;
          vec2 e = min(vUv, 1.0 - vUv); float k = smoothstep(0.005, 0.065, min(e.x, e.y));
          gl_FragColor = vec4(clamp(h, -1.2, 1.2) * k, clamp(v, -1.0, 1.0) * k, b * k, 1.0);
        }`
    });
    S.scene = new THREE.Scene(); const q = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), S.mat); q.frustumCulled = false; S.scene.add(q);
    S.cam = new THREE.Camera();
  }
  const P = camera.getWorldPosition(new THREE.Vector3()), D = camera.getWorldDirection(new THREE.Vector3());
  const cx = Math.round((P.x + D.x * 14) / TEXEL) * TEXEL, cz = Math.round((P.z + D.z * 14) / TEXEL) * TEXEL;
  const prev = renderer.getRenderTarget(), auto = renderer.autoClear, u = S.mat.uniforms;
  renderer.autoClear = false;
  if (S.cold) { S.cold = false; S.c.set(cx, cz); const col = new THREE.Color(), al = renderer.getClearAlpha(); renderer.getClearColor(col); renderer.setClearColor(0, 0); for (const t of [S.a, S.b]) { renderer.setRenderTarget(t); renderer.clear(true, false, false); } renderer.setClearColor(col, al); }
  S.acc = Math.min(S.acc + dt * 120, 5);   // 120 pas par seconde, quelle que soit la fréquence d'affichage
  let first = true;
  while (S.acc >= 1) {
    S.acc -= 1;
    u.uShift.value.set(first ? Math.round((cx - S.c.x) / TEXEL) : 0, first ? Math.round((cz - S.c.y) / TEXEL) : 0);
    if (first) S.c.set(cx, cz);
    first = false;
    for (let i = 0; i < N_IMP; i++) { const m = S.imp.shift(); if (m) { u.uSeg.value[i].set(m.x0, m.z0, m.x, m.z); u.uPar.value[i].set(m.r, m.s, m.drop ? 1 : 0, 1); } else u.uPar.value[i].w = 0; }
    u.uPrev.value = S.a.texture; renderer.setRenderTarget(S.b); renderer.render(S.scene, S.cam);
    const t = S.a; S.a = S.b; S.b = t;
  }
  renderer.setRenderTarget(prev); renderer.autoClear = auto;
  SIMU.ocSim.value = S.a.texture; SIMU.ocSimC.value.set(S.c.x, S.c.y, 1);
}
