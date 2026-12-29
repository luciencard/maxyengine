#version 460
#extension GL_GOOGLE_include_directive : require
#include "commun.glsl"
layout(location = 0) in vec3 position;
layout(location = 2) in vec2 uv;
layout(location = 0) out vec2 vUv;
layout(location = 1) flat out uint vNumero;
layout(location = 2) flat out float vAlpha;
void main() {
  Instance o = instances[visibles[gl_InstanceIndex]]; vec4 p = vec4(position, 1.0); vUv = uv; vNumero = o.matiere.w; vAlpha = unpackUnorm2x16(o.matiere.y).y;
  gl_Position = vue.lumiereProjection * vec4(dot(o.m0, p), dot(o.m1, p), dot(o.m2, p), 1.0);
}
