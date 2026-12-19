// Range les triangles d'un modèle dans un arbre de boîtes, en dehors du fil principal : le jeu ne s'arrête pas pendant le calcul.
// Script classique, sans import. Entrée : { id, pos: Float32Array (x y z), index: Uint32Array ou null }.
// Sortie : { id, order, box, meta }. Nœud n : boîte box[6n..6n+5] ; meta[2n] = premier triangle ou fils droit, meta[2n+1] = nombre de triangles (0 : nœud avec deux fils, le gauche est n + 1).
'use strict';
const LEAF = 8, DEPTH = 60;
function build(pos, index) {
  const n = Math.floor((index ? index.length : pos.length / 3) / 3), order = new Uint32Array(n), tri = new Float32Array(n * 6);
  for (let i = 0; i < n; i++) {
    order[i] = i;
    for (let k = 0; k < 3; k++) {
      let lo = Infinity, hi = -Infinity;
      for (let v = 0; v < 3; v++) { const x = pos[(index ? index[i * 3 + v] : i * 3 + v) * 3 + k]; if (x < lo) lo = x; if (x > hi) hi = x; }
      tri[i * 6 + k] = lo; tri[i * 6 + 3 + k] = hi;
    }
  }
  let box = new Float32Array(6 * Math.max(1, Math.ceil(n / 2))), meta = new Uint32Array(2 * Math.max(1, Math.ceil(n / 2))), count = 0;
  const node = () => {
    if ((count + 1) * 6 > box.length) { const b = new Float32Array(box.length * 2), m = new Uint32Array(meta.length * 2); b.set(box); m.set(meta); box = b; meta = m; }
    return count++;
  };
  const split = (from, to, depth) => {
    const at = node(), lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity], cl = [Infinity, Infinity, Infinity], ch = [-Infinity, -Infinity, -Infinity];
    for (let i = from; i < to; i++) {
      const t = order[i] * 6;
      for (let k = 0; k < 3; k++) {
        const a = tri[t + k], b = tri[t + 3 + k], c = a + b;
        if (a < lo[k]) lo[k] = a; if (b > hi[k]) hi[k] = b; if (c < cl[k]) cl[k] = c; if (c > ch[k]) ch[k] = c;
      }
    }
    for (let k = 0; k < 3; k++) { box[at * 6 + k] = lo[k]; box[at * 6 + 3 + k] = hi[k]; }
    let ax = 0; if (ch[1] - cl[1] > ch[ax] - cl[ax]) ax = 1; if (ch[2] - cl[2] > ch[ax] - cl[ax]) ax = 2;
    if (to - from <= LEAF || depth >= DEPTH || !(ch[ax] - cl[ax] > 0)) { meta[at * 2] = from; meta[at * 2 + 1] = to - from; return at; }
    // Coupe au milieu ; si tout tombe du même côté, coupe en deux moitiés
    const mid = (cl[ax] + ch[ax]) / 2; let i = from, j = to - 1;
    while (i <= j) { const t = order[i] * 6; if (tri[t + ax] + tri[t + 3 + ax] < mid) i++; else { const x = order[i]; order[i] = order[j]; order[j] = x; j--; } }
    if (i === from || i === to) i = (from + to) >> 1;
    split(from, i, depth + 1);
    const right = split(i, to, depth + 1);
    meta[at * 2] = right; meta[at * 2 + 1] = 0;
    return at;
  };
  if (n) split(0, n, 0);
  return { order, box: box.slice(0, count * 6), meta: meta.slice(0, count * 2) };
}
if (typeof self !== 'undefined' && typeof self.postMessage === 'function') self.onmessage = e => {
  const { id, pos, index } = e.data;
  try { const r = build(pos, index); self.postMessage({ id, ...r }, [r.order.buffer, r.box.buffer, r.meta.buffer]); } catch (err) { self.postMessage({ id, error: String(err && err.message || err) }); }
};
