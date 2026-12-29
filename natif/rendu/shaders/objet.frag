#version 460
#extension GL_GOOGLE_include_directive : require
#include "commun.glsl"
#include "matieres.glsl"
#include "surface.glsl"
layout(set = 0, binding = 3) uniform sampler2DShadow ombre;
layout(location = 0) out vec4 sortie;

float ombreSoleil(vec3 p, vec3 n, float nl) {
  p += n * vue.soleilDirection.w * (0.6 + 1.2 * (1.0 - nl));              // décalage le long de la normale, selon la taille du texel
  vec4 q = vue.lumiereProjection * vec4(p, 1.0);
  vec2 uv = q.xy * 0.5 + 0.5;
  if (any(lessThan(uv, vec2(0.0))) || any(greaterThan(uv, vec2(1.0))) || q.z > 1.0) return 1.0;
  vec2 t = 1.0 / vec2(textureSize(ombre, 0));
  float s = 0.0;
  for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) s += texture(ombre, vec3(uv + vec2(x, y) * t, q.z - 0.0004));
  return s / 9.0;
}
void main() {
  Surface s = surface(); if (s.nue) { sortie = vec4(s.couleur, 1.0); return; }
  vec3 v = normalize(vue.camera.xyz - vMonde), l = -vue.soleilDirection.xyz, f0 = mix(vec3(0.04), s.couleur, s.metal), diffus = s.couleur * (1.0 - s.metal); float nl = max(dot(s.n, l), 0.0), nv = max(dot(s.n, v), 1e-4);
  vec3 direct = s.emission; if (nl > 0.0) direct += brdf(s.n, v, l, s.couleur, s.rugosite, s.metal) * vue.soleilCouleur.rgb * nl * ombreSoleil(vMonde, s.lisse, nl);
  for (uint i = 0u; i < vue.nombres.x; i++) { vec4 q; vec3 e = lampe(i, vMonde, s.n, q); if (e.r + e.g + e.b > 0.0) direct += brdf(s.n, v, q.xyz, s.couleur, s.rugosite, s.metal) * e; }      // sans ombre dans l'éclairage simple
  float flou = vue.cielPhoto.x > 0.0 ? float(textureQueryLevels(photo)) - 3.0 : 0.0;
  vec3 ambiant = diffus * (vue.cielPhoto.x > 0.0 ? ciel(s.n, flou) : mix(vue.solCouleur.rgb, mix(vue.cielHorizon.rgb, vue.cielHaut.rgb, 0.5), s.n.y * 0.5 + 0.5));
  vec3 Fa = f0 + (max(vec3(1.0 - s.rugosite), f0) - f0) * pow(1.0 - nv, 5.0);
  ambiant += Fa * ciel(reflect(-v, s.n), flou * sqrt(s.rugosite)) * (1.0 - 0.5 * s.rugosite);
  sortie = vec4(direct + ambiant * s.occlusion, 1.0);
}
