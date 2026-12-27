import assert from 'node:assert/strict';
import test from 'node:test';
import * as THREE from 'three';
import { COCKPITS } from '../src/cockpits.js';
import { CAR, useVehicle, VEHICLES } from '../src/garage.js';

// A canvas that takes everything and draws nothing
const pen = new Proxy(() => pen, { get: (_, key) => (key === Symbol.toPrimitive ? () => 0 : key === 'data' ? new Uint8ClampedArray(4) : pen), set: () => true });
globalThis.document ??= { createElement: () => ({ width: 0, height: 0, style: {}, getContext: () => pen }) };
const { Cabin, EYE } = await import('../src/cabin.js');

function build(slug, plain = false) {
  useVehicle(slug);
  const kept = COCKPITS[slug];
  if (plain) delete COCKPITS[slug];
  try {
    const cabin = new Cabin();
    cabin.root.updateMatrixWorld(true);
    return cabin;
  } finally { COCKPITS[slug] = kept; }
}
const meshes = (cabin, without = []) => {
  const list = [];
  cabin.room.traverse((o) => { if (o.isMesh && !without.includes(o)) list.push(o); });
  return list;
};
const eye = () => new THREE.Vector3(EYE.x, EYE.y, EYE.z).setY(EYE.y + CAR.rideHeight);

/** How high the dashboard reaches in the driver's view, by degrees to the right. */
function skyline(cabin) {
  const from = eye();
  const line = new Map();
  const [a, b, p] = [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()];
  for (const mesh of meshes(cabin)) {
    const { position } = mesh.geometry.attributes;
    const index = mesh.geometry.index?.array;
    const count = index?.length ?? position.count;
    const get = (i, v) => v.fromBufferAttribute(position, index ? index[i] : i).applyMatrix4(mesh.matrixWorld);
    for (let i = 0; i < count; i += 3) for (let k = 0; k < 3; k++) {
      get(i + k, a);
      get(i + ((k + 1) % 3), b);
      const steps = Math.ceil(a.distanceTo(b) / 0.01) || 1;
      for (let s = 0; s <= steps; s++) {
        p.lerpVectors(a, b, s / steps).sub(from);
        if (p.x < 0.25 || p.y > -0.12) continue; // behind the wheel's rim; the pillars, which are the same in all
        const at = Math.round((Math.atan2(p.z, p.x) * 180) / Math.PI);
        line.set(at, Math.max(line.get(at) ?? -90, (Math.atan2(p.y, Math.hypot(p.x, p.z)) * 180) / Math.PI));
      }
    }
  }
  return line;
}

test('all ten vehicles have an interior of their own', () => {
  assert.equal(VEHICLES.length, 10);
  assert.deepEqual(Object.keys(COCKPITS).sort(), VEHICLES.map((v) => v.slug).sort());
  assert.equal(new Set(Object.values(COCKPITS).map((c) => JSON.stringify([c.dash, c.climate, c.screen]))).size, 10);
  for (const { slug, class: kind } of VEHICLES) {
    const { gear, wheel, trim, console: middle } = COCKPITS[slug];
    assert.equal(gear, { 'ford-f150': 'column', 'chevrolet-silverado-1500': 'column', 'ram-1500': 'dial' }[slug] ?? 'lever');
    assert.equal(Boolean(middle.bench), kind === 'pickup', slug);
    assert.ok(wheel.hub.length === 3 && trim.cloth && trim.upper && trim.lower);
  }
});

for (const { slug } of VEHICLES) {
  test(`${slug}: road, gauges, screen and mirrors stay in sight`, () => {
    const [mine, plain] = [build(slug), build(slug, true)];
    assert.ok(mine.layout && !plain.layout);
    const [now, before] = [skyline(mine), skyline(plain)];
    for (let at = -40; at <= 60; at++) assert.ok((now.get(at) ?? -90) <= (before.get(at) ?? -90) + 0.3, `${at} degrees: ${now.get(at)} over ${before.get(at)}`);

    // Nothing but the steering wheel in front of the gauges and the center screen
    const from = eye();
    const list = meshes(mine, [mine.wheel]);
    const ray = new THREE.Raycaster();
    const first = (target) => {
      ray.set(from, target.clone().sub(from).normalize());
      return ray.intersectObjects(list, false).find((hit) => hit.object.material.visible !== false);
    };
    for (const [mesh, name] of [[mine.screen.mesh, 'screen'], [mine.display.mesh, 'speed']]) {
      mesh.geometry.computeBoundingBox();
      const { min, max } = mesh.geometry.boundingBox;
      for (const x of [0.04, 0.5, 0.96]) for (const y of [0.04, 0.5, 0.96]) {
        const target = new THREE.Vector3(min.x + (max.x - min.x) * x, min.y + (max.y - min.y) * y, 0).applyMatrix4(mesh.matrixWorld);
        const hit = first(target);
        assert.ok(hit && hit.distance > from.distanceTo(target) - 0.004, `${name} at ${x}, ${y}`);
      }
    }
    for (const needle of mine.needles) {
      const target = needle.getWorldPosition(new THREE.Vector3());
      assert.ok(first(target).distance > from.distanceTo(target) - 0.008, 'dial');
    }
    // The three mirrors, from the ground up in a sedan
    for (const [x, y, z] of [[0.285, 1.318, 0], [0.7, 0.98, -1.02], [0.7, 0.98, 1.02]]) {
      const target = new THREE.Vector3(x + CAR.ahead, y + CAR.seatHeight, z * mine.wide);
      const hits = (cabin) => { ray.set(from, target.clone().sub(from).normalize()); ray.far = from.distanceTo(target) - 0.03; const n = ray.intersectObjects(meshes(cabin), false).length; ray.far = Infinity; return n; };
      assert.ok(hits(mine) <= hits(plain), 'mirror');
    }
  });

  test(`${slug}: the gear selector follows D and R, and the picture is as big as ever`, () => {
    const cabin = build(slug);
    const turnTo = (reversing) => {
      for (let i = 0; i < 60; i++) cabin.update(0.05, { car: { mph: 0, speed: 0, throttle: 0, steer: 0, steerAngle: 0, reversing }, signals: { glows: () => false }, lightsOn: false, parkBrake: false, defrost: false, instruction: null, cloud: 0 });
      return cabin.shifter.rotation.z;
    };
    assert.ok(Math.abs(turnTo(false) - turnTo(true)) > 0.2);
    cabin.screen.mesh.geometry.computeBoundingBox();
    const size = cabin.screen.mesh.geometry.boundingBox.getSize(new THREE.Vector3());
    assert.ok(Math.abs(size.x - 0.26) < 1e-6 && Math.abs(size.y - 0.15) < 1e-6);
    // No more to draw than the plain interior
    assert.ok(meshes(cabin).length <= meshes(build(slug, true)).length + 2);
  });
}

test('a vehicle without an entry gets the interior of its class', () => {
  const cabin = build('ram-1500', true);
  assert.equal(cabin.layout, null);
  assert.equal(cabin.trim.cloth, '#7a5f49');
});
