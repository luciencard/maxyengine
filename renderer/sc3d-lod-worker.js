// Versions allégées d'un modèle, calculées en dehors du fil principal (meshoptimizer, licence MIT).
// Entrée : { id, pos, normal, uv, index }. Sortie : { id, levels: [{ index, error }] } ; error : écart maximal avec l'original, dans l'unité du modèle.
import { MeshoptSimplifier as M } from './meshopt-simplifier.js';
const RATIOS = [0.5, 0.2, 0.06];
self.onmessage = async e => {
  const { id, pos, normal, uv, index } = e.data;
  try {
    await M.ready;
    const n = pos.length / 3, stride = (normal ? 3 : 0) + (uv ? 2 : 0), extra = new Float32Array(n * Math.max(1, stride)), weights = [];
    if (normal) { for (let i = 0; i < n; i++) extra.set(normal.subarray(i * 3, i * 3 + 3), i * stride); weights.push(0.4, 0.4, 0.4); }
    if (uv) { const at = normal ? 3 : 0; for (let i = 0; i < n; i++) extra.set(uv.subarray(i * 2, i * 2 + 2), i * stride + at); weights.push(0.5, 0.5); }
    const scale = M.getScale(pos, 3), levels = []; let last = index.length;
    for (const r of RATIOS) {
      const target = Math.floor(index.length * r / 3) * 3;
      const [out, error] = stride ? M.simplifyWithAttributes(index, pos, 3, extra, stride, weights, null, target, 0.05) : M.simplify(index, pos, 3, target, 0.05);
      if (out.length < last * 0.8 && out.length >= 36) { levels.push({ index: n < 65536 ? Uint16Array.from(out) : Uint32Array.from(out), error: error * scale }); last = out.length; }
    }
    self.postMessage({ id, levels }, levels.map(l => l.index.buffer));
  } catch (err) { self.postMessage({ id, levels: [], error: String(err && err.message || err) }); }
};
