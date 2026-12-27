// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Haydar (MaxyEngine). Licence MIT : voir LICENCE-NATURE-MIT.txt
// Eau douce posée sur un terrain : rivières, cascades et lacs.
// La rivière est un ruban qui suit son lit ; son dessin avance dans le sens du courant, et blanchit où la pente est forte.
import * as THREE from 'three';
import { coursEau, trace } from './sc3d-terrain.js';
import { SUIVIS } from './sc3d-nature.js';

const temps = { value: 0 };
SUIVIS.push(() => { temps.value = (performance.now() / 1000) % 3600; });
let mat = null;
function matiere() {
  if (mat) return mat;
  mat = new THREE.MeshPhysicalMaterial({ color: '#0c3f45', roughness: 0.07, metalness: 0, ior: 1.333, transparent: true, side: THREE.DoubleSide, envMapIntensity: 1.1 }); mat.userData.partage = true;
  mat.onBeforeCompile = sh => {
    sh.uniforms.mxT = temps;
    sh.vertexShader = 'attribute vec4 aEau; varying vec4 vEau; varying vec3 vMo;\n' + sh.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\nvEau = aEau; vMo = (modelMatrix * vec4(position, 1.0)).xyz;');
    sh.fragmentShader = `varying vec4 vEau; varying vec3 vMo; uniform float mxT; float mxE = 0.0;
float mxH(vec2 p) { p = fract(p * vec2(123.34, 345.45)); p += dot(p, p + 34.345); return fract(p.x * p.y); }
float mxB(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(mxH(i), mxH(i + vec2(1, 0)), f.x), mix(mxH(i + vec2(0, 1)), mxH(i + vec2(1, 1)), f.x), f.y); }
float mxF(vec2 p) { return mxB(p) * 0.5 + mxB(p * 2.03 + 7.1) * 0.28 + mxB(p * 4.1 + 3.7) * 0.15 + mxB(p * 8.3) * 0.07; }
// hauteur de la surface : deux couches qui se relaient, étirées dans le sens du courant (vEau : x = en travers, y = le long, z = pente, w = part de rivière)
float mxS(vec2 p, vec2 q, float v) { float a = fract(mxT * 0.35), b = fract(mxT * 0.35 + 0.5); return mix(mxF(vec2(p.x * 1.3, p.y * 0.55 - a * v * 2.6)), mxF(vec2(p.x * 1.3 + 5.2, p.y * 0.55 - b * v * 2.6 + 9.4)), abs(a * 2.0 - 1.0)); }
` + sh.fragmentShader
      .replace('#include <map_fragment>', `float pe = clamp(vEau.z, 0.0, 1.0), bord = 1.0 - abs(vEau.x), dl = length(vMo - cameraPosition);
  vec2 pe2 = vec2(vEau.x * 4.0, vEau.y); float ecume = 0.0;
  if (vEau.w > 0.5) {
    float s = mxS(pe2, vMo.xz, 0.6 + pe * 3.0), f = mxF(vec2(vEau.x * 9.0, vEau.y * 0.7 - mxT * (1.2 + pe * 7.0)));
    float fi = mxS(pe2 * vec2(3.1, 2.6) + 11.0, vMo.xz, 1.6 + pe * 4.0); ecume = smoothstep(0.70, 0.98, s * 0.62 + fi * 0.42 + min(pe, 0.6) * 0.75 + (1.0 - smoothstep(0.0, 0.30, bord)) * 0.17) * 0.70; ecume = max(ecume, smoothstep(0.22, 0.6, pe) * (0.55 + 0.6 * f)); mxE = clamp(ecume, 0.0, 1.0);
  }
  diffuseColor.rgb = mix(mix(vec3(0.050, 0.190, 0.185), vec3(0.008, 0.075, 0.095), smoothstep(0.0, 0.7, bord)), vec3(0.86, 0.91, 0.93) * mix(1.0, 0.52 + 0.62 * mxF(vec2(vEau.x * 14.0, vEau.y * 0.30 - mxT * 2.2)), smoothstep(0.2, 0.6, pe)), mxE);
  diffuseColor.a = mix(0.55, 0.96, smoothstep(0.0, 0.42, bord)) * smoothstep(0.0, 0.10, bord); diffuseColor.a = max(diffuseColor.a, mxE * smoothstep(0.0, 0.05, bord));`)
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = mix(0.06, 0.75, mxE) + 0.10 * smoothstep(60.0, 900.0, dl);')
      .replace('#include <normal_fragment_maps>', `{ float e = 0.12, k = (vEau.w > 0.5 ? 0.30 + pe * 0.9 : 0.05) * exp(-dl * 0.004);
    vec2 q = vEau.w > 0.5 ? pe2 : vMo.xz * 0.8 + mxT * 0.18; float v = vEau.w > 0.5 ? 0.6 + pe * 3.0 : 0.2;
    float h0 = mxS(q, vMo.xz, v), hx = mxS(q + vec2(e, 0.0), vMo.xz, v), hy = mxS(q + vec2(0.0, e), vMo.xz, v);
    vec3 n = normalize((viewMatrix * vec4(normalize(vec3(-(hx - h0) / e * k, 1.0, -(hy - h0) / e * k)), 0.0)).xyz); normal = normalize(mix(normal, n, 1.0 - pe * 0.6)); }`);
  };
  mat.customProgramCacheKey = () => 'mx-riviere'; return mat;
}
/** Le maillage d'eau douce d'un terrain, ou null. */
export function eauDouce(t) {
  const c = coursEau(t); if (!c || t.eau === false) return null; const P = [], E = [], I = [];
  if (c.riviere.length > 1) {
    const pts = trace(c.riviere, 2), C = 8; let long = 0;
    pts.forEach((p, i) => {
      const a = pts[Math.max(0, i - 2)], b = pts[Math.min(pts.length - 1, i + 2)], dx = b[0] - a[0], dz = b[2] - a[2], l = Math.hypot(dx, dz) || 1, pente = Math.max(0, (a[1] - b[1]) / l), w = p[3] * (1.35 - 0.22 * Math.min(1, pente)); if (i) long += Math.hypot(p[0] - pts[i - 1][0], p[1] - pts[i - 1][1], p[2] - pts[i - 1][2]);
      for (let k = 0; k <= C; k++) { const s = k / C * 2 - 1; P.push(p[0] - dz / l * s * w, p[1], p[2] + dx / l * s * w); E.push(s, long, Math.min(1, pente * 1.1), 1); }
      if (i) for (let k = 0; k < C; k++) { const q = (i - 1) * (C + 1) + k; I.push(q, q + 1, q + C + 1, q + 1, q + C + 2, q + C + 1); }
    });
  }
  for (const [x, y, z, r] of c.lacs) { const o = P.length / 3, S = 40, R = [0.5, 0.8, 1.15, 1.5]; P.push(x, y, z); E.push(0, 0, 0, 0); R.forEach((e, i) => { for (let k = 0; k < S; k++) { const a = k / S * 6.2832; P.push(x + Math.cos(a) * r * e, y, z + Math.sin(a) * r * e); E.push(i === 3 ? 0.6 : 0, 0, 0, 0); } });
    for (let k = 0; k < S; k++) { const n = (k + 1) % S; I.push(o, o + 1 + n, o + 1 + k); for (let i = 0; i < 3; i++) { const a = o + 1 + i * S, b = a + S; I.push(a + k, a + n, b + k, a + n, b + n, b + k); } } }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('aEau', new THREE.Float32BufferAttribute(E, 4)); g.setIndex(I); g.computeVertexNormals();
  const n = g.attributes.normal; for (let i = 0; i < n.count; i++) if (n.getY(i) < 0) n.setXYZ(i, -n.getX(i), -n.getY(i), -n.getZ(i));
  const m = new THREE.Mesh(g, matiere()); m.name = '__riviere'; m.userData.riviere = true; m.receiveShadow = true; m.raycast = THREE.Object3D.prototype.raycast; m.userData.isFx = true; m.userData.box = new THREE.Box3(); m.renderOrder = 1; return m;
}
