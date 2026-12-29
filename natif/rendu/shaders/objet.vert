#version 460
#extension GL_GOOGLE_include_directive : require
#include "commun.glsl"
layout(location = 0) in vec3 position;
layout(location = 1) in vec3 normale;
layout(location = 2) in vec2 uv;
layout(location = 0) out vec3 vMonde;
layout(location = 1) out vec3 vNormale;
layout(location = 2) flat out vec4 vCouleur;
layout(location = 3) flat out vec3 vRugoMetal;
layout(location = 4) out vec2 vUv;
layout(location = 5) flat out uint vNumero;
invariant gl_Position;      // la profondeur est dessinée d'abord, puis les surfaces : les deux doivent tomber juste au même endroit
void main() {
  Instance o = instances[visibles[gl_InstanceIndex]];
  vec4 p = vec4(position, 1.0);
  vMonde = vec3(dot(o.m0, p), dot(o.m1, p), dot(o.m2, p));
  // Cofacteurs : normale juste même si l'objet est étiré ou en miroir
  vec3 a = o.m0.xyz, b = o.m1.xyz, c = o.m2.xyz, bc = cross(b, c); float signe = dot(a, bc) < 0.0 ? -1.0 : 1.0;
  vNormale = signe * vec3(dot(bc, normale), dot(cross(c, a), normale), dot(cross(a, b), normale));
  vCouleur = vec4(unpackUnorm2x16(o.matiere.x), unpackUnorm2x16(o.matiere.y)); vRugoMetal = vec3(unpackUnorm2x16(o.matiere.z), signe); vUv = uv; vNumero = o.matiere.w;
  gl_Position = vue.vueProjection * vec4(vMonde, 1.0);
}
