#version 460
#extension GL_GOOGLE_include_directive : require
#include "commun.glsl"
layout(location = 0) in vec2 uv;
layout(location = 0) out vec4 sortie;
void main() {
  mat4 inv = inverse(vue.vueProjection);
  vec4 p = inv * vec4(uv * 2.0 - 1.0, 0.5, 1.0);
  vec3 d = normalize(p.xyz / p.w - vue.camera.xyz);
  sortie = vec4(d.y > 0.0 ? mix(vue.cielHorizon.rgb, vue.cielHaut.rgb, pow(d.y, 0.55)) : mix(vue.cielHorizon.rgb, vue.solCouleur.rgb, min(-d.y * 4.0, 1.0)), 1.0);
}
