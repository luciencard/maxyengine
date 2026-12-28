// Effets d'image : ce que la caméra ajoute une fois la scène dessinée (réglage de la scène : environment.post).
// Halo des zones lumineuses, ombres de contact, rayons du soleil, flou de profondeur, couleurs, coins sombres, grain,
// lumière dans l'air (le soleil découpé par les arbres, les fenêtres et les nuages), reflets dans les flaques, flou de mouvement,
// adaptation de l'œil, netteté, frange de l'objectif et bords lissés.
// Tout est éteint par défaut : une scène qui ne les demande pas est dessinée exactement comme avant, sans aucun coût.
import * as THREE from 'three';
import { CSH, GLSL_OMBRE } from './sc3d-nuages.js';
import { ROOF_GLSL, FLAQUE_GLSL, meteoUniforms, METEO_IMAGE } from './sc3d-weather.js';

export const defaultPost = () => ({ enabled: false, bloom: 0.45, bloomLimit: 1, ao: 0.8, aoRadius: 0.6, shafts: 0, dof: 0, dofDistance: 8, exposure: 1, contrast: 1, saturation: 1, temperature: 0, vignette: 0.15, grain: 0, air: 0, puddles: 0, motion: 0, adapt: 0, sharp: 0, fringe: 0, smooth: 0 });
/** Nom affiché dans les blocs → réglage, et ses limites. */
export const POST_NAMES = { halo: ['bloom', 0, 3], ombres: ['ao', 0, 2], air: ['air', 0, 3], flaques: ['puddles', 0, 1], mouvement: ['motion', 0, 2], adaptation: ['adapt', 0, 1], nettete: ['sharp', 0, 2], frange: ['fringe', 0, 2], lissage: ['smooth', 0, 1], rayons: ['shafts', 0, 3], flou: ['dof', 0, 3], distance: ['dofDistance', 0.1, 1000], exposition: ['exposure', 0, 8], contraste: ['contrast', 0.2, 2], couleurs: ['saturation', 0, 3], temperature: ['temperature', -1, 1], coins: ['vignette', 0, 1], grain: ['grain', 0, 1] };

const LEVELS = 6, VERT = 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }';
const DEPTH = /* glsl */`
  uniform sampler2D tDepth; uniform mat4 uInv; uniform vec2 uPlanes;
  float rawDepth(vec2 uv){ return texture2D(tDepth, uv).x; }
  float viewZ(float d){ return uPlanes.x * uPlanes.y / (uPlanes.y - d * (uPlanes.y - uPlanes.x)); }          // mètres devant la caméra
  vec3 viewPos(vec2 uv, float d){ vec4 p = uInv * vec4(uv * 2.0 - 1.0, d * 2.0 - 1.0, 1.0); return p.xyz / p.w; }
  float ign(vec2 p){ return fract(52.9829189 * fract(dot(p, vec2(0.06711056, 0.00583715)))); }`;

const pass = (frag, uniforms, more = {}) => new THREE.ShaderMaterial({ vertexShader: VERT, fragmentShader: frag, uniforms, depthTest: false, depthWrite: false, toneMapped: false, ...more });
const u = v => ({ value: v });
// Le disque du soleil dépasse ce qu'une image peut contenir : on le ramène à une valeur finie avant de le flouter.
const SAFE = 'vec3 safe(vec3 c){ return vec3(c.r < 600.0 ? max(c.r, 0.0) : 600.0, c.g < 600.0 ? max(c.g, 0.0) : 600.0, c.b < 600.0 ? max(c.b, 0.0) : 600.0); }';

export function imagePass(renderer) {
  const half = { type: THREE.HalfFloatType, depthBuffer: false, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter };
  const cam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1), quad = new THREE.Mesh(new THREE.BufferGeometry()), size = new THREE.Vector2(), sunAt = new THREE.Vector3(), px = new THREE.Vector2();
  quad.geometry.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 3, -1, 0, -1, 3, 0], 3)); quad.geometry.setAttribute('uv', new THREE.Float32BufferAttribute([0, 0, 2, 0, 0, 2], 2)); quad.frustumCulled = false;
  const inv = new THREE.Matrix4(), planes = new THREE.Vector2(), D = () => ({ tDepth: u(null), uInv: u(inv), uPlanes: u(planes) });
  let T = null;

  // ---------- Ombres de contact (la lumière entre mal dans les creux), en demi-taille ----------
  const aoMat = pass(/* glsl */`${DEPTH} varying vec2 vUv; uniform vec2 uPx; uniform float uRadius, uScale;
    void main(){
      float d = rawDepth(vUv); if (d >= 0.99999) { gl_FragColor = vec4(1.0, 1e4, 0.0, 1.0); return; }
      vec3 p = viewPos(vUv, d); float z = -p.z;
      // normale : du côté où la profondeur change le moins, pour ne pas mélanger deux objets
      vec2 ex = vec2(uPx.x, 0.0), ey = vec2(0.0, uPx.y);
      vec3 r = viewPos(vUv + ex, rawDepth(vUv + ex)) - p, l = p - viewPos(vUv - ex, rawDepth(vUv - ex)), t = viewPos(vUv + ey, rawDepth(vUv + ey)) - p, b = p - viewPos(vUv - ey, rawDepth(vUv - ey));
      vec3 n = normalize(cross(abs(r.z) < abs(l.z) ? r : l, abs(t.z) < abs(b.z) ? t : b));
      float rad = min(uRadius * uScale / z, 0.16), a0 = ign(gl_FragCoord.xy) * 6.2832, sum = 0.0;
      for (int i = 0; i < 14; i++) {
        float k = (float(i) + 0.5) / 14.0, a = a0 + float(i) * 2.399963; vec2 o = vec2(cos(a), sin(a) * uPx.y / uPx.x) * rad * k; vec2 q = vUv + o;
        vec3 v = viewPos(q, rawDepth(q)) - p; float vv = dot(v, v), vn = dot(v, n);
        float f = max(uRadius * uRadius - vv, 0.0) / (uRadius * uRadius);
        sum += f * f * max(vn - 0.012 - z * 0.0015, 0.0) / (sqrt(vv) + 0.02);
      }
      float ao = clamp(1.0 - sum / 14.0 * 3.4, 0.0, 1.0);
      gl_FragColor = vec4(mix(ao, 1.0, smoothstep(50.0, 110.0, z)), z, 0.0, 1.0);
    }`, { ...D(), uPx: u(px), uRadius: u(0.6), uScale: u(1) });
  const aoBlur = pass(/* glsl */`varying vec2 vUv; uniform sampler2D tMap; uniform vec2 uDir;
    void main(){ vec4 c = texture2D(tMap, vUv); float s = c.x, w = 1.0;
      for (int i = -4; i <= 4; i++) { if (i == 0) continue; vec4 t = texture2D(tMap, vUv + uDir * float(i)); float k = exp(-float(i * i) / 10.0) * max(0.0, 1.0 - abs(t.y - c.y) / (0.04 * c.y + 0.05)); s += t.x * k; w += k; }
      gl_FragColor = vec4(s / w, c.y, 0.0, 1.0); }`, { tMap: u(null), uDir: u(new THREE.Vector2()) });

  // ---------- Halo : l'image réduite plusieurs fois, puis rassemblée ----------
  const down = pass(/* glsl */`varying vec2 vUv; uniform sampler2D tMap; uniform vec2 uPx; uniform float uFirst, uLimit, uExpo; ${SAFE}
    vec3 s(vec2 o){ return safe(texture2D(tMap, vUv + o * uPx).rgb); }
    float lum(vec3 c){ return dot(c, vec3(0.2126, 0.7152, 0.0722)); }
    void main(){
      vec3 a = s(vec2(-1.0, -1.0)), b = s(vec2(1.0, -1.0)), c = s(vec2(-1.0, 1.0)), d = s(vec2(1.0, 1.0)), e = s(vec2(0.0)), f = s(vec2(-2.0, 0.0)), g = s(vec2(2.0, 0.0)), h = s(vec2(0.0, -2.0)), i = s(vec2(0.0, 2.0)); vec3 o;
      if (uFirst > 0.5) {      // un point très brillant isolé ne doit pas scintiller : il pèse moins
        float wa = 1.0 / (1.0 + lum(a)), wb = 1.0 / (1.0 + lum(b)), wc = 1.0 / (1.0 + lum(c)), wd = 1.0 / (1.0 + lum(d)), we = 1.0 / (1.0 + lum(e));
        o = (a * wa + b * wb + c * wc + d * wd + e * we) / (wa + wb + wc + wd + we);
        float L = lum(o) * uExpo, soft = clamp(L - uLimit * 0.5, 0.0, uLimit); soft = soft * soft / (2.0 * uLimit + 1e-4);
        o *= max(soft, L - uLimit) / max(L, 1e-4); o = min(o, vec3(40.0 / max(uExpo, 1e-3)));
      } else o = (a + b + c + d) * 0.155 + e * 0.14 + (f + g + h + i) * 0.06;
      gl_FragColor = vec4(o, 1.0); }`, { tMap: u(null), uPx: u(new THREE.Vector2()), uFirst: u(0), uLimit: u(1), uExpo: u(1) });
  const up = pass(/* glsl */`varying vec2 vUv; uniform sampler2D tMap; uniform vec2 uPx;
    void main(){ vec3 c = texture2D(tMap, vUv).rgb * 4.0;
      c += (texture2D(tMap, vUv + vec2(uPx.x, 0.0)).rgb + texture2D(tMap, vUv - vec2(uPx.x, 0.0)).rgb + texture2D(tMap, vUv + vec2(0.0, uPx.y)).rgb + texture2D(tMap, vUv - vec2(0.0, uPx.y)).rgb) * 2.0;
      c += texture2D(tMap, vUv + uPx).rgb + texture2D(tMap, vUv - uPx).rgb + texture2D(tMap, vUv + vec2(uPx.x, -uPx.y)).rgb + texture2D(tMap, vUv + vec2(-uPx.x, uPx.y)).rgb;
      gl_FragColor = vec4(c / 16.0, 1.0); }`, { tMap: u(null), uPx: u(new THREE.Vector2()) }, { blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor, blendEquation: THREE.AddEquation, transparent: true });

  // ---------- Rayons du soleil : le ciel visible autour du soleil déborde derrière les objets ----------
  const rays = pass(/* glsl */`${DEPTH} varying vec2 vUv; uniform sampler2D tMap; uniform vec2 uSun; uniform float uAspect, uExpo; ${SAFE}
    void main(){ vec2 st = (uSun - vUv) / 40.0, q = vUv + st * ign(gl_FragCoord.xy); vec3 s = vec3(0.0); float w = 1.0;
      for (int i = 0; i < 40; i++) { vec2 c = clamp(q, 0.001, 0.999); vec2 e = (c - uSun) * vec2(uAspect, 1.0); float sky = step(0.99999, rawDepth(c)) * exp(-dot(e, e) * 14.0); s += min(max(safe(texture2D(tMap, c).rgb) * uExpo - 0.35, vec3(0.0)), vec3(2.0)) * sky * w; w *= 0.965; q += st; }
      gl_FragColor = vec4(s / 40.0 / uExpo * 0.45, 1.0); }`, { ...D(), tMap: u(null), uSun: u(new THREE.Vector2()), uAspect: u(1), uExpo: u(1) });

  // ---------- Flou de profondeur : net à la distance choisie, flou devant et derrière ----------
  const COC = /* glsl */`uniform float uFocus, uDof; float coc(float z){ return clamp(abs(z - uFocus) / max(z, 0.05) * uDof, 0.0, 1.0) * 0.011; }`;
  const blur = pass(/* glsl */`${DEPTH} ${COC} varying vec2 vUv; uniform sampler2D tMap; uniform float uAspect, uExpo; ${SAFE}
    void main(){ float z = viewZ(rawDepth(vUv)), me = coc(z), a0 = ign(gl_FragCoord.xy) * 6.2832; vec3 s = min(safe(texture2D(tMap, vUv).rgb), vec3(30.0 / uExpo)); float w = 1.0, big = me;
      for (int i = 1; i < 40; i++) { float r = sqrt(float(i) / 40.0) * 0.011, a = a0 + float(i) * 2.399963; vec2 q = vUv + vec2(cos(a) / uAspect, sin(a)) * r;
        float qz = viewZ(rawDepth(q)), qc = coc(qz); if (qz > z) qc = min(qc, me * 1.5);      // ce qui est derrière ne déborde pas sur ce qui est net devant
        float k = smoothstep(r - 0.0015, r + 0.0015, qc); s += min(safe(texture2D(tMap, q).rgb), vec3(30.0 / uExpo)) * k; w += k; big = max(big, qc * k); }
      gl_FragColor = vec4(s / w, big / 0.011); }`, { ...D(), tMap: u(null), uFocus: u(8), uDof: u(0), uAspect: u(1), uExpo: u(1) });

  // ---------- Lumière dans l'air : le soleil éclaire la poussière et l'humidité, sauf là où quelque chose fait de l'ombre ----------
  const airMat = pass(/* glsl */`#include <packing>
    ${DEPTH} ${GLSL_OMBRE} varying vec2 vUv; uniform mat4 uMonde, uShM; uniform sampler2D uSh; uniform float uShOn, uCasc; uniform vec3 uS, uOeil;
    float ombre(vec3 w){
      if (uShOn < 0.5) return 1.0; vec4 c = uShM * vec4(w, 1.0); vec3 q = c.xyz / c.w; if (q.x < 0.0 || q.x > 1.0 || q.y < 0.0 || q.y > 1.0 || q.z > 1.0) return 1.0;
      if (uCasc > 0.5) { vec2 a = abs(q.xy - 0.5); if (max(a.x, a.y) < 0.1245) { q.xy = (q.xy - 0.5) * 4.0 + 0.5; q.x *= 0.5; } else q.x = q.x * 0.5 + 0.5; }
      vec2 e = abs(q.xy - 0.5); return mix(step(q.z - 0.0006, unpackRGBAToDepth(textureLod(uSh, q.xy, 0.0))), 1.0, smoothstep(0.47, 0.5, uCasc > 0.5 ? 0.0 : max(e.x, e.y)));
    }
    void main(){
      float d = rawDepth(vUv), z = d >= 0.99999 ? 1e4 : viewZ(d); vec3 v = viewPos(vUv, min(d, 0.99999)); float L = d >= 0.99999 ? 5000.0 : min(length(v), 5000.0); vec3 r = normalize(mat3(uMonde) * v);
      float j = ign(gl_FragCoord.xy), s = 0.0, tot = 1e-4, a = min(L, 70.0);
      for (int i = 0; i < 28; i++) { float k = (float(i) + j) / 28.0, t = a * pow(k, 1.35), dt = a * 1.35 * pow(k, 0.35) / 28.0; vec3 w = uOeil + r * t; float q = exp(-t / 34.0) * dt / 34.0; tot += q; s += ombre(w) * q * mix(1.0, ombreNuage(w), 0.8); }
      s *= 2.6 * mix(1.0, 0.07, smoothstep(0.35, 1.0, s / tot)) * (d >= 0.99999 ? 0.4 : 1.0);      // en plein air le ciel contient déjà cette lumière : on garde surtout les rayons découpés par l'ombre
      if (L > 70.0) for (int i = 0; i < 14; i++) { float k = (float(i) + j) / 14.0, t = 70.0 + (L - 70.0) * k * k; vec3 w = uOeil + r * t; float o = ombreNuage(w); s += (o * o - 0.14) * exp(-t / 2600.0) * (L - 70.0) * 2.0 * k / 14.0 / 2600.0 * 0.36 * smoothstep(uCsBase, uCsBase * 0.7, w.y); }
      float m = dot(r, uS); gl_FragColor = vec4(max(0.0, s) * (0.020 + 0.075 * 0.64 / pow(1.36 - 1.2 * m, 1.5)), z, 0.0, 1.0);
    }`, { ...D(), ...CSH, uMonde: u(new THREE.Matrix4()), uShM: u(new THREE.Matrix4()), uSh: u(null), uShOn: u(0), uCasc: u(0), uS: u(new THREE.Vector3()), uOeil: u(new THREE.Vector3()) });

  // ---------- Reflets dans les flaques : ce que la caméra voit au-dessus du sol mouillé s'y retrouve à l'envers ----------
  const flaq = pass(/* glsl */`${DEPTH} varying vec2 vUv; uniform sampler2D tMap; uniform mat4 uMonde, uProj; uniform vec3 uOeil; uniform vec2 uPx; ${ROOF_GLSL} ${FLAQUE_GLSL} ${SAFE}
    void main(){
      gl_FragColor = vec4(0.0); float d = rawDepth(vUv); if (d >= 0.99999 || uMeteo.x < 0.02) return; vec3 p = viewPos(vUv, d); float z = -p.z; if (z > 90.0) return;
      vec2 ex = vec2(uPx.x, 0.0), ey = vec2(0.0, uPx.y); vec3 r = viewPos(vUv + ex, rawDepth(vUv + ex)) - p, l = p - viewPos(vUv - ex, rawDepth(vUv - ex)), t = viewPos(vUv + ey, rawDepth(vUv + ey)) - p, b = p - viewPos(vUv - ey, rawDepth(vUv - ey));
      vec3 n = normalize(mat3(uMonde) * cross(abs(r.z) < abs(l.z) ? r : l, abs(t.z) < abs(b.z) ? t : b)); float plat = smoothstep(0.955, 0.992, n.y); if (plat <= 0.0) return;
      vec3 w = (uMonde * vec4(p, 1.0)).xyz; float o = mxOpen(w + vec3(0.0, 0.12, 0.0), 0.5) * mxHorsEau(w);
      float pu = smoothstep(0.50, 0.62, mxF2(w.xz * 0.31 + 7.7) * 0.72 + mxF2(w.xz * 1.9) * 0.24 + uMeteo.x * 0.12) * plat * smoothstep(0.35, 1.0, uMeteo.x) * o; if (pu < 0.01) return;
      vec3 V = normalize(w - uOeil), R = vec3(V.x, -V.y, V.z); vec3 Rv = R * mat3(uMonde); float F = 0.025 + 0.975 * pow(1.0 - max(0.0, -V.y), 5.0), j = ign(gl_FragCoord.xy), pas = 0.10 + z * 0.012, tt = pas * (0.4 + j); vec2 hit = vec2(-1.0);
      for (int i = 0; i < 34; i++) {
        vec3 q = p + Rv * tt; if (q.z > -0.05) break; vec4 c = uProj * vec4(q, 1.0); vec2 s = c.xy / c.w * 0.5 + 0.5; if (s.x < 0.0 || s.x > 1.0 || s.y < 0.0 || s.y > 1.0) break;
        float e = -q.z - viewZ(rawDepth(s)); if (e > 0.0 && e < pas * 1.8 + 0.25) { float lo = tt - pas, hi = tt; for (int k = 0; k < 5; k++) { float m = (lo + hi) * 0.5; vec3 g = p + Rv * m; vec4 h = uProj * vec4(g, 1.0); vec2 f = h.xy / h.w * 0.5 + 0.5; if (-g.z > viewZ(rawDepth(f))) { hi = m; s = f; } else lo = m; } hit = s; break; }
        tt += pas; pas *= 1.13;
      }
      if (hit.x < 0.0) return; vec2 bo = min(hit, 1.0 - hit); gl_FragColor = vec4(min(safe(texture2D(tMap, hit).rgb), vec3(40.0)), pu * F * smoothstep(0.0, 0.08, min(bo.x, bo.y)) * (1.0 - smoothstep(60.0, 90.0, z)));
    }`, { ...D(), ...meteoUniforms(), uMeteo: u(METEO_IMAGE), tMap: u(null), uMonde: u(new THREE.Matrix4()), uProj: u(new THREE.Matrix4()), uOeil: u(new THREE.Vector3()), uPx: u(px) });

  // ---------- Adaptation de l'œil : lumière moyenne de l'image, qui change en douceur ----------
  const moyenne = pass('varying vec2 vUv; uniform sampler2D tMap; void main(){ float s = 0.0, w = 0.0; for (int y = 0; y < 4; y++) for (int x = 0; x < 4; x++) { vec3 c = min(texture2D(tMap, vUv + (vec2(x, y) - 1.5) / 128.0).rgb, vec3(60.0)); s += log(max(dot(c, vec3(0.2126, 0.7152, 0.0722)), 1e-4)); } vec2 e = vUv - 0.5; w = 1.0 - 0.7 * smoothstep(0.1, 0.6, length(e)); gl_FragColor = vec4(s / 16.0 * w, w, 0.0, 1.0); }', { tMap: u(null) });
  const oeil = pass('varying vec2 vUv; uniform sampler2D tMap, tAvant; uniform float uPart; void main(){ vec4 m = textureLod(tMap, vec2(0.5), 5.0); float v = m.x / max(m.y, 1e-3), a = texture2D(tAvant, vec2(0.5)).x; gl_FragColor = vec4(mix(a, v, uPart), 0.0, 0.0, 1.0); }', { tMap: u(null), tAvant: u(null), uPart: u(1) });

  // ---------- Bords lissés : les marches d'escalier restantes, surtout devant une lumière forte ----------
  const lisse = pass(/* glsl */`varying vec2 vUv; uniform sampler2D tMap; uniform vec2 uPx; uniform float uK;
    float l(vec2 o){ return dot(texture2D(tMap, vUv + o * uPx).rgb, vec3(0.299, 0.587, 0.114)); }
    void main(){
      vec4 c = texture2D(tMap, vUv); float m = dot(c.rgb, vec3(0.299, 0.587, 0.114)), n = l(vec2(0.0, 1.0)), s = l(vec2(0.0, -1.0)), e = l(vec2(1.0, 0.0)), w = l(vec2(-1.0, 0.0)), hi = max(m, max(max(n, s), max(e, w))), lo = min(m, min(min(n, s), min(e, w))), k = hi - lo;
      gl_FragColor = c; if (k < max(0.045, hi * 0.11)) return;
      float ne = l(vec2(1.0)), sw = l(vec2(-1.0)), nw = l(vec2(-1.0, 1.0)), se = l(vec2(1.0, -1.0));
      bool hz = abs(nw + sw - 2.0 * w) + 2.0 * abs(n + s - 2.0 * m) + abs(ne + se - 2.0 * e) >= abs(nw + ne - 2.0 * n) + 2.0 * abs(w + e - 2.0 * m) + abs(sw + se - 2.0 * s);      // bord couché ou debout
      float a = hz ? s : w, b = hz ? n : e, ga = abs(a - m), gb = abs(b - m), sg = ga >= gb ? -1.0 : 1.0, mid = 0.5 * (m + (ga >= gb ? a : b)), g = max(ga, gb) * 0.25; vec2 nr = (hz ? vec2(0.0, uPx.y) : vec2(uPx.x, 0.0)) * sg, st = hz ? vec2(uPx.x, 0.0) : vec2(0.0, uPx.y), q = vUv + nr * 0.5;
      float d1 = 0.0, d2 = 0.0, v1 = 0.0, v2 = 0.0; bool f1 = false, f2 = false;
      for (int i = 1; i < 12; i++) { float h = float(i) * (i > 5 ? 1.6 : 1.0); if (!f1) { d1 = h; v1 = dot(texture2D(tMap, q - st * h).rgb, vec3(0.299, 0.587, 0.114)) - mid; f1 = abs(v1) >= g; } if (!f2) { d2 = h; v2 = dot(texture2D(tMap, q + st * h).rgb, vec3(0.299, 0.587, 0.114)) - mid; f2 = abs(v2) >= g; } if (f1 && f2) break; }
      float pr = d1 < d2 ? v1 : v2, of = (pr < 0.0) == (m - mid < 0.0) ? 0.0 : 0.5 - min(d1, d2) / (d1 + d2), su = clamp(abs((2.0 * (n + s + e + w) + ne + nw + se + sw) / 12.0 - m) / k, 0.0, 1.0); su = su * su * (3.0 - 2.0 * su); su = su * su * 0.6;
      gl_FragColor = mix(c, texture2D(tMap, vUv + nr * max(of, su)), uK);
    }`, { tMap: u(null), uPx: u(px), uK: u(1) });

  // ---------- Image finale ----------
  const last = pass(/* glsl */`${DEPTH} varying vec2 vUv; uniform sampler2D tAir, tFlaq, tOeil; uniform float uAir, uFlaq, uAdapt, uSharp, uFrange, uMouv; uniform vec3 uAirC; uniform mat4 uVers, uVersR; uniform vec2 uPx; uniform sampler2D tMap, tAo, tBloom, tRays, tBlur; uniform vec2 uAoPx, uRes; uniform float uAo, uBloom, uRays, uDof, uExposure, uContrast, uSat, uTemp, uVig, uGrain, uTime, uBase; uniform vec3 uRayTint; uniform vec4 uFlare; ${SAFE}
    float dotGlow(vec2 p, vec2 c, float r){ vec2 d = (p - c) * vec2(uRes.x / uRes.y, 1.0); float k = max(0.0, 1.0 - length(d) / r); return k * k * (0.35 + 0.65 * k); }
    float lum(vec3 c){ return dot(c, vec3(0.2126, 0.7152, 0.0722)); }
    void main(){
      vec3 c = safe(texture2D(tMap, vUv).rgb);
      if (uFrange > 0.0) { vec2 e = (vUv - 0.5) * dot(vUv - 0.5, vUv - 0.5) * uFrange * 0.022; c.r = safe(texture2D(tMap, vUv - e).rgb).r; c.b = safe(texture2D(tMap, vUv + e).rgb).b; }
      if (uSharp > 0.0) {      // netteté sans liseré : jamais plus clair ni plus sombre que les voisins
        vec3 n = safe(texture2D(tMap, vUv + vec2(0.0, uPx.y)).rgb), s = safe(texture2D(tMap, vUv - vec2(0.0, uPx.y)).rgb), e = safe(texture2D(tMap, vUv + vec2(uPx.x, 0.0)).rgb), w = safe(texture2D(tMap, vUv - vec2(uPx.x, 0.0)).rgb), hi = max(c, max(max(n, s), max(e, w))), lo = min(c, min(min(n, s), min(e, w)));
        c = clamp(c + (c - (n + s + e + w) * 0.25) * uSharp * 0.8, lo * 0.94, hi * 1.06);
      }
      if (uMouv > 0.0) {      // l'image d'avant, retrouvée par la profondeur ; ce qui est tout près de la caméra (mains, volant, voiture suivie) reste net
        float d = rawDepth(vUv), z = viewZ(d); vec4 q = vec4(vUv * 2.0 - 1.0, d * 2.0 - 1.0, 1.0), a = uVers * q, b = uVersR * vec4(q.xy, 0.0, 1.0); vec2 va = vUv - (a.xy / a.w * 0.5 + 0.5), vb = vUv - (b.xy / b.w * 0.5 + 0.5), v = mix(vb * smoothstep(0.5, 2.5, z), va, smoothstep(9.0, 26.0, z)) * uMouv; float l = length(v); v *= min(1.0, 0.045 / max(l, 1e-5));
        if (l > 0.0006) { float j = ign(gl_FragCoord.xy) - 0.5; vec3 s = min(c, vec3(24.0 / uBase)); float w = 1.0; for (int i = 0; i < 12; i++) { vec2 g = vUv + v * ((float(i) + 0.5 + j) / 12.0 - 0.5); float k = smoothstep(0.3, 0.75, viewZ(rawDepth(g)) / max(z, 0.01)); s += min(safe(texture2D(tMap, g).rgb), vec3(24.0 / uBase)) * k; w += k; } c = s / w; }
      }
      if (uFlaq > 0.0) { vec4 f = texture2D(tFlaq, vUv); c = mix(c, f.rgb, clamp(f.a * uFlaq, 0.0, 0.96)); }
      if (uDof > 0.0) { vec4 b = texture2D(tBlur, vUv); c = mix(c, b.rgb, smoothstep(0.06, 0.35, b.a)); }
      if (uAo > 0.0) { float a = pow(clamp(texture2D(tAo, vUv).x, 0.0, 1.0), uAo); a = mix(a, 1.0, 0.65 * smoothstep(0.7, 2.5, lum(c) * uBase)); c *= a; }
      if (uBloom > 0.0) c += texture2D(tBloom, vUv).rgb * uBloom * 0.22;
      if (uAir > 0.0) {      // image réduite remise à la bonne taille sans déborder des contours
        vec2 ts = vec2(textureSize(tAir, 0)), g = vUv * ts - 0.5, f = fract(g); g = (floor(g) + 0.5) / ts; float z = rawDepth(vUv) >= 0.99999 ? 1e4 : viewZ(rawDepth(vUv)), so = 0.0, w = 0.0;
        for (int i = 0; i < 4; i++) { vec2 o = vec2(i & 1, i >> 1), b = mix(1.0 - f, f, o); vec2 a = texture2D(tAir, g + o / ts).xy; float k = (b.x * b.y + 0.02) / (0.02 + abs(a.y - z) / max(z, 0.1)); so += a.x * k; w += k; }
        c += so / w * uAirC * uAir; }
      if (uRays > 0.0) c += texture2D(tRays, vUv).rgb * uRayTint * uRays;
      if (uFlare.z > 0.0) {      // reflets d'objectif : seulement la part du soleil que rien ne cache
        float seen = 0.0; for (int i = 0; i < 12; i++) { float a = float(i) * 2.399963, r = 0.011 * sqrt(float(i) / 12.0); seen += step(0.99999, texture2D(tDepth, clamp(uFlare.xy + vec2(cos(a) * uRes.y / uRes.x, sin(a)) * r, 0.001, 0.999)).x); }
        vec2 q = uFlare.xy - 0.5; c += vec3(1.0, 0.86, 0.6) * (dotGlow(vUv, 0.5 - q * 0.2, 0.083) + 0.8 * dotGlow(vUv, 0.5 - q * 0.7, 0.046)) * uFlare.z * seen / 12.0 / uFlare.w;
      }
      if (uAdapt > 0.0) c *= pow(clamp(0.17 / max(exp(texture2D(tOeil, vec2(0.5)).x) * uBase, 1e-3), 0.30, 2.6), uAdapt * 0.75);
      c *= uExposure; c *= vec3(1.0 + uTemp * 0.22, 1.0 + uTemp * 0.02, 1.0 - uTemp * 0.22);
      gl_FragColor = vec4(c, 1.0);
      #include <tonemapping_fragment>
      #include <colorspace_fragment>
      vec3 o = gl_FragColor.rgb; o = max(mix(vec3(lum(o)), o, uSat), vec3(0.0)); o = clamp((o - 0.5) * uContrast + 0.5, 0.0, 1.0);
      vec2 e = (vUv - 0.5) * vec2(mix(1.0, uRes.x / uRes.y, 0.5), 1.0); o *= 1.0 - uVig * smoothstep(0.25, 0.95, length(e) * 1.25);
      float g = fract(sin(dot(gl_FragCoord.xy + uTime, vec2(12.9898, 78.233))) * 43758.5453) - 0.5; o += g * (uGrain * 0.16 * (1.0 - 0.5 * lum(o)) + 1.0 / 255.0);      // au moins un pas de couleur : pas de bandes dans le ciel
      gl_FragColor = vec4(o, 1.0);
    }`, { tMap: u(null), tAo: u(null), tBloom: u(null), tRays: u(null), tBlur: u(null), uAoPx: u(new THREE.Vector2()), uRes: u(size), uAo: u(0), uBloom: u(0), uRays: u(0), uDof: u(0), uExposure: u(1), uContrast: u(1), uSat: u(1), uTemp: u(0), uVig: u(0), uGrain: u(0), uTime: u(0), uBase: u(1), uRayTint: u(new THREE.Color()), ...D(), uFlare: u(new THREE.Vector4()), tAir: u(null), tFlaq: u(null), tOeil: u(null), uAir: u(0), uFlaq: u(0), uAdapt: u(0), uSharp: u(0), uFrange: u(0), uMouv: u(0), uAirC: u(new THREE.Color()), uVers: u(new THREE.Matrix4()), uVersR: u(new THREE.Matrix4()), uPx: u(px) }, { toneMapped: true });

  function targets(w, h) {
    if (T && T.w === w && T.h === h) return; free();
    const rt = (k, o = half) => new THREE.WebGLRenderTarget(Math.max(1, Math.round(w / k)), Math.max(1, Math.round(h / k)), o);
    const main = rt(1, { type: THREE.HalfFloatType, samples: 4, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter }); main.depthTexture = new THREE.DepthTexture(w, h, THREE.UnsignedIntType);
    const lazy = {}, get = (n, k) => lazy[n] || (lazy[n] = rt(k));
    T = { w, h, main, get, lazy };
  }
  function free() { if (!T) return; T.main.depthTexture.dispose(); T.main.dispose(); for (const t of Object.values(T.lazy)) t.dispose(); if (T.oeil) for (const k of ['m', 'a', 'b']) T.oeil[k].dispose(); T = null; }
  function run(mat, to) { quad.material = mat; renderer.setRenderTarget(to); renderer.render(quad, cam); }

  const avant = { vp: new THREE.Matrix4(), rot: new THREE.Matrix4(), pos: new THREE.Vector3(), dir: new THREE.Vector3(), t: 0, ok: false }, vpR = new THREE.Matrix4(), vp = new THREE.Matrix4(), pc = new THREE.Vector3(), dc = new THREE.Vector3(); let vu = 0;
  return {
    /** Dessine la scène puis les effets demandés. sun : direction vers le soleil (Vector3) ou null ; tint : sa couleur. */
    render(scene, camera, post, sun, tint, flare, lampe = null) {
      const P = { ...defaultPost(), ...post }, out = renderer.getRenderTarget(), auto = renderer.autoClear, info = renderer.info.autoReset, shadows = renderer.shadowMap.autoUpdate, expo = renderer.toneMappingExposure;
      renderer.getDrawingBufferSize(size); targets(size.x, size.y); const { main, get } = T, ratio = size.x / size.y;
      try {
        renderer.setRenderTarget(main); renderer.clear(); renderer.render(scene, camera);
        renderer.autoClear = false; renderer.info.autoReset = false; renderer.shadowMap.autoUpdate = false;
        inv.copy(camera.projectionMatrixInverse); planes.set(camera.near, camera.far); px.set(1 / size.x, 1 / size.y);
        const L = last.uniforms, persp = !!camera.isPerspectiveCamera, base = expo * P.exposure;
        for (const m of [aoMat, rays, blur]) m.uniforms.tDepth.value = main.depthTexture;
        L.uAo.value = persp ? P.ao : 0;
        if (L.uAo.value > 0) {
          const a = get('ao', 2), b = get('ao2', 2); aoMat.uniforms.uRadius.value = P.aoRadius; aoMat.uniforms.uScale.value = camera.projectionMatrix.elements[0] / 2; run(aoMat, a);
          aoBlur.uniforms.tMap.value = a.texture; aoBlur.uniforms.uDir.value.set(1 / a.width, 0); run(aoBlur, b); aoBlur.uniforms.tMap.value = b.texture; aoBlur.uniforms.uDir.value.set(0, 1 / a.height); run(aoBlur, a); L.tAo.value = a.texture;
        }
        // Lumière dans l'air
        L.uAir.value = persp && sun && lampe && lampe.visible !== false ? P.air : 0;
        if (L.uAir.value > 0) {
          const a = get('air', 3), b = get('air2', 3), A = airMat.uniforms, sh = lampe.shadow, ok = !!(lampe.castShadow && sh && sh.map && shadows !== undefined); A.tDepth.value = main.depthTexture; A.uMonde.value.copy(camera.matrixWorld); A.uOeil.value.setFromMatrixPosition(camera.matrixWorld); A.uS.value.copy(sun);
          A.uShOn.value = ok ? 1 : 0; A.uSh.value = ok ? sh.map.texture : null; if (ok) A.uShM.value.copy(sh.matrix); A.uCasc.value = sh && sh.userData_cascades ? 1 : 0; run(airMat, a);
          aoBlur.uniforms.tMap.value = a.texture; aoBlur.uniforms.uDir.value.set(1 / a.width, 0); run(aoBlur, b); aoBlur.uniforms.tMap.value = b.texture; aoBlur.uniforms.uDir.value.set(0, 1 / a.height); run(aoBlur, a); L.tAir.value = a.texture; L.uAirC.value.copy(lampe.color).multiplyScalar(lampe.intensity);
        }
        // Reflets dans les flaques
        L.uFlaq.value = persp && P.puddles > 0 && flaq.uniforms.uMeteo.value.x > 0.02 ? P.puddles : 0;
        if (L.uFlaq.value > 0) { const a = get('flaques', 1.5), F = flaq.uniforms; F.tDepth.value = main.depthTexture; F.tMap.value = main.texture; F.uMonde.value.copy(camera.matrixWorld); F.uProj.value.copy(camera.projectionMatrix); F.uOeil.value.setFromMatrixPosition(camera.matrixWorld); run(flaq, a); L.tFlaq.value = a.texture; }
        // Adaptation de l'œil
        const now = performance.now(), dt = Math.min(0.25, Math.max(0.001, (now - vu) / 1000)); L.uAdapt.value = P.adapt;
        if (P.adapt > 0) {
          const o = T.oeil || (T.oeil = { m: new THREE.WebGLRenderTarget(32, 32, { ...half, minFilter: THREE.LinearMipmapLinearFilter, generateMipmaps: true }), a: new THREE.WebGLRenderTarget(1, 1, half), b: new THREE.WebGLRenderTarget(1, 1, half), neuf: true });
          moyenne.uniforms.tMap.value = main.texture; run(moyenne, o.m); oeil.uniforms.tMap.value = o.m.texture; oeil.uniforms.tAvant.value = o.a.texture; oeil.uniforms.uPart.value = o.neuf ? 1 : 1 - Math.exp(-dt * 1.8); run(oeil, o.b); const t = o.a; o.a = o.b; o.b = t; o.neuf = false; L.tOeil.value = o.a.texture;
        }
        // Flou de mouvement : où était ce point à l'image d'avant ?
        vp.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse); vpR.extractRotation(camera.matrixWorldInverse).premultiply(camera.projectionMatrix); pc.setFromMatrixPosition(camera.matrixWorld); camera.getWorldDirection(dc);
        const suite = avant.ok && now - avant.t < 200 && pc.distanceToSquared(avant.pos) < 100 && dc.dot(avant.dir) > 0.82; L.uMouv.value = persp && suite ? P.motion * 0.6 * Math.min(1.5, (1 / 60) / dt) : 0;
        if (L.uMouv.value > 0) { L.uVers.value.copy(vp).invert().premultiply(avant.vp); L.uVersR.value.copy(vpR).invert().premultiply(avant.rot); }
        avant.vp.copy(vp); avant.rot.copy(vpR); avant.pos.copy(pc); avant.dir.copy(dc); avant.t = vu = now; avant.ok = true; L.uSharp.value = P.sharp; L.uFrange.value = P.fringe;
        L.uDof.value = persp ? P.dof : 0;
        if (L.uDof.value > 0) { const b = get('flou', 2); Object.assign(blur.uniforms.tMap, { value: main.texture }); blur.uniforms.uFocus.value = P.dofDistance; blur.uniforms.uDof.value = P.dof; blur.uniforms.uAspect.value = ratio; blur.uniforms.uExpo.value = base; run(blur, b); L.tBlur.value = b.texture; }
        L.uBloom.value = P.bloom;
        if (P.bloom > 0) {
          let src = main, w = size.x, h = size.y; const chain = []; down.uniforms.uLimit.value = Math.max(0.01, P.bloomLimit); down.uniforms.uExpo.value = base;
          for (let i = 0; i < LEVELS; i++) { const t = get('halo' + i, 2 << i); down.uniforms.tMap.value = src.texture; down.uniforms.uPx.value.set(1 / w, 1 / h); down.uniforms.uFirst.value = i ? 0 : 1; run(down, t); chain.push(t); src = t; w = t.width; h = t.height; }
          for (let i = LEVELS - 1; i > 0; i--) { up.uniforms.tMap.value = chain[i].texture; up.uniforms.uPx.value.set(1 / chain[i].width, 1 / chain[i].height); run(up, chain[i - 1]); }
          L.tBloom.value = chain[0].texture;
        }
        L.uRays.value = 0; L.uFlare.value.set(0, 0, 0, 1); L.tDepth.value = main.depthTexture;
        if ((P.shafts > 0 || flare) && sun && persp) {
          sunAt.copy(sun).transformDirection(camera.matrixWorldInverse); const front = -sunAt.z;
          if (front > 0.05) {
            sunAt.multiplyScalar(camera.near * 4).applyMatrix4(camera.projectionMatrix); const x = sunAt.x * 0.5 + 0.5, y = sunAt.y * 0.5 + 0.5, off = Math.max(0, Math.abs(sunAt.x) - 1, Math.abs(sunAt.y) - 1), k = Math.max(0, 1 - off / 0.6);
            if (flare && !off) L.uFlare.value.set(x, y, 0.75, base);
            if (k > 0 && P.shafts > 0) { const t = get('rayons', 4); rays.uniforms.tMap.value = main.texture; rays.uniforms.uSun.value.set(x, y); rays.uniforms.uAspect.value = ratio; rays.uniforms.uExpo.value = base; run(rays, t); L.tRays.value = t.texture; L.uRays.value = P.shafts * k; if (tint) L.uRayTint.value.copy(tint); else L.uRayTint.value.set(1, 1, 1); }
          }
        }
        L.tMap.value = main.texture; L.uBase.value = base; L.uExposure.value = P.exposure; L.uContrast.value = P.contrast; L.uSat.value = P.saturation; L.uTemp.value = P.temperature; L.uVig.value = P.vignette; L.uGrain.value = P.grain; L.uTime.value = (performance.now() * 0.06 | 0) % 997;
        if (P.smooth > 0 && !out) { const f = get('fin', 1); f.isXRRenderTarget = true; f.texture.colorSpace = THREE.SRGBColorSpace;      // three.js n'y met les couleurs finales qu'à cette condition
          run(last, f); lisse.uniforms.tMap.value = f.texture; lisse.uniforms.uK.value = Math.min(1, P.smooth); run(lisse, out); } else run(last, out);
      } finally { renderer.setRenderTarget(out); renderer.autoClear = auto; renderer.info.autoReset = info; renderer.shadowMap.autoUpdate = shadows; }
    },
    dispose() { free(); for (const m of [aoMat, aoBlur, down, up, rays, blur, airMat, flaq, moyenne, oeil, lisse, last]) m.dispose(); quad.geometry.dispose(); }
  };
}

const passes = new WeakMap(), dir = new THREE.Vector3(), pa = new THREE.Vector3();
/** Dessine le monde : avec les effets d'image si la scène les demande, sinon directement. */
export function drawWorld(renderer, world, camera) {
  const post = world.env && world.env.post; let p = passes.get(renderer);
  if (world.skyRoot) { camera.getWorldPosition(world.skyRoot.position); world.skyRoot.updateMatrixWorld(true); }   // le ciel suit la caméra même au chargement, en pause et quand la caméra saute
  const on = !!(post && post.enabled && !renderer.xr.isPresenting); if (world.sky && world.sky.material.uniforms.uHdr) world.sky.material.uniforms.uHdr.value = on && renderer.toneMapping === THREE.ACESFilmicToneMapping ? renderer.toneMappingExposure : 0;
  if (!on) { if (p) { p.dispose(); passes.delete(renderer); } renderer.render(world.scene, camera); return; }
  if (!p) passes.set(renderer, p = imagePass(renderer));
  const s = world.sun && world.sun.intensity > 0.05 ? dir.copy(world.sun.position).sub(world.sun.target ? pa.copy(world.sun.target.position) : pa.set(0, 0, 0)).normalize() : null;
  // Le reflet d'objectif de three.js relit l'écran : impossible pendant les effets, l'image finale le dessine elle-même
  const anchor = world.flareAnchor, shown = !!(anchor && anchor.visible && anchor.parent && anchor.parent.visible && world.flare.visible); if (shown) world.flare.visible = false;
  try { p.render(world.scene, camera, post, s && s.y > -0.05 ? s : null, world.sun && world.sun.color, shown, world.sun); } finally { if (shown) world.flare.visible = true; }
}
/** Change un effet pendant le jeu (nom français ou nom du réglage). Renvoie false si le nom est inconnu. */
export function setImageEffect(world, name, value) {
  const key = String(name).trim().toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, ''), def = POST_NAMES[key] || Object.values(POST_NAMES).find(d => d[0].toLowerCase() === key); if (!def || !world) return false;
  const v = +value; if (!Number.isFinite(v)) return false;
  world.env.post = { ...defaultPost(), ...(world.env.post || { bloom: 0, ao: 0, vignette: 0 }), [def[0]]: Math.min(def[2], Math.max(def[1], v)), enabled: true }; return true;
}
