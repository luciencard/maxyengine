#version 460
#extension GL_GOOGLE_include_directive : require
#include "commun.glsl"
#include "matieres.glsl"
#include "rayons.glsl"
#define FINESSE 0.6      // le lissage dans le temps réunit plusieurs visées par pixel : on peut lire des images plus fines sans scintillement
#include "surface.glsl"
#include "paquets.glsl"
// Lumière directe avec une ombre par rayon (pas de carte d'ombre), et ce qu'il faut garder pour la lumière indirecte.
layout(location = 0) out vec4 sLumiere;
layout(location = 1) out vec4 sPosition;
layout(location = 2) out vec4 sNormale;
layout(location = 3) out vec4 sMatiere;
void main() {
  Surface s = surface(); vec3 v = normalize(vue.camera.xyz - vMonde), l = -vue.soleilDirection.xyz, somme = s.emission; float nl = dot(s.n, l);
  if (s.nue) { sLumiere = vec4(s.couleur, 1.0); sPosition = vec4(vMonde, range(1.0, 0.0)); sNormale = vec4(oct(s.lisse), oct(s.n)); sMatiere = vec4(0.0); return; }
  if (nl > 0.0 && dot(s.lisse, l) > 0.0 && !cache(decale(vMonde, s.lisse), l, 10000.0)) somme += brdf(s.n, v, l, s.couleur, s.rugosite, s.metal) * vue.soleilCouleur.rgb * nl;
  for (uint i = 0u; i < vue.nombres.x; i++) { vec4 q; vec3 e = lampeVue(i, vMonde, s.n, s.lisse, q); if (e.r + e.g + e.b > 0.0) somme += brdf(s.n, v, q.xyz, s.couleur, s.rugosite, s.metal) * e; }
  sLumiere = vec4(somme, 1.0); sPosition = vec4(vMonde, range(s.rugosite, s.occlusion)); sNormale = vec4(oct(s.lisse), oct(s.n)); sMatiere = vec4(sqrt(s.couleur), s.metal);
}
