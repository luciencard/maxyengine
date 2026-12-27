// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Haydar (MaxyEngine). Licence MIT : voir LICENCE-NATURE-MIT.txt
// Mer par spectre : des dizaines de milliers de vagues tirées d'un relevé de mer (houle + mer du vent), additionnées par
// transformée de Fourier sur la carte graphique, en trois échelles (de la houle aux rides de 7 cm). L'écume naît là où
// les crêtes se replient, puis s'efface. Le processeur refait les grandes vagues à l'identique pour la flottaison.
import * as THREE from 'three';

const G = 9.81, TENSION = 7.4e-5, BOUCLE = 512, DW = (Math.PI * 2) / BOUCLE;   // la mer se répète après 512 s : le temps reste précis pendant des heures
export const N_ECH = 3, N_VAR = 16, VAR_K0 = 0.06, VAR_PAS = 0.75;
const K_FIN = 90, BRUIT = 256;

/** Hasard fixe (gaussien), commun à la carte graphique et au processeur. */
let HASARD = null;
function hasard() {
  if (HASARD) return HASARD;
  let s = 20261 >>> 0; const r = () => { s = (s + 0x6D2B79F5) >>> 0; let t = Math.imul(s ^ (s >>> 15), 1 | s); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  const a = new Float32Array(BRUIT * BRUIT * 4);
  for (let i = 0; i < a.length; i += 2) { const m = Math.sqrt(-2 * Math.log(r() + 1e-12)), p = 2 * Math.PI * r(); a[i] = Math.min(3.2, Math.max(-3.2, m * Math.cos(p))); a[i + 1] = Math.min(3.2, Math.max(-3.2, m * Math.sin(p))); }
  return (HASARD = a);
}

/**
 * Le spectre d'une mer : deux systèmes de vagues, la houle (hauteur et longueur réglées) et la mer du vent (vitesse du vent).
 * hs : hauteur significative de la houle (m) ; longueur : m ; houle, vent : direction [x, z] ; force : 0 (lac) à 1 et plus.
 * rides : part des petites vagues du vent, de 0 (eau lisse) à 1 (pleine mer).
 */
export function spectre({ hs, longueur, houle, vent, vitesse, force, rides = 1, chop }) {
  const lp = Math.max(longueur, hs * 15), U = Math.max(0.6, vitesse), L0 = Math.max(200, Math.min(1400, lp * 10)), L1 = L0 / 6.13, L2 = L1 / 7.31;
  const P = {
    L: [L0, L1, L2], c1: 5 * 2 * Math.PI / L1, c2: 5 * 2 * Math.PI / L2,
    h: { kp: 2 * Math.PI / lp, d: houle, A: 0 }, v: { kp: 2 * Math.PI / Math.max(1.2, Math.min(0.28 * U * U, lp * 0.6)), d: vent, A: 0 },
    f0: Math.min(1.3, force), f1: Math.min(1, 0.35 + force) * rides
  };
  // Intégrales : énergie de la houle (hauteur voulue), pentes de la mer du vent (mesures de Cox et Munk)
  let m0 = 0, mv = 0; const pas = 1.03;
  for (let k = P.h.kp * 0.3; k < 400; k *= pas) m0 += formeHoule(k, P.h.kp) * k * (pas - 1);
  for (let k = P.v.kp * 0.3; k < 400; k *= pas) mv += k * k * formeVent(k, P.v.kp) * k * (pas - 1);
  P.h.A = (hs / 4) ** 2 / Math.max(1e-9, m0); P.v.A = (0.0025 + 0.0046 * U) / Math.max(1e-9, mv);
  // Pentes trop fines pour l'image : ce qui reste au-delà de chaque fréquence, pour la rugosité au loin
  P.pentes = new Float32Array(N_VAR);
  for (let i = 0; i < N_VAR; i++) { let a = 0; for (let k = VAR_K0 * 2 ** (i * VAR_PAS); k < 400; k *= pas) a += k * k * energie(P, k) * k * (pas - 1); P.pentes[i] = a; }
  let gros = 0; for (let k = 0.01; k < K_FIN; k *= pas) gros += k * k * energie(P, k) * k * (pas - 1);
  P.ecume = Math.max(-0.08, Math.min(0.10, (U - 7) * 0.006));      // plus le vent est fort, plus les crêtes blanchissent
  P.chop = Math.min(chop, 0.44 / Math.sqrt(Math.max(1e-6, gros)));      // au-delà, les vagues se retourneraient sur elles-mêmes
  P.cle = [hs, lp, U, force, rides, chop, ...houle, ...vent].map(v => v.toFixed(4)).join('|');
  return P;
}
const formeHoule = (k, kp) => { const r = Math.sqrt(k / kp) - 1; return Math.pow(k, -3) * Math.exp(-1.25 * (kp / k) ** 2 - k / (kp * 7)) * Math.pow(3.3, Math.exp(-r * r / 0.0128)); };
const formeVent = (k, kp) => Math.pow(k, -3) * Math.exp(-1.25 * (kp / k) ** 2);
const adouci = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
const gain = (P, k) => { const f = P.f0 + (P.f1 - P.f0) * adouci(1, 4, k); return f * f; };
const energie = (P, k) => P.h.A * formeHoule(k, P.h.kp) + P.v.A * formeVent(k, P.v.kp) * gain(P, k);
const etale = (S, k, x, z, mul) => { const w = Math.max(1, Math.sqrt(k / S.kp)), b = Math.max(0.95, 2.3 * Math.pow(w, -1.3)) * mul, th = Math.acos(Math.max(-1, Math.min(1, (x * S.d[0] + z * S.d[1]) / k))), c = Math.cosh(b * th); return b / (2 * Math.tanh(b * Math.PI) * c * c); };
/** Amplitude d'une vague (x, z : numéros), même formule que GLSL_SPECTRE. */
function amplitude(P, e, nx, nz) {
  const dk = 2 * Math.PI / P.L[e], x = nx * dk, z = nz * dk, k = Math.hypot(x, z), a = e === 0 ? 1e-6 : e === 1 ? P.c1 : P.c2, b = e === 0 ? P.c1 : e === 1 ? P.c2 : K_FIN;
  if (k < a || k >= b) return 0;
  return Math.sqrt((P.h.A * formeHoule(k, P.h.kp) * etale(P.h, k, x, z, 1.35) + P.v.A * formeVent(k, P.v.kp) * gain(P, k) * etale(P.v, k, x, z, 1)) / k) * dk * 0.5;
}
const omega = k => Math.round(Math.sqrt(G * k + TENSION * k * k * k) / DW);

// ---------------------------------------------------------------- Carte graphique
const TETE = 'precision highp float; precision highp sampler2D; precision highp int;\n';
const GLSL_SPECTRE = `
uniform vec3 uL; uniform vec2 uCoupe; uniform vec4 uH, uV; uniform vec2 uA, uF;   // uH, uV : kp, direction ; uA : énergies ; uF : gains
float hou(float k, float kp) { float r = sqrt(k / kp) - 1.0; return pow(k, -3.0) * exp(-1.25 * kp * kp / (k * k) - k / (kp * 7.0)) * pow(3.3, exp(-r * r / 0.0128)); }
float ven(float k, float kp) { return pow(k, -3.0) * exp(-1.25 * kp * kp / (k * k)); }
float eta(vec4 S, float k, vec2 v, float mul) { float b = max(0.95, 2.3 * pow(max(1.0, sqrt(k / S.x)), -1.3)) * mul, c = cosh(b * acos(clamp(dot(v, S.yz) / k, -1.0, 1.0))); return b / (2.0 * tanh(b * 3.14159265) * c * c); }
float amp(int e, vec2 n) {
  float dk = 6.28318531 / uL[e]; vec2 v = n * dk; float k = length(v), a = e == 0 ? 1e-6 : e == 1 ? uCoupe.x : uCoupe.y, b = e == 0 ? uCoupe.x : e == 1 ? uCoupe.y : ${K_FIN.toFixed(1)};
  if (k < a || k >= b) return 0.0;
  float f = mix(uF.x, uF.y, smoothstep(1.0, 4.0, k));
  return sqrt((uA.x * hou(k, uH.x) * eta(uH, k, v, 1.35) + uA.y * ven(k, uV.x) * f * f * eta(uV, k, v, 1.0)) / k) * dk * 0.5;
}`;
class Mer {
  constructor(renderer, N) {
    const gl = renderer.getContext(), type = gl.getExtension('EXT_color_buffer_float') ? THREE.FloatType : THREE.HalfFloatType, E = N_ECH;
    this.N = N; this.lance = false; this.cle = ''; this.t = null;
    const rt = (w, h, count, o) => new THREE.WebGLRenderTarget(w, h, { count, type, depthBuffer: false, minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter, generateMipmaps: false, ...o });
    this.h0 = rt(N * E, N, 1); this.a = rt(N * E, N, 2); this.b = rt(N * E, N, 2);
    const fin = { type: THREE.HalfFloatType };
    this.out = Array.from({ length: E }, () => [rt(N, N, 2, fin), rt(N, N, 2, fin)]); this.tour = 0;
    // Une carte graphique lit 16 images au plus par matière : les six images des vagues sont rangées dans une seule, en couches (D0 D1 D2 E0 E1 E2)
    const pile = this.pile = new THREE.DataArrayTexture(new Uint16Array(N * N * 4 * E * 2), N, N, E * 2);
    Object.assign(pile, { format: THREE.RGBAFormat, type: THREE.HalfFloatType, wrapS: THREE.RepeatWrapping, wrapT: THREE.RepeatWrapping, minFilter: THREE.LinearMipmapLinearFilter, magFilter: THREE.LinearFilter, generateMipmaps: true, anisotropy: 8, needsUpdate: true });
    const bruit = this.bruit = new THREE.DataTexture(hasard(), BRUIT, BRUIT, THREE.RGBAFormat, THREE.FloatType); bruit.needsUpdate = true;
    const mat = (uniforms, fragmentShader) => new THREE.RawShaderMaterial({ glslVersion: THREE.GLSL3, depthTest: false, depthWrite: false, toneMapped: false, uniforms, vertexShader: 'in vec3 position; void main(){ gl_Position = vec4(position.xy, 0.0, 1.0); }', fragmentShader: TETE + fragmentShader });
    const FREQ = `ivec2 px = ivec2(gl_FragCoord.xy); int e = px.x / ${N}; ivec2 c = ivec2(px.x - e * ${N}, px.y), n = c - ivec2(greaterThanEqual(c, ivec2(${N / 2}))) * ${N};`;
    this.mSpectre = mat({ uL: { value: new THREE.Vector3() }, uCoupe: { value: new THREE.Vector2() }, uH: { value: new THREE.Vector4() }, uV: { value: new THREE.Vector4() }, uA: { value: new THREE.Vector2() }, uF: { value: new THREE.Vector2() }, uBruit: { value: bruit } }, `
      ${GLSL_SPECTRE} uniform sampler2D uBruit; out vec4 o;
      vec2 alea(int e, ivec2 n) { ivec2 i = (e == 2 ? n.yx : n) & ${BRUIT - 1}; vec4 r = texelFetch(uBruit, i, 0); return e == 1 ? r.zw : r.xy; }
      void main() { ${FREQ} if (n.x == ${-N / 2} || n.y == ${-N / 2}) { o = vec4(0.0); return; } o = vec4(alea(e, n) * amp(e, vec2(n)), alea(e, -n) * amp(e, vec2(-n)) * vec2(1.0, -1.0)); }`);
    // Au temps t : hauteur, déplacement horizontal (crêtes pointues), pentes et repliement, deux champs réels par nombre complexe
    this.mTemps = mat({ uH0: { value: this.h0.texture }, uL: this.mSpectre.uniforms.uL, uT: { value: 0 } }, `
      uniform sampler2D uH0; uniform vec3 uL; uniform float uT; layout(location = 0) out vec4 o0; layout(location = 1) out vec4 o1;
      vec2 mi(vec2 a) { return vec2(-a.y, a.x); }
      void main() { ${FREQ} vec2 v = vec2(n) * (6.28318531 / uL[e]); float k = max(1e-5, length(v)); vec4 h = texelFetch(uH0, px, 0);
        float f = 6.28318531 * fract(floor(sqrt(${G} * k + ${TENSION} * k * k * k) / ${DW} + 0.5) * uT), s = sin(f), q = cos(f);
        vec2 H = vec2(h.x * q + h.y * s, h.y * q - h.x * s) + vec2(h.z * q - h.w * s, h.w * q + h.z * s), I = mi(H);
        vec2 Dx = I * (v.x / k), Dz = I * (v.y / k), Sx = I * v.x, Sz = I * v.y, Dxx = -H * (v.x * v.x / k), Dzz = -H * (v.y * v.y / k), Dxz = -H * (v.x * v.y / k);
        o0 = vec4(Dx + mi(Dz), H + mi(Dxz)); o1 = vec4(Sx + mi(Sz), Dxx + mi(Dzz)); }`);
    // Transformée de Fourier inverse (Stockham), par quatre
    this.mFft = mat({ uP: { value: null }, uQ: { value: null }, uNs: { value: 1 }, uR: { value: 4 }, uDir: { value: 0 } }, `
      uniform sampler2D uP, uQ; uniform int uNs, uR, uDir; layout(location = 0) out vec4 o0; layout(location = 1) out vec4 o1;
      vec4 cm(vec4 a, vec2 w) { return vec4(a.x * w.x - a.y * w.y, a.x * w.y + a.y * w.x, a.z * w.x - a.w * w.y, a.z * w.y + a.w * w.x); }
      void main() { ivec2 px = ivec2(gl_FragCoord.xy); int e = px.x / ${N}, o = uDir == 0 ? px.x - e * ${N} : px.y, r = (o / uNs) % uR, j = (o / (uNs * uR)) * uNs + o % uNs;
        float a = 6.28318531 * (float(o % uNs) / float(uNs * uR) + float(r) / float(uR)); o0 = o1 = vec4(0.0);
        for (int s = 0; s < uR; s++) { int i = j + s * (${N} / uR); ivec2 q = uDir == 0 ? ivec2(i + e * ${N}, px.y) : ivec2(px.x, i); vec2 w = vec2(cos(a * float(s)), sin(a * float(s))); o0 += cm(texelFetch(uP, q, 0), w); o1 += cm(texelFetch(uQ, q, 0), w); } }`);
    // Résultat lissé, avec l'écume qui reste un moment après la crête
    this.mFin = mat({ uP: { value: null }, uQ: { value: null }, uAv: { value: null }, uE: { value: 0 }, uChop: { value: 1 }, uDt: { value: 0 }, uSeuil: { value: 0 }, uVie: { value: 0 } }, `
      uniform sampler2D uP, uQ, uAv; uniform int uE; uniform float uChop, uDt, uSeuil, uVie; layout(location = 0) out vec4 o0; layout(location = 1) out vec4 o1;
      void main() { ivec2 c = ivec2(gl_FragCoord.xy), p = c + ivec2(uE * ${N}, 0); vec4 a = texelFetch(uP, p, 0), b = texelFetch(uQ, p, 0);
        vec2 D = b.zw * uChop; float xz = a.w * uChop, J = (1.0 + D.x) * (1.0 + D.y) - xz * xz, av = texelFetch(uAv, c, 0).a;
        float f = max(av * exp(-uDt * uVie), clamp((uSeuil - J) * 2.6, 0.0, 1.0));
        o0 = vec4(a.x * uChop, a.z, a.y * uChop, f); o1 = vec4(b.xy, D); }`);
    this.quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), this.mSpectre); this.quad.frustumCulled = false; this.scene = new THREE.Scene(); this.scene.add(this.quad); this.cam = new THREE.Camera();
  }
  passe(renderer, m, cible) { this.quad.material = m; renderer.setRenderTarget(cible); renderer.render(this.scene, this.cam); }
  /** Avance la mer au temps t ; renvoie les images à lire dans le dessin de l'eau. */
  avance(renderer, P, t) {
    const neuf = this.cle !== P.cle, saut = this.t == null || t < this.t || t - this.t > 1.5;
    if (!neuf && this.t === t) return;
    const prev = renderer.getRenderTarget(), auto = renderer.autoClear, xr = renderer.xr.enabled, vis = renderer.shadowMap.autoUpdate; renderer.autoClear = false; renderer.xr.enabled = false; renderer.shadowMap.autoUpdate = false;
    try {
      if (neuf) {
        const u = this.mSpectre.uniforms; u.uL.value.set(...P.L); u.uCoupe.value.set(P.c1, P.c2); u.uH.value.set(P.h.kp, ...P.h.d, 0); u.uV.value.set(P.v.kp, ...P.v.d, 0); u.uA.value.set(P.h.A, P.v.A); u.uF.value.set(P.f0, P.f1);
        this.passe(renderer, this.mSpectre, this.h0); this.cle = P.cle;
      }
      const pas = saut ? 24 : 1, dt = saut ? 0.25 : t - this.t;      // au départ : 6 s de mer d'avance, pour que l'écume soit déjà là
      for (let i = pas - 1; i >= 0; i--) this.image(renderer, P, t - i * dt, dt);
      this.empile(renderer); this.t = t;
    } finally { renderer.setRenderTarget(prev); renderer.autoClear = auto; renderer.xr.enabled = xr; renderer.shadowMap.autoUpdate = vis; }
  }
  image(renderer, P, t, dt) {
    this.mTemps.uniforms.uT.value = (((t / BOUCLE) % 1) + 1) % 1; this.passe(renderer, this.mTemps, this.a);
    let s = this.a, d = this.b; const u = this.mFft.uniforms;
    for (let dir = 0; dir < 2; dir++) for (let ns = 1; ns < this.N;) {
      const r = this.N / ns >= 4 ? 4 : 2; u.uP.value = s.textures[0]; u.uQ.value = s.textures[1]; u.uNs.value = ns; u.uR.value = r; u.uDir.value = dir;
      this.passe(renderer, this.mFft, d); ns *= r; const x = s; s = d; d = x;
    }
    const f = this.mFin.uniforms, apres = 1 - this.tour; f.uP.value = s.textures[0]; f.uQ.value = s.textures[1]; f.uChop.value = P.chop; f.uDt.value = dt;
    for (let e = 0; e < N_ECH; e++) { f.uE.value = e; f.uAv.value = this.out[e][this.tour].textures[0]; f.uSeuil.value = [0.70, 0.62, 0.36][e] + P.ecume; f.uVie.value = [0.24, 0.5, 1.6][e]; this.passe(renderer, this.mFin, this.out[e][apres]); }
    this.tour = apres;
  }
  /** Copie les six résultats dans les couches de l'image lue par l'eau, puis prépare ses versions réduites. */
  empile(renderer) {
    const gl = renderer.getContext(), P = renderer.properties, S = renderer.state, E = N_ECH; renderer.initTexture(this.pile); const tex = P.get(this.pile).__webglTexture;
    S.activeTexture(gl.TEXTURE0); S.bindTexture(gl.TEXTURE_2D_ARRAY, tex);
    for (let e = 0; e < E; e++) {
      S.bindFramebuffer(gl.FRAMEBUFFER, P.get(this.out[e][this.tour]).__webglFramebuffer);
      for (let i = 0; i < 2; i++) { gl.readBuffer(gl.COLOR_ATTACHMENT0 + i); gl.copyTexSubImage3D(gl.TEXTURE_2D_ARRAY, 0, 0, 0, i * E + e, 0, 0, this.N, this.N); }
      gl.readBuffer(gl.COLOR_ATTACHMENT0);
    }
    gl.generateMipmap(gl.TEXTURE_2D_ARRAY); S.unbindTexture();
  }
  dispose() { for (const r of [this.h0, this.a, this.b, ...this.out.flat()]) r.dispose(); for (const m of [this.mSpectre, this.mTemps, this.mFft, this.mFin]) m.dispose(); this.bruit.dispose(); this.pile.dispose(); this.quad.geometry.dispose(); }
}

/** Réglages partagés avec le dessin de l'eau. */
export function fftUniforms() {
  return { ocM: { value: null }, ocK: { value: new THREE.Vector3(1, 1, 1) }, ocDec: { value: Array.from({ length: N_ECH }, () => new THREE.Vector2()) }, ocPentes: { value: new Float32Array(N_VAR) }, ocFin: { value: 256 } };
}
/** Prépare les vagues de l'image en cours. origine : décalage du monde (grandes cartes). */
export function fftImage(st, renderer, origine) {
  const P = st.oc && st.oc.spectre, u = st.uniforms; if (!P) return;
  if (!st.mer || st.merDe !== renderer) { if (st.mer) st.mer.dispose(); st.mer = new Mer(renderer, /Android|iPhone|iPad|Mobile/i.test(navigator.userAgent) ? 128 : 256); st.merDe = renderer; u.ocFin.value = st.mer.N; }
  st.mer.avance(renderer, P, u.ocT.value);
  u.ocM.value = st.mer.pile;
  P.L.forEach((_, i) => { u.ocK.value.setComponent(i, 1 / P.L[i]); u.ocDec.value[i].set(((origine.x / P.L[i]) % 1 + 1) % 1, ((origine.z / P.L[i]) % 1 + 1) % 1); });
  u.ocPentes.value.set(P.pentes);
}
export function fftLibere(st) { if (st.mer) { st.mer.dispose(); st.mer = null; } }

export const GLSL_FFT = /* glsl */`
uniform highp sampler2DArray ocM; uniform vec3 ocK; uniform vec2 ocDec[${N_ECH}]; uniform float ocPentes[${N_VAR}], ocFin;
// Déplacement de la surface (x, hauteur, z). f : taille de la maille : une vague plus petite s'efface. w : part de la houle, part des petites vagues
vec3 ocDep(vec2 p, float f, vec2 w) {
  vec3 l = max(vec3(0.0), log2(max(vec3(1e-4), f * ocK * ocFin)) + 0.4);
  vec3 d = textureLod(ocM, vec3(p * ocK.x + ocDec[0], 0.0), l.x).xyz * w.x + textureLod(ocM, vec3(p * ocK.y + ocDec[1], 1.0), l.y).xyz * w.y;
  if (f < 0.6) d += textureLod(ocM, vec3(p * ocK.z + ocDec[2], 2.0), l.z).xyz * w.y * (1.0 - smoothstep(0.2, 0.6, f));
  return d;
}
// Lecture très lissée (B-spline cubique) : de près, on ne voit plus les cases de l'image des vagues
vec4 ocLisse(vec2 uv, float couche) {
  vec2 tc = uv * ocFin - 0.5, b = floor(tc), f = tc - b, f2 = f * f, f3 = f2 * f, o = 1.0 - f;
  vec2 w0 = o * o * o / 6.0, w1 = (3.0 * f3 - 6.0 * f2 + 4.0) / 6.0, w3 = f3 / 6.0, g0 = w0 + w1, g1 = 1.0 - g0, w2 = g1 - w3;
  vec2 h0 = (b - 0.5 + w1 / g0) / ocFin, h1 = (b + 1.5 + w3 / g1) / ocFin;
  return mix(mix(textureLod(ocM, vec3(h1, couche), 0.0), textureLod(ocM, vec3(h0.x, h1.y, couche), 0.0), g0.x), mix(textureLod(ocM, vec3(h1.x, h0.y, couche), 0.0), textureLod(ocM, vec3(h0, couche), 0.0), g0.x), g0.y);
}
// Pentes trop fines pour un pixel de taille f : elles deviennent de la rugosité
float ocRestePentes(float f) {
  float x = clamp(log2(min(${K_FIN.toFixed(1)}, 2.2 / max(f, 1e-4)) / ${VAR_K0}) / ${VAR_PAS}, 0.0, ${N_VAR - 1}.0), i = min(floor(x), ${N_VAR - 2}.0);
  return mix(ocPentes[int(i)], ocPentes[int(i) + 1], x - i);
}`;

// ---------------------------------------------------------------- Processeur : les mêmes grandes vagues, pour la flottaison
/** Transformée inverse n × n sur place. Seules les colonnes |x| <= M ne sont pas nulles au départ : on commence par elles. */
function fft2(re, im, n, M, cos, sin, rev) {
  for (let i = 0; i < n; i++) { const j = rev[i]; if (i < j) for (let x = 0, p = i * n, q = j * n; x < n; x++, p++, q++) { let t = re[p]; re[p] = re[q]; re[q] = t; t = im[p]; im[p] = im[q]; im[q] = t; } }
  for (let l = 2; l <= n; l <<= 1) { const h = l >> 1, s = n / l; for (let i = 0; i < n; i += l) for (let k = 0; k < h; k++) {
    const c = cos[k * s], d = sin[k * s], P = (i + k) * n, Q = P + h * n;
    for (let part = 0; part < 2; part++) for (let x = part ? n - M : 0, e = part ? n : M + 1; x < e; x++) { const p = P + x, q = Q + x, a = re[q] * c - im[q] * d, b = re[q] * d + im[q] * c; re[q] = re[p] - a; im[q] = im[p] - b; re[p] += a; im[p] += b; } } }
  for (let z = 0; z < n; z++) {
    const o = z * n;
    for (let i = 0; i < n; i++) { const j = rev[i]; if (i < j) { const p = o + i, q = o + j; let t = re[p]; re[p] = re[q]; re[q] = t; t = im[p]; im[p] = im[q]; im[q] = t; } }
    for (let l = 2; l <= n; l <<= 1) { const h = l >> 1, s = n / l; for (let k = 0; k < h; k++) { const c = cos[k * s], d = sin[k * s]; for (let p = o + k, e = o + n; p < e; p += l) { const q = p + h, a = re[q] * c - im[q] * d, b = re[q] * d + im[q] * c; re[q] = re[p] - a; im[q] = im[p] - b; re[p] += a; im[p] += b; } } }
  }
}
class Echelle {
  constructor(P, e, M, n) {
    this.n = n; this.L = P.L[e]; this.M = M; this.chop = P.chop; const R = hasard(), m = [];
    const al = (x, z, c) => { const i = (((z & 255) * BRUIT) + (x & 255)) * 4; return R[i + (e === 1 ? 2 : 0) + c]; };
    for (let z = -M; z <= M; z++) for (let x = -M; x <= M; x++) {
      const a = amplitude(P, e, x, z), b = amplitude(P, e, -x, -z); if (!a && !b) continue;
      const k = Math.hypot(x, z) * 2 * Math.PI / this.L, l = Math.hypot(x, z);
      m.push(((z + n) % n) * n + ((x + n) % n), al(x, z, 0) * a, al(x, z, 1) * a, al(-x, -z, 0) * b, -al(-x, -z, 1) * b, omega(k), x / l, z / l);
    }
    this.m = Float64Array.from(m); this.re = new Float32Array(n * n); this.im = new Float32Array(n * n); this.r2 = new Float32Array(n * n); this.i2 = new Float32Array(n * n);
    this.rev = Uint16Array.from({ length: n }, (_, i) => { let r = 0; for (let b = 1; b < n; b <<= 1) { r = (r << 1) | (i & 1); i >>= 1; } return r; });
    this.cos = Float32Array.from({ length: n / 2 }, (_, i) => Math.cos(2 * Math.PI * i / n)); this.sin = Float32Array.from({ length: n / 2 }, (_, i) => Math.sin(2 * Math.PI * i / n));
  }
  calcule(t) {
    const { m, re, im, r2, i2, n, M } = this, T = (((t / BOUCLE) % 1) + 1) % 1; re.fill(0); im.fill(0); r2.fill(0); i2.fill(0);
    for (let i = 0; i < m.length; i += 8) {
      const f = 2 * Math.PI * ((m[i + 5] * T) % 1), s = Math.sin(f), q = Math.cos(f), j = m[i];
      const x = m[i + 1] * q + m[i + 2] * s + m[i + 3] * q - m[i + 4] * s, y = m[i + 2] * q - m[i + 1] * s + m[i + 4] * q + m[i + 3] * s, a = m[i + 6], b = m[i + 7];
      re[j] = x - x * a; im[j] = y - y * a; r2[j] = -y * b; i2[j] = x * b;      // hauteur + i · déplacement x ; déplacement z
    }
    fft2(re, im, n, M, this.cos, this.sin, this.rev); fft2(r2, i2, n, M, this.cos, this.sin, this.rev);
  }
  lit(x, z, o, w) {
    const n = this.n, u = (x / this.L) * n, v = (z / this.L) * n, i = Math.floor(u), j = Math.floor(v), f = u - i, g = v - j, k = n - 1, a = (j & k) * n + (i & k), b = (j & k) * n + ((i + 1) & k), c = ((j + 1) & k) * n + (i & k), d = ((j + 1) & k) * n + ((i + 1) & k);
    const p = (1 - f) * (1 - g) * w, q = f * (1 - g) * w, r = (1 - f) * g * w, s = f * g * w, C = this.chop;
    o[1] += this.re[a] * p + this.re[b] * q + this.re[c] * r + this.re[d] * s;
    o[0] += (this.im[a] * p + this.im[b] * q + this.im[c] * r + this.im[d] * s) * C;
    o[2] += (this.r2[a] * p + this.r2[b] * q + this.r2[c] * r + this.r2[d] * s) * C;
  }
}
const _d = [0, 0, 0];
/** Hauteur des vagues au point (x, z) du monde (origine comprise), au-dessus du niveau moyen. w0 : part de la houle ; w1 : part des petites vagues. */
export function fftHauteur(st, x, z, w0, w1) {
  const P = st.oc && st.oc.spectre; if (!P || (w0 <= 0 && w1 <= 0)) return 0;
  let C = st.merCpu; if (!C || C.cle !== P.cle) C = st.merCpu = { cle: P.cle, a: new Echelle(P, 0, 31, 128), b: new Echelle(P, 1, 16, 64), ta: null, tb: null };
  const t = st.uniforms.ocT.value;
  if (C.ta !== t) { C.ta = t; C.a.calcule(t); } if (w1 > 0 && C.tb !== t) { C.tb = t; C.b.calcule(t); }
  // La surface se déplace aussi de côté : on cherche le point qui arrive en (x, z)
  let px = x, pz = z;
  for (let i = 0; i < 4; i++) { _d[0] = _d[1] = _d[2] = 0; C.a.lit(px, pz, _d, w0); if (w1 > 0) C.b.lit(px, pz, _d, w1); px = x - _d[0]; pz = z - _d[2]; }
  return _d[1];
}
