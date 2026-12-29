// Images et réglages des étapes de lumière indirecte. « avant » = l'image précédente.
layout(set = 0, binding = 9, rgba32f) uniform image2D iPosition;        // xyz, w = 1 s'il y a un objet
layout(set = 0, binding = 10, rgba32f) uniform image2D iPositionAvant;
layout(set = 0, binding = 11, rgba16f) uniform image2D iNormale;        // xyz, rugosité
layout(set = 0, binding = 12, rgba16f) uniform image2D iNormaleAvant;
layout(set = 0, binding = 13, rgba8) uniform image2D iMatiere;          // couleur (racine carrée), métal
layout(set = 0, binding = 14, rgba32f) uniform image2D iIndirect;       // irradiance indirecte cumulée, nombre d'images (32 bits : en 16 bits, les arrondis assombrissent l'image peu à peu)
layout(set = 0, binding = 15, rgba32f) uniform image2D iIndirectAvant;
layout(set = 0, binding = 16, rg32f) uniform image2D iMoments;          // moyenne et moyenne des carrés de la luminance
layout(set = 0, binding = 17, rg32f) uniform image2D iMomentsAvant;
layout(set = 0, binding = 18, rgba16f) uniform image2D iFiltre0;        // rgb, variance
layout(set = 0, binding = 19, rgba16f) uniform image2D iFiltre1;
layout(set = 0, binding = 20, rgba16f) uniform image2D iReflet;
layout(set = 0, binding = 21, rgba16f) uniform image2D iLumiere;
layout(push_constant) uniform Reglages { mat4 avant; uint image; int pas, etape, memoire; } r;
float lum(vec3 c) { return dot(c, vec3(0.2126, 0.7152, 0.0722)); }
/// Où ce point du monde était-il à l'image précédente ? w = 0 s'il n'y était pas visible.
ivec3 retrouve(vec3 p, vec3 n, float tolerance) {
  vec4 q = r.avant * vec4(p, 1.0); if (q.w <= 0.0) return ivec3(0); ivec2 t = imageSize(iPosition); vec2 uv = q.xy / q.w * 0.5 + 0.5; if (any(lessThan(uv, vec2(0.0))) || any(greaterThanEqual(uv, vec2(1.0)))) return ivec3(0);
  ivec2 c = ivec2(uv * vec2(t)); vec4 a = imageLoad(iPositionAvant, c); return a.w > 0.0 && abs(dot(a.xyz - p, n)) < tolerance && dot(a.xyz - p, a.xyz - p) < tolerance * tolerance * 100.0 && dot(imageLoad(iNormaleAvant, c).xyz, n) > 0.9 ? ivec3(c, 1) : ivec3(0);
}
