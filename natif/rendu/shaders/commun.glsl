struct Instance { vec4 m0, m1, m2; uvec4 matiere; };          // matiere : rouge et vert, bleu et alpha, rugosité et métal (unorm16 par deux), numéro de matière
layout(set = 0, binding = 0, std140) uniform Vue {
  mat4 vueProjection, lumiereProjection;
  vec4 camera, soleilDirection, soleilCouleur, cielHaut, cielHorizon, solCouleur;
  vec4 cielPhoto;          // force (0 = pas de photo), rotation en radians, flou du fond
  uvec4 nombres;           // lumières locales
} vue;
layout(set = 0, binding = 1, std430) readonly buffer Instances { Instance instances[]; };
layout(set = 0, binding = 2, std430) readonly buffer Visibles { uint visibles[]; };
