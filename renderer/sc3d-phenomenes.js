// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Haydar (MaxyEngine). Licence MIT : voir LICENCE-NATURE-MIT.txt
// Phénomènes du ciel et de l'eau : aurores boréales (rideaux en volume), arcs-en-ciel (aux vrais angles), éclairs ramifiés,
// et sous l'eau les rayons du soleil et les particules en suspension. Tout est éteint tant que la scène ne le demande pas.
import * as THREE from 'three';

const DOME = 'varying vec3 vD; void main(){ vD = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }';
const BRUIT = /* glsl */`
float phH(vec2 p){ vec3 q = fract(vec3(p.xyx) * 0.1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
float phN(vec2 p){ vec2 i = floor(p), f = fract(p), u = f * f * f * (f * (f * 6.0 - 15.0) + 10.0); return mix(mix(phH(i), phH(i + vec2(1.0, 0.0)), u.x), mix(phH(i + vec2(0.0, 1.0)), phH(i + 1.0), u.x), u.y); }`;

// ---------------------------------------------------------------- Aurore boréale
/** Rideaux de lumière : l'air rare s'allume entre 95 et 300 km, vert en bas, pourpre en haut, en nappes fines et plissées. */
export function makeAurora() {
  const mat = new THREE.ShaderMaterial({
    side: THREE.BackSide, transparent: true, depthWrite: false, fog: false, blending: THREE.AdditiveBlending,
    uniforms: { uT: { value: 0 }, uK: { value: 0 }, uNord: { value: new THREE.Vector2(0, -1) } }, vertexShader: DOME,
    fragmentShader: `uniform float uT, uK; uniform vec2 uNord; varying vec3 vD; ${BRUIT}
      // Le ruban suit une ligne du bruit : une courbe qui serpente sans jamais se couper net
      float ruban(vec2 p, float n, out float le) {
        vec2 w = vec2(phN(p * 0.55 + vec2(uT * 0.010, n)), phN(p * 0.55 + vec2(7.3 + n, -uT * 0.012))) - 0.5;
        vec2 q = p + w * 1.9 + vec2(0.0, n * 3.7); float s = phN(q * vec2(0.30, 0.80) + vec2(uT * 0.006, 0.0)) * 3.0 + (phN(q * 2.6 + uT * 0.05) - 0.5) * 0.16;      // trois lignes de niveau : plusieurs rideaux l'un derrière l'autre
        le = q.x * 1.5 + p.y * 0.4; return (fract(s) - 0.5) / 3.0;
      }
      void main(){
        vec3 d = normalize(vD); if (d.y < 0.015) discard;
        float nord = dot(normalize(d.xz + 1e-5), uNord), bord = smoothstep(0.015, 0.13, d.y);
        vec3 c = vec3(0.0); float j = phH(gl_FragCoord.xy + fract(uT) * 61.0);
        for (int n = 0; n < 2; n++) {
          vec3 s = vec3(0.0);
          for (int i = 0; i < 44; i++) {
            float h = (float(i) + j) / 44.0, alt = 1.0 + 1.9 * h * sqrt(h);            // de la base au sommet, plus serré en bas
            // terre ronde : près de l'horizon, la couche n'est pas à l'infini
            float t = alt / (d.y + 0.10 / (1.0 + 4.0 * d.y)); vec2 p = d.xz * t * (n == 0 ? 0.62 : 0.88) + uNord * (n == 0 ? -0.4 : 0.9); float le, e = ruban(p, float(n), le);
            float fin = exp(-e * e * 2200.0) + 0.14 * exp(-e * e * 160.0);
            float stries = 0.30 + 1.0 * phN(vec2(le * 6.5, uT * 0.35 + float(n) * 9.0)) + 0.55 * (phN(vec2(le * 24.0, uT * 0.8)) - 0.5);
            float haut = 0.35 + 0.65 * phN(vec2(le * 0.9, uT * 0.07 + 3.0)), y = h / haut;
            float prof = smoothstep(0.0, 0.05, y) * exp(-y * 2.3);
            vec3 t0 = mix(vec3(0.75, 0.10, 0.42), vec3(0.10, 1.0, 0.42), smoothstep(0.0, 0.10, y)); t0 = mix(t0, vec3(0.34, 0.12, 0.72), smoothstep(0.30, 1.05, y));
            s += t0 * fin * prof * max(stries, 0.0);
          }
          float plaque = smoothstep(0.22, 0.62, phN(d.xz / (d.y + 0.35) * 0.8 + vec2(uT * 0.013, float(n) * 4.0)));
          c += s / 44.0 * plaque * (n == 0 ? 1.0 : 0.6);
        }
        c *= bord * (0.55 + 0.45 * smoothstep(-0.6, 0.6, nord)) * 11.0;
        gl_FragColor = vec4(c * uK, 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`
  });
  const m = new THREE.Mesh(new THREE.SphereGeometry(1440, 48, 32), mat); m.name = '__aurore'; m.renderOrder = -1.9; m.frustumCulled = false; m.visible = false; m.raycast = () => {};
  return m;
}

// ---------------------------------------------------------------- Arc-en-ciel
/** Le premier arc à 42° du point opposé au soleil, le second à 51° aux couleurs renversées, et la bande sombre entre les deux. */
export function makeArc() {
  const mat = new THREE.ShaderMaterial({
    side: THREE.BackSide, transparent: true, depthWrite: false, fog: false, blending: THREE.AdditiveBlending,
    uniforms: { uSol: { value: new THREE.Vector3(0, 1, 0) }, uCol: { value: new THREE.Color(1, 1, 1) }, uK: { value: 0 }, uT: { value: 0 } }, vertexShader: DOME,
    fragmentShader: `uniform vec3 uSol, uCol; uniform float uK, uT; varying vec3 vD; ${BRUIT}
      vec3 bande(float a, vec3 centre, float l) { vec3 q = (a - centre) / l; return exp(-q * q); }
      void main(){
        vec3 d = normalize(vD); float a = degrees(acos(clamp(dot(d, -uSol), -1.0, 1.0)));
        if (a > 58.0) discard;
        vec3 un = bande(a, vec3(41.95, 41.30, 40.65), 0.74) * vec3(1.0, 0.80, 0.88) + vec3(0.22, 0.0, 0.30) * bande(a, vec3(39.8), 0.55) + 0.10 * bande(a, vec3(41.2), 1.5);      // les couleurs se recouvrent : jaune, turquoise ; violet en bas
        vec3 deux = (bande(a, vec3(50.9, 51.9, 52.9), 1.15) * vec3(1.0, 0.80, 0.88) + 0.10) * 0.26 * smoothstep(48.6, 50.4, a) * smoothstep(56.0, 53.2, a);
        float dedans = (1.0 - smoothstep(39.5, 42.6, a)) * (0.10 + 0.05 * smoothstep(20.0, 40.0, a));
        float rideau = 0.55 + 0.45 * smoothstep(0.25, 0.7, phN(d.xz * 2.2 + vec2(uT * 0.01, d.y * 2.0)));      // la pluie n'est pas la même partout
        gl_FragColor = vec4((un + deux + dedans) * uCol * uK * rideau * smoothstep(-0.02, 0.03, d.y), 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`
  });
  const m = new THREE.Mesh(new THREE.SphereGeometry(1700, 64, 48), mat); m.name = '__arc'; m.renderOrder = 2.5; m.frustumCulled = false; m.visible = false; m.raycast = () => {};
  return m;
}

// ---------------------------------------------------------------- Éclairs
/** Trace un éclair du nuage au sol : une ligne brisée de plus en plus fine, avec des branches qui s'éteignent avant le sol. */
export function traceEclair(alea, haut, ecart) {
  const seg = [];      // x, y, z, x2, y2, z2, largeur, force, avancement
  const ligne = (a, b, larg, force, niveau, t0, t1) => {
    let P = [a, b], amp = Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]) * (niveau ? 0.30 : 0.26);
    for (let k = 0; k < (niveau ? 4 : 6); k++) {
      const Q = [P[0]];
      for (let i = 1; i < P.length; i++) { const u = P[i - 1], v = P[i]; Q.push([(u[0] + v[0]) / 2 + (alea() - 0.5) * amp, (u[1] + v[1]) / 2 + (alea() - 0.5) * amp * 0.45, (u[2] + v[2]) / 2 + (alea() - 0.5) * amp], v); }
      P = Q; amp *= 0.52;
    }
    const n = P.length - 1;
    for (let i = 0; i < n; i++) {
      const f = i / n, w = larg * (niveau ? 1 - 0.8 * f : 1 - 0.25 * f), s = force * (niveau ? 1 - f : 1); seg.push([...P[i], ...P[i + 1], w, s, t0 + (t1 - t0) * f]);
      if (niveau < 2 && i > n * 0.08 && i < n * 0.86 && alea() < (niveau ? 0.05 : 0.075)) {
        const L = haut * (0.10 + 0.24 * alea()) * (niveau ? 0.5 : 1), an = alea() * Math.PI * 2, o = P[i], y = o[1] - L * (0.45 + 0.5 * alea()), tt = t0 + (t1 - t0) * f;
        ligne(o, [o[0] + Math.cos(an) * L * 0.75, y, o[2] + Math.sin(an) * L * 0.75], w * 0.45, s * 0.42, niveau + 1, tt, Math.min(1, tt + 0.3));
      }
    }
  };
  ligne([0, haut, 0], [(alea() - 0.5) * ecart, 0, (alea() - 0.5) * ecart], 1, 1, 0, 0, 1);
  return seg;
}
export function makeEclair() {
  const g = new THREE.InstancedBufferGeometry(), N = 2400; g.setAttribute('position', new THREE.Float32BufferAttribute([-1, 0, 0, 1, 0, 0, 1, 1, 0, -1, 1, 0], 3)); g.setIndex([0, 1, 2, 0, 2, 3]);
  const A = new THREE.InstancedBufferAttribute(new Float32Array(N * 3), 3), B = new THREE.InstancedBufferAttribute(new Float32Array(N * 3), 3), C = new THREE.InstancedBufferAttribute(new Float32Array(N * 3), 3);
  g.setAttribute('aA', A); g.setAttribute('aB', B); g.setAttribute('aC', C); g.instanceCount = 0;
  const mat = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, fog: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending,
    uniforms: { uK: { value: 0 }, uTete: { value: 1 }, uPx: { value: 0.001 }, uVoile: { value: 0.0004 } },
    vertexShader: `attribute vec3 aA, aB, aC; uniform float uPx; varying float vX, vS, vF, vZ, vR, vH;
      void main(){
        vec4 a = modelViewMatrix * vec4(aA, 1.0), b = modelViewMatrix * vec4(aB, 1.0); vec3 dir = normalize(b.xyz - a.xyz + 1e-5); vec4 p = mix(a, b, position.y); float z = max(0.1, -p.z);
        float coeur = max(aC.x * 0.30, z * uPx * 0.95 * (0.45 + 0.55 * aC.x)), l = coeur * 14.0; vec3 cote = normalize(cross(dir, normalize(p.xyz)));      // jamais plus fin qu'un pixel ; le halo fait 14 fois le cœur
        p.xyz += cote * position.x * l + dir * (position.y * 2.0 - 1.0) * coeur * 0.6; vH = min(1.0, distance(a.xyz, b.xyz) / (l * 1.6)); vX = position.x; vS = aC.y * smoothstep(0.0, 0.10, aC.z + (aC.y < 0.9 ? 1.0 : 0.0)); vF = aC.z; vZ = z; vR = 1.0 / 14.0; gl_Position = projectionMatrix * p; }`,
    fragmentShader: `uniform float uK, uTete, uVoile; varying float vX, vS, vF, vZ, vR, vH;
      void main(){ if (vF > uTete) discard; float x = abs(vX), c = 1.0 - smoothstep(vR * 0.55, vR * 1.4, x), h = exp(-x * 5.2) * (1.0 - x);
        vec3 col = vec3(1.0, 0.97, 1.0) * c * 14.0 * vS + vec3(0.42, 0.50, 1.0) * h * 1.3 * vH * vS; gl_FragColor = vec4(col * uK * exp(-vZ * uVoile), 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`
  });
  const m = new THREE.Mesh(g, mat); m.name = '__eclair'; m.renderOrder = 3; m.frustumCulled = false; m.visible = false; m.raycast = () => {}; m.userData.isFx = true; m.userData.noRoof = true;
  const vp = new THREE.Vector2();
  m.onBeforeRender = (r, s, cam) => { mat.uniforms.uPx.value = cam.isPerspectiveCamera ? 2 * Math.tan(cam.fov * Math.PI / 360) / Math.max(1, r.getDrawingBufferSize(vp).y) : 0.001; };
  /** Pose un nouvel éclair : pied au point (x, y, z), haut en mètres. */
  m.userData.frappe = (x, y, z, haut, alea = Math.random) => {
    const S = traceEclair(alea, haut, haut * 0.35), n = Math.min(N, S.length);
    for (let i = 0; i < n; i++) { const s = S[i]; A.setXYZ(i, s[0], s[1], s[2]); B.setXYZ(i, s[3], s[4], s[5]); C.setXYZ(i, s[6], s[7], s[8]); }
    A.needsUpdate = B.needsUpdate = C.needsUpdate = true; g.instanceCount = n; m.position.set(x, y, z); m.updateMatrixWorld(true);
  };
  return m;
}
/** Lumière d'un éclair au cours du temps : le trait descend, puis deux à quatre décharges de plus en plus faibles. */
export function rythmeEclair(alea = Math.random) {
  const L = [[0.05, 1]]; let t = 0.05, f = 1; for (let i = 0, n = 1 + Math.floor(alea() * 3); i < n; i++) { t += 0.05 + alea() * 0.09; f *= 0.55 + alea() * 0.35; L.push([t, f]); }
  return s => { let v = s < 0.05 ? 0.10 : 0; for (const [t0, k] of L) if (s >= t0) v = Math.max(v, k * Math.exp(-(s - t0) * 15)); return v; };
}

// ---------------------------------------------------------------- Sous l'eau
/** Rayons du soleil découpés par les vagues, et particules qui flottent autour du plongeur. */
export function makePlongee() {
  const grp = new THREE.Group(); grp.name = '__plongee'; grp.visible = false; grp.userData.isFx = true;
  const u = { uT: { value: 0 }, uNiv: { value: 0 }, uL: { value: new THREE.Vector3(0, 1, 0) }, uCol: { value: new THREE.Color() }, uK: { value: 1 }, uOrig: { value: new THREE.Vector2() } };
  const rais = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, depthTest: false, fog: false, blending: THREE.AdditiveBlending, uniforms: u,
    vertexShader: 'varying vec3 vR; void main(){ vec3 v = vec3((position.x + projectionMatrix[2][0]) / projectionMatrix[0][0], (position.y + projectionMatrix[2][1]) / projectionMatrix[1][1], -1.0); vR = v * mat3(viewMatrix); gl_Position = vec4(position.xy, 0.0, 1.0); }',
    fragmentShader: `uniform float uT, uNiv, uK; uniform vec3 uL, uCol; uniform vec2 uOrig; varying vec3 vR; ${BRUIT}
      // Lumière qui passe à travers la surface au point p : de fines bandes claires qui bougent avec les vagues
      float trou(vec2 p) { vec2 w = vec2(phN(p * 0.23 + uT * 0.11), phN(p * 0.23 + vec2(5.0, -uT * 0.09))) - 0.5; vec2 q = p + w * 3.0; float a = abs(phN(q * 0.42 + uT * 0.16) - 0.5), b = abs(phN(q * 0.95 - uT * 0.21) - 0.5); return pow(1.0 - min(1.0, a * 3.4), 5.0) * 0.75 + pow(1.0 - min(1.0, b * 3.2), 6.0) * 0.45; }
      void main(){
        vec3 d = normalize(vR), r = normalize(vec3(uL.x * 0.75, sqrt(max(0.05, 1.0 - 0.5625 * (1.0 - uL.y * uL.y))), uL.z * 0.75));      // rayon plié par la surface
        float j = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715)))), s = 0.0;
        for (int i = 0; i < 22; i++) {
          float t = 1.2 + 30.0 * pow((float(i) + j) / 22.0, 1.6), y = cameraPosition.y + d.y * t; if (y > uNiv) break; vec3 p = cameraPosition + d * t; float prof = uNiv - y;
          s += trou(p.xz + uOrig + r.xz / r.y * prof) * exp(-prof * 0.075 - t * 0.060) * pow((float(i) + 0.5) / 22.0, 0.6) * smoothstep(0.0, 1.2, prof);
        }
        float mu = max(0.0, dot(d, r)); s *= (0.30 + 1.5 * pow(mu, 4.0)) / 22.0 * 5.5;
        gl_FragColor = vec4(uCol * vec3(0.45, 0.95, 1.0) * s * uK, 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`
  }));
  rais.frustumCulled = false; rais.renderOrder = 6; rais.raycast = () => {};
  const n = 700, pos = new Float32Array(n * 3); for (let i = 0; i < n * 3; i++) pos[i] = Math.random(); const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  const pts = new THREE.Points(g, new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, fog: false, uniforms: u,
    vertexShader: `uniform float uT, uNiv; varying float vA; void main(){ vec3 b = vec3(16.0, 9.0, 16.0), q = position * b + vec3(sin(uT * 0.21 + position.y * 40.0) * 0.5 + uT * 0.05, -uT * 0.035 + sin(uT * 0.3 + position.x * 50.0) * 0.12, cos(uT * 0.17 + position.x * 30.0) * 0.5);
      vec3 p = mod(q - cameraPosition + b * 0.5, b) - b * 0.5 + cameraPosition; vec4 v = viewMatrix * vec4(p, 1.0); float z = max(0.05, -v.z), s = 0.006 + 0.013 * fract(position.x * 91.7) * fract(position.z * 37.1); gl_Position = projectionMatrix * v;
      float px = s * projectionMatrix[1][1] / z * 540.0; gl_PointSize = clamp(px * 2.0, 1.6, 14.0); vA = min(1.0, px * 0.8) * smoothstep(0.25, 1.0, z) * (1.0 - smoothstep(5.0, 8.0, z)) * step(p.y, uNiv - 0.05); }`,
    fragmentShader: `uniform vec3 uCol; uniform float uK; varying float vA; void main(){ float r = length(gl_PointCoord - 0.5) * 2.0, a = (1.0 - smoothstep(0.25, 1.0, r)) * vA * 0.5; if (a < 0.004) discard; gl_FragColor = vec4(uCol * vec3(0.55, 0.85, 0.85) * 0.55, a);
      #include <tonemapping_fragment>
      #include <colorspace_fragment>
    }`
  }));
  pts.frustumCulled = false; pts.renderOrder = 5; pts.raycast = () => {}; grp.add(pts, rais); grp.userData.u = u; return grp;
}
