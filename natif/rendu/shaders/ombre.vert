#version 460
#extension GL_GOOGLE_include_directive : require
#include "commun.glsl"
layout(location = 0) in vec3 position;
void main() {
  Instance o = instances[visibles[gl_InstanceIndex]];
  vec4 p = vec4(position, 1.0);
  gl_Position = vue.lumiereProjection * vec4(dot(o.m0, p), dot(o.m1, p), dot(o.m2, p), 1.0);
}
