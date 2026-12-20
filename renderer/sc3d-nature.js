// Nature réaliste de MaxyEngine : ciel physique (soleil, lune, étoiles, nuages), cycle jour/nuit, météo,
// et océan côtier (sc3d-ocean.js) qui fait flotter les objets et réagit aux impacts.
// Utilisé par l'éditeur (vue Scène) et par le moteur de jeu, pour que les deux montrent exactement la même chose.
import * as THREE from 'three';
import { Sky } from 'three/addons/objects/Sky.js';
import { oceanUniforms, oceanSetup, oceanHeight, shoreField, disturb, updateSim, SIMU, GLSL_OCEAN, GLSL_SIM, N_CAP } from './sc3d-ocean.js';
import { Lensflare, LensflareElement } from 'three/addons/objects/Lensflare.js';

export { disturb };
export const WEATHER_NAMES = { clair: 'Ciel clair', nuageux: 'Nuageux', pluie: 'Pluie', orage: 'Orage', brouillard: 'Brouillard', neige: 'Neige' };
// Réglages de chaque météo : trouble de l'air, couverture nuageuse, lumière, force des vagues, brouillard, précipitations
const WEATHER = {
  clair: { turbidity: 3.2, rayleigh: 2.1, clouds: 0.18, light: 1, waves: 1, fogNear: 800, fogFar: 24000, rain: 0, snow: 0, wind: 1 },
  nuageux: { turbidity: 7, rayleigh: 2, clouds: 0.62, light: 0.62, waves: 1.35, fogNear: 500, fogFar: 13000, rain: 0, snow: 0, wind: 1.3 },
  pluie: { turbidity: 12, rayleigh: 2.6, clouds: 0.9, light: 0.46, waves: 1.7, fogNear: 60, fogFar: 520, rain: 1, snow: 0, wind: 1.8 },
  orage: { turbidity: 18, rayleigh: 3.2, clouds: 1, light: 0.36, waves: 2.6, fogNear: 40, fogFar: 330, rain: 1.6, snow: 0, wind: 2.8 },
  brouillard: { turbidity: 10, rayleigh: 2, clouds: 0.5, light: 0.55, waves: 0.8, fogNear: 6, fogFar: 110, rain: 0, snow: 0, wind: 0.35 },
  neige: { turbidity: 9, rayleigh: 2, clouds: 0.85, light: 0.55, waves: 0.85, fogNear: 50, fogFar: 450, rain: 0, snow: 1, wind: 1.1 }
};

export function defaultNature() {
  return { realistic: false, time: 17.2, daySpeed: 0, weather: 'clair', azimuth: 200, clouds: true, stars: true, moon: true, wind: 7, windDir: 220, moonPhase: 0.42, cloudBase: 380, volumetric: true };
}
export function defaultWater() {
  return {
    size: 300, detail: 'ultra', waves: true, height: 1.2, length: 36, speed: 1, direction: 0, choppiness: 0.55,
    deep: '#06324f', shallow: '#1b8a8f', foam: true, opacity: 0.95, floating: true, splashes: true, startSplash: true, reactive: true, horizon: true, reflections: true
  };
}

/**
 * Maillage de l'eau : une grille en cercles autour de la caméra, très fine tout près (10 cm)
 * et de plus en plus large au loin. Les petites vagues sont donc du vrai relief en 3D là où on les voit.
 */
const GRIDS = {};
function polarGrid(seg) {
  if (GRIDS[seg]) return GRIDS[seg];
  const g = 1 + (2 * Math.PI) / seg, R = 150000;   // jusqu'à l'horizon, même vu d'avion
  const radii = [0];
  for (let r = 0.1; r < R; r *= g) radii.push(r);
  radii.push(R);
  const nR = radii.length, pos = new Float32Array((1 + (nR - 1) * seg) * 3);
  let k = 3;
  for (let i = 1; i < nR; i++) for (let j = 0; j < seg; j++) {
    const a = (j / seg) * Math.PI * 2;
    pos[k++] = Math.cos(a) * radii[i]; pos[k++] = 0; pos[k++] = Math.sin(a) * radii[i];
  }
  const idx = new Uint32Array(seg * 3 + (nR - 2) * seg * 6);
  let n = 0;
  for (let j = 0; j < seg; j++) { idx[n++] = 0; idx[n++] = 1 + ((j + 1) % seg); idx[n++] = 1 + j; }
  for (let i = 1; i < nR - 1; i++) {
    const a0 = 1 + (i - 1) * seg, a1 = 1 + i * seg;
    for (let j = 0; j < seg; j++) {
      const j1 = (j + 1) % seg;
      idx[n++] = a0 + j; idx[n++] = a0 + j1; idx[n++] = a1 + j;
      idx[n++] = a0 + j1; idx[n++] = a1 + j1; idx[n++] = a1 + j;
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  const nor = new Float32Array(pos.length); for (let i = 1; i < nor.length; i += 3) nor[i] = 1;
  geo.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
  geo.setIndex(new THREE.BufferAttribute(idx, 1));
  return (GRIDS[seg] = geo);
}
const SEGMENTS = { bas: 160, moyen: 256, eleve: 384, ultra: 560 };

/** Détail de la surface : un relevé de mer (spectre de vagues de vent) calculé une fois, qui se répète sans couture. */
let DETAIL = null;
function detailTexture() {
  if (DETAIL) return DETAIL;
  const S = 256, sx = new Float32Array(S * S), sz = new Float32Array(S * S), COS = new Float32Array(S);
  for (let i = 0; i < S; i++) COS[i] = Math.cos((i / S) * Math.PI * 2);
  const rnd = rand(91), gauss = () => Math.sqrt(-2 * Math.log(rnd() + 1e-9)) * Math.cos(2 * Math.PI * rnd());
  for (let m = -12; m <= 12; m++) for (let n = 0; n <= 12; n++) {
    if (n === 0 && m <= 0) continue;
    const kl = Math.hypot(m, n), along = n / kl;
    const P = (Math.exp(-1 / (kl * 0.32) ** 2) / kl ** 3.6) * (0.2 + along * along);
    const amp = Math.sqrt(P) * gauss(), ph = Math.floor(rnd() * S), am = amp * m, an = amp * n;
    for (let y = 0; y < S; y++) {
      const b = n * y + ph, row = y * S;
      for (let x = 0; x < S; x++) { const c = COS[(m * x + b) & (S - 1)]; sx[row + x] += am * c; sz[row + x] += an * c; }
    }
  }
  let e = 0; for (let i = 0; i < sx.length; i++) e += sx[i] * sx[i] + sz[i] * sz[i];
  const scale = 0.12 / Math.sqrt(e / sx.length / 2), data = new Uint8Array(S * S * 4);
  for (let i = 0; i < sx.length; i++) {
    data[i * 4] = Math.max(0, Math.min(255, 128 + sx[i] * scale * 255));
    data[i * 4 + 1] = Math.max(0, Math.min(255, 128 + sz[i] * scale * 255));
    data[i * 4 + 2] = 128; data[i * 4 + 3] = 255;
  }
  const t = new THREE.DataTexture(data, S, S, THREE.RGBAFormat, THREE.UnsignedByteType);
  t.wrapS = t.wrapT = THREE.RepeatWrapping; t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter;
  t.generateMipmaps = true; t.anisotropy = 8; t.needsUpdate = true;
  return (DETAIL = t);
}

const _vp = new THREE.Vector4(), _cc = new THREE.Color(), _lvl = new THREE.Vector3(), _lv2 = new THREE.Vector3();
const _shC = new THREE.Vector3(), _shF = new THREE.Vector3();
const _o = new THREE.Vector3(), _c = new THREE.Vector3(), _v = new THREE.Vector3(), _t = new THREE.Vector3(), _look = new THREE.Vector3();
const _n = new THREE.Vector3(0, 1, 0), _rot = new THREE.Matrix4(), _plane = new THREE.Plane(), _clip = new THREE.Vector4(), _q = new THREE.Vector4(), _size = new THREE.Vector2();

/** Le maillage d'un plan d'eau (objet « water »). */
const _defDeep = new THREE.Color('#06324f'), _defShal = new THREE.Color('#1b8a8f');
export function buildWater(def) {
  const w = (def.water = Object.assign(defaultWater(), def.water || {}));
  const size = Math.max(10, Math.min(2000, +w.size || 300));
  const geo = polarGrid(SEGMENTS.ultra);   // une seule qualité : Realistic Water
  // Couleurs choisies : teintes par rapport à l'eau de mer naturelle
  const tint = (hex, ref) => { const c = new THREE.Color(hex || '#1b8a8f'); return new THREE.Vector3(...['r', 'g', 'b'].map(k => Math.max(0.3, Math.min(3, (c[k] + 0.02) / (ref[k] + 0.02))))); };
  const op = Math.max(0.3, Math.min(1, +w.opacity || 0.95));
  const uniforms = {
    ...oceanUniforms(), ...SIMU, ...CSH,
    uGridOff: { value: new THREE.Vector2() },
    uHalf: { value: w.horizon ? 0 : size / 2 },
    uTrail: { value: Array.from({ length: 24 }, () => new THREE.Vector4(0, 0, -99, 0)) },
    uDetail: { value: detailTexture() }, uDetO: { value: new THREE.Vector4() },
    uRefl: { value: null }, uReflD: { value: null }, uReflInv: { value: new THREE.Matrix4() }, uReflMat: { value: new THREE.Matrix4() }, uReflOn: { value: 0 },
    uRefr: { value: null }, uRefrD: { value: null }, uRefrOn: { value: 0 }, uPV: { value: new THREE.Matrix4() }, uPVi: { value: new THREE.Matrix4() },
    uTintD: { value: tint(w.deep, _defDeep) }, uTintS: { value: tint(w.shallow, _defShal) },
    uFoam: { value: w.foam === false ? 0 : 1 }, ocGris: { value: 0 }
  };
  uniforms.ocSig.value.multiplyScalar(op > 0.95 ? 1 + (op - 0.95) * 6 : Math.pow(op / 0.95, 2.5));
  const mat = new THREE.MeshPhysicalMaterial({ color: 0xffffff, roughness: 0.05, metalness: 0, ior: 1.333, envMapIntensity: 1, transparent: true, side: THREE.DoubleSide });
  mat.onBeforeCompile = sh => {
    Object.assign(sh.uniforms, uniforms);
    sh.vertexShader = GLSL_OCEAN + GLSL_SIM + `
uniform vec2 uGridOff; varying vec3 vWorldWater; varying vec2 vLocalW;
` + sh.vertexShader
      .replace('#include <beginnormal_vertex>', 'vec3 objectNormal = vec3(0.0, 1.0, 0.0);')
      .replace('#include <begin_vertex>', `vec3 gp = position; gp.xz += uGridOff; vLocalW = gp.xz;
  vec3 wp0 = (modelMatrix * vec4(gp, 1.0)).xyz; float rw = distance(cameraPosition.xz, wp0.xz), hw = ocTide;
  if (rw < 6000.0) {
    ocField(wp0.xz);
    hw = ocWave(wp0.xz, ocS, ocAl(wp0.xz), ocBed, 0.0112 * max(1.0, rw));
    if (rw < 60.0) hw += ocSimAt(wp0.xz).r * 0.26 * smoothstep(-0.02, 0.18, hw - ocBed);
  }
  vec3 transformed = gp; transformed.y += hw - wp0.y; vWorldWater = vec3(wp0.x, hw, wp0.z);`);
    sh.fragmentShader = 'precision highp sampler3D;\n' + GLSL_OCEAN + GLSL_SIM + `
varying vec3 vWorldWater; varying vec2 vLocalW;
uniform vec4 uTrail[24], uDetO; uniform float ocGris, uHalf, uFoam, uReflOn, uRefrOn; uniform vec3 uTintD, uTintS;
uniform sampler2D uDetail, uRefl, uRefr; uniform highp sampler2D uRefrD, uReflD; uniform mat4 uReflInv, uReflMat, uPV, uPVi;
uniform sampler3D uCsNoise; uniform float uCsOn, uCsCover, uCsBase; uniform vec3 uCsSun, uCsShift;
// Ombre des nuages en volume : le point de la couche de nuages au-dessus, dans la direction du soleil
float ombreNuage(vec3 w) {
  if (uCsOn < 0.5) return 1.0;
  vec3 p = w + uCsSun * ((uCsBase - w.y) / max(uCsSun.y, 0.12));
  vec2 q = p.xz + uCsShift.xz;
  float wm = clamp((texture(uCsNoise, vec3(q / 2500.0, 0.37)).r - 0.5) / 0.34, 0.0, 1.0) * 0.75 + clamp((texture(uCsNoise, vec3(q / 900.0, 0.71)).r - 0.5) / 0.34, 0.0, 1.0) * 0.25;
  return 1.0 - 0.62 * smoothstep(1.0 - uCsCover + 0.05, 1.0 - uCsCover + 0.3, wm);
}
// Gouttes de pluie : un cercle qui s'ouvre dans chaque case, à un moment au hasard
vec2 mxRain(vec2 p, float t) {
  vec2 s = vec2(0.0);
  for (int l = 0; l < 2; l++) {
    vec2 q = p * (3.4 + float(l) * 2.3) + float(l) * 7.3, i = floor(q), f = fract(q) - 0.5;
    float ph = fract(t * 0.85 + ocH1(i));
    vec2 c = f - (vec2(ocH1(i + 3.1), ocH1(i + 5.7)) - 0.5) * 0.5;
    float d = length(c);
    s += c / (d + 1e-3) * exp(-pow((d - ph * 0.45) * 26.0, 2.0)) * (1.0 - ph) * 1.1;
  }
  return s;
}
// Monde derrière la surface (image de la scène sans l'eau, avec sa profondeur)
vec2 mxUv(vec3 p) { vec4 c = uPV * vec4(p, 1.0); return c.xy / max(c.w, 1e-4) * 0.5 + 0.5; }
vec4 mxFond(vec2 uv) { float z = texture2D(uRefrD, uv).r; vec4 p = uPVi * vec4(uv * 2.0 - 1.0, z * 2.0 - 1.0, 1.0); return vec4(p.xyz / p.w, z < 0.9999999 ? 1.0 : 0.0); }
vec2 mxMir(vec3 p) { vec4 c = uReflMat * vec4(p, 1.0); return c.xy / max(c.w, 1e-3); }
float mxMirD(vec2 uv, vec3 P, vec3 R) { uv = clamp(uv, 0.002, 0.998); float z = texture2D(uReflD, uv).r; if (z > 0.99999) return 60.0; vec4 q = uReflInv * vec4(uv * 2.0 - 1.0, z * 2.0 - 1.0, 1.0); vec3 d = q.xyz / q.w - P; return length(d) * sign(dot(d.xz, R.xz) + 0.35); }
float mxGgx(vec3 N, vec3 V, vec3 L, float a) {
  vec3 H = normalize(V + L); float nh = max(0.0, dot(N, H)), nv = max(1e-4, dot(N, V)), nl = max(0.0, dot(N, L));
  if (nl <= 0.0) return 0.0;
  float a2 = a * a, d = nh * nh * (a2 - 1.0) + 1.0, k = (a + 1.0) * (a + 1.0) * 0.125;
  return min(45.0, a2 / max(1e-6, 3.14159265 * d * d) * (nv / (nv * (1.0 - k) + k)) * (nl / (nl * (1.0 - k) + k)) / (4.0 * nv));
}
vec3 mxN; float mxVd, mxRough, mxDep, mxPx, mxPxB, mxOmbre, mxSimB;
// Normale de la surface : vraies vagues + rides fines, filtrées selon la taille du pixel (aucun scintillement)
void mxSurface() {
  vec3 P = vWorldWater; mxVd = distance(P, cameraPosition);
  ocField(P.xz);
  float al = ocAl(P.xz), s = ocS, bed = ocBed; vec2 g = ocG;
  vec2 fw = fwidth(P.xz); mxPx = max(length(fw), 1e-4); mxPxB = max(min(length(dFdx(P)), length(dFdy(P))), 1e-4);
  float e = clamp(mxPx * 0.85, 0.035, 1.25);
  float hX = ocWave(P.xz + vec2(e, 0.0), s + e * g.x, al + e * ocAlong.x, bed, mxPx), hZ = ocWave(P.xz + vec2(0.0, e), s + e * g.y, al + e * ocAlong.y, bed, mxPx);
  float h0 = ocWave(P.xz, s, al, bed, mxPx);   // en dernier : garde l'écume du point lui-même
  vec2 sl = vec2(hX - h0, hZ - h0) / e; float var = ocVar;
  if (ocSimC.z > 0.5 && distance(cameraPosition.xz, P.xz) < 60.0) {
    vec4 q = ocSimAt(P.xz); float k = 0.26 * smoothstep(-0.02, 0.18, P.y - bed);
    sl += vec2(ocSimAt(P.xz + vec2(0.14, 0.0)).r - q.r, ocSimAt(P.xz + vec2(0.0, 0.14)).r - q.r) / 0.14 * k; mxSimB = q.b;
  }
  float dep = max(0.0, ocTide - bed), calm = smoothstep(0.02, 0.45, dep), wz = ocWind.z;
  vec2 w = P.xz + ocOrig, gu = w * 0.032 - ocWind.xy * (ocT * (0.08 + wz * 0.015));
  float gust = smoothstep(0.24, 0.76, ocN(gu) * 0.65 + ocN(gu * 2.3) * 0.35), amp = (0.52 + 0.68 * gust) * calm;
  vec2 rP = P.xz + (vec2(ocN(w * 0.31 + ocT * 0.05), ocN(w * 0.31 + 5.7 - ocT * 0.04)) - 0.5) * 1.5 + (vec2(ocN(w * 1.1 - ocT * 0.1), ocN(w * 1.1 + 3.3)) - 0.5) * 0.45;
  for (int i = 0; i < ${N_CAP}; i++) {
    float lam = 6.2832 / ocC[i].z, vis = smoothstep(mxPx * 1.7, mxPx * 4.6, lam), A = ocC[i].w * amp * 0.72;
    if (vis > 0.002) { float ph = ocC[i].z * dot(ocC[i].xy, rP) + ocCp[i].y - ocT * ocCp[i].x; sl += ocC[i].xy * ((sin(ph) + 0.28 * ocChop * sin(2.0 * ph)) * A * vis); }
    var += (1.0 - vis * vis) * A * A * 0.55;
  }
  // Relevé de mer (irrégulier) : casse la régularité des sinus, du premier plan jusqu'à l'horizon
  float ka = 1.0 - smoothstep(0.05, 0.2, mxPx), kb = 1.0 - smoothstep(0.2, 0.8, mxPx), kc = 1.0 - smoothstep(1.2, 5.0, mxPx), kw = 0.35 + 0.65 * min(1.6, wz / 6.0);
  vec2 q2 = mat2(0.8, -0.6, 0.6, 0.8) * P.xz;
  vec2 da = texture2D(uDetail, P.xz / 7.3 + uDetO.xy + vec2(ocT * 0.021, ocT * 0.013)).rg - 0.5, db = texture2D(uDetail, q2 / 27.0 - vec2(ocT * 0.011, -ocT * 0.017)).rg - 0.5, dc = texture2D(uDetail, q2.yx / 171.0 + vec2(ocT * 0.003, -ocT * 0.002)).rg - 0.5;
  sl += (da * 0.50 * ka + db * 0.42 * kb + dc * 0.34 * kc * smoothstep(40.0, 300.0, mxVd)) * kw * calm * (0.6 + 0.55 * gust);
  var += ((1.0 - ka) * 0.0028 + (1.0 - kb) * 0.0020 + (1.0 - kc) * 0.0012) * kw * kw * calm;
  if (ocRain > 0.0) { sl += mxRain(w, ocT) * ocRain * exp(-mxVd / 45.0) * (1.0 - smoothstep(0.01, 0.035, mxPx)) * 0.32; var += ocRain * 0.0012; }
  float br = 0.018 + ocRain * 0.018 + (1.0 - calm) * 0.008;
  mxRough = clamp(sqrt(br * br + var), 0.016, 0.36); 
  vec2 vh = cameraPosition.xz - P.xz; float loin = smoothstep(15.0, 220.0, mxVd), graz = 1.0 - smoothstep(0.1, 0.6, (cameraPosition.y - P.y) / mxVd);
  sl -= normalize(vh + 1e-5) * sqrt(max(var, (0.003 + 0.0045 * min(wz, 20.0)) * loin * calm)) * 0.95 * graz;   // au loin, on ne voit que les faces tournées vers nous
  mxN = normalize(vec3(-sl.x, 1.0, -sl.y)); mxDep = P.y - bed;
}
` + sh.fragmentShader
      // reflet du ciel : une face qui renverrait vers le bas prend le ciel juste au-dessus de l'horizon (pas de taches grises)
      .replace('#include <envmap_physical_pars_fragment>', THREE.ShaderChunk.envmap_physical_pars_fragment.replace('reflectVec = inverseTransformDirection( reflectVec, viewMatrix );', 'reflectVec = inverseTransformDirection( reflectVec, viewMatrix ); reflectVec.y = abs( reflectVec.y ) * 0.2 + max( 0.0025, reflectVec.y ) * 0.8; reflectVec = normalize( reflectVec );'))
      .replace('#include <clipping_planes_fragment>', `if (uHalf > 0.0 && (abs(vLocalW.x) > uHalf || abs(vLocalW.y) > uHalf)) discard;
#include <clipping_planes_fragment>`)
      .replace('#include <roughnessmap_fragment>', `#include <roughnessmap_fragment>
  mxSimB = 0.0; mxSurface(); mxOmbre = ombreNuage(vWorldWater);
  vec3 mxV = normalize(cameraPosition - vWorldWater);
  { float f = gl_FrontFacing ? 1.0 : -1.0, nv = dot(mxN * f, mxV); if (nv < 0.015) mxN = normalize(mxN + f * mxV * (0.02 - nv)); }
  roughnessFactor = clamp(sqrt(mxRough), 0.05, 1.0);`)
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
  normal = normalize((viewMatrix * vec4(mxN, 0.0)).xyz) * (gl_FrontFacing ? 1.0 : -1.0);`)
      .replace('#include <lights_fragment_maps>', `#include <lights_fragment_maps>
  vec3 mxSky = vec3(0.3, 0.4, 0.5);
  #if defined( RE_IndirectSpecular )
#ifdef USE_ENVMAP
  mxSky = radiance / max(envMapIntensity, 1e-3);   // lumière du ciel sans le réglage d'ambiance, comme dans l'image miroir
  #endif
  if (uReflOn > 0.5) {
    // Reflet réel (ciel, nuages, objets), déformé par les vagues
    vec3 mR = reflect(-mxV, mxN); mR.y = abs(mR.y) * 0.2 + max(0.004, mR.y) * 0.8; mR = normalize(mR);
    vec3 mP = vec3(vWorldWater.x, ocTide, vWorldWater.z);
    // distance de ce qui se reflète ici (rocher proche ou ciel lointain), puis le vrai point touché
    vec2 m0 = mxMir(mP + mR * 8.0); float md = clamp(mxMirD(m0, mP, mR), 0.5, 60.0);
    vec2 m1 = mxMir(mP + mR * md), mo = max(vec2(0.0), abs(m1 - 0.5) - 0.48);
    float ok = 1.0 - smoothstep(0.0, 0.4, max(mo.x, mo.y));
    m1 = clamp(m1, 0.004, 0.996);
    if (mxMirD(m1, mP, mR) < 0.0) ok = 0.0;   // objet placé devant l'eau, pas derrière : il ne s'y reflète pas
    mxSky = mix(mxSky, texture2D(uRefl, m1).rgb, ok);
  }
  #endif`)
      .replace('#include <opaque_fragment>', `
  {
    vec3 P = vWorldWater, V = mxV, N = mxN, L = ocLDir, rad = ocLight * mxOmbre, amb = RECIPROCAL_PI * (irradiance + iblIrradiance);
    float jour = clamp(dot(ocLight, vec3(0.6)), 0.0, 1.0);
    vec3 sig = ocSig, scat = mix(vec3(0.012, 0.19, 0.26) * uTintS, vec3(0.018, 0.14, 0.125) * uTintD, 0.2);
    scat = mix(scat, vec3(0.060, 0.098, 0.088), ocGris * 0.75); sig = mix(sig, vec3(0.62, 0.24, 0.22), ocGris * 0.7);   // gros temps : eau grise, chargée de sable
    vec2 uv = uRefrOn > 0.5 ? mxUv(P) : gl_FragCoord.xy;
    if (gl_FrontFacing) {
      float nv = clamp(dot(N, V), 0.001, 1.0), F = 0.0204 + (max(1.0 - mxRough * 0.85, 0.0204) - 0.0204) * pow(1.0 - nv, 5.0);
      vec3 R = reflect(-V, N);
      vec3 refl = mix(mix(scat * (amb * 1.1 + rad * 0.22) * 0.72, mxSky, 0.45), mxSky, smoothstep(-0.30, 0.04, R.y));
      // Éclat du soleil (ou de la lune) sur les facettes
      float hF = 0.0204 + 0.9796 * pow(1.0 - max(0.0, dot(normalize(V + L), V)), 5.0);
      vec3 spec = rad * (mxGgx(N, V, L, max(0.016, mxRough * 0.75)) * 0.68 + mxGgx(N, V, L, min(0.38, mxRough * 2.1)) * 0.32) * hF;
      // Réfraction : on suit le rayon dans l'eau jusqu'au vrai fond (sable, rochers, objets)
      vec3 rr = refract(-V, N, 0.75), bedC = vec3(0.0); float dep = max(0.0, mxDep), path = min(dep / max(0.20, -rr.y), 400.0), dObj = 9.0;
      if (uRefrOn > 0.5) {
        vec4 b0 = mxFond(uv); float d0 = b0.w > 0.5 ? max(0.0, P.y - b0.y) : 60.0;
        if (b0.w > 0.5) dObj = min(d0, distance(b0.xyz, P));
        vec2 u1 = mxUv(P + rr * (min(d0, dep + 0.5) / max(0.2, -rr.y)));
        u1 = mix(uv, u1, smoothstep(0.0, 0.03, min(min(u1.x, 1.0 - u1.x), min(u1.y, 1.0 - u1.y))));
        vec4 b1 = mxFond(u1);
        if (b1.w > 0.5 && b1.y < P.y + 0.01) { vec2 u2 = mxUv(P + rr * ((P.y - b1.y) / max(0.2, -rr.y))); u2 = mix(uv, u2, smoothstep(0.0, 0.05, min(min(u2.x, 1.0 - u2.x), min(u2.y, 1.0 - u2.y)))); vec4 b2 = mxFond(u2); if (b2.w > 0.5 && b2.y < P.y + 0.01) { u1 = u2; b1 = b2; } }
        if (b1.w > 0.5 && (b1.y > P.y + 0.01 || distance(b1.xyz, cameraPosition) < distance(P, cameraPosition) - 0.05)) { u1 = uv; b1 = b0; }
        path = b1.w > 0.5 ? distance(b1.xyz, P) : 400.0;
        bedC = texture2D(uRefr, u1).rgb;
        // Bord du terrain et bord de l'image : le fond s'efface dans le bleu
        ocField(b1.xyz.xz); path += ocEdge * smoothstep(1.0, 4.0, P.y - b1.y) * 60.0;
      } else bedC = vec3(0.26, 0.21, 0.15) * (amb + rad * 0.5);
      vec3 T = exp(-sig * path);
      float turb = smoothstep(4.5, 0.2, dep) * (ocBore * 0.45 + ocLace * 0.2);
      vec3 sc = mix(scat, vec3(0.14, 0.17, 0.13), clamp(turb, 0.0, 0.45));
      float hg = 0.65 + 0.55 * pow(max(0.0, 0.5 + 0.5 * dot(-V, L)), 2.5);
      vec3 refrC = bedC * T + sc * (amb * 1.15 + rad * 0.42 * hg) * (1.0 - T);
      // Lumière qui traverse les crêtes
      vec3 back = normalize(L + N * 0.46);
      vec3 sss = vec3(0.026, 0.443, 0.338) * uTintS * rad * (pow(max(0.0, dot(V, -back)), 3.4) * 0.88 + pow(1.0 - nv, 2.4) * max(0.0, L.y + 0.22) * 0.28) * clamp(ocThin * 1.45, 0.0, 2.0) * smoothstep(0.05, 0.6, dep) * 0.8;
      vec3 col = mix(refrC + sss, refl, F) + spec;
      // Écume : rouleaux, dentelle derrière la vague, liseré de la nappe, contour des objets, sillages
      float thin = min(dep, dObj), rim = smoothstep(0.045, 0.002, thin) * smoothstep(0.0004, 0.005, thin);
      float obj = smoothstep(0.35, 0.02, dObj) * smoothstep(0.12, 0.5, dep - dObj) * min(1.0, 0.25 + ocSwell * 0.6);
      float wake = 0.0;
      for (int i = 0; i < 24; i++) {
        float age = ocT - uTrail[i].z;
        if (age < 0.0 || age > 7.0 || uTrail[i].w <= 0.0) continue;
        float tw = uTrail[i].w * (1.0 + age * 0.35), d = distance(P.xz, uTrail[i].xy);
        wake += exp(-d * d / (tw * tw)) * (1.0 - age / 7.0);
      }
      wake = min(1.0, wake) + min(0.7, mxSimB * 0.8);
      float pot = ocBore + ocLace + rim + obj + wake;
      if (uFoam > 0.01 && pot > 0.004) {
        float fin = smoothstep(1.8, 0.04, mxPxB); vec2 fp = P.xz + ocOrig;
        // l'écume avance avec la vague vers la plage
        vec2 dr = (length(ocG) > 0.2 ? normalize(ocG) : -ocWind.xy) * ocT * 0.52;
        float bil = ocFbm(fp * 3.2 + dr * 1.6), bore = smoothstep(0.12, 0.68, ocBore * (0.60 + 0.58 * bil));
        float fr = (ocLace + rim + obj + wake) > 0.004 ? ocFroth(fp * 1.65 + dr, fin) : 0.0;
        // au cœur du rouleau : bulles et trous, jamais un blanc uni
        bore *= mix(0.86, 0.66 + 0.34 * smoothstep(0.25, 0.65, ocN(fp * 9.0 + dr * 3.0) * 0.6 + ocN(fp * 23.0 + dr * 4.0) * 0.4), fin);
        float tf = clamp((bore * 0.95 + ocLace * fr * 0.92 + rim * (0.38 + 0.62 * fr) * 0.85 + obj * (0.2 + 0.8 * fr) * 0.8 + wake * fr * 0.9) * uFoam, 0.0, 0.95);
        if (tf > 0.003) {
          vec3 fn = normalize(N + vec3((bil - 0.5) * 0.6, 0.45, (fr - 0.5) * 0.4));
          vec3 fc = mix(vec3(0.76, 0.88, 0.90), vec3(0.97, 0.975, 0.98), bore) * (0.82 + 0.18 * bil);
          col = mix(col, fc * (amb * (0.68 + 0.32 * fn.y) + rad * (0.24 + 0.54 * max(0.0, dot(fn, L)))), tf);
        }
      }
      // Tempête : embruns arrachés aux crêtes
      if (ocWind.z > 16.0 && ocBore > 0.02) col = mix(col, amb * 1.15 + rad * 0.28, clamp(smoothstep(16.0, 30.0, ocWind.z) * ocBore * ocFbm(P.xz * 0.6 - ocWind.xy * ocT * 4.0) * 0.42, 0.0, 0.5));
      outgoingLight = col;
    } else {
      // Vue de dessous : fenêtre de Snell (tout le ciel dans un cercle), miroir autour
      vec3 n = -N, fog = scat * (amb * 1.18 + rad * 0.42);
      #ifdef USE_FOG
      fog = fogColor;   // même bleu que l'eau autour de la caméra
      #endif
      // hors de la fenêtre, la surface est un miroir : on y voit le fond, déjà teinté par l'eau
      vec3 rd = reflect(-V, n), mir = fog; rd.y = min(rd.y, -0.03); float lb = min(max(0.1, mxDep) / -rd.y, 60.0);
      if (uRefrOn > 0.5) { vec2 ub = mxUv(P + rd * lb); float k = smoothstep(0.0, 0.08, min(min(ub.x, 1.0 - ub.x), min(ub.y, 1.0 - ub.y))); mir = mix(vec3(0.30, 0.25, 0.17) * (amb + rad * 0.4), texture2D(uRefr, clamp(ub, 0.001, 0.999)).rgb, k); }
      mir = mix(fog, mir, exp(-lb * 0.16) * 0.8) * (0.86 + 0.5 * smoothstep(0.0, 0.35, length(N.xz)));
      float ci = clamp(dot(n, V), 0.0, 1.0), s2 = 1.7777 * (1.0 - ci * ci);
      vec3 col = mir;
      if (s2 < 1.0) {
        float ct = sqrt(1.0 - s2), rs = (1.3333 * ci - ct) / (1.3333 * ci + ct), rp = (ci - 1.3333 * ct) / (ci + 1.3333 * ct), F = clamp(0.5 * (rs * rs + rp * rp), 0.0, 1.0);
        vec3 d = refract(-V, n, 1.3333); d.y = max(0.002, d.y); d = normalize(d);
        vec3 sky = amb * 1.6 + vec3(0.02, 0.03, 0.04) * jour;
        #ifdef ENVMAP_TYPE_CUBE_UV
        sky = textureCubeUV(envMap, d, 0.06).rgb * envMapIntensity;
        #endif
        if (uRefrOn > 0.5) { vec2 u1 = mxUv(P + d * 25.0); float k = smoothstep(0.0, 0.06, min(min(u1.x, 1.0 - u1.x), min(u1.y, 1.0 - u1.y))); sky = mix(sky, texture2D(uRefr, clamp(u1, 0.001, 0.999)).rgb, k); }
        col = mix(sky + rad * pow(max(dot(d, L), 0.0), 600.0) * 12.0, mir, F);
      }
      outgoingLight = col;
    }
    diffuseColor.a = 1.0;
  }
  #include <opaque_fragment>`);
  };
  mat.forceSinglePass = true;   // sinon three dessine les deux côtés en deux fois et la vue de dessous se croit au-dessus
  mat.customProgramCacheKey = () => 'maxy-ocean-2';
  const mesh = new THREE.Mesh(geo, mat);
  mesh.receiveShadow = false;
  mesh.frustumCulled = false;
  mesh.userData.water = { def: w, uniforms, factor: 1, field: null };
  mesh.renderOrder = 1;
  // Sélection dans l'éditeur : le carré de la taille choisie (la grille, elle, suit la caméra)
  const box = new THREE.Box3(new THREE.Vector3(-size / 2, -1, -size / 2), new THREE.Vector3(size / 2, 1, size / 2));
  mesh.raycast = function (raycaster, hits) {
    this.getWorldPosition(_o);
    _plane.set(_n, -_o.y);
    const p = raycaster.ray.intersectPlane(_plane, _v);
    if (!p || Math.abs(p.x - _o.x) > size / 2 || Math.abs(p.z - _o.z) > size / 2) return;
    const d = raycaster.ray.origin.distanceTo(p);
    if (d >= raycaster.near && d <= raycaster.far) hits.push({ distance: d, point: p.clone(), object: this });
  };
  mesh.userData.box = box;
  // Avant chaque image : grille centrée sur la caméra, puis le reflet (vue miroir sous la surface)
  const refl = { rt: null, cam: new THREE.PerspectiveCamera(), busy: false, mat: uniforms.uReflMat.value };
  // Le monde vu à travers l'eau : la scène sans la mer (couleur et profondeur), pour la réfraction et l'épaisseur d'eau
  const behind = (renderer, scene, camera, under) => {
    uniforms.uRefrOn.value = 0;
    if (!camera.isPerspectiveCamera || (renderer.xr && renderer.xr.isPresenting)) return;
    renderer.getCurrentViewport(_vp);
    const OV = 1.22, k = Math.min(OV, 2200 / Math.max(1, _vp.z)), rw = Math.max(64, Math.round(_vp.z * k)), rh = Math.max(64, Math.round(_vp.w * k));
    if (!refl.rf) { refl.rf = new THREE.WebGLRenderTarget(rw, rh, { type: THREE.HalfFloatType }); refl.rf.depthTexture = new THREE.DepthTexture(rw, rh, THREE.FloatType); }
    else if (refl.rf.width !== rw || refl.rf.height !== rh) refl.rf.setSize(rw, rh);
    const hide = [], hid = o => { if (o && o.visible) { o.visible = false; hide.push(o); } };
    scene.traverse(o => { if (o.userData.water && o.visible) hide.push(o); }); for (const o of hide) o.visible = false;
    for (const n of ['__volClouds', '__flare', '__rain', '__snow', '__drops']) hid(scene.getObjectByName(n));
    const sky = scene.getObjectByName('__skyRoot'), skyVis = sky && sky.visible, bg = scene.background, f = scene.fog, f0 = f && f.near, f1 = f && f.far;
    if (sky) sky.visible = under;                       // vue de dessous : le ciel se voit à travers la surface
    scene.background = null; if (f && f.isFog) { f.near = 1e8; f.far = 1e9; }
    const prevRT = renderer.getRenderTarget(), prevShadow = renderer.shadowMap.autoUpdate, auto = renderer.autoClear, al = renderer.getClearAlpha(); renderer.getClearColor(_cc);
    const mir = MIRROR.uMirOn.value; MIRROR.uMirOn.value = 0;
    // champ un peu plus large que l'écran : la réfraction ne manque jamais de fond au bord de l'image
    const oc = refl.ov || (refl.ov = new THREE.PerspectiveCamera()); oc.matrixAutoUpdate = oc.matrixWorldAutoUpdate = false;
    oc.matrixWorld.copy(camera.matrixWorld); oc.matrixWorldInverse.copy(camera.matrixWorldInverse); oc.near = camera.near; oc.far = camera.far; oc.layers.mask = camera.layers.mask;
    oc.projectionMatrix.copy(camera.projectionMatrix); oc.projectionMatrix.elements[0] /= OV; oc.projectionMatrix.elements[5] /= OV; oc.projectionMatrixInverse.copy(oc.projectionMatrix).invert();
    refl.busy = true; renderer.shadowMap.autoUpdate = false; renderer.autoClear = true; renderer.setClearColor(0x000000, 1);
    try { renderer.setRenderTarget(refl.rf); renderer.state.buffers.depth.setMask(true); renderer.render(scene, oc); } finally {
      renderer.shadowMap.autoUpdate = prevShadow; renderer.autoClear = auto; renderer.setClearColor(_cc, al); renderer.setRenderTarget(prevRT);
      if (camera.viewport !== undefined) renderer.state.viewport(camera.viewport);
      for (const o of hide) o.visible = true; if (sky) sky.visible = skyVis; scene.background = bg; if (f && f.isFog) { f.near = f0; f.far = f1; }
      MIRROR.uMirOn.value = mir; refl.busy = false;
    }
    uniforms.uRefr.value = refl.rf.texture; uniforms.uRefrD.value = refl.rf.depthTexture; uniforms.uRefrOn.value = 1;
    uniforms.uPV.value.multiplyMatrices(oc.projectionMatrix, oc.matrixWorldInverse); uniforms.uPVi.value.copy(uniforms.uPV.value).invert();
  };
  mesh.onBeforeRender = (renderer, scene, camera) => {
    if (refl.busy) return;
    mesh.getWorldPosition(_o); _c.setFromMatrixPosition(camera.matrixWorld);
    let ox = _c.x - _o.x, oz = _c.z - _o.z;
    const half = uniforms.uHalf.value;
    if (half > 0) { ox = Math.max(-half, Math.min(half, ox)); oz = Math.max(-half, Math.min(half, oz)); }
    uniforms.uGridOff.value.set(ox, oz);
    const under = _c.y < _o.y + 3 && _c.y < oceanHeight(mesh.userData.water, _c.x, _c.z, _o.y);
    uniforms.uReflOn.value = 0; uniforms.ocTide.value = _o.y;
    behind(renderer, scene, camera, under);
    mesh.getWorldPosition(_o); _c.setFromMatrixPosition(camera.matrixWorld);
    if (under || w.reflections === false || !camera.isPerspectiveCamera || _c.y < _o.y + 0.02) return;
    renderer.getDrawingBufferSize(_size);
    const rk = Math.min(0.7, 1100 / Math.max(1, _size.x)), rw = Math.max(64, Math.round(_size.x * rk)), rh = Math.max(64, Math.round(_size.y * rk));
    if (!refl.rt) { refl.rt = new THREE.WebGLRenderTarget(rw, rh, { type: THREE.HalfFloatType, samples: 4 }); refl.rt.depthTexture = new THREE.DepthTexture(rw, rh, THREE.FloatType); }
    else if (refl.rt.width !== rw || refl.rt.height !== rh) refl.rt.setSize(rw, rh);
    const vc = refl.cam;
    // Caméra miroir (comme un reflet dans un lac), coupée sous la surface
    _v.subVectors(_o.set(_c.x, _o.y, _c.z), _c).reflect(_n).negate().add(_o);
    _rot.extractRotation(camera.matrixWorld);
    _look.set(0, 0, -1).applyMatrix4(_rot).add(_c);
    _t.subVectors(_o, _look).reflect(_n).negate().add(_o);
    vc.position.copy(_v);
    vc.up.set(0, 1, 0).applyMatrix4(_rot).reflect(_n);
    vc.lookAt(_t);
    vc.far = camera.far; vc.near = camera.near;
    vc.layers.mask = camera.layers.mask;
    vc.updateMatrixWorld();
    vc.projectionMatrix.copy(camera.projectionMatrix); vc.projectionMatrix.elements[0] /= 1.12; vc.projectionMatrix.elements[5] /= 1.12;
    refl.mat.set(0.5, 0, 0, 0.5, 0, 0.5, 0, 0.5, 0, 0, 0.5, 0.5, 0, 0, 0, 1);
    refl.mat.multiply(vc.projectionMatrix).multiply(vc.matrixWorldInverse);
    _plane.setFromNormalAndCoplanarPoint(_n, _t.set(_c.x, _o.y - 0.35, _c.z)).applyMatrix4(vc.matrixWorldInverse);
    _clip.set(_plane.normal.x, _plane.normal.y, _plane.normal.z, _plane.constant);
    const pm = vc.projectionMatrix.elements;
    _q.set((Math.sign(_clip.x) + pm[8]) / pm[0], (Math.sign(_clip.y) + pm[9]) / pm[5], -1, (1 + pm[10]) / pm[14]);
    _clip.multiplyScalar(2 / _clip.dot(_q));
    pm[2] = _clip.x; pm[6] = _clip.y; pm[10] = _clip.z + 1; pm[14] = _clip.w;
    uniforms.uReflInv.value.multiplyMatrices(vc.projectionMatrix, vc.matrixWorldInverse).invert();
    const flare = refl.flare !== undefined ? refl.flare : (refl.flare = scene.getObjectByName('__flare') || null);
    const flareVis = flare && flare.visible;
    const vol = refl.vol !== undefined ? refl.vol : (refl.vol = scene.getObjectByName('__volClouds') || null);
    const volVis = vol ? vol.visible : false;
    const prevRT = renderer.getRenderTarget(), prevXR = renderer.xr.enabled, prevShadow = renderer.shadowMap.autoUpdate;
    refl.busy = true; mesh.visible = false; if (flare) flare.visible = false; MIRROR.uMirOn.value = 0;
    renderer.xr.enabled = false; renderer.shadowMap.autoUpdate = false;
    try {
      renderer.setRenderTarget(refl.rt);
      renderer.state.buffers.depth.setMask(true);
      if (renderer.autoClear === false) renderer.clear();
      renderer.render(scene, vc);
    } finally {
      renderer.xr.enabled = prevXR; renderer.shadowMap.autoUpdate = prevShadow;
      renderer.setRenderTarget(prevRT);
      if (camera.viewport !== undefined) renderer.state.viewport(camera.viewport);
      mesh.visible = true; if (flare) flare.visible = flareVis; refl.busy = false;
      if (vol) vol.visible = volVis;
    }
    uniforms.uRefl.value = refl.rt.texture; uniforms.uReflD.value = refl.rt.depthTexture;
    uniforms.uReflOn.value = 1;
    if (Math.abs(_lvl.y - uniforms.ocTide.value) < 1e-3) { MIRROR.uMir.value = refl.rt.texture; MIRROR.uMirMat.value.copy(refl.mat); MIRROR.uMirOn.value = 1; }   // le sable mouillé reflète la même image
  };
  mesh.userData.freeGpu = () => { for (const k of ['rt', 'rf']) if (refl[k]) { refl[k].dispose(); refl[k].depthTexture.dispose(); refl[k] = null; } };
  setWaves(mesh, 1);
  return mesh;
}
function setWaves(mesh, factor, wind = mesh.userData.water.wind || null) {
  const st = mesh.userData.water;
  st.factor = factor; st.wind = wind;
  oceanSetup(st, st.field, ORIGIN);
  const fr = v => v - Math.floor(v);
  st.uniforms.uDetO.value.set(fr(ORIGIN.x / 7.3), fr(ORIGIN.z / 7.3), 0, 0);
}

/** Origine du monde (jeux sur de très grandes cartes, avec une origine qui suit le joueur) : l'eau continue sans saut. */
const ORIGIN = { x: 0, z: 0 };
export function setOrigin(world, x, z) {
  ORIGIN.x = +x || 0; ORIGIN.z = +z || 0;
  for (const m of waters(world)) setWaves(m, m.userData.water.factor);
  if (world.vol) world.vol.material.uniforms.uOrigin.value.set(ORIGIN.x, 0, ORIGIN.z);
  return true;
}
/** Hauteur de la surface de cette eau au point (x, z) du monde. */
function surfaceAt(mesh, x, z, swellOnly = false) {
  return oceanHeight(mesh.userData.water, x, z, mesh.getWorldPosition(_lv2).y, !swellOnly);
}
function inside(mesh, x, z) {
  const st = mesh.userData.water;
  if (st.def.horizon) return true; // mer jusqu'au bout du monde
  const o = mesh.getWorldPosition(new THREE.Vector3()), h = (+st.def.size || 300) / 2;
  return Math.abs(x - o.x) <= h && Math.abs(z - o.z) <= h;
}
function waters(world) {
  // la liste est gardée pendant l'image : chaque objet qui bouge demande où est l'eau
  const all = world.waterList || (world.waterList = []);
  if (!all.read) { all.read = true; world.scene.traverse(o => { if (o.userData.water) all.push(o); }); }
  return all.filter(o => o.visible);
}
/** Eau sous le point (x, z) : { height, water } ou null. swellOnly : seulement la houle (sans le petit clapot). */
export function waterAt(world, x, z, swellOnly = false) {
  for (const m of waters(world)) if (inside(m, x, z)) return { height: surfaceAt(m, x, z, swellOnly), water: m };
  return null;
}

// ---------------------------------------------------------------- Éclaboussures (gouttes) et ronds dans l'eau
function dropsFor(world) {
  if (world.drops) return world.drops;
  const N = 600;
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(N * 3).fill(-9999), 3));
  // Gouttes rondes et douces (pas de carrés)
  const c = document.createElement('canvas'); c.width = c.height = 32;
  const gx = c.getContext('2d'), grad = gx.createRadialGradient(16, 16, 0, 16, 16, 16);
  grad.addColorStop(0, 'rgba(255,255,255,1)'); grad.addColorStop(0.45, 'rgba(235,248,255,0.75)'); grad.addColorStop(1, 'rgba(235,248,255,0)');
  gx.fillStyle = grad; gx.fillRect(0, 0, 32, 32);
  const tex = new THREE.CanvasTexture(c);
  const p = new THREE.Points(g, new THREE.PointsMaterial({ color: 0xf2fbff, map: tex, size: 0.22, transparent: true, opacity: 0.95, depthWrite: false, alphaTest: 0.02 }));
  p.frustumCulled = false; p.name = '__drops';
  world.scene.add(p);
  world.drops = { points: p, vel: new Float32Array(N * 3), life: new Float32Array(N), next: 0, N };
  return world.drops;
}
/** Éclaboussure à (x, y, z) : gouttes projetées et ronds dans l'eau (force 0 à 3). */
export function splash(world, x, y, z, strength = 1) {
  const hit = waterAt(world, x, z);
  if (!hit) return false;
  const st = hit.water.userData.water;
  const s = Math.max(0.1, Math.min(3, +strength || 1));
  if (st.def.reactive !== false) disturb(world, x, z, 0.7 + 0.5 * s, 0.35 * s, true);
  if (st.def.splashes !== false) {
    const d = dropsFor(world), pos = d.points.geometry.attributes.position.array;
    const n = Math.round(40 * s);
    for (let i = 0; i < n; i++) {
      const k = d.next = (d.next + 1) % d.N, a = Math.random() * Math.PI * 2, r = Math.random() * 2.2 * s;
      pos[k * 3] = x; pos[k * 3 + 1] = hit.height + 0.05; pos[k * 3 + 2] = z;
      d.vel[k * 3] = Math.cos(a) * r; d.vel[k * 3 + 1] = (3 + Math.random() * 5) * Math.sqrt(s); d.vel[k * 3 + 2] = Math.sin(a) * r;
      d.life[k] = 1.6;
    }
    d.points.geometry.attributes.position.needsUpdate = true;
  }
  return true;
}

/** Sillage d'écume au point (x, z), largeur en mètres (appelé souvent derrière un objet qui avance). */
export function trail(world, x, z, width = 0.8) {
  const hit = waterAt(world, x, z);
  if (!hit) return false;
  const st = hit.water.userData.water;
  st.trail = st.trail || [];
  st.trail.push({ x, z, t: st.uniforms.ocT.value, w: Math.max(0.1, Math.min(6, +width || 0.8)) });
  if (st.trail.length > 24) st.trail.shift();
  const last = st.trail[st.trail.length - 2], near = last && st.uniforms.ocT.value - last.t < 0.6 && Math.hypot(x - last.x, z - last.z) < 8;
  if (st.def.reactive !== false) disturb(world, x, z, Math.min(2.5, 0.35 + (+width || 0.8) * 0.4), 0.16, false, near ? last.x : x, near ? last.z : z);
  st.trail.forEach((r, i) => st.uniforms.uTrail.value[i].set(r.x, r.z, r.t, r.w));
  return true;
}
/** Gerbe d'eau projetée de côté (dx, dz : direction), par exemple sous une planche qui tourne. */
export function spray(world, x, y, z, dx = 0, dz = 0, amount = 1) {
  const hit = waterAt(world, x, z);
  if (!hit || hit.water.userData.water.def.splashes === false) return false;
  const d = dropsFor(world), pos = d.points.geometry.attributes.position.array;
  const n = Math.round(14 * Math.max(0.1, Math.min(3, +amount || 1)));
  const len = Math.hypot(dx, dz) || 1;
  for (let i = 0; i < n; i++) {
    const k = d.next = (d.next + 1) % d.N, sp = 3 + Math.random() * 4 * amount;
    pos[k * 3] = x + (Math.random() - 0.5) * 0.4; pos[k * 3 + 1] = hit.height + 0.05; pos[k * 3 + 2] = z + (Math.random() - 0.5) * 0.4;
    d.vel[k * 3] = (dx / len) * sp + (Math.random() - 0.5) * 1.5; d.vel[k * 3 + 1] = 1.5 + Math.random() * 3 * amount; d.vel[k * 3 + 2] = (dz / len) * sp + (Math.random() - 0.5) * 1.5;
    d.life[k] = 0.9 + Math.random() * 0.5;
  }
  d.points.geometry.attributes.position.needsUpdate = true;
  return true;
}

// ---------------------------------------------------------------- Ciel, soleil, lune, étoiles, nuages, pluie
const rand = seed => () => (seed = (seed * 16807) % 2147483647) / 2147483647;
function valueNoise(rnd, size) {
  const g = new Float32Array(size * size);
  for (let i = 0; i < g.length; i++) g[i] = rnd();
  return (x, y) => {
    const xi = Math.floor(x), yi = Math.floor(y), fx = x - xi, fy = y - yi;
    const at = (a, b) => g[((b % size + size) % size) * size + ((a % size + size) % size)];
    const sx = fx * fx * (3 - 2 * fx), sy = fy * fy * (3 - 2 * fy);
    return (at(xi, yi) * (1 - sx) + at(xi + 1, yi) * sx) * (1 - sy) + (at(xi, yi + 1) * (1 - sx) + at(xi + 1, yi + 1) * sx) * sy;
  };
}
/** Lune : disque avec assombrissement du bord, « mers » sombres et cratères éclairés d'un côté. */
function moonTexture() {
  const S = 512, c = document.createElement('canvas'); c.width = c.height = S;
  const g = c.getContext('2d'), img = g.createImageData(S, S), d = img.data;
  const nz = valueNoise(rand(5), 64);
  const fbm = (x, y) => nz(x, y) * 0.5 + nz(x * 2.1, y * 2.1) * 0.25 + nz(x * 4.3, y * 4.3) * 0.125 + nz(x * 8.7, y * 8.7) * 0.0625;
  const R = S * 0.46, cx = S / 2;
  const rnd = rand(17), craters = Array.from({ length: 70 }, () => ({ x: (rnd() - 0.5) * 1.7 * R, y: (rnd() - 0.5) * 1.7 * R, r: R * (0.02 + rnd() ** 3 * 0.12) }));
  for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
    const dx = x - cx, dy = y - cx, rr = Math.hypot(dx, dy) / R, i = (y * S + x) * 4;
    if (rr > 1) { d[i + 3] = 0; continue; }
    const limb = Math.pow(1 - rr * rr, 0.25);
    const maria = fbm(x / 70, y / 70);
    let v = 0.86 - Math.max(0, maria - 0.47) * 1.5 + (fbm(x / 9, y / 9) - 0.47) * 0.12;
    for (const k of craters) {
      const q = Math.hypot(dx - k.x, dy - k.y) / k.r;
      if (q < 1.25) v += q < 1 ? -0.1 * (1 - q) + (((dx - k.x) + (dy - k.y)) / k.r) * -0.05 : 0.06 * (1.25 - q) * 4;
    }
    v = Math.max(0.25, Math.min(1, v)) * limb;
    d[i] = v * 236; d[i + 1] = v * 238; d[i + 2] = v * 242; d[i + 3] = 255 * Math.min(1, (1 - rr) * 60);
  }
  g.putImageData(img, 0, 0);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace;
  return t;
}
function glowTexture(inner, outer) {
  const c = document.createElement('canvas'); c.width = c.height = 256;
  const g = c.getContext('2d'), gr = g.createRadialGradient(128, 128, 0, 128, 128, 128);
  gr.addColorStop(0, inner); gr.addColorStop(0.18, inner.replace(/[\d.]+\)$/, '0.45)')); gr.addColorStop(1, outer);
  g.fillStyle = gr; g.fillRect(0, 0, 256, 256);
  return new THREE.CanvasTexture(c);
}
function flareTexture(ring) {
  const c = document.createElement('canvas'); c.width = c.height = 128;
  const g = c.getContext('2d'), gr = g.createRadialGradient(64, 64, ring ? 40 : 0, 64, 64, 64);
  gr.addColorStop(0, ring ? 'rgba(255,240,220,0)' : 'rgba(255,255,255,0.9)'); gr.addColorStop(ring ? 0.7 : 0.3, 'rgba(255,230,200,0.35)'); gr.addColorStop(1, 'rgba(255,220,180,0)');
  g.fillStyle = gr; g.fillRect(0, 0, 128, 128);
  return new THREE.CanvasTexture(c);
}
/** Étoiles : beaucoup de faibles, quelques brillantes, couleurs légèrement différentes (bleues, blanches, orangées). */
function makeStars() {
  const grp = new THREE.Group(); grp.name = '__stars';
  const rnd = rand(11);
  for (const [N, size] of [[3000, 1.4], [260, 3]]) {
    const pos = new Float32Array(N * 3), col = new Float32Array(N * 3);
    for (let i = 0; i < N; i++) {
      const u = rnd() * 2 - 1, a = rnd() * Math.PI * 2, r = Math.sqrt(1 - u * u);
      pos.set([Math.cos(a) * r * 1500, Math.abs(u) * 1500, Math.sin(a) * r * 1500], i * 3);
      const t = rnd();
      col.set(t < 0.2 ? [0.75, 0.85, 1] : t > 0.85 ? [1, 0.85, 0.7] : [1, 1, 1], i * 3);
    }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setAttribute('color', new THREE.BufferAttribute(col, 3));
    const p = new THREE.Points(g, new THREE.PointsMaterial({ size, sizeAttenuation: false, vertexColors: true, transparent: true, opacity: 0, depthWrite: false, fog: false, map: glowTexture('rgba(255,255,255,1)', 'rgba(255,255,255,0)') }));
    p.renderOrder = -2; p.frustumCulled = false;
    grp.add(p);
  }
  return grp;
}
/** Ciel de nuit : bleu très sombre, plus clair à l'horizon et autour de la lune (fondu par-dessus le ciel physique). */
function makeNightDome() {
  const mat = new THREE.ShaderMaterial({
    side: THREE.BackSide, transparent: true, depthWrite: false, fog: false,
    uniforms: { uNight: { value: 0 }, uMoon: { value: new THREE.Vector3(0, 1, 0) }, uTwilight: { value: 0 } },
    vertexShader: 'varying vec3 vD; void main(){ vD = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
    fragmentShader: `uniform float uNight; uniform vec3 uMoon; uniform float uTwilight; varying vec3 vD;
      void main(){
        float h = max(vD.y, 0.0);
        vec3 zen = vec3(0.004, 0.009, 0.028), hor = vec3(0.028, 0.045, 0.09);
        vec3 col = mix(hor, zen, pow(h, 0.45));
        // Lueur bleutée autour de la lune, lueur chaude sur l'horizon juste après le coucher
        col += vec3(0.05, 0.07, 0.12) * pow(max(dot(vD, normalize(uMoon)), 0.0), 8.0);
        col += vec3(0.16, 0.07, 0.03) * uTwilight * exp(-h * 9.0);
        if (vD.y < 0.0) col = hor * 0.6;
        gl_FragColor = vec4(col, uNight);
      }`
  });
  const m = new THREE.Mesh(new THREE.SphereGeometry(1450, 48, 24), mat);
  m.name = '__night'; m.renderOrder = -3; m.frustumCulled = false;
  return m;
}
/** Nuages en volume : formes gonflées (bruit déformé), dessous sombre, bords lumineux côté soleil, voile d'altitude. */
function makeClouds() {
  const mat = new THREE.ShaderMaterial({
    side: THREE.BackSide, transparent: true, depthWrite: false, fog: false,
    uniforms: { uTime: { value: 0 }, uCover: { value: 0.3 }, uSun: { value: new THREE.Vector3(0, 1, 0) }, uLight: { value: new THREE.Color(1, 1, 1) }, uDark: { value: 0.7 }, uVol: { value: 0 } },
    vertexShader: 'varying vec3 vD; void main(){ vD = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
    fragmentShader: `uniform float uTime; uniform float uCover; uniform vec3 uSun; uniform vec3 uLight; uniform float uDark; uniform float uVol; varying vec3 vD;
      float h(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
      float n(vec2 p){ vec2 i = floor(p), f = fract(p); vec2 u = f*f*(3.0-2.0*f); return mix(mix(h(i), h(i+vec2(1,0)), u.x), mix(h(i+vec2(0,1)), h(i+vec2(1,1)), u.x), u.y); }
      float fbm(vec2 p){ float v = 0.0, a = 0.5; for (int i = 0; i < 6; i++) { v += a * n(p); p = p * 2.02 + 3.1; a *= 0.5; } return v; }
      float cloud(vec2 p){ vec2 q = vec2(fbm(p * 0.7 + vec2(0.0, uTime * 0.01)), fbm(p * 0.7 + vec2(5.2, 1.3) - uTime * 0.008)); return fbm(p + 0.75 * q); }
      void main(){
        if (vD.y < -0.02) discard;
        float hgt = max(vD.y, 0.0);
        vec2 uv = vD.xz / (hgt + 0.18) * mix(0.75, 0.45, uCover) + vec2(uTime * 0.004, uTime * 0.0015);
        float c = cloud(uv);
        float lo = 1.0 - uCover * 0.8 - 0.1;
        float dens = smoothstep(lo, lo + 0.3, c) * (0.8 + 0.2 * n(uv * 9.0 + uTime * 0.02)) * (1.0 - uVol);
        // Lumière : plus clair là où le nuage s'amincit vers le soleil (ombre propre), dessous plus sombre
        vec2 toSun = normalize(uSun.xz + vec2(1e-4)) * 0.06;
        float cs = cloud(uv + toSun);
        float shade = clamp(0.62 - (cs - c) * 4.5 + (1.0 - dens) * 0.35 - smoothstep(0.55, 0.95, c) * uCover * 0.35, 0.08, 1.0);
        float sunAng = max(dot(vD, normalize(uSun)), 0.0);
        float silver = pow(sunAng, 10.0) * (1.0 - dens) * 1.8 + pow(sunAng, 3.0) * 0.25;
        // Ombre des nuages éclairée par le bleu du ciel (pas grise), dessous plus sombre quand le ciel est couvert
        vec3 amb = mix(vec3(0.36, 0.44, 0.58), vec3(0.2, 0.22, 0.27), uCover) * (0.3 + 0.7 * uDark);
        vec3 col = mix(amb, uLight, shade) + uLight * silver;
        // Voile d'altitude (cirrus) étiré
        float ci = smoothstep(0.58, 0.86, fbm(uv * vec2(0.25, 0.9) + vec2(uTime * 0.012, 0.0))) * 0.3 * (1.0 - uCover * 0.6);
        float a = clamp(dens + ci * (1.0 - dens), 0.0, 1.0);
        col = mix(uLight * 0.95, col, dens / (dens + ci + 1e-4));
        float ov = smoothstep(0.55, 0.95, uCover);
        col = mix(col, mix(uLight * 0.82, col * 0.8, dens), ov);
        a = max(a, ov * 0.97);
        float fade = mix(smoothstep(0.0, 0.14, vD.y), 1.0, smoothstep(0.55, 0.95, uCover));
        gl_FragColor = vec4(col, a * fade * 0.98);
      }`
  });
  const m = new THREE.Mesh(new THREE.SphereGeometry(1400, 64, 32), mat);
  m.name = '__clouds'; m.renderOrder = -1; m.frustumCulled = false;
  return m;
}
/** Soleil : vrai disque (bord plus sombre et plus rouge, aplati par l'air près de l'horizon) et sa couronne. */
function makeSunDisc() {
  const mat = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, fog: false, blending: THREE.AdditiveBlending,
    uniforms: { uColor: { value: new THREE.Color(1, 0.95, 0.85) }, uFlat: { value: 1 }, uK: { value: 1 } },
    vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
    fragmentShader: `uniform vec3 uColor; uniform float uFlat; uniform float uK; varying vec2 vUv;
      void main(){
        vec2 p = vUv * 2.0 - 1.0; p.y /= uFlat;
        float r = length(p) / 0.4;
        float disc = 1.0 - smoothstep(0.97, 1.0, r);
        float mu = sqrt(max(0.0, 1.0 - min(r, 1.0) * min(r, 1.0)));
        vec3 limb = vec3(pow(mu, 0.38), pow(mu, 0.55), pow(mu, 0.8));
        float o = max(r - 1.0, 0.0);
        vec3 col = uColor * (limb * disc * 30.0 + (exp(-o * 9.0) * 0.9 + exp(-o * 2.2) * 0.12) * (1.0 - disc));
        gl_FragColor = vec4(col * uK, 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`
  });
  const m = new THREE.Mesh(new THREE.PlaneGeometry(62, 62), mat);
  m.name = '__sunDisc'; m.renderOrder = -1.5; m.frustumCulled = false;
  return m;
}
/** Lune : une sphère éclairée (vraies phases : croissant, quartier, gibbeuse, pleine), lumière cendrée la nuit. */
function makeMoon() {
  const mat = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, fog: false,
    uniforms: { uMap: { value: moonTexture() }, uL: { value: new THREE.Vector3(0, 0, 1) }, uOpacity: { value: 1 }, uDay: { value: 0 } },
    vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
    fragmentShader: `uniform sampler2D uMap; uniform vec3 uL; uniform float uOpacity; uniform float uDay; varying vec2 vUv;
      void main(){
        vec2 p = (vUv * 2.0 - 1.0) / 0.92; float r2 = dot(p, p);
        if (r2 > 1.0) discard;
        vec3 n = vec3(p, sqrt(1.0 - r2));
        float mu0 = dot(n, normalize(uL));
        // Sol lunaire (loi de Lommel-Seeliger : la pleine lune paraît plate et uniforme, pas une boule en plastique)
        float lit = smoothstep(-0.04, 0.1, mu0) * clamp(2.0 * max(mu0, 0.0) / (max(mu0, 0.0) + n.z + 0.05), 0.0, 1.4);
        vec3 alb = texture2D(uMap, vUv).rgb;
        float night = 1.0 - uDay;
        vec3 col = alb * (lit * 1.5 + 0.03 * night);
        float a = smoothstep(1.0, 0.97, r2) * uOpacity * clamp(lit * 1.4 + night * 0.95, 0.0, 1.0);
        gl_FragColor = vec4(col, a);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`
  });
  const m = new THREE.Mesh(new THREE.PlaneGeometry(64, 64), mat);
  m.name = '__moon'; m.renderOrder = -1.6; m.frustumCulled = false;
  return m;
}

/** Bruit 3D qui se répète (Perlin-Worley) : la matière des nuages en volume. Calculé une fois. */
let CLOUD3D = null;
function cloudNoise3D() {
  if (CLOUD3D) return CLOUD3D;
  const S = 64, data = new Uint8Array(S * S * S * 4);
  const worley = (C, seed) => {
    const rnd = rand(seed), P = new Float32Array(C * C * C * 3);
    for (let i = 0; i < P.length; i++) P[i] = rnd();
    return (x, y, z) => {
      const gx = x * C, gy = y * C, gz = z * C, ix = Math.floor(gx), iy = Math.floor(gy), iz = Math.floor(gz);
      let best = 9;
      for (let k = -1; k <= 1; k++) for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) {
        const cx = ix + i, cy = iy + j, cz = iz + k;
        const q = ((((cz % C) + C) % C) * C * C + (((cy % C) + C) % C) * C + (((cx % C) + C) % C)) * 3;
        const dx = cx + P[q] - gx, dy = cy + P[q + 1] - gy, dz = cz + P[q + 2] - gz, d = dx * dx + dy * dy + dz * dz;
        if (d < best) best = d;
      }
      return 1 - Math.min(1, Math.sqrt(best));
    };
  };
  const value3 = (C, seed) => {
    const rnd = rand(seed), G = new Float32Array(C * C * C);
    for (let i = 0; i < G.length; i++) G[i] = rnd();
    const at = (a, b, c) => G[(((c % C) + C) % C) * C * C + (((b % C) + C) % C) * C + (((a % C) + C) % C)];
    const l = (a, b, t) => a + (b - a) * t;
    return (x, y, z) => {
      const gx = x * C, gy = y * C, gz = z * C, ix = Math.floor(gx), iy = Math.floor(gy), iz = Math.floor(gz);
      let fx = gx - ix, fy = gy - iy, fz = gz - iz; fx = fx * fx * (3 - 2 * fx); fy = fy * fy * (3 - 2 * fy); fz = fz * fz * (3 - 2 * fz);
      return l(l(l(at(ix, iy, iz), at(ix + 1, iy, iz), fx), l(at(ix, iy + 1, iz), at(ix + 1, iy + 1, iz), fx), fy),
        l(l(at(ix, iy, iz + 1), at(ix + 1, iy, iz + 1), fx), l(at(ix, iy + 1, iz + 1), at(ix + 1, iy + 1, iz + 1), fx), fy), fz);
    };
  };
  const p1 = value3(4, 3), p2 = value3(8, 4), p3 = value3(16, 5), w1 = worley(4, 6), w2 = worley(8, 7), w3 = worley(16, 8), w4 = worley(24, 9);
  for (let z = 0, i = 0; z < S; z++) for (let y = 0; y < S; y++) for (let x = 0; x < S; x++, i += 4) {
    const u = x / S, v = y / S, w = z / S;
    const per = p1(u, v, w) * 0.55 + p2(u, v, w) * 0.3 + p3(u, v, w) * 0.15;
    const ww2 = w2(u, v, w), ww3 = w3(u, v, w);
    const wor = w1(u, v, w) * 0.625 + ww2 * 0.25 + ww3 * 0.125;
    const pw = Math.max(0, Math.min(1, (per - (wor - 1)) / (2 - wor) * 1.1 - 0.05)); // Perlin « gonflé » par Worley
    const det = ww2 * 0.5 + ww3 * 0.3 + w4(u, v, w) * 0.2;
    data[i] = pw * 255; data[i + 1] = det * 255; data[i + 2] = wor * 255; data[i + 3] = 255;
  }
  const t = new THREE.Data3DTexture(data, S, S, S);
  t.format = THREE.RGBAFormat; t.type = THREE.UnsignedByteType;
  t.wrapS = t.wrapT = t.wrapR = THREE.RepeatWrapping; t.magFilter = t.minFilter = THREE.LinearFilter; t.unpackAlignment = 1;
  t.needsUpdate = true;
  return (CLOUD3D = t);
}
/**
 * Nuages en volume : une vraie couche entre cloudBase et cloudBase + épaisseur, qu'on peut traverser en avion.
 * Calcul par pas dans la couche (lumière du soleil absorbée, diffusion vers l'avant, bleu du ciel dans les ombres),
 * et profondeur écrite là où le nuage devient opaque : un avion devant un nuage reste devant, celui dedans disparaît.
 */
function makeVolClouds() {
  const uniforms = {
      uNoise: { value: cloudNoise3D() }, uTime: { value: 0 }, uCover: { value: 0.2 }, uBase: { value: 380 }, uTop: { value: 1000 }, uDens: { value: 1 },
      uSun: { value: new THREE.Vector3(0, 1, 0) }, uLight: { value: new THREE.Color(1, 1, 1) }, uAmbTop: { value: new THREE.Color(0.4, 0.5, 0.7) }, uAmbBot: { value: new THREE.Color(0.2, 0.22, 0.27) },
      uHaze: { value: new THREE.Color(0.7, 0.78, 0.86) }, uWind: { value: new THREE.Vector2(3, 2) }, uSteps: { value: 150 }, uMaxD: { value: 16000 },
      uCol: { value: null }, uDst: { value: null }, uRes: { value: new THREE.Vector2(1, 1) }, uOrigin: { value: new THREE.Vector3() }
  };
  const march = new THREE.ShaderMaterial({
    glslVersion: THREE.GLSL3, uniforms, depthWrite: false, depthTest: false, side: THREE.BackSide, blending: THREE.NoBlending, fog: false,
    vertexShader: 'varying vec3 vW; void main(){ vec4 w = modelMatrix * vec4(position, 1.0); vW = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }',
    fragmentShader: `precision highp sampler3D;
      layout(location = 0) out highp vec4 oCol;
      layout(location = 1) out highp vec4 oDst;
      uniform sampler3D uNoise; uniform float uTime, uCover, uBase, uTop, uDens, uSteps, uMaxD;
      uniform vec3 uSun, uLight, uAmbTop, uAmbBot, uHaze, uOrigin; uniform vec2 uWind; varying vec3 vW;
      float gFar;
      float hg(float mu, float g) { float g2 = g * g; return (1.0 - g2) / pow(1.0 + g2 - 2.0 * g * mu, 1.5); }
      float dens(vec3 p, bool fine) {
        vec3 q = p + uOrigin + vec3(uWind.x, 0.0, uWind.y) * uTime;
        // chaque nuage a sa propre base (±30 % de la couche) et sa hauteur : certains restent bas, d'autres montent en tours
        float T = uTop - uBase;
        float vb = clamp((texture(uNoise, vec3(q.xz / 5200.0, 0.13)).r - 0.5) / 0.34, 0.0, 1.0);
        float vt = clamp((texture(uNoise, vec3(q.xz / 3100.0, 0.61)).r - 0.5) / 0.34, 0.0, 1.0);
        float hf = (p.y - (uBase + (vb - 0.5) * T * 0.6)) / (T * mix(0.45, 1.7, vt * vt));
        if (hf <= 0.0 || hf >= 1.0) return 0.0;
        // Carte des nuages vue du ciel (2D) : où il y a un nuage et sa hauteur ; le bruit 3D sculpte ensuite les bosses
        // (les valeurs du bruit vont de 0,5 à 0,84 : ramenées entre 0 et 1)
        float wm = clamp((texture(uNoise, vec3(q.xz / 2500.0, 0.37)).r - 0.5) / 0.34, 0.0, 1.0);
        wm = wm * 0.75 + clamp((texture(uNoise, vec3(q.xz / 900.0, 0.71)).r - 0.5) / 0.34, 0.0, 1.0) * 0.25;
        float cl = smoothstep(1.0 - uCover, 1.0 - uCover + 0.35, wm);
        if (cl <= 0.0) return 0.0;
        // cumulus : dessous plat, sommet en dôme (plus haut au centre du nuage qu'au bord), plus large que haut
        float topF = mix(0.15, 1.0, sqrt(cl) * mix(0.6 + 0.4 * wm, 1.0, uCover * uCover));   // dôme arrondi, pas de pointe
        float prof = smoothstep(0.0, 0.05, hf) * (1.0 - smoothstep(topF * 0.55, topF, hf));
        float n3 = clamp((texture(uNoise, q / 900.0 + vec3(0.0, hf * 0.1, 0.0)).r - 0.5) / 0.34, 0.0, 1.0);
        float d = cl * prof - (1.0 - n3) * (0.35 + 0.35 * (1.0 - cl)) * (1.0 - hf * 0.3);
        if (d <= 0.0) return 0.0;
        if (fine) { float e1 = 1.0 - clamp((texture(uNoise, q / 320.0 + vec3(0.0, -uTime * 0.0006, 0.0)).g - 0.3) / 0.36, 0.0, 1.0), e2 = 1.0 - clamp((texture(uNoise, q / 95.0).g - 0.3) / 0.36, 0.0, 1.0);
          d -= (e1 * 0.75 + e2 * 0.25 * gFar) * mix(0.45, 0.2, hf) * (1.0 - d) * mix(1.0, 0.6, 1.0 - gFar); }
        return clamp(d, 0.0, 1.0) * uDens;
      }
      void main(){
        vec3 ro = cameraPosition, rd = normalize(vW - cameraPosition);
        float t0, t1;
        oCol = vec4(0.0); oDst = vec4(0.0);
        float sLo = uBase - 0.3 * (uTop - uBase), sHi = uBase + 2.0 * (uTop - uBase);   // la couche entière (bases et tours comprises)
        if (abs(rd.y) < 1e-4) { if (ro.y < sLo || ro.y > sHi) return; t0 = 0.0; t1 = uMaxD; }
        else { float a = (sLo - ro.y) / rd.y, b = (sHi - ro.y) / rd.y; t0 = max(min(a, b), 0.0); t1 = min(max(a, b), uMaxD); }
        if (t1 <= t0) return;
        float mu = dot(rd, uSun);
        float ph = min(6.0, mix(hg(mu, 0.7), hg(mu, -0.2), 0.35));
        float jit = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715))));
        float t = t0, T = 1.0, tD = -1.0, fineLeft = 0.0; vec3 L = vec3(0.0);
        float dt = max(12.0, t0 * 0.012); t += dt * jit;
        for (int i = 0; i < 160; i++) {
          if (float(i) >= uSteps || t > t1) break;
          vec3 p = ro + rd * t;
          gFar = 1.0 - smoothstep(4000.0, 12000.0, t);   // au loin, pas de détail plus fin qu'un pixel (pas de grain)
          float d = dens(p, true);
          // Entrée dans un nuage après un grand pas : on recule et on avance finement (pas de rayures)
          bool back = d > 0.002 && fineLeft <= 0.0 && dt > 30.0 && t > t0 + dt;
          if (back) { t -= dt * (0.6 + 0.35 * jit); fineLeft = 6.0; dt = max(9.0, t * 0.0065); }
          else {
            if (d > 0.002) {
              // Lumière du soleil à travers le nuage (de plus en plus loin)
              float od = 0.0, s = 0.0, lk = t > 2000.0 ? 2.0 : 1.0;
              for (int j = 1; j <= 4; j++) { float l = float(j * j) * 18.0 * lk; od += dens(p + uSun * (s + l * 0.5), false) * l; s += l; }
              float hf = clamp((p.y - uBase) / (1.6 * (uTop - uBase)), 0.0, 1.0);
              float sig = 0.062 * d;
              float beer = exp(-od * 0.006) * 0.75 + exp(-od * 0.0015) * 0.25;
              float powder = 1.0 - exp(-d * 8.0);
              vec3 S = uLight * beer * ph * mix(0.5, 1.0, powder) * 3.2 + mix(uAmbBot, uAmbTop, hf) * 1.4;
              float tr = exp(-sig * dt);
              L += T * S * (1.0 - tr);
              T *= tr;
              if (tD < 0.0 && T < 0.55) tD = t;
            }
            t += dt; fineLeft -= 1.0;
            dt = (d > 0.002 || fineLeft > 0.0 ? max(9.0, t * 0.0065) : max(30.0, t * 0.035)) * (0.7 + 0.6 * fract(jit + float(i) * 0.618034));
          }
          if (T < 0.015) break;
        }
        float alpha = 1.0 - T;
        if (alpha < 0.003) return;
        float tm = tD > 0.0 ? tD : t0;
        // Air entre l'œil et le nuage : les nuages lointains se fondent dans l'horizon
        float hz = 1.0 - exp(-tm / 6500.0);
        vec3 col = mix(L / alpha, uHaze, hz * 0.85);
        alpha *= 1.0 - smoothstep(0.3, 1.0, tm / uMaxD);
        oCol = vec4(col * alpha, alpha); oDst = vec4(tm, 0.0, 0.0, 1.0);
      }`
  });
  // Affichage : l'image calculée à moitié de la taille, agrandie, avec la profondeur du nuage (devant/derrière les objets)
  const mat = new THREE.ShaderMaterial({
    uniforms, transparent: true, depthWrite: false, depthTest: true, fog: false, side: THREE.BackSide,
    blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor, blendSrcAlpha: THREE.OneFactor, blendDstAlpha: THREE.OneMinusSrcAlphaFactor,
    vertexShader: 'varying vec3 vW; void main(){ vec4 w = modelMatrix * vec4(position, 1.0); vW = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }',
    fragmentShader: `uniform sampler2D uCol; uniform sampler2D uDst; uniform vec2 uRes; uniform mat4 projectionMatrix; varying vec3 vW;
      void main(){
        vec2 uv = gl_FragCoord.xy / uRes, o = 0.35 / max(uRes, vec2(1.0));
        vec4 c = texture2D(uCol, uv) * 0.4 + (texture2D(uCol, uv + vec2(o.x, o.y)) + texture2D(uCol, uv + vec2(-o.x, o.y)) + texture2D(uCol, uv + vec2(o.x, -o.y)) + texture2D(uCol, uv + vec2(-o.x, -o.y))) * 0.15;
        if (c.a < 0.004) discard;
        float dist = texture2D(uDst, uv).r;
        vec3 rd = normalize(vW - cameraPosition);
        vec4 cp = projectionMatrix * viewMatrix * vec4(cameraPosition + rd * max(dist, 0.5), 1.0);
        gl_FragDepth = clamp(cp.z / cp.w * 0.5 + 0.5, 0.0, 0.9999999);
        gl_FragColor = vec4(c.rgb / c.a, 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
        gl_FragColor = vec4(gl_FragColor.rgb * c.a, c.a);
      }`
  });
  const geo = new THREE.SphereGeometry(700, 48, 24);
  const m = new THREE.Mesh(geo, mat);
  m.name = '__volClouds'; m.renderOrder = 2; m.frustumCulled = false;
  const mm = new THREE.Mesh(geo, march); mm.frustumCulled = false; mm.matrixAutoUpdate = false; mm.matrixWorldAutoUpdate = false;
  const ms = new THREE.Scene(); ms.add(mm); m.userData.march = march;
  const rts = {}, prevClear = new THREE.Color(), size = new THREE.Vector2();
  m.onBeforeRender = (renderer, scene, camera) => {
    const cur = renderer.getRenderTarget();
    if (cur) size.set(cur.width, cur.height); else renderer.getDrawingBufferSize(size);
    const key = cur ? 'rt' : 'screen', k = cur ? 2 : 1, w = Math.max(32, Math.ceil(size.x / k)), h = Math.max(32, Math.ceil(size.y / k));   // pleine résolution à l'écran (carte graphique dédiée)
    let rt = rts[key];
    if (!rt) rt = rts[key] = new THREE.WebGLRenderTarget(w, h, { count: 2, type: THREE.HalfFloatType, depthBuffer: false, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter });
    else if (rt.width !== w || rt.height !== h) rt.setSize(w, h);
    mm.matrixWorld.copy(m.matrixWorld);
    const prevAlpha = renderer.getClearAlpha(); renderer.getClearColor(prevClear);
    const prevAuto = renderer.autoClear;
    renderer.setRenderTarget(rt); renderer.setClearColor(0x000000, 0); renderer.clear(true, false, false);
    renderer.autoClear = false;
    try { renderer.render(ms, camera); } finally {
      renderer.autoClear = prevAuto; renderer.setClearColor(prevClear, prevAlpha); renderer.setRenderTarget(cur);
      if (camera.viewport !== undefined) renderer.state.viewport(camera.viewport);
    }
    uniforms.uCol.value = rt.textures[0]; uniforms.uDst.value = rt.textures[1]; uniforms.uRes.value.copy(size);
  };
  m.userData.freeGpu = () => { for (const k in rts) { rts[k].dispose(); delete rts[k]; } };
  return m;
}
/** Pluie : traits plus clairs en bas qu'en haut (flou de mouvement), poussés par le vent ; neige : flocons qui ondulent. */
function makeRain(snow) {
  const N = snow ? 2600 : 7000;
  const g = new THREE.BufferGeometry();
  const pos = new Float32Array(N * (snow ? 3 : 6));
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  let obj;
  if (snow) obj = new THREE.Points(g, new THREE.PointsMaterial({ color: 0xffffff, size: 0.16, transparent: true, opacity: 0.9, depthWrite: false, map: glowTexture('rgba(255,255,255,1)', 'rgba(255,255,255,0)') }));
  else {
    const col = new Float32Array(N * 8);
    for (let i = 0; i < N; i++) { const a = 0.16 + Math.random() * 0.3; col.set([0.7, 0.76, 0.82, 0, 0.86, 0.9, 0.95, a], i * 8); }
    g.setAttribute('color', new THREE.BufferAttribute(col, 4));
    obj = new THREE.LineSegments(g, new THREE.LineBasicMaterial({ vertexColors: true, transparent: true, depthWrite: false }));
  }
  obj.frustumCulled = false; obj.name = snow ? '__snow' : '__rain';
  const seeds = new Float32Array(N * 4);
  for (let i = 0; i < N; i++) seeds.set([(Math.random() - 0.5) * 60, Math.random() * 40, (Math.random() - 0.5) * 60, 0.5 + Math.random() * 0.9], i * 4);
  obj.userData = { N, seeds, snow };
  return obj;
}

/** Applique les réglages « Nature » (appelé par applyEnvironment, à chaque changement de l'environnement). */
export function applyNature(world, env) {
  const nat = (env.nature = Object.assign(defaultNature(), env.nature || {}));
  const on = !!nat.realistic;
  if (world.sky) world.sky.visible = !on;
  if (!on) {
    for (const k of ['physSky', 'night', 'stars', 'moon', 'moonGlow', 'sunGlow', 'sunDisc', 'flareAnchor', 'clouds', 'vol', 'rain', 'snow']) if (world[k]) world[k].visible = false;
    world.nature = null;
    return;
  }
  if (!world.physSky) {
    world.physSky = new Sky(); world.physSky.scale.setScalar(1800); world.physSky.name = '__physSky';
    world.physSky.material.fog = false;
    world.stars = makeStars();
    world.moon = makeMoon();
    world.sunDisc = makeSunDisc();
    world.moonGlow = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTexture('rgba(200,215,255,0.5)', 'rgba(200,215,255,0)'), transparent: true, depthWrite: false, fog: false, blending: THREE.AdditiveBlending }));
    world.moonGlow.scale.setScalar(380); world.moonGlow.name = '__moonGlow'; world.moonGlow.renderOrder = -1.7;
    world.sunGlow = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTexture('rgba(255,244,225,0.9)', 'rgba(255,200,140,0)'), transparent: true, depthWrite: false, fog: false, blending: THREE.AdditiveBlending }));
    world.sunGlow.scale.setScalar(340); world.sunGlow.name = '__sunGlow'; world.sunGlow.renderOrder = -1.8;
    // Reflets d'objectif quand on regarde le soleil
    world.flare = new Lensflare();
    const ring = flareTexture(true), dot = flareTexture(false);
    world.flare.addElement(new LensflareElement(dot, 90, 0.6));
    world.flare.addElement(new LensflareElement(dot, 50, 0.85));
    world.flareAnchor = new THREE.Object3D(); world.flareAnchor.name = '__flare'; world.flareAnchor.add(world.flare);
    world.clouds = makeClouds();
    world.vol = makeVolClouds();
    world.night = makeNightDome();
    world.rain = makeRain(false); world.snow = makeRain(true);
    // Ciel, astres et nuages : un groupe qui suit la caméra (on peut voler des kilomètres sans sortir du ciel)
    world.skyRoot = new THREE.Group(); world.skyRoot.name = '__skyRoot';
    world.skyRoot.add(world.physSky, world.night, world.stars, world.moonGlow, world.moon, world.sunGlow, world.sunDisc, world.flareAnchor, world.clouds, world.vol);
    world.scene.add(world.skyRoot, world.rain, world.snow);
  }
  world.physSky.visible = true;
  world.nature = { nat, clock: +nat.time || 0, flash: 0, nextFlash: 4, envKey: '', envAt: 0, windOverride: null, gust: 1 };
  updateSky(world);
}

function sunVector(timeH, azimuthDeg) {
  // Jour de 6 h à 20 h (le soleil se couche vers 20 h), nuit de 20 h à 6 h
  const day = ((timeH % 24) + 24) % 24;
  const elev = day >= 6 && day <= 20
    ? Math.sin(((day - 6) / 14) * Math.PI) * (68 * Math.PI / 180)
    : -Math.sin((((day - 20 + 24) % 24) / 10) * Math.PI) * (40 * Math.PI / 180);
  const az = ((azimuthDeg - 90 + ((day - 6) / 14) * 180) * Math.PI) / 180;
  return new THREE.Vector3(Math.cos(elev) * Math.sin(az), Math.sin(elev), Math.cos(elev) * Math.cos(az)).normalize();
}

// Étalonnage « heure dorée » du ciel : près de l'horizon, le ciel physique devient orangé quand le soleil est bas
// (le modèle de base reste gris-bleu et sature en blanc autour du soleil). Le reflet du ciel (sable mouillé, mer) suit.
function gradeSky(sky) {
  const m = sky.material;
  if (m.userData.graded) return;
  m.uniforms.uGrade = { value: new THREE.Vector3(1, 1, 1) };
  m.fragmentShader = 'uniform vec3 uGrade;\n' + m.fragmentShader.replace('gl_FragColor = vec4( retColor, 1.0 );',
    'retColor *= mix(vec3(1.0), uGrade, 1.0 - smoothstep(-0.08, 0.55, direction.y));\n\t\t\tgl_FragColor = vec4( retColor, 1.0 );');
  m.needsUpdate = true; m.userData.graded = true;
}
function updateSky(world) {
  const N = world.nature; if (!N) return;
  const nat = N.nat, W = WEATHER[nat.weather] || WEATHER.clair;
  const sun = sunVector(N.clock, +nat.azimuth || 200);
  const u = world.physSky.material.uniforms;
  u.sunPosition.value.copy(sun);
  gradeSky(world.physSky);
  {
    const g = THREE.MathUtils.smoothstep(sun.y, -0.04, 0.03) * (1 - THREE.MathUtils.smoothstep(sun.y, 0.08, 0.32)) * (1 - W.clouds);
    u.uGrade.value.set(1 + 0.28 * g, 1 - 0.16 * g, 1 - 0.42 * g);
  }
  const dusk = (1 - THREE.MathUtils.smoothstep(sun.y, 0.0, 0.3)) * (1 - W.clouds); // air plus chargé au coucher : ciel orangé
  // coucher : ciel plus saturé (peu de voile blanc), horizon orangé, halo doré autour du soleil
  u.turbidity.value = W.turbidity + dusk * 2.2; u.rayleigh.value = W.rayleigh + dusk * 2.1; u.mieCoefficient.value = 0.005 + dusk * 0.006; u.mieDirectionalG.value = 0.82 + dusk * 0.06;
  const dayK = THREE.MathUtils.smoothstep(sun.y, -0.12, 0.12); // 0 la nuit, 1 le jour
  const lowK = 1 - THREE.MathUtils.smoothstep(sun.y, 0.02, 0.4); // soleil bas : lumière chaude
  // Lumière principale : le soleil le jour, la lune la nuit
  const moonDir = sun.clone().multiplyScalar(-1); moonDir.y = Math.abs(moonDir.y) * 0.8 + 0.15; moonDir.normalize();
  const light = world.sun;
  const dir = dayK > 0.02 ? sun : moonDir;
  light.position.copy(dir).multiplyScalar(80);
  const warm = new THREE.Color('#fff3df').lerp(new THREE.Color('#ff9a52'), lowK);
  // tout près de l'horizon : lumière dorée puis rouge orangé (heure dorée)
  warm.lerp(new THREE.Color('#ff6a24'), (1 - THREE.MathUtils.smoothstep(sun.y, 0.0, 0.16)) * 0.75);
  light.color.copy(dayK > 0.02 ? warm : new THREE.Color('#9fb6ff'));
  const goldK = lowK * dayK * (1 - W.clouds); N.goldK = goldK;
  light.intensity = (dayK > 0.02 ? 3.2 * dayK * (1 + 0.7 * goldK) : 0.35) * W.light + N.flash * 4;
  world.hemi.intensity = (0.15 + 0.85 * dayK) * (0.55 + 0.45 * W.light) * 0.9 * (1 - 0.5 * goldK) + N.flash * 2.5;
  const hi = THREE.MathUtils.smoothstep(sun.y, 0.12, 0.5) * (1 - W.clouds * 0.9);
  world.hemi.intensity *= 1 - 0.55 * hi; light.intensity *= 1 + 0.35 * hi;
  world.hemi.color.set('#bcd4ff').lerp(new THREE.Color('#ffc895'), lowK * dayK);
  // Étoiles, lune, nuages
  world.stars.visible = nat.stars !== false;
  const starA = (1 - dayK) * (1 - W.clouds * 0.85), tw = world.waterTime || 0;
  world.stars.children.forEach((p, i) => { p.material.opacity = starA * (i ? 0.88 + 0.12 * Math.sin(tw * 2.3) : 0.8 + 0.2 * Math.sin(tw * 3.7 + 1)); });
  // Halo du soleil et reflets d'objectif (cachés par les nuages et la nuit)
  const sunVis = THREE.MathUtils.smoothstep(sun.y, -0.03, 0.05) * (1 - W.clouds * 0.9);
  world.sunGlow.visible = sunVis > 0.01; world.flareAnchor.visible = sunVis > 0.2;
  world.sunGlow.position.copy(sun).multiplyScalar(1250);
  world.sunGlow.material.opacity = sunVis * (0.18 + 0.45 * lowK);
  world.sunGlow.material.color.copy(warm);
  // Disque du soleil : orangé et aplati près de l'horizon, moins éblouissant quand il est bas
  const sd = world.sunDisc, su = sd.material.uniforms;
  sd.visible = sunVis > 0.01;
  sd.position.copy(sun).multiplyScalar(1250); sd.lookAt(world.skyRoot.position);
  su.uFlat.value = 1 - 0.2 * (1 - THREE.MathUtils.smoothstep(sun.y, 0.0, 0.1));
  su.uK.value = sunVis * (0.1 + 0.9 * THREE.MathUtils.smoothstep(sun.y, 0.0, 0.3));
  su.uColor.value.set('#fff7ec').lerp(new THREE.Color('#ff6a2a'), Math.pow(lowK, 1.6));
  world.flareAnchor.position.copy(sun).multiplyScalar(1250);
  world.moon.visible = nat.moon !== false && moonDir.y > -0.05;
  world.moon.position.copy(moonDir).multiplyScalar(1300); world.moon.lookAt(world.skyRoot.position);
  const mu = world.moon.material.uniforms, mp = ((+nat.moonPhase || 0.42) % 1) * Math.PI * 2;
  mu.uL.value.set(Math.sin(mp), 0.08, -Math.cos(mp)); mu.uDay.value = dayK;
  mu.uOpacity.value = (1 - dayK * 0.8) * (1 - W.clouds * 0.7);
  world.moonGlow.visible = world.moon.visible; world.moonGlow.position.copy(world.moon.position);
  world.moonGlow.material.opacity = (1 - dayK) * (1 - W.clouds * 0.6) * 0.22;
  const nu = world.night.material.uniforms;
  world.night.visible = dayK < 0.999;
  nu.uNight.value = 1 - dayK; nu.uMoon.value.copy(moonDir);
  nu.uTwilight.value = THREE.MathUtils.smoothstep(sun.y, -0.25, -0.02) * (1 - W.clouds * 0.8);
  world.clouds.visible = nat.clouds !== false;
  const cu = world.clouds.material.uniforms;
  cu.uCover.value = W.clouds; cu.uSun.value.copy(sun);
  cu.uLight.value.copy(warm).multiplyScalar((0.12 + 0.88 * dayK) * (0.35 + 0.65 * W.light)).lerp(new THREE.Color('#8a94a6').multiplyScalar(0.3 + 0.7 * W.light), W.clouds * 0.85);
  cu.uDark.value = 0.25 + 0.75 * dayK;
  // Vent : réglage de la scène x météo, ou imposé par un script (setWind)
  const wo = N.windOverride, wSpeed = wo ? wo.speed : (nat.wind == null ? 7 : +nat.wind) * (W.wind ?? 1), wDir = ((wo ? wo.dir : (nat.windDir == null ? 220 : +nat.windDir)) * Math.PI) / 180;
  N.wind = { speed: wSpeed, dir: wDir, x: Math.sin(wDir) * wSpeed, z: Math.cos(wDir) * wSpeed };
  // Nuages en volume
  const volOn = nat.clouds !== false && nat.volumetric !== false;
  world.vol.visible = volOn; cu.uVol.value = volOn ? 1 : 0;
  const vu = world.vol.material.uniforms, base = (+nat.cloudBase || 380) * (1 - 0.3 * Math.max(0, W.clouds - 0.6) / 0.4);
  vu.uCover.value = Math.min(0.97, 0.22 + W.clouds * 0.66); vu.uBase.value = base; vu.uTop.value = base + 300 + 560 * W.clouds;
  vu.uDens.value = 0.8 + 0.9 * W.clouds; vu.uSun.value.copy(dayK > 0.02 ? sun : moonDir);
  vu.uLight.value.copy(cu.uLight.value).multiplyScalar(dayK > 0.02 ? 1 : 0.35);
  vu.uAmbTop.value.set(0.42, 0.54, 0.76).lerp(new THREE.Color(0.36, 0.39, 0.44), W.clouds).multiplyScalar((0.04 + 0.96 * dayK) * (0.45 + 0.55 * W.light) + N.flash * 1.5);
  vu.uAmbBot.value.copy(vu.uAmbTop.value).multiplyScalar(0.3);
  vu.uWind.value.set(N.wind.x * 1.6, N.wind.z * 1.6);
  CSH.uCsNoise.value = vu.uNoise.value; CSH.uCsOn.value = volOn && dayK > 0.05 ? 1 : 0; CSH.uCsCover.value = vu.uCover.value;
  CSH.uCsBase.value = vu.uBase.value + (vu.uTop.value - vu.uBase.value) * 0.25; CSH.uCsSun.value.copy(sun);
  // Brouillard de la météo (sauf si la scène a son propre brouillard)
  const envFog = world.env && world.env.fog && world.env.fog.enabled;
  const fc = new THREE.Color('#aebfd0').lerp(new THREE.Color('#d9a27a'), lowK * (1 - W.clouds)).lerp(new THREE.Color('#8d969f'), W.clouds * 0.8)
    .multiplyScalar((0.06 + 0.94 * dayK) * (0.3 + 0.7 * W.light));
  vu.uHaze.value.copy(fc);
  if (!envFog) {
    if (W.fogFar > 0) {
      if (!(world.scene.fog instanceof THREE.Fog)) world.scene.fog = new THREE.Fog(fc, W.fogNear, W.fogFar);
      // visibilité de la météo, sans dépasser la distance d'affichage de la caméra (pas de bord du monde visible)
      const far = Math.min(W.fogFar, (world.camFar || 1e9) * 0.85);
      world.scene.fog.color.copy(fc); world.scene.fog.near = Math.min(W.fogNear, far * 0.25); world.scene.fog.far = far;
    } else world.scene.fog = null;
  }
  world.rain.visible = W.rain > 0; world.snow.visible = W.snow > 0;
  // Force des vagues selon la météo
  const wKey = `${W.waves}|${N.wind.speed.toFixed(1)}|${N.wind.dir.toFixed(2)}`;
  for (const m of waters(world)) if (m.userData.water.key !== wKey) { m.userData.water.key = wKey; setWaves(m, W.waves, N.wind); }
  N.gris = THREE.MathUtils.smoothstep(W.clouds, 0.5, 1) * Math.min(1, W.waves / 2);
  N.rainK = W.rain > 0 ? Math.min(1, W.rain) : 0;
  N.dayK = dayK; N.sun = sun; FLORA_SUN.value = dayK * W.light;
}

// Gouttes placées dans le monde (elles défilent quand on avance) et ramenées autour de la caméra quand elles en sortent
const wrapAround = (v, c, half) => c + ((((v - c + half) % (2 * half)) + 2 * half) % (2 * half)) - half;
function updatePrecip(obj, cam, dt, speed, wind) {
  if (!obj.visible) return;
  const { N, seeds, snow } = obj.userData;
  const pos = obj.geometry.attributes.position.array;
  const cx = cam ? cam.position.x : 0, cy = cam ? cam.position.y : 0, cz = cam ? cam.position.z : 0;
  const wx = wind ? wind.x : 0, wz = wind ? wind.z : 0, t = performance.now() / 1000;
  for (let i = 0; i < N; i++) {
    const L = seeds[i * 4 + 3], fall = snow ? 1.1 + L * 0.5 : (8.5 + L * 2.5) * (0.85 + 0.15 * speed);
    let x = seeds[i * 4] + wx * dt * (snow ? 0.8 : 1), y = seeds[i * 4 + 1] - fall * dt, z = seeds[i * 4 + 2] + wz * dt * (snow ? 0.8 : 1);
    x = wrapAround(x, cx, 30); z = wrapAround(z, cz, 30); y = wrapAround(y, cy + 10, 22);
    seeds[i * 4] = x; seeds[i * 4 + 1] = y; seeds[i * 4 + 2] = z;
    if (snow) { pos[i * 3] = x + Math.sin(t * 1.3 + i) * 0.35; pos[i * 3 + 1] = y; pos[i * 3 + 2] = z + Math.cos(t * 1.1 + i * 0.7) * 0.35; continue; }
    // Trait = chemin de la goutte pendant ~1/20 s (penché par le vent)
    const k = 0.045 + L * 0.03;
    pos[i * 6] = x - wx * k; pos[i * 6 + 1] = y + fall * k; pos[i * 6 + 2] = z - wz * k;
    pos[i * 6 + 3] = x; pos[i * 6 + 4] = y; pos[i * 6 + 5] = z;
  }
  obj.geometry.attributes.position.needsUpdate = true;
}

/**
 * À chaque image : temps qui passe (jour/nuit si daySpeed), vagues, gouttes, pluie, éclairs,
 * et reflets du ciel sur les objets (carte d'environnement), recalculés quand le ciel change.
 */
export function updateNature(world, dt, { camera = null, renderer = null, playing = false } = {}) {
  if (!world) return;
  world.waterList = null;
  world.waterTime = (world.waterTime || 0) + dt;
  FLORA.uTime.value = world.waterTime;
  // Vagues sur la plage : niveau de la première eau, montée selon la houle
  const list = waters(world), sea = list[0];
  FLORA.uShoreOn.value = sea ? 1 : 0;
  if (sea) {
    if (!world.seabedAt || world.waterTime - world.seabedAt > 0.5 || SHORE.world !== world) { world.seabedAt = world.waterTime; SHORE.world = world; updateSeabed(world, sea, list); }
    sea.getWorldPosition(_lvl);
    FLORA.uShoreLevel.value = _lvl.y;
  }
  for (const m of list) {
    const u = m.userData.water.uniforms;
    u.ocT.value += dt * (m.userData.water.oc ? m.userData.water.oc.speed : 1); u.ocTide.value = m.getWorldPosition(_lv2).y; u.ocRain.value = world.nature ? world.nature.rainK || 0 : 0; u.ocGris.value = world.nature ? world.nature.gris || 0 : 0;
  }
  for (const k in SEA) SEA[k].value = sea ? sea.userData.water.uniforms[k].value : SEA[k].value;
  SEA.ocOn.value = sea ? 1 : 0; if (!sea) MIRROR.uMirOn.value = 0;
  if (renderer) updateSim(world, renderer, camera, sea ? dt : 0);
  if (!world.nature) FLORA.uWind.value.set(1.2, 1.2, 0.35);
  if (world.drops) {
    const d = world.drops, pos = d.points.geometry.attributes.position.array;
    let alive = false;
    for (let i = 0; i < d.N; i++) {
      if (d.life[i] <= 0) continue;
      alive = true;
      d.life[i] -= dt; d.vel[i * 3 + 1] -= 9.81 * dt;
      pos[i * 3] += d.vel[i * 3] * dt; pos[i * 3 + 1] += d.vel[i * 3 + 1] * dt; pos[i * 3 + 2] += d.vel[i * 3 + 2] * dt;
      if (d.life[i] <= 0) pos[i * 3 + 1] = -9999;
    }
    if (alive) d.points.geometry.attributes.position.needsUpdate = true;
  }
  const N = world.nature;
  if (!N) { if (camera && world.sun && world.sun.castShadow && world.env && world.env.sun.cascades) { world.sun.position.copy(world.sunBase); followSun(world, camera); world.sun.updateMatrixWorld(); } seaLight(world, list); return; }
  const nat = N.nat, W = WEATHER[nat.weather] || WEATHER.clair;
  if (playing && +nat.daySpeed) N.clock = (N.clock + dt * (+nat.daySpeed) / 60) % 24; // daySpeed = heures par minute de jeu
  // Éclairs pendant l'orage
  if (nat.weather === 'orage' && playing) {
    N.nextFlash -= dt;
    if (N.nextFlash <= 0) { N.flash = 1; N.nextFlash = 3 + Math.random() * 9; }
  }
  N.flash = Math.max(0, N.flash - dt * 6);
  world.clouds.material.uniforms.uTime.value = world.waterTime;
  world.vol.material.uniforms.uTime.value = world.waterTime;
  { const vu = world.vol.material.uniforms; CSH.uCsShift.value.set(vu.uOrigin.value.x + vu.uWind.value.x * world.waterTime, 0, vu.uOrigin.value.z + vu.uWind.value.y * world.waterTime); }
  if (camera && world.skyRoot) { camera.getWorldPosition(world.skyRoot.position); world.skyRoot.updateMatrixWorld(true); }
  if (camera && camera.isPerspectiveCamera) world.camFar = camera.far;
  updateSky(world);
  // Ombres du soleil autour de ce que regarde la caméra (la zone d'ombre suit le joueur), alignées sur les texels (pas de scintillement)
  if (camera && world.sun && world.sun.castShadow) followSun(world, camera);
  // Rafales : le vent varie doucement (arbres, pluie, neige)
  const tw = world.waterTime;
  N.gust = 1 + 0.32 * Math.sin(tw * 0.31) * Math.sin(tw * 1.7 + 1) + 0.12 * Math.sin(tw * 3.1);
  const gw = { x: N.wind.x * N.gust, z: N.wind.z * N.gust };
  FLORA.uWind.value.set(gw.x, gw.z, Math.min(3, N.wind.speed * N.gust / 7));
  updatePrecip(world.rain, camera, dt, W.rain || 1, gw);
  if (W.waves >= 1.6 && camera) {
    world.sprayT = (world.sprayT || 0) - dt;
    if (world.sprayT <= 0) {
      world.sprayT = 0.09;
      const a = Math.random() * Math.PI * 2, r = 12 + Math.random() * 110, x = camera.position.x + Math.cos(a) * r, z = camera.position.z + Math.sin(a) * r;
      const hit = waterAt(world, x, z), st = hit && hit.water.userData.water;
      if (st && hit.height - hit.water.getWorldPosition(_o).y > Math.max(0.3, (+st.def.height || 1) * st.factor * 0.28)) spray(world, x, hit.height, z, gw.x * 1.4, gw.z * 1.4, 1.8);
    }
  }
  seaLight(world, list);
  sousLEau(world, camera, N);
  updatePrecip(world.snow, camera, dt, 1, gw);
  if (renderer) {
    // soleil bas : exposition plus faible, le ciel près du soleil reste orangé au lieu de saturer en blanc (heure dorée)
    const sy = world.physSky ? world.physSky.material.uniforms.sunPosition.value.y : 1;
    const hi = THREE.MathUtils.smoothstep(sy, 0.12, 0.5) * (1 - W.clouds * 0.9);   // plein jour : moins d'ambiance, soleil plus franc
    const golden = THREE.MathUtils.smoothstep(sy, -0.02, 0.04) * (1 - THREE.MathUtils.smoothstep(sy, 0.06, 0.3));
    renderer.toneMappingExposure = (0.42 + 0.18 * (N.dayK ?? 1)) * (1 - 0.32 * golden) * (1 - 0.24 * hi);
    // Reflets : le ciel physique rendu en carte d'environnement, au plus deux fois par seconde
    const key = `${N.sun.x.toFixed(2)}|${N.sun.y.toFixed(2)}|${nat.weather}|${(N.dayK ?? 1).toFixed(2)}`;
    const now = performance.now();
    if (key !== N.envKey && now - N.envAt > 500) {
      N.envKey = key; N.envAt = now;
      if (!world.pmrem) world.pmrem = new THREE.PMREMGenerator(renderer);
      if (!world.envScene) {
        world.envScene = new THREE.Scene(); world.envSky = new Sky(); world.envSky.scale.setScalar(1000);
        world.envNight = new THREE.Mesh(new THREE.SphereGeometry(900, 32, 16), world.night.material);
        world.envScene.add(world.envSky, world.envNight);
      }
      world.envNight.visible = world.night.visible;
      const a = world.envSky.material.uniforms, b = world.physSky.material.uniforms;
      gradeSky(world.envSky);
      for (const k of ['turbidity', 'rayleigh', 'mieCoefficient', 'mieDirectionalG']) a[k].value = b[k].value;
      if (b.uGrade) a.uGrade.value.copy(b.uGrade.value);
      a.sunPosition.value.copy(b.sunPosition.value);
      const old = world.envRT;
      world.envRT = world.pmrem.fromScene(world.envScene, 0, 0.1, 2000);
      world.scene.environment = world.envRT.texture;
      world.scene.environmentIntensity = (0.3 + 0.7 * (N.dayK ?? 1)) * (1 - W.clouds * 0.65) * (0.4 + 0.6 * W.light) * (1 - 0.45 * (N.goldK || 0)) * (1 - 0.6 * hi);
      if (old) old.dispose();
    }
  }
}

/** La zone d'ombre du soleil suit ce que regarde la caméra. */
function followSun(world, camera) {
  const c = camera.getWorldPosition(_shC), fw = camera.getWorldDirection(_shF);
  fw.y = 0; if (fw.lengthSq() > 1e-6) c.addScaledVector(fw.normalize(), 16);
  // par pas de 32 texels (un demi-mètre) : entre deux pas, l'ombre déjà dessinée reste bonne (sc3d-shadows.js)
  const texel = 32 * 60 / 4096;
  c.x = Math.round(c.x / texel) * texel; c.z = Math.round(c.z / texel) * texel; c.y = 0;
  world.sun.target.position.copy(c); world.sun.target.updateMatrixWorld();
  world.sun.position.add(c);
  if (world.sun.shadow.mapSize.x < 4096) { world.sun.shadow.mapSize.set(4096, 4096); if (world.sun.shadow.map) { world.sun.shadow.map.dispose(); world.sun.shadow.map = null; } }
  world.sun.shadow.normalBias = 0.03;
}

/** Lumière de l'eau et du sable : celle du soleil (ou de la lune) de la scène. */
function seaLight(world, list) {
  const L = world.sun; if (!L) return;
  _o.setFromMatrixPosition(L.target.matrixWorld); _c.copy(L.position).sub(L.target.position); if (_c.lengthSq() < 1e-6) _c.set(0, 1, 0); _c.normalize();
  const k = L.visible === false ? 0 : L.intensity * 0.513;
  for (const u of [...list.map(m => m.userData.water.uniforms), SEA]) { u.ocLight.value.set(L.color.r * k, L.color.g * k, L.color.b * k); u.ocLDir.value.copy(_c); }
}

/** Caméra sous la surface : brume bleu-vert qui s'épaissit avec la profondeur, pluie cachée. */
function sousLEau(world, camera, N) {
  const hit = camera && waterAt(world, camera.position.x, camera.position.z);
  const under = !!(hit && camera.position.y < hit.height - 0.08);
  world.underwater = under;
  if (under) {
    if (!world.uwFog) world.uwFog = new THREE.Fog(0x0b3a44, 0.5, 42);
    if (world.scene.fog !== world.uwFog) { world.uwSaved = world.scene.fog; world.scene.fog = world.uwFog; }
    const depth = hit.height - camera.position.y, k = (0.12 + 0.88 * (N.dayK ?? 1)) * Math.exp(-depth / 45);
    world.uwFog.color.setRGB(0.03 * k, 0.24 * k, 0.28 * k); world.uwFog.near = 0.3; world.uwFog.far = Math.max(16, 48 - depth * 0.4);   // (la météo réécrit la brume à chaque image)
    world.rain.visible = world.snow.visible = false;
    // sous l'eau on ne voit pas le ciel au loin : fond de la couleur de l'eau
    if (world.skyRoot) world.skyRoot.visible = false;
    if (!world.uwBg) world.uwBg = new THREE.Color();
    world.uwBg.copy(world.uwFog.color); world.scene.background = world.uwBg;
  } else if (world.uwFog && world.scene.fog === world.uwFog) {
    world.scene.fog = world.uwSaved || null;
    if (world.skyRoot) world.skyRoot.visible = true;
    if (world.scene.background === world.uwBg) world.scene.background = null;
  }
}
export function isUnderwater(world) { return !!(world && world.underwater); }
export function setWeather(world, w) {
  if (!world.nature || !WEATHER[w]) return false;
  world.nature.nat.weather = w; updateSky(world);
  return true;
}
export function setTime(world, h) {
  if (!world.nature) return false;
  world.nature.clock = ((+h % 24) + 24) % 24; updateSky(world);
  return true;
}
export function timeOfDay(world) { return world.nature ? world.nature.clock : null; }
export function setWaveHeight(world, h, name = '') {
  for (const m of waters(world)) {
    if (name && m.name !== name) continue;
    m.userData.water.def.height = Math.max(0, +h || 0);
    setWaves(m, m.userData.water.factor);
  }
}
export function setWavesOn(world, on, name = '') {
  for (const m of waters(world)) {
    if (name && m.name !== name) continue;
    m.userData.water.def.waves = !!on;
    setWaves(m, m.userData.water.factor);
  }
}

/** Vent : vitesse en m/s, direction en degrés (vers où il souffle). Sans argument « dir », garde la direction actuelle. */
export function setWind(world, speed, dirDeg) {
  const N = world.nature; if (!N) return false;
  const cur = N.wind || { speed: 7, dir: 0 };
  N.windOverride = { speed: Math.max(0, +speed || 0), dir: dirDeg == null || dirDeg === '' ? (cur.dir * 180) / Math.PI : +dirDeg };
  updateSky(world);
  return true;
}
/** Vent du moment (avec les rafales) : { x, z, speed, dir } (m/s, degrés). */
export function windAt(world) {
  const N = world && world.nature;
  if (!N || !N.wind) return { x: 0, z: 0, speed: 0, dir: 0 };
  const g = N.gust || 1;
  return { x: N.wind.x * g, z: N.wind.z * g, speed: N.wind.speed * g, dir: (N.wind.dir * 180) / Math.PI };
}

// ---------------------------------------------------------------- Végétation et sol : arbres générés, terrain détaillé, vagues sur la plage
/** Uniformes partagés par tous les arbres et terrains : temps, vent (x, z, force), niveau de la mer et vagues sur la plage. */
const SHORE = { key: '', tex: null, F: null, world: null };
/** Réglages de la mer partagés avec le sable (première eau de la scène), et son image miroir pour le sable mouillé. */
const SEA = oceanUniforms();
const MIRROR = { uMir: { value: null }, uMirMat: { value: new THREE.Matrix4() }, uMirOn: { value: 0 } };
/** Fond et rivage : les hauteurs du premier terrain et la distance à la côte, en texture (recalculées quand on sculpte). */
function updateSeabed(world, sea, list) {
  let ter = null;
  world.scene.traverse(o => { if (!ter && o.isMesh && o.visible && o.userData.def && o.userData.def.kind === 'terrain' && o.userData.def.terrain) ter = o; });
  const level = sea.getWorldPosition(_o).y;
  let F = null;
  if (ter) {
    const t = ter.userData.def.terrain, pos = ter.geometry.attributes.position, n = Math.round(Math.sqrt(pos.count)), size = +t.size || 60;
    ter.updateWorldMatrix(true, false);
    const e = ter.matrixWorld.elements, sy = Math.hypot(e[4], e[5], e[6]), sx = Math.hypot(e[0], e[1], e[2]);
    const key = [ter.geometry.uuid, pos.version, n, level.toFixed(3), e.map(v => v.toFixed(3)).join()].join('|');
    if (key !== SHORE.key && n * n === pos.count) {
      SHORE.key = key;
      const H = new Float32Array(n * n); for (let k = 0; k < n * n; k++) H[k] = pos.getY(k);
      const f = shoreField(H, n, (size * sx) / (n - 1), e[13], sy, level, e[0] / sx, -e[2] / sx);
      if (SHORE.tex) SHORE.tex.dispose();
      SHORE.tex = new THREE.DataTexture(f.data, n, n, THREE.RGBAFormat, THREE.FloatType); SHORE.tex.needsUpdate = true;
      SHORE.F = { on: true, n, size, y: e[13], sy, data: f.data, off: f.off, level, inv: ter.matrixWorld.clone().invert() };
    }
    F = SHORE.F;
  } else SHORE.key = '';
  for (const m of list) {
    const st = m.userData.water, u = st.uniforms, lv = m.getWorldPosition(_o).y;
    u.ocTerOn.value = F ? (Math.abs(lv - F.level) < 0.05 ? 1 : 2) : 0;
    if (F) { u.ocTer.value = SHORE.tex; u.ocTerInv.value = F.inv; u.ocTerInfo.value.set(F.size, F.n - 1, F.y, F.sy); }
    if (st.field !== F) { st.field = F; setWaves(m, st.factor); }
  }
}
export const FLORA_SUN = { value: 1 };
const CSH = { uCsNoise: { value: null }, uCsOn: { value: 0 }, uCsCover: { value: 0.3 }, uCsBase: { value: 500 }, uCsSun: { value: new THREE.Vector3(0, 1, 0) }, uCsShift: { value: new THREE.Vector3() } };
export const FLORA = {
  uTime: { value: 0 }, uWind: { value: new THREE.Vector3(1.2, 1.2, 0.35) },
  uShoreOn: { value: 0 }, uShoreLevel: { value: 0 }
};
export const TREE_SPECIES = [['chene', 'Chêne'], ['bouleau', 'Bouleau'], ['pin', 'Pin'], ['sapin', 'Sapin'], ['palmier', 'Palmier']];
export function defaultTree() { return { species: 'chene', seed: 1, height: 9 }; }
const TREES = {
  chene: { trunk: 0.42, depth: 4, kids: [5, 3, 3, 2], angle: [0.85, 0.65, 0.6, 0.55], lenK: [0.5, 0.62, 0.6, 0.6], up: 0.22, droop: 0, wobble: 0.5, rad: 0.028, leaf: 'feuillu', leafSize: 1.45, leafN: 8, bark: 'chene', sides: 10 },
  bouleau: { trunk: 0.42, depth: 3, kids: [6, 3, 3], angle: [0.55, 0.6, 0.7], lenK: [0.42, 0.55, 0.6], up: 0.35, droop: 0.35, wobble: 0.35, rad: 0.016, leaf: 'bouleau', leafSize: 1.0, leafN: 9, bark: 'bouleau', sides: 8 },
  pin: { trunk: 0.66, depth: 3, kids: [6, 3, 2], angle: [1.05, 0.7, 0.6], lenK: [0.3, 0.6, 0.6], up: 0.5, droop: 0, wobble: 0.45, rad: 0.022, leaf: 'aiguilles', leafSize: 1.4, leafN: 7, bark: 'pin', sides: 9 },
  sapin: { conic: true, rad: 0.022, leaf: 'aiguilles', leafSize: 1.7, bark: 'sapin', sides: 9 },
  palmier: { palm: true, rad: 0.028, bark: 'palmier', sides: 10 }
};
function canvasTex(w, h, draw, srgb = true) {
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  draw(c.getContext('2d'), w, h);
  const t = new THREE.CanvasTexture(c);
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 8;
  return t;
}
const TEX = {};
function barkTexture(kind) {
  if (TEX['b' + kind]) return TEX['b' + kind];
  const rnd = rand(kind.length * 977 + 3);
  return (TEX['b' + kind] = canvasTex(256, 512, (g, w, h) => {
    const base = { chene: '#4a3b2c', bouleau: '#e6e2d8', pin: '#7a4a2e', sapin: '#52463d', palmier: '#7b6a55' }[kind];
    g.fillStyle = base; g.fillRect(0, 0, w, h);
    if (kind === 'bouleau') {
      for (let i = 0; i < 160; i++) { g.fillStyle = `rgba(30,28,26,${0.35 + rnd() * 0.5})`; g.fillRect(rnd() * w, rnd() * h, 6 + rnd() * 40, 1 + rnd() * 4); }
      for (let i = 0; i < 400; i++) { g.fillStyle = `rgba(180,170,150,${rnd() * 0.3})`; g.fillRect(rnd() * w, rnd() * h, 2 + rnd() * 20, 1); }
    } else if (kind === 'palmier') {
      for (let y = 0; y < h; y += 10 + rnd() * 8) { g.fillStyle = `rgba(40,32,24,${0.4 + rnd() * 0.3})`; g.fillRect(0, y, w, 2 + rnd() * 3); g.fillStyle = 'rgba(160,140,110,0.25)'; g.fillRect(0, y + 4, w, 3); }
    } else if (kind === 'pin') {
      for (let i = 0; i < 260; i++) { const x = rnd() * w, y = rnd() * h; g.fillStyle = `rgba(${150 + rnd() * 50},${80 + rnd() * 30},${45 + rnd() * 20},0.55)`; g.fillRect(x, y, 10 + rnd() * 26, 6 + rnd() * 18); g.fillStyle = 'rgba(30,18,12,0.6)'; g.fillRect(x, y, 10 + rnd() * 26, 1.5); }
    } else {
      // Écorce fissurée en long
      for (let i = 0; i < 90; i++) {
        let x = rnd() * w; g.strokeStyle = `rgba(15,10,6,${0.45 + rnd() * 0.4})`; g.lineWidth = 1 + rnd() * 3;
        g.beginPath(); g.moveTo(x, 0); for (let y = 0; y < h; y += 16) { x += (rnd() - 0.5) * 10; g.lineTo(x, y); } g.stroke();
      }
      for (let i = 0; i < 500; i++) { g.fillStyle = `rgba(${110 + rnd() * 50},${95 + rnd() * 40},${75 + rnd() * 30},${rnd() * 0.25})`; g.fillRect(rnd() * w, rnd() * h, 2 + rnd() * 8, 6 + rnd() * 30); }
    }
  }));
}
function leafTexture(kind) {
  if (TEX['l' + kind]) return TEX['l' + kind];
  const rnd = rand(kind.length * 331 + 9);
  return (TEX['l' + kind] = canvasTex(256, 256, (g, w, h) => {
    g.clearRect(0, 0, w, h);
    if (kind === 'aiguilles') {
      // Rameau d'aiguilles
      g.strokeStyle = '#4a3a28'; g.lineWidth = 3; g.beginPath(); g.moveTo(128, 250); g.lineTo(128, 10); g.stroke();
      for (let i = 0; i < 760; i++) {
        const y = 14 + rnd() * 236, side = rnd() < 0.5 ? -1 : 1, L = (24 + rnd() * 26) * (0.55 + 0.45 * (y / 256)), a = side * (0.6 + rnd() * 0.5);
        const v = 0.7 + rnd() * 0.5; g.strokeStyle = `rgb(${32 * v},${70 * v},${40 * v})`; g.lineWidth = 2.6;
        g.beginPath(); g.moveTo(128, y); g.lineTo(128 + Math.sin(a) * L, y - Math.cos(a) * L * 0.6); g.stroke();
      }
    } else if (kind === 'palme') {
      g.strokeStyle = '#6b6a2e'; g.lineWidth = 4; g.beginPath(); g.moveTo(128, 256); g.lineTo(128, 0); g.stroke();
      for (let y = 4; y < 252; y += 5) {
        for (const side of [-1, 1]) {
          const L = 120 * Math.sin(Math.PI * Math.min(1, (y + 30) / 300)) * (0.85 + rnd() * 0.15), v = 0.75 + rnd() * 0.4;
          g.strokeStyle = `rgb(${58 * v},${96 * v},${36 * v})`; g.lineWidth = 3;
          g.beginPath(); g.moveTo(128, y); g.quadraticCurveTo(128 + side * L * 0.5, y + 4, 128 + side * L, y + 26 + rnd() * 10); g.stroke();
        }
      }
    } else {
      // Bouquet de feuilles
      const pal = kind === 'bouleau' ? [[96, 142, 52], [120, 160, 60], [78, 120, 42]] : [[52, 92, 34], [70, 112, 40], [40, 76, 28], [88, 120, 44]];
      const N = kind === 'bouleau' ? 240 : 220;
      for (let i = 0; i < N; i++) {
        const r = Math.sqrt(rnd()) * 100, a = rnd() * Math.PI * 2, x = 128 + Math.cos(a) * r, y = 128 + Math.sin(a) * r;
        const c = pal[Math.floor(rnd() * pal.length)], v = 0.7 + rnd() * 0.5 - r / 400;
        const L = kind === 'bouleau' ? 8 + rnd() * 3 : 9 + rnd() * 4;
        g.save(); g.translate(x, y); g.rotate(a + (rnd() - 0.5) * 1.2);
        g.fillStyle = `rgb(${c[0] * v | 0},${c[1] * v | 0},${c[2] * v | 0})`;
        g.beginPath(); g.moveTo(-L, 0); g.quadraticCurveTo(0, -L * 0.75, L, 0); g.quadraticCurveTo(0, L * 0.75, -L, 0); g.fill();
        g.strokeStyle = 'rgba(30,50,20,0.35)'; g.lineWidth = 1; g.beginPath(); g.moveTo(-L, 0); g.lineTo(L, 0); g.stroke();
        g.restore();
      }
    }
  }));
}
// Balancement dans le vent (troncs, branches, feuilles) : même calcul pour tous, décalé selon la place de l'arbre
function swayShader(sh, leaf) {
  sh.uniforms.uFTime = FLORA.uTime; sh.uniforms.uFWind = FLORA.uWind;
  sh.vertexShader = 'attribute vec2 aW; uniform float uFTime; uniform vec3 uFWind;\n' + sh.vertexShader.replace('#include <begin_vertex>', `#include <begin_vertex>
  {
    vec3 org = (modelMatrix * vec4(0.0, 0.0, 0.0, 1.0)).xyz;
    float ph = dot(org.xz, vec2(0.13, 0.17)) + aW.y;
    float sw = sin(uFTime * 1.05 + ph) * 0.55 + sin(uFTime * 2.3 + ph * 1.7) * 0.25;
    vec2 wd = length(uFWind.xy) > 0.01 ? normalize(uFWind.xy) : vec2(0.0);
    mat3 inv = transpose(mat3(modelMatrix));
    vec3 lw = inv * vec3(wd.x, 0.0, wd.y);
    transformed += lw * (0.6 + 0.4 * sw) * aW.x * uFWind.z * 0.22;
    ${leaf ? 'transformed += vec3(sin(uFTime * 6.7 + aW.y * 9.0), sin(uFTime * 5.3 + aW.y * 4.0) * 0.6, cos(uFTime * 7.3 + aW.y * 6.0)) * 0.035 * uFWind.z * min(1.0, aW.x + 0.3);' : ''}
  }`);
}
const MATS = {};
function treeMaterials(P) {
  const key = P.bark + '|' + (P.leaf || 'palme');
  if (MATS[key]) return MATS[key];
  const bark = new THREE.MeshStandardMaterial({ map: barkTexture(P.bark), bumpMap: barkTexture(P.bark), bumpScale: 2.2, vertexColors: true, roughness: 0.95, metalness: 0 });
  bark.onBeforeCompile = sh => swayShader(sh, false); bark.customProgramCacheKey = () => 'maxy-bark';
  const leaf = new THREE.MeshStandardMaterial({ map: leafTexture(P.palm ? 'palme' : P.leaf), alphaTest: 0.42, alphaToCoverage: true, vertexColors: true, side: THREE.DoubleSide, roughness: 0.72, metalness: 0 });
  leaf.onBeforeCompile = sh => {
    swayShader(sh, true);
    // Lumière qui traverse les feuilles (vert plus vif à contre-jour)
    sh.fragmentShader = sh.fragmentShader.replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\n  totalEmissiveRadiance += diffuseColor.rgb * vec3(0.07, 0.11, 0.03);');
  };
  leaf.customProgramCacheKey = () => 'maxy-leaf';
  return (MATS[key] = { bark, leaf });
}
/** Petit constructeur de maillage : sommets, normales, uv, balancement (aW), triangles. */
function meshBuf() {
  const b = { p: [], n: [], uv: [], w: [], c: [], i: [] };
  b.v = (p, n, u, v, sway, ph, col = 1) => { b.p.push(p.x, p.y, p.z); b.n.push(n.x, n.y, n.z); b.uv.push(u, v); b.w.push(sway, ph); const c = typeof col === 'number' ? [col, col, col] : col; b.c.push(c[0], c[1], c[2]); return b.p.length / 3 - 1; };
  b.geo = () => {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(b.p, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(b.n, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(b.uv, 2)); g.setAttribute('aW', new THREE.Float32BufferAttribute(b.w, 2)); g.setAttribute('color', new THREE.Float32BufferAttribute(b.c, 3));
    g.setIndex(b.i); g.computeBoundingBox(); g.computeBoundingSphere();
    return g;
  };
  return b;
}
const _ta = new THREE.Vector3(), _tb = new THREE.Vector3(), _tc = new THREE.Vector3(), _up = new THREE.Vector3(0, 1, 0);
/** Arbre complet : tronc et branches (tubes continus), puis feuillage (bouquets de feuilles ou palmes). */
const TREE_CACHE = new Map();
function treeGeometry(t) {
  const P = TREES[t.species] || TREES.chene, H = Math.max(1.5, Math.min(40, +t.height || 9)), seed = (t.seed | 0) || 1;
  const key = `${t.species}|${seed}|${H.toFixed(2)}`;
  if (TREE_CACHE.has(key)) return TREE_CACHE.get(key);
  const rnd = rand(seed * 7919 + 17 + (t.species || '').length * 131);
  const bark = meshBuf(), leaves = meshBuf(), r0 = H * P.rad * (0.85 + rnd() * 0.3);
  const swayAt = p => Math.pow(Math.max(0, p.y) / H, 1.5) * (H / 10);
  // Tube le long d'une suite de points
  const tube = (pts, rads, sides) => {
    let vAcc = 0; const base = bark.p.length / 3;
    for (let k = 0; k < pts.length; k++) {
      const tg = _ta.subVectors(pts[Math.min(pts.length - 1, k + 1)], pts[Math.max(0, k - 1)]).normalize();
      const ref = Math.abs(tg.y) < 0.95 ? _up : _tc.set(1, 0, 0);
      const nx = _tb.crossVectors(tg, ref).normalize(), ny = new THREE.Vector3().crossVectors(nx, tg).normalize();
      if (k) vAcc += pts[k].distanceTo(pts[k - 1]);
      for (let j = 0; j <= sides; j++) {
        const a = (j / sides) * Math.PI * 2, n = new THREE.Vector3().addScaledVector(nx, Math.cos(a)).addScaledVector(ny, Math.sin(a));
        const p = pts[k].clone().addScaledVector(n, rads[k]);
        bark.v(p, n, j / sides * Math.max(1, Math.round(rads[k] * 12)), vAcc / 1.2, swayAt(pts[k]), 0, 0.55 + 0.45 * Math.min(1, pts[k].y / (H * 0.25) + 0.25));
      }
      if (k) for (let j = 0; j < sides; j++) {
        const a = base + (k - 1) * (sides + 1) + j, b = a + sides + 1;
        bark.i.push(a, b, a + 1, a + 1, b, b + 1);
      }
    }
  };
  const tips = []; let crownC = null, crownR = 1;
  const leafQuad = (c, size, n, tilt) => {
    // Un bouquet : deux cartes croisées, orientées au hasard ; normale tournée vers l'extérieur de la couronne (ombrage doux)
    const ph = rnd() * 6.28, rot = new THREE.Quaternion().setFromEuler(new THREE.Euler((rnd() - 0.5) * 1.6 + (tilt || 0), rnd() * 6.28, (rnd() - 0.5) * 1.6));
    // ombre à l'intérieur de la couronne (les feuilles du dehors sont au soleil) et teinte un peu différente par bouquet
    const ao = crownC ? Math.min(1, 0.4 + 0.75 * c.distanceTo(crownC) / crownR) : 0.85, hue = 0.88 + rnd() * 0.24;
    const col = [ao * hue * (0.95 + rnd() * 0.1), ao * (0.92 + rnd() * 0.12), ao * hue * 0.9];
    for (let q = 0; q < 2; q++) {
      const ax = new THREE.Vector3(q ? 0 : 1, 0, q ? 1 : 0).applyQuaternion(rot).multiplyScalar(size / 2), ay = new THREE.Vector3(0, 1, 0).applyQuaternion(rot).multiplyScalar(size / 2);
      const s0 = leaves.p.length / 3, sw = swayAt(c);
      leaves.v(c.clone().sub(ax).sub(ay), n, 0, 0, sw, ph, col); leaves.v(c.clone().add(ax).sub(ay), n, 1, 0, sw, ph, col);
      leaves.v(c.clone().add(ax).add(ay), n, 1, 1, sw, ph, col); leaves.v(c.clone().sub(ax).add(ay), n, 0, 1, sw, ph, col);
      leaves.i.push(s0, s0 + 1, s0 + 2, s0, s0 + 2, s0 + 3);
    }
  };
  if (P.palm) {
    // Palmier : stipe penché et courbé, couronne de palmes retombantes
    const lean = 0.18 + rnd() * 0.25, la = rnd() * 6.28, pts = [], rads = [];
    for (let k = 0; k <= 14; k++) { const f = k / 14; pts.push(new THREE.Vector3(Math.sin(la) * lean * H * f * f, H * f, Math.cos(la) * lean * H * f * f)); rads.push(r0 * (1.25 - 0.45 * f) * (k === 0 ? 1.3 : 1)); }
    tube(pts, rads, P.sides);
    const top = pts[14], nF = 11 + Math.floor(rnd() * 5);
    for (let f = 0; f < nF; f++) {
      const az = (f / nF) * Math.PI * 2 + rnd() * 0.4, L = H * (0.42 + rnd() * 0.12), rise = 0.35 + rnd() * 0.5, d = new THREE.Vector3(Math.sin(az), 0, Math.cos(az));
      const side = new THREE.Vector3().crossVectors(d, _up).normalize(), s0 = leaves.p.length / 3, ph = rnd() * 6.28, SEG = 8;
      for (let k = 0; k <= SEG; k++) {
        const u = k / SEG, c = top.clone().addScaledVector(d, L * u).add(new THREE.Vector3(0, L * (rise * u - (0.25 + rise) * u * u), 0));
        const wdt = L * 0.2 * Math.sin(Math.PI * Math.min(1, u * 0.9 + 0.1)), n = new THREE.Vector3(0, 1, 0).addScaledVector(d, 0.3).normalize();
        const twist = side.clone().multiplyScalar(wdt).add(new THREE.Vector3(0, -wdt * 0.35, 0));
        leaves.v(c.clone().sub(twist), n, 0, u, swayAt(c) + u * 0.4, ph); leaves.v(c.clone().add(twist), n, 1, u, swayAt(c) + u * 0.4, ph);
        if (k) { const a = s0 + (k - 1) * 2; leaves.i.push(a, a + 1, a + 3, a, a + 3, a + 2); }
      }
    }
    for (let k = 0; k < 6; k++) leafQuad(top.clone().add(new THREE.Vector3((rnd() - 0.5) * 0.6, -0.2, (rnd() - 0.5) * 0.6)), 0.5, _up, 0);
  } else if (P.conic) {
    // Sapin : tronc droit jusqu'à la pointe, étages de branches de plus en plus courtes, qui retombent
    const pts = [], rads = [];
    for (let k = 0; k <= 10; k++) { const f = k / 10; pts.push(new THREE.Vector3((rnd() - 0.5) * 0.04 * H * f, H * f, (rnd() - 0.5) * 0.04 * H * f)); rads.push(r0 * (1 - 0.9 * f) + 0.01); }
    tube(pts, rads, P.sides);
    const whorls = Math.round(10 + H * 0.9);
    for (let w = 0; w < whorls; w++) {
      const f = 0.12 + 0.86 * (w / whorls), y = H * f, L = (1 - f) * H * 0.34 + 0.25, n = 5 + Math.floor(rnd() * 2), off = rnd() * 6.28;
      for (let b = 0; b < n; b++) {
        const az = off + (b / n) * Math.PI * 2, d = new THREE.Vector3(Math.sin(az), -0.25 - 0.25 * (1 - f), Math.cos(az)).normalize();
        const s = new THREE.Vector3(0, y, 0), e = s.clone().addScaledVector(d, L), mid = s.clone().lerp(e, 0.5).add(new THREE.Vector3(0, L * 0.06, 0));
        tube([s, mid, e], [r0 * 0.25 * (1 - f) + 0.02, r0 * 0.15 * (1 - f) + 0.012, 0.01], 4);
        const cnt = Math.max(2, Math.round(L / 0.45));
        for (let k = 0; k < cnt; k++) {
          const u = (k + 0.6) / cnt, c = s.clone().lerp(e, u), nn = new THREE.Vector3(d.x, 0.7, d.z).normalize();
          leafQuad(c, P.leafSize * (0.6 + 0.6 * (1 - u)) * (0.5 + 0.5 * (1 - f) + 0.3), nn, -0.4);
        }
      }
    }
    leafQuad(new THREE.Vector3(0, H, 0), P.leafSize * 0.7, _up, 0);
  } else {
    // Feuillus et pins : branches qui se divisent (répartition en spirale, montée vers la lumière, poids des rameaux)
    const branch = (start, dir, len, rb, depth) => {
      const nSeg = depth === 0 ? 7 : 4, pts = [start.clone()], rads = [rb];
      let p = start.clone(); const d = dir.clone();
      for (let k = 1; k <= nSeg; k++) {
        d.x += (rnd() - 0.5) * P.wobble * (depth ? 1 : 0.35); d.z += (rnd() - 0.5) * P.wobble * (depth ? 1 : 0.35);
        d.y += P.up * 0.18 - P.droop * 0.22 * depth * (k / nSeg); d.normalize();
        p = p.clone().addScaledVector(d, len / nSeg); pts.push(p); rads.push(rb * (1 - 0.68 * k / nSeg));
      }
      if (depth === 0) { rads[0] *= 1.7; rads[1] *= 1.15; }
      tube(pts, rads, depth === 0 ? P.sides : depth === 1 ? 6 : 4);
      if (depth >= P.depth) { tips.push(pts); return; }
      const kids = P.kids[depth] + (rnd() < 0.4 ? 1 : 0);
      for (let c = 0; c < kids; c++) {
        const tt = depth === 0 ? P.trunk + (1 - P.trunk) * ((c + rnd() * 0.6) / kids) : 0.3 + 0.7 * ((c + rnd()) / kids);
        const fi = tt * nSeg, i0 = Math.min(nSeg - 1, Math.floor(fi)), at = pts[i0].clone().lerp(pts[i0 + 1], fi - i0), rAt = rads[i0] + (rads[i0 + 1] - rads[i0]) * (fi - i0);
        const axis = new THREE.Vector3().crossVectors(d, Math.abs(d.y) < 0.9 ? _up : new THREE.Vector3(1, 0, 0)).normalize();
        const cd = d.clone().applyAxisAngle(axis, P.angle[depth] * (0.75 + rnd() * 0.5)).applyAxisAngle(d, c * 2.39996 + rnd() * 0.6);
        let cl = len * P.lenK[depth] * (0.75 + rnd() * 0.5);
        if (depth === 0) cl = H * P.lenK[0] * (1.15 - 0.6 * (tt - P.trunk) / (1 - P.trunk)) * (0.8 + rnd() * 0.4);
        branch(at, cd, cl, Math.max(0.012, rAt * 0.62), depth + 1);
      }
      if (depth === 0) branch(pts[nSeg], d, len * 0.32, rads[nSeg] * 1.2, depth + 2 > P.depth ? P.depth : depth + 2);
    };
    branch(new THREE.Vector3(), new THREE.Vector3((rnd() - 0.5) * 0.1, 1, (rnd() - 0.5) * 0.1).normalize(), H * (P.leaf === 'aiguilles' ? 0.78 : 0.62), r0, 0);
    const center = new THREE.Vector3(); let cnt = 0;
    for (const pts of tips) for (const q of pts) { center.add(q); cnt++; }
    center.divideScalar(Math.max(1, cnt)); center.y -= H * 0.08;
    crownC = center.clone(); crownR = 0.001; for (const pts of tips) crownR = Math.max(crownR, pts[pts.length - 1].distanceTo(center)); crownR += P.leafSize * 0.5;
    for (const pts of tips) {
      for (let k = 0; k < P.leafN; k++) {
        const u = 0.35 + 0.65 * (k / (P.leafN - 1 || 1)), fi = u * (pts.length - 1), i0 = Math.min(pts.length - 2, Math.floor(fi));
        const c = pts[i0].clone().lerp(pts[i0 + 1], fi - i0).add(new THREE.Vector3((rnd() - 0.5), (rnd() - 0.4), (rnd() - 0.5)).multiplyScalar(P.leafSize * 0.5));
        const n = c.clone().sub(center).normalize().lerp(_up, 0.35).normalize();
        leafQuad(c, P.leafSize * (0.75 + rnd() * 0.5), n, P.droop * 0.8);
      }
    }
  }
  const out = { bark: bark.geo(), leaves: leaves.geo(), r0, H };
  TREE_CACHE.set(key, out);
  return out;
}
/** L'objet « tree » de la scène (rebâti à l'identique à partir de l'espèce, de la graine et de la hauteur). */
export function buildTree(t) {
  const P = TREES[t.species] || TREES.chene, g = treeGeometry(t), m = treeMaterials(P);
  const grp = new THREE.Group();
  const trunk = new THREE.Mesh(g.bark, m.bark), crown = new THREE.Mesh(g.leaves, m.leaf);
  trunk.castShadow = crown.castShadow = true; trunk.receiveShadow = crown.receiveShadow = true;
  // Collision : seulement le tronc (on passe sous les branches)
  const r = g.r0 * 1.4;
  trunk.userData.box = new THREE.Box3(new THREE.Vector3(-r, 0, -r), new THREE.Vector3(r, Math.min(g.H, Math.max(2, g.H * 0.45)), r));
  crown.userData.box = trunk.userData.box;
  grp.add(trunk, crown);
  return grp;
}

/** Matière du sol, par sommet : x = sable, y = roche, z = neige (le reste est de l'herbe), w = creux (+) ou bosse (-). t.colors : les quatre couleurs. */
export function terrainMaterial(t = {}, ochre = 0) {
  const c = t.colors || {}, cols = [['sand', '#d9c58f'], ['grass', '#5b9a3e'], ['rock', '#857e72'], ['snow', '#f2f4f7']].map(([k, d]) => new THREE.Color(c[k] || d));
  // Désert : pierre ocre ; volcan : basalte sombre
  if (ochre > 0) cols[2].lerp(new THREE.Color('#b06a3c'), ochre * 0.85); else if (ochre < 0) cols[2].lerp(new THREE.Color('#3c3634'), -ochre);
  const mat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.95, metalness: 0 });
  mat.onBeforeCompile = sh => {
    Object.assign(sh.uniforms, { uSunK: FLORA_SUN, uTc: { value: cols } }, SEA, MIRROR, CSH);
    sh.vertexShader = 'attribute vec4 aMat; varying vec4 vMat; varying vec3 vTW; varying vec3 vWN;\n' + sh.vertexShader
      .replace('#include <worldpos_vertex>', '#include <worldpos_vertex>\n  vMat = aMat; vTW = (modelMatrix * vec4(transformed, 1.0)).xyz; vWN = mat3(modelMatrix) * objectNormal;');
    sh.fragmentShader = `varying vec4 vMat; varying vec3 vTW; varying vec3 vWN; uniform vec3 uTc[4]; uniform float uSunK; vec3 mxCaus;
precision highp sampler3D;
${GLSL_OCEAN}
uniform sampler2D uMir; uniform mat4 uMirMat; uniform float uMirOn;
uniform sampler3D uCsNoise; uniform float uCsOn; uniform float uCsCover; uniform float uCsBase; uniform vec3 uCsSun; uniform vec3 uCsShift;
// Ombre des nuages en volume : le point de la couche de nuages au-dessus, dans la direction du soleil
float ombreNuage(vec3 w) {
  if (uCsOn < 0.5) return 1.0;
  vec3 p = w + uCsSun * ((uCsBase - w.y) / max(uCsSun.y, 0.12));
  vec2 q = p.xz + uCsShift.xz;
  float wm = clamp((texture(uCsNoise, vec3(q / 2500.0, 0.37)).r - 0.5) / 0.34, 0.0, 1.0) * 0.75 + clamp((texture(uCsNoise, vec3(q / 900.0, 0.71)).r - 0.5) / 0.34, 0.0, 1.0) * 0.25;
  return 1.0 - 0.62 * smoothstep(1.0 - uCsCover + 0.05, 1.0 - uCsCover + 0.3, wm);
}

float tH(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float tN(vec2 p) { vec2 i = floor(p), f = fract(p); vec2 u = f * f * (3.0 - 2.0 * f);
  return mix(mix(tH(i), tH(i + vec2(1, 0)), u.x), mix(tH(i + vec2(0, 1)), tH(i + vec2(1, 1)), u.x), u.y); }
float tF(vec2 p) { return tN(p) * 0.55 + tN(p * 2.07 + 5.3) * 0.3 + tN(p * 4.3 + 1.7) * 0.15; }
// Roche : (relief, fissures, teinte), vue de face quelle que soit la pente (trois projections mélangées)
vec3 mxRoche1(vec2 p, float kM, float kF) {
  float a = tN(p * 0.55), b = tN(mat2(0.8, -0.6, 0.6, 0.8) * p * 1.35 + a * 0.8), f = tN(p * 0.8 + b * 0.9 + 31.0);
  float d = mix(0.5, tN(p * 4.2 + b), kM), e = mix(0.5, tN(p * 15.0), kF);
  float cr = smoothstep(0.0, 0.055, abs(f - 0.5)) * 0.65 + 0.35 * mix(1.0, smoothstep(0.0, 0.07, abs(d - 0.5)), kM);
  return vec3(a * 0.42 + b * 0.3 + d * 0.18 + e * 0.10, cr, b);
}
vec3 mxRoche(vec3 P, vec3 n, float kM, float kF) {
  vec3 w = pow(abs(n), vec3(5.0)); w /= w.x + w.y + w.z; vec3 r = vec3(0.0);
  if (w.x > 0.03) r += w.x * mxRoche1(P.zy * vec2(0.8, 1.25), kM, kF);
  if (w.y > 0.03) r += w.y * mxRoche1(P.xz + 13.0, kM, kF);
  if (w.z > 0.03) r += w.z * mxRoche1(P.xy * vec2(0.8, 1.25) + 37.0, kM, kF);
  return r;
}
float mxBump; float mxWet; float mxFilm; float mxGlint;
float mxGr = 0.0;
// grain : (relief du caillou, teinte, tirage)
vec3 mxGrain(vec2 p) {
  vec2 i = floor(p), f = fract(p); vec3 r = vec3(0.0); float m = 9.0;
  for (int y = -1; y < 2; y++) for (int x = -1; x < 2; x++) {
    vec2 g = vec2(float(x), float(y)), h = i + g; float a = ocH1(h), b = ocH1(h + 17.3);
    vec2 d = g + 0.2 + 0.6 * vec2(a, b) - f; float l = length(d * vec2(1.0, 0.8 + 0.5 * b)) / (0.42 + 0.34 * fract(a * 7.0));
    if (l < m) { m = l; r = vec3(0.0, fract(a * 13.7 + b), fract(b * 9.1)); }
  }
  r.x = sqrt(max(0.0, 1.0 - m * m)); return r;
}
` + sh.fragmentShader
      .replace('#include <color_fragment>', `#include <color_fragment>
  {
    vec3 P = vTW; float px = length(fwidth(P.xz)) + 1e-4;
    // Détails retirés quand ils deviennent plus petits qu'un pixel (pas de grain qui scintille au loin)
    float kF = 1.0 - smoothstep(0.03, 0.12, px), kM = 1.0 - smoothstep(0.15, 0.6, px);
    vec2 Q = mat2(0.8, -0.6, 0.6, 0.8) * P.xz;
    float n1 = tF(P.xz * 0.045), n2 = tF(Q * 0.35), n3 = mix(0.5, tN(Q * 2.4) * 0.6 + tN(P.xz * 4.1 + 3.7) * 0.4, kM), n4 = mix(0.5, tN(Q * 13.0) * 0.5 + tN(P.xz * 21.0) * 0.5, kF);
    // Limites nettes et irrégulières entre les matières
    vec3 m3 = clamp(vMat.xyz, 0.0, 1.0); float jag = (n2 - 0.5) * 0.9 + (n3 - 0.5) * 0.9 + (n4 - 0.5) * 0.35;
    m3 = smoothstep(0.28, 0.72, m3 + jag * 4.0 * m3 * (1.0 - m3) * vec3(0.7, 1.0, 1.0));
    float snow = m3.z, rock = m3.y * (1.0 - snow), sand = m3.x * (1.0 - snow) * (1.0 - rock), grass = clamp(1.0 - sand - rock - snow, 0.0, 1.0), hol = vMat.w;
    // Herbe : la couleur choisie, ramenée vers des verts naturels, avec des zones grasses, sèches et de la terre
    float gl = dot(uTc[1], vec3(0.22, 0.71, 0.07)); vec3 gr = mix(uTc[1], gl * vec3(1.12, 1.0, 0.36), 0.5) * 0.62;
    gr *= mix(vec3(1.42, 1.12, 0.78), vec3(0.72, 0.86, 0.62), smoothstep(0.32, 0.68, n1 + hol * 0.35));
    gr = mix(gr, vec3(0.155, 0.115, 0.070), smoothstep(0.60, 0.80, n2 * 0.62 + (1.0 - n3) * 0.38) * 0.65);
    vec3 c = gr;
    // Herbe : taches sèches et plus sombres, brins
    { float br = mix(0.5, tN(Q * vec2(62.0, 11.0)) * 0.5 + tN(P.xz * vec2(13.0, 57.0)) * 0.5, smoothstep(0.05, 0.012, px)); c *= 0.80 + 0.44 * n3; c *= 1.0 + (n4 - 0.5) * 0.45 + (br - 0.5) * 0.8; }
    // Sable : grain fin, variations de ton, rides du vent très douces, minéraux sombres et rares éclats de coquillage
    vec2 W = P.xz + ocOrig;
    ocField(P.xz);
    float al = ocAl(P.xz), sh = ocOn > 0.5 && ocTerOn > 0.5 ? ocS : -50.0;
    float gVis = smoothstep(0.18, 0.015, px), mVis = smoothstep(0.6, 0.08, px);
    float grain = mix(0.5, ocN(W * 26.0), gVis), grain2 = mix(0.5, ocN(W * 91.0 + 4.0), smoothstep(0.03, 0.006, px)), sv = ocFbm(W * 0.42), big = ocN(W * 0.06 + 2.0);
    vec3 teinte = mix(vec3(1.0), clamp(uTc[0] / vec3(0.690, 0.515, 0.285), 0.35, 1.8), 1.0);
    vec3 sc = mix(vec3(0.43, 0.300, 0.170), vec3(0.61, 0.455, 0.280), clamp(sv * 0.72 + grain * 0.28, 0.0, 1.0)) * teinte * (0.90 + 0.18 * big);
    sc *= 1.0 + (grain2 - 0.5) * 0.34 + (grain - 0.5) * 0.10;
    float mineral = smoothstep(0.60, 0.86, ocFbm(vec2(al * 0.35, sh * 1.9) + ocN(W * 0.5) * 1.6)) * mVis;             // traînées de sable noir, parallèles à la mer
    sc = mix(sc, sc * vec3(0.62, 0.58, 0.56), mineral * 0.38);
    // vrais grains vus de près : petits cailloux ronds, chacun sa couleur et sa taille
    float g1 = smoothstep(0.006, 0.0015, px), g2 = smoothstep(0.016, 0.004, px);
    if (g2 > 0.01) {
      vec2 Wr = mat2(0.866, -0.5, 0.5, 0.866) * W; vec3 a1 = mxGrain(Wr * 290.0), a2 = mxGrain(Wr.yx * 118.0 + 5.0);
      sc *= mix(1.0, (0.80 + 0.42 * a1.y) * (0.82 + 0.26 * a1.x), g1);
      sc = mix(sc, mix(vec3(0.16, 0.12, 0.09), vec3(0.90, 0.80, 0.66), step(0.5, a2.z)) * teinte, a2.x * step(0.93, a2.y) * g2 * 0.48);
      mxGr = (a1.x * g1 * 0.0007 + a2.x * step(0.93, a2.y) * g2 * 0.0010);
    }
    vec2 ci = floor(W * 5.0), cf = fract(W * 5.0) - 0.5 - (vec2(ocH1(ci + 1.7), ocH1(ci + 8.1)) - 0.5) * 0.6;
    float shell = step(0.988, ocH1(ci + 3.0)) * smoothstep(0.075, 0.05, length(cf * mat2(1.0, 0.4, -0.3, 1.4))) * smoothstep(0.05, 0.012, px);
    sc = mix(sc, vec3(0.80, 0.74, 0.66), shell * 0.75);
    // rides du vent, seulement sur le sable sec et par plaques ; sous l'eau, rides de courant parallèles au rivage
    float wv = (ocN(W * 0.9) - 0.5) * 2.4 + (ocN(W * 0.23) - 0.5) * 3.0, f1 = fract(dot(W, vec2(0.70, 0.71)) * 4.2 + wv);
    float r1 = f1 < 0.7 ? f1 / 0.7 : (1.0 - f1) / 0.3; r1 = r1 * r1 * (3.0 - 2.0 * r1) * mVis;
    float sec = ocOn > 0.5 ? 0.0 : 1.0, rip = r1 * smoothstep(0.42 - 0.3 * sec, 0.75 - 0.3 * sec, ocN(W * 0.07 + 3.7)) * (1.0 + 0.9 * sec);
    // Désert : grandes ondes de vent, visibles de loin, et creux plus sombres
    float ond = sec * (sin(dot(W, vec2(0.62, 0.78)) * 1.9 + ocN(W * 0.21) * 9.0) * 0.5 + 0.5) * smoothstep(1.2, 0.2, px); sc *= 1.0 + sec * ((r1 - 0.5) * 0.14 * smoothstep(0.12, 0.02, px) + (ond - 0.5) * 0.07);
    float bosse = (ocFbm(W * 1.3) - 0.5) * mVis;                                                                      // sable foulé, creux et bosses
    c = mix(c, sc, sand);
    mxGlint = sand * step(0.985, ocH1(floor(W * 55.0))) * gVis;
    // Roche : strates, fissures
    vec3 ro = vec3(0.5, 1.0, 0.5); float strata = 0.5;
    if (rock > 0.01) {
      ro = mxRoche(P, normalize(vWN), kM, kF);
      float yy = P.y + n1 * 5.0 + n2 * 1.1 + ro.x * 0.5; strata = tN(vec2(yy * 0.75, 3.1)) * 0.55 + tN(vec2(yy * 2.6, 8.7)) * 0.3 + mix(0.5, tN(vec2(yy * 8.0, 1.3)), kM) * 0.15;
      vec3 rc = uTc[2] * (0.62 + 0.62 * strata + 0.42 * (ro.x - 0.5)) * mix(vec3(1.13, 0.97, 0.83), vec3(0.93, 1.0, 1.07), smoothstep(0.3, 0.7, n1 * 0.5 + strata * 0.5));
      rc *= 0.45 + 0.55 * ro.y; rc = mix(rc, rc * vec3(0.72, 0.80, 0.52), smoothstep(0.55, 0.8, n2 + (normalize(vWN).y - 0.6) * 0.5) * 0.5 * (1.0 - sand));   // mousse et lichen sur le plat
      c = mix(c, rc, rock);
    }
    c *= 1.0 - 0.30 * clamp(hol, 0.0, 1.0) * (1.0 - snow);                                                                // creux : moins de ciel
    c = mix(c, uTc[3] * (0.90 + 0.10 * n2) * mix(vec3(1.0), vec3(0.86, 0.93, 1.06), clamp(hol, 0.0, 1.0)), snow);
    float seche = 1.0;
    float sandB = grain * 0.0011 + grain2 * 0.0006 + shell * 0.004 + mxGr;
    mxBump = rock * (ro.x * 0.34 + ro.y * 0.05 + strata * 0.10) + grass * (n4 * 0.03 + n3 * 0.045) + snow * (n3 * 0.035 + n2 * 0.10);
    mxGlint = max(mxGlint, snow * step(0.982, ocH1(floor(P.xz * 70.0))) * smoothstep(0.02, 0.005, px));
    sandB += ond * 0.028 + r1 * sec * 0.006;
    // Bord de mer : le sable se souvient des vagues passées (12 dernières secondes), reste sombre et brille comme un miroir
    mxWet = 0.0; mxFilm = 0.0; mxCaus = vec3(0.0);
    if (ocOn > 0.5) {
      float e = P.y - ocTide, live = ocTide; float laisse = 0.0;
      if (e < ocRun * 1.7 + 0.5) {
        float jag = ocJag(P.xz);
        if (sh < 6.2 && e > -1.2) live = ocWave(P.xz, sh, al, ocBed, px);   // exactement la surface de l'eau
        float lags[5] = float[5](0.5, 1.8, 3.8, 6.8, 11.0), dec[5] = float[5](0.97, 0.88, 0.74, 0.54, 0.32);
        if (sh < 6.2 && e > -0.6) {
          for (int j = 0; j < 5; j++) {
            float y = ocSwash(al, ocT - lags[j], jag);
            mxWet = max(mxWet, smoothstep(0.045, -0.015, P.y - y) * dec[j]);
            float l = (P.y - y) / 0.011; laisse = max(laisse, exp(-l * l) * dec[j] * dec[j]);                          // liseré d'écume laissé par la vague
          }
        }
        mxWet = max(mxWet, smoothstep(0.16, -0.03, e) * 0.84);
        mxWet = max(mxWet, smoothstep(ocRun * 0.95 + 0.12, ocRun * 0.35, e) * 0.5 * smoothstep(0.1, 0.5, ocSwell));    // sable encore humide plus haut
      }
      mxWet = clamp(max(mxWet, ocRain * 0.78), 0.0, 1.0);
      float sous = smoothstep(0.0, 0.03, live - P.y);
      mxWet = max(mxWet, sous);
      mxFilm = mxWet * mxWet * smoothstep(0.35, 0.95, mxWet * (0.82 + 0.36 * ocN(W * 0.6))) * (1.0 - sous) * (sand + grass * 0.3) * 1.0;
      c = mix(c, c * vec3(0.42, 0.39, 0.35), mxWet * (sand + grass * 0.5));
      if (laisse > 0.01 && sous < 0.9) {
        float fr = ocFroth(W * 2.6, smoothstep(0.12, 0.01, px));
        c = mix(c, vec3(0.82, 0.85, 0.85), clamp(laisse * (0.15 + 0.9 * fr) * (1.0 - sous) * sand, 0.0, 0.75));
      }
      if (P.y < ocTide - 0.02) {
        float dpt = ocTide - P.y;
        mxCaus = c * ocLight * ocCaustics(P, live, px) * exp(-ocSig * dpt * 0.82);
        sandB += sin(sh * 5.2 + sin(al * 0.85) * 1.2 + (ocN(W * 0.8) - 0.5) * 2.0) * 0.012 * exp(-abs(sh - 5.0) * 0.055) * mVis;   // rides de courant
      }
      seche = 1.0 - mxWet;
    }
    sandB += (rip * 0.007 + bosse * 0.045) * seche * seche;
    mxBump += sandB * sand * (1.0 - rock);
    mxBump *= 1.0 - mxFilm * 0.8;
    diffuseColor.rgb = c;
  }`)
      .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\n  totalEmissiveRadiance += mxCaus * ombreNuage(vTW);')
      .replace('#include <aomap_fragment>', '#include <aomap_fragment>\n  { float om = ombreNuage(vTW); reflectedLight.directDiffuse *= om; reflectedLight.directSpecular *= om; }')
      .replace('#include <roughnessmap_fragment>', `#include <roughnessmap_fragment>
  roughnessFactor = mix(roughnessFactor, 0.42, mxWet * 0.9);   // sable mouillé
  roughnessFactor = mix(roughnessFactor, 0.28, mxGlint * (1.0 - mxWet));   // grains de quartz qui brillent au soleil
  roughnessFactor = mix(roughnessFactor, 0.07, smoothstep(0.05, 0.8, mxFilm));   // film d'eau : miroir`)
      .replace('#include <lights_fragment_maps>', `#include <lights_fragment_maps>
  #if defined( RE_IndirectSpecular )
  if (uMirOn > 0.5 && mxFilm > 0.01) {
    // Miroir du sable mouillé : ciel, nuages et rochers, pris dans l'image miroir de la mer
    vec4 rc = uMirMat * vec4(vTW.x, ocTide, vTW.z, 1.0); vec3 wn = inverseTransformDirection(normal, viewMatrix);
    vec2 ruv = rc.xy / rc.w + clamp(wn.xz, -0.4, 0.4) * 0.10;
    float ed = smoothstep(0.0, 0.05, ruv.x) * smoothstep(1.0, 0.95, ruv.x) * smoothstep(0.0, 0.05, ruv.y) * smoothstep(1.0, 0.95, ruv.y);
    radiance = mix(radiance, texture2D(uMir, clamp(ruv, 0.002, 0.998)).rgb, ed * mxFilm);
  }
  #endif`)
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
  {
    // Relief fin (comme une carte de relief, calculé sur place)
    vec3 dpx = dFdx(-vViewPosition), dpy = dFdy(-vViewPosition);
    float dhx = dFdx(mxBump), dhy = dFdy(mxBump);
    vec3 r1 = cross(dpy, normal), r2 = cross(normal, dpx);
    float det = dot(dpx, r1);
    vec3 grad = sign(det) * (dhx * r1 + dhy * r2);
    normal = normalize(mix(normalize(abs(det) * normal - grad), normalize((viewMatrix * vec4(0.0, 1.0, 0.0, 0.0)).xyz), mxFilm * 0.74));
  }`);
  };
  mat.customProgramCacheKey = () => 'maxy-terrain-7';
  return mat;
}
