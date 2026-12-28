// The vehicles of the garage: sizes, how they turn and stop, their parking spaces, and who drives what where.
import test from 'node:test';
import assert from 'node:assert/strict';
import { titleOf, CAR, CLASS_NAMES, DEFAULT, longer, pickVehicle, resolve, useVehicle, VEHICLES, vehicleOf } from '../src/garage.js';
import { MPH, STEP, Vehicle } from '../src/physics.js';
import { TEN } from './ten.js';
import { CityNetwork } from '../src/city.js';
import { BAY as LOT_BAY, LotNetwork } from '../src/lot.js';
import { BAY as DMV_BAY, DmvNetwork } from '../src/dmv.js';
import { DEFAULTS, Settings } from '../src/settings.js';
import { buildBody, lampBoxes, lampShape } from '../src/coachwork.js';
import { outlineOf, windshieldOf } from '../src/looks.js';
import { OUTLINES } from '../src/outlines.js';
import { buildModel, useSculpted } from '../src/vehicles.js';
import { backPath } from '../src/rearview.js';

const own = CAR.slug;
const each = (act) => { for (const v of VEHICLES) { useVehicle(v.slug); act(v); } useVehicle(own); };

test('ten vehicles in three classes or more, the Camry first', () => {
  assert.ok(TEN.every((slug) => vehicleOf(slug)));
  assert.deepEqual(Object.keys(CLASS_NAMES).map((k) => TEN.filter((slug) => vehicleOf(slug).class === k).length), [3, 4, 3]);
  assert.equal(vehicleOf(DEFAULT).name, 'Toyota Camry');
  assert.equal(titleOf(vehicleOf(DEFAULT)), 'Toyota Camry (2021)');
  assert.equal(titleOf({ name: 'Nissan Altima' }), 'Nissan Altima', 'a new car may do without a year');
  for (const v of VEHICLES) assert.ok(v.year >= 2015 && v.year <= 2023, v.name);
  assert.equal(vehicleOf('nothing'), null);
  for (const v of VEHICLES) {
    assert.ok(v.wheelbase < v.length - 1.5 && v.height > v.shape.hood[1] && v.shape.cabin[1][1] <= v.height, v.name);
    if (v.class === 'pickup' && TEN.includes(v.slug)) assert.ok(Math.abs(v.length - 5.8) < 0.1 && Math.abs(v.wheelbase - 3.7) < 0.1 && v.mass > 2000, v.name);
  }
  assert.equal(vehicleOf('honda-civic').length, 4.674);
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

test('bodies are as big as they say, with every lamp on them', async () => {
  await Promise.all(VEHICLES.map((v) => useSculpted(v.slug)));
  for (const v of VEHICLES) for (const [fine, most] of [[true, 24000], [false, 2850]]) { // up close, and far off
    const { shell, fixed, brake, head } = buildModel(v, fine);
    for (const g of [shell, fixed]) g.computeBoundingBox();
    const { min, max } = shell.boundingBox.clone().union(fixed.boundingBox);
    assert.ok(Math.abs(max.x - v.front) < 0.1 && Math.abs(min.x + v.front) < 0.14, `${v.name} ${min.x} ${max.x}`);
    assert.ok(Math.abs(max.y - v.height) < 0.06 && min.y > -0.01, `${v.name} ${min.y} ${max.y}`);
    assert.ok(max.z < v.half + 0.2, v.name);
    assert.ok(shell.attributes.position.count / 3 + fixed.attributes.position.count / 3 < most, `${v.name}: too many triangles`);
    assert.ok(brake.attributes.position.count && head.attributes.position.count);
    assert.ok(lampBoxes(v).brake.every(([, h, , , y]) => y + h / 2 < v.height - 0.1), v.name);
    assert.ok(buildBody(v).belt < v.height);
  }
});

const cornersOf = (g, use) => { const { array } = g.attributes.position; for (let i = 0; i < array.length; i += 3) use(array[i], array[i + 1], array[i + 2]); };

test('the drawn bodies follow their outlines from the side, the front and above', () => {
  for (const v of VEHICLES) {
    assert.deepEqual(OUTLINES[v.id].size, [v.length, v.width, v.height, v.wheelbase], v.name);
    const o = outlineOf(v);
    const [skin] = buildBody(v).painted;
    // The line that the skin makes over the middle, against the one on the drawing
    const line = [...o.top, ...(o.bed ?? [])];
    const middle = new Map();
    cornersOf(skin, (x, y, z) => { const key = x.toFixed(2); if (Math.abs(z) < 0.001 && y > (middle.get(key) ?? 0.7)) middle.set(key, y); });
    const over = [...middle].map(([x, y]) => [Number(x), y]).sort((a, b) => a[0] - b[0]);
    for (let i = 2; i < o.top.length - 2; i++) {
      const [x, y] = o.top[i];
      if (Math.abs(o.top[i + 1][1] - o.top[i - 1][1]) > 0.1) continue; // too steep to compare by height
      const k = Math.max(1, over.findIndex(([at]) => at >= x));
      const [[x0, y0], [x1, y1]] = [over[k - 1], over[k]];
      const near = Math.abs(y0 + ((x - x0) / (x1 - x0)) * (y1 - y0) - y);
      assert.ok(near < 0.04, `${v.name}: ${near.toFixed(3)} m off at ${x}`);
    }
    assert.ok(line.every(([x]) => Math.abs(x) <= v.front + 0.001), v.name);
    let [wide, uneven, holes] = [0, 0, 0];
    cornersOf(skin, (x, y, z) => { wide = Math.max(wide, z); uneven += z; if (![x, y, z].every(Number.isFinite)) holes++; });
    assert.ok(Math.abs(wide - v.half) < 0.02 && Math.abs(uneven) < 0.01 && !holes, `${v.name} ${wide} ${uneven}`);
    // Narrower at the corners than a box, as seen from above
    let corner = 0;
    cornersOf(skin, (x, _, z) => { if (x > v.front - 0.12) corner = Math.max(corner, z); });
    assert.ok(corner < v.half * 0.92, `${v.name}: square nose`);
    const { foot, top } = windshieldOf(v);
    assert.ok(foot[0] > top[0] + 0.4 && top[1] > foot[1] + 0.3, v.name);
  }
});

test('lamps lie on the skin where the drawings have them, and stay apart', () => {
  for (const v of VEHICLES) for (const look of [true, false, 'spare']) {
    const lamps = lampBoxes(v);
    const seen = {};
    for (const [kind, list] of Object.entries({ head: lamps.head, brake: lamps.brake, turn: [...lamps.left, ...lamps.right], reverse: lamps.reverse, high: [lamps.high] })) {
      for (const at of list) {
        const g = lampShape(v, at, kind, look);
        g.computeBoundingBox();
        const { min, max } = g.boundingBox;
        assert.ok(g.attributes.position.count >= 3 && min.x > -v.front - 0.06 && max.x < v.front + 0.06 && max.y < v.height && min.y > 0.3, `${v.name} ${kind} ${look}`);
        assert.ok(at.side ? Math.sign(min.z + max.z) === at.side : Math.abs(min.z + max.z) < 0.01, `${v.name} ${kind}`);
        if (at.side > 0) (seen[kind] ??= []).push(max.x > 0);
      }
    }
    assert.deepEqual(seen.turn.sort(), [false, true], 'one at the back, one at the front');
  }
});

test('a vehicle without outlines of its own takes those of its class, at its own size', () => {
  const v = resolve({ id: 'some-van', class: 'suv', length: 5.1, height: 1.9, width: 1.95, wheelbase: 3 });
  const g = buildBody(v).painted[0];
  g.computeBoundingBox();
  const { min, max } = g.boundingBox;
  assert.ok(Math.abs(max.x - 2.55) < 0.05 && Math.abs(min.x + 2.55) < 0.05 && Math.abs(max.y - 1.9) < 0.05 && Math.abs(max.z - 0.975) < 0.02, JSON.stringify(g.boundingBox));
});

test('the outlines change with the vehicle that the student takes', () => {
  each((v) => { assert.equal(outlineOf(CAR), outlineOf(v)); assert.equal(lampBoxes(CAR).head[1][3], lampBoxes(v).head[1][3]); });
});
