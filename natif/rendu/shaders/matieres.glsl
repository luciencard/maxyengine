// Matières, images et ciel. À inclure après commun.glsl.
#extension GL_EXT_nonuniform_qualifier : require
struct Matiere { ivec4 cartes; ivec2 cartes2; uint options; float seuil; vec4 emission, uv, decalage; };      // cartes : couleur, relief, rugosité, métal ; occlusion, émission (-1 = aucune)
struct Lampe { vec4 position, couleur, direction; };           // portée ; 0 point, 1 projecteur, 2 directionnelle (+ 4 : fait des ombres) ; cosinus du bord
layout(set = 0, binding = 22, std430) readonly buffer Lampes { Lampe lampes[]; };
layout(set = 1, binding = 0, std430) readonly buffer Matieres { Matiere matieres[]; };
layout(set = 1, binding = 1) uniform sampler2D photo;
layout(set = 1, binding = 2) uniform sampler2D cartes[];
const float PI = 3.14159265;
#define CARTE(n) cartes[nonuniformEXT(n)]

vec3 ciel(vec3 d, float flou) {
  if (vue.cielPhoto.x > 0.0) return vue.cielPhoto.x * textureLod(photo, vec2((atan(d.z, d.x) + vue.cielPhoto.y) / (2.0 * PI) + 0.5, 0.5 - asin(clamp(d.y, -1.0, 1.0)) / PI), flou).rgb;
  return d.y > 0.0 ? mix(vue.cielHorizon.rgb, vue.cielHaut.rgb, pow(d.y, 0.55)) : mix(vue.cielHorizon.rgb, vue.solCouleur.rgb, min(-d.y * 4.0, 1.0));
}
vec2 uvMatiere(Matiere m, vec2 uv) { return vec2(dot(m.uv.xy, uv), dot(m.uv.zw, uv)) + m.decalage.xy; }
/// Lumière renvoyée vers v par une surface éclairée depuis l, pour une irradiance de 1.
vec3 brdf(vec3 n, vec3 v, vec3 l, vec3 couleur, float rugosite, float metal) {
  vec3 h = normalize(v + l); float nl = max(dot(n, l), 0.0), nv = max(dot(n, v), 1e-4), nh = max(dot(n, h), 0.0), vh = max(dot(v, h), 0.0), a = max(rugosite * rugosite, 0.002), a2 = a * a;
  vec3 f0 = mix(vec3(0.04), couleur, metal), F = f0 + (1.0 - f0) * pow(1.0 - vh, 5.0);
  float d = nh * nh * (a2 - 1.0) + 1.0, D = a2 / (PI * d * d), V = 0.5 / (nl * sqrt(nv * nv * (1.0 - a2) + a2) + nv * sqrt(nl * nl * (1.0 - a2) + a2) + 1e-5);
  return couleur * (1.0 - metal) / PI * (1.0 - F) + D * V * F;
}
/// Direction et irradiance (hors ombre) d'une lumière locale, mêmes règles que three.js. l.w = distance.
vec3 lampe(uint i, vec3 p, vec3 n, out vec4 l) {
  Lampe k = lampes[i]; uint genre = uint(k.couleur.w) & 3u; if (genre == 2u) { l = vec4(-k.direction.xyz, 10000.0); return k.couleur.rgb * max(dot(n, l.xyz), 0.0); }
  vec3 e = k.position.xyz - p; float d2 = dot(e, e), d = sqrt(d2); l = vec4(e / max(d, 1e-4), d); float bord = 1.0 - pow(d / k.position.w, 4.0), force = d > k.position.w ? 0.0 : bord * bord / max(d2, 0.01);
  if (genre == 1u) force *= smoothstep(k.direction.w, mix(k.direction.w, 1.0, 0.635), dot(-l.xyz, k.direction.xyz));
  return k.couleur.rgb * force * max(dot(n, l.xyz), 0.0);
}
bool lampeOmbre(uint i) { return (uint(lampes[i].couleur.w) & 4u) != 0u; }
