// Physique « Rapier » (licence Apache 2.0) : les objets basculent, roulent et s'empilent, avec leur vraie forme.
// Réglage de la scène : environment.physics = 'rapier'. Le calcul avance toujours par pas de 1/60 s : le jeu donne
// le même résultat à 30 et à 144 images par seconde. L'image affichée est placée entre les deux derniers pas.
import * as THREE from 'three';

export const STEP = 1 / 60;
const MAX_STEPS = 8, SKIN = 0.01, MAX_HULL = 3000;
const _m = new THREE.Matrix4(), _m2 = new THREE.Matrix4(), _p = new THREE.Vector3(), _q = new THREE.Quaternion(), _s = new THREE.Vector3(), _v = new THREE.Vector3(), _q2 = new THREE.Quaternion(), ONE = new THREE.Vector3(1, 1, 1);
const near = (a, b) => Math.abs(a - b) <= 1e-4 * Math.max(1, Math.abs(a), Math.abs(b));

let loading = null;
/** Charge Rapier une seule fois, seulement si un jeu s'en sert. */
export const loadRapier = () => loading = loading || import('./rapier/rapier.mjs').then(async m => { const R = m.default || m; await R.init(); return R; }).catch(e => { loading = null; throw e; });

/**
 * game : { objects: Map des objets du jeu, bodies: Map(objet : { v, grounded, gravity, bounce }), gravity(), terrain: { res, size, heights },
 *          fixed(dt) avant chaque pas, float(objet, corps, dt) poussée de l'eau ou null, hit(a, b) à chaque nouveau contact }
 */
export function rapierWorld(R, game) {
  const world = new R.World({ x: 0, y: -game.gravity(), z: 0 }); world.timestep = STEP;
  const recs = new Map(), byCollider = new Map(), queue = new R.EventQueue(true), ctrl = world.createCharacterController(SKIN);
  ctrl.setSlideEnabled(true); ctrl.setApplyImpulsesToDynamicBodies(true); ctrl.setMaxSlopeClimbAngle(50 * Math.PI / 180);
  let rest = 0, ticks = 0, moved = false;

  // ---------- Formes ----------
  const isTerrain = o => o.userData.def && o.userData.def.kind === 'terrain';
  /** Les maillages d'un objet et de ses enfants qui comptent pour les collisions, avec leur place par rapport à lui. */
  function pieces(root) {
    const out = [];
    (function walk(o) {
      if (o !== root && o.userData.def && (!o.userData.def.collider || !o.visible)) return;
      if (o.isMesh && !o.isInstancedMesh && o.geometry && o.geometry.attributes.position && !o.userData.fx) out.push(o);
      for (const c of o.children) walk(c);
    })(root);
    return out;
  }
  const base = new THREE.Matrix4();      // l'objet, sans son échelle
  function frameOf(root) { root.updateWorldMatrix(true, true); root.matrixWorld.decompose(_p, _q, _s); return base.compose(_p, _q, ONE).invert(); }
  function describe(mesh, dynamic) {
    const rel = _m.multiplyMatrices(base, mesh.matrixWorld); rel.decompose(_p, _q, _s);
    const pos = _p.clone(), rot = _q.clone(), s = _s.clone(), def = mesh.userData.def, kind = def && def.mesh ? def.kind : '', g = mesh.geometry;
    const bent = _m2.compose(pos, rot, s).elements.some((v, i) => !near(v, rel.elements[i]));      // étiré de travers par son parent : on garde ses vrais points
    const a = Math.abs(s.x), b = Math.abs(s.y), c = Math.abs(s.z), round = near(a, c), D = R.ColliderDesc; let d = null;
    if (!bent) {
      if (kind === 'cube') d = D.cuboid(Math.max(a / 2, 0.005), Math.max(b / 2, 0.005), Math.max(c / 2, 0.005));
      else if (kind === 'sphere' && round && near(a, b)) d = D.ball(a / 2);
      else if (kind === 'cylinder' && round) d = D.cylinder(b / 2, a / 2);
      else if (kind === 'cone' && round) d = D.cone(b / 2, a / 2);
      else if (kind === 'capsule' && round && b >= a / 2) d = D.capsule(b - a / 2, a / 2);
      else if (kind === 'plane') { d = D.cuboid(Math.max(a / 2, 0.005), 0.1, Math.max(c / 2, 0.005)); pos.add(_v.set(0, -0.1, 0).applyQuaternion(rot)); }
    }
    if (!d) {
      const src = g.attributes.position, n = src.count, step = dynamic ? Math.max(1, Math.ceil(n / MAX_HULL)) : 1, pts = new Float32Array(Math.ceil(n / step) * 3); let k = 0;
      for (let i = 0; i < n; i += step) { _v.fromBufferAttribute(src, i); if (bent) _v.applyMatrix4(rel); else _v.multiply(s); pts[k++] = _v.x; pts[k++] = _v.y; pts[k++] = _v.z; }
      if (dynamic) d = D.convexHull(pts);
      else { const idx = g.index ? Uint32Array.from(g.index.array) : Uint32Array.from({ length: n }, (_, i) => i); if (idx.length >= 3) d = D.trimesh(pts, idx.length % 3 ? idx.slice(0, idx.length - idx.length % 3) : idx); }
      if (bent) { pos.set(0, 0, 0); rot.identity(); }
    }
    return d && { d, pos, rot };
  }
  function ground(o) {
    const { res, size, heights } = game.terrain(o), N = res + 1, H = new Float32Array(N * N);
    for (let i = 0; i < N; i++) for (let j = 0; j < N; j++) H[i * N + j] = heights[j * N + i];      // rangée par colonnes
    o.matrixWorld.decompose(_p, _q, _s);
    return { d: R.ColliderDesc.heightfield(res, res, H, { x: size * Math.abs(_s.x), y: _s.y, z: size * Math.abs(_s.z) }), pos: new THREE.Vector3(), rot: new THREE.Quaternion() };
  }

  // ---------- Un corps par objet ----------
  /** Taille, forme et place des morceaux : si l'un de ces nombres change, les formes sont refaites. */
  function shapeState(r, out) {
    let n = 0; const root = r.obj; out[n++] = r.dynamic ? 1 : 0;
    root.matrixWorld.decompose(_p, _q, _s); out[n++] = _s.x; out[n++] = _s.y; out[n++] = _s.z;
    (function walk(o) {
      if (o !== root) { const p = o.position, q = o.quaternion, s = o.scale; out[n++] = p.x; out[n++] = p.y; out[n++] = p.z; out[n++] = q.x; out[n++] = q.y; out[n++] = q.z; out[n++] = q.w; out[n++] = s.x; out[n++] = s.y; out[n++] = s.z; }
      out[n++] = o.id; out[n++] = o.visible && (!o.userData.def || o.userData.def.collider) ? 1 : 0; if (o.geometry) { out[n++] = o.geometry.id; out[n++] = o.geometry.attributes.position ? o.geometry.attributes.position.version : 0; }
      if (!o.isSkinnedMesh) for (const c of o.children) if (!c.isBone) walk(c);
    })(root);
    out.length = n; return out;
  }
  const changed = (a, b) => { if (a.length !== b.length) return true; for (let i = 0; i < a.length; i++) if (a[i] !== b[i] && !near(a[i], b[i])) return true; return false; };
  function shapes(r) {
    for (const c of r.colliders) { byCollider.delete(c.handle); world.removeCollider(c, true); }
    r.colliders = []; r.reach = 0;
    const def = r.obj.userData.def, body = game.bodies.get(r.obj), rb = def.rigidbody || {}; frameOf(r.obj);
    const list = isTerrain(r.obj) ? [ground(r.obj)] : pieces(r.obj).map(m => describe(m, r.dynamic));
    for (const x of list) {
      if (!x) continue;
      x.d.setTranslation(x.pos.x, x.pos.y, x.pos.z).setRotation(x.rot).setFriction(rb.friction == null ? 0.6 : +rb.friction).setRestitution(body ? body.bounce : +rb.bounce || 0)
        .setRestitutionCombineRule(R.CoefficientCombineRule.Max).setActiveEvents(R.ActiveEvents.COLLISION_EVENTS).setActiveCollisionTypes(R.ActiveCollisionTypes.ALL);
      const c = world.createCollider(x.d, r.body); r.colliders.push(c); byCollider.set(c.handle, r.obj);
    }
    if (r.dynamic && +rb.mass > 0 && r.colliders.length) for (const c of r.colliders) c.setMass(+rb.mass / r.colliders.length);
    moved = true;
  }
  const pose = { p: new THREE.Vector3(), q: new THREE.Quaternion() };
  function poseOf(o) { o.updateWorldMatrix(true, false); o.matrixWorld.decompose(pose.p, pose.q, _s); return pose; }
  function create(obj) {
    const dynamic = game.bodies.has(obj), { p, q } = poseOf(obj);
    const d = dynamic ? R.RigidBodyDesc.dynamic().setCcdEnabled(true) : R.RigidBodyDesc.fixed();
    const body = world.createRigidBody(d.setTranslation(p.x, p.y, p.z).setRotation(q));
    const r = { obj, body, dynamic, colliders: [], state: [], next: [], p: p.clone(), q: q.clone(), p0: p.clone(), q0: q.clone(), v: new THREE.Vector3(NaN, 0, 0), gravity: 1, upright: false, at: p.clone(), turn: q.clone(), dirty: 0 };
    recs.set(obj, r); shapes(r); r.state = shapeState(r, []);
    return r;
  }
  function drop(r) { for (const c of r.colliders) byCollider.delete(c.handle); world.removeRigidBody(r.body); recs.delete(r.obj); moved = true; }
  /** Le corps qui porte cet objet : le sien, ou celui de son parent (un enfant suit son parent). */
  const carrier = o => { let top = null; for (let p = o; p; p = p.parent) if (p.userData.def && solid(p)) top = p; return top; };
  const solid = o => o.visible && (isTerrain(o) || o.userData.def.collider);

  // ---------- Du jeu vers Rapier ----------
  /** Reprend ce que les scripts ont changé : objets créés, supprimés, déplacés, agrandis, vitesses. */
  function readGame() {
    const g = -game.gravity(); if (world.gravity.y !== g) { world.gravity = { x: 0, y: g, z: 0 }; world.forEachRigidBody(b => b.wakeUp()); }
    for (const r of recs.values()) if (!r.obj.parent || game.objects.get(r.obj.userData.id) !== r.obj || carrier(r.obj) !== r.obj) drop(r);
    for (const obj of game.objects.values()) {
      if (!obj.parent || !solid(obj)) continue;
      let r = recs.get(obj);
      if (!r) { if (carrier(obj) !== obj) continue; r = create(obj); }
      const body = game.bodies.get(obj);
      if (r.dynamic !== !!body) {
        r.dynamic = !!body; r.body.setBodyType(body ? R.RigidBodyType.Dynamic : R.RigidBodyType.KinematicPositionBased, true);
        if (body) r.body.enableCcd(true); r.v.set(NaN, 0, 0);
      }
      const { p, q } = poseOf(obj), went = p.distanceToSquared(r.at) > 1e-12, turned = Math.abs(q.x - r.turn.x) + Math.abs(q.y - r.turn.y) + Math.abs(q.z - r.turn.z) + Math.abs(q.w - r.turn.w) > 1e-6;
      if (went || turned) {
        if (r.dynamic) {
          if (went) { _v.subVectors(p, r.at); r.p.add(_v); r.p0.add(_v); r.body.setTranslation(r.p, true); }
          if (turned) { r.q.copy(q); r.q0.copy(q); r.body.setRotation(r.q, true); }
        } else {
          const jump = p.distanceTo(r.at) > 3;
          if (r.body.isFixed()) r.body.setBodyType(R.RigidBodyType.KinematicPositionBased, true);
          r.p.copy(p); r.q.copy(q);
          if (jump) { r.body.setTranslation(p, true); r.body.setRotation(q, true); }
          r.body.setNextKinematicTranslation(p); r.body.setNextKinematicRotation(q);
        }
        r.at.copy(p); r.turn.copy(q); moved = true;
      }
      const s = shapeState(r, r.next);
      if (changed(s, r.state)) { r.next = r.state; r.state = s; shapes(r); }
      else if (r.dirty && ticks >= r.dirty) { r.dirty = 0; shapes(r); }
      if (body) {
        if (!(body.v.x === r.v.x && body.v.y === r.v.y && body.v.z === r.v.z)) { if (Number.isFinite(body.v.x + body.v.y + body.v.z)) r.body.setLinvel(body.v, true); r.v.copy(body.v); }
        if (body.gravity !== r.gravity) { r.gravity = body.gravity; r.body.setGravityScale(body.gravity, true); }
        const up = !!(r.driven || (obj.userData.def.rigidbody && obj.userData.def.rigidbody.upright)); if (up !== r.upright) { r.upright = up; r.body.lockRotations(up, true); }
      }
    }
  }

  // ---------- De Rapier vers le jeu ----------
  function writePose(r, p, q) {
    const o = r.obj;
    if (o.parent && o.parent.parent) {      // enfant d'un objet : sa place est donnée par rapport à son parent
      o.parent.updateWorldMatrix(true, false); _m.compose(p, q, ONE).premultiply(_m2.copy(o.parent.matrixWorld).invert()); _m.decompose(o.position, o.quaternion, _s);
    } else { o.position.copy(p); o.quaternion.copy(q); }
    poseOf(o); r.at.copy(pose.p); r.turn.copy(pose.q);
  }
  function standing(r) {
    let yes = false;
    for (const c of r.colliders) world.contactPairsWith(c, other => {
      if (!yes) world.contactPair(c, other, (m, flipped) => { const n = m.normal().y * (flipped ? -1 : 1); if (n < -0.5) for (let i = 0; i < m.numContacts(); i++) if (m.contactDist(i) < 0.03) yes = true; });
    });
    return yes;
  }
  function tick() {
    if (game.fixed) game.fixed(STEP);
    readGame();
    if (game.float) for (const [obj, b] of game.bodies) { const r = recs.get(obj); if (!r) continue; writePose(r, r.p, r.q); game.float(obj, b, STEP); if (!b.v.equals(r.v)) { r.body.setLinvel(b.v, true); r.v.copy(b.v); } }
    world.step(queue); ticks++; moved = false;
    queue.drainCollisionEvents((h1, h2, start) => { if (!start || !game.hit) return; const a = byCollider.get(h1), b = byCollider.get(h2); if (a && b && a !== b) game.hit(a, b); });
    for (const r of recs.values()) {
      if (!r.dynamic) continue;
      r.p0.copy(r.p); r.q0.copy(r.q);
      const b = game.bodies.get(r.obj); if (r.body.isSleeping()) { if (b) { b.v.set(0, 0, 0); r.v.copy(b.v); } continue; }
      r.p.copy(r.body.translation()); r.q.copy(r.body.rotation());
      if (b) { const v = r.body.linvel(); b.v.set(v.x, v.y, v.z); r.v.copy(b.v); b.grounded = standing(r) || (b.grounded && !!b.floating); }
    }
  }
  /** Après un déplacement, les recherches de contact doivent voir les nouvelles places. */
  function fresh() { if (!moved) return; world.propagateModifiedBodyPositionsToColliders(); moved = false; }

  readGame();
  return {
    name: 'rapier', world, recs,
    /** Avance de dt secondes, par pas de 1/60 s. Renvoie le nombre de pas. */
    step(dt) {
      rest += dt; let n = 0;
      while (rest >= STEP - 1e-9 && n < MAX_STEPS) { tick(); rest -= STEP; n++; }
      if (rest < 0) rest = 0; if (n === MAX_STEPS) rest = Math.min(rest, STEP);      // ordinateur trop lent : le jeu ralentit au lieu de se bloquer
      if (!n) readGame();
      const k = Math.min(1, rest / STEP);
      for (const r of recs.values()) if (r.dynamic && (!r.still || !r.body.isSleeping())) { writePose(r, _v.lerpVectors(r.p0, r.p, k).clone(), _q2.slerpQuaternions(r.q0, r.q, k)); r.still = r.body.isSleeping() && r.p0.equals(r.p); }
      return n;
    },
    /** Déplacement demandé par un script : l'objet glisse le long des murs. Répond tout de suite, comme la physique classique. */
    slide(obj, delta, blocked, body) {
      const top = carrier(obj); let r = top === obj && recs.get(obj);
      if (top === obj && !r) { readGame(); r = recs.get(obj); }
      if (!r || !r.colliders.length) { obj.position.add(delta); return; }
      const { p } = poseOf(obj); if (p.distanceToSquared(r.at) > 1e-12 || !r.driven) { r.driven = true; readGame(); }
      if (!r.dynamic && !r.body.isKinematic()) r.body.setBodyType(R.RigidBodyType.KinematicPositionBased, true);
      fresh();
      ctrl.computeColliderMovement(r.colliders[0], delta, R.QueryFilterFlags.EXCLUDE_SENSORS, undefined, c => c.parent() !== r.body && (c.parent() == null || c.parent().handle !== r.body.handle));
      const mv = ctrl.computedMovement();
      for (const ax of ['x', 'y', 'z']) if (Math.abs(mv[ax] - delta[ax]) > Math.max(1e-4, Math.abs(delta[ax]) * 0.2)) { if (delta[ax]) blocked[ax] = true; }
      if (body && delta.y < 0 && blocked.y) body.grounded = true;
      if (game.hit) for (let i = 0; i < ctrl.numComputedCollisions(); i++) { const c = ctrl.computedCollision(i), o = c && c.collider && byCollider.get(c.collider.handle); if (o) game.hit(obj, o); }
      _v.set(mv.x, mv.y, mv.z); r.p.add(_v); r.p0.add(_v); r.body.setTranslation(r.p, true); moved = true; r.still = false;
      const shown = poseOf(obj).p.clone().add(_v); writePose(r, shown, pose.q.clone());
    },
    /** Deux objets se touchent-ils vraiment (leurs formes, pas leurs boîtes) ? null si l'un des deux n'a pas de forme. */
    touch(a, b, margin) {
      const ra = recs.get(carrier(a)), rb = recs.get(carrier(b)); if (!ra || !rb || ra === rb || !ra.colliders.length || !rb.colliders.length) return null;
      fresh();
      for (const x of ra.colliders) for (const y of rb.colliders) if (x.contactCollider(y, margin)) return true;
      return false;
    },
    /** Les contacts en cours : f(a, b). */
    contacts(f) {
      const seen = new Set();
      for (const r of recs.values()) if (r.dynamic) for (const c of r.colliders) world.contactPairsWith(c, o => {
        const b = byCollider.get(o.handle), k = Math.min(c.handle, o.handle) + '|' + Math.max(c.handle, o.handle); if (!b || b === r.obj || seen.has(k)) return; seen.add(k);
        world.contactPair(c, o, m => { for (let i = 0; i < m.numContacts(); i++) if (m.contactDist(i) < 0.01) { f(r.obj, b); return; } });
      });
    },
    /** Terrain creusé : sa forme est refaite au plus dix fois par seconde. */
    terrainChanged(obj) { const r = recs.get(obj); if (r && !r.dirty) r.dirty = ticks + 6; },
    dispose() { ctrl.free && ctrl.free(); queue.free(); world.free(); recs.clear(); byCollider.clear(); }
  };
}
