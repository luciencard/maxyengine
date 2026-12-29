// Deux normales dans une image (la lisse guide le filtre, l'autre porte le relief), et rugosité + occlusion dans un seul nombre, toujours au-dessus de zéro.
vec2 oct(vec3 n) { n /= abs(n.x) + abs(n.y) + abs(n.z); return n.z >= 0.0 ? n.xy : (1.0 - abs(n.yx)) * vec2(n.x >= 0.0 ? 1.0 : -1.0, n.y >= 0.0 ? 1.0 : -1.0); }
vec3 deoct(vec2 e) { vec3 n = vec3(e, 1.0 - abs(e.x) - abs(e.y)); float t = max(-n.z, 0.0); n.xy += vec2(n.x >= 0.0 ? -t : t, n.y >= 0.0 ? -t : t); return normalize(n); }
float range(float rugosite, float occlusion) { return 1.0 + floor(clamp(rugosite, 0.0, 1.0) * 1023.0 + 0.5) + clamp(occlusion, 0.0, 1.0) * 0.99; }
float rugositeDe(float w) { return (floor(w) - 1.0) / 1023.0; }
float occlusionDe(float w) { return fract(w) / 0.99; }
