import assert from 'node:assert/strict';
import test from 'node:test';
import * as THREE from 'three';
import { COCKPITS } from '../src/cockpits.js';
import { CAR, useVehicle, VEHICLES } from '../src/garage.js';

// A canvas that takes everything and draws nothing
const pen = new Proxy(() => pen, { get: (_, key) => (key === Symbol.toPrimitive ? () => 0 : key === 'data' ? new Uint8ClampedArray(4) : pen), set: () => true });
globalThis.document ??= { createElement: () => ({ width: 0, height: 0, style: {}, getContext: () => pen }) };
const { Cabin, EYE } = await import('../src/cabin.js');
const { backrow } = await import('../src/backrow.js');
const { Mirrors } = await import('../src/mirrors.js');

test('on a phone each mirror is drawn as often at 60 frames a second as at 35, never two in one frame', () => {
  const { oldest } = Mirrors.prototype;
  const drive = (fps) => {
    const list = ['center', 'left', 'right'].map((name) => ({ name, drawn: -Infinity, times: 0 }));
    let idle = 0;
    for (let i = 0; i < fps * 10; i++) {
      const due = oldest(list, (i * 1000) / fps, 45);
      assert.ok(due.length <= 1);
      if (due.length) due[0].times++;
      else idle++;
    }
    return { rates: list.map((m) => m.times / 10), idle: idle / (fps * 10) };
  };
  const [slow, fast] = [drive(35), drive(60)];
  for (const { rates } of [slow, fast]) assert.ok(Math.max(...rates) - Math.min(...rates) < 0.2 && rates[0] > 11, `${rates}`);
  assert.ok(fast.rates[0] >= slow.rates[0]);
  assert.deepEqual(oldest([], 0, 45), []);
  const two = [{ drawn: 0 }, { drawn: 20 }];
  assert.deepEqual(oldest(two, 30, 45), []);
  assert.equal(oldest(two, 50, 45)[0], two[0]);
});

/** plain: with the interior of its class; bare: with its own, but the plain roof and pillars. */
function build(slug, plain = false, bare = false) {
  useVehicle(slug);
  const kept = COCKPITS[slug];
  if (plain) delete COCKPITS[slug];
  if (bare) COCKPITS[slug] = { ...kept, roof: undefined };
  try {
    const cabin = new Cabin();
    cabin.root.updateMatrixWorld(true);
    return cabin;
  } finally { COCKPITS[slug] = kept; }
}
const meshes = (cabin, without = []) => {
  const list = [];
  cabin.room.traverse((o) => { if (o.isMesh && o.layers.mask) list.push(...(o.userData.rig ? pieces(o) : [o])); });
  return list.filter((o) => !without.includes(o.userData.of ?? o));
};
/** What a rig draws at once, as the meshes that it was made from. */
const pieces = (whole) => whole.userData.rig.map((mesh, i) => {
  const { position, piece } = whole.geometry.attributes;
  const from = piece.array.indexOf(i);
  const to = piece.array.lastIndexOf(i) + 1;
  const one = new THREE.Mesh(new THREE.BufferGeometry().setAttribute('position', new THREE.BufferAttribute(position.array.slice(from * 3, to * 3), 3)), whole.material);
  one.matrixWorld.copy(mesh.matrixWorld);
  one.userData.of = mesh;
  return one;
});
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
        if (p.x < 0.25 || p.y > -0.12) continue; // behind the wheel's rim; the pillars, which are not the dashboard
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
    const [now, before] = [skyline(build(slug, false, true)), skyline(plain)];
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

/** How far from p the nearest surface of these meshes is. */
function gap(p, list) {
  const [a, b, c, near] = Array.from({ length: 4 }, () => new THREE.Vector3());
  const face = new THREE.Triangle(a, b, c);
  let least = Infinity;
  for (const mesh of list) {
    const { position } = mesh.geometry.attributes;
    const index = mesh.geometry.index?.array;
    for (let i = 0; i < (index?.length ?? position.count); i += 3) {
      [a, b, c].forEach((v, k) => v.fromBufferAttribute(position, index ? index[i + k] : i + k).applyMatrix4(mesh.matrixWorld));
      least = Math.min(least, face.closestPointToPoint(p, near).distanceTo(p));
    }
  }
  return least;
}
const cornersOf = (mesh) => Array.from({ length: mesh.geometry.attributes.position.count }, (_, i) => new THREE.Vector3().fromBufferAttribute(mesh.geometry.attributes.position, i).applyMatrix4(mesh.matrixWorld));

test('every side mirror is held by the car: its mount goes from the door to its shell', () => {
  for (const { slug } of VEHICLES) {
    const cabin = build(slug);
    const mirrors = new Mirrors(false);
    mirrors.root.updateMatrixWorld(true);
    for (const [name, side] of [['left', -1], ['right', 1]]) {
      const { housing } = mirrors.all[name];
      const shell = cornersOf(new THREE.Mesh(housing)).map((p) => p.z * side);
      const own = new Set(cornersOf(new THREE.Mesh(housing)).map((p) => p.toArray().map((v) => v.toFixed(5)).join()));
      const mount = cornersOf(mirrors.stand).filter((p) => p.z * side > 0.5 && !own.has(p.toArray().map((v) => v.toFixed(5)).join()));
      const [inner, outer] = [Math.min, Math.max].map((pick) => pick(...mount.map((p) => p.z * side)));
      const root = mount.filter((p) => p.z * side < inner + 0.005);
      assert.ok(Math.min(...root.map((p) => gap(p, meshes(cabin)))) < 0.02, `${slug}, ${name}: on the door`);
      assert.ok(outer > Math.min(...shell), `${slug}, ${name}: into the shell`);
    }
  }
});

test('the back row: three seats with headrests, belts and buckles, low enough to see over', () => {
  const looks = new Set();
  for (const { slug, class: kind } of VEHICLES) {
    const { trim, seat, rear } = COCKPITS[slug];
    const parts = backrow({ trim, seat, rear }, kind);
    looks.add(JSON.stringify([trim.cloth, seat, rear]));
    assert.equal(parts.filter(([, color]) => color === '#c42a1c').length, 4, `${slug}: red buttons`);
    let triangles = 0;
    for (const [g] of parts) {
      triangles += (g.index?.count ?? g.attributes.position.count) / 3;
      assert.ok(g.attributes.position.array.every(Number.isFinite), slug);
      g.computeBoundingBox();
      assert.ok(Math.abs(g.boundingBox.min.z) < 0.81 && g.boundingBox.max.z < 0.81, `${slug}: within the doors`);
    }
    assert.ok(triangles < 16000, `${slug}: ${triangles} triangles`);
    // Between the headrests the driver still sees out of the back
    const list = meshes(build(slug));
    const ray = new THREE.Raycaster();
    for (const z of [-0.2, 0.2]) {
      const to = new THREE.Vector3(-1.33 + CAR.ahead, 1.16 + CAR.seatHeight, z * CAR.width / 1.8).sub(eye()).normalize();
      ray.set(eye(), to);
      assert.deepEqual(ray.intersectObjects(list, false).filter((h) => h.distance < 1.5 && h.object.geometry.attributes.color).length, 0, `${slug}: out of the back at ${z}`);
    }
  }
  assert.equal(looks.size, 10);
});

test('the roof and the pillars: a flat roof line, belts, visors, and colors by the photos', () => {
  const looks = new Set();
  for (const { slug, class: kind } of VEHICLES) {
    const { trim, roof } = COCKPITS[slug];
    looks.add(JSON.stringify([trim.pillar, trim.lining, roof]));
    assert.equal(Boolean(roof.grab), kind === 'pickup', `${slug}: a handle to climb up by`);
    // The road ahead and the way out of the side windows stay free
    const list = meshes(build(slug));
    const ray = new THREE.Raycaster();
    for (const [degrees, up] of [[0, 0], [0, 6], [-15, 0], [-15, 6], [20, 0], [35, 4], [-45, 0], [-60, 0], [-45, 8], [70, 4]]) {
      const [a, b] = [degrees, up].map((d) => (d * Math.PI) / 180);
      ray.set(eye(), new THREE.Vector3(Math.cos(a) * Math.cos(b), Math.sin(b), Math.sin(a) * Math.cos(b)));
      const hits = ray.intersectObjects(list, false).filter((hit) => hit.object.geometry.attributes.color && hit.distance < 2);
      assert.deepEqual(hits.map((hit) => hit.point.toArray().map((v) => +v.toFixed(2))), [], `${slug}: ${degrees} degrees, ${up} up`);
    }
  }
  assert.equal(looks.size, 10);
});

test('a vehicle without an entry gets the interior of its class', () => {
  const cabin = build('ram-1500', true);
  assert.equal(cabin.layout, null);
  assert.equal(cabin.trim.cloth, '#7a5f49');
});
