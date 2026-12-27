// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Haydar (MaxyEngine). Licence MIT : voir LICENCE-NATURE-MIT.txt
// Carte du ciel : tout le ciel (air, astres, nuages) vu d'un point, dans un cube d'images. La mer, les lacs et le sable
// mouillé y prennent leur reflet dans la direction exacte de chaque vague, plus ou moins flou selon les rides : ni bord
// d'écran, ni trou, ni grain. Une seule face est refaite à chaque image, et les nuages s'y affinent peu à peu.
import * as THREE from 'three';

const MOBILE = typeof navigator !== 'undefined' && /Android|iPhone|iPad|Mobile/i.test(navigator.userAgent);
export const COTE = MOBILE ? 192 : 512, COUCHE = 30;      // COUCHE : calque réservé aux objets du ciel qui se reflètent
const ORDRE = [2, 0, 4, 1, 5];      // haut, puis les quatre côtés (le bas ne sert pas)
const PLEIN = 'in vec3 position; void main(){ gl_Position = vec4(position.xy, 0.0, 1.0); }';

export const cielUniforms = () => ({ uCiel: { value: null }, uCielOn: { value: 0 } });
/** Couleur du ciel dans la direction R (monde) ; ect : étendue du reflet, en radians. */
export const GLSL_CIEL = /* glsl */`
uniform samplerCube uCiel; uniform float uCielOn;
// Eau lisse : lecture très adoucie (B-spline) dans la face du cube, pour que le bord des nuages reflétés ne montre aucun carreau
vec3 cielNet(vec3 R) {
  vec3 a = abs(R), n, u, v; float m;
  if (a.x >= a.y && a.x >= a.z) { m = a.x; n = vec3(sign(R.x), 0.0, 0.0); u = vec3(0.0, 0.0, 1.0); v = vec3(0.0, 1.0, 0.0); }
  else if (a.y >= a.z) { m = a.y; n = vec3(0.0, sign(R.y), 0.0); u = vec3(1.0, 0.0, 0.0); v = vec3(0.0, 0.0, 1.0); }
  else { m = a.z; n = vec3(0.0, 0.0, sign(R.z)); u = vec3(1.0, 0.0, 0.0); v = vec3(0.0, 1.0, 0.0); }
  vec2 tc = (vec2(dot(R, u), dot(R, v)) / m * 0.5 + 0.5) * ${COTE}.0 - 0.5, b = floor(tc), f = tc - b, f2 = f * f, f3 = f2 * f, o = 1.0 - f;
  vec2 w0 = o * o * o / 6.0, w1 = (3.0 * f3 - 6.0 * f2 + 4.0) / 6.0, w3 = f3 / 6.0, g0 = w0 + w1, g1 = 1.0 - g0, w2 = g1 - w3;
  vec2 h0 = (b - 0.5 + w1 / g0) / ${COTE / 2}.0 - 1.0, h1 = (b + 1.5 + w3 / g1) / ${COTE / 2}.0 - 1.0;
  return mix(mix(textureLod(uCiel, n + u * h1.x + v * h1.y, 0.0).rgb, textureLod(uCiel, n + u * h0.x + v * h1.y, 0.0).rgb, g0.x),
    mix(textureLod(uCiel, n + u * h1.x + v * h0.y, 0.0).rgb, textureLod(uCiel, n + u * h0.x + v * h0.y, 0.0).rgb, g0.x), g0.y);
}
vec3 cielVers(vec3 R, float ect) {
  float l = log2(max(1.0, ect * ${(COTE / (Math.PI / 2)).toFixed(1)}));
  if (l < 1.0) return mix(cielNet(R), textureLod(uCiel, R, 1.0).rgb, l);
  return textureLod(uCiel, R, min(l, ${MOBILE ? '5.0' : '6.0'})).rgb;
}`;

function creer() {
  const opt = { type: THREE.HalfFloatType, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, depthBuffer: false, generateMipmaps: false };
  const nuages = new THREE.WebGLCubeRenderTarget(COTE, opt), fini = new THREE.WebGLCubeRenderTarget(COTE, { ...opt, minFilter: THREE.LinearMipmapLinearFilter, generateMipmaps: true });
  const cams = new THREE.CubeCamera(0.5, 5000, fini); cams.coordinateSystem = THREE.WebGLCoordinateSystem; cams.updateCoordinateSystem();
  for (const c of cams.children) c.layers.set(COUCHE);
  const mat = new THREE.RawShaderMaterial({
    glslVersion: THREE.GLSL3, depthTest: false, depthWrite: false, transparent: true, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor, blendSrcAlpha: THREE.OneFactor, blendDstAlpha: THREE.OneMinusSrcAlphaFactor,
    uniforms: { uN: { value: nuages.texture }, uVue: { value: new THREE.Matrix4() }, uPj: { value: new THREE.Vector2() } }, vertexShader: PLEIN,
    fragmentShader: `precision highp float; uniform samplerCube uN; uniform mat4 uVue; uniform vec2 uPj; out vec4 o; void main(){ o = texture(uN, mat3(uVue) * vec3((gl_FragCoord.xy / ${COTE}.0 * 2.0 - 1.0) / uPj, -1.0)); }`
  });
  const quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), mat), sc = new THREE.Scene(); quad.frustumCulled = false; sc.add(quad);
  return { nuages, fini, cams, mat, sc, cle: '', n: 0, plein: 0 };
}
const _p = new THREE.Vector3(), _c = new THREE.Color(), camVide = new THREE.Camera();

/** À chaque image, si la scène a de l'eau : avance la carte. cle : ce qui, en changeant d'un coup, la fait refaire en entier. */
export function majCiel(world, renderer, camera, cle) {
  let C = world.cielCarte; if (!C) C = world.cielCarte = creer();
  const vol = world.vol && world.vol.visible ? world.vol : null, neuf = C.cle !== cle;
  if (!neuf && !vol && !world.nature) return C.fini.texture;      // dégradé fixe : rien à refaire
  camera.getWorldPosition(_p);
  if (neuf || (C.p && C.p.distanceToSquared(_p) > 250000)) { C.cle = cle; C.plein = 0; }
  C.p = (C.p || new THREE.Vector3()).copy(_p); C.cams.position.copy(_p); C.cams.updateMatrixWorld(true);
  const scene = world.scene, rt = renderer.getRenderTarget(), auto = renderer.autoClear, xr = renderer.xr.enabled, om = renderer.shadowMap.autoUpdate, al = renderer.getClearAlpha(); renderer.getClearColor(_c);
  renderer.autoClear = false; renderer.xr.enabled = false; renderer.shadowMap.autoUpdate = false; renderer.setClearColor(0x000000, 1);
  try {
    const faces = C.plein ? [ORDRE[C.n++ % 5]] : ORDRE;
    for (const f of faces) {
      const cam = C.cams.children[f], tours = C.plein ? 1 : 10;
      if (vol) for (let i = 0; i < tours; i++) vol.userData.versCube(renderer, cam, C.nuages, f, COTE, C.plein ? 0.16 : 1 / (i + 1));
      renderer.setRenderTarget(C.fini, f); renderer.clear();
      C.fini.texture.generateMipmaps = false; renderer.render(scene, cam);
      C.fini.texture.generateMipmaps = f === faces[faces.length - 1];
      if (vol) { C.mat.uniforms.uVue.value.copy(cam.matrixWorld); C.mat.uniforms.uPj.value.set(cam.projectionMatrix.elements[0], cam.projectionMatrix.elements[5]); }
      C.sc.children[0].visible = !!vol; renderer.render(C.sc, camVide);
    }
    C.plein = 1;
  } finally { C.fini.texture.generateMipmaps = true; renderer.autoClear = auto; renderer.xr.enabled = xr; renderer.shadowMap.autoUpdate = om; renderer.setClearColor(_c, al); renderer.setRenderTarget(rt); }
  return C.fini.texture;
}
