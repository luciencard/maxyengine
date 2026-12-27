// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Haydar (MaxyEngine). Licence MIT : voir LICENCE-NATURE-MIT.txt
// Rochers procéduraux (objet « rock ») : galets ronds usés par la mer, rochers cassés à faces nettes,
// et éclats quand un rocher se brise en deux (la cassure montre l'intérieur, plus clair et plus vif).
// Tout est calculé (aucune texture) : forme par bruit 3D, couleur par sommet, micro-relief dans le shader.
import * as THREE from 'three';

export const ROCK_STYLES = [['galet', 'Galet (rond, usé par la mer)'], ['casse', 'Rocher cassé (faces nettes)'], ['falaise', 'Bloc de falaise (strates)'], ['eclat', 'Éclat (moitié de rocher)']];
export function defaultRock() { return { style: 'galet', seed: 1, size: 1.2, color: '#8a7d6e', breakable: true }; }

// ---------------------------------------------------------------- bruit 3D (déterministe, par graine)
function h3(x, y, z, s) {
  let h = Math.imul(x | 0, 374761393) ^ Math.imul(y | 0, 668265263) ^ Math.imul(z | 0, 2147483647) ^ Math.imul(s | 0, 144665);
  h = Math.imul(h ^ (h >>> 13), 1274126177); h ^= h >>> 16;
  return (h >>> 0) / 4294967296;
}
function n3(x, y, z, s) {
  const xi = Math.floor(x), yi = Math.floor(y), zi = Math.floor(z), xf = x - xi, yf = y - yi, zf = z - zi;
  const u = xf * xf * (3 - 2 * xf), v = yf * yf * (3 - 2 * yf), w = zf * zf * (3 - 2 * zf);
  const L = (a, b, t) => a + (b - a) * t;
  const c = (dx, dy, dz) => h3(xi + dx, yi + dy, zi + dz, s);
  return L(L(L(c(0, 0, 0), c(1, 0, 0), u), L(c(0, 1, 0), c(1, 1, 0), u), v), L(L(c(0, 0, 1), c(1, 0, 1), u), L(c(0, 1, 1), c(1, 1, 1), u), v), w);
}
function fbm3(x, y, z, s, oct = 4) {
  let sum = 0, a = 0.5, f = 1, n = 0;
  for (let i = 0; i < oct; i++) { sum += a * n3(x * f, y * f, z * f, s + i * 17); n += a; a *= 0.5; f *= 2; }
  return sum / n;
}
function rng(seed) { let s = (seed * 9301 + 49297) % 233280 || 1; return () => (s = (s * 9301 + 49297) % 233280) / 233280; }

/**
 * Géométrie d'un rocher. r : { style, seed, size, cut: [nx, ny, nz], side } (cut et side pour un éclat).
 * Renvoie une géométrie centrée, posée sur y = 0 (le bas du rocher touche le sol).
 */
export function rockGeometry(r) {
  const style = r.style === 'eclat' ? (r.from || 'galet') : (r.style || 'galet'), seed = (+r.seed || 1) | 0, size = Math.max(0.05, +r.size || 1.2);
  const g = new THREE.IcosahedronGeometry(1, style === 'galet' || style === 'eclat' ? 5 : 6);
  const p = g.attributes.position, n = p.count, col = new Float32Array(n * 3), fresh = new Float32Array(n);
  const rnd = rng(seed * 97 + 13), v = new THREE.Vector3();
  // proportions : un galet est plus large que haut ; un bloc de falaise plus anguleux
  const sx = 1 + rnd() * 0.35, sz = 0.8 + rnd() * 0.35, sy = style === 'galet' || style === 'eclat' ? 0.55 + rnd() * 0.2 : 0.7 + rnd() * 0.35;
  const planes = style === 'casse' || style === 'falaise'
    ? Array.from({ length: 8 + Math.floor(rnd() * 5) }, () => [new THREE.Vector3(rnd() - 0.5, (rnd() - 0.35) * 0.9, rnd() - 0.5).normalize(), 0.62 + rnd() * 0.26]) : [];
  const cut = r.cut ? new THREE.Vector3().fromArray(r.cut).normalize() : null, side = r.side || 1;
  const strate = 0.09 + rnd() * 0.08;
  for (let i = 0; i < n; i++) {
    v.fromBufferAttribute(p, i);
    let rad;
    if (style === 'galet' || style === 'eclat') {
      // galet : surface lisse (bruit basse fréquence seulement), petits creux d'usure
      rad = 1 + (fbm3(v.x * 1.1 + seed, v.y * 1.1, v.z * 1.1, seed, 3) - 0.5) * 0.32 + (fbm3(v.x * 3, v.y * 3, v.z * 3 + seed, seed + 5, 2) - 0.5) * 0.06;
    } else {
      rad = 1 + (fbm3(v.x * 1.3 + seed, v.y * 1.3, v.z * 1.3, seed) - 0.5) * 0.55
        + (1 - Math.abs(2 * fbm3(v.x * 3.4, v.y * 3.4 + seed, v.z * 3.4, seed + 9, 3) - 1)) * 0.1;
      for (const [d, k] of planes) { const t = v.dot(d); if (t * rad > k) { rad = k / t; fresh[i] = 0.5; } }
      if (style === 'falaise') { const yy = v.y * rad, sS = yy / strate, fs = sS - Math.floor(sS); rad *= 1 - 0.05 * (fs < 0.2 ? 1 - fs / 0.2 : 0); }
    }
    let x = v.x * rad * sx, y = v.y * rad * sy, z = v.z * rad * sz;
    // éclat : le rocher coupé par un plan ; les points de l'autre côté sont ramenés sur la cassure
    if (cut) {
      const d = (x * cut.x + y * cut.y + z * cut.z) * side;
      if (d > 0) {
        x -= cut.x * d * side; y -= cut.y * d * side; z -= cut.z * d * side;
        // cassure un peu irrégulière
        const j = (n3(x * 6 + seed, y * 6, z * 6, seed + 3) - 0.5) * 0.06;
        x -= cut.x * j * side; y -= cut.y * j * side; z -= cut.z * j * side;
        fresh[i] = 1;
      }
    }
    p.setXYZ(i, x, y, z);
  }
  g.computeBoundingBox();
  const bb = g.boundingBox, cx = (bb.min.x + bb.max.x) / 2, cz = (bb.min.z + bb.max.z) / 2;
  g.translate(-cx, -bb.min.y, -cz);
  g.scale(size, size, size);
  smoothNormals(g);
  // couleurs : teinte de base, variations, creux plus sombres, lichen au soleil, intérieur frais plus clair
  const base = new THREE.Color(r.color || '#8a7d6e'), c = new THREE.Color(), lich = new THREE.Color('#9c8f58'), inside = new THREE.Color(r.color || '#8a7d6e').offsetHSL(0.01, 0.06, 0.08);
  const N = g.attributes.normal;
  g.computeBoundingBox();
  const top = g.boundingBox.max.y || 1;
  for (let i = 0; i < n; i++) {
    v.fromBufferAttribute(p, i);
    const t = fbm3(v.x * 1.6 / size + seed, v.y * 3 / size, v.z * 1.6 / size, seed + 3, 3);
    c.copy(base).multiplyScalar(0.78 + 0.42 * t);
    const ao = 0.62 + 0.38 * Math.min(1, v.y / top + 0.25);
    c.multiplyScalar(ao);
    if (N.getY(i) > 0.55 && !cut && fbm3(v.x * 5, v.y * 5, v.z * 5 + seed, seed + 11, 3) > 0.62) c.lerp(lich, 0.35);
    if (fresh[i] >= 1) c.copy(inside).multiplyScalar(0.8 + 0.4 * t);
    else if (fresh[i] > 0) c.multiplyScalar(1.06);
    col.set([c.r, c.g, c.b], i * 3);
  }
  g.setAttribute('color', new THREE.BufferAttribute(col, 3));
  g.setAttribute('aFresh', new THREE.BufferAttribute(fresh, 1));
  return g;
}

// L'icosaèdre a des sommets en double (un par face) : on moyenne les normales des sommets au même endroit,
// sinon le rocher paraît fait de facettes.
function smoothNormals(g) {
  g.computeVertexNormals();
  const p = g.attributes.position, n = g.attributes.normal, acc = new Map();
  const key = i => `${Math.round(p.getX(i) * 1e4)},${Math.round(p.getY(i) * 1e4)},${Math.round(p.getZ(i) * 1e4)}`;
  for (let i = 0; i < p.count; i++) {
    const k = key(i), a = acc.get(k) || [0, 0, 0];
    a[0] += n.getX(i); a[1] += n.getY(i); a[2] += n.getZ(i); acc.set(k, a);
  }
  for (let i = 0; i < p.count; i++) {
    const a = acc.get(key(i)), l = Math.hypot(a[0], a[1], a[2]) || 1;
    n.setXYZ(i, a[0] / l, a[1] / l, a[2] / l);
  }
  n.needsUpdate = true;
}

let MAT = null;
/** Matériau commun des rochers : grain, fissures et alvéoles calculés par pixel ; partie mouillée sombre et brillante. */
export function rockMaterial() {
  if (MAT) return MAT;
  const m = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.88, metalness: 0 });
  m.onBeforeCompile = sh => {
    sh.vertexShader = 'attribute float aFresh; varying float vFresh; varying vec3 vRw;\n' + sh.vertexShader.replace('#include <worldpos_vertex>', '#include <worldpos_vertex>\n  vRw = (modelMatrix * vec4(transformed, 1.0)).xyz; vFresh = aFresh;');
    sh.fragmentShader = `varying float vFresh; varying vec3 vRw;
float rh(vec3 p) { return fract(sin(dot(p, vec3(127.1, 311.7, 74.7))) * 43758.5453); }
float rn(vec3 p) { vec3 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(mix(rh(i), rh(i + vec3(1, 0, 0)), f.x), mix(rh(i + vec3(0, 1, 0)), rh(i + vec3(1, 1, 0)), f.x), f.y), mix(mix(rh(i + vec3(0, 0, 1)), rh(i + vec3(1, 0, 1)), f.x), mix(rh(i + vec3(0, 1, 1)), rh(i + vec3(1, 1, 1)), f.x), f.y), f.z); }
float rB; float rWet;
` + sh.fragmentShader
      .replace('#include <color_fragment>', `#include <color_fragment>
  {
    vec3 q = vRw; float px = length(fwidth(q)) + 1e-4, kF = 1.0 - smoothstep(0.004, 0.02, px), kM = 1.0 - smoothstep(0.02, 0.1, px);
    float a = rn(q * 1.9), b = mix(0.5, rn(q * 8.0), kM), c = mix(0.5, rn(q * 31.0), kF), d = mix(0.5, rn(q * 95.0), kF);
    // fissures fines et rares (pas de traits continus)
    float fis = (1.0 - smoothstep(0.0, 0.012, abs(rn(q * 2.3 + 7.0) - 0.5))) * smoothstep(0.55, 0.75, rn(q * 0.9 + 3.0)) * kM * (1.0 - vFresh);
    float grain = (step(0.9, rh(floor(q * 220.0))) * -0.35 + step(0.93, rh(floor(q * 160.0) + 3.0)) * 0.3) * kF;
    rB = a * 0.35 + b * 0.35 + c * 0.2 + d * 0.1 - fis * 0.25;
    vec3 col = diffuseColor.rgb * (0.86 + 0.28 * a) * (0.9 + 0.2 * b) * (1.0 + grain * 0.5);
    col *= 1.0 - fis * 0.12;
    // laisse mouillée autour du niveau de la mer (y = 0) : sombre et brillante
    rWet = (1.0 - smoothstep(0.05, 0.6, vRw.y)) * (0.65 + 0.35 * c) * (1.0 - vFresh * 0.6);
    col *= 1.0 - rWet * 0.42;
    diffuseColor.rgb = col;
  }`)
      .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\n  roughnessFactor = mix(roughnessFactor - 0.1 * rB, 0.28, rWet);')
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
  { vec3 dpx = dFdx(-vViewPosition), dpy = dFdy(-vViewPosition); float hb = rB * (0.03 + 0.02 * (1.0 - vFresh)), dhx = dFdx(hb), dhy = dFdy(hb);
    vec3 r1 = cross(dpy, normal), r2 = cross(normal, dpx); float det = dot(dpx, r1); normal = normalize(abs(det) * normal - sign(det) * (dhx * r1 + dhy * r2)); }`);
  };
  m.customProgramCacheKey = () => 'maxy-rock-2';
  return (MAT = m);
}

export function buildRock(r) {
  const mesh = new THREE.Mesh(rockGeometry(r), rockMaterial());
  mesh.castShadow = true; mesh.receiveShadow = true;
  return mesh;
}

/**
 * Casser un rocher en deux : renvoie les deux éclats (mêmes graine et forme, coupés par un même plan).
 * dir : direction du coup (le plan de cassure lui est à peu près perpendiculaire).
 */
export function rockHalves(r, dir = [1, 0, 0]) {
  const d = new THREE.Vector3().fromArray(dir); if (d.lengthSq() < 1e-6) d.set(1, 0, 0);
  d.y *= 0.3; d.normalize();
  const cut = [d.x + (Math.random() - 0.5) * 0.3, 0.15 + Math.random() * 0.2, d.z + (Math.random() - 0.5) * 0.3];
  const base = { ...r, style: 'eclat', from: r.style === 'eclat' ? (r.from || 'galet') : (r.style || 'galet'), cut };
  return [{ ...base, side: 1 }, { ...base, side: -1 }];
}
