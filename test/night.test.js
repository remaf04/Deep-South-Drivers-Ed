// Night driving: which cars count for dimming, what is charged and what is only suggested, and that
// a driver who watches can always stop in time.
import test from 'node:test';
import assert from 'node:assert/strict';
import './ten.js';
import { MPH, STEP } from '../src/physics.js';
import { RoadNetwork } from '../src/network.js';
import { CityNetwork } from '../src/city.js';
import { Traffic } from '../src/traffic.js';
import { Hazards } from '../src/hazards.js';
import { DIM, eyeShine, NightWatch, REACH } from '../src/night.js';
import { Exam } from '../src/rules.js';
import { buildScenarios, cityScenario } from '../src/route.js';
import { Practice, practicePlan } from '../src/practice.js';
import { feedback } from '../src/feedback.js';
import { speakable } from '../src/voice.js';

const net = new RoadNetwork();
const place = (id, s, dir = 1) => ({ type: 'road', road: id, zone: `${id}:0`, dir, arm: id, inbound: false, lane: null, s, lateral: 1.85, toStopLine: 400, roadway: { left: 0, right: 4.8, line: 'yellow' } });
const here = (id, s) => { const p = net.lanePose(net.road[id], s, 1); return { x: p.x, z: p.z, place: place(id, s) }; };
/** A car on the same road, gap metres ahead of s. */
function car(traffic, id, s, dir, v = 0) {
  const road = net.road[id];
  return traffic.add(traffic.lane(road, dir, 0), dir > 0 ? s : road.length - s, v);
}
/** An exam at night and a way to drive it. */
function student(coaching = false) {
  const exam = new Exam();
  exam.coaching = coaching;
  exam.restart();
  const tips = [];
  exam.onTip = (t) => tips.push(t.text);
  const go = (seconds, state = {}, night = {}) => { for (let i = 0; i < Math.round(seconds / STEP); i++) exam.update(STEP, { mph: 50, limit: 55, signal: null, place: place('delta-hwy', 300), headlights: true, night: { high: false, town: false, cars: [], ...night }, ...state }); };
  return { exam, go, tips, lost: () => exam.log.map((e) => `${e.kind}-${e.points}`) };
}

test('who counts: same road, in sight, not across the interstate median', () => {
  const traffic = new Traffic(net, () => 0.4);
  const watch = new NightWatch(net);
  const a = car(traffic, 'delta-hwy', 250, -1);
  const b = car(traffic, 'delta-hwy', 160, 1);
  car(traffic, 'delta-hwy', 60, 1); // behind
  car(traffic, 'delta-hwy', 380, -1); // too far
  car(traffic, 'pine-rd', 200, 1);
  const list = watch.update(STEP, here('delta-hwy', 100), traffic.cars, true);
  assert.deepEqual(list.map((c) => [c.id, c.kind, Math.round(c.gap)]), [[a.id, 'oncoming', 150], [b.id, 'ahead', 60]]);
  traffic.cars.length = 0;
  car(traffic, 'interstate', 1000, -1);
  const c = car(traffic, 'interstate', 960, 1);
  assert.deepEqual(watch.update(STEP, here('interstate', 900), traffic.cars, true).map((k) => k.id), [c.id]);
  assert.deepEqual(watch.update(STEP, { x: 0, z: 0, place: { type: 'node' } }, traffic.cars, true), []);
  assert.equal(watch.known.size, 0);
});

test('a car behind a hill or a bend is not judged until it can be seen', () => {
  const watch = new NightWatch(net);
  const traffic = new Traffic(net, () => 0.4);
  let hidden = 0;
  let clear = 0;
  for (const road of net.route.filter((r) => r.type === 'rural')) {
    for (let s = 20; s + 190 < road.length; s += 40) {
      traffic.cars.length = 0;
      car(traffic, road.id, s + 190, -1);
      const [far] = watch.update(STEP, here(road.id, s), traffic.cars, true);
      if (far.seen) clear++; else { hidden++; assert.equal(far.glare, 0); }
      watch.known.clear();
      traffic.cars.length = 0;
      car(traffic, road.id, s + 20, -1);
      assert.ok(watch.update(STEP, here(road.id, s), traffic.cars, true)[0].seen, `${road.id} ${s}: 20 m away`);
      watch.known.clear();
    }
  }
  assert.ok(hidden > 5 && clear > 40, `${hidden} hidden, ${clear} clear`);
});

test('meeting a car at 55: it flashes first, there is time to dim, and only then it costs points', () => {
  const meet = (dimAfter) => {
    const traffic = new Traffic(net, () => 0.4);
    const watch = new NightWatch(net);
    const { exam, lost } = student();
    const v = 55 / MPH;
    const other = car(traffic, 'delta-hwy', 420, -1, v);
    let flashed = null;
    let charged = null;
    for (let t = 0; t < 9; t += STEP) {
      const s = 20 + v * t;
      other.d += v * STEP;
      const at = net.sample(net.road['delta-hwy'], net.road['delta-hwy'].length - other.d);
      [other.x, other.z] = [at.x, at.z];
      const high = flashed === null || t - flashed < dimAfter;
      const cars = watch.update(STEP, here('delta-hwy', s), traffic.cars, high);
      const gap = net.road['delta-hwy'].length - other.d - s;
      if (watch.flashes(other.id)) flashed ??= t;
      exam.update(STEP, { mph: 55, limit: 55, signal: null, headlights: true, place: place('delta-hwy', s), night: { high, town: false, cars } });
      if (exam.log.length && charged === null) charged = { after: t - flashed, gap };
    }
    return { lost: lost(), charged, dims: exam.tally.dims };
  };
  assert.deepEqual([meet(1.2).lost, meet(1.2).dims], [[], { done: 1, right: 1 }]);
  const late = meet(99);
  assert.deepEqual([late.lost, late.dims], [['dim-3'], { done: 1, right: 0 }]);
  assert.ok(late.charged.after > 1.3 && late.charged.gap < DIM.oncoming && late.charged.gap > 40, JSON.stringify(late.charged));
});

test('behind another car: 300 feet, once for each car', () => {
  const { go, lost, exam } = student();
  const ahead = (id, gap, glare) => ({ high: true, cars: [{ id, kind: 'ahead', gap, seen: true, glare }] });
  go(5, {}, ahead(1, 110, 0));
  assert.deepEqual(lost(), []);
  go(1, {}, ahead(1, 80, 1));
  assert.deepEqual(lost(), []);
  go(8, {}, ahead(1, 80, 3));
  assert.deepEqual(lost(), ['dim-3']);
  go(3, {}, ahead(2, 80, 3));
  assert.deepEqual(lost(), ['dim-3', 'dim-3']);
  go(1);
  assert.deepEqual(exam.tally.dims, { done: 2, right: 0 });
  go(7, {}, { cars: [{ id: 3, kind: 'ahead', gap: 60, seen: true, glare: 0 }] });
  assert.deepEqual(exam.tally.dims, { done: 3, right: 1 });
});

test('headlights: 5 seconds of driving, never while parked, and one charge in the rain', () => {
  const { go, lost, exam } = student();
  go(20, { mph: 0, headlights: false });
  go(4.8, { headlights: false });
  assert.deepEqual(lost(), []);
  go(10, { headlights: false });
  assert.deepEqual(lost(), ['dark-5']);
  const wet = student();
  wet.go(15, { headlights: false, rain: true, mph: 40 });
  assert.deepEqual(wet.lost(), ['dark-5']);
  wet.go(1, { mph: 40 });
  assert.deepEqual(wet.exam.tally.storms, { done: 1, right: 0 });
  go(2);
  go(6, { headlights: false });
  assert.deepEqual(lost(), ['dark-5', 'dark-5'], 'switched off again');
  assert.equal(exam.failed, false);
});

test('downtown: 5 seconds of high beams, once, and never the dimming rule as well', () => {
  const { go, lost } = student();
  const cars = [{ id: 1, kind: 'oncoming', gap: 50, seen: true, glare: 9 }];
  go(4.8, {}, { town: true, high: true, cars });
  assert.deepEqual(lost(), []);
  go(20, {}, { town: true, high: true, cars });
  assert.deepEqual(lost(), ['beams-3']);
});

test('daytime: none of this applies', () => {
  const { exam, go } = student(true);
  go(30, { headlights: false, night: null });
  assert.deepEqual([exam.log, exam.coach.used.size, exam.night.metres], [[], 0, 0]);
});

test('Practice Mode: a tip and a moment for each, and tips that cost nothing', () => {
  const dark = student(true);
  dark.go(3, { headlights: false });
  dark.go(1);
  assert.deepEqual([dark.tips[0], dark.lost()], ['Turn on your headlights', []]);
  const ignored = student(true);
  ignored.go(6, { headlights: false });
  assert.deepEqual(ignored.lost(), ['dark-5']);

  const { go, tips, lost } = student(true);
  go(5);
  assert.deepEqual(tips, ['Empty road. Use your high beams']);
  go(1.5, {}, { high: true, cars: [{ id: 1, kind: 'oncoming', gap: 140, seen: true, glare: 1.5 }] });
  go(1);
  assert.deepEqual([tips.at(-1), lost()], ['Dim your high beams', []]);
  go(3, { rain: true, mph: 40 }, { high: true });
  assert.equal(tips.at(-1), 'Rain reflects high beams. Use low beams');
  go(12);
  assert.equal(tips.filter((t) => /Empty/.test(t)).length, 1, 'no nagging once they have been used');
  const fast = student(true);
  fast.go(3, { mph: 64, limit: 65 }, { cars: [{ id: 1, kind: 'ahead', gap: 120, seen: true, glare: 0 }] });
  assert.deepEqual([fast.tips, fast.lost()], [['Slow down. Low beams show only 200 feet'], []]);
  const town = student(true);
  town.go(4.4, {}, { town: true, high: true });
  town.go(2, {}, { town: true });
  assert.deepEqual([town.tips, town.lost()], [['Lit streets. Use your low beams'], []]);
  for (const t of [...tips, ...fast.tips, ...town.tips]) assert.doesNotMatch(speakable(t), /\b[A-Z]{2,}\b|[()]/);
});

test('deer: their eyes show in time to stop at the speed limit on low beams', () => {
  const f = { x: 1, z: 0 };
  for (const [mph, road] of [[55, 'delta-hwy'], [65, 'interstate']]) {
    const v = mph / MPH;
    const stop = v * 1.2 + (v * v) / (2 * 7.5); // 1.2 s to react, and firm braking
    assert.ok(eyeShine(stop + 8, 3, f, REACH.low) > 0.3, `${road}: ${stop.toFixed(0)} m`);
  }
  let low = 0;
  let high = 0;
  for (let d = 1; d < 300; d++) { if (eyeShine(d, 0, f, REACH.low)) low = d; if (eyeShine(d, 0, f, REACH.high)) high = d; }
  assert.ok(low > 100 && high > low * 1.8);
  assert.equal(eyeShine(50, 0, f, 0), 0);
  assert.equal(eyeShine(-50, 0, f, REACH.high), 0);
});

test('practice brings back a car to dim for, at night, on every road', () => {
  const full = { ...buildScenarios(net)[0], night: true };
  for (const [message, dir] of [['Failed to dim high beams for an oncoming car', -1], ['Failed to dim high beams behind another car', 1]]) {
    assert.ok(feedback(message).known);
    for (let leg = full.start.road; leg < full.end.road; leg++) {
      const road = net.route[leg % net.route.length];
      if (road.type === 'ramp' || road.type === 'interstate' || road.length < 300) continue;
      const entry = { kind: 'dim', message, shot: { net, scenario: full, leg, s: road.length * 0.6, step: null, lately: 200 } };
      const plan = practicePlan(entry);
      const traffic = new Traffic(net, () => 0.4);
      const hazards = new Hazards(net, traffic, () => 0.4);
      const practice = new Practice(entry, plan);
      practice.stage({ hazards });
      const start = net.route[plan.start.leg % net.route.length];
      const [other] = traffic.cars;
      assert.equal(other.path.dir, dir);
      assert.equal(other.path.road, start);
      const s = dir > 0 ? other.d : start.length - other.d;
      assert.ok(s - plan.start.s > 40, `${road.id}: ${(s - plan.start.s).toFixed(0)} m`);
      const { exam } = student();
      const state = { exam, trip: { leg: plan.start.leg, s: plan.start.s }, hazards, net, place: null, speed: 20 };
      practice.update(STEP, state);
      assert.equal(practice.outcome, 'untried');
      exam.count('dims', true);
      practice.update(STEP, state);
      assert.equal(practice.outcome, 'right');
    }
  }
  const city = new CityNetwork();
  const town = practicePlan({ kind: 'beams', message: 'High beams on lit city streets', shot: { net: city, scenario: { ...cityScenario(city), night: true }, leg: 2, s: 40, step: null, lately: 100 } });
  assert.ok(town.start);
  for (const m of ['Drove at night without headlights', 'High beams on lit city streets']) assert.ok(feedback(m).known);
});
