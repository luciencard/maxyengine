// Physique « Classique » : mêmes boîtes et mêmes résultats qu'avant, sans comparer chaque objet à tous les autres.
// Deux économies : la boîte d'un objet qui n'a pas bougé est gardée, et une grille de cases de 4 m donne seulement les voisins.
import { Box3 } from 'three';

const CELL = 4, BIG = 64;            // un objet qui couvre plus de 64 cases (un sol) est comparé à tout le monde
const key = (x, y, z) => (Math.imul(x, 73856093) ^ Math.imul(y, 19349663) ^ Math.imul(z, 83492791)) | 0;   // deux cases de même clé : sans danger, la vraie boîte est toujours vérifiée
const at = v => Math.floor(v / CELL);
const family = (a, b) => { for (let p = a; p; p = p.parent) if (p === b) return true; for (let p = b; p; p = p.parent) if (p === a) return true; return false; };

/** worldBox(obj, box) : boîte d'un objet dans le monde. Renvoie { objects: Map des objets du jeu, reset, forget, update, near }. */
export function collisionGrid(worldBox) {
  let order = 0, list = [], all = true, late = [], stamp = 0;
  const cells = new Map(), big = new Set(), entries = new Map();

  // ---------- L'objet a-t-il bougé ? ----------
  /** Nombres qui décident de la boîte : place de l'objet, de ses parents et de ses morceaux, et taille de leurs formes. */
  function read(e) {
    const old = e.state, out = e.next; let n = 0, same = e.kept;
    const put = v => { if (old[n] !== v) same = false; out[n++] = v; };
    const place = o => {
      const p = o.position, q = o.quaternion, s = o.scale;
      put(o.id); put(p.x); put(p.y); put(p.z); put(q.x); put(q.y); put(q.z); put(q.w); put(s.x); put(s.y); put(s.z);
      if (!o.matrixAutoUpdate) same = false;
    };
    for (let p = e.obj.parent; p; p = p.parent) place(p);
    const down = o => {
      place(o);
      if (o.isMesh && o.geometry) {
        const b = o.userData.box || o.geometry.boundingBox; put(o.geometry.id);
        if (b) { put(b.min.x); put(b.min.y); put(b.min.z); put(b.max.x); put(b.max.y); put(b.max.z); } else same = false;
      }
      for (const c of o.children) down(c);
    };
    down(e.obj);
    if (old.length !== n) same = false;
    out.length = n; e.state = out; e.next = old; e.kept = true;
    return same;
  }

  // ---------- Grille ----------
  function leave(e) {
    if (e.big) { big.delete(e); e.big = false; }
    for (const k of e.cells) { const c = cells.get(k), i = c ? c.indexOf(e) : -1; if (i >= 0) { c[i] = c[c.length - 1]; c.pop(); if (!c.length) cells.delete(k); } }
    e.cells.length = 0;
  }
  function enter(e) {
    const { min, max } = e.box;
    if (e.box.isEmpty() || !(max.x - min.x >= 0)) return;
    const x0 = at(min.x), x1 = at(max.x), y0 = at(min.y), y1 = at(max.y), z0 = at(min.z), z1 = at(max.z);
    if (!((x1 - x0 + 1) * (y1 - y0 + 1) * (z1 - z0 + 1) <= BIG)) { big.add(e); e.big = true; return; }
    for (let x = x0; x <= x1; x++) for (let y = y0; y <= y1; y++) for (let z = z0; z <= z1; z++) {
      const k = key(x, y, z); let c = cells.get(k); if (!c) cells.set(k, c = []);
      if (!c.includes(e)) { c.push(e); e.cells.push(k); }
    }
  }
  const solid = o => o.visible && o.userData.def.collider && o.userData.def.kind !== 'terrain';
  function refresh(e) {
    if (read(e)) return;
    leave(e); worldBox(e.obj, e.box); enter(e);
    read(e);     // la forme a pu être mesurée pour la première fois
  }

  // ---------- Objets du jeu, dans leur ordre de création (il compte quand deux objets se repoussent) ----------
  class Objects extends Map {
    set(id, obj) {
      const old = this.get(id);
      if (old && old !== obj) { const e = entries.get(old); if (e) { drop(e); add(obj, e.order); } else add(obj, ++order); } else if (!old) add(obj, ++order);
      return super.set(id, obj);
    }
    delete(id) { const e = entries.get(this.get(id)); if (e) drop(e); return super.delete(id); }
    clear() { for (const e of list) leave(e); list = []; late = []; entries.clear(); cells.clear(); big.clear(); super.clear(); }
  }
  function add(obj, n) {
    const e = { obj, order: n, box: new Box3(), state: [], next: [], kept: false, cells: [], big: false, late: true, alive: true, stamp: 0 };
    entries.set(obj, e); late.push(e);
    let i = list.length; while (i && list[i - 1].order > n) i--; list.splice(i, 0, e);
  }
  function drop(e) { e.alive = false; leave(e); entries.delete(e.obj); const i = list.indexOf(e); if (i >= 0) list.splice(i, 1); }

  const before = new Box3(), me = new Box3();
  /** Déplace un objet axe par axe et le repousse hors des collisions. blocked reçoit les axes bloqués ; hit(objet touché, axe) est appelé à chaque contact. */
  function slide(obj, delta, blocked, body, hit) {
    api.update(obj);
    for (const ax of ['x', 'y', 'z']) {
      const d = delta[ax];
      if (!d) continue;
      worldBox(obj, before);
      obj.position[ax] += d;
      worldBox(obj, me);
      if (me.isEmpty()) continue;
      let list = api.near(obj, me);
      for (let i = 0; i < list.length; i++) {
        const { obj: o, box: b, order: n } = list[i];
        // les deux éclats d'un même rocher cassé ne se repoussent pas (ils se touchent par la cassure)
        const g = obj.userData.def.breakGroup;
        if (g && g === o.userData.def.breakGroup) continue;
        if (hit) hit(o, ax);
        // Un objet déjà chevauché avant ce mouvement (par exemple un cube qui tourne sous la balle)
        // ne repousse pas sur les côtés : sinon l'objet serait éjecté de plus en plus loin.
        if ((ax !== 'y' || d > 0) && before.intersectsBox(b)) continue;
        const push = d > 0 ? b.min[ax] - me.max[ax] - 1e-4 : b.max[ax] - me.min[ax] + 1e-4;
        obj.position[ax] += push;
        me.min[ax] += push; me.max[ax] += push;
        blocked[ax] = true;
        if (body && ax === 'y' && d < 0) body.grounded = true;
        list = api.near(obj, me, n); i = -1;      // il a été déplacé : ses voisins ont changé
      }
    }
  }

  const api = {
    objects: new Objects(), slide,
    /** Nouvelle image : toutes les boîtes sont à revoir. */
    reset() { all = true; },
    /** Cet objet vient de bouger. */
    forget(obj) { const e = entries.get(obj); if (e && !all && !e.late) { e.late = true; late.push(e); } },
    /** Met à jour les boîtes qui en ont besoin, sauf celles de l'objet lui-même et de sa famille. */
    update(obj) {
      const todo = all ? list : late; if (!todo.length) { all = false; return; }
      const rest = [];
      for (const e of todo) {
        if (!e.alive) continue;
        if (!solid(e.obj) || family(e.obj, obj)) { e.late = true; rest.push(e); continue; }
        e.late = false; refresh(e);
      }
      all = false; late = rest;
    },
    /** Objets solides dont la boîte touche celle-ci, dans l'ordre, sans l'objet ni sa famille. after : seulement ceux qui viennent après ce numéro. */
    near(obj, box, after = 0) {
      const out = [], { min, max } = box; stamp++;
      const test = e => { if (e.stamp === stamp) return; e.stamp = stamp; if (e.order > after && box.intersectsBox(e.box) && solid(e.obj) && !e.box.isEmpty() && !family(e.obj, obj)) out.push(e); };
      const x0 = at(min.x), x1 = at(max.x), y0 = at(min.y), y1 = at(max.y), z0 = at(min.z), z1 = at(max.z);
      if (!((x1 - x0 + 1) * (y1 - y0 + 1) * (z1 - z0 + 1) <= 512)) { for (const e of list) test(e); return out; }
      for (const e of big) test(e);
      for (let x = x0; x <= x1; x++) for (let y = y0; y <= y1; y++) for (let z = z0; z <= z1; z++) { const c = cells.get(key(x, y, z)); if (c) for (const e of c) test(e); }
      return out.sort((a, b) => a.order - b.order);
    }
  };
  return api;
}
