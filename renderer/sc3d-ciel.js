// Carte du ciel : tout le ciel (air, astres, nuages) vu d'un point, dans un cube d'images. La mer, les lacs et le sable
// mouillé y prennent leur reflet dans la direction exacte de chaque vague, plus ou moins flou selon les rides : ni bord
// d'écran, ni trou, ni grain. Une seule face est refaite à chaque image, et les nuages s'y affinent peu à peu.
import * as THREE from 'three';

const MOBILE = typeof navigator !== 'undefined' && /Android|iPhone|iPad|Mobile/i.test(navigator.userAgent);
export const COTE = MOBILE ? 192 : 384, COUCHE = 30;      // COUCHE : calque réservé aux objets du ciel qui se reflètent
const ORDRE = [2, 0, 4, 1, 5];      // haut, puis les quatre côtés (le bas ne sert pas)
const PLEIN = 'in vec3 position; void main(){ gl_Position = vec4(position.xy, 0.0, 1.0); }';

export const cielUniforms = () => ({ uCiel: { value: null }, uCielOn: { value: 0 } });
/** Couleur du ciel dans la direction R (monde) ; ect : étendue du reflet, en radians. */
export const GLSL_CIEL = /* glsl */`
uniform samplerCube uCiel; uniform float uCielOn;
vec3 cielVers(vec3 R, float ect) { return textureLod(uCiel, R, clamp(log2(max(1.0, ect * ${(COTE / (Math.PI / 2)).toFixed(1)})), 0.0, ${MOBILE ? '5.0' : '6.0'})).rgb; }`;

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
