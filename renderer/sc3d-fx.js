// Effets : feu, fumée, explosion, étincelles, pluie et neige locales, magie, poussière, sang.
// Un effet = plusieurs couches (flammes, fumée, braises, lueur au sol…) dessinées en une seule fois. Chaque particule est une petite image
// tournée vers la caméra, éclairée par le soleil de la scène, portée par le vent, et qui s'efface en touchant le sol.
import * as THREE from 'three';
import { marksOf, MARK } from './sc3d-marks.js';

const P = o => Object.assign({ gen: 2, playing: true, loop: true, rate: 30, burst: 0, life: 1, speed: 1, dir: 'up', spread: 20, size: 0.3, sizeEnd: 0.1, color: '#ffffff', colorEnd: '#ffffff', opacity: 1, gravity: 0, drag: 0, shape: 'point', radius: 0, blend: 'normal' }, o);
export const PARTICLE_PRESETS = {
  feu: P({ rate: 46, life: 0.95, speed: 1.7, spread: 10, size: 0.95, sizeEnd: 0.45, color: '#ffb54a', colorEnd: '#ff3a08', opacity: 0.9, gravity: -2.2, drag: 0.9, shape: 'disc', radius: 0.3, blend: 'add' }),
  fumee: P({ rate: 20, life: 6, speed: 1.3, spread: 9, size: 0.6, sizeEnd: 4.2, color: '#77726c', colorEnd: '#a8a49f', opacity: 0.5, gravity: -0.35, drag: 0.35, shape: 'disc', radius: 0.25 }),
  etincelles: P({ rate: 130, life: 0.9, speed: 5.2, spread: 42, size: 0.016, sizeEnd: 0.006, color: '#ffe9b0', colorEnd: '#ff7a1a', gravity: 9.81, drag: 0.25, blend: 'add' }),
  pluie: P({ rate: 900, life: 1.1, speed: 9, dir: 'down', spread: 1, size: 0.016, sizeEnd: 0.016, color: '#cfdcea', colorEnd: '#cfdcea', opacity: 0.5, gravity: 2, shape: 'box', radius: 10 }),
  neige: P({ rate: 170, life: 8, speed: 1.1, dir: 'down', spread: 12, size: 0.045, sizeEnd: 0.045, color: '#ffffff', colorEnd: '#ffffff', opacity: 0.95, gravity: 0, drag: 0, shape: 'box', radius: 10 }),
  explosion: P({ loop: false, rate: 0, burst: 54, life: 1.7, speed: 13, spread: 180, size: 1.6, sizeEnd: 4.4, color: '#ffa63c', colorEnd: '#ff3d10', opacity: 1, gravity: -1.1, drag: 4.2, shape: 'sphere', radius: 0.5, blend: 'add' }),
  magie: P({ rate: 60, life: 1.8, speed: 0.7, spread: 180, size: 0.13, sizeEnd: 0, color: '#38b6ff', colorEnd: '#9a3dff', gravity: -0.6, drag: 0.5, shape: 'sphere', radius: 0.7, blend: 'add' }),
  poussiere: P({ rate: 18, life: 4, speed: 0.7, spread: 74, size: 0.5, sizeEnd: 2.8, color: '#a88f68', colorEnd: '#c2ad8a', opacity: 0.22, gravity: 0.05, drag: 0.8, shape: 'disc', radius: 0.8 }),
  sang: P({ loop: false, rate: 0, burst: 90, life: 2.4, speed: 4.4, spread: 34, size: 0.022, sizeEnd: 0.02, color: '#7c0505', colorEnd: '#4a0202', opacity: 1, gravity: 9.81, drag: 0.15, shape: 'sphere', radius: 0.05 })
};
export const PARTICLE_NAMES = { feu: 'Feu', fumee: 'Fumée', etincelles: 'Étincelles', pluie: 'Pluie', neige: 'Neige', explosion: 'Explosion', sang: 'Sang', magie: 'Magie', poussiere: 'Poussière' };
/** Réglages d'origine (avant la version 2.38) : un effet jamais réglé à la main prend les nouveaux. */
const O = o => Object.assign({ rate: 30, burst: 0, life: 1, speed: 1, spread: 20, size: 0.3, sizeEnd: 0.1, opacity: 1, gravity: 0, drag: 0, radius: 0 }, o);
const OLD = {
  feu: O({ rate: 70, life: 0.9, speed: 1.8, spread: 14, size: 0.7, sizeEnd: 0.15, color: '#ffd25a', colorEnd: '#ff3d1a', opacity: 0.85, gravity: -1.5, drag: 0.6, radius: 0.3 }),
  fumee: O({ rate: 14, life: 3.2, speed: 0.9, spread: 12, size: 0.7, sizeEnd: 2.6, color: '#8f8f8f', colorEnd: '#3f3f3f', opacity: 0.35, gravity: -0.4, drag: 0.3, radius: 0.3 }),
  etincelles: O({ rate: 35, life: 0.9, speed: 5, spread: 50, size: 0.14, sizeEnd: 0.03, color: '#fff4b8', colorEnd: '#ff8a00', gravity: 9.81, drag: 0.2 }),
  pluie: O({ rate: 500, life: 1.1, speed: 16, spread: 3, size: 0.07, sizeEnd: 0.07, color: '#c4dcff', colorEnd: '#c4dcff', opacity: 0.55, gravity: 4, radius: 15 }),
  neige: O({ rate: 90, life: 7, speed: 1.2, spread: 10, size: 0.16, sizeEnd: 0.16, color: '#ffffff', colorEnd: '#eaf2ff', opacity: 0.9, gravity: 0.15, drag: 0.4, radius: 15 }),
  explosion: O({ rate: 0, burst: 140, life: 1.1, speed: 9, spread: 180, size: 0.9, sizeEnd: 0.1, color: '#fff1a8', colorEnd: '#ff3d14', gravity: 2, drag: 2.5, radius: 0.3 }),
  magie: O({ rate: 45, life: 1.5, speed: 0.8, spread: 180, size: 0.22, sizeEnd: 0, color: '#8fe9ff', colorEnd: '#b46bff', gravity: -0.6, drag: 0.5, radius: 0.7 }),
  poussiere: O({ rate: 20, life: 2.4, speed: 0.5, spread: 70, size: 0.35, sizeEnd: 1.1, color: '#cbb68c', colorEnd: '#cbb68c', opacity: 0.3, gravity: 0.1, drag: 0.8, radius: 0.8 })
};
export function particlePreset(name) {
  const key = String(name || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().trim(), k = PARTICLE_PRESETS[key] ? key : 'feu';
  return { preset: k, ...JSON.parse(JSON.stringify(PARTICLE_PRESETS[k])) };
}
/** Réglages des versions 2.38 à 2.41 qui ont changé depuis. */
const V2 = {
  feu: { rate: 34, life: 1.05, speed: 1.5, spread: 9, size: 1.05, sizeEnd: 0.6 }, fumee: { rate: 13, life: 5, speed: 1.2, spread: 10, size: 0.7, sizeEnd: 3.2, color: '#8b8680', colorEnd: '#b5b1ac', opacity: 0.62 },
  etincelles: { rate: 45, life: 1.1, speed: 5, spread: 48, size: 0.03, sizeEnd: 0.012 }, magie: { rate: 55, life: 1.6, speed: 0.8, size: 0.09, color: '#8fe9ff', colorEnd: '#b46bff' },
  poussiere: { rate: 12, life: 3.2, speed: 0.6, spread: 70, size: 0.5, sizeEnd: 2, color: '#b59a6f', colorEnd: '#c9b492', opacity: 0.3 }, sang: { size: 0.034, sizeEnd: 0.03, color: '#a10808', colorEnd: '#5c0202' }
};
function upgrade(c) {
  const o = OLD[c.preset], n = PARTICLE_PRESETS[c.preset], v = V2[c.preset];
  if (c.gen === 2) { if (v && Object.keys(v).every(k => String(c[k]).toLowerCase() === String(v[k]).toLowerCase())) for (const k of Object.keys(v)) c[k] = n[k]; return; }
  // Tout ou rien : un effet dont un seul réglage a été changé garde ses tailles et ses vitesses (elles vont ensemble)
  if (o && Object.keys(o).every(k => c[k] == null || String(c[k]).toLowerCase() === String(o[k]).toLowerCase())) for (const k of Object.keys(o)) c[k] = n[k];
  c.gen = 2;
}

// ---------------------------------------------------------------- Images
let puff = null;
/** Quatre bouffées (2 x 2) : rouge = densité, vert et bleu = orientation de la surface, alpha = ombre propre. */
function puffTexture() {
  if (puff) return puff;
  const S = 128, W = S * 2, D = new Uint8Array(W * W * 4);
  let s = 4242; const R = () => (s = (s * 16807) % 2147483647) / 2147483647;
  const g = new Float32Array(33 * 33).map(() => R());
  const n1 = (x, y) => {
    x = ((x % 32) + 32) % 32; y = ((y % 32) + 32) % 32;
    const i = x | 0, j = y | 0, u = x - i, v = y - j, a = u * u * (3 - 2 * u), b = v * v * (3 - 2 * v), k = j * 33 + i;
    return (g[k] * (1 - a) + g[k + 1] * a) * (1 - b) + (g[k + 33] * (1 - a) + g[k + 34] * a) * b;
  };
  const fb = (x, y) => n1(x, y) * 0.5 + n1(x * 2.03 + 7, y * 2.03) * 0.27 + n1(x * 4.1, y * 4.1 + 3) * 0.15 + n1(x * 8.2 + 1, y * 8.2) * 0.08;
  for (let c = 0; c < 4; c++) {
    const b = [[0, 0, 0, 0.42]];
    for (let i = 0; i < 34; i++) { const a = R() * 6.283, d = Math.sqrt(R()) * 0.50, r = 0.15 + R() * 0.17; b.push([Math.cos(a) * d, Math.sin(a) * d, (R() - 0.5) * 0.5, r * (1.15 - d * 0.7)]); }
    const h = new Float32Array(S * S), q = new Float32Array(S * S);
    for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
      const u0 = (x + 0.5) / S * 2 - 1, v0 = (y + 0.5) / S * 2 - 1;
      const u = u0 + (fb(u0 * 5 + 16 + c * 5, v0 * 5 + 16) - 0.5) * 0.22, v = v0 + (fb(u0 * 5 + 5, v0 * 5 + 24 + c * 3) - 0.5) * 0.22;
      let top = -1, th = 0;
      for (const [px, py, pz, r] of b) { const e = r * r - (u - px) ** 2 - (v - py) ** 2; if (e > 0) { const z = Math.sqrt(e); th += Math.pow(e / (r * r), 1.6) * r * 2.3; top = Math.max(top, pz + z); } }
      const edge = 1 - Math.min(1, Math.max(0, (Math.hypot(u0, v0) - 0.5) / 0.48));
      h[y * S + x] = (top < -0.9 ? -0.3 : top) + fb(u0 * 9 + 9, v0 * 9 + c * 7 + 9) * 0.10;
      q[y * S + x] = Math.min(1, 1 - Math.exp(-th * 1.5)) * edge;
    }
    const at = (i, j) => h[Math.min(S - 1, Math.max(0, j)) * S + Math.min(S - 1, Math.max(0, i))];
    for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
      const dx = (at(x + 2, y) - at(x - 2, y)) * S / 8, dy = (at(x, y + 2) - at(x, y - 2)) * S / 8, l = 1 / Math.hypot(dx, dy, 1);
      const ao = Math.min(1, Math.max(0, 0.45 + (at(x, y) - (at(x - 9, y) + at(x + 9, y) + at(x, y - 9) + at(x, y + 9)) / 4) * 2.6 + at(x, y) * 0.5));
      const k = (((c >> 1) * S + y) * W + (c & 1) * S + x) * 4;
      D[k] = q[y * S + x] * 255; D[k + 1] = (-dx * l * 0.5 + 0.5) * 255; D[k + 2] = (-dy * l * 0.5 + 0.5) * 255; D[k + 3] = ao * 255;
    }
  }
  puff = new THREE.DataTexture(D, W, W);
  puff.magFilter = THREE.LinearFilter; puff.minFilter = THREE.LinearMipmapLinearFilter; puff.generateMipmaps = true; puff.needsUpdate = true;
  return puff;
}
let noise = null;
/** Bruit qui se répète sans couture : rouge et vert, deux tirages. */
function noiseTexture() {
  if (noise) return noise;
  const S = 128, D = new Uint8Array(S * S * 4);
  let s = 99; const R = () => (s = (s * 16807) % 2147483647) / 2147483647, g = new Float32Array(2 * 64 * 64).map(() => R());
  const n = (x, y, p, o) => {
    const i = Math.floor(x), j = Math.floor(y), u = x - i, v = y - j, a = u * u * (3 - 2 * u), b = v * v * (3 - 2 * v);
    const q = (X, Y) => g[o * 4096 + (((Y % p) + p) % p) * 64 + (((X % p) + p) % p)];
    return (q(i, j) * (1 - a) + q(i + 1, j) * a) * (1 - b) + (q(i, j + 1) * (1 - a) + q(i + 1, j + 1) * a) * b;
  };
  for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
    for (let o = 0; o < 2; o++) { let f = 0, a = 0.5; for (let k = 4; k <= 32; k *= 2) { f += a * n(x / S * k, y / S * k, k, o); a *= 0.5; } D[(y * S + x) * 4 + o] = f / 0.9375 * 255; }
    D[(y * S + x) * 4 + 3] = 255;
  }
  noise = new THREE.DataTexture(D, S, S); noise.wrapS = noise.wrapT = THREE.RepeatWrapping;
  noise.magFilter = THREE.LinearFilter; noise.minFilter = THREE.LinearMipmapLinearFilter; noise.generateMipmaps = true; noise.needsUpdate = true;
  return noise;
}

// ---------------------------------------------------------------- Dessin
const LOOK = { doux: 0, fumee: 1, flamme: 2, boule: 3, etincelle: 4, goutte: 5, flocon: 6, sang: 7, eclat: 8, lueur: 9, eclair: 10, brume: 11 };
// aP : place et taille ; aQ : angle, tirage, âge (0 à 1), aspect ; aC : couleur et opacité ; aV : vitesse et allongement (ou chaleur)
const VERT = /* glsl */`
attribute vec4 aP; attribute vec4 aQ; attribute vec4 aC; attribute vec4 aV;
uniform float uFloor; uniform float uPx;
varying vec2 vU; varying vec4 vQ; varying vec4 vC; varying float vHeat; varying float vWy; varying float vZ; varying vec2 vRot; varying float vPx;
void main() {
  vQ = aQ; vC = aC; vHeat = aV.w; vU = position.xy * 2.0;
  float kind = aQ.w, size = aP.w; vRot = vec2(cos(aQ.x), sin(aQ.x));
  vec4 c = viewMatrix * vec4(aP.xyz, 1.0); vec3 m;
  if (kind > 8.5 && kind < 9.5) { m = (viewMatrix * vec4(aP.x + position.x * size, uFloor + 0.012, aP.z + position.y * size, 1.0)).xyz * 0.996; vPx = 1.0; }      // un rien plus près de l'œil : ni scintillement avec le sol, ni bande au pied des objets
  else {
    vec3 v = mat3(viewMatrix) * aV.xyz; float sp = length(v), px = -c.z * uPx;
    if (aV.w > 0.0 && sp > 0.02) {
      // étirée le long de sa vitesse ; jamais plus fine qu'un pixel : la transparence compense, pas de scintillement
      vec3 a = v / sp, side = cross(a, normalize(c.xyz)); float sl = length(side); side = sl > 1e-3 ? side / sl : vec3(1.0, 0.0, 0.0);
      float w = max(size, px * 1.15); vPx = size / w;
      m = c.xyz + a * position.y * (size + sp * aV.w) + side * position.x * w;
    } else {
      float w = max(size, px * 1.4); vPx = size / w; vec2 p = position.xy;
      if (kind < 1.5 || kind > 2.5) p = vec2(p.x * vRot.x - p.y * vRot.y, p.x * vRot.y + p.y * vRot.x);
      else p = vec2(p.x * 0.72 * (aQ.y > 0.5 ? 1.0 : -1.0), (p.y + 0.28) * 1.45);
      m = c.xyz + vec3(p * w, 0.0);
    }
  }
  vWy = (transpose(mat3(viewMatrix)) * m + cameraPosition).y; vZ = -m.z;
  gl_Position = projectionMatrix * vec4(m, 1.0);
}`;
const FRAG = /* glsl */`
uniform sampler2D uPuff; uniform sampler2D uNoise; uniform vec3 uSun; uniform vec3 uSunC; uniform vec3 uAmb; uniform float uFloor; uniform float uTime; uniform vec4 uFog; uniform vec2 uFogR; uniform float uEm;
varying vec2 vU; varying vec4 vQ; varying vec4 vC; varying float vHeat; varying float vWy; varying float vZ; varying vec2 vRot; varying float vPx;
const float IPI = 0.3183;
// Couleur d'un feu selon sa chaleur : rouge sombre, orange, jaune, blanc chaud
vec3 feu(float h, vec3 tint) {
  vec3 c = mix(tint * vec3(0.60, 0.13, 0.07), tint * vec3(1.5, 0.80, 0.42), smoothstep(0.1, 0.55, h));
  return mix(c, tint * vec3(1.7, 1.45, 1.15) + vec3(0.16, 0.11, 0.04), smoothstep(0.62, 1.0, h)) * (0.35 + 1.75 * h * h);
}
void main() {
  float k = vQ.w, t = vQ.z, seed = vQ.y, a = vC.a, add = 0.0, r = length(vU); vec3 c = vC.rgb, L = normalize(uSun);
  if (k < 0.5) { a *= vHeat < 0.0 ? pow(max(0.0, 1.0 - r), 2.4) : 1.0 - smoothstep(0.15, 1.0, r); add = vHeat < 0.0 ? 1.0 : 0.0; c *= add > 0.5 ? c * uEm * 1.1 + vec3(0.9) * uEm * pow(1.0 - min(r, 1.0), 10.0) / max(c, vec3(0.2)) * 0.6 : (uSunC * 0.5 + uAmb) * IPI; }
  else if (k < 1.5 || (k > 2.5 && k < 3.5) || k > 10.5) {
    float cell = floor(seed * 3.999);
    vec4 q = texture2D(uPuff, (vU * 0.49 + 0.5 + vec2(mod(cell, 2.0), floor(cell / 2.0))) * 0.5);
    vec2 ns = texture2D(uNoise, vU * 0.22 + seed * 7.0 + vec2(0.0, -uTime * 0.05)).rg;
    float den = q.r * 1.25 - (ns.r * 0.9 + 0.1) * (0.18 + t * 0.95), al = smoothstep(0.0, 0.72, den); al *= al * (1.6 - 0.6 * al);      // la bouffée se défait par ses bords, en lambeaux
    vec2 n2 = q.gb * 2.0 - 1.0; n2 = vec2(n2.x * vRot.x - n2.y * vRot.y, n2.x * vRot.y + n2.y * vRot.x);
    n2 = mix(n2, vU * 0.75, k < 1.5 ? 0.62 : 0.2); vec3 N = normalize(vec3(n2, sqrt(max(0.05, 1.0 - dot(n2, n2)))));
    float d = clamp(dot(N, L) * 0.62 + 0.38, 0.0, 1.0), back = pow(clamp(-L.z, 0.0, 1.0), 3.0) * (1.0 - al) * 0.8, ao = k < 1.5 ? 0.72 + 0.28 * q.a : 0.42 + 0.58 * q.a;
    if (k < 1.5) { float fil = texture2D(uNoise, vU * 0.62 + seed * 3.0 + vec2(uTime * 0.02, -uTime * 0.07)).g; den = q.r * (1.0 - smoothstep(0.35, 1.0, r)) * 1.5 - (ns.r * 0.65 + fil * 0.55) * (0.35 + t * 0.95) + 0.06; al = smoothstep(0.0, 0.95, den); al *= al * (1.5 - 0.5 * al); }      // fumée : des voiles qui se superposent, sans bord net
    vec3 lit = c * (uSunC * (d * ao + back) + uAmb * ao * (0.75 + 0.25 * N.y)) * IPI * 1.55;
    if (k > 10.5) { lit = c * (uSunC * (d * 0.6 + back) + uAmb) * IPI; al *= 0.8; }
    else if (k > 2.5) {
      // boule de feu : brûlante au départ, elle noircit en commençant par le dessus des volutes
      float h = smoothstep(0.16, 0.95, clamp(vHeat * (0.62 + 0.75 * ns.g + 0.45 * (1.0 - q.a)), 0.0, 1.0));
      lit = vec3(0.17, 0.145, 0.125) * (uSunC * d * ao + uAmb * ao) * IPI * (1.0 - h) + feu(h, c) * uEm * smoothstep(0.02, 0.35, h) * (0.35 + 0.95 * ns.r * (0.6 + 0.4 * q.a));
      al = smoothstep(0.0, 0.42, den + h * 0.14);
    }
    c = lit; a *= al;
  } else if (k < 2.5) {
    // flamme : langues qui montent, tordues à plusieurs échelles et rongées par un bruit qui défile
    vec2 p = vU; float y = p.y * 0.5 + 0.5;
    vec2 w = texture2D(uNoise, vec2(p.x * 0.17 + seed * 5.0, y * 0.22 - uTime * 0.55 - seed * 3.0)).rg - 0.5, w2 = texture2D(uNoise, vec2(p.x * 0.46 - seed * 9.0, y * 0.42 - uTime * 1.05 + seed)).rg - 0.5, w3 = texture2D(uNoise, vec2(p.x * 1.1 + seed * 2.0, y * 0.8 - uTime * 1.9)).rg - 0.5;
    p.x += (w.r * 1.5 + w2.r * 0.8) * (0.15 + y); p.y += w2.g * 0.5 * y;
    float body = 1.0 - length(vec2(p.x / mix(0.72, 0.16, y), (p.y + 0.30) / (p.y > -0.30 ? 1.22 : 0.62)));
    float f = body * 1.25 + w.g * 1.5 + w2.g * 1.5 * (0.35 + y) + w3.g * 0.7 * y - t * 0.95 + 0.02;
    a *= smoothstep(0.0, 0.55, f) * (1.0 - smoothstep(0.75, 1.0, abs(vU.x))) * smoothstep(-1.0, -0.72, vU.y); float h = clamp(f * 0.80 * (1.0 - t * 0.6) + 0.10 - y * 0.10, 0.0, 1.0);
    c = feu(h, c) * 0.62 * uEm; add = 0.80;
  } else if (k < 4.5) { a *= (1.0 - smoothstep(0.0, 1.0, abs(vU.y))) * (1.0 - smoothstep(0.1, 1.0, abs(vU.x))) * vPx; c = mix(vec3(2.0, 1.05, 0.30), vec3(1.5, 0.22, 0.01), smoothstep(0.0, 0.6, t + abs(vU.y) * 0.12)) * (0.45 + 0.75 * c) * 1.6 * uEm * (1.0 - t * 0.6); add = 1.0; }
  else if (k < 5.5) { a *= (1.0 - smoothstep(0.2, 1.0, abs(vU.x))) * (1.0 - smoothstep(0.35, 1.0, abs(vU.y))) * vPx; c *= (uAmb * 1.25 + uSunC * 0.25) * IPI; }
  else if (k < 6.5) {      // flocon : amas de cristaux, jamais un rond parfait
    float an = atan(vU.y, vU.x) + seed * 6.0, b = 0.60 + 0.22 * sin(an * 3.0 + seed * 20.0) + 0.16 * sin(an * 7.0 + seed * 50.0);
    a *= (1.0 - smoothstep(b * 0.35, b, r)) * min(1.0, vPx * vPx * 1.6); c *= (uAmb * 1.15 + uSunC * 0.55) * IPI;
  } else if (k < 7.5) {      // goutte de sang : liquide, brillante, plus claire en transparence sur les bords
    if (r > 1.0) discard; vec3 N = vec3(vU, sqrt(1.0 - r * r)); float sp = pow(max(0.0, dot(N, normalize(L + vec3(0.0, 0.0, 1.0)))), 60.0);
    c = c * mix(vec3(0.34, 0.15, 0.15), vec3(0.85, 0.7, 0.7), smoothstep(0.35, 1.0, r)) * (uSunC * (dot(N, L) * 0.5 + 0.5) + uAmb) * IPI + uSunC * sp * 0.22 + uAmb * (pow(1.0 - N.z, 4.0) * 0.022 + 0.018 * smoothstep(0.6, 0.9, N.y));
    a *= (1.0 - smoothstep(0.86, 1.0, r)) * vPx;
  } else if (k < 8.5) {      // éclat : petit morceau anguleux
    vec2 q = abs(vU) * vec2(1.0 + seed, 1.4); if (max(q.x + q.y * 0.6, q.y) > 0.95) discard;
    vec3 N = normalize(vec3(vRot * (vU.x > 0.1 ? 0.8 : -0.7), 0.6)); c = c * (uSunC * max(0.0, dot(N, L)) + uAmb) * IPI + vec3(1.8, 0.35, 0.05) * uEm * exp(-t * 9.0); a *= vPx;
  } else if (k < 9.5) { a *= pow(max(0.0, 1.0 - r), 2.2); c *= uEm; add = 1.0; }
  else { float g = max(0.0, 1.0 - r); a *= g * g * g + 0.25 * exp(-r * r * 14.0); c *= 4.0 * uEm; add = 1.0; }
  // ni couture avec le sol, ni image plate devant la caméra
  if ((k > 0.5 && k < 3.5) || k > 9.5) a *= smoothstep(uFloor - 0.02, uFloor + 0.10 + 0.21 * (1.0 - t), vWy);
  if (k < 4.5 || k > 9.5) a *= smoothstep(0.15, 1.3, vZ); else if (k < 8.5) a *= smoothstep(0.1, 0.5, vZ);      // une étincelle qui frôle l'œil remplirait l'écran
  if (uFog.w > 0.0) { float fg = smoothstep(uFogR.x, uFogR.y, vZ); if (add > 0.5) c *= 1.0 - fg * 0.8; else c = mix(c, uFog.rgb, fg); }
  if (a < 0.003) discard;
  gl_FragColor = vec4(c, 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
  a = min(a, 1.0); gl_FragColor = vec4(gl_FragColor.rgb * a, a * (1.0 - add));
}`;
function quad() {
  const g = new THREE.InstancedBufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute([-0.5, -0.5, 0, 0.5, -0.5, 0, 0.5, 0.5, 0, -0.5, 0.5, 0], 3)); g.setIndex([0, 1, 2, 0, 2, 3]);
  return g;
}

// ---------------------------------------------------------------- Couches
const num = (v, d) => (v == null || !Number.isFinite(+v) ? d : +v);
const ASPECT = { feu: 'flamme', fumee: 'fumee', etincelles: 'etincelle', pluie: 'goutte', neige: 'flocon', explosion: 'boule', poussiere: 'fumee', sang: 'sang' };
function layersOf(c) {
  const p = c.preset || '', look = c.look in LOOK ? c.look : ASPECT[p] || 'doux', col = s => new THREE.Color(s);
  const base = {
    look: LOOK[look], add: look === 'doux' && c.blend === 'add', rate: num(c.rate, 0), burst: num(c.burst, 0), life: num(c.life, 1), speed: num(c.speed, 0), spread: num(c.spread, 0), down: c.dir === 'down',
    size: num(c.size, 0.3), sizeEnd: num(c.sizeEnd, num(c.size, 0.3)), c0: col(c.color || '#ffffff'), c1: col(c.colorEnd || c.color || '#ffffff'), opacity: num(c.opacity, 1), gravity: num(c.gravity, 0), drag: num(c.drag, 0), shape: c.shape || 'point', radius: num(c.radius, 0),
    turb: 0, stretch: 0, wind: 0, bounce: 0, y: 0, delay: 0, spin: 0.5, fade: 0.35, born: 0.08
  };
  const main = { ...base }, L = [main], more = o => L.push({ ...base, add: false, down: false, ...o });
  if (look === 'flamme') {
    const k = main.size / 0.95, n = main.rate / 46;
    Object.assign(main, { turb: 1.4, wind: 0.25, spin: 0, fade: 0.5 });
    more({ look: LOOK.flamme, rate: 26 * n, life: 0.6, speed: 1.2 * k, spread: 16, size: 0.55 * k, sizeEnd: 0.2 * k, opacity: 0.8, radius: main.radius * 1.15, turb: 1.8, wind: 0.25, spin: 0, fade: 0.5 });      // petites flammes du pied
    more({ look: LOOK.fumee, rate: 11 * n, life: 3.6, speed: 1.6 * k, spread: 12, size: 0.5 * k, sizeEnd: 3 * k, c0: col('#35302c'), c1: col('#7d7873'), opacity: 0.30, gravity: -0.8, drag: 0.4, y: 1.1 * k, turb: 0.6, wind: 0.5, born: 0.25 });
    more({ look: LOOK.etincelle, rate: 14 * n, life: 1.7, speed: 2.5 * k, spread: 22, size: 0.012 * Math.sqrt(k), sizeEnd: 0.006, opacity: 1, gravity: -1.1, drag: 0.5, y: 0.3 * k, turb: 5, stretch: 0.022, wind: 0.4 });
    more({ look: LOOK.lueur, rate: 0, burst: 0, glow: 1, size: 5.2 * k, c0: main.c0.clone().lerp(main.c1, 0.45), opacity: 0.30 });
  } else if (look === 'fumee') Object.assign(main, { turb: 0.55, wind: p === 'poussiere' ? 0.8 : 0.45, spin: 0.35, born: 0.15, fade: 0.6 });
  else if (look === 'etincelle') Object.assign(main, { stretch: 0.042, bounce: 0.35, fade: 0.4, born: 0.01, vary: 0.7, pow: 1.6 });
  else if (look === 'goutte') Object.assign(main, { stretch: 0.045, born: 0.02, fade: 0.05, wind: 1.2, floor: true });
  else if (look === 'flocon') Object.assign(main, { turb: 0.7, wind: 0.9, spin: 1.5, floor: true });
  else if (look === 'boule') {
    // Explosion : éclair, boule de feu qui noircit, colonne de fumée, éclats, braises, onde de poussière, brûlure au sol
    const k = main.size / 1.5, v = main.speed / 13, n = Math.max(0.02, (main.burst || 54) / 54), B = (cnt, o) => more({ rate: 0, burst: Math.max(1, Math.round(cnt * n)), ...o }), one = (cnt, o) => more({ rate: 0, burst: cnt, speed: 0, gravity: 0, drag: 0, shape: 'point', radius: 0, born: 0.001, ...o });
    Object.assign(main, { turb: 1.6, spin: 0.6, heat: 1, born: 0.01, fade: 0.55, pow: 2.2, wind: 0.2, up: 0.35, scorch: 3.4 * k });
    if (main.sizeEnd <= main.size) main.sizeEnd = main.size * 2.6;
    B(26, { look: LOOK.fumee, life: 5.5, speed: 5 * v, size: 1.3 * k, sizeEnd: 6.5 * k, c0: col('#5a524a'), c1: col('#a39c95'), opacity: 0.66, gravity: -0.75, drag: 1.7, shape: 'sphere', radius: 0.9 * k, turb: 0.7, wind: 0.5, y: 0.6 * k, born: 0.10, fade: 0.7, delay: 0.16, up: 0.8, spin: 0.25 });
    B(34, { look: LOOK.fumee, life: 2.6, speed: 15 * v, spread: 90, flat: true, size: 0.7 * k, sizeEnd: 3 * k, c0: col('#9b8a70'), c1: col('#b3a68f'), opacity: 0.36, gravity: 0, drag: 4.2, shape: 'disc', radius: 0.6 * k, y: 0.1, born: 0.05, fade: 0.8, turb: 0.3, wind: 0.5 });
    B(70, { look: LOOK.etincelle, life: 1.5, speed: 19 * v, spread: 95, size: 0.035 * k, sizeEnd: 0.01, c0: col('#ffe2a0'), c1: col('#ff5a10'), opacity: 1, gravity: 9.81, drag: 1.1, stretch: 0.030, bounce: 0.35, born: 0.005, pow: 1.5 });
    B(40, { look: LOOK.eclat, life: 2.8, speed: 13 * v, spread: 75, size: 0.11 * k, sizeEnd: 0.11 * k, c0: col('#2a2522'), c1: col('#2a2522'), opacity: 1, gravity: 9.81, drag: 0.35, bounce: 0.3, spin: 9, born: 0.005, fade: 0.1, pow: 1.4, vary: 0.8 });
    B(9, { look: LOOK.fumee, life: 1.5, speed: 13 * v, spread: 62, size: 0.35 * k, sizeEnd: 1.5 * k, c0: col('#4a443e'), c1: col('#8c857e'), opacity: 0.5, gravity: 5, drag: 1.0, born: 0.02, fade: 0.8, trail: 7 });
    one(1, { look: LOOK.eclair, life: 0.16, size: 11 * k, sizeEnd: 15 * k, c0: col('#ffe9c4'), c1: col('#ff9a45'), opacity: 1, y: 0.6 * k, fade: 0.95 });
    one(1, { look: LOOK.lueur, life: 0.8, size: 17 * k, sizeEnd: 17 * k, c0: col('#ffb060'), c1: col('#ff5a1c'), opacity: 1.1, fade: 1 });
  } else if (look === 'sang') {
    const k = main.size / 0.022, v = main.speed / 4.4, n = main.burst / 90, B = (cnt, o) => more({ rate: main.rate * cnt / 90, burst: Math.round(cnt * n), ...o });
    Object.assign(main, { stretch: 0.016, stain: 1, born: 0.005, fade: 0.02, pow: 1.5, vary: 1.1, pool: 0.75 * k * Math.min(1.6, Math.sqrt(n || 0.4)) });
    B(16, { speed: 5.2 * v, spread: main.spread * 0.55, size: 0.034 * k, sizeEnd: 0.03 * k, drag: 0.1, stretch: 0.075, stain: 2, vary: 0.7, pow: 1.2, born: 0.005, fade: 0.02 });      // filets
    B(130, { speed: 5 * v, spread: main.spread * 1.15, size: 0.0065 * k, sizeEnd: 0.006 * k, drag: 1.4, stretch: 0.012, vary: 1.2, pow: 1.1, born: 0.005, fade: 0.1, life: 1.2, floor: true });      // fines gouttelettes
    B(9, { look: LOOK.brume, life: 0.55, speed: 2.6 * v, spread: main.spread * 0.9, size: 0.14 * k, sizeEnd: 0.75 * k, c0: main.c0.clone().multiplyScalar(1.5), c1: main.c0.clone(), opacity: 0.20, gravity: 1, drag: 4, turb: 0.5, born: 0.02, fade: 0.9, wind: 0.3 });
  } else if (p === 'magie') {
    const k = main.size / 0.13, n = main.rate / 60;
    Object.assign(main, { turb: 2.2, fade: 0.6, vary: 1 });
    more({ add: true, rate: 150 * n, life: 1.3, size: 0.028 * k, sizeEnd: 0.004, opacity: 1, turb: 4, fade: 0.5, vary: 0.8 });      // poudre de lumière
    more({ add: true, rate: 7 * n, life: 1.4, speed: 0.15, size: 1.5 * k, sizeEnd: 2.1 * k, radius: main.radius * 0.4, opacity: 0.10, turb: 0.4, born: 0.4, fade: 0.6 });      // halo
  }
  for (const l of L) l.max = Math.ceil(l.rate * l.life * 1.35) + l.burst * (l.trail ? l.trail + 1 : 1) + (l.glow ? 1 : 0) + 4;
  return L;
}

const _pp = new THREE.Vector3(), _pd = new THREE.Vector3(), _v2 = new THREE.Vector2(), _n = new THREE.Vector3(), _o = new THREE.Vector3(), _col = new THREE.Color(), DOWN = new THREE.Vector3(0, -1, 0);
const ATTR = ['aP', 'aQ', 'aC', 'aV'];
let rays = 0;      // rayons encore permis pendant cette image (taches de sang)
/** Système de particules : une fois lancées, les particules vivent dans le monde (elles ne suivent plus l'émetteur). */
export class Particles {
  constructor(cfg) {
    upgrade(cfg); this.cfg = cfg; this.layers = layersOf(cfg); this.baseRate = num(cfg.rate, 0);
    const max = this.max = Math.max(32, Math.min(7000, this.layers.reduce((s, l) => s + l.max, 0) + (cfg.preset === 'sang' ? 160 : 60))), F = n => new Float32Array(max * n);
    this.pos = F(3); this.vel = F(3); this.age = F(1); this.life = F(1); this.rot = F(1); this.spin = F(1); this.seed = F(1); this.k = F(1); this.lay = new Uint8Array(max);
    this.n = 0; this.time = 0; this.frame = 0; this.started = false; this.playing = cfg.playing !== false; this.floor = -1e4; this.floorAt = 0;
    const g = quad(); for (const k of ATTR) g.setAttribute(k, new THREE.InstancedBufferAttribute(F(4), 4).setUsage(THREE.DynamicDrawUsage)); g.instanceCount = 0;
    const V = value => ({ value });
    this.u = { uPuff: V(puffTexture()), uNoise: V(noiseTexture()), uSun: V(new THREE.Vector3(0, 1, 0)), uSunC: V(new THREE.Color(2, 2, 2)), uAmb: V(new THREE.Color(1, 1, 1)), uFloor: V(-1e4), uTime: V(0), uFog: V(new THREE.Vector4()), uFogR: V(new THREE.Vector2(1, 2)), uEm: V(1), uPx: V(0.001) };
    const mat = new THREE.ShaderMaterial({
      vertexShader: VERT, fragmentShader: FRAG, uniforms: this.u, transparent: true, depthWrite: false, side: THREE.DoubleSide,
      blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor, blendSrcAlpha: THREE.OneFactor, blendDstAlpha: THREE.OneMinusSrcAlphaFactor
    });
    const m = this.points = new THREE.Mesh(g, mat);
    m.frustumCulled = false; m.userData.isFx = true; m.userData.box = new THREE.Box3(); m.raycast = THREE.Object3D.prototype.raycast; m.renderOrder = 3;
    // Un feu éclaire ce qui l'entoure. Une explosion non : ajouter une lampe en plein jeu ferait recompiler toutes les matières.
    if (cfg.loop !== false && this.layers[0].look === LOOK.flamme) { const L = this.lamp = new THREE.PointLight('#ff8a3a', 0, 14 * num(cfg.size, 1), 1.8); L.position.y = 0.75 * num(cfg.size, 1); L.userData.isFx = true; L.raycast = THREE.Object3D.prototype.raycast; }
    this.eye = new THREE.Vector3(); this.order = []; this.depth = F(1); this.sort = this.layers.some(l => l.look >= 1 && l.look <= 3) && max < 1500; this.grounded = this.layers.some(l => l.look !== LOOK.doux);
    m.onBeforeRender = (renderer, scene, camera) => {
      this.eye.setFromMatrixPosition(camera.matrixWorld);
      this.u.uPx.value = camera.isPerspectiveCamera ? 2 * Math.tan(camera.fov * Math.PI / 360) / Math.max(1, renderer.getDrawingBufferSize(_v2).y) : 0.001;
      this.u.uEm.value = renderer.toneMapping === THREE.NoToneMapping ? 0.8 : 0.85 / Math.pow(Math.max(0.15, renderer.toneMappingExposure), 0.85);      // un feu garde son éclat, que l'œil soit réglé pour midi ou pour la nuit
      this.light(scene, camera);
    };
  }
  /** Lumière de la scène : soleil, ciel, brouillard. */
  light(scene, camera) {
    if (!this.sunL || this.sunL.parent !== scene) {
      this.sunL = this.hemiL = null;
      for (const o of scene.children) { if (o.isDirectionalLight && !this.sunL) this.sunL = o; else if (o.isHemisphereLight && !this.hemiL) this.hemiL = o; }
    }
    const u = this.u, sun = this.sunL, hemi = this.hemiL, f = scene.fog;
    if (sun) { u.uSun.value.copy(sun.position).sub(sun.target.position).normalize().transformDirection(camera.matrixWorldInverse); u.uSunC.value.copy(sun.color).multiplyScalar(sun.intensity); } else u.uSunC.value.setScalar(0);
    if (hemi) u.uAmb.value.copy(hemi.color).multiplyScalar(hemi.intensity); else u.uAmb.value.setScalar(0.6);
    if (scene.environment) u.uAmb.value.add(_col.setRGB(0.62, 0.70, 0.82).multiplyScalar(1.5 * (scene.environmentIntensity ?? 1)));
    if (f && f.isFog) { u.uFog.value.set(f.color.r, f.color.g, f.color.b, 1); u.uFogR.value.set(f.near, f.far); } else u.uFog.value.w = 0;
  }
  /** Place une particule dans le tableau. */
  put(li, px, py, pz, vx, vy, vz, age, life, k, spin) {
    const i = this.n++, q = i * 3, p = this.pos, v = this.vel;
    p[q] = px; p[q + 1] = py; p[q + 2] = pz; v[q] = vx; v[q + 1] = vy; v[q + 2] = vz;
    this.lay[i] = li; this.age[i] = age; this.life[i] = Math.max(0.03, life); this.k[i] = k; this.spin[i] = spin; this.rot[i] = Math.random() * 6.283; this.seed[i] = Math.random();
  }
  emit(li, count, m) {
    const l = this.layers[li], cosMax = Math.cos(THREE.MathUtils.degToRad(Math.max(0, Math.min(180, l.spread)))), r = l.radius;
    for (let q = 0; q < count && this.n < this.max; q++) {
      let x = 0, y = 0, z = 0;
      if (l.shape === 'sphere') { do { x = Math.random() * 2 - 1; y = Math.random() * 2 - 1; z = Math.random() * 2 - 1; } while (x * x + y * y + z * z > 1); x *= r; y *= r; z *= r; }
      else if (l.shape === 'disc') { const a = Math.random() * 6.2832, d = Math.sqrt(Math.random()) * r; x = Math.cos(a) * d; z = Math.sin(a) * d; }
      else if (l.shape === 'box') { x = (Math.random() * 2 - 1) * r; z = (Math.random() * 2 - 1) * r; }
      _pp.set(x, y + l.y, z).applyMatrix4(m);
      const ct = 1 - Math.random() * (1 - cosMax), st = Math.sqrt(Math.max(0, 1 - ct * ct)), ph = Math.random() * 6.2832, s = l.speed * (l.pow ? Math.pow(Math.random(), 1 / l.pow) * 1.15 : 0.8 + Math.random() * 0.4);
      if (l.flat) _pd.set(Math.cos(ph), 0.04 + Math.random() * 0.07, Math.sin(ph));
      else { _pd.set(st * Math.cos(ph), l.down ? -ct : ct, st * Math.sin(ph)); if (l.up) _pd.y = _pd.y * (1 - l.up * 0.5) + l.up * 0.6; }
      _pd.transformDirection(m).multiplyScalar(s);
      const size = l.vary ? Math.max(0.25, 1 + (Math.random() * Math.random() * 2.2 - 0.6) * l.vary) : 0.8 + Math.random() * 0.4;
      this.put(li, _pp.x, _pp.y, _pp.z, _pd.x, _pd.y, _pd.z, -l.delay * (0.6 + Math.random() * 0.8), l.life * (0.75 + Math.random() * 0.5), size, (Math.random() - 0.5) * 2 * l.spin);
      // Débris fumant : sa traînée naît en retard, sur le même chemin
      if (l.trail) for (let t = 1; t <= l.trail && this.n < this.max; t++) {
        const d = t * 0.045, f = Math.exp(-l.drag * d), e = (1 - f) / Math.max(0.01, l.drag);
        this.put(li, _pp.x + _pd.x * e, _pp.y + _pd.y * e - l.gravity * d * d / 2, _pp.z + _pd.z * e, _pd.x * f * 0.25, (_pd.y * f - l.gravity * d) * 0.25, _pd.z * f * 0.25, -d, l.life * (0.8 + Math.random() * 0.5), 1.1 - t * 0.08, 0.3);
      }
    }
  }
  /** Lance `count` particules de la couche principale, et ce qui va avec (fumée, éclats, marques). */
  spawn(count, m) {
    const main = this.layers[0], f = Math.min(2, count / Math.max(1, main.burst || count));
    this.layers.forEach((l, i) => { if (!i) this.emit(0, count, m); else if (l.burst) this.emit(i, Math.max(1, Math.round(l.burst * f)), m); });
    this.impact(m);
  }
  burst(count, emitter) { emitter.updateWorldMatrix(true, false); this.ground(emitter); this.spawn(count, emitter.matrixWorld); }
  /** Ce que l'effet laisse au sol dès le départ : brûlure ou flaque. */
  impact(m) {
    const l = this.layers[0], w = this.world;
    if (!w || !w.surface || (!l.scorch && !l.pool)) return;
    _o.setFromMatrixPosition(m); _o.y += 0.3;
    const h = w.surface(_o, DOWN, (l.scorch || 2.4) + 0.3); if (!h) return;
    if (l.scorch) marksOf(w).add(MARK.brulure, h.point, h.normal, l.scorch * (1.1 - h.distance / (l.scorch * 1.6)), { object: h.object, from: this });
    else marksOf(w).add(MARK.flaque, h.point, h.normal, l.pool * (0.85 + Math.random() * 0.3), { object: h.object, from: this, color: l.c0, delay: 0.35 });
  }
  restart() { this.started = false; this.time = 0; if (this.preview && this.world && this.world.marks) this.world.marks.clear(this); }
  get done() { return this.cfg.loop === false && this.started && this.time > num(this.cfg.life, 1) && this.n === 0; }
  /** Hauteur du sol sous l'émetteur. */
  ground(emitter) {
    const w = this.world; this.floorAt = this.time;
    if (w && w.surface) { _o.setFromMatrixPosition(emitter.matrixWorld); _o.y += 0.25; const h = w.surface(_o, DOWN, 40); this.floor = h ? h.point.y : -1e4; }
    this.u.uFloor.value = this.floor;
  }
  kill(i) {
    const L = --this.n; if (i === L) return;
    for (const a of [this.pos, this.vel]) { a[i * 3] = a[L * 3]; a[i * 3 + 1] = a[L * 3 + 1]; a[i * 3 + 2] = a[L * 3 + 2]; }
    for (const a of [this.age, this.life, this.rot, this.spin, this.seed, this.k, this.lay]) a[i] = a[L];
  }
  update(dt, emitter, preview = false, world = null) {
    const c = this.cfg, life = num(c.life, 1); this.world = world; this.preview = preview;
    emitter.updateWorldMatrix(true, false); const m = emitter.matrixWorld;
    if (!this.started) {
      this.started = true; this.time = 0; if (this.grounded) this.ground(emitter);
      for (const l of this.layers) l.acc = 0;
      if (this.playing && emitter.visible && num(c.burst, 0) > 0) { this.layers.forEach((l, i) => { if (l.burst > 0) this.emit(i, l.burst | 0, m); }); this.impact(m); }
    } else if (this.grounded && this.time - this.floorAt > 1.2) this.ground(emitter);
    this.time += dt; this.u.uTime.value = (this.u.uTime.value + dt) % 1000;
    if (this.playing && emitter.visible && (c.loop !== false || this.time < life)) {
      const now = num(c.rate, 0), f = this.baseRate > 0 ? now / this.baseRate : 1; if (!this.baseRate && now) this.layers[0].rate = now;      // débit changé par un script
      this.layers.forEach((l, i) => { if (!l.rate) return; l.acc = (l.acc || 0) + l.rate * f * dt; const k = Math.floor(l.acc); l.acc -= k; if (k) this.emit(i, k, m); });
    }
    if (preview && c.loop === false && this.n === 0 && this.time > life + 1.2) this.restart();      // éditeur : un effet unique est rejoué après une pause
    this.move(dt); this.fill(m, emitter.visible);
    if (this.lamp) { const T = this.time, k = this.n ? Math.min(1, this.n / Math.max(1, this.baseRate * 0.6)) : 0; this.lamp.intensity = k * 26 * num(c.size, 1) * this.u.uEm.value * (0.82 + 0.10 * Math.sin(T * 11.3) + 0.08 * Math.sin(T * 23.7 + 1) + 0.05 * Math.sin(T * 41 + 2)); this.lamp.position.x = 0.06 * Math.sin(T * 9.1); this.lamp.position.z = 0.06 * Math.sin(T * 12.7 + 2); }
    return this.n;
  }
  move(dt) {
    const p = this.pos, v = this.vel, w = this.world, wind = w && w.nature && w.nature.wind, T = this.u.uTime.value, floor = this.floor; this.frame++;
    for (let i = this.n - 1; i >= 0; i--) {
      const l = this.layers[this.lay[i]], a = this.age[i] += dt;
      if (a < 0) continue;
      if (a >= this.life[i]) { this.kill(i); continue; }
      const q = i * 3, keep = Math.exp(-l.drag * dt);
      v[q + 1] -= l.gravity * dt; v[q] *= keep; v[q + 1] *= keep; v[q + 2] *= keep;
      if (wind && l.wind) { const f = Math.min(1, dt * 1.6) * l.wind * 0.5; v[q] += (wind.x * 0.45 - v[q]) * f; v[q + 2] += (wind.z * 0.45 - v[q + 2]) * f; }
      if (l.turb) {
        const s = this.seed[i] * 40, x = p[q], y = p[q + 1], z = p[q + 2], f = l.turb * dt * 1.6;
        v[q] += (Math.sin(y * 1.7 + T * 1.9 + s) + Math.sin(z * 2.9 - T * 2.7 + s * 1.7) * 0.6) * f; v[q + 1] += Math.sin(x * 2.1 + T * 2.3 + s * 0.6) * f * 0.5; v[q + 2] += (Math.sin(x * 1.9 - T * 1.7 + s * 2.3) + Math.sin(y * 3.1 + T * 2.2 + s) * 0.6) * f;
      }
      const ox = p[q], oy = p[q + 1], oz = p[q + 2];
      p[q] += v[q] * dt; p[q + 1] += v[q + 1] * dt; p[q + 2] += v[q + 2] * dt; this.rot[i] += this.spin[i] * dt;
      if (l.stain) { this.hitTest(i, l, ox, oy, oz, dt); continue; }
      if (floor < -9e3 || p[q + 1] >= floor + 0.01) continue;
      if (l.floor) this.kill(i);
      else if (v[q + 1] < 0 && l.bounce) { p[q + 1] = floor + 0.012; v[q + 1] *= -l.bounce; v[q] *= 0.6; v[q + 2] *= 0.6; if (v[q + 1] < 0.4) { v[q] = v[q + 1] = v[q + 2] = 0; this.spin[i] = 0; } }
      else if (v[q + 1] < 0 && l.look > 0 && l.look <= 3) { p[q + 1] = floor + 0.01; v[q + 1] *= -0.1; }
    }
  }
  /** Goutte de sang : un rayon toutes les trois images, sur le chemin parcouru depuis le précédent. */
  hitTest(i, l, ox, oy, oz, dt) {
    const w = this.world; if (!w || !w.surface || rays <= 0 || (this.frame + i) % 3) return; rays--;
    const q = i * 3, v = this.vel, sp = Math.hypot(v[q], v[q + 1], v[q + 2]); if (sp < 1e-3) return;
    const back = Math.min(this.age[i], dt * 5); _pd.set(v[q] / sp, v[q + 1] / sp, v[q + 2] / sp); _o.set(ox, oy, oz).addScaledVector(_pd, -sp * Math.max(0, back - dt));
    const h = w.surface(_o, _pd, sp * back + 0.02); if (!h) return;
    const M = marksOf(w), cos = Math.max(0.16, -_pd.dot(h.normal)), r = l.size * this.k[i], wall = Math.abs(h.normal.y) < 0.45, big = r * (5.2 + Math.min(9, sp) * 0.85) * (l.stain === 2 ? 1.35 : 1);
    // plus le choc est rasant, plus la tache est allongée, comme de vraies projections
    M.add(MARK.tache, h.point, h.normal, Math.max(0.035, big), { object: h.object, from: this, color: l.c0, dir: _pd, long: Math.min(3.2, 1 / cos) });
    if (wall && r > 0.022 && Math.random() < 0.55) {
      const wide = 0.022 + r * 1.1;
      M.add(MARK.coulure, h.point, h.normal, wide, { object: h.object, from: this, color: l.c0, dir: _n.set(0, 1, 0), long: (0.25 + Math.random() * 0.75) / wide, hang: true, delay: 0.25 + Math.random() * 0.5 });
    }
    this.kill(i);
  }
  /** Prépare le dessin : du plus loin au plus proche pour la fumée et le feu. */
  fill(m, shown) {
    const g = this.points.geometry, [aP, aQ, aC, aV] = ATTR.map(k => g.attributes[k].array), p = this.pos, v = this.vel, N = this.n, o = this.order; o.length = N;
    for (let i = 0; i < N; i++) o[i] = i;
    if (this.sort) { const e = this.eye, d = this.depth; for (let i = 0; i < N; i++) d[i] = this.layers[this.lay[i]].look === LOOK.lueur ? 1e9 : (p[i * 3] - e.x) ** 2 + (p[i * 3 + 1] - e.y) ** 2 + (p[i * 3 + 2] - e.z) ** 2; o.sort((a, b) => d[b] - d[a]); }
    let n = 0; const glow = this.layers.find(l => l.glow), e = m.elements;
    if (glow && this.playing && shown && this.floor > -9e3) {      // lueur du feu sur le sol, qui vacille
      const f = 0.8 + 0.12 * Math.sin(this.time * 11) + 0.08 * Math.sin(this.time * 23.7 + 1), h = Math.max(0, 1 - (e[13] - this.floor) / (glow.size * 0.6));
      if (h > 0) { aP[0] = e[12]; aP[1] = e[13]; aP[2] = e[14]; aP[3] = glow.size; aQ[0] = aQ[1] = aQ[2] = 0; aQ[3] = LOOK.lueur; aC[0] = glow.c0.r; aC[1] = glow.c0.g; aC[2] = glow.c0.b; aC[3] = glow.opacity * f * h; aV[0] = aV[1] = aV[2] = aV[3] = 0; n++; }
    }
    for (let s = 0; s < N && n < this.max; s++) {
      const i = o[s], l = this.layers[this.lay[i]], a = this.age[i]; if (a < 0) continue;
      const t = a / this.life[i], q = n * 4, j = i * 3, grow = l.look === LOOK.fumee || l.look === LOOK.boule ? 1 - Math.pow(1 - t, 2.4) : t;
      aP[q] = p[j]; aP[q + 1] = p[j + 1]; aP[q + 2] = p[j + 2]; aP[q + 3] = (l.size + (l.sizeEnd - l.size) * grow) * this.k[i];
      aQ[q] = this.rot[i]; aQ[q + 1] = this.seed[i]; aQ[q + 2] = t; aQ[q + 3] = l.look;
      aC[q] = l.c0.r + (l.c1.r - l.c0.r) * t; aC[q + 1] = l.c0.g + (l.c1.g - l.c0.g) * t; aC[q + 2] = l.c0.b + (l.c1.b - l.c0.b) * t;
      aC[q + 3] = l.opacity * Math.min(1, t / Math.max(1e-3, l.born)) * Math.min(1, (1 - t) / Math.max(1e-3, l.fade));
      if (l.stretch) { aV[q] = v[j]; aV[q + 1] = v[j + 1]; aV[q + 2] = v[j + 2]; aV[q + 3] = l.stretch; }
      else { aV[q] = aV[q + 1] = aV[q + 2] = 0; aV[q + 3] = l.add ? -1 : l.heat ? Math.max(0, 1.08 - t * 1.75 * (0.7 + this.seed[i] * 0.75)) : 0; }
      n++;
    }
    for (const k of ATTR) { const A = g.attributes[k]; A.clearUpdateRanges(); A.addUpdateRange(0, n * 4); A.needsUpdate = true; }
    g.instanceCount = n;
  }
}
/** Fait avancer tous les effets d'une scène, et les marques qu'ils laissent. */
export function updateEffects(root, dt, preview = false, world = null) {
  rays = 14;
  root.traverse(o => { if (o.userData.fx?.update) o.userData.fx.update(dt, o, preview, world); });
  if (world && world.marks) world.marks.update(dt);
}
