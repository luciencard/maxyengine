// Quatre roues à rayons Rapier. L'avant d'un objet MaxyEngine est son axe +Z.
import * as THREE from 'three';

const clamp = (n, lo, hi) => Math.min(hi, Math.max(lo, Number.isFinite(+n) ? +n : 0));
const axle = new THREE.Vector3(-1, 0, 0);
export function vehicle(R, world, r, options = {}) {
  const { obj, body } = r, scale = obj.getWorldScale(new THREE.Vector3());
  if (!r.dynamic || !r.colliders.length || !scale.x || !scale.y || !scale.z) return null;
  // Mesures en mètres dans le repère du châssis, même s'il est déjà tourné.
  const frame = new THREE.Matrix4().compose(r.p, r.q, new THREE.Vector3(1, 1, 1)).invert();
  const bounds = new THREE.Box3(), box = new THREE.Box3(), mat = new THREE.Matrix4();
  obj.updateWorldMatrix(true, true);
  obj.traverse(o => {
    if (!o.isMesh || o.userData.fx) return;
    if (!o.geometry.boundingBox) o.geometry.computeBoundingBox();
    bounds.union(box.copy(o.geometry.boundingBox).applyMatrix4(mat.multiplyMatrices(frame, o.matrixWorld)));
  });
  if (bounds.isEmpty()) return null;
  const size = bounds.getSize(new THREE.Vector3()), center = bounds.getCenter(new THREE.Vector3());
  const radius = clamp(options.radius ?? Math.min(size.x * 0.19, size.z * 0.12), 0.05, 5);
  const travel = clamp(options.suspension ?? radius * 0.9, 0.06, 3);
  const grip = clamp(options.grip ?? 2.2, 0.05, 10), power = clamp(options.power ?? 8, 0, 50);
  const limit = clamp(options.maxSpeed ?? 42, 1, 200), mass = Math.max(0.001, body.mass());
  const car = world.createVehicleController(body);
  car.indexUpAxis = 1; car.setIndexForwardAxis = 2;
  const mount = new THREE.Group(), wheels = [], points = [];
  mount.userData.isFx = true;
  mount.scale.set(1 / scale.x, 1 / scale.y, 1 / scale.z);
  const tyre = new THREE.CylinderGeometry(radius, radius, 0.64 * radius, 24).rotateZ(Math.PI / 2);
  const rim = new THREE.BoxGeometry(0.67 * radius, radius * 1.2, radius * 0.26);
  const rubber = new THREE.MeshStandardMaterial({ color: 0x202127, roughness: 0.93 });
  const metal = new THREE.MeshStandardMaterial({ color: 0x9da5af, metalness: 0.6 });
  for (let i = 0; i < 4; i++) {
    const p = new THREE.Vector3(center.x + (i % 2 ? 1 : -1) * size.x * 0.48, bounds.min.y + travel, center.z + (i < 2 ? 1 : -1) * size.z * 0.35);
    points.push(p);
    car.addWheel(p, { x: 0, y: -1, z: 0 }, axle, travel, radius);
    car.setWheelMaxSuspensionTravel(i, travel * 0.8);
    car.setWheelSuspensionStiffness(i, 25 / travel);
    car.setWheelSuspensionCompression(i, 4); car.setWheelSuspensionRelaxation(i, 5);
    car.setWheelMaxSuspensionForce(i, mass * 20);
    car.setWheelFrictionSlip(i, grip);
    const wheel = new THREE.Mesh(tyre, rubber), hub = new THREE.Mesh(rim, metal);
    wheel.userData.fx = hub.userData.fx = true; wheel.castShadow = true;
    wheel.add(hub); mount.add(wheel); wheels.push(wheel);
  }
  if (options.wheels !== false) obj.add(mount);
  let throttle = 0, steer = 0, brake = 0, hand = false, angle = 0, speed = 0, contacts = 0;
  const damp = body.angularDamping();
  body.setAngularDamping(Math.max(0.8, damp));
  // Les roues et le châssis doivent montrer le même instant entre deux pas physiques.
  const last = new Float64Array(12), next = new Float64Array(12);
  for (let i = 0; i < 4; i++) last[i] = next[i] = travel;
  function show(k = 1) {
    const at = i => last[i] + (next[i] - last[i]) * k;
    for (let i = 0; i < 4; i++) {
      const w = wheels[i];
      w.position.copy(points[i]); w.position.y -= at(i);
      w.rotation.set(at(4 + i), at(8 + i), 0, 'YXZ');
    }
  }
  show();
  return {
    car, wheels, get speed() { return speed; }, get grounded() { return contacts > 0; },
    drive(gas, turn = 0, stop = 0, parking = false) {
      throttle = clamp(gas, -1, 1); steer = clamp(turn, -1, 1); brake = clamp(stop, 0, 1); hand = !!parking;
      if (throttle || steer || brake || hand) body.wakeUp();
    },
    step(dt) {
      last.set(next);
      if (body.isSleeping()) { speed = 0; return; }
      const goal = steer * 0.52 / (1 + Math.abs(speed) * 0.09);
      angle += clamp(goal - angle, -2.6 * dt, 2.6 * dt);
      const force = throttle * power * mass * 0.25 * clamp(1 - Math.max(0, Math.sign(throttle) * speed) / limit, 0, 1);
      for (let i = 0; i < 4; i++) {
        const locked = hand && i >= 2;
        car.setWheelSteering(i, i < 2 ? angle : 0);
        car.setWheelEngineForce(i, locked || brake ? 0 : force);
        car.setWheelBrake(i, mass * dt * (locked ? 6 : brake * 3.5 + (throttle ? 0 : 0.04)));
        car.setWheelFrictionSlip(i, locked ? grip * 0.45 : grip);
      }
      // Rapier exclut le châssis. Ne pas relire ses colliders pendant la requête du contrôleur.
      car.updateVehicle(dt, R.QueryFilterFlags.EXCLUDE_SENSORS);
      contacts = 0;
      for (let i = 0; i < 4; i++) {
        if (car.wheelIsInContact(i)) contacts++;
        next[i] = car.wheelSuspensionLength(i) ?? travel;
        next[4 + i] = car.wheelRotation(i); next[8 + i] = i < 2 ? angle : 0;
      }
      speed = car.currentVehicleSpeed();
    },
    show,
    dispose() {
      mount.removeFromParent(); tyre.dispose(); rim.dispose(); rubber.dispose(); metal.dispose();
      body.setAngularDamping(damp); world.removeVehicleController(car);
    }
  };
}
