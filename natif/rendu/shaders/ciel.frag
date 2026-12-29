#version 460
#extension GL_GOOGLE_include_directive : require
#include "commun.glsl"
#include "matieres.glsl"
layout(location = 0) in vec2 uv;
layout(location = 0) out vec4 sortie;
void main() {
  mat4 inv = inverse(vue.vueProjection);
  vec4 p = inv * vec4(uv * 2.0 - 1.0, 0.5, 1.0);
  sortie = vec4(ciel(normalize(p.xyz / p.w - vue.camera.xyz), vue.cielPhoto.z), 1.0);
}
