// Partagé par les shaders qui lancent des rayons. À inclure après commun.glsl.
#extension GL_EXT_ray_query : require
layout(set = 0, binding = 5) uniform accelerationStructureEXT monde;
layout(set = 0, binding = 6, std430) readonly buffer Sommets { float sommets[]; };          // 6 nombres par sommet : position, normale
layout(set = 0, binding = 7, std430) readonly buffer Indices { uint indices[]; };
layout(set = 0, binding = 8, std430) readonly buffer Maillages { uvec4 maillages[]; };      // premier indice, sommet de base
const float PI = 3.14159265;

vec3 ciel(vec3 d) { return d.y > 0.0 ? mix(vue.cielHorizon.rgb, vue.cielHaut.rgb, pow(d.y, 0.55)) : mix(vue.cielHorizon.rgb, vue.solCouleur.rgb, min(-d.y * 4.0, 1.0)); }
vec3 decale(vec3 p, vec3 n) { return p + n * (0.0005 + 0.0002 * length(p - vue.camera.xyz)); }
bool cache(vec3 p, vec3 d, float loin) {
  rayQueryEXT q; rayQueryInitializeEXT(q, monde, gl_RayFlagsTerminateOnFirstHitEXT | gl_RayFlagsOpaqueEXT, 0xff, p, 0.0, d, loin);
  while (rayQueryProceedEXT(q)) {} return rayQueryGetIntersectionTypeEXT(q, true) != gl_RayQueryCommittedIntersectionNoneEXT;
}
struct Impact { bool touche; vec3 position, normale, couleur; float metal; };
Impact lance(vec3 p, vec3 d) {
  Impact i; i.touche = false; rayQueryEXT q; rayQueryInitializeEXT(q, monde, gl_RayFlagsOpaqueEXT, 0xff, p, 0.0, d, 10000.0); while (rayQueryProceedEXT(q)) {}
  if (rayQueryGetIntersectionTypeEXT(q, true) == gl_RayQueryCommittedIntersectionNoneEXT) return i;
  i.touche = true; Instance o = instances[rayQueryGetIntersectionInstanceCustomIndexEXT(q, true)]; uvec4 m = maillages[rayQueryGetIntersectionInstanceShaderBindingTableRecordOffsetEXT(q, true)];
  uint t = m.x + 3 * rayQueryGetIntersectionPrimitiveIndexEXT(q, true); vec2 b = rayQueryGetIntersectionBarycentricsEXT(q, true); vec3 poids = vec3(1.0 - b.x - b.y, b), n = vec3(0.0);
  for (int k = 0; k < 3; k++) { uint s = (indices[t + k] + m.y) * 6 + 3; n += poids[k] * vec3(sommets[s], sommets[s + 1], sommets[s + 2]); }
  vec3 a = o.m0.xyz, e = o.m1.xyz, c = o.m2.xyz; n = normalize(vec3(dot(cross(e, c), n), dot(cross(c, a), n), dot(cross(a, e), n)));
  i.normale = dot(n, d) > 0.0 ? -n : n; i.position = p + d * rayQueryGetIntersectionTEXT(q, true); i.couleur = o.matiere.rgb; i.metal = unpackUnorm2x16(floatBitsToUint(o.matiere.w)).y; return i;
}
/// Lumière du soleil reçue en un point (irradiance), zéro s'il est caché.
vec3 soleil(vec3 p, vec3 n) { float nl = dot(n, -vue.soleilDirection.xyz); return nl <= 0.0 || cache(decale(p, n), -vue.soleilDirection.xyz, 10000.0) ? vec3(0.0) : vue.soleilCouleur.rgb * nl; }
