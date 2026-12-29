// Partagé par les shaders qui lancent des rayons. À inclure après commun.glsl et matieres.glsl.
#extension GL_EXT_ray_query : require
layout(set = 0, binding = 5) uniform accelerationStructureEXT monde;
layout(set = 0, binding = 6, std430) readonly buffer Sommets { float sommets[]; };          // 8 nombres par sommet : position, normale, uv
layout(set = 0, binding = 7, std430) readonly buffer Indices { uint indices[]; };
layout(set = 0, binding = 8, std430) readonly buffer Maillages { uvec4 maillages[]; };      // premier indice, sommet de base

vec3 decale(vec3 p, vec3 n) { return p + n * (0.0005 + 0.0002 * length(p - vue.camera.xyz)); }
uvec3 coins(uint maillage, uint triangle) { uvec4 m = maillages[maillage]; uint t = m.x + 3u * triangle; return (uvec3(indices[t], indices[t + 1u], indices[t + 2u]) + m.y) * 8u; }
vec3 lis3(uint s) { return vec3(sommets[s], sommets[s + 1u], sommets[s + 2u]); }
vec2 lisUv(uint s) { return vec2(sommets[s + 6u], sommets[s + 7u]); }
/// Feuilles et grillages : le rayon traverse là où l'image est transparente.
bool plein(uint objet, uint maillage, uint triangle, vec2 b) {
  uvec4 q = instances[objet].matiere; Matiere m = matieres[q.w]; if (m.cartes.x < 0) return true; uvec3 s = coins(maillage, triangle);
  vec2 uv = lisUv(s.x) * (1.0 - b.x - b.y) + lisUv(s.y) * b.x + lisUv(s.z) * b.y; return textureLod(CARTE(m.cartes.x), uvMatiere(m, uv), 1.0).a * unpackUnorm2x16(q.y).y >= m.seuil;
}
#define AVANCE(q) while (rayQueryProceedEXT(q)) if (rayQueryGetIntersectionTypeEXT(q, false) == gl_RayQueryCandidateIntersectionTriangleEXT && plein(rayQueryGetIntersectionInstanceCustomIndexEXT(q, false), rayQueryGetIntersectionInstanceShaderBindingTableRecordOffsetEXT(q, false), rayQueryGetIntersectionPrimitiveIndexEXT(q, false), rayQueryGetIntersectionBarycentricsEXT(q, false))) rayQueryConfirmIntersectionEXT(q)
bool cache(vec3 p, vec3 d, float loin) {
  rayQueryEXT q; rayQueryInitializeEXT(q, monde, gl_RayFlagsTerminateOnFirstHitEXT, 0xff, p, 0.0, d, loin);
  AVANCE(q); return rayQueryGetIntersectionTypeEXT(q, true) != gl_RayQueryCommittedIntersectionNoneEXT;
}
struct Impact { bool touche; vec3 position, normale, couleur, emission; float metal; };
/// ouverture : largeur du cône, en mètres par mètre parcouru. Elle choisit la finesse des images lues.
Impact lance(vec3 p, vec3 d, float ouverture) {
  Impact i; i.touche = false; rayQueryEXT q; rayQueryInitializeEXT(q, monde, gl_RayFlagsNoneEXT, 0xff, p, 0.0, d, 10000.0); AVANCE(q);
  if (rayQueryGetIntersectionTypeEXT(q, true) == gl_RayQueryCommittedIntersectionNoneEXT) return i;
  i.touche = true; Instance o = instances[rayQueryGetIntersectionInstanceCustomIndexEXT(q, true)]; uvec3 s = coins(rayQueryGetIntersectionInstanceShaderBindingTableRecordOffsetEXT(q, true), rayQueryGetIntersectionPrimitiveIndexEXT(q, true));
  vec2 b = rayQueryGetIntersectionBarycentricsEXT(q, true); vec3 poids = vec3(1.0 - b.x - b.y, b), n = lis3(s.x + 3u) * poids.x + lis3(s.y + 3u) * poids.y + lis3(s.z + 3u) * poids.z; float t = rayQueryGetIntersectionTEXT(q, true);
  vec3 a = o.m0.xyz, e = o.m1.xyz, c = o.m2.xyz; n = normalize(vec3(dot(cross(e, c), n), dot(cross(c, a), n), dot(cross(a, e), n)));
  i.normale = dot(n, d) > 0.0 ? -n : n; i.position = p + d * t; i.couleur = vec3(unpackUnorm2x16(o.matiere.x), unpackUnorm2x16(o.matiere.y).x); i.metal = unpackUnorm2x16(o.matiere.z).y; i.emission = vec3(0.0);
  if (o.matiere.w != 0u) {
    Matiere m = matieres[o.matiere.w]; vec2 u0 = uvMatiere(m, lisUv(s.x)), u1 = uvMatiere(m, lisUv(s.y)), u2 = uvMatiere(m, lisUv(s.z)), uv = u0 * poids.x + u1 * poids.y + u2 * poids.z, du = u1 - u0, dv = u2 - u0;
    vec3 x = lis3(s.y) - lis3(s.x), y = lis3(s.z) - lis3(s.x); x = vec3(dot(a, x), dot(e, x), dot(c, x)); y = vec3(dot(a, y), dot(e, y), dot(c, y));
    float finesse = 0.5 * log2(max(abs(du.x * dv.y - du.y * dv.x), 1e-12) / max(length(cross(x, y)), 1e-12)) + log2(max(ouverture * t, 1e-5)); i.emission = m.emission.rgb;
    if (m.cartes.x >= 0) i.couleur *= textureLod(CARTE(m.cartes.x), uv, finesse + log2(float(textureSize(CARTE(m.cartes.x), 0).x))).rgb;
    if (m.cartes2.y >= 0) i.emission *= textureLod(CARTE(m.cartes2.y), uv, finesse + log2(float(textureSize(CARTE(m.cartes2.y), 0).x))).rgb;
    if ((m.options & 4u) != 0u) { i.emission += i.couleur; i.couleur = vec3(0.0); }
  }
  return i;
}
/// Lumière du soleil reçue en un point (irradiance), zéro s'il est caché.
vec3 soleil(vec3 p, vec3 n) { float nl = dot(n, -vue.soleilDirection.xyz); return nl <= 0.0 || cache(decale(p, n), -vue.soleilDirection.xyz, 10000.0) ? vec3(0.0) : vue.soleilCouleur.rgb * nl; }
vec3 lampeVue(uint i, vec3 p, vec3 n, vec3 lisse, out vec4 l) { vec3 e = lampe(i, p, n, l); return e.r + e.g + e.b <= 0.0 || (lampeOmbre(i) && cache(decale(p, lisse), l.xyz, l.w - 0.01)) ? vec3(0.0) : e; }
