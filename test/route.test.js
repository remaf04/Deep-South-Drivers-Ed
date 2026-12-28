// Drives every exam scenario end to end on the real physics, hills and signal timing.
import test from 'node:test';
import assert from 'node:assert/strict';
import './ten.js';
import { BRAKE_CURVE, Vehicle, STEP, MPH, CAR, lockAt } from '../src/physics.js';
import { RoadNetwork, BAY, LANE, wetMargin } from '../src/network.js';
import { Traffic } from '../src/traffic.js';
import { Hazards } from '../src/hazards.js';
import { buildScenarios, Trip } from '../src/route.js';
import { Exam, turnDirection } from '../src/rules.js';

const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
const smooth = (a, b, v) => { const t = clamp((v - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
const net = new RoadNetwork();
const scenarios = buildScenarios(net);

/** Lane plan: [lane at start, then { to, from, until } changes]. Everything else keeps right. */
const accel = net.road.interstate.accel;
const boulevard = net.road['mall-blvd'].length;
const PLANS = {
  interstate: [2, { to: 1, from: accel.from + 150, until: accel.from + 260 },
    { to: 0, from: net.road.interstate.work.line - 190, until: net.road.interstate.work.line - 90 },
    { to: 1, from: net.road.interstate.work.to + 10, until: net.road.interstate.work.to + 90 }],
  'mall-blvd': [1, { to: 0, from: 90, until: 170 }, { to: -1, from: boulevard - BAY + 5, until: boulevard - 45 }],
  'dogwood-dr': [0, { to: 1, from: 90, until: 170 }],
};

/** A followable line of { x, z, road, s, blink } points through the whole scenario. */
function buildLine(scenario) {
  const line = [];
  const { start, end } = scenario;
  for (let leg = start.road; leg <= end.road; leg++) {
    const road = net.route[leg % net.route.length];
    const [first, ...changes] = PLANS[road.id] ?? [road.lanes - 1];
    const from = leg === start.road ? start.s : road.id === 'interstate' ? accel.from : 0;
    const to = leg === end.road ? end.s + 40 : road.length;
    const next = net.route[(leg + 1) % net.route.length];
    const last = net.sample(road, road.length);
    const out = net.sample(next, 0);
    const turn = road.ends[1] ? turnDirection({ x: last.dx, z: last.dz }, { x: out.dx, z: out.dz }) : 'straight';
    const offset = (s) => changes.reduce((o, c) => o + (net.laneOffset(road, c.to) - o) * smooth(c.from, c.until, s), net.laneOffset(road, first)) + net.workShift(road, s);
    const at = (r, s, o) => { const p = net.sample(r, s); return { x: p.x - p.dz * o, z: p.z + p.dx * o, dx: p.dx, dz: p.dz, k: p.k }; };
    for (let s = from; s <= to; s += 1) {
      let blink = null;
      let lane = first;
      for (const c of changes) {
        if (s > c.from - 40 && s < c.until) blink = c.to < lane ? 'left' : 'right';
        lane = c.to;
      }
      if (turn !== 'straight' && road.length - s < 40) blink = turn;
      line.push({ ...at(road, s, offset(s)), road, s, blink });
    }
    if (leg < end.road && road.ends[1]) {
      const a = at(road, road.length, offset(road.length));
      const b = at(next, 0, net.laneOffset(next, (PLANS[next.id] ?? [next.lanes - 1])[0]));
      const reach = (Math.abs(b.x - a.x) + Math.abs(b.z - a.z)) * (turn === 'straight' ? 0.33 : 0.29);
      for (let u = 0.03; u < 1; u += 0.03) {
        const w = [(1 - u) ** 3, 3 * u * (1 - u) ** 2, 3 * u * u * (1 - u), u ** 3];
        const mix = (k) => w[0] * a[k] + w[1] * (a[k] + a[`d${k}`] * reach) + w[2] * (b[k] - b[`d${k}`] * reach) + w[3] * b[k];
        line.push({ x: mix('x'), z: mix('z'), turn, blink: turn === 'straight' ? null : turn });
      }
    }
  }
  return line;
}

function random(seed) {
  let a = seed;
  return () => { a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}

function drive(scenario, { obeyLights = true, blink = true, seed = null, lights = true, wetCare = true, flaggers = true, look = true, rail = true, yields = true, curves = true, turns = true, watchDeer = true, crash = false, gap = 4, pass = null, until = null, coach = false, onTip = null } = {}) {
  const line = buildLine(scenario);
  const trip = new Trip(net, scenario);
  const car = new Vehicle(net.height);
  const exam = new Exam();
  exam.coaching = coach;
  if (onTip) exam.onTip = (tip) => onTip(tip, trip);
  exam.restart();
  const p0 = trip.startPose;
  car.reset(p0.x, p0.z, p0.dx, p0.dz);
  let i = 0, t = 0, worst = 0, released = null, top = 0;
  const states = new Set();
  const traffic = new Traffic(net, random(seed ?? 1));
  if (seed === null) traffic.target = () => 0; // hazards only
  traffic.populate(p0);
  traffic.clearAround(p0.x, p0.z);
  const hazards = new Hazards(net, traffic, random((seed ?? 1) + 100));
  hazards.reset({ road: trip.road.id, s: trip.s });
  net.lights.reset();
  let out = 0; // 0 in lane .. 1 in the oncoming lane
  let hit = null, met = 0, warned = false, stopping = false;
  car.onCollision = ({ id, what }) => { hit ??= `${what} ${id} on ${trip.road.id} at ${trip.s.toFixed(0)} m, player ${car.mph.toFixed(0)} mph, other ${JSON.stringify(traffic.cars.filter((c) => c.id === id).map((c) => [c.path.road?.id ?? c.path.move, c.d | 0, c.v]))}`; };
  while (!trip.finished && t < 1200 && !(until?.({ trip, exam, hazards, car, hit }))) {
    t += STEP;
    const { x, z } = car.body.position;
    const f = car.forward;
    const place = net.locate(x, z, f);
    net.lights.update(STEP, net, place, traffic.occupiedBays);
    hazards.update(STEP, { x, z, dx: f.x, dz: f.z, speed: car.speed, place });
    car.setGrip(hazards.grip);
    const raining = hazards.weather.raining || hazards.weather.wet > 0.5;
    while (i < line.length - 2 && Math.hypot(line[i + 1].x - x, line[i + 1].z - z) <= Math.hypot(line[i].x - x, line[i].z - z)) i++;
    const here = line[i];
    worst = Math.max(worst, Math.hypot(here.x - x, here.z - z));
    top = Math.max(top, car.mph);

    let want = 70;
    const brakeTo = (mph, dist) => Math.sqrt((mph / MPH) ** 2 + 2 * 2.2 * Math.max(0, dist)) * MPH;
    for (let j = i, d = 0; j < line.length && d < 160; j++) {
      const p = line[j];
      const cap = p.road ? Math.min(net.limitAt(p.road, p.s) - (raining && wetCare ? wetMargin(net.limitAt(p.road, p.s)) + 1.5 : 1), p.k ? Math.sqrt(3 / Math.abs(p.k)) * MPH : 99, curves && p.road.curves?.some((c) => p.s > c.from - 5 && p.s < c.to) ? 36 : 99) : p.turn === 'straight' ? 40 : 12;
      want = Math.min(want, brakeTo(cap, d));
      if (j + 1 < line.length) d += Math.hypot(line[j + 1].x - p.x, line[j + 1].z - p.z);
    }
    if (place?.type === 'road' && place.inbound && released !== place.arm) {
      const gap = place.toStopLine - CAR.front - 1;
      if (place.control === 'stop') {
        want = Math.min(want, brakeTo(0, gap));
        if (gap < 0.3) want = 0;
        const node = net.road[place.road].ends[1].node;
        const busy = traffic?.cars.some((c) => Math.max(Math.abs(c.x - node.x), Math.abs(c.z - node.z)) < node.half + 1 && (c.path.link || c.released));
        if (car.mph < 0.3 && gap < 2 && (!turns || (!busy && !traffic.ahead(node)))) released = place.arm;
      } else if (yields && here.blink === 'left' && ['flash', 'yellow'].includes(place.leftLight) && gap > -1 && gap < 30
        && traffic.oncoming(net.road[place.road].ends[1].node, net.road[place.road].ends[1].arm) < 11) {
        want = gap < 0.3 ? 0 : Math.min(want, brakeTo(0, gap));
      } else if (obeyLights && gap > -1 && (place.light === 'red' || (place.light === 'yellow' && (gap > car.speed ** 2 / (here.blink ? 12 : 8) || car.mph < 1 || stopping)))) {
        stopping = true; // once braking for a yellow, see it through
        want = Math.min(want, brakeTo(0, gap));
        if (gap < 0.3) want = 0;
      }
    }
    if (place?.light === 'green' || place?.type !== 'road') stopping = false;
    if (place?.type === 'road' && !place.inbound) released = null;

    // Hazards: the paddle, deer in the road, and log trucks
    if (flaggers && place?.flagger?.paddle === 'stop' && place.flagger.toLine > 0) {
      const line = place.flagger.toLine - CAR.front - 1;
      want = Math.min(want, brakeTo(0, line));
      if (line < 0.3) want = 0;
    }
    if (rail && place?.rail?.active && place.rail.toLine > 0) {
      const line = place.rail.toLine - CAR.front - 1;
      want = line < 0.3 ? 0 : Math.min(want, brakeTo(0, line));
    }
    if (hazards.crossing && watchDeer) {
      const ahead = hazards.crossing.s - trip.s - CAR.front - 6;
      if (ahead > -4) want = Math.min(want, ahead < 1 ? 0 : brakeTo(0, ahead));
    }
    const { truck } = hazards;
    const clearAhead = !traffic.cars.some((c) => c.path.road === trip.road && c.path.dir < 0 && trip.road.length - c.d > trip.s - 10 && trip.road.length - c.d < trip.s + 420);
    const passing = pass && truck && truck.gap > -(truck.length + 16)
      && (out > 0.05 || (truck.gap < 78 && clearAhead && pass.from < trip.s && trip.s < pass.from + 60));
    out = clamp(out + (passing ? STEP / 2.2 : -STEP / 2.2), 0, 1);
    if (truck && truck.gap > 0 && !passing) want = Math.min(want, Math.max(0, 37 + (truck.gap - Math.max(8, car.speed * gap)) * 0.5));
    if (passing) want = 59;
    if (passing) Object.assign(here, { blink: pass.blink ? 'left' : null, look: 'left' });

    // Keep a safe distance from anyone on the line ahead
    if (!passing) {
      for (let j = i, d = 0; j < line.length - 1 && d < 80; j++) {
        const lead = traffic.cars.find((c) => Math.hypot(c.x - line[j].x, c.z - line[j].z) < 2.4 && (c.x - x) * f.x + (c.z - z) * f.z > 0);
        if (lead) { met++; want = Math.min(want, brakeTo(lead.v * MPH, d - 9 - car.speed * 0.9)); if (d < 9) want = 0; break; }
        d += Math.hypot(line[j + 1].x - line[j].x, line[j + 1].z - line[j].z);
      }
    }

    // Nor move over into anyone beside: fall back until there is room
    if (!passing && here.road && here.blink && here.road.length - here.s > 60) {
      const over = here.blink === 'left' ? -1 : 1;
      const beside = traffic.cars.find((c) => {
        const [along, across] = [(c.x - x) * f.x + (c.z - z) * f.z, (c.z - z) * f.x - (c.x - x) * f.z];
        return c.path.road === here.road && c.path.dir > 0 && along > -9 && along < 13 && across * over > 1.2 && across * over < LANE * 1.4;
      });
      if (beside) want = Math.min(want, Math.max(0, beside.v * MPH - 6));
    }

    const ahead = 5 + car.speed * 0.45;
    let j = i;
    for (let d = 0; j < line.length - 1 && d < ahead; j++) d += Math.hypot(line[j + 1].x - line[j].x, line[j + 1].z - line[j].z);
    const s = smooth(0, 1, out) * LANE; // step left to overtake
    const dx = line[j].x + (line[j].dz ?? 0) * s - x, dz = line[j].z - (line[j].dx ?? 0) * s - z;
    const alpha = Math.atan2(f.x * dz - f.z * dx, f.x * dx + f.z * dz);
    const angle = Math.atan2(2 * CAR.wheelbase * Math.sin(alpha), Math.hypot(dx, dz));
    const lock = lockAt(car.speed);
    const err = want - car.mph;
    car.step({ gas: err > 0 ? clamp(err / 3, 0, 1) : 0, brake: (want === 0 ? 0.6 : err < -0.5 ? clamp(-err / 5, 0, 1) : 0) ** (1 / BRAKE_CURVE), pedal: true, steer: clamp(angle / lock, -1, 1) });
    traffic.update(STEP, { x, z, dx: f.x, dz: f.z, speed: car.speed, place });
    car.syncTraffic([...traffic.cars, ...hazards.movers]);
    if (watchDeer && !crash) assert.equal(hit, null, 'collision');
    const b = car.body.position;
    const now = net.locate(b.x, b.z, car.forward);
    trip.update(now);
    exam.update(STEP, { mph: car.mph, limit: now?.limit ?? 45, signal: blink ? here.blink : null, look: look ? here.look ?? here.blink : null, place: now, headlights: lights && raining, plan: trip.plan(now), alarm: warned, ...hazards.report() });
    const advice = hazards.advice(now, now?.limit ?? 45, car.mph);
    warned = advice?.kind === 'stop' || !!advice?.urgent;
    if (now?.road) states.add(now.road);
    if (trip.offRoute) throw new Error(`left the route on ${now.road}`);
  }
  if (until) return { exam, hit, trip, hazards };
  assert.ok(trip.finished, `${scenario.id} did not finish; stuck on ${trip.road.id} at ${trip.s.toFixed(0)} m`);
  return { exam, tally: exam.tally, worst, t, top, met, roads: states.size };
}

const state = (id) => scenarios.find((s) => s.id === id);
const messages = (r) => r.exam.log.map((e) => `${e.points} ${e.message}`);

for (const scenario of scenarios) {
  test(`${scenario.name}: a careful driver finishes with 100 points`, (ctx) => {
    const r = drive(scenario);
    ctx.diagnostic(`${scenario.id} ${(r.t / 60).toFixed(1)} min, top ${r.top.toFixed(0)} mph, off line by ${r.worst.toFixed(2)} m, ${JSON.stringify(r.tally)}`);
    assert.deepEqual(r.exam.log.map((e) => e.message), []);
    assert.ok(r.worst < 1.3 * Math.max(1, CAR.wheelbase / 3), `strayed ${r.worst.toFixed(2)} m from the line`);
  });
}

test('Tennessee without a blinker: the merge and both lane changes cost 2 each', () => {
  const r = drive(scenarios.find((s) => s.id === 'TN'), { blink: false });
  assert.deepEqual(r.exam.log.map((e) => e.message), Array(3).fill('Failed to signal lane change'));
});

test('no looks over the shoulder: the same three lane changes cost 2 each', () => {
  const r = drive(state('TN'), { look: false });
  assert.deepEqual(messages(r), Array(3).fill('2 Failed to check blind spot'));
  assert.deepEqual(r.exam.tally.looks, { done: 3, right: 0 });
});

test('taking the foothill bends at the posted 45 costs 2 for each', () => {
  const r = drive(state('TN'), { curves: false });
  assert.ok(messages(r).length >= 2, messages(r).join());
  for (const m of messages(r)) assert.match(m, /^2 Unsafe curve speed, 4\d on a 35 mph bend$/);
});

test('railroad crossing: driving on costs 10, and stopping on the track means a train', () => {
  const past = drive(state('MS'), { rail: false, until: ({ trip }) => trip.leg === 1 && trip.s > 660 });
  assert.deepEqual(messages(past), ['10 Failed to stop at the railroad crossing']);
  assert.deepEqual(past.exam.tally.trains, { done: 1, right: 0 });
  const { rail } = net;
  const traffic = new Traffic(net, random(1));
  traffic.target = () => 0;
  const hazards = new Hazards(net, traffic, random(3));
  const car = new Vehicle(net.height);
  const at = (s) => { const p = net.lanePose(rail.road, s); return { ...p, speed: 0, place: net.locate(p.x, p.z, { x: p.dx, z: p.dz }) }; };
  const here = at(rail.s);
  car.reset(here.x, here.z, here.dx, here.dz);
  let hit = null;
  car.onCollision = ({ what }) => { hit ??= what; };
  hazards.update(STEP, at(rail.line - 100));
  assert.equal(rail.active, true);
  let t = 0;
  for (; t < 40 && !hit; t += STEP) {
    hazards.update(STEP, here);
    car.syncTraffic(hazards.movers);
    car.step({ gas: 0, brake: 1, steer: 0 });
  }
  assert.equal(hit, 'a train');
  assert.ok(t > 15 && t < 20 && hazards.gate === 1, `after ${t.toFixed(1)} s`);
  while (rail.active && t < 60) { hazards.update(STEP, here); t += STEP; }
  for (let i = 0; i < 60 * 25; i++) hazards.update(STEP, here);
  assert.ok(t < 30 && hazards.gate === 0 && !hazards.trainCars.length, 'then the arms go up and the road opens');
});

test('turning left across oncoming cars on the flashing arrow costs 8, or a crash', () => {
  const charged = ['AL', 'GA', 'ALL'].flatMap((id) => {
    const r = drive(state(id), { yields: false, watchDeer: true, crash: true, until: ({ hit, trip }) => hit || (id === 'AL' && trip.leg === 4) });
    return messages(r).filter((m) => m === '8 Failed to yield on flashing yellow arrow');
  });
  assert.ok(charged.length >= 1, `${charged.length}`);
});

test('the route is a closed loop through all four states', () => {
  assert.deepEqual(net.borders.map((b) => b.state), ['MS', 'AL', 'TN', 'GA']);
  net.route.forEach((road, i) => {
    const next = net.route[(i + 1) % net.route.length];
    if (road.ends[1]) assert.equal(road.ends[1].node, next.ends[0].node);
  });
});

test('terrain stays below the pavement and grades stay drivable', () => {
  for (const road of net.roads) {
    road.points.forEach((p, i) => {
      for (const lat of [-road.paved, 0, road.paved]) {
        assert.ok(net.chunkHeight(p.x - p.dz * lat, p.z + p.dx * lat) < p.h - 0.05, `${road.id} buried at ${p.s}`);
      }
      if (i) assert.ok(Math.abs(p.h - road.points[i - 1].h) / 2 < 0.1, `${road.id} too steep at ${p.s}`);
    });
  }
});

test('lights: crossing streets are never open together, and the bay gets its arrow', () => {
  const node = net.node.arrow;
  const waiting = { type: 'road', road: 'mall-blvd', dir: 1, lane: -1 };
  let arrow = 0, flash = 0;
  for (let t = 0; t < 120; t += STEP) {
    net.lights.update(STEP, net, waiting);
    const c = (arm, move) => !['red', 'flash'].includes(net.lights.color(node, arm, move));
    assert.ok(!((c('N', 'through') || c('N', 'left')) && (c('E', 'through') || c('E', 'left'))));
    assert.ok(!(net.lights.color(node, 'E', 'left') === 'green' && c('W', 'through')), 'the green arrow is protected');
    if (net.lights.color(node, 'E', 'left') === 'flash') { flash += STEP; assert.equal(net.lights.color(node, 'E', 'through'), 'green'); }
    if (net.lights.color(node, 'E', 'left') === 'green') arrow += STEP;
  }
  assert.ok(arrow > 12 && flash > 24, 'both arrows keep coming round');
});

test('reset returns to the lane, or to the missed turn when off route', () => {
  const trip = new Trip(net, scenarios.find((s) => s.id === 'MS'));
  const stub = net.lanePose(net.road['delta-W'], 60);
  trip.update(net.locate(stub.x, stub.z, { x: stub.dx, z: stub.dz }));
  assert.equal(trip.offRoute, true);
  const pose = trip.resetPose(stub.x, stub.z);
  const back = net.locate(pose.x, pose.z, { x: pose.dx, z: pose.dz });
  assert.equal(back.road, 'us82');
  assert.ok(Math.abs(back.lateral - LANE / 2) < 0.05);
  assert.ok(back.toStopLine > 40);
});

for (const scenario of scenarios) {
  test(`${scenario.name} in traffic: no collisions, no points lost`, (ctx) => {
    for (const seed of scenario.id === 'ALL' ? [1] : [2, 3, 4]) {
      const r = drive(scenario, { seed });
      ctx.diagnostic(`${scenario.id} seed ${seed}: ${(r.t / 60).toFixed(1)} min, following someone ${(r.met / 60).toFixed(0)} s`);
      assert.deepEqual(r.exam.log.map((e) => e.message), []);
    }
  });
}


test('every hazard turns up in its own states', () => {
  const met = Object.fromEntries(scenarios.map((s) => [s.id, drive(s).tally]));
  assert.deepEqual(['MS', 'AL', 'TN', 'GA'].map((id) => met[id].flaggers), Array(4).fill({ done: 1, right: 1 }), 'a flagger in all four');
  assert.deepEqual(['MS', 'AL', 'TN', 'GA'].map((id) => met[id].deer.done), [1, 0, 1, 0]);
  assert.deepEqual(['MS', 'AL', 'TN', 'GA'].map((id) => met[id].storms.done), [0, 1, 0, 1]);
  assert.deepEqual([met.ALL.flaggers, met.ALL.deer, met.ALL.storms].map((c) => c.right), [4, 2, 2]);
});

test('log truck: following at one second costs 5, once', () => {
  const r = drive(state('MS'), { gap: 1, until: ({ trip }) => trip.leg === 1 });
  assert.deepEqual(messages(r), ['5 Tailgating commercial vehicle']);
});

for (const [name, option, cost, tally] of [
  ['in the passing zone with a signal is free', { from: 1660, blink: true }, [], { done: 1, right: 1 }],
  ['without a signal costs 2', { from: 1660, blink: false }, ['2 Passed without signaling'], { done: 1, right: 0 }],
  ['on a double yellow costs 8 and nothing more', { from: 1480, blink: true }, ['8 Passed on a double yellow line'], { done: 1, right: 0 }],
]) {
  test(`passing a log truck ${name}`, () => {
    const r = drive(state('MS'), { pass: option, until: ({ trip }) => trip.s > 2350 });
    assert.deepEqual(messages(r), cost);
    assert.deepEqual(r.exam.tally.trucks, tally);
  });
}
test('Alabama also has room to pass its log truck', () => {
  const r = drive(state('AL'), { gap: 3.1, pass: { from: 205, blink: true }, until: ({ trip }) => trip.leg === 4 && trip.s > 640 });
  assert.deepEqual(r.exam.tally.trucks, { done: 1, right: 1 });
  assert.deepEqual(messages(r), []);
});

test('ignoring the deer means hitting it', () => {
  for (const id of ['MS', 'TN']) {
    const r = drive(state(id), { watchDeer: false, until: ({ hit, hazards }) => hit || hazards.deerDone.size && !hazards.crossing });
    assert.match(r.hit ?? 'missed', /^a deer/, id);
  }
});

test('rain: no lights costs 5, too fast costs 5', () => {
  const dark = drive(state('AL'), { lights: false, until: ({ trip }) => trip.leg === 4 && trip.s > 120 });
  assert.deepEqual(messages(dark), ['5 Rain: headlights and wipers not on']);
  const fast = drive(state('AL'), { wetCare: false, until: ({ trip }) => trip.leg === 3 && trip.s > 600 });
  assert.equal(messages(fast).length, 1);
  assert.match(messages(fast)[0], /^5 Driving too fast for wet conditions/);
});

test('driving past the STOP paddle costs 10', () => {
  const r = drive(state('TN'), { flaggers: false, until: ({ trip }) => trip.road.id === 'interstate' && trip.s > 1700 });
  assert.deepEqual(messages(r), ["10 Ran the flagger's STOP paddle"]);
});

for (const scenario of scenarios.slice(1)) {
  test(`${scenario.name} with coaching: a careful driver follows every tip and keeps 100 points`, (ctx) => {
    const seen = [];
    const { exam } = drive(scenario, { coach: true, onTip: (tip, trip) => seen.push(`${trip.road.id} ${trip.s.toFixed(0)}: ${tip.text}`) });
    ctx.diagnostic(`${scenario.id} followed ${exam.coach.followed}, missed ${exam.coach.missed}\n${seen.join('\n')}`);
    assert.deepEqual(exam.log, []);
    assert.ok(exam.coach.followed > 0);
    assert.equal(exam.coach.missed, 0);
  });
}

test('coaching: ignored tips still cost the usual points', () => {
  const seen = [];
  const onTip = (tip) => seen.push(tip.text);
  const tn = drive(state('TN'), { coach: true, blink: false, look: false, curves: false, onTip });
  const lost = messages(tn).join();
  assert.equal(messages(tn).filter((m) => m === '2 Failed to signal lane change').length, 3);
  assert.equal(messages(tn).filter((m) => m === '2 Failed to check blind spot').length, 3);
  assert.match(lost, /Unsafe curve speed/);
  assert.ok(seen.includes('Signal & check blind spot before merging'));
  assert.ok(seen.includes('Slow down to 35 MPH for the curve'));
  assert.ok(tn.exam.coach.missed >= 3);
  const dark = drive(state('AL'), { coach: true, lights: false });
  assert.deepEqual(messages(dark), ['5 Rain: headlights and wipers not on']);
});

test('the distance runs down smoothly to 0 with the front bumper at the stop line, between steps too', () => {
  const trip = new Trip(net, state('MS'));
  const { road } = trip;
  const setback = net.stopSetback(road.ends[1].node);
  let before = Infinity;
  for (let s = road.length - 300; s < road.length - 0.1; s += 0.4) { // a step at 54 mph
    const p = net.lanePose(road, s);
    trip.update(net.locate(p.x, p.z, { x: p.dx, z: p.dz }));
    for (const part of [0, 0.2]) {
      const { feet } = trip.instructionAt(p.dx * part, p.dz * part);
      const exact = Math.max(0, road.length - s - part - setback - CAR.front) * 3.28084;
      assert.ok(Math.abs(feet - exact) < 0.7, `${feet} should be ${exact}`);
      assert.ok(feet <= before);
      before = feet;
    }
  }
  assert.equal(before, 0);
});
