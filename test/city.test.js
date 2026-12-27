// Drives the downtown exam on the real physics, then breaks each city rule on purpose.
import test from 'node:test';
import assert from 'node:assert/strict';
import './ten.js';
import { BRAKE_CURVE, Vehicle, STEP, MPH, CAR } from '../src/physics.js';
import { LANE } from '../src/network.js';
import { CityNetwork, CityHazards, PAVED } from '../src/city.js';
import { Traffic, inTheWay } from '../src/traffic.js';
import { cityScenario, Trip } from '../src/route.js';
import { Exam, turnDirection } from '../src/rules.js';

const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
const smooth = (a, b, v) => { const t = clamp((v - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
const net = new CityNetwork();
const scenario = cityScenario(net);
function random(seed) {
  let a = seed;
  return () => { a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}

const PLANS = {
  'B1-B2': [1, { to: 0, from: 20, until: 44 }],
  'B2-B3': [0, { to: 1, from: 18, until: 50 }],
  'B3-C3': [1, { to: 0, from: 20, until: 44 }],
  'C3-D3': [0],
};
const STOP_AT = 67.2; // where the parking maneuver starts, beside the front car
const BESIDE = 2.4; // lateral position there

const line = (() => {
  const points = [];
  net.route.forEach((road, leg) => {
    const [first, ...changes] = PLANS[road.id] ?? [road.lanes - 1];
    const last = leg === net.route.length - 1;
    const next = net.route[leg + 1];
    const offset = (s) => changes.reduce((o, c) => o + (net.laneOffset(road, c.to) - o) * smooth(c.from, c.until, s), net.laneOffset(road, first))
      + (last ? (BESIDE - LANE / 2) * smooth(30, 50, s) : 0);
    const at = (r, s, o) => { const p = net.sample(r, s); return { x: p.x - p.dz * o, z: p.z + p.dx * o, dx: p.dx, dz: p.dz }; };
    const a = net.sample(road, road.length);
    const b0 = next && net.sample(next, 0);
    const turn = next ? turnDirection({ x: a.dx, z: a.dz }, { x: b0.dx, z: b0.dz }) : 'straight';
    for (let s = leg ? 0 : 14; s <= (last ? STOP_AT : road.length); s += 1) {
      let blink = null;
      for (const c of changes) if (s > c.from - 14 && s < c.until) blink = c.to === 0 ? 'left' : 'right';
      if (turn !== 'straight' && road.length - s < 35) blink = turn;
      points.push({ ...at(road, s, offset(s)), road, s, blink });
    }
    if (last) return;
    const from = at(road, road.length, offset(road.length));
    const to = at(next, 0, net.laneOffset(next, (PLANS[next.id] ?? [next.lanes - 1])[0]));
    const reach = (Math.abs(to.x - from.x) + Math.abs(to.z - from.z)) * (turn === 'straight' ? 0.33 : 0.29);
    for (let u = 0.04; u < 1; u += 0.04) {
      const w = [(1 - u) ** 3, 3 * u * (1 - u) ** 2, 3 * u * u * (1 - u), u ** 3];
      const mix = (k) => w[0] * from[k] + w[1] * (from[k] + from[`d${k}`] * reach) + w[2] * (to[k] - to[`d${k}`] * reach) + w[3] * to[k];
      points.push({ x: mix('x'), z: mix('z'), turn, blink: turn === 'straight' ? null : turn });
    }
  });
  return points;
})();

/** Two arcs that carry the rear axle back into the space: lateral position as a function of s. */
const REAR = CAR.wheelbase / 2;
const REST = { s: (net.bay.from + net.bay.to) / 2 - REAR, lat: PAVED - CAR.half - 0.28 };
function backwards(s) {
  const R = 5.4;
  const shift = REST.lat - BESIDE;
  const angle = Math.acos(1 - shift / (2 * R));
  const half = R * Math.sin(angle);
  const u = s - REST.s;
  if (u <= 0) return REST.lat;
  if (u >= 2 * half) return BESIDE;
  return u < half ? REST.lat - (R - Math.sqrt(R * R - u * u)) : BESIDE + (R - Math.sqrt(R * R - (2 * half - u) ** 2));
}

/** options switch single good habits off. */
function drive({ seed = 1, traffic: busy = true, spare = true, roll = null, school = true, blink = true, park = true, until = null, coach = false, onTip = () => {} } = {}) {
  const trip = new Trip(net, scenario);
  const traffic = new Traffic(net, random(seed));
  if (!busy) net.map.cars = 0.1; else net.map.cars = 15;
  const hazards = new CityHazards(net, traffic, random(seed + 50));
  const car = new Vehicle(net.height);
  const p0 = trip.startPose;
  const exam = new Exam();
  exam.coaching = coach;
  exam.onTip = onTip;
  exam.restart();
  car.reset(p0.x, p0.z, p0.dx, p0.dz);
  car.setSolids(net.bay.cars.map((s) => { const p = net.sample(net.bay.road, s); return { x: p.x - p.dz * net.bay.lat, z: p.z + p.dx * net.bay.lat, hx: net.bay.neighbour.front, hz: net.bay.neighbour.half, height: 1.4, what: 'a parked car' }; }));
  traffic.populate(p0);
  traffic.clearAround(p0.x, p0.z);
  hazards.reset();
  net.lights.reset();
  // Hold one approach at red while the student is on it
  const held = roll && net.road[roll.road].ends[1];
  if (roll) net.lights.color = (node, arm, move) => (node === held.node && arm === held.arm ? 'red' : Object.getPrototypeOf(net.lights).color.call(net.lights, node, arm, move));
  else delete net.lights.color;
  let i = 0, t = 0, hit = null, released = null, halting = null, stage = 'drive', worst = 0;
  car.onCollision = ({ what, id }) => { hit ??= `${what} ${id ?? ''} on ${trip.road.id} at ${trip.s.toFixed(0)} m`; };
  while (!hazards.done && t < 900 && !until?.({ trip, exam, hazards, hit })) {
    t += STEP;
    const { x, z } = car.body.position;
    const f = car.forward;
    const place = net.locate(x, z, f);
    net.lights.update(STEP, net, place, []);
    const player = { x, z, dx: f.x, dz: f.z, speed: car.speed, place };
    hazards.update(STEP, player);
    let input;
    let signal = null;
    if (stage === 'drive') {
      while (i < line.length - 2 && Math.hypot(line[i + 1].x - x, line[i + 1].z - z) <= Math.hypot(line[i].x - x, line[i].z - z)) i++;
      const here = line[i];
      signal = here.blink;
      worst = Math.max(worst, Math.hypot(here.x - x, here.z - z));
      const brakeTo = (mph, d) => Math.sqrt((mph / MPH) ** 2 + 2 * ((CAR.maxBrakeForce / CAR.mass / 9.81) < 0.7 ? 1.6 : 2.2) * Math.max(0, d)) * MPH; // a heavy pickup, a little sooner
      const end = line.at(-1);
      let want = trip.leg === 13 ? brakeTo(0, end.s - trip.s - 0.2) : 40;
      for (let j = i, d = 0; j < line.length && d < 70; j++) {
        const p = line[j];
        const limit = p.road ? net.limitAt(p.road, p.s) : 30;
        want = Math.min(want, brakeTo(p.road ? (limit === 20 && !school ? 28 : limit - 1) : p.turn === 'straight' ? 25 : 11, d));
        if (spare && d < 40) {
          // Wait short of a crosswalk with somebody in the way
          for (const ped of hazards.peds) {
            if (Math.hypot(ped.x - p.x, ped.z - p.z) < 3 && inTheWay(ped, p.x, p.z)) { want = Math.min(want, d < 6.2 ? 0 : brakeTo(0, d - 6.2)); break; }
          }
        }
        const lead = traffic.cars.find((c) => Math.hypot(c.x - p.x, c.z - p.z) < 2.2 && (c.x - x) * f.x + (c.z - z) * f.z > 0);
        if (lead) { want = Math.min(want, d < 8 ? 0 : brakeTo(lead.v * MPH, d - 8)); break; }
        if (j + 1 < line.length) d += Math.hypot(line[j + 1].x - p.x, line[j + 1].z - p.z);
      }
      if (place?.type === 'road' && place.inbound && released !== place.arm && place.light) {
        const gap = place.toStopLine - CAR.front - 0.8;
        const stopped = car.mph < 0.3 && gap < 1.5;
        const next = net.route[net.route.indexOf(net.road[place.road]) + 1];
        const rightTurn = here.blink === 'right' && next;
        if (roll?.road === place.road) {
          if (roll.stop && !stopped) want = Math.min(want, brakeTo(0, gap));
          else released = roll.creep ? null : place.arm;
        } else if (gap > -1 && (place.light === 'red' || (place.light === 'yellow' && (halting === place.arm || gap > car.speed ** 2 / 8)))) {
          halting = place.arm; // and does not change its mind on the way
          want = Math.min(want, gap < 0.3 ? 0 : brakeTo(0, gap));
          const clear = !traffic.cars.some((c) => Math.hypot(c.x - here.x, c.z - here.z) < 45 && c.v > 1);
          if (stopped && rightTurn && !place.noTurnOnRed && clear && !traffic.cars.some((c) => c.path.link)) released = place.arm;
        }
        if (roll?.creep && roll.road === place.road) want = place.toStopLine > 0.5 + CAR.front - 3.3 ? 4 : 0;
      }
      if (place?.type === 'road' && !place.inbound) released = halting = null;
      if (i > line.length - 4 && car.mph < 0.4) stage = park ? 'back' : 'leave';
      const ahead = 4 + car.speed * 0.4;
      let j = i;
      for (let d = 0; j < line.length - 1 && d < ahead; j++) d += Math.hypot(line[j + 1].x - line[j].x, line[j + 1].z - line[j].z);
      let dx = line[j].x - x, dz = line[j].z - z;
      if (j === line.length - 1) { dx += line[j].dx * ahead; dz += line[j].dz * ahead; }
      const alpha = Math.atan2(f.x * dz - f.z * dx, f.x * dx + f.z * dz);
      const angle = Math.atan2(2 * CAR.wheelbase * Math.sin(alpha), Math.hypot(dx, dz));
      const err = want - car.mph;
      input = { gas: err > 0 && want > 0 ? clamp(err / 3, 0, 1) : 0, brake: (want < 0.5 ? 0.6 : err < -0.5 ? clamp((-err / 5) * (0.75 / (CAR.maxBrakeForce / CAR.mass / 9.81)), 0, 1) : 0) ** (1 / BRAKE_CURVE), pedal: true, steer: clamp(angle / CAR.maxSteerAngle, -1, 1) };
    } else {
      // Main St runs due east here: s grows with x, lateral with z.
      const o = net.bay.road.points[0];
      const s = x - o.x - f.x * REAR;
      const lat = z - o.z - f.z * REAR;
      const yaw = Math.atan2(f.z, f.x);
      signal = 'right';
      let steer = 0;
      if (stage === 'back') {
        const look = 0.9;
        const slope = (backwards(s - look) - backwards(s - look + 0.4)) / 0.4; // lateral gained per metre back
        const wantYaw = Math.atan(slope);
        const e = lat - backwards(s);
        // Going back, the tail swings right when the nose points left of the road.
        const target = -(wantYaw - 0.9 * e);
        steer = clamp(((yaw - target) * 3) / CAR.maxSteerAngle, -1, 1);
        if (s < REST.s + 0.05) stage = 'settle';
      }
      if (stage === 'settle') steer = clamp((-yaw * 3) / CAR.maxSteerAngle, -1, 1);
      input = stage === 'back' ? { gas: 0, brake: car.speed > -0.7 && (t * 60 | 0) % 20 ? 1 : 0, steer }
        : stage === 'settle' ? { gas: car.speed < -0.05 ? 1 : 0, brake: 0, steer }
          : { gas: car.mph < 10 ? 0.5 : 0, brake: 0, steer: 0 };
      if (stage === 'settle' && Math.abs(car.speed) < 0.05) { stage = 'parked'; }
      if (stage === 'parked') input = { gas: 0, brake: 0, steer: 0 };
    }
    car.step(input);
    traffic.update(STEP, player);
    car.syncTraffic([...traffic.cars, ...hazards.movers]);
    if (spare) assert.equal(hit, null, 'collision');
    const b = car.body.position;
    const now = net.locate(b.x, b.z, car.forward);
    trip.update(now);
    exam.update(STEP, { mph: car.mph, speed: car.speed, limit: now?.limit ?? 25, signal: blink ? signal : null, look: signal, place: now, plan: trip.plan(now), alarm: hazards.advice(now)?.kind === 'stop', ...hazards.report() });
    if (trip.offRoute && !until) throw new Error(`left the route on ${now.road}`);
  }
  return { exam, hazards, trip, hit, t, worst, stage };
}
const messages = (r) => r.exam.log.map((e) => `${e.points} ${e.message}`);
const reached = (leg, s) => ({ trip }) => trip.leg > leg || (trip.leg === leg && trip.s > s);

for (const seed of [1, 2, 3, 4]) {
  test(`a careful driver finishes downtown and parks, seed ${seed}`, (ctx) => {
    const r = drive({ seed });
    ctx.diagnostic(`seed ${seed}: ${(r.t / 60).toFixed(1)} min, ${r.trip.road.id} ${r.stage}, ${JSON.stringify(r.exam.tally)}`);
    assert.deepEqual(messages(r), []);
    assert.equal(r.hazards.park.result, 'parked');
    const { walkers, vans, schools, parking } = r.exam.tally;
    assert.ok(walkers.done > 0 && walkers.done === walkers.right, 'yielded to somebody');
    assert.deepEqual([vans, schools, parking], [{ done: 2, right: 2 }, { done: 1, right: 1 }, { done: 1, right: 1 }]);
  });
}

test('nobody waits on the bumper of a student who is parking', () => {
  for (const seed of [1, 2]) for (const gap of [9, 14]) {
    const last = net.route.length - 1;
    let tail = null;
    let nearest = Infinity;
    let arrived = false;
    const r = drive({ seed, until: ({ trip, hazards }) => {
      const { traffic } = hazards;
      const before = net.route[last - 1];
      // Somebody follows closely into the last turn, and wants to go the same way
      if (!tail && trip.leg === last - 1 && trip.s > before.length - 45) {
        const lane = traffic.lane(before, 1, 0);
        for (const c of [...traffic.cars]) if (c.path === lane && c.d < trip.s) traffic.remove(c);
        tail = traffic.add(lane, trip.s - gap, 4);
        tail.plan = lane.links.find((l) => l.to?.road === net.bay.road) ?? tail.plan;
      }
      if (trip.leg === last) {
        arrived = true;
        const s = trip.s;
        for (const c of traffic.cars) if (c.path.road === net.bay.road && c.path.dir > 0 && c.d < s && s > net.bay.from - 5) nearest = Math.min(nearest, net.bay.from - c.d - c.length / 2);
      }
      return false;
    } });
    assert.ok(tail && arrived);
    assert.equal(r.hazards.park.result, 'parked');
    assert.ok(nearest > 15, `seed ${seed}, ${gap} m behind: a car ${nearest.toFixed(1)} m from the space`);
  }
});

test('a car already turning in behind the student waits well back, then goes on', () => {
  const traffic = new Traffic(net, random(2));
  net.map.cars = 0.1;
  const hazards = new CityHazards(net, traffic, random(2));
  hazards.reset();
  const { road, from } = net.bay;
  const lane = traffic.lane(road, 1, 0);
  const link = traffic.lane(net.route.at(-2), 1, 0).links.find((l) => l.to === lane);
  const o = road.points[0];
  const step = (s, place = { type: 'road', road: road.id, dir: 1, s }) => {
    const player = { x: o.x + s, z: o.z + LANE / 2, dx: 1, dz: 0, speed: 0, place };
    hazards.update(STEP, player);
    traffic.update(STEP, player);
  };
  step(-6, { type: 'node', node: road.ends[0].node.id });
  assert.equal(traffic.closed, lane);
  const car = traffic.add(lane, 1, 5);
  Object.assign(car, { path: link, d: 1 });
  for (let t = 0; t < 40; t += STEP) step(from + 12);
  assert.equal(car.path, lane);
  assert.ok(car.v < 0.1 && from - car.d - car.length / 2 > 15, `${(from - car.d).toFixed(1)} m`);
  const was = car.d;
  for (let t = 0; t < 8; t += STEP) step(from + 12, { type: 'road', road: 'B1-C1', dir: 1, s: 5 });
  assert.ok(car.d > was + 1, 'not stuck once the student has left');
});

test('no blinker round the vans and corners costs 2 each time', () => {
  const r = drive({ traffic: false, blink: false, until: reached(3, 5) });
  assert.deepEqual(messages(r), ['2 Turned right without signaling', '2 Failed to signal lane change']);
  assert.deepEqual(r.exam.tally.vans, { done: 1, right: 0 });
});

test('speeding in the school zone costs 2 per second', () => {
  const r = drive({ traffic: false, school: false, until: reached(9, 5) });
  assert.ok(r.exam.log.length > 2);
  for (const m of messages(r)) assert.match(m, /^2 Speeding in a school zone, \d+ in a 20 zone$/);
});

test('driving on past people costs 8, or hits one', () => {
  let failed = 0;
  for (let seed = 1; seed < 10; seed++) {
    const r = drive({ seed, traffic: false, spare: false, until: ({ trip, hit }) => hit || trip.leg > 5 });
    if (messages(r).includes('8 Failed to yield to a pedestrian')) failed++;
    if (r.hit) assert.match(r.hit, /^a pedestrian/);
  }
  assert.ok(failed > 1, `${failed}`);
});

test('three tries at the space, then 10 points', () => {
  const { bay } = net;
  const traffic = new Traffic(net, random(3));
  const hazards = new CityHazards(net, traffic, random(3));
  const exam = new Exam();
  const o = bay.road.points[0];
  const put = (s, lat) => {
    const player = { x: o.x + s, z: o.z + lat, dx: 1, dz: 0, speed: 0.5, place: { type: 'road', road: 'A1-B1', dir: 1, s } };
    for (let i = 0; i < 20; i++) { hazards.update(STEP, player); exam.update(STEP, { mph: 1, limit: 30, place: { type: 'node' }, ...hazards.report() }); }
  };
  for (let i = 0; i < 3; i++) { put(59.8, 4.4); put(60, 1.8); }
  assert.deepEqual(exam.log.map((e) => `${e.points} ${e.message}`), ['10 Not parked after three tries']);
  hazards.reset();
  exam.restart();
  put(59.8, 5.6); // wheels on the sidewalk
  assert.deepEqual(exam.log.map((e) => `${e.points} ${e.message}`), ['5 Hit the curb while parking']);
});

/** Feed the examiner one red light: over the line, optionally pausing, then out on another arm. */
function red({ stop = false, signal = 'right', sign = false, pause = null, turnsGreen = false, exit = { x: 1, z: 0 }, wrongWay = false }) {
  const exam = new Exam();
  const north = { x: 0, z: -1 };
  let light = 'red';
  const step = (place, mph, n = 1) => { for (let i = 0; i < n; i++) exam.update(STEP, { mph, limit: 25, signal, place }); };
  const road = (toStopLine) => ({ type: 'road', arm: 'a', road: 'a', dir: 1, inbound: true, heading: north, control: 'signal', light, leftLight: light, lane: 1, rightmost: true, noTurnOnRed: sign, toStopLine });
  step(road(8), stop ? 0 : 12, 5);
  step(road(1), 6);
  if (pause !== null) step(road(pause + CAR.front), 0, 30);
  if (turnsGreen) light = 'green';
  step(road(-3), 6);
  step({ type: 'node' }, 8);
  step({ type: 'road', arm: 'b', road: 'b', dir: wrongWay ? -1 : 1, inbound: false, heading: exit, lane: wrongWay ? null : 1, wrongWay }, 12, 60);
  return exam.log.map((e) => `${e.points} ${e.message}`);
}

test('turning right on red', () => {
  assert.deepEqual(red({ stop: true }), []);
  assert.deepEqual(red({}), ['5 Rolled a right turn on red without stopping']);
  assert.deepEqual(red({ stop: true, sign: true }), ['8 Turned right at a NO TURN ON RED sign']);
  assert.deepEqual(red({ sign: true }), ['8 Turned right at a NO TURN ON RED sign'], 'one mistake, one charge');
  assert.deepEqual(red({ stop: true, exit: { x: 0, z: -1 } }), ['10 Ran a red light']);
});

test('stopping on the crosswalk at a red light costs 5, not a red light', () => {
  assert.deepEqual(red({ signal: null, pause: -3, turnsGreen: true, exit: { x: 0, z: -1 } }), ['5 Blocked the crosswalk at a red light']);
  assert.deepEqual(red({ signal: null, pause: -1, turnsGreen: true, exit: { x: 0, z: -1 } }), [], 'over the line but short of the crosswalk');
  assert.deepEqual(red({ stop: true, pause: -3 }), [], 'edging out for a legal right turn');
});

test('the wrong way on a one-way street costs 10 once', () => {
  assert.deepEqual(red({ stop: true, wrongWay: true }), ['10 Wrong way on a ONE WAY street']);
  const at = net.lanePose(net.road['B1-B2'], 40, -1, 0);
  const place = net.locate(at.x, at.z, { x: at.dx, z: at.dz });
  assert.equal(place.wrongWay, true);
  assert.equal(place.light, null);
});

test('people cross only on WALK, and are clear before cross traffic moves', () => {
  const traffic = new Traffic(net, random(8));
  traffic.target = () => 0;
  const hazards = new CityHazards(net, traffic, random(8));
  const player = { x: net.node.B2.x + 20, z: net.node.B2.z + 20, dx: 1, dz: 0, speed: 0, place: null };
  net.lights.reset();
  let crossings = 0;
  const before = new Map();
  for (let t = 0; t < 200; t += STEP) {
    net.lights.update(STEP, net, null);
    hazards.update(STEP, player);
    for (const p of hazards.peds) {
      if (p.inRoad && !before.get(p)) { crossings++; assert.notEqual(net.lights.walk(p.node, p.arm), 'stop'); }
      if (p.inRoad) assert.notEqual(net.lights.color(p.node, p.arm, 'through'), 'green');
      before.set(p, p.inRoad);
    }
  }
  assert.ok(crossings > 100, `${crossings}`);
});

function overlap(a, b) {
  const axes = [a, b].flatMap((c) => [[Math.cos(c.heading), Math.sin(c.heading)], [-Math.sin(c.heading), Math.cos(c.heading)]]);
  const half = (c, [x, z]) => (c.length / 2 - 0.1) * Math.abs(Math.cos(c.heading) * x + Math.sin(c.heading) * z) + (c.width / 2 - 0.1) * Math.abs(-Math.sin(c.heading) * x + Math.cos(c.heading) * z);
  return axes.every((ax) => Math.abs((a.x - b.x) * ax[0] + (a.z - b.z) * ax[1]) < half(a, ax) + half(b, ax));
}

for (const seed of [21, 22, 23]) test(`city AI drivers obey lights and miss people, vans and each other, seed ${seed}`, (ctx) => {
  net.map.cars = 15;
  const traffic = new Traffic(net, random(seed));
  const hazards = new CityHazards(net, traffic, random(seed));
  const player = { x: net.node.B2.x + 40, z: net.node.B2.z + 40, dx: 1, dz: 0, speed: 0, place: null };
  net.lights.reset();
  traffic.populate(player);
  const vans = hazards.vans.map((v) => { const p = net.lanePose(v.road, v.s); return { ...v, x: p.x, z: p.z, heading: Math.atan2(p.dz, p.dx), id: 'van' }; });
  let lights = 0, passed = 0;
  for (let t = 0; t < 420; t += STEP) {
    net.lights.update(STEP, net, null, []);
    hazards.update(STEP, player);
    const was = traffic.cars.map((c) => [c, c.path, c.d]);
    traffic.update(STEP, player);
    for (const [c, path, d] of was) {
      if (!path.end || c.path !== path) continue;
      const line = path.length - 6 - c.length / 2;
      if (d <= line && c.d > line) { lights++; assert.notEqual(net.lights.color(path.end.node, path.end.arm, 'through'), 'red', `ran a red on ${path.road.id}`); }
      if (path.road.vans && d < path.road.vans[0].s && c.d >= path.road.vans[0].s) passed++;
    }
    const all = [...traffic.cars, ...vans];
    traffic.cars.forEach((a, i) => {
      for (const b of [...all.slice(i + 1), ...hazards.peds]) if (Math.hypot(a.x - b.x, a.z - b.z) < 7 && overlap(a, b)) assert.fail(`t=${t.toFixed(0)} ${a.path.road?.id ?? a.path.node.id + a.path.move} d${a.d.toFixed(0)} v${a.v.toFixed(1)} touches ${b.what ?? b.id} ${b.path?.road?.id ?? ''} v${b.v}`);
      assert.ok(a.idle < 100, `stuck on ${a.path.road?.id}`);
    });
  }
  ctx.diagnostic(`${lights} lights, ${passed} vans passed, ${traffic.cars.length} cars`);
  assert.ok(lights > 60 && passed > 2);
});

test('right on red with the real car', () => {
  const at = (road, leg, { seed = 1, ...rest } = {}) => drive({ seed, traffic: false, roll: { road, ...rest }, until: reached(leg + 1, 15) });
  const legal = at('C1-B1', 1, { stop: true });
  assert.deepEqual(messages(legal), []);
  assert.deepEqual(legal.exam.tally.redTurns, { done: 1, right: 1 });
  assert.deepEqual(messages(at('C1-B1', 1)), ['5 Rolled a right turn on red without stopping']);
  assert.deepEqual(messages(at('B2-B3', 3, { stop: true })), ['8 Turned right at a NO TURN ON RED sign']);
  assert.deepEqual(messages(at('B1-B2', 2, { seed: 3 })), ['10 Ran a red light']); // nobody is crossing with this seed
  let stopped = 0;
  const creep = drive({ traffic: false, roll: { road: 'B1-B2', creep: true }, until: ({ trip, exam }) => trip.leg === 2 && exam.log.length && ++stopped > 120 });
  assert.deepEqual(messages(creep), ['5 Blocked the crosswalk at a red light']);
  delete net.lights.color;
});

test('driving against the arrows is one charge, wherever the car is on the street', () => {
  for (const lat of [-5, -2, 0, 2, 5]) {
    const exam = new Exam();
    for (let s = 85; s > 20; s -= 0.1) {
      const p = net.sample(net.road['B1-B2'], s);
      const place = net.locate(p.x - p.dz * lat, p.z + p.dx * lat, { x: -p.dx, z: -p.dz });
      exam.update(STEP, { mph: 13, limit: place.limit, signal: null, place });
    }
    assert.deepEqual(exam.log.map((e) => e.points), [10], `at ${lat}: ${exam.log.map((e) => e.message)}`);
  }
});

test('coaching downtown: tips for the vans, the turns and the school zone', (ctx) => {
  const seen = [];
  const good = drive({ coach: true, onTip: (tip) => seen.push(tip.text) });
  ctx.diagnostic(`followed ${good.exam.coach.followed}, missed ${good.exam.coach.missed}: ${seen.join(', ')}`);
  assert.deepEqual(messages(good), []);
  assert.equal(good.exam.coach.missed, 0);
  assert.ok(good.exam.coach.followed >= 4);
  const silent = [];
  const bad = drive({ coach: true, blink: false, onTip: (tip) => silent.push(tip.text) });
  assert.ok(silent.includes('Signal left before passing the van') || silent.includes('Signal & check blind spot before passing the van'), silent.join());
  assert.ok(bad.exam.coach.missed > 5 && bad.exam.log.length > 5);
  const fast = [];
  drive({ coach: true, school: false, traffic: false, onTip: (tip) => fast.push(tip.text), until: ({ trip }) => trip.leg > 8 });
  assert.ok(fast.includes('Slow down to 20 MPH'), fast.join());
});
