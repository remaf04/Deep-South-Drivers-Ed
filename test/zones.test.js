// Land use along the roads: the zones, the ground under their parcels, the ways in, and how the limits lead into town.
import test from 'node:test';
import assert from 'node:assert/strict';
import './ten.js';
import { CruiseTrip, cruiseScenario } from '../src/cruise.js';
import { Hazards } from '../src/hazards.js';
import { BUILDINGS } from '../src/landmarks.js';
import { RoadNetwork } from '../src/network.js';
import { STEP, Vehicle } from '../src/physics.js';
import { Traffic } from '../src/traffic.js';
import { GATE, LOT, MAIN_SHOPS, STREET, STRIP_SHOPS, ZONES } from '../src/zones.js';

const net = new RoadNetwork();
const { parcels } = net.zones;
const [strips, rows] = ['strip', 'row'].map((kind) => parcels.filter((p) => p.kind === kind));
const clay = net.road['red-clay-rd'];

test('the corridor goes from the country through a strip into Main Street, and the limits step down with it', () => {
  const zones = [];
  for (let s = 0; s < clay.length; s += 5) if (zones.at(-1) !== net.zones.at(clay, s)) zones.push(net.zones.at(clay, s));
  assert.deepEqual(zones, ['RURAL', 'STRIP_CORRIDOR', 'MAIN_STREET']);
  const limits = [];
  for (let s = 470; s < clay.length; s += 5) if (limits.at(-1) !== net.limitAt(clay, s)) limits.push(net.limitAt(clay, s));
  assert.deepEqual(limits, [45, 35, 25]);
  const out = net.road['county-12'];
  assert.deepEqual([10, 100, 170, 300].map((s) => net.limitAt(out, s)), [25, 35, 45, 55]);
  assert.ok(ZONES.RURAL.poles > ZONES.STRIP_CORRIDOR.poles && ZONES.STRIP_CORRIDOR.poles > ZONES.MAIN_STREET.poles && !ZONES.RURAL.lamps);
});

test('the ground under every parcel is its own plane, so nothing floats and nothing is buried', () => {
  for (const p of parcels) {
    for (let a = -p.half; a <= p.half; a += 3) for (const o of [1, 4, 8, 13, 21, 30, 40]) {
      if (o > p.deep - 1) continue;
      const { x, z } = p.at(a, o);
      assert.ok(Math.abs(net.getTerrainHeight(x, z) - p.level(a, o)) < 0.05, `${p.id} at ${a}, ${o}`);
      assert.ok(net.chunkHeight(x, z) < p.level(a, o) - 0.05, `${p.id}: a hill shows at ${a}, ${o}`);
    }
    for (const u of p.units) for (const a of [u.a0, u.a1]) for (const o of [u.o0, u.o1]) {
      const { x, z } = p.at(a, o);
      const gap = u.floor - net.getTerrainHeight(x, z);
      assert.ok(gap < 1.2 && gap > -0.55, `${p.id} ${u.shop}: ${gap.toFixed(2)}`); // within the footing and under the sills
    }
  }
});

test('setbacks, bays and shops are as the zones say', () => {
  for (const p of strips) {
    const [near, far] = ZONES[p.zone].setback;
    assert.ok(p.bays >= 4 && p.units.length <= 6, p.id);
    for (const u of p.units.filter((o) => o.faces === 'o')) assert.ok(u.o0 >= near && u.o0 <= far);
    for (const u of p.units) assert.ok(STRIP_SHOPS.includes(u.shop), u.shop);
  }
  assert.ok(strips.some((p) => p.wing) && strips.some((p) => !p.wing), 'one L-shaped, one straight');
  for (const p of rows) for (const u of p.units) { assert.equal(u.o0, STREET.front); assert.ok(MAIN_SHOPS.includes(u.shop), u.shop); }
  for (const [road, s, , setback, , , , style] of BUILDINGS) if (['house', 'barn'].includes(style) && net.zones.at(net.road[road], s) === 'RURAL' && net.limitAt(net.road[road], s) === 55) assert.ok(setback >= 25 && setback <= 45, `${road} ${s}`);
});

test('every lot has a way in from the road that nothing blocks, and stalls that a car can reach', () => {
  for (const p of strips) {
    for (const g of p.gates) {
      let last = p.beside(g);
      for (let o = 0; o < LOT.back; o += 0.5) {
        const { x, z } = p.at(g, o);
        const y = net.getTerrainHeight(x, z);
        assert.ok(p.surfaced(g, o) && Math.abs(y - last) < 0.09, `${p.id}: a step at ${o}`);
        last = y;
      }
      for (const t of p.things) if (t.o - t.ho < LOT.from) assert.ok(Math.abs(t.a - g) - t.ha > GATE.wide / 2, `${p.id}: ${t.what} in the driveway`);
    }
    for (const t of p.things) assert.ok(t.o + t.ho < LOT.from || t.o - t.ho > LOT.walk - 0.1 || t.a - t.ha >= p.right - 0.1, `${p.id}: ${t.what} on the lot`);
    assert.ok(p.stalls.length > 15 && p.parked.length > 5 && p.parked.length < p.stalls.length * 0.7);
  }
});

test('nothing of a parcel reaches into a lane, another parcel or another road', () => {
  for (const p of parcels) {
    for (const t of p.things) {
      const { x, z } = p.at(t.a, t.o);
      assert.ok(net.near(x, z, 60).every((hit) => hit.out > (hit.road === p.road ? 1.2 : 3)), `${p.id}: ${t.what}`);
    }
    for (const u of p.units) for (const a of [u.a0, u.a1]) for (const o of [u.o0, u.o1]) {
      const { x, z } = p.at(a, o);
      assert.ok(net.near(x, z, 60).every((hit) => hit.out > 5), `${p.id} ${u.shop}`);
      for (const q of parcels) if (q !== p) for (const v of q.units) { const at = q.local(x, z); assert.ok(at.a < v.a0 || at.a > v.a1 || at.o < v.o0 || at.o > v.o1, `${p.id} and ${q.id}`); }
      for (const stop of net.stops) { const at = stop.local(x, z); assert.ok(Math.abs(at.a) > stop.half + 2 || at.o < 0 || at.o > stop.deep, `${p.id} and ${stop.id}`); }
    }
    if (p.kind === 'row') for (const c of p.stalls) { const s = p.s + p.side * c.a; assert.ok(s > 20 && s < p.road.length - 20, 'parked at the crosswalk'); }
  }
});

test('a car turns off the road into the plaza, crosses the lot and comes to rest on level ground', () => {
  const p = strips[0];
  const car = new Vehicle(net.height);
  const from = p.at(p.gates[0], -1.5);
  car.reset(from.x, from.z, p.ox, p.oz);
  let [most, height] = [0, null];
  for (let i = 0; i < 9 / STEP; i++) {
    const { x, z } = car.body.position;
    const { o } = p.local(x, z);
    car.step({ gas: car.speed < 4 && o < 12 ? 0.35 : 0, brake: o < 12 ? 0 : 0.5, steer: 0 });
    const y = car.body.position.y - net.height(car.body.position.x, car.body.position.z);
    if (i * STEP > 1) { most = Math.max(most, Math.abs(y - (height ?? y))); height = y; }
  }
  const { a, o } = p.local(car.body.position.x, car.body.position.z);
  assert.ok(o > 11 && o < LOT.back + 3 && Math.abs(a - p.gates[0]) < 2, `${a}, ${o}`);
  assert.ok(most < 0.04, `a bump of ${most}`);
});

test('people stroll on Main Street, stay off the road, and the exam does not ask about them', () => {
  const traffic = new Traffic(net);
  const hazards = new Hazards(net, traffic);
  const lane = net.lanePose(clay, 780, 1);
  const player = { ...lane, speed: 0, place: net.locate(lane.x, lane.z, { x: lane.dx, z: lane.dz }) };
  const start = hazards.locals.peds.map(({ x, z }) => ({ x, z }));
  for (let t = 0; t < 40; t += 0.1) {
    hazards.update(0.1, player);
    assert.equal(hazards.crowd, hazards.locals);
    assert.equal(hazards.report().crosswalk, undefined);
    for (const p of hazards.locals.peds) {
      assert.ok(net.near(p.x, p.z, 40).every((hit) => hit.out > STREET.park + 0.4), `${p.id} in the road`);
      assert.ok(Math.abs(p.y - net.getTerrainHeight(p.x, p.z)) < 0.17, `${p.id} floats`);
    }
  }
  assert.ok(hazards.locals.peds.length > 25 && hazards.locals.peds.length < 110, `${hazards.locals.peds.length}`);
  assert.ok(hazards.locals.peds.filter((p, i) => Math.hypot(p.x - start[i].x, p.z - start[i].z) > 5).length > 5);
  const away = net.lanePose(clay, 100, 1);
  hazards.update(0.1, { ...away, speed: 0, place: null });
  assert.equal(hazards.crowd, null);
});

test('the trip still says how to get through town', () => {
  const trip = new CruiseTrip(net, cruiseScenario());
  const p = net.lanePose(clay, 700, 1);
  trip.update(net.locate(p.x, p.z, { x: p.dx, z: p.dz }), { x: p.x, z: p.z, speed: 10 }, STEP);
  assert.ok(trip.instruction);
});
