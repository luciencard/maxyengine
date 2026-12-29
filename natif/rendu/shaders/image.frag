#version 460
layout(set = 0, binding = 4) uniform sampler2D lumiere;
layout(location = 0) in vec2 uv;
layout(location = 0) out vec4 sortie;
vec3 aces(vec3 x) { return clamp((x * (2.51 * x + 0.03)) / (x * (2.43 * x + 0.59) + 0.14), 0.0, 1.0); }
void main() {
  vec3 c = aces(texelFetch(lumiere, ivec2(gl_FragCoord.xy), 0).rgb);
  c = mix(c * 12.92, 1.055 * pow(c, vec3(1.0 / 2.4)) - 0.055, step(0.0031308, c));      // sRGB
  c += (fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715)))) - 0.5) / 255.0;   // évite les bandes
  sortie = vec4(c, 1.0);
}
