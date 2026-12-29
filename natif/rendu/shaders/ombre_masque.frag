#version 460
#extension GL_GOOGLE_include_directive : require
#include "commun.glsl"
#include "matieres.glsl"
layout(location = 0) in vec2 vUv;
layout(location = 1) flat in uint vNumero;
layout(location = 2) flat in float vAlpha;
void main() { Matiere m = matieres[vNumero]; if (vAlpha * (m.cartes.x >= 0 ? texture(CARTE(m.cartes.x), uvMatiere(m, vUv)).a : 1.0) < m.seuil) discard; }
