// Images et réglages des étapes de lumière indirecte. « avant » = l'image précédente.
layout(set = 0, binding = 9, rgba32f) uniform image2D iPosition;        // normale lisse, normale avec relief et occlusion (0 = pas d'objet)
layout(set = 0, binding = 10, rgba32f) uniform image2D iPositionAvant;
layout(set = 0, binding = 11, rgba16f) uniform image2D iNormale;        // normale lisse, normale avec relief
layout(set = 0, binding = 12, rgba16f) uniform image2D iNormaleAvant;
layout(set = 0, binding = 13, rgba8) uniform image2D iMatiere;          // couleur (racine carrée), métal
layout(set = 0, binding = 14, rgba32f) uniform image2D iIndirect;       // irradiance indirecte cumulée, nombre d'images (32 bits pour tout ce qui se cumule : en 16 bits, les arrondis assombrissent l'image peu à peu)
layout(set = 0, binding = 15, rgba32f) uniform image2D iIndirectAvant;
layout(set = 0, binding = 16, rg32f) uniform image2D iMoments;          // moyenne et moyenne des carrés de la luminance
layout(set = 0, binding = 17, rg32f) uniform image2D iMomentsAvant;
layout(set = 0, binding = 18, rgba16f) uniform image2D iFiltre0;        // rgb, variance
layout(set = 0, binding = 19, rgba16f) uniform image2D iFiltre1;
layout(set = 0, binding = 20, rgba32f) uniform image2D iReflet;         // rgb, nombre d'images cumulées
layout(set = 0, binding = 23, rgba32f) uniform image2D iRefletAvant;
layout(set = 0, binding = 24, rgba32f) uniform image2D iFinal;          // image lissée, nombre d'images cumulées
layout(set = 0, binding = 25) uniform sampler2D finalAvant;
layout(set = 0, binding = 21, rgba16f) uniform image2D iLumiere;
layout(set = 0, binding = 26, rg32ui) uniform uimage2D iGuide;         // pour le filtre, en 8 octets au lieu de 24 : normale lisse, profondeur (0 = pas d'objet)
// avant, ici : vue-projection des deux images, sans le décalage qui lisse les bords
layout(push_constant) uniform Reglages { mat4 avant, ici; uint image; int pas, etape, memoire, bouge; } r;
#include "paquets.glsl"
vec3 lisseEn(ivec2 c) { return deoct(imageLoad(iNormale, c).xy); }
float lum(vec3 c) { return dot(c, vec3(0.2126, 0.7152, 0.0722)); }
/// Où ce point du monde était-il à l'image précédente ? w = 0 s'il n'y était pas visible.
ivec3 retrouve(vec3 p, vec3 n, float tolerance) {
  vec4 q = r.avant * vec4(p, 1.0); if (q.w <= 0.0) return ivec3(0); ivec2 t = imageSize(iPosition); vec2 uv = q.xy / q.w * 0.5 + 0.5; if (any(lessThan(uv, vec2(0.0))) || any(greaterThanEqual(uv, vec2(1.0)))) return ivec3(0);
  ivec2 c = ivec2(uv * vec2(t)); vec4 a = imageLoad(iPositionAvant, c); return a.w > 0.0 && abs(dot(a.xyz - p, n)) < tolerance && dot(a.xyz - p, a.xyz - p) < tolerance * tolerance * 100.0 && dot(deoct(imageLoad(iNormaleAvant, c).xy), n) > 0.9 ? ivec3(c, 1) : ivec3(0);
}
