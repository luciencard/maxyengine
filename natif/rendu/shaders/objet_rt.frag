#version 460
#extension GL_GOOGLE_include_directive : require
#include "commun.glsl"
#include "rayons.glsl"
// Lumière directe avec une ombre par rayon (pas de carte d'ombre), et ce qu'il faut garder pour la lumière indirecte.
layout(location = 0) in vec3 vMonde;
layout(location = 1) in vec3 vNormale;
layout(location = 2) flat in vec4 vMatiere;
layout(location = 3) flat in float vMetal;
layout(location = 0) out vec4 sLumiere;
layout(location = 1) out vec4 sPosition;
layout(location = 2) out vec4 sNormale;
layout(location = 3) out vec4 sMatiere;
void main() {
  vec3 n = normalize(vNormale), v = normalize(vue.camera.xyz - vMonde), l = -vue.soleilDirection.xyz, h = normalize(v + l);
  float nl = max(dot(n, l), 0.0), nv = max(dot(n, v), 1e-4), nh = max(dot(n, h), 0.0), vh = max(dot(v, h), 0.0), a = max(vMatiere.a * vMatiere.a, 0.002), a2 = a * a;
  vec3 f0 = mix(vec3(0.04), vMatiere.rgb, vMetal), diffus = vMatiere.rgb * (1.0 - vMetal);
  float d = nh * nh * (a2 - 1.0) + 1.0, D = a2 / (PI * d * d), V = 0.5 / (nl * sqrt(nv * nv * (1.0 - a2) + a2) + nv * sqrt(nl * nl * (1.0 - a2) + a2) + 1e-5);
  vec3 F = f0 + (1.0 - f0) * pow(1.0 - vh, 5.0);
  sLumiere = vec4(nl > 0.0 ? (diffus / PI * (1.0 - F) + D * V * F) * soleil(vMonde, n) : vec3(0.0), 1.0);
  sPosition = vec4(vMonde, 1.0); sNormale = vec4(n, vMatiere.a); sMatiere = vec4(sqrt(vMatiere.rgb), vMetal);
}
