#version 460
#extension GL_GOOGLE_include_directive : require
#include "commun.glsl"
layout(set = 0, binding = 3) uniform sampler2DShadow ombre;
layout(location = 0) in vec3 vMonde;
layout(location = 1) in vec3 vNormale;
layout(location = 2) flat in vec4 vMatiere;
layout(location = 3) flat in float vMetal;
layout(location = 0) out vec4 sortie;
const float PI = 3.14159265;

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
vec3 ciel(vec3 d) { return d.y > 0.0 ? mix(vue.cielHorizon.rgb, vue.cielHaut.rgb, pow(d.y, 0.55)) : mix(vue.cielHorizon.rgb, vue.solCouleur.rgb, min(-d.y * 4.0, 1.0)); }

void main() {
  vec3 n = normalize(vNormale), v = normalize(vue.camera.xyz - vMonde), l = -vue.soleilDirection.xyz, h = normalize(v + l);
  float nl = max(dot(n, l), 0.0), nv = max(dot(n, v), 1e-4), nh = max(dot(n, h), 0.0), vh = max(dot(v, h), 0.0);
  float a = max(vMatiere.a * vMatiere.a, 0.002), a2 = a * a;
  vec3 f0 = mix(vec3(0.04), vMatiere.rgb, vMetal), diffus = vMatiere.rgb * (1.0 - vMetal);
  float d = nh * nh * (a2 - 1.0) + 1.0, D = a2 / (PI * d * d);
  float V = 0.5 / (nl * sqrt(nv * nv * (1.0 - a2) + a2) + nv * sqrt(nl * nl * (1.0 - a2) + a2) + 1e-5);
  vec3 F = f0 + (1.0 - f0) * pow(1.0 - vh, 5.0);
  vec3 direct = (diffus / PI * (1.0 - F) + D * V * F) * vue.soleilCouleur.rgb * nl;
  if (nl > 0.0) direct *= ombreSoleil(vMonde, n, nl);
  vec3 ambiant = diffus * mix(vue.solCouleur.rgb, mix(vue.cielHorizon.rgb, vue.cielHaut.rgb, 0.5), n.y * 0.5 + 0.5);
  vec3 Fa = f0 + (max(vec3(1.0 - vMatiere.a), f0) - f0) * pow(1.0 - nv, 5.0);
  ambiant += Fa * ciel(reflect(-v, n)) * (1.0 - 0.5 * vMatiere.a);
  sortie = vec4(direct + ambiant, 1.0);
}
