// Free Cruise: where the pull-offs are, what lies ahead, the way back to the road, and an examiner who only gives tips.
import test from 'node:test';
import assert from 'node:assert/strict';
import './ten.js';
import { CruiseTrip, cruiseScenario } from '../src/cruise.js';
import { Hazards } from '../src/hazards.js';
import { RoadNetwork, stateAt } from '../src/network.js';
import { Vehicle, STEP } from '../src/physics.js';
import { Exam } from '../src/rules.js';
import { CityNetwork } from '../src/city.js';
import { AISLE, CROSSOVER, LOT } from '../src/stops.js';
import { railRuns } from '../src/roadside.js';
import { Traffic } from '../src/traffic.js';

const net = new RoadNetwork();
const trip = () => new CruiseTrip(net, cruiseScenario());
const onRoad = (road, s, dir) => { const p = net.lanePose(net.road[road], s, dir); return { p, place: net.locate(p.x, p.z, { x: p.dx, z: p.dz }) }; };
const drive = (t, road, s, dir) => { const { p, place } = onRoad(road, s, dir); t.update(place, { x: p.x, z: p.z, speed: 20 }, STEP); return t.instruction; };

test('a welcome center in every state, gas on country roads and a rest area on the interstate', () => {
  const of = (kind) => net.stops.filter((s) => s.kind === kind);
  assert.deepEqual(of('welcome').map((s) => s.state).sort(), ['AL', 'GA', 'MS', 'TN']);
  assert.equal(of('gas').length, 3);
  assert.ok(of('gas').filter((s) => s.road.type === 'rural').length >= 2);
  assert.deepEqual(of('rest').map((s) => s.road.id), ['interstate']);
  for (const stop of net.stops) assert.equal(stateAt(stop.x, stop.z), stop.state, stop.id);
  assert.equal(new CityNetwork().stops.length, 0);
});

test('every lot is level with its road, on ground a car can cross', () => {
  for (const stop of net.stops) {
    for (let a = -stop.half; a <= stop.half; a += 4) {
      const road = net.height(stop.at(a, -1).x, stop.at(a, -1).z);
      for (let o = 0; o <= LOT.to; o += 3) {
        const { x, z } = stop.at(a, o);
        assert.ok(Math.abs(net.height(x, z) - road) < 0.35, `${stop.id} at ${a}, ${o}: ${(net.height(x, z) - road).toFixed(2)}`);
        assert.ok(net.terrainHeight(x, z) < net.height(x, z) - 0.05, `${stop.id} buried at ${a}, ${o}`);
      }
    }
    // straight enough that the driveways meet the pavement
    for (const a of [-stop.half, stop.half]) assert.ok(net.near(stop.at(a, 0.8).x, stop.at(a, 0.8).z).some((h) => h.road === stop.road && Math.abs(h.out) < 1.8), stop.id);
  }
});

test('nothing stands in the driveways, the aisle or the free stalls of a lot', () => {
  for (const stop of net.stops) {
    for (const t of stop.things) {
      const [near, far] = [t.o - t.ho, t.o + t.ho];
      assert.ok(far < AISLE - 1.6 || near > LOT.to, `${stop.id}: ${t.what}`);
      if (near < LOT.from) for (const gate of [-1, 1]) assert.ok(Math.abs(t.a - gate * (stop.half - stop.gate / 2)) - t.ha > stop.gate / 2, `${stop.id}: ${t.what} in the driveway`);
    }
    for (const run of railRuns(net)) if (run.road === stop.road && run.side === stop.side) assert.ok(run.to < stop.s - stop.half - 10 || run.from > stop.s + stop.half + 10, stop.id);
  }
});

test('a car drives in from the road, parks and drives out again', () => {
  for (const id of ['delta-fuel', 'rest-area']) {
    const stop = net.stops.find((s) => s.id === id);
    const car = new Vehicle(net.height);
    const t = trip();
    const from = stop.at(-stop.half - 30, -2);
    car.reset(from.x, from.z, stop.ax, stop.az);
    const path = [[-stop.half + stop.gate / 2, 1], [-stop.half + stop.gate, 12], [-8, AISLE], [6, AISLE]];
    const steer = (goals, last) => {
      for (let i = 0; i < 60 * 40 && goals.length; i++) {
        const { x, z } = car.body.position;
        const { a, o } = stop.local(x, z);
        const [ga, go] = goals[0];
        if (Math.hypot(ga - a, go - o) < 3.5) { goals.shift(); continue; }
        const goal = stop.at(ga, go);
        const f = car.forward;
        const [dx, dz] = [goal.x - x, goal.z - z];
        const side = (f.x * dz - f.z * dx) / Math.hypot(dx, dz);
        car.step({ gas: car.speed < 5 ? 0.4 : 0, brake: 0, steer: Math.max(-1, Math.min(1, side * 3)) });
        t.update(net.locate(x, z, f), { x, z, speed: car.speed }, STEP);
      }
      assert.equal(goals.length, 0, `${id}: ${last}`);
    };
    steer(path, 'in');
    assert.equal(t.stop, stop);
    assert.equal(t.parked, false, 'not while rolling');
    for (let i = 0; i < 200; i++) { car.step({ gas: 0, brake: 1, park: true, steer: 0 }); const { x, z } = car.body.position; t.update(null, { x, z, speed: car.speed }, STEP); }
    assert.ok(t.parked && t.instruction.text === stop.name);
    steer([[stop.half - stop.gate - 2, 11], [stop.half - stop.gate / 2, 1], [stop.half + 24, -2]], 'out');
    assert.equal(t.stop, null);
    assert.equal(t.parked, false);
  }
});

test('signs of what lies ahead, for whoever can turn in', () => {
  const t = trip();
  assert.match(drive(t, 'us82', 1100, 1).text, /^Delta Fuel on the right$/);
  assert.ok(Math.abs(t.instruction.feet - (1400 - 1100) * 3.28084) < 40);
  assert.match(drive(t, 'us82', 1700, -1).text, /^Delta Fuel on the left$/);
  assert.match(drive(t, 'interstate', 700, 1).text, /^Tennessee Welcome Center on the right$/, 'the rest area is across the median');
  assert.match(drive(t, 'interstate', 1100, -1).text, /^Interstate Rest Area on the right$/);
  assert.equal(drive(t, 'red-clay-rd', 700, 1).text, 'Cruising in Alabama');
  assert.equal(t.finished, false);
  assert.equal(t.plan(), null);
});

test('closed ends are announced in time, and the interstate has a way across', () => {
  const t = trip();
  assert.match(drive(t, 'interstate', 500, -1).text, /Turn around at the gap/);
  assert.equal(drive(t, 'interstate', 150, -1).move, 'back');
  assert.equal(drive(t, 'delta-S', 100, 1).move, 'back');
  assert.notEqual(drive(t, 'delta-S', 100, -1).move, 'back');
  for (const run of railRuns(net)) if (run.road.id === CROSSOVER.road && !run.side) assert.ok(run.to < CROSSOVER.from || run.from > CROSSOVER.to);
});

test('back to the road: the nearest lane the way the car points, never coned off, on the rails or facing a barricade', () => {
  const t = trip();
  for (const road of net.roads) {
    for (let s = 2; s < road.length; s += 23) {
      for (const dir of road.oneWay ? [1] : [1, -1]) {
        const from = net.lanePose(road, s, dir);
        for (const off of [0, 6]) {
          const [x, z] = [from.x - from.dz * off, from.z + from.dx * off];
          const p = t.resetPose(x, z, { x: from.dx, z: from.dz });
          const label = `${road.id} ${s} ${dir} ${off}`;
          if (net.stops.some((stop) => stop.holds(x, z))) { assert.ok(net.stops.some((stop) => stop.parks(p.x, p.z)), label); continue; }
          const place = net.locate(p.x, p.z, { x: p.dx, z: p.dz });
          assert.ok(place?.type === 'road' && place.lane >= 0 && !place.wrongWay, label);
          assert.ok(Math.hypot(p.x - x, p.z - z) < 340, label);
          const home = net.road[place.road];
          if (place.dir > 0 ? !home.ends[1] && home.type !== 'ramp' : !home.ends[0]) assert.ok((place.dir > 0 ? home.length - place.s : place.s) > 85, `${label} faces the barricade`);
          const { work } = home;
          if (work && place.dir > 0 && (!work.divided || place.lane === 1)) assert.ok(place.s < work.line || place.s > work.end, `${label} among the cones`);
          if (home.rail) assert.ok(Math.abs(place.s - home.rail.s) > 15, `${label} on the rails`);
        }
      }
    }
  }
});

test('no points in Free Cruise, whatever happens; tips only if they are on', () => {
  for (const coaching of [true, false]) {
    const events = [];
    const tips = [];
    const exam = new Exam((e) => events.push(e));
    Object.assign(exam, { free: true, coaching, onTip: (tip) => tips.push(tip.text) });
    exam.restart();
    const { place } = onRoad('us82', 1300, 1);
    for (let i = 0; i < 60 * 20; i++) exam.update(STEP, { mph: 80, speed: 35, limit: 55, signal: null, look: null, place, camera: false });
    exam.collision('a tree');
    assert.deepEqual([exam.score, exam.failed, exam.log.length, events.length], [100, false, 0, 0]);
    assert.equal(tips.length > 0, coaching);
  }
});

test('in a lot there are no lanes to keep and no intersection left over', () => {
  const exam = new Exam();
  Object.assign(exam, { free: true, coaching: true });
  exam.restart();
  const tips = [];
  exam.onTip = (tip) => tips.push(tip.text);
  for (let i = 0; i < 60 * 8; i++) exam.update(STEP, { mph: 10, speed: 4, limit: 15, signal: null, look: null, place: null, pulledIn: true });
  assert.deepEqual(tips, []);
});

test('deer, trains and cones are ready again once the driver has been elsewhere', () => {
  const traffic = new Traffic(net, () => 0.5);
  const hazards = new Hazards(net, traffic, () => 0.5);
  hazards.endless = true;
  hazards.reset(null);
  const visit = (road, s, times = 3) => { const { p, place } = onRoad(road, s, 1); for (let i = 0; i < times; i++) hazards.update(STEP, { x: p.x, z: p.z, dx: p.dx, dz: p.dz, speed: 20, place }); };
  visit('delta-hwy', 90, 60);
  const met = hazards.deerDone.size;
  hazards.trainDone = true;
  const cone = hazards.cones.find((c) => c.zone === 'us82');
  cone.hit = true;
  visit('delta-hwy', 200);
  assert.ok(hazards.trainDone, 'not twice on the same visit');
  hazards.train = null;
  visit('pine-rd', 40);
  assert.equal(hazards.trainDone, false);
  assert.ok(![...hazards.deerDone].some((zone) => zone.road === 'delta-hwy'), `${met} met`);
  assert.equal(cone.hit, false);
});
