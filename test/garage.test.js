// The vehicles of the garage: sizes, how they turn and stop, their parking spaces, and who drives what where.
import test from 'node:test';
import assert from 'node:assert/strict';
import { CAR, CLASS_NAMES, DEFAULT, longer, pickVehicle, useVehicle, VEHICLES, vehicleOf } from '../src/garage.js';
import { MPH, STEP, Vehicle } from '../src/physics.js';
import { TEN } from './ten.js';
import { CityNetwork } from '../src/city.js';
import { BAY as LOT_BAY, LotNetwork } from '../src/lot.js';
import { BAY as DMV_BAY, DmvNetwork } from '../src/dmv.js';
import { DEFAULTS, Settings } from '../src/settings.js';
import { buildBody, lampBoxes } from '../src/bodies.js';
import { buildModel } from '../src/vehicles.js';
import { backPath } from '../src/rearview.js';

const own = CAR.slug;
const each = (act) => { for (const v of VEHICLES) { useVehicle(v.slug); act(v); } useVehicle(own); };

test('ten vehicles in three classes or more, the Camry first', () => {
  assert.ok(TEN.every((slug) => vehicleOf(slug)));
  assert.deepEqual(Object.keys(CLASS_NAMES).map((k) => TEN.filter((slug) => vehicleOf(slug).class === k).length), [3, 4, 3]);
  assert.equal(vehicleOf(DEFAULT).name, 'Toyota Camry');
  assert.equal(vehicleOf('nothing'), null);
  for (const v of VEHICLES) {
    assert.ok(v.wheelbase < v.length - 1.5 && v.height > v.shape.hood[1] && v.shape.cabin[1][1] <= v.height, v.name);
    if (v.class === 'pickup' && TEN.includes(v.slug)) assert.ok(Math.abs(v.length - 5.8) < 0.1 && Math.abs(v.wheelbase - 3.7) < 0.1 && v.mass > 2000, v.name);
  }
  assert.equal(vehicleOf('honda-civic').length, 4.6);
});

test('how each one stops and turns', () => {
  const seen = {};
  each((v) => {
    const car = new Vehicle(() => 0);
    const drive = (seconds, input) => { for (let t = 0; t < seconds; t += STEP) car.step(input); };
    car.reset(0, 0, 1, 0);
    drive(1, { gas: 0, brake: 0, steer: 0 });
    assert.ok(Math.abs(car.body.position.y - v.rideHeight) < 0.04, `${v.name} rides at ${car.body.position.y.toFixed(3)}, drawn for ${v.rideHeight.toFixed(3)}`);
    while (car.speed * MPH < 45 && car.body.position.x < 900) car.step({ gas: 1, brake: 0, steer: 0 });
    const from = car.body.position.x;
    while (car.speed > 0.1) car.step({ gas: 0, brake: 1, steer: 0, pedal: true });
    // Full lock at a walking pace: half the distance across the circle
    const stop = car.body.position.x - from;
    car.reset(0, 0, 1, 0);
    let [low, high] = [0, 0];
    for (let t = 0; t < 40; t += STEP) {
      car.step({ gas: car.speed < 1.5 ? 0.25 : 0, brake: 0, steer: 1, pedal: true });
      if (t > 4) { low = Math.min(low, car.body.position.z); high = Math.max(high, car.body.position.z); }
    }
    seen[v.slug] = { stop, circle: (high - low) / 2 };
  });
  const most = (key, kind) => Math.max(...VEHICLES.filter((v) => v.class === kind).map((v) => seen[v.slug][key]));
  const least = (key, kind) => Math.min(...VEHICLES.filter((v) => v.class === kind).map((v) => seen[v.slug][key]));
  assert.ok(least('stop', 'pickup') > most('stop', 'sedan'), JSON.stringify(seen));
  assert.ok(VEHICLES.every((v) => v.slug === 'honda-civic' || seen[v.slug].circle > seen['honda-civic'].circle), JSON.stringify(seen));
});

test('a pickup gets 0.8 m more to parallel park in, and every one fits', () => {
  const nets = [[new CityNetwork(), (n) => n.bay.to - n.bay.from], [new LotNetwork(), () => LOT_BAY.n1 - LOT_BAY.n0], [new DmvNetwork(), () => DMV_BAY.x1 - DMV_BAY.x0]];
  const sizes = {};
  each((v) => {
    sizes[v.slug] = nets.map(([net, size]) => { net.fit(); return size(net); });
    for (const size of sizes[v.slug]) assert.ok(size > v.length + 1.2, `${v.name} in ${size.toFixed(2)} m`);
  });
  for (const v of VEHICLES) sizes[v.slug].forEach((size, i) => assert.ok(Math.abs(size - sizes[DEFAULT][i] - (v.class === 'pickup' ? 0.8 : 0)) < 1e-9, v.name));
  for (const [net] of nets) net.fit();
  assert.equal(longer(), CAR.class === 'pickup' ? 0.8 : 0);
});

test('the lines of the reverse camera start at each one\'s own bumper', () => {
  each((v) => {
    assert.deepEqual(backPath(0, 1, 0), { x: -v.length / 2, z: v.width / 2 });
    assert.ok(backPath(0.4, 1, 3).z > v.width / 2);
  });
});

test('pickups fill the roads of Mississippi and Alabama, cars and SUVs those of Tennessee and Georgia', () => {
  for (const [state, usual] of [['MS', true], ['AL', true], ['TN', false], ['GA', false]]) {
    const seen = Array.from({ length: 1000 }, (_, i) => pickVehicle(state, i / 1000));
    assert.equal(new Set(seen).size, 10);
    const share = seen.filter((v) => v.class === 'pickup').length / 1000;
    assert.ok(usual ? share > 0.4 : share < 0.25, `${state}: ${share}`);
  }
});

test('the choice is kept on the device, and nothing else gets in', () => {
  const kept = new Map();
  const storage = { getItem: (k) => kept.get(k) ?? null, setItem: (k, v) => kept.set(k, v), removeItem: (k) => kept.delete(k) };
  const s = new Settings(storage);
  assert.equal(s.values.vehicle, DEFAULT);
  s.set('vehicle', 'ram-1500');
  s.set('vehicle', 'cadillac');
  assert.equal(new Settings(storage).values.vehicle, 'ram-1500');
  kept.set('settings', JSON.stringify({ vehicle: 'toString' }));
  assert.equal(new Settings(storage).values.vehicle, DEFAULTS.vehicle);
});

test('bodies are as big as they say, with every lamp on them', () => {
  for (const v of VEHICLES) for (const [fine, most] of [[true, 14000], [false, 2600]]) { // up close, and far off
    const { shell, fixed, brake, head } = buildModel(v, fine);
    for (const g of [shell, fixed]) g.computeBoundingBox();
    const { min, max } = shell.boundingBox.clone().union(fixed.boundingBox);
    assert.ok(Math.abs(max.x - v.front) < 0.1 && Math.abs(min.x + v.front) < 0.14, `${v.name} ${min.x} ${max.x}`);
    assert.ok(Math.abs(max.y - v.height) < 0.06 && min.y > -0.01, `${v.name} ${min.y} ${max.y}`);
    assert.ok(max.z < v.half + 0.2, v.name);
    assert.ok(shell.attributes.position.count / 3 + fixed.attributes.position.count / 3 < most, `${v.name}: too many triangles`);
    assert.ok(brake.attributes.position.count && head.attributes.position.count);
    assert.ok(lampBoxes(v).brake.every(([, h, , , y]) => y + h / 2 < v.shape.deck[1] + 0.05), v.name);
    assert.ok(buildBody(v).belt < v.height);
  }
});
