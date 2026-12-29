// Entrées du fragment et lecture de la matière, communes aux deux éclairages.
#ifndef FINESSE
#define FINESSE 1.0
#endif
layout(constant_id = 0) const bool MASQUE = false;
layout(location = 0) in vec3 vMonde;
layout(location = 1) in vec3 vNormale;
layout(location = 2) flat in vec4 vCouleur;
layout(location = 3) flat in vec3 vRugoMetal;       // rugosité, métal, -1 si l'objet est en miroir
layout(location = 4) in vec2 vUv;
layout(location = 5) flat in uint vNumero;
struct Surface { vec3 n, lisse, couleur, emission; float rugosite, metal, occlusion; bool nue; };
Surface surface() {
  Surface s; s.n = normalize(vNormale); s.couleur = vCouleur.rgb; s.emission = vec3(0.0); s.rugosite = vRugoMetal.x; s.metal = vRugoMetal.y; s.occlusion = 1.0; s.nue = false; s.lisse = s.n;
  vec3 px = dFdx(vMonde), py = dFdy(vMonde); vec2 ux = dFdx(vUv), uy = dFdy(vUv); if (vNumero == 0u) return s;
  Matiere m = matieres[vNumero]; vec2 uv = uvMatiere(m, vUv); ux = vec2(dot(m.uv.xy, ux), dot(m.uv.zw, ux)); uy = vec2(dot(m.uv.xy, uy), dot(m.uv.zw, uy)); float alpha = vCouleur.a;
  ux *= FINESSE; uy *= FINESSE;
  if (m.cartes.x >= 0) { vec4 c = textureGrad(CARTE(m.cartes.x), uv, ux, uy); s.couleur *= c.rgb; alpha *= c.a; }
  if (MASQUE && alpha < m.seuil) discard;
  if ((m.options & 2u) != 0u && gl_FrontFacing != (vRugoMetal.z > 0.0)) s.n = -s.n;
  s.lisse = s.n; s.nue = (m.options & 4u) != 0u;
  if (m.cartes.z >= 0) s.rugosite *= textureGrad(CARTE(m.cartes.z), uv, ux, uy).g;
  if (m.cartes.w >= 0) s.metal *= textureGrad(CARTE(m.cartes.w), uv, ux, uy).b;
  if (m.cartes2.x >= 0) s.occlusion = mix(1.0, textureGrad(CARTE(m.cartes2.x), uv, ux, uy).r, m.decalage.z);
  s.emission = m.emission.rgb; if (m.cartes2.y >= 0) s.emission *= textureGrad(CARTE(m.cartes2.y), uv, ux, uy).rgb;
  float det = ux.x * uy.y - uy.x * ux.y;
  if (m.cartes.y >= 0 && det != 0.0) {      // l'image monte quand v descend
    vec3 t = (px * uy.y - py * ux.y) * sign(det), b = (px * uy.x - py * ux.x) * sign(det); t -= s.n * dot(s.n, t); b -= s.n * dot(s.n, b); float lt = dot(t, t), lb = dot(b, b);
    if (lt > 0.0 && lb > 0.0) { vec3 r = textureGrad(CARTE(m.cartes.y), uv, ux, uy).xyz * 2.0 - 1.0; r.xy *= m.emission.w; s.n = normalize(t * (r.x / sqrt(lt)) + b * (r.y / sqrt(lb)) + s.n * max(r.z, 0.01)); }
  }
  return s;
}
