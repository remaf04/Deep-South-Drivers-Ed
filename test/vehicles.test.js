// The registry in vehicles.config.js, and the reader that makes a body out of any car model. Models here are made of boxes.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import * as CANNON from 'cannon-es';
import * as THREE from 'three';
import { CAR, resolve, useVehicle, vehicleOf, VEHICLES } from '../src/garage.js';
import { CLASSES } from '../src/vehicles.config.js';
import { cornerOf, isGlass, kindOf, lightOf } from '../src/nodenames.js';
import { readModel } from '../src/modelshape.js';
import { trafficShape, trianglesOf } from '../src/traffickit.js';
import { lockAt, MPH, STEP, Vehicle } from '../src/physics.js';

const near = (a, b, by = 0.02) => assert.ok(Math.abs(a - b) <= by, `${a}, not ${b}`);
const sedan = resolve({ id: 'some-sedan', class: 'sedan' });

// ---------------------------------------------------------------- the registry

test('an id and a class are enough', () => {
  for (const kind of Object.keys(CLASSES)) {
    const v = resolve({ id: 'new-one', class: kind });
    const { audio, ...numbers } = CLASSES[kind];
    for (const [key, value] of Object.entries(numbers)) assert.equal(v[key], value, key);
    assert.deepEqual(v.audio, { ...audio, recorded: { idle: audio.idle, ...audio.recorded } });
    assert.equal(v.filePath, 'models/new-one.glb');
    assert.equal(v.targetLength, v.length);
    assert.equal(v.isTraffic, false);
    assert.ok(v.castShadow && v.receiveShadow && v.shape.cabin.length === 4 && v.spokes.many >= 5 && v.rideHeight > 0.4);
  }
  assert.equal(resolve({ id: 'x', class: 'suv', maxSpeedMph: 90, targetLength: 4.9 }).maxSpeedMph, 90);
  assert.equal(resolve({ id: 'x', class: 'suv', targetLength: 4.9 }).length, CLASSES.suv.length);
});

test('mistakes in an entry are told by name', () => {
  assert.throws(() => resolve({ id: 'x', class: 'van' }), /x has no class out of sedan, suv, pickup/);
  assert.throws(() => resolve({ id: 'x', class: 'toString' }), /no class/);
  assert.throws(() => resolve({ id: 'My Car', class: 'suv' }), /can't be an id/);
  assert.throws(() => resolve({ id: 'x', class: 'suv', mass: 'heavy' }), /mass of x/);
  assert.equal(new Set(VEHICLES.map((v) => v.id)).size, VEHICLES.length);
});

/** Drives one that is not in the garage. */
function drive(v, act) {
  const own = CAR.slug;
  Object.assign(CAR, v);
  try { const car = new Vehicle(() => 0); car.reset(0, 0, 1, 0); return act(car); } finally { useVehicle(own); }
}
const FULL = { gas: 1, brake: 0, steer: 0 };

test('the engine stops at the top speed, and not before', () => {
  for (const top of [35, 60]) {
    drive(resolve({ id: 'x', class: 'sedan', maxSpeedMph: top }), (car) => {
      let most = 0;
      for (let t = 0; t < 40; t += STEP) { car.step(FULL); most = Math.max(most, car.speed * MPH); }
      assert.ok(most <= top + 0.3 && car.speed * MPH > top - 4, `${most.toFixed(1)} mph at most, ${(car.speed * MPH).toFixed(1)} in the end, for ${top}`);
    });
  }
});

test('a pickup is slower to get going and takes longer to stop than a sedan', () => {
  const seen = ['pickup', 'suv', 'sedan'].map((kind) => drive(resolve({ id: 'x', class: kind }), (car) => {
    let time = 0;
    while (car.speed * MPH < 50 && time < 30) { car.step(FULL); time += STEP; }
    const from = car.body.position.x;
    while (car.speed > 0.1) car.step({ gas: 0, brake: 1, steer: 0, pedal: true });
    return [time, car.body.position.x - from];
  }));
  for (const k of [0, 1]) assert.ok(seen[0][k] > seen[1][k] && seen[1][k] > seen[2][k], JSON.stringify(seen));
});

test('springs, tires, brakes and mass come from the entry', () => {
  const v = resolve({ id: 'x', class: 'suv', suspensionRestLength: 0.42, suspensionStiffness: 33, frictionSlip: 1.6, mass: 1900, maxSteerAngle: 0.4 });
  drive(v, (car) => {
    const [wheel] = car.vehicle.wheelInfos;
    assert.equal(wheel.suspensionRestLength, 0.42);
    assert.equal(wheel.suspensionStiffness, 33);
    assert.equal(wheel.frictionSlip, 1.6);
    assert.equal(car.body.mass, 1900);
    for (let t = 0; t < 2; t += STEP) car.step({ gas: 0, brake: 0, steer: 1, pedal: true });
    near(car.body.position.y, v.rideHeight, 0.04);
    near(Math.abs(car.steerAngle), 0.4, 0.001);
  });
  const stop = (force) => drive(resolve({ id: 'x', class: 'sedan', maxBrakeForce: force }), (car) => {
    while (car.speed * MPH < 40) car.step(FULL);
    const from = car.body.position.x;
    while (car.speed > 0.1) car.step({ gas: 0, brake: 1, steer: 0, pedal: true });
    return car.body.position.x - from;
  });
  assert.ok(stop(6000) > stop(11000) * 1.4);
});

test('every vehicle holds a tight corner, keeps its calm on a highway, and stays on its wheels', () => {
  for (const v of VEHICLES) {
    for (const grip of [1, 0.7]) {
      drive(v, (car) => {
        car.grip = grip;
        for (const w of car.vehicle.wheelInfos) w.frictionSlip = CAR.frictionSlip * grip;
        const reach = (mph) => { // m/s² in the later part of a turn at full lock
          car.reset(0, 0, 1, 0);
          const hold = (steer) => car.step({ gas: car.mph < mph ? 0.7 : 0, brake: 0, steer, wheel: true });
          for (let i = 0; i < 3000 && car.mph < mph; i++) hold(0);
          let [sum, n, before] = [0, 0, null];
          for (let i = 0; i < 110; i++) {
            hold(1);
            const now = Math.atan2(car.forward.z, car.forward.x);
            if (i > 50) { const d = now - before; sum += (Math.atan2(Math.sin(d), Math.cos(d)) / STEP) * car.speed; n++; }
            before = now;
          }
          return sum / n;
        };
        near(reach(25), v.cornerLateral * grip, 0.5);
        near(reach(60), v.maxLateral * grip, 0.35);
        for (const mph of [30, 45]) { // from lock to lock
          car.reset(0, 0, 1, 0);
          while (car.mph < mph) car.step(FULL);
          for (let i = 0; i < 360; i++) {
            const { mph: now } = car;
            car.step({ gas: now < mph ? 0.7 : 0, brake: 0, steer: Math.floor(i / 45) % 2 ? 1 : -1, wheel: true });
            const up = car.body.quaternion.vmult(new CANNON.Vec3(0, 1, 0)).y;
            const [f, u] = [car.forward, car.body.velocity];
            assert.ok(up > 0.98, `${v.slug} leans at ${mph} mph`);
            assert.ok(Math.abs(u.z * f.x - u.x * f.z) < car.speed * 0.25, `${v.slug} slides at ${mph} mph`);
          }
        }
      });
    }
    useVehicle(v.slug);
    for (let mph = 5, wide = 0; mph <= 90; mph++) { // faster is never tighter
      const radius = CAR.wheelbase / Math.tan(lockAt(mph / MPH));
      assert.ok(radius >= wide - 1e-9, `${v.slug} at ${mph} mph`);
      wide = radius;
    }
  }
  useVehicle('toyota-camry');
});

// ---------------------------------------------------------------- names

test('corners are found in every way of writing them', () => {
  const ways = [
    ['WheelFL', 'wheel_fl', 'front_left', 'FrontLeftWheel', 'Wheel_Front_L', 'left-front-wheel', 'car_ford_f150:WheelFL_tires', 'tire.FL', 'wheel_LF', 'WHEEL FL 01'],
    ['WheelFR', 'wheel_fr', 'front_right', 'FrontRightRim', 'car:bone_caliper_FR_cargo'],
    ['WheelBL', 'WheelRL', 'wheel_rl', 'rear_left', 'back_left', 'BackLeftTyre', 'wheelbl_details_wheelbl_None'],
    ['WheelBR', 'WheelRR', 'Wheel_RR', 'rear_right', 'wheel_BR_tyre'],
  ];
  ways.forEach((names, i) => { for (const n of names) assert.equal(cornerOf(n), i, n); });
  for (const n of ['Hood', 'controller', 'frame', 'mirror', 'wheel', 'blackrubber', 'Object_12']) assert.equal(cornerOf(n), null, n);
});

test('parts, glass and lights by their names', () => {
  for (const [name, kind] of [['WheelFL_tires', 'wheel'], ['front_left', 'wheel'], ['rims_01', 'wheel'], ['Ext_calliper', 'caliper'], ['bone_caliper_BL_cargo', 'caliper'], ['wheel_FL_caliper', 'caliper'],
    ['SteeringWheel', 'interior'], ['interior_03', 'interior'], ['SeatBelt_Geo', 'interior'], ['wheel_arch', null], ['spare_wheel', null], ['trim', null], ['primary', null], ['entire_body', null]]) assert.equal(kindOf([name]), kind, name);
  assert.equal(kindOf(['door', 'front_left']), null);
  for (const n of ['window', 'windiw', 'windiws', 'wwindows', 'Glass', 'WINDSHIELD', 'red_glass', 'windscreen']) assert.ok(isGlass(n), n);
  assert.ok(isGlass('material_7', { transmission: 0.9 }));
  assert.ok(!isGlass('CarPaint') && !isGlass('rewind'));
  for (const [name, role] of [['lights_brakes_glows', 'brake'], ['lights_reverse_glows', 'reverse'], ['Headlight_L', 'head'], ['lights_position_front_and_back_glows', 'tail'], ['lights_position_back_glows', 'tail'],
    ['TailLight', 'tail'], ['orange_light', 'turn'], ['FRONT_LIGHT', 'head'], ['R_Light', 'tail'], ['Light_SQ', 'light'], ['brake_disc', null], ['front_bumper', null]]) assert.equal(lightOf([name]), role, name);
});

// ---------------------------------------------------------------- the reader

const M = Object.fromEntries(['CarPaint', 'tire', 'rims', 'caliper_metal', 'windiws', 'glows', 'leather'].map((name) => [name, new THREE.MeshStandardMaterial({ name })]));
M.glows.emissive.set('#ffffff');
const clearcoat = new THREE.MeshPhysicalMaterial({ name: 'material_7', transmission: 1 });

/** A sedan of boxes, in metres, nose at +z as glTF has it. without: names to leave out. */
function boxCar({ without = /^$/, rename = (n) => n } = {}) {
  const root = new THREE.Group();
  const add = (name, g, material, x, y, z) => {
    if (without.test(name)) return;
    const mesh = new THREE.Mesh(g, material);
    mesh.position.set(x, y, z);
    const group = new THREE.Group();
    group.name = rename(name);
    group.add(mesh);
    root.add(group);
  };
  const box = (...size) => new THREE.BoxGeometry(...size);
  add('body', box(1.84, 0.8, 4.8), M.CarPaint, 0, 0.6, 0);
  add('cabin', box(1.5, 0.44, 2.2), M.CarPaint, 0, 1.22, -0.3);
  add('glasses', box(1.52, 0.3, 2.22), M.windiws, 0, 1.2, -0.3);
  add('quarter', box(1.53, 0.1, 0.3), clearcoat, 0, 1.2, -1);
  add('interior_seats', box(1.2, 0.4, 1), M.leather, 0, 0.8, 0);
  for (const [name, x, z] of [['FL', 0.8, 1.4], ['FR', -0.8, 1.4], ['BL', 0.8, -1.4], ['BR', -0.8, -1.4]]) { // left is +x when looking along +z
    const round = (r, w) => new THREE.CylinderGeometry(r, r, w, 32).rotateZ(Math.PI / 2);
    add(`Wheel${name}_tires`, round(0.33, 0.22), M.tire, x, 0.33, z);
    add(`Wheel${name}_detail`, round(0.22, 0.23), M.rims, x, 0.33, z);
    add(`bone_caliper_${name}`, box(0.08, 0.2, 0.1), M.caliper_metal, x * 0.95, 0.4, z + 0.12);
  }
  add('lights_brakes_glows', box(1.6, 0.1, 0.02), M.glows, 0, 0.85, -2.4);
  add('lights_reverse_glows', box(1.2, 0.1, 0.02), M.glows, 0, 0.7, -2.4);
  add('lights_front_glows', box(1.6, 0.1, 0.02), M.glows, 0, 0.7, 2.4);
  return root;
}
const wrapped = (car, act) => { const scene = new THREE.Group(); const holder = new THREE.Group(); holder.add(car); act(holder); scene.add(holder); return scene; };
const reach = (parts) => parts.reduce((b, { geometry }) => { geometry.computeBoundingBox(); return b.union(geometry.boundingBox); }, new THREE.Box3());

const EXPORTS = {
  'as glTF has it': () => {},
  'in centimetres': (h) => h.scale.setScalar(100),
  'at a hundredth of its size': (h) => h.scale.setScalar(0.01),
  'z up': (h) => { h.rotation.x = Math.PI / 2; h.scale.setScalar(0.01); },
  'z down': (h) => { h.rotation.x = -Math.PI / 2; },
  'nose at -z': (h) => { h.rotation.y = Math.PI; },
  'nose at +x': (h) => { h.rotation.y = Math.PI / 2; },
  'nose at -x, far from the middle': (h) => { h.rotation.y = -Math.PI / 2; h.position.set(40, -7, 12); },
  'x up': (h) => { h.rotation.z = -Math.PI / 2; },
};
for (const [how, act] of Object.entries(EXPORTS)) {
  test(`a model comes out the same ${how}`, () => {
    const body = readModel(wrapped(boxCar(), act), sedan);
    const box = reach(body.parts);
    near(box.max.x, 2.4); near(box.min.x, -2.4); near(box.max.z, 0.92); near(box.min.z, -0.92); near(box.max.y, 1.44); near(box.min.y, 0.2);
    assert.equal(body.wheels.length, 4);
    for (const parts of body.wheels) { const w = reach(parts); near(w.min.y, -0.33, 0.005); near(w.max.y, 0.33, 0.005); near(w.min.x + w.max.x, 0, 0.01); assert.equal(parts.length, 2); }
    // Brakes behind, headlights in front, and the calipers ahead of the hubs
    assert.ok(reach(body.lights.brake).max.x < -2.3 && reach(body.lights.head).min.x > 2.3, how);
    for (const parts of body.calipers) assert.ok(reach(parts).min.x > 0.05);
  });
}

test('a mirrored model keeps its outside out', () => {
  const body = readModel(wrapped(boxCar(), (h) => h.scale.set(-0.01, 0.01, 0.01)), sedan);
  const g = body.parts.find((p) => p.material.name === 'CarPaint').geometry;
  const [a, b, c, n] = [0, 1, 2, 3].map(() => new THREE.Vector3());
  for (let i = 0; i < g.index.count; i += 3) {
    [a, b, c].forEach((p, k) => p.fromBufferAttribute(g.attributes.position, g.index.getX(i + k)));
    n.fromBufferAttribute(g.attributes.normal, g.index.getX(i));
    assert.ok(b.sub(a).cross(c.sub(a)).dot(n) > 0);
  }
});

test('it is made as long as it should be', () => {
  near(reach(readModel(boxCar(), resolve({ id: 'x', class: 'sedan', length: 5, wheelbase: 2.9 })).parts).max.x, 2.5);
  near(reach(readModel(boxCar(), resolve({ id: 'x', class: 'sedan', targetLength: 5.1 })).parts).max.x, 2.55);
});

test('turn sets right what is guessed wrong', () => {
  assert.ok(reach(readModel(boxCar(), { ...sedan, turn: 180 }).lights.brake).min.x > 2.3);
});

test('no named corners, or all wheels in one mesh, are no trouble', () => {
  const one = readModel(boxCar({ rename: (n) => n.replace(/_?(FL|FR|BL|BR)/, '') }), sedan);
  assert.equal(one.wheels.length, 4);
  assert.ok(one.calipers.every((c) => c.length === 1));
  const joined = new THREE.Group();
  const car = boxCar({ without: /Wheel/ });
  joined.add(car);
  const positions = [];
  for (const [x, z] of [[0.8, 1.4], [-0.8, 1.4], [0.8, -1.4], [-0.8, -1.4]]) positions.push(...new THREE.CylinderGeometry(0.33, 0.33, 0.22, 32).rotateZ(Math.PI / 2).translate(x, 0.33, z).toNonIndexed().attributes.position.array);
  const all = new THREE.Mesh(new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute(positions, 3)), M.tire);
  all.name = 'tyres';
  joined.add(all);
  const body = readModel(joined, sedan);
  for (const parts of body.wheels) near(reach(parts).max.y, 0.33, 0.005);
});

test('lights have materials of their own, one kind for each', () => {
  const [one, other] = [readModel(boxCar(), sedan), readModel(boxCar(), sedan)];
  const materials = [one, other].flatMap(({ lights }) => ['brake', 'reverse', 'head'].map((k) => lights[k][0].material));
  assert.equal(new Set([M.glows, ...materials]).size, 7);
  materials[0].emissiveIntensity = 1.8;
  assert.ok(materials.slice(1).every((m) => m.emissiveIntensity === 0));
  assert.equal(M.glows.emissiveIntensity, 1);
});

test('glass is see-through without a second look at the scene', () => {
  const { parts } = readModel(boxCar(), sedan);
  for (const name of ['windiws', 'material_7']) {
    const { material } = parts.find((p) => p.material.name === name);
    assert.ok(material.isMeshPhysicalMaterial && material.transparent, name);
    assert.deepEqual([material.transmission, material.opacity, material.roughness], [0, 0.35, 0.05]);
  }
  assert.ok(!readModel(boxCar(), { ...sedan, glass: 'dark' }).parts.some((p) => p.material.transparent)); // nothing inside to see
});

test('what a model lacks is said, and the rest of it still drives', () => {
  const said = (without) => readModel(boxCar({ without }), sedan);
  assert.deepEqual(said(/^$/).warnings, []);
  const still = said(/Wheel|caliper/);
  assert.equal(still.wheels, null);
  assert.ok(still.parts.length && /no parts that are named as wheels/.test(still.warnings.join()));
  const three = said(/WheelBR/);
  assert.equal(three.wheels, null);
  assert.match(three.warnings.join(), /rear right/);
  near(reach(three.parts).min.y, 0); // the other three are still drawn
  assert.match(said(/caliper/).warnings.join(), /no brake calipers/);
  assert.match(said(/caliper_FR/).warnings.join(), /no brake caliper at the front right/);
  const dark = said(/lights/);
  assert.match(dark.warnings.join(), /no head, brake, reverse lights/);
  assert.deepEqual(dark.lights, {});
  assert.throws(() => readModel(new THREE.Group(), sedan), /nothing to draw/);
});

test('for traffic, calipers and the inside are left out, and it is one shape', () => {
  const light = { ...sedan, isTraffic: true };
  const body = readModel(boxCar(), light);
  assert.equal(body.calipers, null);
  assert.ok(!body.parts.some((p) => p.material.name === 'leather'));
  assert.ok(readModel(boxCar(), sedan).parts.some((p) => p.material.name === 'leather'));
  assert.ok(trianglesOf(body) < trianglesOf(readModel(boxCar(), sedan)));
  const shape = trafficShape(light, body);
  const box = new THREE.Box3();
  for (const k of ['shell', 'fixed']) { shape[k].computeBoundingBox(); box.union(shape[k].boundingBox); }
  near(box.min.y, 0); near(box.max.x, 2.4);
  for (const k of ['head', 'brake', 'left', 'right']) assert.ok(shape[k].attributes.position.count, k);
});

test('whatever the game reads from the vehicle is there', () => {
  const folder = new URL('../src/', import.meta.url);
  for (const file of readdirSync(folder).filter((f) => f.endsWith('.js'))) {
    const text = readFileSync(new URL(file, folder), 'utf8');
    const read = [...text.matchAll(/\bCAR\.(\w+)/g)].map((m) => m[1]);
    for (const [, list] of text.matchAll(/const \{([^;]*?)\} = CAR;/g)) read.push(...list.replace(/\{[^{}]*\}/g, '').split(',').map((k) => k.split(':')[0].trim()).filter(Boolean));
    for (const key of read) for (const v of VEHICLES) assert.ok(v[key] !== undefined, `${file} reads ${key} of ${v.slug}`);
  }
});

test('every vehicle of the garage has what the physics reads', () => {
  for (const v of VEHICLES) for (const key of Object.keys(CLASSES.sedan).filter((k) => k !== 'audio')) assert.ok(Number.isFinite(vehicleOf(v.slug)[key]), `${key} of ${v.slug}`);
});
