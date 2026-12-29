struct Instance { vec4 m0, m1, m2; vec4 matiere; };          // matiere : rgb, puis rugosité et métal en unorm16
layout(set = 0, binding = 0, std140) uniform Vue {
  mat4 vueProjection, lumiereProjection;
  vec4 camera, soleilDirection, soleilCouleur, cielHaut, cielHorizon, solCouleur;
} vue;
layout(set = 0, binding = 1, std430) readonly buffer Instances { Instance instances[]; };
layout(set = 0, binding = 2, std430) readonly buffer Visibles { uint visibles[]; };
