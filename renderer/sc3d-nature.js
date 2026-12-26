// Nature réaliste de MaxyEngine : ciel physique (soleil, lune, étoiles, nuages), cycle jour/nuit, météo,
// et océan côtier (sc3d-ocean.js) qui fait flotter les objets et réagit aux impacts.
// Utilisé par l'éditeur (vue Scène) et par le moteur de jeu, pour que les deux montrent exactement la même chose.
import { buildPrecip, updatePrecip } from './sc3d-weather.js';
import * as THREE from 'three';
import { Air, makeAirDome, heureDoree, BRUME, SOLEIL } from './sc3d-air.js';
import { oceanUniforms, oceanSetup, oceanHeight, shoreField, disturb, updateSim, SIMU, GLSL_OCEAN, GLSL_SIM } from './sc3d-ocean.js';
import { fftImage, fftLibere, GLSL_FFT } from './sc3d-fft.js';
import { makeVolClouds, reglerNuages, CSH, GLSL_OMBRE } from './sc3d-nuages.js';
import { cielUniforms, majCiel, GLSL_CIEL, COUCHE } from './sc3d-ciel.js';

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
  return { realistic: false, time: 17.2, daySpeed: 0, weather: 'clair', azimuth: 200, clouds: true, stars: true, moon: true, wind: 7, windDir: 220, sol: true, moonPhase: 0.42, cloudBase: 380, volumetric: true };
}
/** États de la mer proposés dans l'Inspecteur. */
export const SEA_STATES = {
  miroir: { waves: true, height: 0, length: 16, choppiness: 0.2, ripples: 1 }, calme: { waves: true, height: 0.15, length: 16, choppiness: 0.3, ripples: 1 },
  petites: { waves: true, height: 0.5, length: 24, choppiness: 0.45, ripples: 1 }, agitee: { waves: true, height: 1.2, length: 36, choppiness: 0.55, ripples: 1 },
  tempete: { waves: true, height: 3.2, length: 62, choppiness: 0.75, ripples: 1 }
};
export const SEA_NAMES = { miroir: 'Miroir', calme: 'Calme', petites: 'Petites vagues', agitee: 'Agitée', tempete: 'Tempête' };
/** L'état qui correspond aux réglages de cette eau, ou '' si elle a été réglée à la main. */
export function seaState(w) { return Object.keys(SEA_STATES).find(k => Object.entries(SEA_STATES[k]).every(([a, v]) => (w[a] ?? SEA_STATES.calme[a]) === v)) || ''; }
export function defaultWater() {
  return {
    size: 300, detail: 'ultra', waves: true, height: 0.15, length: 16, speed: 1, direction: 0, choppiness: 0.3, ripples: 1,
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
const SEGMENTS = 440;

const _vp = new THREE.Vector4(), _cc = new THREE.Color(), _lvl = new THREE.Vector3(), _lv2 = new THREE.Vector3();
const _shC = new THREE.Vector3(), _shF = new THREE.Vector3();
const _o = new THREE.Vector3(), _c = new THREE.Vector3(), _v = new THREE.Vector3(), _t = new THREE.Vector3(), _look = new THREE.Vector3();
const _n = new THREE.Vector3(0, 1, 0), _rot = new THREE.Matrix4(), _plane = new THREE.Plane(), _clip = new THREE.Vector4(), _q = new THREE.Vector4(), _size = new THREE.Vector2();

/** Le maillage d'un plan d'eau (objet « water »). */
const pix = (cam, r) => cam.isPerspectiveCamera ? 2 * Math.tan(cam.fov * Math.PI / 360) / Math.max(1, r.getCurrentViewport(_vp).w) : 0.002;      // taille d'un pixel à un mètre
const _defDeep = new THREE.Color('#06324f'), _defShal = new THREE.Color('#1b8a8f');
export function buildWater(def) {
  const w = (def.water = Object.assign(defaultWater(), def.water || {}));
  const size = Math.max(10, Math.min(2000, +w.size || 300));
  const geo = polarGrid(SEGMENTS);   // une seule qualité : Realistic Water
  // Couleurs choisies : teintes par rapport à l'eau de mer naturelle
  const tint = (hex, ref) => { const c = new THREE.Color(hex || '#1b8a8f'); return new THREE.Vector3(...['r', 'g', 'b'].map(k => Math.max(0.3, Math.min(3, (c[k] + 0.02) / (ref[k] + 0.02))))); };
  const op = Math.max(0.3, Math.min(1, +w.opacity || 0.95));
  const uniforms = {
    ...oceanUniforms(), ...SIMU, ...CSH, ...cielUniforms(), uPix: { value: 0.001 }, uCote: { value: 0 },
    uGridOff: { value: new THREE.Vector2() },
    uHalf: { value: w.horizon ? 0 : size / 2 },
    uTrail: { value: Array.from({ length: 24 }, () => new THREE.Vector4(0, 0, -99, 0)) },
    uRefl: { value: null }, uReflD: { value: null }, uReflInv: { value: new THREE.Matrix4() }, uReflMat: { value: new THREE.Matrix4() }, uReflOn: { value: 0 },
    uRefr: { value: null }, uRefrD: { value: null }, uRefrOn: { value: 0 }, uPV: { value: new THREE.Matrix4() }, uPVi: { value: new THREE.Matrix4() },
    uTintD: { value: tint(w.deep, _defDeep) }, uTintS: { value: tint(w.shallow, _defShal) },
    uFoam: { value: w.foam === false ? 0 : 1 }, ocGris: { value: 0 }
  };
  uniforms.ocSig.value.multiplyScalar(op > 0.95 ? 1 + (op - 0.95) * 6 : Math.pow(op / 0.95, 2.5));
  const mat = new THREE.MeshPhysicalMaterial({ color: 0xffffff, roughness: 0.05, metalness: 0, ior: 1.333, envMapIntensity: 1, transparent: true, side: THREE.DoubleSide });
  mat.onBeforeCompile = sh => {
    Object.assign(sh.uniforms, uniforms);
    sh.vertexShader = GLSL_OCEAN + GLSL_FFT + GLSL_SIM + `
uniform vec2 uGridOff; varying vec3 vWorldWater; varying vec2 vLocalW, vPlat;
` + sh.vertexShader
      .replace('#include <beginnormal_vertex>', 'vec3 objectNormal = vec3(0.0, 1.0, 0.0);')
      .replace('#include <begin_vertex>', `vec3 gp = position; gp.xz += uGridOff; vLocalW = gp.xz;
  vec3 wp0 = (modelMatrix * vec4(gp, 1.0)).xyz; float rw = distance(cameraPosition.xz, wp0.xz), hw = ocTide;
  vec2 dec = vec2(0.0);
  if (rw < 6000.0) {
    ocField(wp0.xz); float maille = 0.0143 * max(1.0, rw);
    hw = ocWave(wp0.xz, ocS, ocAl(wp0.xz), ocBed, maille);
    vec3 D = ocDep(wp0.xz, maille, ocParts(ocS, ocTide - ocBed)); hw += D.y; dec = D.xz;
    if (rw < 60.0) hw += ocSimAt(wp0.xz).r * 0.26 * smoothstep(-0.02, 0.18, hw - ocBed);
  }
  vPlat = wp0.xz; vec3 transformed = gp; transformed += vec3(dec.x, hw - wp0.y, dec.y); vWorldWater = vec3(wp0.x + dec.x, hw, wp0.z + dec.y);`);
    sh.fragmentShader = GLSL_OCEAN + GLSL_FFT + GLSL_SIM + `
varying vec3 vWorldWater; varying vec2 vLocalW, vPlat;
uniform vec4 uTrail[24]; uniform float ocGris, ocCalme, uHalf, uFoam, uReflOn, uRefrOn; uniform vec3 uTintD, uTintS;
uniform sampler2D uRefl, uRefr; uniform highp sampler2D uRefrD, uReflD; uniform mat4 uReflInv, uReflMat, uPV, uPVi;
uniform float uPix, uCote;
// Caméra au-dessus ou au-dessous de l'eau : une vague lointaine vue par la tranche ne se croit plus sous l'eau (points blancs)
bool mxDessus() { return uCote > 0.5 || (uCote > -0.5 && gl_FrontFacing); }
${GLSL_OMBRE}${GLSL_CIEL}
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
float mxMirD(vec2 uv, vec3 P, vec3 R) { uv = clamp(uv, 0.002, 0.998); float z = textureLod(uReflD, uv, 0.0).r; if (z > 0.99999) return 60.0; vec4 q = uReflInv * vec4(uv * 2.0 - 1.0, z * 2.0 - 1.0, 1.0); vec3 d = q.xyz / q.w - P; if (dot(d, d) > 14400.0) return 60.0; return length(d) * sign(dot(d.xz, R.xz) + 0.35); }
// Objets reflétés, moyenne de plusieurs points voisins. On mélange les couleurs, jamais les distances : entre une rame et le ciel, une distance moyenne ne touche rien
vec4 mxMirObjets(vec3 P, vec3 R, float lod) {
  vec2 t = 1.0 / vec2(textureSize(uReflD, 0)), m0 = mxMir(P + R * 8.0); vec4 s = vec4(0.0);
  for (int i = 0; i < 8; i++) {
    float a = float(i) * 2.39996; vec2 o = vec2(cos(a), sin(a)) * sqrt((float(i) + 0.5) / 8.0) * 1.8 * t;
    vec2 m = mxMir(P + R * clamp(mxMirD(m0 + o, P, R), 0.5, 60.0)) + o, b = max(vec2(0.0), abs(m - 0.5) - 0.48);
    m = clamp(m, 0.004, 0.996);
    // objet placé devant l'eau, pas derrière : il ne s'y reflète pas
    s += textureLod(uRefl, m, lod) * (1.0 - smoothstep(0.0, 0.4, max(b.x, b.y))) * smoothstep(-0.6, 0.2, mxMirD(m, P, R));
  }
  return s / 8.0;
}
float mxGgx(vec3 N, vec3 V, vec3 L, float a) {
  vec3 H = normalize(V + L); float nh = max(0.0, dot(N, H)), nv = max(1e-4, dot(N, V)), nl = max(0.0, dot(N, L));
  if (nl <= 0.0) return 0.0;
  float a2 = a * a, d = nh * nh * (a2 - 1.0) + 1.0, k = (a + 1.0) * (a + 1.0) * 0.125;
  return min(45.0, a2 / max(1e-6, 3.14159265 * d * d) * (nv / (nv * (1.0 - k) + k)) * (nl / (nl * (1.0 - k) + k)) / (4.0 * nv));
}
vec3 mxN; float mxVd, mxRough, mxVar, mxDep, mxPx, mxPxB, mxOmbre, mxSimB, mxMousse, mxCrete;
// Normale de la surface : vraies vagues + rides fines, filtrées selon la taille du pixel (aucun scintillement)
void mxSurface() {
  vec3 P = vWorldWater; mxVd = distance(P, cameraPosition);
  vec2 p0 = vPlat; ocField(p0);
  float al = ocAl(p0), s = ocS, bed = ocBed, dep = max(0.0, ocTide - bed); vec2 g = ocG;
  mxPxB = max(mxVd * uPix, 1e-4); mxPx = mxPxB * length(vec2(1.0, min(40.0, mxVd / max(0.02, abs(cameraPosition.y - P.y)))));      // calculé, et non mesuré entre pixels voisins : pas de carrés
  vec2 sl = vec2(0.0), part = ocParts(s, dep); ocBore = 0.0; ocLace = 0.0; ocThin = 0.0;
  if (ocTerOn > 0.5 && s < 105.0) {   // houle qui déferle sur la plage
    float e = clamp(mxPx * 0.85, 0.035, 1.25);
    float hX = ocWave(p0 + vec2(e, 0.0), s + e * g.x, al + e * ocAlong.x, bed, mxPx), hZ = ocWave(p0 + vec2(0.0, e), s + e * g.y, al + e * ocAlong.y, bed, mxPx);
    float h0 = ocWave(p0, s, al, bed, mxPx);   // en dernier : garde l'écume du point lui-même
    sl = vec2(hX - h0, hZ - h0) / e;
  }
  if (ocSimC.z > 0.5 && distance(cameraPosition.xz, P.xz) < 60.0) {
    vec4 q = ocSimAt(P.xz); float k = 0.26 * smoothstep(-0.02, 0.18, P.y - bed);
    sl += vec2(ocSimAt(P.xz + vec2(0.14, 0.0)).r - q.r, ocSimAt(P.xz + vec2(0.0, 0.14)).r - q.r) / 0.14 * k; mxSimB = q.b;
  }
  float calm = smoothstep(0.02, 0.45, dep), wz = ocWind.z; vec2 w = p0 + ocOrig, gu = w * 0.021 - ocWind.xy * (ocT * (0.05 + wz * 0.010));
  float gust = mix(0.72, 0.22, ocCalme) + mix(0.56, 1.0, ocCalme) * smoothstep(0.24, 0.76, ocN(gu) * 0.62 + ocN(gu * 2.7) * 0.38);   // risées : le vent marque la mer par plaques ; par temps calme, de grandes plaques restent lisses
  // Le spectre : houle, petites vagues, rides
  vec2 u0 = p0 * ocK.x + ocDec[0], u1 = p0 * ocK.y + ocDec[1], u2 = p0 * ocK.z + ocDec[2];
  vec4 e0 = texture(ocM, vec3(u0, 3.0)) * part.x, e1 = texture(ocM, vec3(u1, 4.0)) * part.y * gust, e2 = texture(ocM, vec3(u2, 5.0)) * part.y * gust, d0 = texture(ocM, vec3(u0, 0.0)), d1 = texture(ocM, vec3(u1, 1.0));
  // De près, une case de l'image des vagues couvre plusieurs pixels de l'écran : lecture lissée, aucun carreau
  vec3 pres = 1.0 - smoothstep(0.35, 0.9, sqrt(mxPx * mxPxB) * ocK * ocFin);
  if (pres.x > 0.0) { e0 = mix(e0, ocLisse(u0, 3.0) * part.x, pres.x); d0 = mix(d0, ocLisse(u0, 0.0), pres.x); }
  if (pres.y > 0.0) { e1 = mix(e1, ocLisse(u1, 4.0) * part.y * gust, pres.y); d1 = mix(d1, ocLisse(u1, 1.0), pres.y); }
  if (pres.z > 0.0) e2 = mix(e2, ocLisse(u2, 5.0) * part.y * gust, pres.z);
  // Au loin, un deuxième relevé tourné se mêle au premier : aucun motif répété, même vu d'avion
  float tour = smoothstep(200.0, 900.0, mxVd) * 0.785; vec2 r0 = texture(ocM, vec3(mat2(0.8, 0.6, -0.6, 0.8) * w * (ocK.x * 1.31), 3.0)).xy, r1 = texture(ocM, vec3(mat2(0.6, 0.8, -0.8, 0.6) * w * (ocK.y * 0.77), 4.0)).xy;
  e0.xy = e0.xy * cos(tour) + mat2(0.8, -0.6, 0.6, 0.8) * r0 * (sin(tour) * part.x); e1.xy = e1.xy * cos(tour) + mat2(0.6, -0.8, 0.8, 0.6) * r1 * (sin(tour) * part.y * gust);
  vec4 se = e0 + e1 + e2; vec2 pli = 1.0 + se.zw;
  sl += se.xy / max(vec2(0.4), pli);
  float J = pli.x * pli.y; mxCrete = max(0.0, d0.y * part.x + d1.y * part.y);
  mxMousse = clamp((d0.a * part.x + d1.a * part.y) * (0.55 + 0.6 * gust) + smoothstep(0.42, 0.12, J) * part.y, 0.0, 1.0);
  float var = ocRestePentes(mxPx) * part.y * part.y * gust * gust;
  if (ocRain > 0.0) { sl += mxRain(w, ocT) * ocRain * exp(-mxVd / 45.0) * (1.0 - smoothstep(0.01, 0.035, mxPx)) * 0.32; var += ocRain * 0.0012; }
  mxVar = var; float br = 0.018 + ocRain * 0.018 + (1.0 - calm) * 0.008;
  mxRough = clamp(sqrt(br * br + var), 0.016, 0.36); 
  vec2 vh = cameraPosition.xz - P.xz; float loin = smoothstep(15.0, 220.0, mxVd), graz = 1.0 - smoothstep(0.1, 0.6, (cameraPosition.y - P.y) / mxVd);
  sl -= normalize(vh + 1e-5) * sqrt(max(var, min(0.003 + 0.0045 * min(wz, 20.0), ocPentes[0]) * loin * calm)) * 0.6 * graz;   // au loin, on ne voit que les faces tournées vers nous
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
  { float f = mxDessus() ? 1.0 : -1.0, nv = dot(mxN * f, mxV); if (nv < 0.015) mxN = normalize(mxN + f * mxV * (0.02 - nv)); }
  roughnessFactor = clamp(sqrt(mxRough), 0.05, 1.0);`)
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
  normal = normalize((viewMatrix * vec4(mxN, 0.0)).xyz) * (mxDessus() ? 1.0 : -1.0);`)
      .replace('#include <lights_fragment_maps>', `#include <lights_fragment_maps>
  vec3 mxSky = vec3(0.3, 0.4, 0.5);
  #if defined( RE_IndirectSpecular )
#ifdef USE_ENVMAP
  mxSky = radiance / max(envMapIntensity, 1e-3);   // lumière du ciel sans le réglage d'ambiance, comme dans l'image miroir
  #endif
  if (uCielOn > 0.5) {      // ciel et nuages dans la direction du reflet, étalés comme le font les rides invisibles
    vec3 cR = reflect(-mxV, mxN); cR.y = abs(cR.y) * 0.2 + max(0.004, cR.y) * 0.8; mxSky = cielVers(normalize(cR), 2.2 * sqrt(mxVar + ocRestePentes(mxPx * 0.6) * 0.25) + 0.004);
  }
  if (uReflOn > 0.5) {
    // Reflet réel (ciel, nuages, objets), déformé par les vagues
    vec3 mR = reflect(-mxV, mxN); mR.y = abs(mR.y) * 0.2 + max(0.004, mR.y) * 0.8; mR = normalize(mR);
    vec3 mP = vec3(vWorldWater.x, ocTide, vWorldWater.z);
    // seulement les objets (le ciel vient de sa carte), flous selon les rides trop fines pour l'écran
    vec4 ob = mxMirObjets(mP, mR, clamp(log2(1.0 + (sqrt(mxVar) * 1.3 + 0.003) * float(textureSize(uRefl, 0).y)) - 1.0, 0.0, 6.0));
    mxSky = mxSky * (1.0 - min(ob.a, 1.0)) + ob.rgb;
  }
  #endif`)
      .replace('#include <opaque_fragment>', `
  {
    vec3 P = vWorldWater, V = mxV, N = mxN, L = ocLDir, rad = ocLight * mxOmbre, amb = RECIPROCAL_PI * (irradiance + iblIrradiance);
    float jour = clamp(dot(ocLight, vec3(0.6)), 0.0, 1.0);
    vec3 sig = ocSig, scat = mix(vec3(0.004, 0.042, 0.078) * uTintD, vec3(0.010, 0.13, 0.16) * uTintS, smoothstep(9.0, 0.5, mxDep) * 0.7 * (1.0 - ocEdge) * (1.0 - 0.7 * smoothstep(40.0, 105.0, ocS)));   // au large : bleu profond ; près du bord : bleu-vert
    scat = mix(scat, vec3(0.060, 0.098, 0.088), ocGris * 0.75); sig = mix(sig, vec3(0.62, 0.24, 0.22), ocGris * 0.7);   // gros temps : eau grise, chargée de sable
    vec2 uv = uRefrOn > 0.5 ? mxUv(P) : gl_FragCoord.xy;
    if (mxDessus()) {
      float nv = clamp(dot(N, V), 0.001, 1.0), sv = sqrt(mxVar), F = 0.0204 + 0.9796 * pow(1.0 - nv, 5.0 * exp(-2.69 * sv)) / (1.0 + 22.7 * pow(sv, 1.5));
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
        // Fond caché par une bosse plus proche : on prend la profondeur connue du terrain, et la couleur du sable
        float pk = dep / max(0.20, -rr.y);
        if (ocTerOn > 0.5 && dep < 30.0 && path > pk * 1.5 + 1.0) { path = pk; b1.xyz = P + rr * pk; bedC = vec3(0.30, 0.24, 0.165) * (amb + rad * 0.5) * exp(-sig * dep * 0.8); }
        // Bord du terrain et bord de l'image : le fond s'efface dans le bleu
        ocField(b1.xyz.xz); { float bord = ocEdge * smoothstep(0.4, 2.0, P.y - b1.y); path += bord * bord * 260.0; }
      } else bedC = vec3(0.26, 0.21, 0.15) * (amb + rad * 0.5);
      vec3 T = exp(-sig * path);
      float turb = smoothstep(4.5, 0.2, dep) * (ocBore * 0.45 + ocLace * 0.2);
      vec3 sc = mix(scat, vec3(0.14, 0.17, 0.13), clamp(turb, 0.0, 0.45));
      float hg = 0.65 + 0.55 * pow(max(0.0, 0.5 + 0.5 * dot(-V, L)), 2.5);
      vec3 refrC = bedC * T + sc * (amb * 1.15 + rad * 0.42 * hg) * (1.0 - T);
      // Lumière qui traverse les crêtes
      vec3 back = normalize(L + N * 0.46);
      vec3 sss = vec3(0.012, 0.21, 0.19) * uTintS * rad * (pow(max(0.0, dot(V, -back)), 3.4) * 1.5 + pow(1.0 - nv, 2.4) * max(0.0, L.y + 0.22) * 0.16 * exp(-mxVd / 90.0)) * clamp(ocThin * 1.45 + mxCrete * 1.1, 0.0, 2.0) * smoothstep(0.05, 0.6, dep) * 0.5;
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
      wake = min(1.0, wake) + min(0.6, mxSimB * 0.55);
      float pot = ocBore + ocLace + rim + obj + wake + mxMousse;
      if (uFoam > 0.01 && pot > 0.004) {
        float fin = smoothstep(1.8, 0.04, mxPxB); vec2 fp = P.xz + ocOrig;
        // l'écume avance avec la vague vers la plage
        vec2 dr = (length(ocG) > 0.2 && ocS < 60.0 ? normalize(ocG) * 0.52 : -ocWind.xy * 0.12) * ocT;
        float bil = mix(0.48, ocFbm(fp * 3.2 + dr * 1.6), smoothstep(0.60, 0.10, mxPx)), bore = smoothstep(0.12, 0.68, ocBore * (0.60 + 0.58 * bil));
        float fr = (ocLace + rim + obj + wake + mxMousse) > 0.004 ? mix(0.36, ocFroth(fp * 1.65 + dr, fin), smoothstep(1.1, 0.22, mxPx)) : 0.0;
        // au cœur du rouleau : bulles et trous, jamais un blanc uni
        bore *= mix(0.86, 0.66 + 0.34 * smoothstep(0.25, 0.65, ocN(fp * 9.0 + dr * 3.0) * 0.6 + ocN(fp * 23.0 + dr * 4.0) * 0.4), fin);
        // Moutons : la crête qui casse est une mousse épaisse et trouée, puis des filets qui s'étirent dans le vent et s'effacent
        float me = clamp(mxMousse, 0.0, 1.0), mo = 0.0, gr = 0.5;
        if (me > 0.004) {
          vec2 vp = vec2(dot(fp, ocWind.xy), dot(fp, vec2(-ocWind.y, ocWind.x))) * vec2(0.55, 1.0);      // étirée dans le sens du vent
          float g1 = mix(0.5, ocFbm(vp * 1.1 + dr * 0.4), smoothstep(2.2, 0.5, mxPx)), g2 = mix(0.5, ocFbm(vp * 4.3 - dr * 0.7), smoothstep(0.55, 0.12, mxPx)), g3 = mix(0.5, ocN(fp * 26.0 + dr * 2.0) * 0.6 + ocN(fp * 61.0 - dr) * 0.4, smoothstep(0.09, 0.015, mxPx));
          gr = g1 * 0.5 + g2 * 0.35 + g3 * 0.15; float se = 1.0 - me * 0.55;
          mo = smoothstep(se - 0.02, se + mix(0.42, 0.20, me), gr * 1.18 + 0.02) * (0.62 + 0.38 * g3) + me * fr * 0.30 * (1.0 - me * 0.6);
        }
        // Sillage : mousse dense juste derrière la coque, puis des bulles et des plaques trouées qui se défont
        float wf = 0.0;
        if (wake > 0.004) {
          float n1 = mix(0.47, ocFbm(fp * 2.3 + dr * 0.5), smoothstep(1.2, 0.25, mxPx)), n2 = mix(0.47, ocFbm(fp * 7.1 - dr), smoothstep(0.35, 0.08, mxPx)), n3 = mix(0.5, ocN(fp * 31.0 + dr * 2.0) * 0.6 + ocN(fp * 67.0 - dr) * 0.4, smoothstep(0.08, 0.014, mxPx));
          wf = smoothstep(0.62 - wake * 0.42, 0.98 - wake * 0.36, n1 * 0.46 + n2 * 0.38 + n3 * 0.16) * (0.45 + 0.55 * n3) + wake * fr * 0.18;
        }
        float tf = clamp((bore * 0.95 + mo * 0.92 + ocLace * fr * 0.92 + rim * (0.38 + 0.62 * fr) * 0.85 + obj * (0.2 + 0.8 * fr) * 0.8 + wf * 0.9) * uFoam, 0.0, 0.93);
        if (tf > 0.003) {
          vec3 fn = normalize(N + vec3((bil - 0.5) * 0.9 + (gr - 0.5) * 1.1, 0.35, (fr - 0.5) * 0.7 - (gr - 0.5) * 0.8));
          vec3 fc = mix(vec3(0.76, 0.88, 0.90), vec3(0.97, 0.975, 0.98), bore) * (0.70 + 0.30 * mix(bil, gr, step(0.01, mo)));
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
  mat.defines = { ...mat.defines, MAXY_SEC: '' };
  mat.customProgramCacheKey = () => 'maxy-ocean-7';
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
    uniforms.uPix.value = pix(camera, renderer);
    const haut = _c.y - (Math.abs(_c.y - _o.y) < 12 ? oceanHeight(mesh.userData.water, _c.x, _c.z, _o.y) : _o.y), under = haut < 0;
    uniforms.uCote.value = haut > 0.3 ? 1 : haut < -0.3 ? -1 : 0;
    uniforms.uReflOn.value = 0; uniforms.ocTide.value = _o.y;
    fftImage(mesh.userData.water, renderer, ORIGIN);
    behind(renderer, scene, camera, under);
    mesh.getWorldPosition(_o); _c.setFromMatrixPosition(camera.matrixWorld);
    if (under || w.reflections === false || !camera.isPerspectiveCamera || _c.y < _o.y + 0.02) return;
    renderer.getDrawingBufferSize(_size);
    const rk = Math.min(0.7, 1100 / Math.max(1, _size.x)), rw = Math.max(64, Math.round(_size.x * rk)), rh = Math.max(64, Math.round(_size.y * rk));
    if (!refl.rt) { refl.rt = new THREE.WebGLRenderTarget(rw, rh, { type: THREE.HalfFloatType, samples: 4, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter }); refl.rt.depthTexture = new THREE.DepthTexture(rw, rh, THREE.FloatType); }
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
    uniforms.uPix.value = pix(camera, renderer);
    const cs = uniforms.uCielOn.value > 0.5, ciel = cs ? [scene.getObjectByName('__skyRoot'), scene.getObjectByName('__sky')].filter(o => o && o.visible) : [], fond = scene.background, al = renderer.getClearAlpha(); renderer.getClearColor(_cc);
    for (const o of ciel) o.visible = false;      // le ciel vient de sa carte (sc3d-ciel.js) : ici, les objets sur fond transparent
    const flare = refl.flare !== undefined ? refl.flare : (refl.flare = scene.getObjectByName('__flare') || null);
    const flareVis = flare && flare.visible;
    const vol = refl.vol !== undefined ? refl.vol : (refl.vol = scene.getObjectByName('__volClouds') || null);
    const volVis = vol ? vol.visible : false;
    const prevRT = renderer.getRenderTarget(), prevXR = renderer.xr.enabled, prevShadow = renderer.shadowMap.autoUpdate;
    refl.busy = true; mesh.visible = false; if (flare) flare.visible = false; MIRROR.uMirOn.value = 0;
    renderer.xr.enabled = false; renderer.shadowMap.autoUpdate = false;
    try {
      renderer.setRenderTarget(refl.rt);
      renderer.state.buffers.depth.setMask(true); if (cs) { scene.background = null; renderer.setClearColor(0x000000, 0); }
      if (renderer.autoClear === false) renderer.clear();
      renderer.render(scene, vc);
    } finally {
      renderer.xr.enabled = prevXR; renderer.shadowMap.autoUpdate = prevShadow;
      renderer.setRenderTarget(prevRT);
      if (camera.viewport !== undefined) renderer.state.viewport(camera.viewport);
      mesh.visible = true; if (flare) flare.visible = flareVis; refl.busy = false; scene.background = fond; renderer.setClearColor(_cc, al); for (const o of ciel) o.visible = true;
      if (vol) vol.visible = volVis;
    }
    uniforms.uRefl.value = refl.rt.texture; uniforms.uReflD.value = refl.rt.depthTexture;
    uniforms.uReflOn.value = 1;
    if (Math.abs(_lvl.y - uniforms.ocTide.value) < 1e-3) { MIRROR.uMir.value = refl.rt.texture; MIRROR.uMirMat.value.copy(refl.mat); MIRROR.uMirOn.value = 1; }   // le sable mouillé reflète la même image
  };
  mesh.userData.freeGpu = () => { fftLibere(mesh.userData.water); for (const k of ['rt', 'rf']) if (refl[k]) { refl[k].dispose(); refl[k].depthTexture.dispose(); refl[k] = null; } };
  setWaves(mesh, 1);
  return mesh;
}
function setWaves(mesh, factor, wind = mesh.userData.water.wind || null) {
  const st = mesh.userData.water;
  st.factor = factor; st.wind = wind;
  oceanSetup(st, st.field, ORIGIN);
}

/** Origine du monde (jeux sur de très grandes cartes, avec une origine qui suit le joueur) : l'eau continue sans saut. */
const ORIGIN = { x: 0, z: 0 };
export function setOrigin(world, x, z) {
  ORIGIN.x = +x || 0; ORIGIN.z = +z || 0;
  for (const m of waters(world)) setWaves(m, m.userData.water.factor);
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
    uniforms: { uK: { value: 1 }, uNight: { value: 0 }, uMoon: { value: new THREE.Vector3(0, 1, 0) }, uTwilight: { value: 0 } },
    vertexShader: 'varying vec3 vD; void main(){ vD = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
    fragmentShader: `uniform float uNight, uK; uniform vec3 uMoon; uniform float uTwilight; varying vec3 vD;
      void main(){
        float h = max(vD.y, 0.0);
        vec3 zen = vec3(0.004, 0.009, 0.028), hor = vec3(0.028, 0.045, 0.09);
        vec3 col = mix(hor, zen, pow(h, 0.45));
        // Lueur bleutée autour de la lune, lueur chaude sur l'horizon juste après le coucher
        col += vec3(0.05, 0.07, 0.12) * pow(max(dot(vD, normalize(uMoon)), 0.0), 8.0);
        col += vec3(0.16, 0.07, 0.03) * uTwilight * exp(-h * 9.0);
        if (vD.y < 0.0) col = hor * 0.6;
        gl_FragColor = vec4(col * uK, uNight);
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

/** Applique les réglages « Nature » (appelé par applyEnvironment, à chaque changement de l'environnement). */
export function applyNature(world, env) {
  const nat = (env.nature = Object.assign(defaultNature(), env.nature || {}));
  const on = !!nat.realistic;
  if (world.sky) world.sky.visible = !on;
  if (!on) {
    for (const k of ['physSky', 'night', 'stars', 'moon', 'moonGlow', 'sunGlow', 'sunDisc', 'clouds', 'vol', 'rain', 'snow']) if (world[k]) world[k].visible = false;
    world.nature = null;
    return;
  }
  if (!world.physSky) {
    world.air = new Air(); world.physSky = makeAirDome(world.air); world.physSky.scale.setScalar(1800); world.physSky.name = '__physSky';
    world.stars = makeStars();
    world.moon = makeMoon();
    world.sunDisc = makeSunDisc();
    world.moonGlow = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTexture('rgba(200,215,255,0.5)', 'rgba(200,215,255,0)'), transparent: true, depthWrite: false, fog: false, blending: THREE.AdditiveBlending }));
    world.moonGlow.scale.setScalar(380); world.moonGlow.name = '__moonGlow'; world.moonGlow.renderOrder = -1.7;
    world.sunGlow = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTexture('rgba(255,244,225,0.9)', 'rgba(255,200,140,0)'), transparent: true, depthWrite: false, fog: false, blending: THREE.AdditiveBlending }));
    world.sunGlow.scale.setScalar(340); world.sunGlow.name = '__sunGlow'; world.sunGlow.renderOrder = -1.8;
    world.clouds = makeClouds();
    world.vol = makeVolClouds();
    world.night = makeNightDome();
    buildPrecip(world);
    {   // la brume de cette scène ne vaut que pendant son dessin
      const sc = world.scene, av = sc.onBeforeRender, ap = sc.onAfterRender, pile = [];      // une pile : l'eau redessine la scène pendant qu'on la dessine
      sc.onBeforeRender = function (...x) { const b = world.nature && world.nature.brume; pile.push(BRUME.a.w); if (b && sc.fog && sc.fog !== world.uwFog && sc.fog.near < 1e7) for (const k in BRUME) Object.assign(BRUME[k], b[k]); else BRUME.a.w = 0; av.apply(this, x); };
      sc.onAfterRender = function (...x) { ap.apply(this, x); BRUME.a.w = pile.pop() || 0; };
    }
    // Ciel, astres et nuages : un groupe qui suit la caméra (on peut voler des kilomètres sans sortir du ciel)
    world.skyRoot = new THREE.Group(); world.skyRoot.name = '__skyRoot';
    world.skyRoot.add(world.physSky, world.night, world.stars, world.moonGlow, world.moon, world.sunGlow, world.sunDisc, world.clouds, world.vol);
    world.scene.add(world.skyRoot, world.rain, world.snow); world.cielVu = false;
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

const _nl = new THREE.Color(), _na = new THREE.Color(), _nb = new THREE.Color();
function updateSky(world) {
  const N = world.nature; if (!N) return;
  const nat = N.nat, W = WEATHER[nat.weather] || WEATHER.clair;
  const sun = sunVector(N.clock, +nat.azimuth || 200);
  const ss = THREE.MathUtils.smoothstep, A = world.air; A.regle(heureDoree(sun.y), 1 + Math.max(0, W.turbidity - 3.2) * 0.3);
  const dayK = ss(sun.y, -0.12, 0.12); // 0 la nuit, 1 le jour
  const nuit = 1 - ss(sun.y, -0.16, -0.02);      // le ciel de nuit n'arrive qu'après le crépuscule
  const lowK = 1 - THREE.MathUtils.smoothstep(sun.y, 0.02, 0.4); // soleil bas : lumière chaude
  // Lumière principale : le soleil le jour, la lune la nuit
  const moonDir = sun.clone().multiplyScalar(-1); moonDir.y = Math.abs(moonDir.y) * 0.8 + 0.15; moonDir.normalize();
  const light = world.sun;
  const parSoleil = sun.y > -0.07, dir = parSoleil ? sun : moonDir;
  light.position.copy(dir).multiplyScalar(80);
  // Lumière directe : ce que l'air laisse passer (blanche à midi, dorée puis rouge au coucher)
  const T = A.sun, tm = Math.max(T[0], 1e-4), warm = new THREE.Color(1, T[1] / tm, T[2] / tm);
  light.shadow.intensity = (1 - 0.72 * ss(W.clouds, 0.55, 1)) * (nat.weather === 'brouillard' ? 0.3 : 1);      // ciel couvert : ombres douces, presque absentes
  light.color.copy(parSoleil ? warm : new THREE.Color('#9fb6ff'));
  const goldK = lowK * dayK * (1 - W.clouds); N.goldK = goldK;
  light.intensity = (parSoleil ? SOLEIL * tm : 0.35 * ss(-sun.y, 0.07, 0.2)) * W.light + N.flash * 4;
  // Lumière reçue par le sol : l'œil s'y habitue (exposition), et la brume en prend la couleur
  const recu = c => SOLEIL * T[c] * Math.max(0, sun.y) * W.light + A.irr[c] * (0.4 + 0.6 * W.light), Eh = recu(0) * 0.25 + recu(1) * 0.65 + recu(2) * 0.1; N.Eh = Eh;
  const jourE = Math.min(5, 0.82 * Math.pow(4 / Math.max(Eh, 0.02), 0.42)); N.expo = (0.9 + (jourE - 0.9) * (1 - nuit)) * (1 - 0.26 * ss(W.clouds, 0.85, 1));
  world.hemi.intensity = (0.16 * nuit + 0.95 * (1 - nuit) * Math.min(1, Math.pow(Eh / 2.5, 0.55))) * (0.75 + 0.25 * W.light) + N.flash * 2.5;
  world.hemi.color.set('#dbe6fb').lerp(new THREE.Color('#ffd2a6'), lowK * dayK); world.hemi.groundColor.set('#8b7f70');
  // Étoiles, lune, nuages
  world.stars.visible = nat.stars !== false;
  // Ce que la brume laisse voir d'un astre
  const Bz = N.brume, voile1 = y => Bz ? Math.exp(-Math.min(30, Bz.b.w / Bz.a.w / Math.max(0.02, y))) : 1, voile = voile1(0.6);
  const starA = nuit * (1 - W.clouds * 0.85), tw = world.waterTime || 0;
  world.stars.children.forEach((p, i) => { p.material.opacity = Math.min(1, 1.5 * starA * voile) * (i ? 0.88 + 0.12 * Math.sin(tw * 2.3) : 0.8 + 0.2 * Math.sin(tw * 3.7 + 1)); });
  // Halo du soleil et reflets d'objectif (cachés par les nuages et la nuit)
  const sunVis = THREE.MathUtils.smoothstep(sun.y, -0.03, 0.05) * (1 - W.clouds * 0.9) * (W.fogFar < 1000 ? voile1(sun.y) : 1);
  world.sunGlow.visible = sunVis > 0.01;
  world.sunGlow.position.copy(sun).multiplyScalar(1250);
  world.sunGlow.material.opacity = sunVis * (0.16 + 0.26 * lowK);
  world.sunGlow.material.color.copy(warm);
  // Disque du soleil : orangé et aplati près de l'horizon, moins éblouissant quand il est bas
  const sd = world.sunDisc, su = sd.material.uniforms;
  sd.visible = sunVis > 0.01;
  sd.position.copy(sun).multiplyScalar(1250); sd.lookAt(world.skyRoot.position);
  su.uFlat.value = 1 - 0.2 * (1 - THREE.MathUtils.smoothstep(sun.y, 0.0, 0.1));
  su.uK.value = sunVis * Math.max(0.12, tm); su.uColor.value.copy(warm);
  world.moon.visible = nat.moon !== false && moonDir.y > -0.05;
  world.moon.position.copy(moonDir).multiplyScalar(1300); world.moon.lookAt(world.skyRoot.position);
  const mu = world.moon.material.uniforms, mp = ((+nat.moonPhase || 0.42) % 1) * Math.PI * 2;
  mu.uL.value.set(Math.sin(mp), 0.08, -Math.cos(mp)); mu.uDay.value = dayK;
  mu.uOpacity.value = voile1(moonDir.y) * (0.2 + 0.8 * nuit) * (1 - W.clouds * 0.7);
  world.moonGlow.visible = world.moon.visible; world.moonGlow.position.copy(world.moon.position);
  world.moonGlow.material.opacity = nuit * (1 - W.clouds * 0.6) * 0.22;
  const nu = world.night.material.uniforms;
  world.night.visible = nuit > 0.001;
  nu.uNight.value = nuit; nu.uK.value = 1.25 / N.expo; nu.uMoon.value.copy(moonDir);
  nu.uTwilight.value = ss(sun.y, -0.25, -0.05) * (1 - W.clouds * 0.8);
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
  world.vol.visible = volOn; cu.uVol.value = 0; if (volOn) world.clouds.visible = false;
  CSH.uCsOn.value = volOn && dayK > 0.05 ? 1 : 0; CSH.uCsSun.value.copy(sun);
  // Brouillard de la météo (sauf si la scène a son propre brouillard)
  const envFog = world.env && world.env.fog && world.env.fog.enabled;
  // Couleur de la brume : celle de l'horizon, plus grise quand il y a des nuages, éclairée vers le soleil
  const hz = A.ciel(0.035, 1.6), hs = A.ciel(0.035, 0, true), gris = ss(W.clouds, 0.25, 0.85), lu = (0.27 - 0.13 * ss(W.clouds, 0.7, 1)) * (1 - nuit), dense = nat.weather === 'brouillard' ? 1 : 0;
  const fc = new THREE.Color(hz[0], hz[1], hz[2]).lerp(new THREE.Color(recu(0) * lu * 0.95, recu(1) * lu * 0.98, recu(2) * lu + 0.0), Math.max(gris, dense)).lerp(new THREE.Color(0.028, 0.045, 0.09).multiplyScalar(1.25 / N.expo * (1 - 0.6 * W.clouds)), nuit);
  if (N.flash > 0) fc.addScalar(N.flash * 0.5);
  N.brumeC = fc;
  if (volOn) reglerNuages(world.vol, {
    base: (+nat.cloudBase || 380) * (1 - 0.3 * Math.max(0, W.clouds - 0.6) / 0.4), clouds: W.clouds, proche: W.fogFar < 1000 ? (nat.weather === 'brouillard' ? 1 : 0.55) : 0, soleil: dir, origine: ORIGIN, jour: dayK, brume: fc,
    lumiere: parSoleil ? _nl.setRGB(T[0], T[1], T[2]).multiplyScalar(SOLEIL * 0.78 * (0.35 + 0.65 * W.light)) : _nl.setRGB(0.62, 0.72, 1).multiplyScalar(0.10),
    ambiance: _na.setRGB(A.irr[0] * 0.62 + recu(0) * 0.035, A.irr[1] * 0.62 + recu(1) * 0.035, A.irr[2] * 0.62 + recu(2) * 0.035).lerp(_nb.setScalar((A.irr[1] * 0.62 + recu(1) * 0.035) * 0.9), ss(W.clouds, 0.4, 0.9)).multiplyScalar(1 - nuit).add(_nb.setRGB(0.012, 0.017, 0.030).multiplyScalar(0.35 + 0.65 * nuit)).addScalar(N.flash * 0.6)
  });
  if (envFog) N.brume = null;
  { const du = world.physSky.material.uniforms; du.uSol.value.copy(sun); du.uFog.value.copy(fc); du.uGris.value = ss(W.clouds, 0.6, 0.95); du.uH.value = 2; }
  if (!envFog) {
    if (W.fogFar > 0) {
      if (!(world.scene.fog instanceof THREE.Fog)) world.scene.fog = new THREE.Fog(fc, W.fogNear, W.fogFar);
      // visibilité de la météo, sans dépasser la distance d'affichage de la caméra (pas de bord du monde visible)
      const far = Math.min(W.fogFar, (world.camFar || 1e9) * 0.85);
      world.scene.fog.color.copy(fc); world.scene.fog.near = Math.min(W.fogNear, far * 0.25); world.scene.fog.far = far;
      const haut = dense ? 1 / 70 : W.fogFar < 1000 ? 1 / 420 : 1 / 260, k = dense ? 0.42 : 1 - 0.75 * gris;
      N.brume = { a: { x: sun.x, y: sun.y, z: sun.z, w: haut }, b: { x: hs[0] * k + dense * T[0] * 0.5, y: hs[1] * k + dense * T[1] * 0.5, z: hs[2] * k + dense * T[2] * 0.5, w: 3 / far }, c: { x: Math.min(W.fogNear, far * 0.03), y: dense * 0.55, z: (world.waterTime || 0) * 0.12, w: 0 } };
    } else { world.scene.fog = null; N.brume = null; }
  }
  world.rain.visible = W.rain > 0; world.snow.visible = W.snow > 0;
  // Force des vagues selon la météo
  const wKey = `${W.waves}|${N.wind.speed.toFixed(1)}|${N.wind.dir.toFixed(2)}`;
  for (const m of waters(world)) if (m.userData.water.key !== wKey) { m.userData.water.key = wKey; setWaves(m, W.waves, N.wind); }
  N.gris = THREE.MathUtils.smoothstep(W.clouds, 0.5, 1) * Math.min(1, W.waves / 2);
  N.rainK = W.rain > 0 ? Math.min(1, W.rain) : 0;
  N.dayK = dayK; N.sun = sun; FLORA_SUN.value = dayK * W.light;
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
  for (const f of SUIVIS) f(world, camera);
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
  if (renderer && camera && sea) {
    const N = world.nature, S = world.sky && world.sky.material.uniforms, bg = world.scene.background;
    if (!world.cielVu) { world.cielVu = true; for (const o of [world.sky, world.physSky, world.night, world.stars, world.moon, world.clouds]) if (o) o.traverse(c => c.layers.enable(COUCHE)); }
    const t = majCiel(world, renderer, camera, N ? `${N.nat.weather}|${N.nat.clouds}|${N.nat.volumetric}|${(N.clock * 2) | 0}|${N.nat.azimuth}|${N.nat.cloudBase}` : `${S ? S.top.value.getHex() + '|' + S.bottom.value.getHex() + '|' + S.uHdr.value : ''}|${bg ? bg.uuid || bg.getHex() : ''}|${world.sky && world.sky.visible}|${world.scene.backgroundIntensity}`);
    for (const m of list) { const u = m.userData.water.uniforms; u.uCiel.value = t; u.uCielOn.value = 1; } MIRROR.uCiel.value = t; MIRROR.uCielOn.value = 1;
  }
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
  world.vol.userData.temps = world.waterTime; if (N.wind) { const g = world.vol.userData.glisse, k = 1.6 * dt; g.x += N.wind.x * k; g.z += N.wind.z * k; }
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
  updatePrecip(world, dt, { camera, renderer, rain: W.rain, snow: W.snow, wind: gw, light: N.Eh * 0.36 + 0.02 + N.flash * 1.5, playing, eaux: list });
  if (renderer) {
    renderer.toneMappingExposure = N.expo;
    // Reflets : le ciel physique rendu en carte d'environnement, au plus deux fois par seconde
    const key = `${N.sun.x.toFixed(2)}|${N.sun.y.toFixed(2)}|${nat.weather}|${(N.dayK ?? 1).toFixed(2)}`;
    const now = performance.now();
    if (key !== N.envKey && now - N.envAt > 500) {
      N.envKey = key; N.envAt = now;
      if (!world.pmrem) world.pmrem = new THREE.PMREMGenerator(renderer);
      if (!world.envScene) {
        world.envScene = new THREE.Scene(); world.envSky = makeAirDome(world.air); world.envSky.scale.setScalar(1000);
        world.envNight = new THREE.Mesh(new THREE.SphereGeometry(900, 32, 16), world.night.material);
        world.envScene.add(world.envSky, world.envNight);
      }
      world.envNight.visible = world.night.visible;
      const a = world.envSky.material.uniforms, b = world.physSky.material.uniforms, E = N.Eh / Math.PI * 0.16; a.uSol.value.copy(b.uSol.value); a.uFog.value.copy(b.uFog.value); a.uGris.value = b.uGris.value; a.uTerre.value.set(E * 1.05, E, E * 0.86, 1);
      const old = world.envRT;
      world.envRT = world.pmrem.fromScene(world.envScene, 0, 0.1, 2000);
      world.scene.environment = world.envRT.texture;
      world.scene.environmentIntensity = 1.15;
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
const MIRROR = { ...cielUniforms(), uMir: { value: null }, uMirMat: { value: new THREE.Matrix4() }, uMirOn: { value: 0 } };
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
/** Ce qui suit la caméra à chaque image (plantes peintes) : fonctions (monde, caméra). */
export const SUIVIS = [];
export const FLORA = {
  uTime: { value: 0 }, uWind: { value: new THREE.Vector3(1.2, 1.2, 0.35) },
  uShoreOn: { value: 0 }, uShoreLevel: { value: 0 }
};
export const TREE_SPECIES = [['chene', 'Chêne'], ['bouleau', 'Bouleau'], ['pin', 'Pin'], ['sapin', 'Sapin'], ['palmier', 'Palmier']];
export function defaultTree() { return { species: 'chene', seed: 1, height: 9 }; }
export const TREES = {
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
export function leafTexture(kind) {
  if (TEX['l' + kind]) return TEX['l' + kind];
  const rnd = rand(kind.length * 331 + 9);
  return (TEX['l' + kind] = canvasTex(512, 512, (g, w, h) => {
    g.clearRect(0, 0, w, h); g.scale(2, 2);
    if (kind === 'aiguilles') {
      // Rameau d'aiguilles
      g.strokeStyle = '#4a3a28'; g.lineWidth = 3; g.beginPath(); g.moveTo(128, 250); g.lineTo(128, 10); g.stroke();
      for (let i = 0; i < 560; i++) {
        const y = 14 + rnd() * 236, side = rnd() < 0.5 ? -1 : 1, L = (34 + rnd() * 44) * (0.55 + 0.45 * (y / 256)), a = side * (0.6 + rnd() * 0.5);
        const v = 0.7 + rnd() * 0.6, j = rnd(); g.strokeStyle = `rgb(${(38 + 14 * j) * v},${(74 + 8 * j) * v},${(34 - 6 * j) * v})`; g.lineWidth = 1.6;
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
export function swayShader(sh, leaf) {
  sh.uniforms.uFTime = FLORA.uTime; sh.uniforms.uFWind = FLORA.uWind;
  sh.vertexShader = 'attribute vec2 aW; uniform float uFTime; uniform vec3 uFWind;\n' + sh.vertexShader.replace('#include <begin_vertex>', `#include <begin_vertex>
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
    ${leaf ? 'transformed += vec3(sin(uFTime * 6.7 + aW.y * 9.0), sin(uFTime * 5.3 + aW.y * 4.0) * 0.6, cos(uFTime * 7.3 + aW.y * 6.0)) * 0.035 * uFWind.z * min(1.0, aW.x + 0.3);' : ''}
  }`);
}
const MATS = {};
export function treeMaterials(P) {
  const key = P.bark + '|' + (P.leaf || 'palme');
  if (MATS[key]) return MATS[key];
  const bark = new THREE.MeshStandardMaterial({ map: barkTexture(P.bark), bumpMap: barkTexture(P.bark), bumpScale: 2.2, vertexColors: true, roughness: 0.95, metalness: 0 });
  bark.onBeforeCompile = sh => swayShader(sh, false); bark.customProgramCacheKey = () => 'maxy-bark';
  const leaf = new THREE.MeshStandardMaterial({ map: leafTexture(P.palm ? 'palme' : P.leaf), alphaTest: 0.42, alphaToCoverage: true, vertexColors: true, side: THREE.DoubleSide, roughness: 0.86, metalness: 0, envMapIntensity: 0.6 });
  leaf.onBeforeCompile = sh => {
    swayShader(sh, true);
    // Lumière qui traverse les feuilles (vert plus vif à contre-jour)
    sh.uniforms.mxJour = FLORA_SUN; sh.fragmentShader = 'uniform float mxJour;\n' + sh.fragmentShader.replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\n  totalEmissiveRadiance += diffuseColor.rgb * vec3(0.13, 0.19, 0.05) * mxJour;');
  };
  leaf.customProgramCacheKey = () => 'maxy-leaf';
  return (MATS[key] = { bark, leaf });
}
/** Petit constructeur de maillage : sommets, normales, uv, balancement (aW), triangles. */
export function meshBuf() {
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
export function treeGeometry(t) {
  const P = TREES[t.species] || TREES.chene, H = Math.max(1.5, Math.min(40, +t.height || 9)), seed = (t.seed | 0) || 1;
  const key = `${t.species}|${seed}|${H.toFixed(2)}`;
  if (TREE_CACHE.has(key)) return TREE_CACHE.get(key);
  const rnd = rand(seed * 7919 + 17 + (t.species || '').length * 131);
  const seg = [], bark = meshBuf(), leaves = meshBuf(), r0 = H * P.rad * (0.85 + rnd() * 0.3);
  const swayAt = p => Math.pow(Math.max(0, p.y) / H, 1.5) * (H / 10);
  // Tube le long d'une suite de points
  const tube = (pts, rads, sides) => {
    let vAcc = 0; const base = bark.p.length / 3, i0 = bark.i.length;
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
    seg.push([i0, bark.i.length, rads[0]]);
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
  out.bark.userData.seg = seg; TREE_CACHE.set(key, out);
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
    sh.vertexShader = 'attribute vec4 aMat; attribute vec4 aMat2; varying vec4 vMat; varying vec4 vMat2; varying vec3 vTW; varying vec3 vWN;\n' + sh.vertexShader
      .replace('#include <worldpos_vertex>', '#include <worldpos_vertex>\n  vMat = aMat; vMat2 = aMat2; vTW = (modelMatrix * vec4(transformed, 1.0)).xyz; vWN = mat3(modelMatrix) * objectNormal;');
    sh.fragmentShader = `varying vec4 vMat; varying vec4 vMat2; varying vec3 vTW; varying vec3 vWN; uniform vec3 uTc[4]; uniform float uSunK; vec3 mxCaus;
${GLSL_OCEAN}
uniform sampler2D uMir; uniform mat4 uMirMat; uniform float uMirOn;${GLSL_CIEL}
${GLSL_OMBRE}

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
    vec4 m4 = clamp(vMat2, 0.0, 1.0); m4 = smoothstep(0.28, 0.72, m4 + jag * 4.0 * m4 * (1.0 - m4) * vec4(1.0, 0.75, 0.9, 1.0)); m4 /= max(1.0, m4.x + m4.y + m4.z + m4.w); float peint = 1.0 - (m4.x + m4.y + m4.z + m4.w); m3 *= vec3(peint);
    float snow = m3.z, rock = m3.y * (1.0 - snow), sand = m3.x * (1.0 - snow) * (1.0 - rock), grass = clamp(peint - sand - rock - snow, 0.0, 1.0), hol = vMat.w;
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
    float reliefP = 0.0;
    if (m4.x > 0.01) {                                                                                                  // terre : mottes, petits cailloux, plaques humides
      float mo = tF(P.xz * 1.7 + 8.0), fi = mix(0.5, tN(Q * 9.0) * 0.6 + tN(P.xz * 23.0) * 0.4, kF); vec3 ca = mxGrain(Q * 7.0) * smoothstep(0.075, 0.008, px); float pi = step(0.84, ca.y) * ca.x;
      vec3 te = mix(vec3(0.115, 0.070, 0.040), vec3(0.235, 0.150, 0.088), clamp(mo * 0.75 + fi * 0.45 - 0.1, 0.0, 1.0)) * (0.82 + 0.36 * n1); te = mix(te, vec3(0.215, 0.165, 0.125) * (0.7 + 0.6 * ca.z), pi * 0.7);
      c = mix(c, te, m4.x); reliefP += m4.x * (mo * 0.085 + fi * 0.022 + pi * 0.022);
    }
    if (m4.y > 0.01) {                                                                                                  // désert : sable ocre, rides et grandes ondes de vent
      float g8 = mix(0.5, ocN(W * 26.0), gVis), wv8 = (ocN(W * 0.8) - 0.5) * 2.6 + (ocN(W * 0.21) - 0.5) * 3.4, f8 = fract(dot(W, vec2(0.74, 0.67)) * 5.2 + wv8), r8 = f8 < 0.72 ? f8 / 0.72 : (1.0 - f8) / 0.28; r8 = r8 * r8 * (3.0 - 2.0 * r8) * mVis;
      float o8 = sin(dot(W, vec2(0.62, 0.78)) * 1.35 + ocN(W * 0.17) * 9.0) * 0.5 + 0.5;
      vec3 de = mix(vec3(0.42, 0.165, 0.050), vec3(0.66, 0.315, 0.115), clamp(sv * 0.6 + g8 * 0.25 + o8 * 0.2, 0.0, 1.0)) * (0.92 + 0.16 * big) * (1.0 + (r8 - 0.5) * 0.16 * smoothstep(0.14, 0.02, px)) * (1.0 + (grain2 - 0.5) * 0.22);
      c = mix(c, de, m4.y); reliefP += m4.y * (r8 * 0.010 + o8 * 0.045 * smoothstep(1.2, 0.2, px) + g8 * 0.0012 + mxGr); mxGlint = max(mxGlint, m4.y * step(0.988, ocH1(floor(W * 55.0))) * gVis);
    }
    if (m4.z > 0.01) {                                                                                                  // canyon : grès rouge en couches, coulées claires, éboulis sur le plat
      vec3 k8 = mxRoche(P, normalize(vWN), kM, kF); float y8 = P.y * 1.15 + n1 * 3.0 + n2 * 0.8 + k8.x * 0.4, b8 = tN(vec2(y8 * 0.55, 3.1)) * 0.6 + tN(vec2(y8 * 1.9, 8.7)) * 0.4, l8 = mix(0.5, tN(vec2(y8 * 7.0, 1.3)), kM), plat8 = smoothstep(0.75, 0.95, normalize(vWN).y);
      vec3 ro8 = mix(vec3(0.27, 0.085, 0.040), vec3(0.52, 0.205, 0.090), smoothstep(0.25, 0.60, b8)); ro8 = mix(ro8, vec3(0.70, 0.46, 0.29), smoothstep(0.60, 0.80, b8)); k8.y = mix(k8.y, 1.0, plat8); ro8 *= (0.72 + 0.56 * l8) * (0.55 + 0.45 * k8.y) * (0.80 + 0.45 * k8.x);
      float co8 = tN(vec2(dot(P.xz, vec2(0.8, 0.6)) * 1.1, P.y * 0.05)); ro8 *= mix(1.0, 0.72, smoothstep(0.62, 0.85, co8) * (1.0 - plat8));
      vec3 eb = mix(vec3(0.33, 0.125, 0.060), vec3(0.50, 0.235, 0.125), n3) * (0.75 + 0.5 * n4); ro8 = mix(ro8, eb, plat8 * smoothstep(0.35, 0.6, n2 + 0.12) * 0.85);
      c = mix(c, ro8, m4.z); reliefP += m4.z * (k8.x * 0.26 + k8.y * 0.05 + l8 * 0.10 * (1.0 - plat8) + b8 * 0.08);
    }
    if (m4.w > 0.01) {                                                                                                  // gravier : trois tailles de cailloux
      vec3 a8 = mxGrain(Q * 11.0), d8 = mxGrain(P.xz * 27.0 + 4.0); float v8 = smoothstep(0.09, 0.02, px), ba = step(0.35, a8.y) * a8.x, h8 = max(ba, d8.x * 0.55); vec3 t8 = ba > d8.x * 0.55 ? vec3(a8.z, a8.y, 0.0) : vec3(d8.z, d8.y, 0.0);
      vec3 gv = mix(vec3(0.20, 0.185, 0.165), vec3(0.44, 0.415, 0.38), t8.x) * mix(vec3(1.0), vec3(1.10, 0.98, 0.86), step(0.6, t8.y)) * (0.35 + 0.75 * h8); gv = mix(vec3(0.265, 0.250, 0.225) * (0.85 + 0.3 * n3), gv, v8);
      c = mix(c, gv, m4.w); reliefP += m4.w * h8 * 0.030 * v8;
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
    mxBump += reliefP; mxBump *= 1.0 - mxFilm * 0.8;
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
    vec4 ob = texture2D(uMir, clamp(ruv, 0.002, 0.998)) * ed; vec3 sR = reflect(normalize(vTW - cameraPosition), wn); sR.y = max(0.004, sR.y);
    if (uCielOn > 0.5) radiance = mix(radiance, cielVers(normalize(sR), 0.03) * (1.0 - min(ob.a, 1.0)) + ob.rgb, mxFilm); else radiance = mix(radiance, ob.rgb / max(ed, 1e-3), ed * mxFilm);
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
  mat.customProgramCacheKey = () => 'maxy-terrain-8';
  return mat;
}
