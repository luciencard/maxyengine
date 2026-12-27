// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Haydar (MaxyEngine). Licence MIT : voir LICENCE-NATURE-MIT.txt
// L'air : la vraie couleur du ciel, du soleil et de la brume, calculée à partir de ce que l'atmosphère fait à la lumière
// (molécules, poussières, ozone, rebonds). Midi bleu, horizon pâle, coucher orangé et crépuscule mauve viennent du calcul,
// pas de couleurs choisies à la main. Le processeur remplit deux petites tables quand le soleil bouge ; le dôme les lit.
import * as THREE from 'three';

const RS = 6360, RH = 6460, H0 = 0.25, E0 = 4.6;      // rayons (km), hauteur de l'œil (km), lumière du soleil hors de l'air
const RAY = [5.802e-3, 13.558e-3, 33.1e-3], OZO = [0.650e-3, 1.881e-3, 0.085e-3], MIS = 3.996e-3, MIE = 4.44e-3;
const NH = 24, NM = 96, NA = 32, NV = 64, MH = 10, MM = 24;
const cl = (v, a = 0, b = 1) => (v < a ? a : v > b ? b : v);
const haut = (r, m) => { const d = r * r * (m * m - 1) + RH * RH; return Math.max(0, -r * m + Math.sqrt(Math.max(0, d))); };      // distance jusqu'au bord de l'air
const sol = (r, m) => m < 0 && r * r * (m * m - 1) + RS * RS >= 0;                                                              // le rayon touche la Terre
const dens = h => [Math.exp(-h / 8), Math.exp(-h / 1.2), Math.max(0, 1 - Math.abs(h - 25) / 15)];

/** Ce qui ne dépend que de la poussière (k : 1 = air clair) : lumière qui traverse l'air, et lumière qui rebondit plusieurs fois. */
const AIRS = new Map();
function air(k) {
  k = Math.round(k * 20) / 20; let A = AIRS.get(k); if (A) return A;
  const tr = new Float32Array(NH * NM * 3), ms = new Float32Array(MH * MM * 3); A = { k, tr, ms };
  for (let j = 0; j < NH; j++) for (let i = 0; i < NM; i++) {      // angle resserré autour de l'horizon
    const h = 100 * (j / (NH - 1)) ** 2, r = RS + h, x = i / (NM - 1) * 2 - 1, m = Math.sign(x) * x * x, D = haut(r, m), o = [0, 0, 0];
    for (let s = 0; s < 40; s++) { const a = (s / 40) ** 2 * D, b = ((s + 1) / 40) ** 2 * D, t = (a + b) / 2, d = dens(Math.max(0, Math.sqrt(r * r + t * t + 2 * r * t * m) - RS)); for (let c = 0; c < 3; c++) o[c] += (RAY[c] * d[0] + MIE * k * d[1] + OZO[c] * d[2]) * (b - a); }
    for (let c = 0; c < 3; c++) tr[(j * NM + i) * 3 + c] = Math.exp(-o[c]);
  }
  for (let j = 0; j < MH; j++) for (let i = 0; i < MM; i++) {
    const h = 100 * ((j + 0.02) / (MH - 1)) ** 2, ms0 = -0.25 + 1.25 * i / (MM - 1), L = [0, 0, 0], F = [0, 0, 0], n = 6;
    for (let a = 0; a < n; a++) for (let b = 0; b < n; b++) {
      const y = (a + 0.5) / n * 2 - 1, p = (b + 0.5) / n * Math.PI, q = Math.sqrt(1 - y * y), r = RS + h, g = sol(r, y), D = g ? -r * y - Math.sqrt(Math.max(0, r * r * (y * y - 1) + RS * RS)) : haut(r, y), T = [1, 1, 1];
      for (let s = 0; s < 14; s++) {
        const t = (s + 0.4) / 14, dt = D * (((s + 1) / 14) ** 2 - (s / 14) ** 2), u = t * t * D, R = Math.sqrt(r * r + u * u + 2 * r * u * y), d = dens(Math.max(0, R - RS)), mu = (ms0 * (r + u * y) + u * q * Math.cos(p) * Math.sqrt(1 - ms0 * ms0)) / R, st = lire(A, Math.max(0, R - RS), mu);
        for (let c = 0; c < 3; c++) { const sc = RAY[c] * d[0] + MIS * k * d[1], ex = sc + (MIE - MIS) * k * d[1] + OZO[c] * d[2], e = Math.exp(-ex * dt), f = T[c] * (1 - e) / Math.max(ex, 1e-9); L[c] += f * sc * st[c] / (4 * Math.PI); F[c] += f * sc; T[c] *= e; }
      }
      if (g) { const st = lire(A, 0, ms0); for (let c = 0; c < 3; c++) L[c] += T[c] * st[c] * Math.max(0, ms0) * 0.3 / Math.PI; }
    }
    for (let c = 0; c < 3; c++) ms[(j * MM + i) * 3 + c] = L[c] / (n * n) / (1 - Math.min(0.95, F[c] / (n * n)));
  }
  if (AIRS.size > 12) AIRS.delete(AIRS.keys().next().value); AIRS.set(k, A); return A;
}
/** Part de la lumière du soleil qui arrive à la hauteur h (km), le soleil étant à l'angle mu (sinus de sa hauteur). */
function lire(A, h, mu) {
  if (sol(RS + h, mu)) { const lim = -Math.sqrt(1 - (RS / (RS + h)) ** 2); const f = cl(1 - (lim - mu) / 0.0045); if (f <= 0) return [0, 0, 0]; const v = lit(A.tr, NH, NM, Math.sqrt(h / 100), (Math.sign(lim) * Math.sqrt(-lim || 0) + 1) / 2); return v.map(x => x * f); }
  return lit(A.tr, NH, NM, Math.sqrt(cl(h / 100)), (Math.sign(mu) * Math.sqrt(Math.abs(mu)) + 1) / 2);
}
function lit(T, nh, nm, y, x) {
  const a = cl(y) * (nh - 1), b = cl(x) * (nm - 1), j = Math.min(nh - 2, a | 0), i = Math.min(nm - 2, b | 0), f = a - j, g = b - i, p = (j * nm + i) * 3, q = p + nm * 3, o = [0, 0, 0];
  for (let c = 0; c < 3; c++) o[c] = (T[p + c] * (1 - g) + T[p + 3 + c] * g) * (1 - f) + (T[q + c] * (1 - g) + T[q + 3 + c] * g) * f; return o;
}
const G = 0.8, poussiere = m => 3 / (8 * Math.PI) * (1 - G * G) * (1 + m * m) / ((2 + G * G) * Math.pow(1 + G * G - 2 * G * m, 1.5));

// Des trois longueurs d'onde calculées aux couleurs de l'écran : un peu moins de vert, un peu plus de bleu, rouges moins criards
const ECRAN = [0.96, 0.97, 1.16], teinte = (v, c, bas) => { const g = v[0] * 0.45 + v[1] * 0.4 + v[2] * 0.15, k = -0.10 + 0.33 * bas; return Math.max(0, v[c] * (1 - k) + g * k) * ECRAN[c] * E0; };
/** Le ciel d'une scène. regle(soleil.y, poussière) refait les tables ; ciel(direction) : couleur dans une direction ; soleil : couleur directe. */
export class Air {
  constructor() {
    const tex = () => { const t = new THREE.DataTexture(new Float32Array(NA * NV * 4), NA, NV, THREE.RGBAFormat, THREE.HalfFloatType); t.image.data = new Uint16Array(NA * NV * 4); t.magFilter = t.minFilter = THREE.LinearFilter; return t; };
    this.a = tex(); this.b = tex(); this.fa = new Float32Array(NA * NV * 3); this.fb = new Float32Array(NA * NV * 3); this.y = 9; this.k = 0; this.sun = [1, 1, 1]; this.irr = [0, 0, 0];
  }
  regle(sy, k = 1) {
    if (Math.abs(sy - this.y) < 0.0018 && Math.abs(k - this.k) < 0.03) return false;
    this.y = sy; this.k = k; const A = air(k), S = Math.sqrt(Math.max(0, 1 - sy * sy)), kk = A.k, demi = THREE.DataUtils.toHalfFloat, da = this.a.image.data, db = this.b.image.data, I = this.irr; I.fill(0); let w = 0;
    this.sun = lire(A, H0, sy); const bas = 1 - cl(sy / 0.12 + 0.3);
    for (let v = 0; v < NV; v++) {
      const el = (v / (NV - 1)) ** 2 * Math.PI / 2, y = Math.sin(el + 0.0004), q = Math.cos(el), r = RS + H0, D = haut(r, y), n = 26;
      for (let u = 0; u < NA; u++) {
        const ca = Math.cos(u / (NA - 1) * Math.PI), mu = y * sy + q * S * ca, pr = 3 / (16 * Math.PI) * (1 + mu * mu); let T0 = 1, T1 = 1, T2 = 1; const a = [0, 0, 0], b = [0, 0, 0], T = [T0, T1, T2];
        for (let s = 0; s < n; s++) {
          const t = ((s + 0.45) / n) ** 2 * D, dt = D * (2 * s + 1) / (n * n), R = Math.sqrt(r * r + t * t + 2 * r * t * y), h = Math.max(0, R - RS), d0 = Math.exp(-h / 8), d1 = Math.exp(-h / 1.2), d2 = Math.max(0, 1 - Math.abs(h - 25) / 15), m = (sy * (r + t * y) + t * q * ca * S) / R;
          const st = lire(A, h, m), mm = lit(A.ms, MH, MM, Math.sqrt(cl(h / 100)), (m + 0.25) / 1.25);
          for (let c = 0; c < 3; c++) { const sr = RAY[c] * d0, sm = MIS * kk * d1, ex = sr + MIE * kk * d1 + OZO[c] * d2, e = Math.exp(-ex * dt), f = T[c] * (1 - e) / Math.max(ex, 1e-9); a[c] += f * (sr * st[c] * pr + (sr + sm) * mm[c]); b[c] += f * sm * st[c]; T[c] *= e; }
        }
        const p = (v * NA + u), wv = q * y * (v + 0.5), pm = poussiere(mu); w += wv;
        for (let c = 0; c < 3; c++) { const ac = teinte(a, c, bas), bc = teinte(b, c, bas); this.fa[p * 3 + c] = ac; this.fb[p * 3 + c] = bc; da[p * 4 + c] = demi(ac); db[p * 4 + c] = demi(bc); I[c] += (ac + bc * Math.min(pm, 2)) * wv; }
        da[p * 4 + 3] = db[p * 4 + 3] = demi(1);
      }
    }
    for (let c = 0; c < 3; c++) I[c] *= Math.PI / w;      // lumière reçue de tout le ciel par un sol à plat
    this.a.needsUpdate = this.b.needsUpdate = true; return true;
  }
  /** Couleur du ciel : el = hauteur (radians), az = angle horizontal depuis le soleil. poussieres : seulement le voile lumineux autour du soleil. */
  ciel(el, az, poussieres = false) { const x = Math.abs(Math.atan2(Math.sin(az), Math.cos(az))) / Math.PI; return lit(poussieres ? this.fb : this.fa, NV, NA, Math.sqrt(cl(el / (Math.PI / 2))), x); }
  dispose() { this.a.dispose(); this.b.dispose(); }
}
export const SOLEIL = E0;
/** Soleil bas : l'air agit comme s'il l'était un peu plus, pour que l'heure dorée dure (sinus de la hauteur → sinus retenu). */
export const heureDoree = y => { const d = Math.asin(cl(y, -1, 1)) * 180 / Math.PI; return d >= 34 ? y : d <= 0 ? Math.sin(d * 0.6 * Math.PI / 180) : Math.sin(d * (0.42 + 0.58 * (d / 34) ** 1.2) * Math.PI / 180); };

// ---------------------------------------------------------------- Brume : elle s'épaissit près du sol et s'éclaire vers le soleil
// Objets simples, et non des vecteurs : toutes les copies de matériaux partagent alors la même valeur
export const BRUME = { a: { x: 0, y: 1, z: 0, w: 0 }, b: { x: 0, y: 0, z: 0, w: 0 }, c: { x: 0, y: 0, z: 0, w: 0 } };
const reste = { w: 0 };
export const brumeUniforms = () => ({ uBrA: { value: BRUME.a }, uBrB: { value: BRUME.b }, uBrC: { value: BRUME.c } });
export const GLSL_BRUME = /* glsl */`
uniform vec4 uBrA, uBrB, uBrC;      // soleil et amincissement avec la hauteur ; voile éclairé et densité ; début, plaques, temps, sol
float mxBrH(vec3 p) { p = fract(p * 0.1031); p += dot(p, p.zyx + 31.32); return fract((p.x + p.y) * p.z); }
float mxBrN(vec3 p) { vec3 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(mix(mxBrH(i), mxBrH(i + vec3(1,0,0)), f.x), mix(mxBrH(i + vec3(0,1,0)), mxBrH(i + vec3(1,1,0)), f.x), f.y), mix(mix(mxBrH(i + vec3(0,0,1)), mxBrH(i + vec3(1,0,1)), f.x), mix(mxBrH(i + vec3(0,1,1)), mxBrH(i + 1.0), f.x), f.y), f.z); }
vec3 mxBrCol(vec3 d, vec3 fond) { float m = dot(d, uBrA.xyz); return fond + uBrB.rgb * (0.1193662 * 0.36 * (1.0 + m * m) / (2.64 * pow(max(1.64 - 1.6 * m, 1e-3), 1.5))); }
// v : de l'œil au point ; h : hauteur de l'œil. Renvoie la part cachée par la brume.
float mxBrF(vec3 v, float h) {
  float L = length(v), k = uBrA.w * v.y, n = uBrB.w * exp(-uBrA.w * max(0.0, h - uBrC.w)) * (abs(k) > 1e-3 ? (1.0 - exp(-clamp(k, -20.0, 80.0))) / k : 1.0 - 0.5 * k);
  if (uBrC.y > 0.0) { vec3 q = vec3(0.0, h, 0.0) + cameraPosition * vec3(1.0, 0.0, 1.0) + v * min(1.0, 55.0 / max(L, 1.0)) * 0.7; n *= 1.0 + uBrC.y * ((mxBrN(q * vec3(0.045, 0.09, 0.045) + vec3(uBrC.z, 0.0, uBrC.z * 0.6)) * 0.65 + mxBrN(q * vec3(0.13, 0.2, 0.13) + vec3(uBrC.z * 1.8, 0.0, uBrC.z)) * 0.35) * 2.0 - 1.0); }
  return 1.0 - exp(-max(0.0, L - uBrC.x) * n);
}`;
{
  const C = THREE.ShaderChunk;
  C.fog_pars_vertex = '#ifdef USE_FOG\n\tvarying float vFogDepth; varying vec3 vFogV;\n#endif';
  C.fog_vertex = '#ifdef USE_FOG\n\tvFogDepth = - mvPosition.z; vFogV = mvPosition.xyz * mat3( viewMatrix );\n#endif';
  C.fog_pars_fragment = `#ifdef USE_FOG
\tuniform vec3 fogColor; varying float vFogDepth; varying vec3 vFogV;
\t#ifdef FOG_EXP2
\t\tuniform float fogDensity;
\t#else
\t\tuniform float fogNear; uniform float fogFar;
\t#endif
${GLSL_BRUME}
#endif`;
  C.fog_fragment = `#ifdef USE_FOG
\t#ifdef FOG_EXP2
\t\tfloat fogFactor = 1.0 - exp( - fogDensity * fogDensity * vFogDepth * vFogDepth );
\t#else
\t\tfloat fogFactor = smoothstep( fogNear, fogFar, vFogDepth );
\t#endif
\tvec3 mxFogC = fogColor;
\tif ( uBrA.w > 0.0 ) { fogFactor = mxBrF( vFogV, cameraPosition.y ); mxFogC = mxBrCol( normalize( vFogV ), fogColor ); }
\tgl_FragColor.rgb = mix( gl_FragColor.rgb, mxFogC, fogFactor );
#endif`;
  for (const s of Object.values(THREE.ShaderLib)) if (s.uniforms && s.uniforms.fogColor) Object.assign(s.uniforms, brumeUniforms());
}

// ---------------------------------------------------------------- Dôme du ciel
export function makeAirDome(airs) {
  const mat = new THREE.ShaderMaterial({
    side: THREE.BackSide, depthWrite: false, depthTest: true, fog: false,
    uniforms: { uA: { value: airs.a }, uB: { value: airs.b }, uSol: { value: new THREE.Vector3(0, 1, 0) }, uFog: { value: new THREE.Color() }, uGris: { value: 0 }, uTerre: { value: new THREE.Vector4(0, 0, 0, 0) }, uH: { value: 2 }, ...brumeUniforms() },
    vertexShader: 'varying vec3 vD; void main(){ vD = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
    fragmentShader: `uniform sampler2D uA, uB; uniform vec3 uSol, uFog; uniform float uGris, uH; uniform vec4 uTerre; varying vec3 vD; ${GLSL_BRUME}
      void main(){
        vec3 d = normalize(vD); float y = max(d.y, 0.0), mu = dot(d, uSol);
        vec2 a = normalize(d.xz + vec2(1e-5, 0.0)), s = normalize(uSol.xz + vec2(1e-5, 0.0)), uv = vec2(acos(clamp(dot(a, s), -1.0, 1.0)) / 3.14159265, sqrt(asin(min(y, 1.0)) / 1.5707963));
        uv = uv * vec2(${((NA - 1) / NA).toFixed(6)}, ${((NV - 1) / NV).toFixed(6)}) + vec2(${(0.5 / NA).toFixed(6)}, ${(0.5 / NV).toFixed(6)});
        vec3 c = texture2D(uA, uv).rgb + texture2D(uB, uv).rgb * (0.1193662 * 0.36 * (1.0 + mu * mu) / (2.64 * pow(max(1.64 - 1.6 * mu, 1e-3), 1.5)));
        c = mix(c, uFog, uGris);      // temps bouché : le haut du ciel est caché par les nuages
        if (uBrA.w > 0.0) c = mix(c, mxBrCol(d, uFog), mxBrF(d * 60000.0 * vec3(1.0, 1.0, 1.0), uH));
        if (uTerre.w > 0.5 && d.y < 0.0) c = mix(c, uTerre.rgb, smoothstep(0.0, 0.12, -d.y));      // pour l'éclairage des objets : le sol renvoie sa lumière
        gl_FragColor = vec4(c, 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`
  });
  const m = new THREE.Mesh(new THREE.SphereGeometry(1, 64, 32), mat); m.frustumCulled = false; m.renderOrder = -4; return m;
}
