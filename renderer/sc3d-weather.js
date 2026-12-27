// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Haydar (MaxyEngine). Licence MIT : voir LICENCE-NATURE-MIT.txt
// Pluie et neige. Les gouttes et les flocons sont calculés par la carte graphique (rien dans la boucle du processeur).
// Une carte des hauteurs vue du ciel, refaite de temps en temps, dit ce qui est à l'abri : il ne pleut pas sous un toit.
// Le sol, les murs et les objets deviennent mouillés (flaques, ronds dans l'eau) ou se couvrent de neige.
import * as THREE from 'three';

const SIZE = 256, SPAN = 64, LOW = -1000;      // carte de 64 m de côté, un point tous les 25 cm
const roof = new THREE.WebGLRenderTarget(SIZE, SIZE, { type: THREE.HalfFloatType, format: THREE.RGBAFormat, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, depthBuffer: true, generateMipmaps: false });
// Objets simples, et non des vecteurs : toutes les copies de matériaux partagent alors la même valeur
const METEO = { x: 0, y: 0, z: 0, w: 0 };      // mouillé, enneigé, temps, pluie en cours
const ROOF = { x: 0, y: 0, z: 0, w: 0 };       // centre (x, z), hauteur de référence, carte prête
const EAUX = new Float32Array(16);                  // jusqu'à 4 plans d'eau : centre (x, z), demi-côté, hauteur. Ni neige ni flaque sous l'eau.
export const ROOF_GLSL = /* glsl */`
uniform sampler2D uMxRoof[1]; uniform vec4 uMxRoofP; uniform vec4 uMeteo; uniform vec4 uMxEaux[4];
float mxHorsEau(vec3 p) { float o = 1.0; for (int k = 0; k < 4; k++) { vec4 e = uMxEaux[k]; if (max(abs(p.x - e.x), abs(p.z - e.y)) < e.z) o *= 1.0 - smoothstep(0.0, 0.22, e.w - p.y); } return o; }
// 1 à l'air libre, 0 à l'abri
float mxOpen(vec3 p, float soft) {
  if (uMxRoofP.w < 0.5) return 1.0; vec2 q = (p.xz - uMxRoofP.xy) / ${SPAN.toFixed(1)}; if (max(abs(q.x), abs(q.y)) > 0.495) return 1.0;
  float h = texture2D(uMxRoof[0], vec2(q.x, -q.y) + 0.5).r + uMxRoofP.z; return 1.0 - smoothstep(0.12, 0.12 + soft, h - p.y);
}`;
/** La météo de la dernière scène dessinée, gardée pour les effets d'image. */
export const METEO_IMAGE = new THREE.Vector4();
export const meteoUniforms = () => ({ uMeteo: { value: METEO }, uMxRoofP: { value: ROOF }, uMxRoof: { value: [roof.texture] }, uMxEaux: { value: EAUX } });

// ---------------------------------------------------------------- Surfaces mouillées ou enneigées
// Ajouté aux matériaux réalistes de three.js la première fois qu'il pleut ou qu'il neige (MAXY_METEO) : sans météo, aucun coût.
/** Le bruit qui dit où sont les flaques : partagé avec les reflets de l'image (sc3d-post.js). */
export const FLAQUE_GLSL = /* glsl */`float mxH2(vec2 p) { vec3 q = fract(vec3(p.xyx) * 0.1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
float mxV2(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(mxH2(i), mxH2(i + vec2(1.0, 0.0)), f.x), mix(mxH2(i + vec2(0.0, 1.0)), mxH2(i + 1.0), f.x), f.y); }
float mxF2(vec2 p) { return mxV2(p) * 0.55 + mxV2(p * 2.17 + 5.3) * 0.29 + mxV2(p * 4.9 + 1.7) * 0.16; }`;
const uniforms = meteoUniforms;
const SURFACE_PARS = /* glsl */`
#if defined(MAXY_METEO) && !defined(MAXY_SEC)
${ROOF_GLSL}
${FLAQUE_GLSL}
// Ronds des gouttes dans une flaque : un impact par case, qui s'élargit et s'éteint
vec2 mxRonds(vec2 p, float t) {
  vec2 s = vec2(0.0);
  for (int k = 0; k < 2; k++) {
    vec2 q = p * (k == 0 ? 3.1 : 4.7) + float(k) * 17.3, c = floor(q); float r = mxH2(c + 3.1), a = fract(t * 1.1 + r); vec2 o = vec2(mxH2(c + floor(t * 1.1 + r) * 7.3), mxH2(c + floor(t * 1.1 + r) * 3.7 + 9.1)) * 0.5 + 0.25, d = fract(q) - o; float l = length(d);
    s += d / max(l, 1e-3) * sin((l - a * 0.5) * 60.0) * smoothstep(0.10, 0.0, abs(l - a * 0.5)) * (1.0 - a) * (1.0 - a);
  }
  return s;
}
#endif
`;
const SURFACE_MAIN = /* glsl */`
#if defined(MAXY_METEO) && !defined(MAXY_SEC)
if (uMeteo.x + uMeteo.y > 0.002) {
  vec3 mxW = -vViewPosition * mat3(viewMatrix) + cameraPosition, mxWn = normalize(normal * mat3(viewMatrix)); float mxO = mxOpen(mxW + mxWn * 0.12, 0.5) * mxHorsEau(mxW), mxD = length(vViewPosition);
  if (uMeteo.x > 0.002 && mxO > 0.0) {
    float wet = uMeteo.x * mxO * (0.45 + 0.55 * smoothstep(-0.2, 0.5, mxWn.y));
    // seules les surfaces poreuses foncent ; le métal et le verre gardent leur couleur et brillent seulement
    diffuseColor.rgb *= mix(1.0, 0.58, wet * smoothstep(0.15, 0.7, roughnessFactor) * (1.0 - metalnessFactor)); roughnessFactor = mix(roughnessFactor, min(roughnessFactor, 0.30), wet);
    float flat_ = smoothstep(0.965, 0.998, mxWn.y); if (flat_ > 0.0) {
      float pu = smoothstep(0.50, 0.62, mxF2(mxW.xz * 0.31 + 7.7) * 0.72 + mxF2(mxW.xz * 1.9) * 0.24 + uMeteo.x * 0.12) * flat_ * smoothstep(0.35, 1.0, uMeteo.x) * mxO;
      diffuseColor.rgb *= 1.0 - 0.42 * pu; roughnessFactor = mix(roughnessFactor, 0.035, pu);
      vec2 ro = mxD < 26.0 ? mxRonds(mxW.xz, uMeteo.z) * uMeteo.w * (1.0 - smoothstep(10.0, 26.0, mxD)) * 0.22 : vec2(0.0);
      normal = normalize(mix(normal, (viewMatrix * vec4(normalize(vec3(ro.x, 1.0, ro.y)), 0.0)).xyz, pu));
    }
  }
  if (uMeteo.y > 0.002 && mxO > 0.0) {
    float n = mxF2(mxW.xz * 1.3 + mxW.y * 0.4), th = mix(1.12, 0.42, uMeteo.y), sn = smoothstep(th - 0.10, th + 0.14, mxWn.y + (n - 0.5) * 0.55) * mxO;
    float mxLu = 1.0;
    #if defined(USE_ALPHATEST) || defined(USE_ALPHAHASH)
      // feuillage : la neige se pose par paquets, le vert et l'ombre du relief restent visibles entre eux
      float mxG = dot(diffuseColor.rgb, vec3(0.30, 0.59, 0.11)), mxP = mxF2(mxW.xz * 1.5) * 0.7 + mxF2(mxW.xz * 0.35 + 3.1) * 0.3; sn = smoothstep(0.35, 0.85, mxWn.y + (mxP - 0.5) * 1.5) * mxO * uMeteo.y * mix(0.45, 0.95, smoothstep(0.01, 0.10, mxG)); mxLu = mix(0.55, 1.05, smoothstep(0.005, 0.14, mxG));
    #endif
    float e = 0.07; vec2 q = mxW.xz * 5.0, g = vec2(mxF2(q + vec2(e, 0.0)) - mxF2(q - vec2(e, 0.0)), mxF2(q + vec2(0.0, e)) - mxF2(q - vec2(0.0, e))) * 1.1 * (1.0 - smoothstep(6.0, 30.0, mxD));
    diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.80, 0.84, 0.90) * (0.93 + 0.10 * n) * mxLu, sn); metalnessFactor *= 1.0 - sn;
    float gl = mxD < 14.0 ? step(0.988, mxH2(floor(mxW.xz * 170.0) + floor(mxW.y * 90.0))) * (1.0 - mxD / 14.0) : 0.0; roughnessFactor = mix(roughnessFactor, 0.78 - 0.55 * gl, sn);
    normal = normalize(mix(normal, normalize((viewMatrix * vec4(normalize(mix(mxWn, vec3(0.0, 1.0, 0.0), 0.35) - vec3(g.x, 0.0, g.y)), 0.0)).xyz), sn));
  }
}
#endif
`;
{
  const C = THREE.ShaderChunk; C.lights_physical_pars_fragment = SURFACE_PARS + C.lights_physical_pars_fragment; C.lights_physical_fragment = SURFACE_MAIN + C.lights_physical_fragment;
  for (const k of ['standard', 'physical']) Object.assign(THREE.ShaderLib[k].uniforms, uniforms());
}
/** Ce matériau reste sec et sans neige : objets qui bougent, personnages, sang, eau. */
export function keepDry(material) { for (const m of [].concat(material)) if (m && m.isMeshStandardMaterial) { m.defines = { ...m.defines, MAXY_SEC: '' }; m.needsUpdate = true; } return material; }

// ---------------------------------------------------------------- Carte des abris
const roofCam = new THREE.OrthographicCamera(-SPAN / 2, SPAN / 2, SPAN / 2, -SPAN / 2, 0.1, 400), _c = new THREE.Vector3(), _col = new THREE.Color(), _v = new THREE.Vector2();
roofCam.rotation.x = -Math.PI / 2;
const roofMat = new THREE.ShaderMaterial({
  uniforms: { uRef: { value: 0 } }, side: THREE.DoubleSide,
  vertexShader: `#include <common>\n#include <batching_pars_vertex>\n#include <skinning_pars_vertex>\nvarying float vY;
void main() {
#include <batching_vertex>
#include <begin_vertex>
#include <skinbase_vertex>
#include <skinning_vertex>
  vec4 p = vec4(transformed, 1.0);
#ifdef USE_BATCHING
  p = batchingMatrix * p;
#endif
#ifdef USE_INSTANCING
  p = instanceMatrix * p;
#endif
  p = modelMatrix * p; vY = p.y; gl_Position = projectionMatrix * viewMatrix * p;
}`, fragmentShader: 'uniform float uRef; varying float vY; void main() { gl_FragColor = vec4(vY - uRef, 0.0, 0.0, 1.0); }'
});
function drawRoof(world, renderer, camera) {
  const scene = world.scene, hidden = []; camera.getWorldPosition(_c); const step = SPAN / SIZE;
  _c.x = Math.round(_c.x / step) * step; _c.z = Math.round(_c.z / step) * step;
  scene.traverse(o => { if (o.isMesh) for (const m of Array.isArray(o.material) ? o.material : [o.material]) if (m && m.isMeshStandardMaterial && !(m.defines && ('MAXY_METEO' in m.defines || 'MAXY_SEC' in m.defines))) { m.defines = { ...m.defines, MAXY_METEO: '' }; m.needsUpdate = true; }
    if (o.visible && (o.isSprite || o.isLine || o.isPoints || o.userData.isFx || o.userData.water || o.userData.noRoof || /^__/.test(o.name))) { o.visible = false; hidden.push(o); } });
  roofCam.position.set(_c.x, _c.y + 200, _c.z); roofCam.updateMatrixWorld(); roofMat.uniforms.uRef.value = _c.y;
  const rt = renderer.getRenderTarget(), xr = renderer.xr.enabled, sh = renderer.shadowMap.autoUpdate, auto = renderer.autoClear, al = renderer.getClearAlpha(), bg = scene.background, ov = scene.overrideMaterial, hooks = [scene.onBeforeRender, scene.onAfterRender], tone = renderer.toneMapping; renderer.getClearColor(_col);
  const noop = THREE.Object3D.prototype.onBeforeRender;
  try {
    scene.background = null; scene.overrideMaterial = roofMat; scene.onBeforeRender = scene.onAfterRender = noop; renderer.xr.enabled = false; renderer.shadowMap.autoUpdate = false; renderer.autoClear = false; renderer.toneMapping = THREE.NoToneMapping;
    renderer.setRenderTarget(roof); renderer.setClearColor(_clear.setRGB(LOW, 0, 0), 1); renderer.clear(true, true, false); renderer.render(scene, roofCam);
  } finally {
    for (const o of hidden) o.visible = true;
    scene.background = bg; scene.overrideMaterial = ov; [scene.onBeforeRender, scene.onAfterRender] = hooks; renderer.xr.enabled = xr; renderer.shadowMap.autoUpdate = sh; renderer.autoClear = auto; renderer.toneMapping = tone; renderer.setClearColor(_col, al); renderer.setRenderTarget(rt);
  }
  const R = world.meteo; R.rx = _c.x; R.ry = _c.y; R.rz = _c.z; R.ready = 1; R.at = performance.now();
}
const _clear = new THREE.Color();

// ---------------------------------------------------------------- Gouttes, éclaboussures et flocons
const FIELD_VERT = /* glsl */`
attribute vec4 aS; uniform vec3 uOff; uniform vec3 uBox; uniform vec3 uVel; uniform float uPx; uniform float uT; uniform float uN;
varying vec2 vU; varying float vA; varying float vS;
${ROOF_GLSL}
float h1(float n) { return fract(sin(n * 127.1) * 43758.5453); }
void main() {
  vU = position.xy * 2.0; vS = aS.w; vec3 c = cameraPosition; gl_Position = vec4(2.0, 2.0, 2.0, 1.0); vA = 0.0; if (aS.w > uN) return;
#if MODE == 0
  // goutte : un trait le long de sa chute, à peine plus large qu'un cheveu
  float sp = 1.0 + floor(h1(aS.w * 91.0) * 3.0) * 0.25; vec3 p = mod(aS.xyz * uBox + vec3(uOff.x, uOff.y * sp, uOff.z) - c + uBox * 0.5, uBox) - uBox * 0.5 + c; p.y += uBox.y * 0.22;
  vec4 v = viewMatrix * vec4(p, 1.0); float d = -v.z; vec3 dir = mat3(viewMatrix) * normalize(vec3(uVel.x, uVel.y * sp, uVel.z)), side = cross(dir, normalize(v.xyz)); side /= max(length(side), 1e-3);
  // aussi longue que la distance parcourue pendant la pose d'une photo (1/60 s), très fine, presque transparente
  float w = 0.0022 + 0.0026 * h1(aS.w * 33.0), ww = max(w, d * uPx * 1.15); vA = pow(w / ww, 0.62) * smoothstep(0.7, 2.6, d) * (1.0 - smoothstep(uBox.x * 0.34, uBox.x * 0.5, length(p.xz - c.xz))) * (0.55 + 0.45 * h1(aS.w * 71.0));
  if (mxOpen(p, 0.05) < 0.5) return; vS = d; gl_Position = projectionMatrix * vec4(v.xyz + dir * position.y * length(uVel) * 0.021 * sp + side * position.x * ww, 1.0);
#elif MODE == 1
  // éclaboussure : une couronne de gouttelettes, là où la goutte touche
  float n = floor(uT * 3.2 + aS.w * 7.0), t = fract(uT * 3.2 + aS.w * 7.0); vec2 o = vec2(h1(n * 1.7 + aS.x * 311.0), h1(n * 2.3 + aS.y * 173.0)) - 0.5; float R = 22.0; vec2 q = (vec2(o.x, o.y)) * R * (0.25 + 0.75 * h1(aS.z * 57.0 + n)) + c.xz;
  if (uMxRoofP.w < 0.5) return; float h = texture2D(uMxRoof[0], vec2((q.x - uMxRoofP.x), -(q.y - uMxRoofP.y)) / ${SPAN.toFixed(1)} + 0.5).r; if (h < -900.0) return;
  vec4 v = viewMatrix * vec4(q.x, h + uMxRoofP.z, q.y, 1.0); float d = -v.z, s = (0.035 + 0.05 * h1(aS.w * 13.0)) * (0.45 + 0.75 * t); vA = (1.0 - t) * smoothstep(0.3, 1.0, d) * (1.0 - smoothstep(7.0, 12.0, d)) * min(1.0, s / (d * uPx * 3.0)); vS = t;
  gl_Position = projectionMatrix * vec4(v.xyz + vec3(position.x * s, (position.y + 0.42) * s, 0.0), 1.0);
#else
  // flocon : il tombe lentement, tourne et dérive
  float sp = 1.0 + floor(h1(aS.w * 91.0) * 4.0) * 0.25; vec3 p = mod(aS.xyz * uBox + vec3(uOff.x, uOff.y * sp, uOff.z) - c + uBox * 0.5, uBox) - uBox * 0.5 + c; p.y += uBox.y * 0.15; float ph = aS.w * 400.0;
  p += vec3(sin(uT * 1.3 * sp + ph) * 0.22 + sin(uT * 0.5 + ph * 1.7) * 0.35, sin(uT * 0.9 + ph) * 0.08, cos(uT * 1.1 * sp + ph * 1.3) * 0.22);
  vec4 v = viewMatrix * vec4(p, 1.0); float d = -v.z, s = 0.022 + 0.036 * h1(aS.w * 57.0) * h1(aS.w * 21.0), w = max(s, d * uPx * 2.6), a = uT * (h1(aS.w * 71.0) - 0.5) * 5.0 + ph;
  vA = min(1.0, s / w * 1.6) * smoothstep(0.2, 0.9, d) * (1.0 - smoothstep(uBox.x * 0.34, uBox.x * 0.5, length(p.xz - c.xz))); if (mxOpen(p, 0.05) < 0.5) return;
  vec2 k = mat2(cos(a), -sin(a), sin(a), cos(a)) * position.xy; k.x *= 0.65 + 0.35 * abs(sin(uT * 2.0 * sp + ph)); gl_Position = projectionMatrix * vec4(v.xyz + vec3(k * w, 0.0), 1.0);
#endif
}`;
const FIELD_FRAG = /* glsl */`
uniform vec3 uCol; varying vec2 vU; varying float vA; varying float vS;
void main() {
  float a = vA;
#if MODE == 0
  a *= (1.0 - smoothstep(0.0, 1.0, abs(vU.x))) * smoothstep(-1.0, -0.35, vU.y) * (1.0 - smoothstep(0.35, 1.0, vU.y)) * 0.62;
#elif MODE == 1
  float t = vS, k = 0.0; for (int i = 0; i < 6; i++) { float f = float(i) / 5.0 * 2.0 - 1.0, x = f * (0.25 + 0.65 * t), y = -0.84 + (1.0 - f * f * 0.45) * 2.6 * t * (1.1 - t); k += 1.0 - smoothstep(0.05, 0.16, length(vU - vec2(x, y))); }
  k += (1.0 - smoothstep(0.03, 0.12, abs(length((vU - vec2(0.0, -0.84)) * vec2(1.0, 3.2)) - 0.85 * t))) * 0.45; a *= min(1.0, k) * 0.6;
#else
  float r = length(vU), an = atan(vU.y, vU.x) + vS * 90.0, b = 0.86 + 0.08 * sin(an * 3.0 + vS * 200.0) + 0.06 * sin(an * 5.0 + vS * 500.0); a *= pow(1.0 - smoothstep(0.0, b, r), 1.3) * 0.95;
#endif
  if (a < 0.004) discard; gl_FragColor = vec4(uCol, a);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;
function field(mode, count, box) {
  const g = new THREE.InstancedBufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute([-0.5, -0.5, 0, 0.5, -0.5, 0, 0.5, 0.5, 0, -0.5, 0.5, 0], 3)); g.setIndex([0, 1, 2, 0, 2, 3]);
  const s = new Float32Array(count * 4); for (let i = 0; i < count; i++) { s[i * 4] = Math.random(); s[i * 4 + 1] = Math.random(); s[i * 4 + 2] = Math.random(); s[i * 4 + 3] = (i + 0.5) / count; } g.setAttribute('aS', new THREE.InstancedBufferAttribute(s, 4)); g.instanceCount = count;
  const u = { ...uniforms(), uOff: { value: new THREE.Vector3() }, uBox: { value: new THREE.Vector3(...box) }, uVel: { value: new THREE.Vector3(0, -9, 0) }, uPx: { value: 0.001 }, uT: { value: 0 }, uN: { value: 1 }, uCol: { value: new THREE.Color() } };
  const m = new THREE.Mesh(g, new THREE.ShaderMaterial({ defines: { MODE: mode }, uniforms: u, vertexShader: FIELD_VERT, fragmentShader: FIELD_FRAG, transparent: true, depthWrite: false, side: THREE.DoubleSide }));
  m.frustumCulled = false; m.raycast = THREE.Object3D.prototype.raycast; m.renderOrder = 4; m.userData.isFx = true; m.userData.u = u;
  m.onBeforeRender = (r, sc, cam) => { u.uPx.value = cam.isPerspectiveCamera ? 2 * Math.tan(cam.fov * Math.PI / 360) / Math.max(1, r.getDrawingBufferSize(_v).y) : 0.001; };
  return m;
}
/** Précipitations d'une scène : world.rain (gouttes et éclaboussures) et world.snow. */
export function buildPrecip(world) {
  world.rain = field(0, 46000, [40, 20, 40]); world.rain.name = '__rain'; const sp = world.splashes = field(1, 1600, [1, 1, 1]); sp.name = '__splash'; world.rain.add(sp);
  world.snow = field(2, 42000, [34, 17, 34]); world.snow.name = '__snow'; world.meteo = { wet: -1, snow: -1, t: 0, ready: 0, at: -1e9, rx: 0, ry: 0, rz: 0, eaux: new Float32Array(16) };
  // Les réglages ne valent que pendant le dessin de cette scène (les vignettes des objets restent sèches)
  const s = world.scene, b = s.onBeforeRender, a = s.onAfterRender;
  s.onBeforeRender = function (...x) { const m = world.meteo, on = world.nature && world.nature.nat.sol !== false ? 1 : 0; METEO.x = Math.max(0, m.wet) * on; METEO.y = Math.max(0, m.snow) * on; METEO.z = m.t; METEO.w = m.rain || 0; ROOF.x = m.rx; ROOF.y = m.rz; ROOF.z = m.ry; ROOF.w = m.ready; EAUX.set(m.eaux); b.apply(this, x); };
  s.onAfterRender = function (...x) { a.apply(this, x); METEO_IMAGE.copy(METEO); METEO.x = METEO.y = 0; };
}
const wrap = (v, n) => ((v % n) + n) % n;
/** À chaque image : chute, vent, sol qui se mouille ou se couvre de neige. */
export function updatePrecip(world, dt, { camera, renderer, rain = 0, snow = 0, wind, light = 1, playing = false, eaux = [] } = {}) {
  const M = world.meteo; if (!M) return; M.eaux.fill(0);
  eaux.slice(0, 4).forEach((m, k) => { const d = m.userData.water.def; m.getWorldPosition(_c); M.eaux[k * 4] = _c.x; M.eaux[k * 4 + 1] = _c.z; M.eaux[k * 4 + 2] = d.horizon ? 1e6 : (+d.size || 300) / 2; M.eaux[k * 4 + 3] = _c.y; });
  M.t = (M.t + dt) % 3600; M.rain = rain > 0 ? 1 : 0;
  const go = (v, to, up, down) => (v < 0 || !playing ? to : to > v ? Math.min(to, v + dt / up) : Math.max(to, v - dt / down));      // scène ouverte sous la pluie : déjà mouillée
  M.wet = go(M.wet, rain > 0 ? 1 : 0, 14, 60); M.snow = go(M.snow, snow > 0 ? 1 : 0, 70, 45);
  const wl = wind ? Math.hypot(wind.x, wind.z) : 0, wk = wl > 9 ? (9 + (wl - 9) * 0.22) / wl : 1, wx = wind ? wind.x * wk : 0, wz = wind ? wind.z * wk : 0;      // une goutte ne file jamais à l'horizontale
  if (rain > 0) { const u = world.rain.userData.u, B = u.uBox.value, o = u.uOff.value, vy = -(8.4 + rain); u.uVel.value.set(wx * 0.62, vy, wz * 0.62); o.set(wrap(o.x + wx * 0.62 * dt, B.x), wrap(o.y + vy * dt, B.y * 4), wrap(o.z + wz * 0.62 * dt, B.z)); u.uN.value = Math.min(1, 0.6 * rain); u.uCol.value.setRGB(0.90, 0.95, 1.0).multiplyScalar(light); const s = world.splashes.userData.u; s.uT.value = M.t; s.uN.value = Math.min(1, 0.65 * rain); s.uCol.value.copy(u.uCol.value); }
  if (snow > 0) { const u = world.snow.userData.u, B = u.uBox.value, o = u.uOff.value; o.set(wrap(o.x + wx * 0.4 * dt, B.x), wrap(o.y - 0.95 * dt, B.y * 4), wrap(o.z + wz * 0.4 * dt, B.z)); u.uT.value = M.t; u.uCol.value.setRGB(0.95, 0.97, 1).multiplyScalar(1.9 * light); }
  if (renderer && camera && (rain > 0 || snow > 0 || M.wet > 0 || M.snow > 0)) {
    camera.getWorldPosition(_c); const now = performance.now(), far = Math.hypot(_c.x - M.rx, _c.z - M.rz) > SPAN * 0.16;
    if (!M.ready || now - M.at > (far ? 250 : 1200)) drawRoof(world, renderer, camera);
  }
}
