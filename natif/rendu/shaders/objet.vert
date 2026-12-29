#version 460
#extension GL_GOOGLE_include_directive : require
#include "commun.glsl"
layout(location = 0) in vec3 position;
layout(location = 1) in vec3 normale;
layout(location = 0) out vec3 vMonde;
layout(location = 1) out vec3 vNormale;
layout(location = 2) flat out vec4 vMatiere;       // rgb, rugosité
layout(location = 3) flat out float vMetal;
void main() {
  Instance o = instances[visibles[gl_InstanceIndex]];
  vec4 p = vec4(position, 1.0);
  vMonde = vec3(dot(o.m0, p), dot(o.m1, p), dot(o.m2, p));
  // Cofacteurs : normale juste même si l'objet est étiré
  vec3 a = o.m0.xyz, b = o.m1.xyz, c = o.m2.xyz;
  vNormale = vec3(dot(cross(b, c), normale), dot(cross(c, a), normale), dot(cross(a, b), normale));
  vec2 rm = unpackUnorm2x16(floatBitsToUint(o.matiere.w));
  vMatiere = vec4(o.matiere.rgb, rm.x); vMetal = rm.y;
  gl_Position = vue.vueProjection * vec4(vMonde, 1.0);
}
