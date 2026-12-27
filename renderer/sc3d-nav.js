// Recherche de chemin : un objet marche vers un autre en contournant les murs, en montant les marches et en suivant le terrain.
// Le sol est examiné case par case, seulement là où la recherche passe : rien à préparer dans l'éditeur, et les murs déplacés par le jeu comptent.

const DIRS = [[1, 0, 1], [-1, 0, 1], [0, 1, 1], [0, -1, 1], [1, 1, Math.SQRT2], [1, -1, Math.SQRT2], [-1, 1, Math.SQRT2], [-1, -1, Math.SQRT2]];

/**
 * probe : { floor(x, y, z) : hauteur du sol sous ce point, cherchée entre y + step et y - drop, ou null ; free(x, y, z) : l'objet tient-il debout, pieds à la hauteur y ? Ce qui est plus bas qu'une marche ne gêne pas. }
 * step : marche la plus haute ; drop : plus grande descente ; cell : taille d'une case.
 */
export function pathSearch(probe, from, to, { cell = 0.4, step = 0.5, drop = 1.2, limit = 9000, reach = 0 } = {}) {
  const nodes = new Map(), heap = [], floors = new Map(); let best = null, done = false, found = false, count = 0;
  const X = i => from.x + i * cell, Z = j => from.z + j * cell, H = (x, y, z) => Math.hypot(x - to.x, (y - to.y) * 0.8, z - to.z);
  const push = n => { let i = heap.length; heap.push(n); while (i) { const p = (i - 1) >> 1; if (heap[p].f <= n.f) break; heap[i] = heap[p]; i = p; } heap[i] = n; };
  const pop = () => { const top = heap[0], n = heap.pop(); if (heap.length) { let i = 0; for (;;) { let c = i * 2 + 1; if (c >= heap.length) break; if (c + 1 < heap.length && heap[c + 1].f < heap[c].f) c++; if (heap[c].f >= n.f) break; heap[i] = heap[c]; i = c; } heap[i] = n; } return top; };
  function landing(x, y, z) {
    const h = probe.floor(x, y, z);
    return h != null && h <= y + step + 1e-3 && h >= y - drop && probe.free(x, h, z) ? h : null;
  }
  /** Sol praticable de la case (i, j) quand on vient de la hauteur y. */
  function ground(i, j, y) {
    const k = `${i},${j},${Math.round(y / 0.25)}`; if (floors.has(k)) return floors.get(k);
    const r = landing(X(i), y, Z(j)); floors.set(k, r); return r;
  }
  const add = (i, j, y, g, from) => {
    const k = `${i},${j},${Math.round(y / 0.5)}`, old = nodes.get(k); if (old && old.g <= g + 1e-6) return;
    const x = X(i), z = Z(j), h = H(x, y, z), n = { i, j, x, y, z, g, h, f: g + h * 1.02, from, open: true }; if (old) old.open = false; nodes.set(k, n); push(n); if (!best || h < best.h - 1e-6) best = n;
  };
  const y0 = probe.floor(from.x, from.y + 0.1, from.z); add(0, 0, y0 == null ? from.y : y0, 0, null);
  return {
    get done() { return done; }, get found() { return found; }, get count() { return count; },
    /** Avance la recherche de n cases au plus. Renvoie true quand elle est finie. */
    run(n = Infinity) {
      while (!done && n-- > 0) {
        if (!heap.length || count >= limit) { done = true; break; }
        const c = pop(); if (!c.open) { n++; continue; } c.open = false; count++;
        if (Math.hypot(c.x - to.x, c.z - to.z) <= Math.max(reach, cell * 0.75) && Math.abs(c.y - to.y) <= Math.max(step, 0.6) + (reach ? 1 : 0)) {
          best = c; done = true;
          if (reach) { found = true; break; }   // suivre un objet : rester à distance
          // La grille s’arrête à moins d’une case du but. Vérifier aussi le milieu et le bout de ce dernier segment.
          const mid = landing((c.x + to.x) / 2, c.y, (c.z + to.z) / 2);
          const y = mid == null ? null : landing(to.x, mid, to.z);
          if (y != null) { found = true; best = { x: to.x, y, z: to.z, from: c }; }
          break;
        }
        const side = [];
        for (let d = 0; d < 8; d++) {
          const [di, dj, len] = DIRS[d]; if (d > 3 && !(side[di > 0 ? 0 : 1] && side[dj > 0 ? 2 : 3])) continue;      // pas de raccourci dans un coin de mur
          const h = ground(c.i + di, c.j + dj, c.y); if (d < 4) side[d] = h != null; if (h == null) continue;
          add(c.i + di, c.j + dj, h, c.g + len * cell + Math.abs(h - c.y) * 0.6, c);
        }
      }
      return done;
    },
    /** Le chemin trouvé, ou celui qui s'approche le plus. Les zigzags de la grille sont retirés. */
    path() {
      const p = []; for (let n = best; n; n = n.from) p.unshift({ x: n.x, y: n.y, z: n.z });
      const out = [p[0]]; let a = 0; while (a < p.length - 1) { let b = Math.min(p.length - 1, a + 40); while (b > a + 1 && !straight(p[a], p[b])) b--; out.push(p[b]); a = b; } return out;
    }
  };
  function straight(a, b) {
    const L = Math.hypot(b.x - a.x, b.z - a.z), n = Math.ceil(L / (cell * 0.5)); let y = a.y;
    for (let i = 1; i <= n; i++) { const k = i / n, x = a.x + (b.x - a.x) * k, z = a.z + (b.z - a.z) * k, h = probe.floor(x, y, z); if (h == null || h > y + step * 0.6 || h < y - step || !probe.free(x, h, z)) return false; y = h; }
    return Math.abs(y - b.y) < 0.3;
  }
}
export const pathLength = p => { let s = 0; for (let i = 1; i < p.length; i++) s += Math.hypot(p[i].x - p[i - 1].x, p[i].y - p[i - 1].y, p[i].z - p[i - 1].z); return s; };

/**
 * Les objets qui marchent. game : { size(obj) → { r, rMin, h, foot } rayon large, rayon serré, hauteur, distance entre l'origine et les pieds ; probe(obj, r, h, but) ; at(obj) position ;
 *   move(obj, dx, dy, dz) → axes bloqués ; lift(obj, dy) ; body(obj) corps physique ou null ; alive(obj) ; turn(obj, angle, dt) }
 */
export function walkers(game) {
  const list = new Map(), BUDGET = 3;      // millisecondes de recherche par image, pour tous les objets ensemble
  function goal(w) { if (w.target) { if (!game.alive(w.target)) return null; const s = game.size(w.target), p = game.at(w.target); return { x: p.x, y: p.y - s.foot, z: p.z, reach: w.r + s.r + 0.25 }; } return { ...w.point, reach: 0 }; }
  function start(w, g) {
    const p = game.at(w.obj), r = w.tight ? w.rMin : w.r; w.goal = g; w.age = 0;
    w.search = pathSearch(game.probe(w.obj, r, w.h, w.target), { x: p.x, y: p.y - w.foot, z: p.z }, g, { cell: Math.min(0.6, Math.max(0.2, r * 0.8)), step: w.step, reach: g.reach });
  }
  return {
    list,
    walk(obj, target, speed) {
      let w = list.get(obj); const same = w && (target.isObject3D ? w.target === target : !w.target && Math.hypot(w.point.x - target.x, w.point.y - target.y, w.point.z - target.z) < 0.01);
      if (!same) { const s = game.size(obj); w = { obj, ...s, step: Math.min(0.55, Math.max(0.2, s.h * 0.3)), target: target.isObject3D ? target : null, point: target.isObject3D ? null : { x: target.x, y: target.y, z: target.z }, path: null, i: 1, search: null, tight: false, arrived: false, blocked: false, still: 0 }; list.set(obj, w); }
      w.speed = Math.max(0, +speed || 0); return w;
    },
    stop(obj) { list.delete(obj); },
    walking(obj) { const w = list.get(obj); return !!(w && !w.arrived && !w.blocked); },
    /** Longueur du chemin jusqu'au but, ou -1 s'il n'y en a pas. */
    measure(obj, target) {
      const s = game.size(obj), p = game.at(obj), w = { r: s.r, target: target.isObject3D ? target : null, point: target }, g = goal(w); if (!g) return -1;
      for (const r of [s.r, s.rMin]) { const q = pathSearch(game.probe(obj, r, s.h, w.target), { x: p.x, y: p.y - s.foot, z: p.z }, g, { cell: Math.min(0.6, Math.max(0.2, r * 0.8)), reach: g.reach }); q.run(); if (q.found) return pathLength(q.path()); } return -1;
    },
    step(dt) {
      let left = BUDGET;
      for (const w of list.values()) {
        if (!game.alive(w.obj)) { list.delete(w.obj); continue; }
        const g = goal(w); if (!g) { list.delete(w.obj); continue; }
        const p = game.at(w.obj), foot = p.y - w.foot, far = Math.hypot(g.x - p.x, g.z - p.z); w.age = (w.age || 0) + dt;
        if (far <= (g.reach || 0.12) && Math.abs(g.y - foot) < 1.5) { w.arrived = true; w.path = null; w.search = null; continue; }
        if (w.arrived && far < (g.reach || 0.12) + 0.3) continue;
        w.arrived = false;
        if (!(far > (w.best ?? Infinity) - 0.3)) { w.best = far; w.since = 0; } else w.since = (w.since || 0) + dt;      // il se rapproche-t-il du but ?
        const moved = !w.goal || Math.hypot(g.x - w.goal.x, g.y - w.goal.y, g.z - w.goal.z) > Math.min(1.5, 0.25 + far * 0.1);
        if (!w.search && (!w.path || (moved && w.age > 0.35) || w.age > (w.blocked ? 1 : 2.5) || (w.redo && !(w.dodge > 0)))) { w.redo = false; if (!w.tight || w.age > 5) w.tight = false; start(w, g); }
        if (w.search && left > 0) {
          const t = performance.now(); do w.search.run(24); while (!w.search.done && performance.now() - t < left); left -= performance.now() - t;
          if (w.search.done) {
            if (!w.search.found && !w.tight && w.rMin < w.r - 0.02) { w.tight = true; start(w, g); continue; }      // passage étroit : deuxième essai en se serrant
            w.blocked = !w.search.found || w.since > 8; w.path = w.search.path(); w.i = 1; w.search = null; w.age = 0;
          }
        }
        if (!w.path || w.i >= w.path.length) continue;
        let q = w.path[w.i], dx = q.x - p.x, dz = q.z - p.z, d = Math.hypot(dx, dz);
        while (d < Math.max(0.08, w.speed * dt) && w.i < w.path.length - 1) { q = w.path[++w.i]; dx = q.x - p.x; dz = q.z - p.z; d = Math.hypot(dx, dz); }
        if (d < 0.05) { w.i++; continue; }
        if (w.dodge > 0) {      // collé à un coin ou à un voisin : un pas de côté et un peu en arrière, puis il repart
          w.dodge -= dt; const go = w.speed * dt; game.move(w.obj, (-dz * w.side - dx * 0.4) / d * go, (dx * w.side - dz * 0.4) / d * go);
          if (!game.body(w.obj)) { const now = game.at(w.obj), low = now.y - w.foot, f = game.probe(w.obj, w.rMin, w.h, w.target).floor(now.x, low, now.z); if (f != null) game.lift(w.obj, f - low); }
          continue;
        }
        const go = Math.min(d, w.speed * dt), mx = dx / d * go, mz = dz / d * go, hit = game.move(w.obj, mx, mz), b = game.body(w.obj);
        game.turn(w.obj, Math.atan2(dx, dz), dt);
        const now = game.at(w.obj), gone = Math.hypot(now.x - p.x, now.z - p.z);
        const probe = game.probe(w.obj, w.rMin, w.h, w.target), low = now.y - w.foot;
        if (!b) { const f = probe.floor(now.x, low, now.z); if (f != null) game.lift(w.obj, f - low); }      // sans physique : il suit le sol
        else if ((hit.x || hit.z) && gone < go * 0.6) {      // une marche : il lève le pied
          const f = probe.floor(now.x + dx / d * (w.r + 0.12), low, now.z + dz / d * (w.r + 0.12)), up = f == null ? 0 : f - low;
          if (up > 0.02 && up <= w.step + 0.02) { game.lift(w.obj, up + 0.03); const r = game.move(w.obj, mx, mz); if ((r.x || r.z) && Math.hypot(game.at(w.obj).x - now.x, game.at(w.obj).z - now.z) < go * 0.3) game.lift(w.obj, -up - 0.03); }
        }
        const real = game.at(w.obj), adv = Math.hypot(real.x - p.x, real.z - p.z); w.still = adv < go * 0.2 ? w.still + dt : 0;
        if (w.still > 0.5) { w.still = 0; w.dodge = 0.35; w.redo = true; w.side = w.side > 0 ? -1 : 1; }
      }
    }
  };
}
