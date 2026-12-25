// Marques posées sur les surfaces : taches de sang, coulures, flaques, brûlures. Un seul dessin pour toute la scène, les plus vieilles sont réutilisées.
import * as THREE from 'three';

const MAX = 420, S = 256;
let atlas = null;
/** Quatre taches et deux brûlures dans une image : rouge = épaisseur du liquide, vert = suie. */
function atlasTexture() {
  if (atlas) return atlas;
  const W = S * 2, H = S * 2, D = new Uint8Array(W * H * 4); let s = 77; const R = () => (s = (s * 16807) % 2147483647) / 2147483647;
  const grid = new Float32Array(65 * 65).map(() => R()), n1 = (x, y) => { x = ((x % 64) + 64) % 64; y = ((y % 64) + 64) % 64; const i = x | 0, j = y | 0, u = x - i, v = y - j, a = u * u * (3 - 2 * u), b = v * v * (3 - 2 * v), g = (p, q) => grid[q * 65 + p]; return (g(i, j) * (1 - a) + g(i + 1, j) * a) * (1 - b) + (g(i, j + 1) * (1 - a) + g(i + 1, j + 1) * a) * b; };
  const noise = (x, y) => n1(x, y) * 0.55 + n1(x * 2.1 + 9, y * 2.1) * 0.3 + n1(x * 4.3, y * 4.3 + 5) * 0.15;
  for (let c = 0; c < 4; c++) {
    // 0 à 2 : projections, de plus en plus calmes ; 3 : goutte tombée droit, presque ronde
    const drops = [], calm = [1, 0.8, 0.45, 0.12][c], rays = Math.round((14 + R() * 12) * (0.4 + calm * 0.6)), core = [0.27, 0.33, 0.42, 0.62][c];
    for (let k = 0; k < rays; k++) {      // projections : un filet qui finit en goutte, et des gouttelettes au bout
      const a = R() * Math.PI * 2, far = Math.min(0.94, core * 0.95 + (0.03 + Math.pow(R(), 2.6) * 0.62) * calm), w = 0.010 + R() * R() * 0.034;
      for (let q = 0; q <= 8; q++) { const f = q / 8, d = core * 0.7 + (far - core * 0.7) * f; drops.push([Math.cos(a) * d, Math.sin(a) * d, w * (1.2 - f) * (f > 0.55 ? 0.45 : 0.8)]); }
      drops.push([Math.cos(a) * far, Math.sin(a) * far, w * 1.5]); if (R() > 0.45 && far < 0.8) drops.push([Math.cos(a) * (far + 0.06 + R() * 0.12), Math.sin(a) * (far + 0.06 + R() * 0.12), w * (0.5 + R() * 0.6)]);
    }
    for (let k = 0; k < 130 * calm; k++) { const a = R() * 6.283, d = core + R() * (0.95 - core); drops.push([Math.cos(a) * d, Math.sin(a) * d, 0.004 + R() * R() * R() * 0.030]); }
    for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
      const u = (x + 0.5) / S * 2 - 1, v = (y + 0.5) / S * 2 - 1, a = Math.atan2(v, u), d = Math.hypot(u, v);
      let f = Math.max(0, 1 - Math.pow(d / (core * (0.62 + 0.76 * noise(Math.cos(a) * 3 + c * 11 + 20, Math.sin(a) * 3 + 20))), 3)) * 1.1;
      for (const [px, py, r] of drops) { const e = ((u - px) ** 2 + (v - py) ** 2) / (r * r * 2.2); if (e < 1) f += (1 - e) * (1 - e) * 0.9; }
      const soot = Math.max(0, 1 - d * (1.05 + 0.5 * noise(Math.cos(a) * 5 + c * 7 + 30, Math.sin(a) * 5 + 30))) * (0.55 + 0.75 * noise(u * 9 + c * 5 + 30, v * 9 + 30));
      const k = (((c >> 1) * S + y) * W + (c & 1) * S + x) * 4, edge = Math.min(1, (1 - Math.max(Math.abs(u), Math.abs(v))) * 12);
      D[k] = Math.min(255, f * 175 * edge); D[k + 1] = Math.min(255, soot * 300 * edge); D[k + 2] = noise(u * 14 + 30, v * 14 + 30 + c * 9) * 255; D[k + 3] = 255;
    }
  }
  atlas = new THREE.DataTexture(D, W, H); atlas.magFilter = THREE.LinearFilter; atlas.minFilter = THREE.LinearMipmapLinearFilter; atlas.generateMipmaps = true; atlas.anisotropy = 8; atlas.needsUpdate = true;
  return atlas;
}
export const MARK = { tache: 0, flaque: 1, coulure: 2, brulure: 3, eau: 4 };
const _m = new THREE.Matrix4(), _x = new THREE.Vector3(), _y = new THREE.Vector3(), _z = new THREE.Vector3(), _p = new THREE.Vector3(), _s = new THREE.Vector3();

export class Marks {
  constructor(world) {
    this.world = world; this.now = { value: 0 }; this.next = 0; this.info = []; this.count = 0;
    const g = new THREE.PlaneGeometry(1, 1); this.a = new THREE.InstancedBufferAttribute(new Float32Array(MAX * 4), 4).setUsage(THREE.DynamicDrawUsage); this.c = new THREE.InstancedBufferAttribute(new Float32Array(MAX * 3), 3).setUsage(THREE.DynamicDrawUsage);
    g.setAttribute('aMark', this.a); g.setAttribute('aTint', this.c);
    const mat = new THREE.MeshStandardMaterial({ defines: { STANDARD: '', MAXY_SEC: '' }, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -6, polygonOffsetUnits: -6, roughness: 0.3, envMapIntensity: 0.22 });
    mat.onBeforeCompile = sh => {
      Object.assign(sh.uniforms, { uAtlas: { value: atlasTexture() }, uNow: this.now });
      sh.vertexShader = 'attribute vec4 aMark; attribute vec3 aTint; varying vec4 vMk; varying vec3 vTi; varying vec2 vPu; varying float vSz;\n' + sh.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\n  vMk = aMark; vTi = aTint; vPu = uv; vSz = length(instanceMatrix[0].xyz);');
      sh.fragmentShader = `varying vec4 vMk; varying vec3 vTi; varying vec2 vPu; varying float vSz; uniform sampler2D uAtlas; uniform float uNow; float mkH; float mkR;
vec2 mkUv(vec2 p) { float c = floor(vMk.x + 0.5); return (clamp(p, 0.004, 0.996) + vec2(mod(c, 2.0), floor(c / 2.0))) * 0.5; }
float mkN(float x) { float i = floor(x), f = fract(x); f = f * f * (3.0 - 2.0 * f); return mix(fract(sin(i * 91.7) * 4375.5), fract(sin((i + 1.0) * 91.7) * 4375.5), f); }
` + sh.fragmentShader.replace('#include <color_fragment>', `
  float kind = floor(vMk.z + 0.5), age = max(0.0, uNow - vMk.y), al = 0.0; vec3 col = vTi; mkH = 0.0; mkR = 0.2;
  vec4 tx = texture2D(uAtlas, mkUv(vPu)); float dry = smoothstep(18.0, 150.0, age + vMk.w * 12.0);
  if (kind < 2.5 || kind > 3.5) {
    float h = tx.r;
    if (kind > 0.5 && kind < 1.5) {                                  // flaque : elle s'étale lentement, bords ronds
      vec2 q = vPu * 2.0 - 1.0; float a = atan(q.y, q.x), rad = (0.60 + 0.16 * sin(a * 2.0 + vMk.x * 9.0 + vMk.w) + 0.09 * sin(a * 5.0 + vMk.w * 3.0)) * (0.18 + 0.82 * (1.0 - exp(-age * 0.55)));
      h = clamp((1.0 - length(q) / max(rad, 0.01)) * 5.0, 0.0, 1.0) * 0.9;
    } else if (kind > 1.5 && kind < 2.5) {                           // coulure : une goutte descend et laisse sa trace
      float y = 1.0 - vPu.y, run = (1.0 - exp(-age * (0.35 + 0.4 * fract(vMk.w * 7.3)))) * 0.93, x = (vPu.x - 0.5) * 2.0 + (mkN(y * 5.0 + vMk.w * 20.0) - 0.5) * 0.5;
      float w = 0.20 * (1.0 - 0.45 * smoothstep(0.0, run, y)), body = (1.0 - smoothstep(w * 0.4, w, abs(x))) * step(y, run) * smoothstep(0.0, 0.03, y), head = 1.0 - smoothstep(0.0, 1.0, length(vec2(x / 0.34, (y - run) / 0.045)));
      h = max(body * 0.55, head);
    } else h = smoothstep(mix(0.9, 0.10, 1.0 - exp(-age * 14.0)), 1.0, h + 0.10) * step(0.06, h) + h * 0.35;
    al = smoothstep(0.06, 0.20, h); mkH = smoothstep(0.05, 0.95, h);
    if (kind > 3.5) { al *= 0.35 * (1.0 - smoothstep(6.0, 14.0, age)); mkR = 0.05; }
    else {
      // fin : rouge vif qui laisse voir le sol ; épais : presque noir. En séchant, il brunit et perd son brillant, les bords d'abord
      vec3 thin = vTi * vec3(0.80, 0.55, 0.5), deep = vTi * vec3(0.26, 0.07, 0.07);
      float sec = clamp(dry * 1.5 - mkH * 0.5, 0.0, 1.0); col = mix(thin, deep, smoothstep(0.15, 0.85, mkH)); col = mix(col, vec3(dot(vTi, vec3(0.16)), dot(vTi, vec3(0.045)), dot(vTi, vec3(0.03))) + vec3(0.004), sec);
      al *= mix(0.86, 0.97, mkH); mkR = mix(mix(0.42, 0.16, mkH), 0.7, sec);
    }
  } else { al = clamp(tx.g * 1.15, 0.0, 0.93); col = mix(vec3(0.050, 0.042, 0.036), vec3(0.006), clamp(tx.g * 1.2, 0.0, 1.0)); col += vec3(1.6, 0.28, 0.03) * smoothstep(0.62, 0.9, tx.b * tx.g * 1.5) * exp(-age * 1.1); mkR = 0.96; }
  al *= 1.0 - smoothstep(0.9, 1.0, vMk.w > 900.0 ? (vMk.w - 1000.0) : 0.0);
  if (al < 0.01) discard;
  diffuseColor = vec4(col, al);`)
        .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = mkR;')
        .replace('#include <normal_fragment_maps>', `
  { vec3 dpx = dFdx(-vViewPosition), dpy = dFdy(-vViewPosition); float hh = mkH * min(vSz, 1.0) * 0.006, dhx = clamp(dFdx(hh), -0.004, 0.004), dhy = clamp(dFdy(hh), -0.004, 0.004);
    vec3 r1 = cross(dpy, normal), r2 = cross(normal, dpx); float det = dot(dpx, r1); if (abs(det) > 1e-12) normal = normalize(abs(det) * normal - sign(det) * (dhx * r1 + dhy * r2)); }`);
    };
    mat.customProgramCacheKey = () => 'maxy-marques-2';
    const m = this.mesh = new THREE.InstancedMesh(g, mat, MAX); m.count = 0; m.frustumCulled = false; m.receiveShadow = true; m.name = '__marques'; m.raycast = THREE.Object3D.prototype.raycast; m.renderOrder = -0.5; m.userData.box = new THREE.Box3(); m.userData.isFx = true;
    world.scene.add(m);
  }
  /** kind : MARK.x ; point et normale dans le monde ; size en mètres ; opts : { object, color, dir (allongement), long, from } */
  add(kind, point, normal, size, opts = {}) {
    const i = this.next; this.next = (i + 1) % MAX; this.count = Math.max(this.count, i + 1); const seed = Math.random();
    _z.copy(normal).normalize();
    if (opts.dir) { _y.copy(opts.dir).addScaledVector(_z, -opts.dir.dot(_z)); if (_y.lengthSq() < 1e-6) _y.set(1, 0, 0.1).addScaledVector(_z, -_z.x); } else { _y.set(seed - 0.5, Math.random() - 0.5, Math.random() - 0.5); _y.addScaledVector(_z, -_y.dot(_z)); }
    if (_y.lengthSq() < 1e-8) _y.set(_z.z, _z.x, _z.y); _y.normalize(); _x.crossVectors(_y, _z).normalize();
    _p.copy(point).addScaledVector(_z, 0.004 + size * 0.004 + (i % 8) * 0.0004); if (opts.hang) _p.addScaledVector(_y, -0.5 * size * (opts.long || 1));
    _m.makeBasis(_x, _y, _z); _m.scale(_s.set(size, size * (opts.long || 1), 1)); _m.setPosition(_p);
    const o = opts.object || null, e = this.info[i] = { o, local: null, from: opts.from || null, last: null };
    if (o) { o.updateWorldMatrix(true, false); e.local = o.matrixWorld.clone().invert().multiply(_m); e.last = o.matrixWorld.clone(); }
    this.mesh.setMatrixAt(i, _m); const c = opts.color || BLOOD;
    this.a.setXYZW(i, kind === MARK.tache ? (size < 0.09 ? 3 : size < 0.17 ? 1 + Math.floor(Math.random() * 3) : Math.floor(Math.random() * 3)) : Math.floor(Math.random() * 4), this.now.value + (opts.delay || 0), kind, seed * 3); this.c.setXYZ(i, c.r, c.g, c.b);
    this.mesh.count = this.count; this.mesh.instanceMatrix.needsUpdate = this.a.needsUpdate = this.c.needsUpdate = true; return i;
  }
  update(dt) {
    this.now.value += dt; let moved = false;
    for (let i = 0; i < this.count; i++) {
      const e = this.info[i]; if (!e || !e.o) continue;
      let p = e.o, shown = true; while (p && p !== this.world.scene) { if (!p.visible) shown = false; p = p.parent; }
      if (!p) { this.hide(i); moved = true; continue; }
      const w = e.o.matrixWorld; if (shown && e.last.equals(w)) continue;
      if (!shown) { if (e.last.elements[15] !== 0) { e.last.elements[15] = 0; this.mesh.setMatrixAt(i, _m.makeScale(0, 0, 0)); moved = true; } continue; }
      e.last.copy(w); this.mesh.setMatrixAt(i, _m.multiplyMatrices(w, e.local)); moved = true;
    }
    if (moved) this.mesh.instanceMatrix.needsUpdate = true;
  }
  hide(i) { this.info[i] = null; this.mesh.setMatrixAt(i, _m.makeScale(0, 0, 0)); this.mesh.instanceMatrix.needsUpdate = true; }
  /** Efface tout, ou seulement ce qui vient d'un effet donné. */
  clear(from = null) { for (let i = 0; i < this.count; i++) if (this.info[i] && (!from || this.info[i].from === from)) this.hide(i); if (!from) { this.count = this.next = 0; this.mesh.count = 0; } }
}
export const BLOOD = new THREE.Color(0.36, 0.006, 0.006);
export const marksOf = world => world.marks || (world.marks = new Marks(world));
