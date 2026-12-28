// Poupée de chiffon : les capsules suivent les segments du squelette au moment de la chute.
// Le corps du personnage est désactivé tant que ses os sont simulés.
import * as THREE from 'three';

const V = THREE.Vector3, Q = THREE.Quaternion, up = new V(0, 1, 0);
const duration = t => Number.isFinite(+t) ? Math.max(0, +t) : 0.25;
// Les coques touchent le décor (et tout le reste), mais jamais une autre partie de poupée : une grosse tête n'écarte pas les bras
const SHELL = (0x8000 << 16 | 0x7fff) >>> 0;
/** Points de la peau portés surtout par chaque os, dans le monde : la vraie grosseur du corps, même celle d'un personnage à grosse tête. */
function skin(obj) {
  const out = new Map(), p = new V();
  obj.traverse(m => {
    if (!m.isSkinnedMesh || !m.visible) return;
    const g = m.geometry.attributes, n = g.position.count, step = Math.max(1, Math.floor(n / 3000));
    if (!g.skinIndex || !g.skinWeight) return;
    for (let i = 0; i < n; i += step) {
      let k = 0; for (let j = 1; j < 4; j++) if (g.skinWeight.getComponent(i, j) > g.skinWeight.getComponent(i, k)) k = j;
      const b = m.skeleton.bones[g.skinIndex.getComponent(i, k)]; if (!b) continue;
      m.getVertexPosition(i, p).applyMatrix4(m.matrixWorld); if (!out.has(b)) out.set(b, []); out.get(b).push(p.clone());
    }
  });
  return out;
}
export function ragdoll(R, world, obj, root, velocity, push) {
  obj.updateWorldMatrix(true, true);
  const parts = new Map(), bones = [];
  obj.traverse(o => { if (o.isBone) bones.push(o); });
  const position = o => o.getWorldPosition(new V());
  const local = (b, p) => p.clone().sub(b.translation()).applyQuaternion(new Q().copy(b.rotation()).invert());
  const initial = position(obj), feet = new THREE.Box3().setFromObject(obj);
  const points = skin(obj);
  const base = initial.y - (feet.isEmpty() ? initial.y : feet.min.y);
  for (const bone of bones) {
    if (parts.size >= 48 || /finger|thumb|index|pinky|ring|middle|twist|toe|eye|jaw/i.test(bone.name)) continue;
    const start = position(bone), tips = bone.children.filter(c => c.isBone);
    const tip = tips.find(c => /spine|neck|head/i.test(c.name)) || tips[0];
    let dir = tip && position(tip).sub(start);
    if (!dir && /head|hand|foot/i.test(bone.name) && bone.parent.isBone) dir = start.clone().sub(position(bone.parent)).multiplyScalar(0.4);
    if (!dir || dir.length() < 0.025) continue;
    let ancestor = bone.parent;
    while (ancestor && !parts.has(ancestor)) ancestor = ancestor.parent;
    if (!ancestor && parts.size) continue;
    const length = dir.length(), center = start.clone().addScaledVector(dir, 0.5);
    const rot = new Q().setFromUnitVectors(up, dir.normalize());
    const radius = Math.min(0.18, length * (/spine|hips|head/i.test(bone.name) ? 0.42 : 0.19));
    const body = world.createRigidBody(R.RigidBodyDesc.dynamic().setTranslation(center.x, center.y, center.z).setRotation(rot)
      .setAngularDamping(3).setLinearDamping(1.5).setCcdEnabled(true).setAdditionalSolverIterations(4));
    world.createCollider(R.ColliderDesc.capsule(length / 2 - radius, radius).setFriction(0.85).setRestitution(0).setMass(Math.max(0.15, length * radius * 80)), body);
    // Coque mesurée sur la peau de cet os et des petits os qui en dépendent (cheveux, yeux, doigts)
    const own = [...(points.get(bone) || [])]; bone.traverse(c => { if (c !== bone && points.has(c) && /finger|thumb|index|pinky|ring|middle|twist|toe|eye|jaw|hair/i.test(c.name)) own.push(...points.get(c)); });
    if (own.length > 7) {
      const inv = rot.clone().invert(), box = new THREE.Box3().setFromPoints(own.map(q => q.sub(center).applyQuaternion(inv))), s = box.getSize(new V()), c = box.getCenter(new V());
      const r = Math.min(Math.max(s.x, s.z), Math.sqrt(s.x * s.z) * 1.25) * 0.46;
      if (r > radius * 1.15 && r < 1.5) world.createCollider(R.ColliderDesc.capsule(Math.max(0.001, s.y / 2 - r), r).setTranslation(c.x, c.y, c.z).setFriction(0.9).setRestitution(0).setMass(0.01).setCollisionGroups(SHELL), body);
    }
    const parent = parts.get(ancestor);
    if (parent) {
      const j = world.createImpulseJoint(R.JointData.spherical(local(parent.body, start), local(body, start)), parent.body, body, true);
      j.setContactsEnabled(false);
    }
    const v = new V().copy(velocity || new V()).add(push);
    body.setLinvel(v, true);
    parts.set(bone, { bone, body, start, anchor: local(body, start), offset: rot.invert().multiply(bone.getWorldQuaternion(new Q())),
      pos: bone.position.clone(), rot: bone.quaternion.clone(), fallen: new V(), turn: new Q() });
  }
  const remove = () => { for (const p of parts.values()) if (p.body.isValid()) world.removeRigidBody(p.body); };
  if (parts.size < 2) { remove(); return null; }
  root?.setEnabled(false);
  let down = true, elapsed = 0, fade = 0;
  const restore = () => { for (const p of parts.values()) { p.bone.position.copy(p.pos); p.bone.quaternion.copy(p.rot); } };
  const parentQ = new Q();
  const point = p => p.fallen.copy(p.anchor).applyQuaternion(p.body.rotation()).add(p.body.translation());
  function pose() {
    for (const p of parts.values()) {
      const b = p.bone, par = b.parent;
      p.turn.copy(p.body.rotation()).multiply(p.offset).premultiply(par.getWorldQuaternion(parentQ).invert());
      par.worldToLocal(point(p));
      b.position.copy(p.fallen); b.quaternion.copy(p.turn);
    }
  }
  pose();
  return {
    parts, get down() { return down; },
    stand(seconds) {
      if (!down) return;
      down = false; fade = duration(seconds);
      // Ramener l'origine sous le bassin avant le fondu, sans perdre le déplacement de la chute.
      const hip = parts.values().next().value;
      const target = point(hip).clone().sub(hip.start).add(initial);
      const own = new Set([...parts.values()].map(p => p.body.handle));
      const ray = new R.Ray({ x: target.x, y: hip.fallen.y + 0.4, z: target.z }, { x: 0, y: -1, z: 0 });
      const ground = world.castRay(ray, 10, true, undefined, undefined, undefined, root, c => !own.has(c.parent()?.handle) && !c.isSensor());
      target.y = ground ? ray.origin.y - ground.timeOfImpact + base : initial.y;
      obj.position.copy(obj.parent.worldToLocal(target));
      pose(); remove(); restore();
      if (root?.isValid()) { root.setEnabled(true); root.setAngvel(new V(), true); root.setLinvel(new V(), true); }
    },
    before() { if (!down) restore(); },
    after(dt) {
      if (down) { pose(); return false; }
      elapsed += dt;
      if (elapsed >= fade) return true;
      const t = elapsed / fade, weight = 1 - t * t * (3 - 2 * t);
      for (const p of parts.values()) { p.bone.position.lerp(p.fallen, weight); p.bone.quaternion.slerp(p.turn, weight); }
      return false;
    },
    dispose() { if (down) { remove(); if (root?.isValid()) root.setEnabled(true); } restore(); }
  };
}
// Mélangeur des modèles animés. Une nouvelle transition repart des poids réellement affichés.
export function animations(m, clips) {
  const active = new Map();
  let elapsed = 0, fade = 0, key = '';
  const find = name => clips.find(c => c.name === name) || clips.find(c => c.name.toLowerCase() === String(name).toLowerCase());
  function weights() {
    const t = fade ? Math.min(1, elapsed / fade) : 1, k = t * t * (3 - 2 * t);
    for (const [a, v] of active) {
      if (t === 1 && !v.keep) { a.stop(); active.delete(a); continue; }
      a.setEffectiveWeight(v.from + k * (v.to - v.from));
    }
  }
  function blend(first, second, amount, seconds, once = false) {
    const one = find(first), two = second ? find(second) : null;
    if (!one || (second && !two)) return false;
    const f = two && two !== one ? THREE.MathUtils.clamp(+amount || 0, 0, 1) : 0;
    const next = one.uuid + (two?.uuid || '') + once;
    const a = m.mixer.clipAction(one), b = two && two !== one ? m.mixer.clipAction(two) : null;
    if (next !== key) {
      if (!active.size && m.action?.enabled) active.set(m.action, {});
      for (const [action, v] of active) {
        v.from = action.getEffectiveWeight(); v.to = 0; v.keep = false; action.stopFading();
      }
      elapsed = 0; fade = active.size ? duration(seconds) : 0; key = next;
      for (const action of b ? [a, b] : [a]) {
        if (!active.has(action) || action.paused || action.clampWhenFinished !== once) action.reset();
        action.clampWhenFinished = once;
        action.setLoop(once ? THREE.LoopOnce : THREE.LoopRepeat, once ? 1 : Infinity).play();
        active.set(action, { from: active.get(action)?.from || 0, to: 0, keep: true });
      }
      if (b) b.time = a.time * two.duration / Math.max(0.001, one.duration);
      m.action = a;
    }
    active.get(a).to = 1 - f;
    if (b) {
      active.get(b).to = f;
      const period = Math.max(0.001, one.duration * (1 - f) + two.duration * f);
      a.setEffectiveTimeScale(one.duration / period); b.setEffectiveTimeScale(two.duration / period);
    } else a.setEffectiveTimeScale(1);
    weights(); return true;
  }
  return {
    blend,
    state(speed, airborne, idle = 'Idle', walk = 'Walk', run = 'Run', jump = 'Jump', seconds = 0.2) {
      const v = Math.abs(+speed || 0);
      if (airborne && find(jump)) return blend(jump, '', 0, seconds, true);
      if (v < 0.1) return blend(idle, '', 0, seconds);
      return blend(walk, find(run) ? run : '', (v - 1.5) / 4.5, seconds);
    },
    step(dt) { elapsed += dt; weights(); },
    clear() { for (const a of active.keys()) a.stop().setEffectiveWeight(1).setEffectiveTimeScale(1); active.clear(); key = ''; m.action = null; }
  };
}
