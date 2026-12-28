// Essais Rapier et three.js en mémoire, sans fenêtre.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as T from 'three';
import { loadRapier, rapierWorld } from '../renderer/sc3d-rapier.js';
import { animations } from '../renderer/sc3d-ragdoll.js';
const R = await loadRapier();
function game() {
  const scene = new T.Scene(), objects = new Map(), bodies = new Map();
  function cube(id, y, scale, dynamic) {
    const o = new T.Mesh(new T.BoxGeometry(), new T.MeshBasicMaterial());
    o.position.y = y; o.scale.set(...scale); o.userData = { id, def: { kind: 'cube', collider: true, mesh: {} } };
    scene.add(o); objects.set(id, o);
    if (dynamic) bodies.set(o, { v: new T.Vector3(), grounded: false, gravity: 1, bounce: 0 });
    return o;
  }
  cube('sol', -0.5, [400, 1, 400], false);
  const obj = cube('auto', 1, [1.8, 0.55, 3.6], true);
  const w = rapierWorld(R, { objects, bodies, gravity: () => 9.81 });
  const run = (seconds, fps = 60) => { for (let i = 0; i < Math.round(seconds * fps); i++) w.step(1 / fps); };
  return { w, run, obj, objects, bodies, scene };
}
function track(fps) {
  const { w, run, obj } = game();
  try {
    assert.ok(w.vehicle(obj)); const car = w.cars.get(obj);
    run(1, fps);
    assert.equal(car.car.numWheels(), 4);
    assert.ok(car.grounded && obj.position.y > 0.4, 'suspension ' + obj.position.y);
    car.drive(1); run(2, fps);
    assert.ok(obj.position.z > 6, 'avance ' + obj.position.z);
    car.drive(0.4, 0.4); run(1, fps);
    assert.ok(Math.abs(obj.position.x) > 0.5, 'direction ' + obj.position.x);
    const path = [...obj.position, ...obj.quaternion];
    car.drive(0, 0, 1); run(2, fps);
    assert.ok(Math.abs(car.speed) < 0.5, 'frein ' + car.speed);
    return path;
  } finally { w.dispose(); }
}
test('roues, suspension, moteur, direction et frein identiques de 30 à 240 images/s', () => {
  const ref = track(60); for (const fps of [30, 144, 240]) assert.deepEqual(track(fps), ref);
});
test('adhérence, marche arrière, frein à main et retrait du contrôleur', () => {
  const { w, run, obj, objects } = game();
  try {
    assert.ok(w.vehicle(obj, { grip: 3 }));
    const c = w.cars.get(obj); run(1); c.drive(-1); run(1);
    assert.ok(obj.position.z < -1); assert.equal(c.car.wheelFrictionSlip(0), 3);
    c.drive(0, 0, 0, true); run(0.1);
    assert.ok(c.car.wheelBrake(2) > c.car.wheelBrake(0)); assert.ok(c.car.wheelFrictionSlip(2) < 3);
    objects.delete('auto'); run(0.1); assert.equal(w.cars.size, 0); assert.equal(obj.children.length, 0);
  } finally { w.dispose(); }
});
test('squelette articulé, chute, reprise progressive et nettoyage', () => {
  const { w, obj, scene, objects } = game();
  try {
    assert.equal(w.ragdoll(obj), false);
    const hero = new T.Group(); hero.userData = { id: 'héros', def: { kind: 'model', collider: false } };
    hero.position.set(6, 2, 0); scene.add(hero); objects.set('héros', hero);
    let parent = hero;
    for (const name of ['Hips', 'Spine', 'Neck', 'Head']) {
      const b = new T.Bone(); b.name = name; b.position.y = 0.4; parent.add(b); parent = b;
    }
    const hip = hero.children[0];
    assert.ok(w.ragdoll(hero, 1, 0, 0));
    const d = w.dolls.get(hero); assert.ok(d.parts.size >= 3);
    for (let i = 0; i < 120; i++) { w.step(1 / 60); w.beforeAnimation(); w.afterAnimation(1 / 60); }
    const p = hip.getWorldPosition(new T.Vector3());
    assert.ok(p.y < 1.5 && p.y > -0.1 && p.x > 6.3, p.toArray().join(','));
    assert.ok(hip.children[0].position.length() < 0.5);
    w.standUp(hero, 0.4);
    assert.equal(w.world.impulseJoints.len(), 0);
    for (let i = 0; i < 30; i++) { w.beforeAnimation(); w.afterAnimation(1 / 60); }
    assert.equal(w.dolls.size, 0); assert.equal(hip.position.y, 0.4); assert.ok(hero.position.x > 6.3);
    assert.ok(w.ragdoll(hero, 0, 0, 0)); objects.delete('héros'); w.step(1 / 60); assert.equal(w.dolls.size, 0);
  } finally { w.dispose(); }
});
test('poids continus, marche et course synchronisées, saut et retour au repos', () => {
  const o = new T.Group(), m = { mixer: new T.AnimationMixer(o) };
  const clips = ['Idle', 'Walk', 'Run', 'Jump'].map((n, i) => new T.AnimationClip(n, i === 2 ? 0.5 : 1, [new T.NumberKeyframeTrack('.position[x]', [0, 0.5], [i, i])]));
  const a = animations(m, clips), step = dt => { a.step(dt); m.mixer.update(dt); };
  a.state(0, false); step(0.1); a.state(3.75, false); step(0.1);
  assert.ok(Math.abs(o.position.x - 0.75) < 1e-5);
  a.state(3.75, false); step(0.1); assert.equal(o.position.x, 1.5);
  assert.ok(Math.abs(m.mixer.clipAction(clips[1]).time - m.mixer.clipAction(clips[2]).time * 2) < 1e-6);
  a.state(5, true); step(0.2); assert.equal(o.position.x, 3);
  a.state(0, false); step(0.2); assert.equal(o.position.x, 0);
  assert.equal(a.blend('absent', '', 0, 0), false);
  a.clear(); assert.equal(m.action, null);
});

test('modèle animé sur une plateforme, collision réactivée et retour au clip', () => {
  const { w, scene, objects, bodies } = game();
  try {
    const platform = new T.Mesh(new T.BoxGeometry(), new T.MeshBasicMaterial());
    platform.position.set(9, 0.5, 0); platform.scale.set(10, 1, 10); scene.add(platform);
    platform.userData = { id: 'socle', def: { kind: 'cube', collider: true, mesh: {} } }; objects.set('socle', platform);
    const model = new T.Group(); model.position.set(9, 3, 0); model.userData = { id: 'm', def: { kind: 'model', collider: true } };
    scene.add(model); objects.set('m', model); bodies.set(model, { v: new T.Vector3(), grounded: false, gravity: 1, bounce: 0 });
    const geom = new T.BoxGeometry(0.4, 1.8, 0.4).translate(0, 0.9, 0), indices = [], weights = [];
    for (let i = 0; i < geom.attributes.position.count; i++) {
      indices.push(geom.attributes.position.getY(i) > 1 ? 2 : 0, 0, 0, 0); weights.push(1, 0, 0, 0);
    }
    geom.setAttribute('skinIndex', new T.Uint16BufferAttribute(indices, 4)); geom.setAttribute('skinWeight', new T.Float32BufferAttribute(weights, 4));
    const mesh = new T.SkinnedMesh(geom, new T.MeshBasicMaterial()), bones = [];
    model.add(mesh);
    for (const name of ['Hips', 'Spine', 'Head']) {
      const b = new T.Bone(); b.name = name; b.position.y = bones.length ? 0.4 : 0.8;
      (bones.at(-1) || mesh).add(b); bones.push(b);
    }
    model.updateWorldMatrix(true, true); mesh.bind(new T.Skeleton(bones));
    const mixer = new T.AnimationMixer(model);
    mixer.clipAction(new T.AnimationClip('Repos', 1, [new T.NumberKeyframeTrack('Spine.rotation[z]', [0, 1], [0, 0.5])])).play();
    const simulate = n => { for (let i = 0; i < n; i++) { w.step(1 / 60); w.beforeAnimation(); mixer.update(1 / 60); w.afterAnimation(1 / 60); } };
    simulate(5);
    assert.ok(w.ragdoll(model, 1, 0, 0)); const root = w.recs.get(model).body;
    assert.equal(root.isEnabled(), false); simulate(110);
    assert.ok(bones[0].getWorldPosition(new T.Vector3()).y < 1.6);
    w.standUp(model, 0.25); assert.ok(root.isEnabled());
    assert.ok(Math.abs(model.position.y - 1) < 0.1, 'hauteur du socle ' + model.position.y);
    simulate(30);
    assert.equal(w.dolls.size, 0);
    assert.ok(Math.abs(bones[1].rotation.z - (mixer.time % 1) * 0.5) < 0.01);
  } finally { w.dispose(); }
});

test('un script JavaScript puis les blocs 3D pilotent le même châssis', async t => {
  const { w, obj, objects, bodies, run } = game();
  t.after(() => w.dispose());
  const { readFileSync } = await import('node:fs');
  const { EventEmitter } = await import('node:events');
  const runtime = new EventEmitter(), target = { getName: () => 'Voiture' };
  runtime.requestRedraw = () => {}; runtime.getSpriteTargetByName = () => target;
  let ext;
  const core = { THREE: T, collisionGrid: () => ({ objects: new Map() }) };
  const scratch = { Cast: { toString: String, toNumber: Number }, vm: { runtime }, extensions: { register(e) { ext = e; } },
    ArgumentType: {}, BlockType: { COMMAND: 'cmd' }, external: { importModule: url => url.endsWith('ragdoll.js') ? { animations } : core } };
  globalThis.window = globalThis; globalThis.addEventListener = globalThis.requestAnimationFrame = () => {};
  const interval = setInterval, timeout = setTimeout;
  globalThis.setInterval = (...args) => interval(...args).unref();
  globalThis.setTimeout = (f, ms, ...args) => ms === 20000 ? timeout(f, ms, ...args).unref() : timeout(f, ms, ...args);
  t.after(() => { globalThis.setInterval = interval; globalThis.setTimeout = timeout; });
  new Function('Scratch', 'location', readFileSync(new URL('../renderer/sc3d-ext.js', import.meta.url), 'utf8'))(scratch, { href: 'app://studio/' });
  const scripts = await import('../renderer/maxyjs.js');
  const W = window.__sc3d; Object.assign(W, { world: {}, running: true, objects, bodies, rapier: w });
  obj.name = 'Voiture'; bodies.delete(obj); w.step(1 / 60);
  const project = { type: '3d', scene: { objects: [{ id: 'auto', name: obj.name, script: 'pilote.js' }] } };
  const base = 'data:text/javascript,' + encodeURIComponent('export default class extends Maxy.Script { start() { this.drive(1); } } //');
  await scripts.start({ runtime, project, base }); t.after(() => scripts.stop());
  run(2); const util = { target }; assert.ok(ext.carSpeed({}, util) > 3);
  ext.driveCar({ G: 0, S: 0, B: 1, H: 0 }, util); run(2);
  assert.ok(Math.abs(Maxy.find('Voiture').vehicleSpeed) < 0.5);
});
