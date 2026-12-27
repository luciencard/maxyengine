// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Haydar (MaxyEngine). Licence MIT : voir LICENCE-NATURE-MIT.txt
// Nuages en volume, qu'on peut traverser en avion : cumulus à fond plat et sommet bourgeonnant, ciel couvert, cirrus en altitude.
// Une carte du ciel dit où sont les nuages, un bruit en 3D sculpte les bosses, et la lumière du soleil est suivie dans le nuage
// (plusieurs rebonds : cœur blanc, dessous gris, liseré brillant à contre-jour). L'image est affinée d'une image à l'autre.
// Tout est calculé pour une base à 1100 m ; des nuages réglés plus bas sont plus petits d'autant : vus du sol, ils se ressemblent.
import * as THREE from 'three';
import { GLSL_BRUME, brumeUniforms } from './sc3d-air.js';

const BASE = 1100, TUILE = 15000, CARTE = 512, MOBILE = typeof navigator !== 'undefined' && /Android|iPhone|iPad|Mobile/i.test(navigator.userAgent);
const alea = s => () => { s = (s + 0x6D2B79F5) >>> 0; let t = Math.imul(s ^ (s >>> 15), 1 | s); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };

/** Carte du ciel, qui se répète : R = présence (valeurs réparties également : un seuil de 0,3 couvre 30 % du ciel), G = hauteur, B = grandes zones. */
let CIEL = null;
export function carteCiel() {
  if (CIEL) return CIEL;
  const S = CARTE, N = S * S;
  const val = (C, g) => { const r = alea(g), G = Float32Array.from({ length: C * C }, r); return (x, y) => { const a = x * C, b = y * C, i = Math.floor(a), j = Math.floor(b); let f = a - i, h = b - j; f = f * f * (3 - 2 * f); h = h * h * (3 - 2 * h); const p = (j % C) * C, q = ((j + 1) % C) * C, k = i % C, l = (i + 1) % C; return (G[p + k] * (1 - f) + G[p + l] * f) * (1 - h) + (G[q + k] * (1 - f) + G[q + l] * f) * h; }; };
  const cel = (C, g) => { const r = alea(g), P = Float32Array.from({ length: C * C * 2 }, r); return (x, y) => { const a = x * C, b = y * C, i = Math.floor(a), j = Math.floor(b); let m = 9; for (let v = -1; v <= 1; v++) for (let u = -1; u <= 1; u++) { const q = (((j + v + C) % C) * C + ((i + u + C) % C)) * 2, dx = i + u + P[q] - a, dy = j + v + P[q + 1] - b, d = dx * dx + dy * dy; if (d < m) m = d; } return 1 - Math.min(1, Math.sqrt(m)); }; };
  const a = val(5, 1), b = val(11, 2), c = val(23, 3), c2 = val(47, 6), d = cel(9, 4), e = cel(21, 5), g = val(7, 7), h = val(15, 8), z = val(3, 9);
  const R = new Float32Array(N), data = new Uint16Array(N * 4), demi = THREE.DataUtils.toHalfFloat, H = new Uint32Array(4097);
  for (let y = 0, i = 0; y < S; y++) for (let x = 0; x < S; x++, i++) {
    const u = x / S, v = y / S;
    R[i] = a(u, v) * 0.32 + b(u, v) * 0.24 + c(u, v) * 0.13 + c2(u, v) * 0.05 + d(u, v) * 0.17 + e(u, v) * 0.09; H[(R[i] * 4096) | 0]++;
    data[i * 4 + 1] = demi(Math.max(0, Math.min(1, (g(u, v) * 0.65 + h(u, v) * 0.35 - 0.2) / 0.6))); data[i * 4 + 2] = demi(z(u, v)); data[i * 4 + 3] = demi(1);
  }
  const rang = new Float32Array(4098); for (let i = 0; i < 4097; i++) rang[i + 1] = rang[i] + H[i] / N;
  for (let i = 0; i < N; i++) { const w = R[i] * 4096, k = w | 0; data[i * 4] = demi(rang[k] + (rang[k + 1] - rang[k]) * (w - k)); }
  const t = new THREE.DataTexture(data, S, S, THREE.RGBAFormat, THREE.HalfFloatType);      // 16 bits : avec 8, des marches se voient sur les flancs
  t.wrapS = t.wrapT = THREE.RepeatWrapping; t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearFilter; t.generateMipmaps = false; t.needsUpdate = true;
  return (CIEL = t);
}

/** Ombre des nuages sur le sol et la mer. */
export const CSH = { uCsMap: { value: null }, uCsOn: { value: 0 }, uCsCover: { value: 0.3 }, uCsBase: { value: 500 }, uCsK: { value: 1 }, uCsSun: { value: new THREE.Vector3(0, 1, 0) }, uCsShift: { value: new THREE.Vector3() } };
export const GLSL_OMBRE = /* glsl */`
uniform sampler2D uCsMap; uniform float uCsOn, uCsCover, uCsBase, uCsK; uniform vec3 uCsSun, uCsShift;
// Le point de la couche de nuages au-dessus, dans la direction du soleil
float ombreNuage(vec3 w) {
  if (uCsOn < 0.5) return 1.0;
  vec3 p = w + uCsSun * ((uCsBase - w.y) / max(uCsSun.y, 0.12));
  float c = (textureLod(uCsMap, (p.xz + uCsShift.xz) * uCsK, 0.0).r - 1.0 + uCsCover) / 0.45;
  return 1.0 - 0.62 * smoothstep(0.08, 0.55, c);
}`;

const TETE = 'precision highp float; precision highp int; precision highp sampler2D; precision highp sampler3D;\n';
const PLEIN = 'in vec3 position; void main(){ gl_Position = vec4(position.xy, 0.0, 1.0); }';
/** Bruit en 3D qui se répète, dessiné tranche par tranche : R = masses gonflées, G = petites bosses rondes, B = filaments. Un par carte graphique. */
const BRUITS = new WeakMap();
function bruit3D(renderer) {
  let rt = BRUITS.get(renderer); if (rt) return rt.texture;
  const S = MOBILE ? 64 : 128; rt = new THREE.WebGL3DRenderTarget(S, S, S, { depthBuffer: false });
  const t = rt.texture; t.format = THREE.RGBAFormat; t.type = THREE.UnsignedByteType; t.wrapS = t.wrapT = t.wrapR = THREE.RepeatWrapping; t.minFilter = t.magFilter = THREE.LinearFilter; t.generateMipmaps = false;
  const m = new THREE.RawShaderMaterial({ glslVersion: THREE.GLSL3, depthTest: false, depthWrite: false, uniforms: { uZ: { value: 0 } }, vertexShader: PLEIN, fragmentShader: TETE + `
    uniform float uZ; out vec4 o;
    uvec3 pcg(uvec3 v) { v = v * 1664525u + 1013904223u; v.x += v.y * v.z; v.y += v.z * v.x; v.z += v.x * v.y; v ^= v >> 16u; v.x += v.y * v.z; v.y += v.z * v.x; v.z += v.x * v.y; return v; }
    vec3 h3(ivec3 i, int c, int g) { return vec3(pcg(uvec3(((i % c) + c) % c) + uvec3(g * 71, g * 13, g * 37))) / 4294967295.0; }
    float per(vec3 p, int c, int g) { p *= float(c); ivec3 i = ivec3(floor(p)); vec3 f = fract(p), u = f * f * f * (f * (f * 6.0 - 15.0) + 10.0); float r = 0.0;
      for (int k = 0; k < 8; k++) { ivec3 e = ivec3(k & 1, (k >> 1) & 1, k >> 2); vec3 w = mix(1.0 - u, u, vec3(e)); r += w.x * w.y * w.z * dot(normalize(h3(i + e, c, g) * 2.0 - 1.0), f - vec3(e)); } return r; }
    float wor(vec3 p, int c, int g) { p *= float(c); ivec3 i = ivec3(floor(p)); vec3 f = fract(p); float m = 9.0;
      for (int z = -1; z <= 1; z++) for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) { vec3 d = vec3(x, y, z) + h3(i + ivec3(x, y, z), c, g) - f; m = min(m, dot(d, d)); } return 1.0 - min(1.0, sqrt(m)); }
    void main() { vec3 p = vec3(gl_FragCoord.xy / ${S}.0, uZ);
      float a = per(p, 4, 1) + per(p, 8, 2) * 0.5 + per(p, 16, 3) * 0.25 + per(p, 32, 4) * 0.12; a = clamp(a * 0.62 + 0.5, 0.0, 1.0);
      float w8 = wor(p, 8, 6), w16 = wor(p, 16, 7), w32 = wor(p, 32, 8), w = wor(p, 4, 5) * 0.55 + w8 * 0.3 + w16 * 0.15;
      float m = clamp((a - (w - 1.0) * 0.9) / (1.0 - (w - 1.0) * 0.9), 0.0, 1.0);          // masses rondes, regroupées
      float f = 1.0 - abs(per(p, 8, 9) + per(p, 16, 10) * 0.5 + per(p, 32, 11) * 0.25) * 2.2;
      o = vec4(clamp((m - 0.38) / 0.5, 0.0, 1.0), clamp((w8 * 0.5 + w16 * 0.32 + w32 * 0.18 - 0.22) / 0.6, 0.0, 1.0), clamp(f, 0.0, 1.0), 1.0); }` });
  const q = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), m), sc = new THREE.Scene(), cam = new THREE.Camera(); q.frustumCulled = false; sc.add(q);
  for (let z = 0; z < S; z++) { m.uniforms.uZ.value = (z + 0.5) / S; renderer.setRenderTarget(rt, z); renderer.render(sc, cam); }
  // Versions réduites pour le lointain : three.js ne les fait pas pour une image en 3D
  const gl = renderer.getContext(), g = renderer.properties.get(t).__webglTexture;
  if (g) { renderer.state.bindTexture(gl.TEXTURE_3D, g); gl.generateMipmap(gl.TEXTURE_3D); gl.texParameteri(gl.TEXTURE_3D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR); renderer.state.unbindTexture(); }
  m.dispose(); q.geometry.dispose(); BRUITS.set(renderer, rt);
  return t;
}

const RAYON = `uniform mat4 uVue; uniform vec4 uPj; uniform vec3 uOeil;
vec3 rayon(vec2 uv) { vec2 n = uv * 2.0 - 1.0; return normalize(mat3(uVue) * vec3((n + uPj.zw) / uPj.xy, -1.0)); }`;
const MARCHE = TETE + `
layout(location = 0) out vec4 oCol; layout(location = 1) out vec4 oDst;
uniform sampler3D uNoise; uniform sampler2D uMap; ${RAYON}
uniform float uK, uCover, uBase, uEp, uDens, uSteps, uTemps, uCirrus; uniform int uImage; uniform vec2 uForme; uniform float uAir; uniform vec4 uEcl;      // forme : dessus aplati, enclume ; éclair : place et force
uniform vec3 uSun, uLight, uAmbTop, uAmbBot, uHaze, uShift; uniform vec2 uTaille, uDecal;
float hg(float mu, float g) { float a = 1.0 - g * g, b = 1.0 + g * g - 2.0 * g * mu; return a / (b * sqrt(b)); }
// Densité au point q (en mètres, base à ${BASE}). lod : finesse ; fin : petites bosses comprises ; hf : hauteur dans le nuage
float gTop; vec3 gAl = vec3(0.0);      // gAl : décalage au hasard d'une case du bruit, différent à chaque image : moyenné, il efface les arêtes entre les cases
// Lecture lisse de la carte (cubique) : en lecture simple, chaque case de la carte laisse une arête verticale sur les flancs
vec4 carte(vec2 uv, float lod) {
  if (lod > 1.6) return textureLod(uMap, uv, 0.0);
  vec2 p = uv * ${CARTE}.0 - 0.5, i = floor(p), f = p - i, g = 1.0 - f, w0 = g * g * g / 6.0, w1 = 2.0 / 3.0 - 0.5 * f * f * (2.0 - f), w2 = 2.0 / 3.0 - 0.5 * g * g * (2.0 - g), w3 = f * f * f / 6.0, a = w0 + w1, b = w2 + w3;
  vec2 u = (i - 0.5 + w1 / a) / ${CARTE}.0, v = (i + 1.5 + w3 / b) / ${CARTE}.0;
  return (textureLod(uMap, u, 0.0) * a.x + textureLod(uMap, vec2(v.x, u.y), 0.0) * b.x) * a.y + (textureLod(uMap, vec2(u.x, v.y), 0.0) * a.x + textureLod(uMap, v, 0.0) * b.x) * b.y;
}
float dens(vec3 q, float lod, bool fin, out float hf) {
  float h = (q.y - uBase) / uEp; hf = 0.0; if (h <= 0.0 || h >= 1.0) return 0.0;
  // Le nuage penche et ondule en montant : aucun flanc droit comme un mur
  vec3 w = textureLod(uNoise, q / 5200.0 + gAl, max(0.0, lod)).rgb; vec2 xz = q.xz + (w.rb - 0.45) * (300.0 + 1500.0 * h);
  vec2 uv = xz / ${TUILE}.0; vec4 m = carte(uv, lod);
  float couv = smoothstep(0.62, 0.95, uCover), zone = textureLod(uMap, uv * 0.23 + 0.37, 0.0).b - 0.5, cv = (m.r - 1.0 + uCover * (1.0 + zone * 0.8)) / 0.42;
  float encl = uForme.y * smoothstep(0.60, 0.80, h) * smoothstep(-0.62, 0.10, cv); cv += encl * 0.55;      // enclume : arrivé très haut, le nuage d'orage s'étale
  if (cv <= -0.05) return 0.0; cv = clamp(cv + 0.03, 0.0, 1.0);
  float top = mix((0.22 + 0.78 * m.g * m.g) * (0.22 + 0.78 * smoothstep(0.0, 0.75, cv)), 0.55 + 0.4 * m.g, max(couv, uForme.x)); top = mix(top, 1.0, encl); gTop = top;
  float bas = (w.g - 0.5) * 90.0 / uEp; h -= bas; if (h <= 0.0) return 0.0; hf = h / top; if (hf >= 1.0) return 0.0;
  // Présence : large et nette en bas, resserrée en dôme vers le haut ; le grand bruit y taille des tours
  float n = textureLod(uNoise, q / 2700.0 + gAl * 1.7, max(0.0, lod + 0.4)).r, dome = mix(1.0 - pow(hf, 2.2), 1.0 - pow(hf, 9.0), encl), pied = smoothstep(0.0, 75.0 / uEp, h);
  float p = mix(sqrt(cv) * (0.35 + 0.65 * dome), smoothstep(0.0, 0.3, cv) * (0.55 + 0.45 * dome), couv) * pied;
  float x = p * mix(1.46, 1.30, couv) - (1.0 - n) * mix(0.95, 0.72, couv); if (x <= 0.0) return 0.0;
  // Bourgeons : bosses rondes de trois tailles qui rongent le bord, dessous plus effiloché
  float haut = smoothstep(0.0, 0.16, hf), k = mix(1.0, 0.55, couv), bord = 1.0 - smoothstep(0.10, 0.75, x);
  float g = textureLod(uNoise, q / 1250.0 + gAl * 2.0 + vec3(0.0, -uTemps * 0.0005, 0.0), max(0.0, lod + 1.4)).g; x -= mix(g * 0.75, 1.0 - g, haut) * mix(0.66, 0.46, couv) * k * (0.40 + 0.60 * bord);
  if (x <= 0.0) return 0.0;
  float ef = smoothstep(0.35, 0.70, w.g + (0.35 - hf) * 0.35);      // où le nuage s'évapore, ses bords s'effilochent ; ailleurs ils bourgeonnent, nets
  if (fin) {
    float bd = 1.0 - smoothstep(0.05, 0.62, x); vec3 e2 = textureLod(uNoise, q.zxy / 430.0 + gAl * 3.0 + vec3(0.0, -uTemps * 0.0016, 0.0), max(0.0, lod + 3.0)).rgb; x -= mix(mix(e2.g, 1.0 - e2.g, haut), 1.15 * e2.b - 0.15, ef * 0.6) * 0.46 * k * bd;
    if (x <= 0.0) return 0.0; float l3 = lod + 4.6;      // dentelle la plus fine, seulement assez près pour la voir
    if (l3 < 3.5) { vec3 e3 = textureLod(uNoise, q.yzx / 132.0 + gAl * 5.0 + (e2 - 0.5) * 0.10 + vec3(0.0, uTemps * 0.004, 0.0), max(0.0, l3)).rgb; x -= mix(1.0 - e3.g, e3.b, 0.35 + 0.4 * ef) * 0.24 * k * (1.0 - smoothstep(0.0, 0.36, x)) * (1.0 - smoothstep(2.0, 3.5, l3)); }
  }
  else x -= 0.09;
  return clamp(x * mix(mix(4.8, 1.9, ef * (1.0 - smoothstep(0.1, 0.5, x))), 3.0, couv), 0.0, 1.0) * mix(0.5, 1.0, smoothstep(0.0, 0.45, hf)) * uDens;
}
void main() {
  vec2 px = gl_FragCoord.xy; vec3 rd = rayon((px + uDecal) / uTaille), ro = vec3(uOeil.x + uShift.x, uOeil.y, uOeil.z + uShift.z) * uK;
  oCol = vec4(0.0); oDst = vec4(0.0);
  float t0, t1, haut = uBase + uEp, MAXD = 46000.0 * uAir, mu = dot(rd, uSun), hf;
  if (abs(rd.y) < 1e-4) { t0 = 0.0; t1 = ro.y > uBase && ro.y < haut ? MAXD : -1.0; } else { float a = (uBase - ro.y) / rd.y, b = (haut - ro.y) / rd.y; t0 = max(min(a, b), 0.0); t1 = min(max(a, b), MAXD); }
  vec3 L = vec3(0.0); float T = 1.0, sD = 0.0, sW = 0.0;
  if (t1 > t0) {
    // Lumière qui rebondit : trois ordres, de plus en plus diffus et de moins en moins absorbés
    vec3 ph = vec3(mix(hg(mu, 0.80), hg(mu, -0.25), 0.4), mix(hg(mu, 0.42), hg(mu, -0.12), 0.4), mix(hg(mu, 0.18), 1.0, 0.5)); ph.x = min(ph.x, 9.0);
    float j = fract(52.9829189 * fract(dot(px + 5.588238 * float(uImage % 64), vec2(0.06711056, 0.00583715))));
    gAl = (fract(vec3(j, j * 7.1317 + 0.37 * float(uImage % 64), j * 13.733 + 0.618034 * float(uImage % 64))) - 0.5) / float(textureSize(uNoise, 0).x);
    float t = t0, fin = 0.0, gros = max(42.0, t * 0.020); t += gros * j;
    for (int i = 0; i < 160; i++) {
      if (float(i) >= uSteps || t > t1 || T < 0.012) break;
      vec3 p = ro + rd * t; float pas = max(8.0, t * 0.0030), lod = log2(max(1.0, t) * 0.0020 / 30.0), d = dens(p, lod, true, hf);
      if (d > 0.0 && fin <= 0.0) { t = max(t0, t - gros) + pas * j; fin = gros / pas + 4.0; gros = pas; continue; }     // bord trouvé : on recule, puis on avance finement
      if (d > 0.0) {
        float od = 0.0, l = 16.0, s = 0.0, hh, base2 = hf, ep = gTop;
        for (int k = 0; k < 5; k++) { od += dens(p + uSun * (s + l * (0.3 + 0.5 * j)), max(lod, -2.0) + float(k) * 0.7, k < 2, hh) * l; s += l; l *= 2.1; }
        od *= 0.075;
        vec3 at = exp(-od * vec3(1.15, 0.36, 0.080)); float so = dot(at * ph, vec3(0.46, 0.34, 0.27)) * mix(1.0, 0.62 + 0.38 * smoothstep(0.0, 1.1, od + d * 0.5), 0.75 * smoothstep(0.7, -0.4, mu));      // les bords tournés vers le soleil renvoient moins de lumière que le cœur : c'est ce qui dessine les bosses
        float ciel = mix(0.42, 1.0, base2) * mix(1.0, uCover > 0.8 ? 0.8 : 0.42, dens(p + vec3(0.0, 85.0, 0.0), max(lod, 0.0), false, hh)) * mix(1.0, 2.1 - 1.7 * ep, uCover > 0.8 ? 1.0 : 0.3);      // les creux et le dessous des nuages épais voient moins de ciel
        vec3 mt = textureLod(uNoise, p / 1700.0 + gAl, max(0.0, lod + 0.6)).rgb; ciel *= mix(0.62, 1.30, clamp(mt.g * 0.65 + mt.r * 0.45, 0.0, 1.0));      // le dessous n'est pas uni : bosses et creux voient plus ou moins de ciel
        vec3 S = uLight * so * 1.12 + mix(uAmbBot, uAmbTop, smoothstep(0.0, 0.9, base2)) * ciel;
        if (uEcl.w > 0.0) { vec3 e = p - uEcl.xyz; e.y *= 0.8; float le = length(e); S += vec3(0.66, 0.74, 1.0) * uEcl.w * (exp(-le / 520.0) * 9.0 + exp(-le / 2600.0) * 0.8); }      // l'éclair allume le nuage de l'intérieur
        float tr = exp(-0.050 * d * pas), w = T * (1.0 - tr);
        L += S * w; sD += t * w; sW += w; T *= tr; fin = 5.0;
      }
      if (fin > 0.0) { t += pas; fin -= 1.0; gros = pas; } else { gros = max(42.0, t * 0.020); t += gros; }
    }
  }
  float tm = sW > 0.0 ? sD / sW : 0.0, A = 1.0 - T;
  if (uCover > 0.8 && ro.y < uBase && rd.y > -0.02) { float b = smoothstep(0.8, 1.0, uCover) * smoothstep(20000.0, 44000.0, (rd.y < 1e-4 ? MAXD : t0) / uAir); L = mix(L, uHaze, b); A = mix(A, 1.0, b); T = 1.0 - A; if (tm == 0.0) tm = MAXD * 0.6; }   // couvert jusqu'à l'horizon
  if (A > 0.0) {
    // Air entre l'œil et le nuage : au loin il se fond dans la couleur du ciel derrière lui (ou dans la brume si tout est couvert)
    float f = exp(-pow(tm / (24000.0 * uAir), 1.35)), couv = max(smoothstep(0.8, 1.0, uCover), smoothstep(0.0, -0.03, rd.y));      // vus d'en haut, ils se fondent dans la brume, pas dans la mer
    vec3 c = L / A;
    A *= mix(f, 1.0, couv); L = mix(uHaze, c, mix(0.35 + 0.65 * f, f, couv)) * A; T = 1.0 - A;
  }
  // Cirrus : voiles de glace étirés par le vent, très haut
  if (uCirrus > 0.0 && rd.y > 0.015 && ro.y < 7000.0 && T > 0.02) {
    float tc = (8200.0 - ro.y) / rd.y; vec2 c = (ro.xz + rd.xz * tc) * mat2(0.86, 0.5, -0.5, 0.86), g = c + (textureLod(uNoise, vec3(c / 52000.0, 0.2), 1.0).rb - 0.5) * vec2(300.0, 900.0);
    float lc = max(0.0, log2(tc / 22000.0));
    float v = textureLod(uNoise, vec3(g.x / 90000.0, g.y / 34000.0, 0.45), 0.0).r, st = textureLod(uNoise, vec3(g.x / 52000.0, g.y / 6500.0, 0.7), lc).r * 0.6 + textureLod(uNoise, vec3(g.x / 30000.0, g.y / 2300.0, 0.1), lc).r * 0.28 + textureLod(uNoise, vec3(g.x / 17000.0, g.y / 900.0, 0.3), lc).r * 0.12;
    float a = smoothstep(0.38, 0.85, v) * smoothstep(0.30, 0.85, st + 0.25 * v - 0.08) * 0.62 * uCirrus * smoothstep(0.02, 0.22, rd.y);
    vec3 cc = uLight * (0.24 + 0.10 * min(5.0, hg(mu, 0.6))) + uAmbTop * 0.8; L += cc * a * T; T *= 1.0 - a; if (tm == 0.0) tm = tc;
  }
  if (T > 0.998) return;
  oCol = vec4(L, 1.0 - T); oDst = vec4(tm / uK, 0.0, 0.0, 1.0);
}`;
// Affinage : l'image d'avant, replacée selon le mouvement de la caméra et du vent, se mêle à la nouvelle
const AFFINE = TETE + `
layout(location = 0) out vec4 oCol; layout(location = 1) out vec4 oDst;
uniform sampler2D uCur, uCurD, uHist, uHistD; ${RAYON}
uniform mat4 uAvant; uniform vec3 uGlisse; uniform vec2 uTaille, uDecal, uGrand; uniform float uPart, uLoin;
void main() {
  vec2 uv = gl_FragCoord.xy / uGrand, uc = uv - uDecal / uTaille; vec4 c = texture(uCur, uc); float d = texture(uCurD, uc).r;
  ivec2 b = ivec2(uc * uTaille), M = ivec2(uTaille) - 1; vec4 m = vec4(0.0), q = vec4(0.0); float dm = 0.0;
  for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) { ivec2 i = clamp(b + ivec2(x, y), ivec2(0), M); vec4 s = texelFetch(uCur, i, 0); m += s; q += s * s; dm = max(dm, texelFetch(uCurD, i, 0).r); }
  m /= 9.0; q = sqrt(max(q / 9.0 - m * m, 0.0));
  oCol = c; oDst = vec4(dm, 0.0, 0.0, 1.0); if (uPart >= 1.0) return;
  vec4 a = uAvant * vec4(uOeil + rayon(uv) * (dm > 0.0 ? dm : uLoin) + uGlisse, 1.0); vec2 u = a.xy / a.w * 0.5 + 0.5;
  if (a.w <= 0.0 || any(lessThan(u, vec2(0.0))) || any(greaterThan(u, vec2(1.0)))) return;
  vec4 h = texture(uHist, u); h = clamp(h, m - q * 2.4 - 0.004, m + q * 2.4 + 0.004);
  vec2 e = (fract(uc * uTaille) - 0.5) * 2.0; float pres = exp(-dot(e, e) * 1.6);          // un point mesuré tout près compte davantage
  oCol = mix(h, c, clamp(uPart * mix(0.45, 1.7, pres), 0.0, 1.0));
}`;
const HALTON = Array.from({ length: 16 }, (_, i) => [2, 3].map(b => { let f = 1, r = 0, n = i + 1; while (n) { f /= b; r += f * (n % b); n = Math.floor(n / b); } return r - 0.5; }));

/** L'objet du ciel. material.uniforms : réglages (voir reglerNuages) ; userData.glisse : décalage du vent, en mètres. */
export function makeVolClouds() {
  const v3 = (x = 0, y = 0, z = 0) => ({ value: new THREE.Vector3(x, y, z) }), v2 = () => ({ value: new THREE.Vector2(1, 1) });
  const cadre = { uVue: { value: new THREE.Matrix4() }, uPj: { value: new THREE.Vector4() }, uOeil: v3(), uTaille: v2(), uDecal: v2() };
  const uniforms = {
    uNoise: { value: null }, uMap: { value: null }, uTemps: { value: 0 }, uImage: { value: 0 }, uK: { value: 1 }, uCover: { value: 0.3 }, uBase: { value: BASE }, uEp: { value: 1500 }, uDens: { value: 1 }, uCirrus: { value: 0.5 },
    uSteps: { value: MOBILE ? 64 : 128 }, uSun: v3(0, 1, 0), uLight: { value: new THREE.Color(1, 1, 1) }, uAmbTop: { value: new THREE.Color(0.4, 0.5, 0.7) }, uAmbBot: { value: new THREE.Color(0.2, 0.22, 0.27) }, uHaze: { value: new THREE.Color(0.7, 0.78, 0.86) }, uShift: v3(), uForme: v2(), uAir: { value: 1 }, uEcl: { value: new THREE.Vector4(0, 0, 0, 0) }, ...cadre
  };
  const brut = (u, fragmentShader) => new THREE.RawShaderMaterial({ glslVersion: THREE.GLSL3, depthTest: false, depthWrite: false, blending: THREE.NoBlending, uniforms: u, vertexShader: PLEIN, fragmentShader });
  const marche = brut(uniforms, MARCHE), marcheCube = brut(uniforms, MARCHE), affine = brut({ ...cadre, uCur: { value: null }, uCurD: { value: null }, uHist: { value: null }, uHistD: { value: null }, uAvant: { value: new THREE.Matrix4() }, uGlisse: v3(), uGrand: v2(), uPart: { value: 1 }, uLoin: { value: 30000 } }, AFFINE);
  const mat = new THREE.ShaderMaterial({
    uniforms: { uCol: { value: null }, uDst: { value: null }, uProche: { value: 0 }, ...brumeUniforms() }, transparent: true, depthWrite: false, depthTest: true, fog: false,
    blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor, blendSrcAlpha: THREE.OneFactor, blendDstAlpha: THREE.OneMinusSrcAlphaFactor,
    vertexShader: 'varying vec2 vUv2; varying vec3 vR; void main(){ vUv2 = position.xy * 0.5 + 0.5; vR = vec3((position.x + projectionMatrix[2][0]) / projectionMatrix[0][0], (position.y + projectionMatrix[2][1]) / projectionMatrix[1][1], -1.0); gl_Position = vec4(position.xy, 0.0, 1.0); }',
    fragmentShader: `${GLSL_BRUME} uniform float uProche; uniform sampler2D uCol, uDst; uniform mat4 projectionMatrix; varying vec2 vUv2; varying vec3 vR;
      void main(){
        vec2 e = 1.05 / vec2(textureSize(uCol, 0)); vec4 c = texture2D(uCol, vUv2) * 0.40 + (texture2D(uCol, vUv2 + e) + texture2D(uCol, vUv2 - e) + texture2D(uCol, vUv2 + vec2(e.x, -e.y)) + texture2D(uCol, vUv2 + vec2(-e.x, e.y))) * 0.15; if (c.a < 0.003) discard;      // adoucit le grain du calcul
        vec3 rm = normalize(vR) * mat3(viewMatrix); if (uBrA.w > 0.0 && uProche > 0.0) c *= 1.0 - mix(1.0, uProche, smoothstep(0.0, 0.22, abs(rm.y))) * mxBrF(rm * max(texture2D(uDst, vUv2).r, 0.5), cameraPosition.y);      // brouillard et pluie passent devant les nuages, et les cachent tout à fait à l'horizon
        vec4 cp = projectionMatrix * vec4(normalize(vR) * max(texture2D(uDst, vUv2).r, 0.5), 1.0);   // devant ou derrière les objets
        gl_FragDepth = clamp(cp.z / cp.w * 0.5 + 0.5, 0.0, 0.9999999);
        gl_FragColor = vec4(c.rgb / c.a, 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
        gl_FragColor = vec4(gl_FragColor.rgb * c.a, c.a);
      }`
  });
  const m = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), mat);
  m.name = '__volClouds'; m.renderOrder = 2; m.frustumCulled = false; m.raycast = () => {};
  Object.assign(m.userData, { march: marche, reglages: uniforms, glisse: new THREE.Vector3() });
  const quad = new THREE.Mesh(m.geometry, marche), sc = new THREE.Scene(), cam0 = new THREE.Camera(); quad.frustumCulled = false; sc.add(quad);
  const vues = new Map(), prevClear = new THREE.Color(), size = new THREE.Vector2(), pv = new THREE.Matrix4(), oeil = new THREE.Vector3(), dir = new THREE.Vector3();
  const cible = (w, h) => new THREE.WebGLRenderTarget(w, h, { count: 2, type: THREE.HalfFloatType, depthBuffer: false, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter });
  const jette = v => { v.cur.dispose(); v.a.dispose(); v.b.dispose(); };
  m.onBeforeRender = (renderer, scene, camera) => {
    const cur = renderer.getRenderTarget(), miroir = !!(cur && cur.depthTexture && cur.texture.generateMipmaps);
    if (camera.viewport) size.set(camera.viewport.z, camera.viewport.w); else if (cur) size.set(cur.width, cur.height); else renderer.getDrawingBufferSize(size);
    const k = Math.min(1, (miroir ? 700 : 1920) / Math.max(1, size.x)), W = Math.max(32, Math.round(size.x * k)), H = Math.max(32, Math.round(size.y * k)), r = MOBILE ? 3 : 2, w = Math.ceil(W / r), h = Math.ceil(H / r);
    let v = vues.get(camera.uuid);
    if (!v) { if (vues.size > 3) { const [c, x] = vues.entries().next().value; jette(x); vues.delete(c); } v = { cur: cible(w, h), a: cible(W, H), b: cible(W, H), n: 0, pv: new THREE.Matrix4(), oeil: new THREE.Vector3(), dir: new THREE.Vector3(), glisse: new THREE.Vector3(), f: 0 }; }
    else vues.delete(camera.uuid);
    vues.set(camera.uuid, v);      // la plus récente en dernier
    if (v.a.width !== W || v.a.height !== H) { v.cur.setSize(w, h); v.a.setSize(W, H); v.b.setSize(W, H); v.n = 0; }
    const e = camera.projectionMatrix.elements; oeil.setFromMatrixPosition(camera.matrixWorld); dir.set(-camera.matrixWorld.elements[8], -camera.matrixWorld.elements[9], -camera.matrixWorld.elements[10]);
    if (dir.dot(v.dir) < 0.9 || oeil.distanceToSquared(v.oeil) > 90000 || m.userData.glisse.distanceToSquared(v.glisse) > 90000) v.n = 0;      // la caméra a sauté ailleurs
    uniforms.uVue.value.copy(camera.matrixWorld); uniforms.uPj.value.set(e[0], e[5], e[8], e[9]); uniforms.uOeil.value.copy(oeil); uniforms.uTaille.value.set(w, h); uniforms.uTemps.value = m.userData.temps || 0;
    pv.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
    const A = affine.uniforms; A.uGrand.value.set(W, H); A.uAvant.value.copy(v.pv); A.uGlisse.value.subVectors(m.userData.glisse, v.glisse); A.uLoin.value = 30000 / uniforms.uK.value;
    const prevAlpha = renderer.getClearAlpha(), prevAuto = renderer.autoClear, xr = renderer.xr.enabled, om = renderer.shadowMap.autoUpdate; renderer.getClearColor(prevClear);
    renderer.autoClear = false; renderer.xr.enabled = false; renderer.shadowMap.autoUpdate = false;
    try {
      uniforms.uNoise.value = bruit3D(renderer); uniforms.uMap.value = carteCiel();
      for (let i = v.n ? 1 : 12; i > 0; i--) {
        const [x, y] = HALTON[v.f % 16]; uniforms.uDecal.value.set(x, y); uniforms.uImage.value = v.f++;
        quad.material = marche; renderer.setRenderTarget(v.cur); renderer.render(sc, cam0);
        A.uCur.value = v.cur.textures[0]; A.uCurD.value = v.cur.textures[1]; A.uHist.value = v.a.textures[0]; A.uHistD.value = v.a.textures[1]; A.uPart.value = Math.max(1 / (v.n + 1), m.userData.vif > 0 ? 0.5 : 0.09);
        quad.material = affine; renderer.setRenderTarget(v.b); renderer.render(sc, cam0);
        const t = v.a; v.a = v.b; v.b = t; v.n++; A.uAvant.value.copy(pv); A.uGlisse.value.set(0, 0, 0);
      }
    } finally {
      renderer.autoClear = prevAuto; renderer.xr.enabled = xr; renderer.shadowMap.autoUpdate = om; renderer.setClearColor(prevClear, prevAlpha); renderer.setRenderTarget(cur);
      if (camera.viewport !== undefined) renderer.state.viewport(camera.viewport);
    }
    v.pv.copy(pv); v.oeil.copy(oeil); v.dir.copy(dir); v.glisse.copy(m.userData.glisse);
    mat.uniforms.uCol.value = v.a.textures[0]; mat.uniforms.uDst.value = v.a.textures[1];
  };
  // Une face de la carte du ciel (sc3d-ciel.js) : les nuages vus dans cette direction, mêlés aux passages d'avant
  Object.assign(marcheCube, { transparent: true, blending: THREE.CustomBlending, blendSrc: THREE.ConstantAlphaFactor, blendDst: THREE.OneMinusConstantAlphaFactor, blendSrcAlpha: THREE.ConstantAlphaFactor, blendDstAlpha: THREE.OneMinusConstantAlphaFactor });
  let nc = 0;
  m.userData.versCube = (renderer, cam, rt, face, cote, part) => {
    const e = cam.projectionMatrix.elements, [x, y] = HALTON[nc % 16], pas = uniforms.uSteps.value;
    uniforms.uNoise.value = bruit3D(renderer); uniforms.uMap.value = carteCiel(); uniforms.uVue.value.copy(cam.matrixWorld); uniforms.uPj.value.set(e[0], e[5], 0, 0); uniforms.uOeil.value.setFromMatrixPosition(cam.matrixWorld);
    uniforms.uTaille.value.set(cote, cote); uniforms.uTemps.value = m.userData.temps || 0; uniforms.uDecal.value.set(x, y); uniforms.uImage.value = nc++; uniforms.uSteps.value = MOBILE ? 40 : 72;
    marcheCube.blendAlpha = part; quad.material = marcheCube; renderer.setRenderTarget(rt, face); renderer.render(sc, cam0); uniforms.uSteps.value = pas;
  };
  m.userData.freeGpu = () => { for (const v of vues.values()) jette(v); vues.clear(); };
  return m;
}

/** Sortes de nuages. k : taille ; h : altitude ; ep : épaisseur ; couv : part du ciel ; plat : dessus aplati ; encl : enclume d'orage ; cirrus : voiles très hauts. */
export const SORTES = {
  auto: null,
  beautemps: { k: 0.62, h: 1, ep: 950, couv: 0.30, plat: 0, encl: 0, cirrus: 0.45 },
  bourgeons: { k: 1.25, h: 1, ep: 3300, couv: 0.38, plat: 0, encl: 0, cirrus: 0.35 },
  orageux: { k: 1.75, h: 1.05, ep: 4700, couv: 0.30, plat: 0, encl: 1, cirrus: 0.25 },
  moutons: { k: 0.55, h: 4.4, ep: 520, couv: 0.60, plat: 0.75, encl: 0, cirrus: 0 },
  nappe: { k: 1, h: 1, ep: 640, couv: 0.79, plat: 0.8, encl: 0, cirrus: 0.3 },
  voiles: { k: 1, h: 1, ep: 900, couv: 0, plat: 0, encl: 0, cirrus: 1.5 }
};
export const SORTES_NOMS = { auto: 'Selon la météo', beautemps: 'Petits nuages de beau temps', bourgeons: 'Grands nuages bourgeonnants', orageux: "Nuages d'orage à enclume", moutons: 'Ciel moutonné', nappe: 'Nappe (mer de nuages)', voiles: "Voiles d'altitude" };

/** Règle les nuages selon la météo. base : hauteur du dessous (m) ; clouds : 0 (clair) à 1 (couvert) ; lumiere, ambiance : couleurs. */
export function reglerNuages(m, { base, clouds, soleil, lumiere, ambiance, brume, origine, jour, proche = 0, sorte = 'auto', part = null, eclair = null }) {
  m.material.uniforms.uProche.value = proche; const F = SORTES[sorte] || null; if (F) base *= F.h;
  const u = m.userData.reglages, S = Math.min(4, Math.max(0.25, base / (F ? F.h : 1) / BASE)) * (F ? F.k : 1), g = m.userData.glisse;
  u.uK.value = 1 / S; u.uBase.value = base / S; u.uEp.value = 1500 + 1100 * clouds * clouds; u.uCover.value = clouds < 0.6 ? 0.20 + clouds * 0.78 : 0.67 + (clouds - 0.6) * 1.25;
  u.uDens.value = 0.85 + 0.35 * clouds; u.uCirrus.value = 0.62 * (1 - clouds) * (0.3 + 0.7 * jour); u.uForme.value.set(0, 0); u.uAir.value = F ? Math.min(3, Math.max(1, 1.6 / F.k)) : 1;
  if (F) { u.uEp.value = F.ep; u.uCover.value = F.couv; u.uCirrus.value = F.cirrus * (0.3 + 0.7 * jour); u.uForme.value.set(F.plat, F.encl); }
  if (part != null && part !== '' && Number.isFinite(+part)) u.uCover.value = Math.max(0, Math.min(1, +part));
  u.uSun.value.copy(soleil); u.uLight.value.copy(lumiere); u.uAmbTop.value.copy(ambiance); u.uAmbBot.value.copy(ambiance).multiplyScalar(0.72); u.uHaze.value.copy(brume);
  u.uShift.value.set(origine.x + g.x, 0, origine.z + g.z);
  m.userData.vif = eclair ? eclair.w : 0; if (eclair) u.uEcl.value.set((eclair.x + u.uShift.value.x) / S, eclair.y / S, (eclair.z + u.uShift.value.z) / S, eclair.w); else u.uEcl.value.w = 0;
  CSH.uCsMap.value = carteCiel(); CSH.uCsCover.value = u.uCover.value; CSH.uCsBase.value = base + u.uEp.value * S * 0.2; CSH.uCsK.value = 1 / (S * TUILE); CSH.uCsShift.value.copy(u.uShift.value);
}
