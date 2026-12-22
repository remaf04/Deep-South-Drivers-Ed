// The parking lot course, driven by a robot with the real car.
import test from 'node:test';
import assert from 'node:assert/strict';
import { CAR, STEP, TurnSignals, Vehicle } from '../src/physics.js';
import { BARS, BAY, CURB, ISLANDS, LotHazards, LotNetwork, LotTraffic, LotTrip, lotScenario, SLALOM, STALLS } from '../src/lot.js';
import { Exam } from '../src/rules.js';

const AXLE = CAR.wheelbase / 2;
const R = 5.3;
/** Points every 10 cm: straight lines through the corners given, rounded with radius r. */
function rounded(corners, r = R) {
  const points = [];
  const line = (a, b) => { const l = Math.hypot(b[0] - a[0], b[1] - a[1]); for (let d = 0; d < l; d += 0.1) points.push([a[0] + ((b[0] - a[0]) * d) / l, a[1] + ((b[1] - a[1]) * d) / l]); };
  let from = corners[0];
  for (let i = 1; i < corners.length - 1; i++) {
    const [p, c, q] = [corners[i - 1], corners[i], corners[i + 1]];
    const unit = (a, b) => { const l = Math.hypot(b[0] - a[0], b[1] - a[1]); return [(b[0] - a[0]) / l, (b[1] - a[1]) / l]; };
    const [u, w] = [unit(c, p), unit(c, q)];
    const start = [c[0] + u[0] * r, c[1] + u[1] * r];
    line(from, start);
    for (let k = 0; k <= 50; k++) { // right angles only
      const a = (k / 50) * (Math.PI / 2);
      points.push([c[0] + u[0] * r * (1 - Math.sin(a)) + w[0] * r * (1 - Math.cos(a)), c[1] + u[1] * r * (1 - Math.sin(a)) + w[1] * r * (1 - Math.cos(a))]);
    }
    from = [c[0] + w[0] * r, c[1] + w[1] * r];
  }
  line(from, corners.at(-1));
  points.push(corners.at(-1));
  return points;
}
const slalom = () => {
  const points = [];
  for (let x = -26; x < 64.2; x += 0.1) points.push([x, SLALOM.n + (x < -14 || x > 46 ? 0 : 2.3 * Math.sin((Math.PI * (x + 14)) / 12))]);
  return points;
};
const sCurve = () => { // backwards into the bay
  const points = [];
  const [x0, x1] = [70.1, (BAY.x0 + BAY.x1) / 2 + 0.05];
  const end = (BAY.n0 + BAY.n1) / 2 + AXLE;
  const a = Math.acos(1 - (x0 - x1) / (2 * R));
  const start = end - 2 * R * Math.sin(a);
  for (let t = 0; t <= a; t += 0.02) points.push([x0 - R * (1 - Math.cos(t)), start + R * Math.sin(t)]);
  for (let t = a; t >= 0; t -= 0.02) points.push([x1 + R * (1 - Math.cos(t)), end - R * Math.sin(t)]);
  points.push([x1, end]);
  return { start, points };
};
/** Rear axle position with the front bumper m short of a bar. */
const before = ({ dir, at, mid }, gap = 0.5) => { const s = at - gap - CAR.front - AXLE; return dir[0] ? [dir[0] * s, mid] : [mid, dir[1] * s]; };

function course({ bumper = 0.3 } = {}) {
  const bar = (i) => before(BARS[i]);
  const s = sCurve();
  const stall = (STALLS.forward.x0 + STALLS.forward.x1) / 2;
  return [
    { path: rounded([[-76, -40], [-24 - CAR.front - AXLE - bumper, -40]]) },
    { path: slalom().filter(([x]) => x < bar(1)[0]), signal: 'left' },
    { path: rounded([bar(1), [73.9, bar(1)[1]], bar(2)]), signal: 'left' },
    { path: rounded([bar(2), [bar(2)[0], 13.9], bar(3)]), signal: 'left' },
    { path: rounded([bar(3), [12.1, bar(3)[1]], bar(4)]), signal: 'left' },
    { path: rounded([bar(4), [12.1, -16.2], [stall, -16.2], [stall, -7.4 - AXLE]]) },
    { path: rounded([[stall, -7.4 - AXLE], [stall, -20.6 - AXLE]]), back: true },
    { path: rounded([[stall, -20.6 - AXLE], [stall, BARS[5].mid - 0.3], [bar(5)[0], BARS[5].mid - 0.3]], 5.2), signal: 'right' },
    { path: rounded([[bar(5)[0], BARS[5].mid - 0.3], [70.1, BARS[5].mid - 0.3], [70.1, s.start]], 5.2) },
    { path: s.points, back: true },
  ];
}

function drive({ coach = false, look = true, signal = true, stop = true, yields = true, legs = course(), top = 3.4, until = null, hook = () => {} } = {}) {
  const net = new LotNetwork();
  const traffic = new LotTraffic();
  const hazards = new LotHazards(net, traffic, () => 0.5);
  const trip = new LotTrip(hazards, lotScenario());
  const exam = new Exam();
  exam.coaching = coach;
  exam.restart();
  const signals = new TurnSignals();
  const car = new Vehicle(net.height);
  car.setSolids(net.solids());
  const hits = [];
  car.onCollision = ({ what }) => { if (!hits.includes(what)) { hits.push(what); exam.collision(what); } };
  traffic.populate();
  car.reset(trip.startPose.x, trip.startPose.z, trip.startPose.dx, trip.startPose.dz);
  const tips = [];
  exam.onTip = (t) => tips.push(t.text);
  let [leg, near, rest, looked] = [0, 0, 0, 0];
  const warnings = new Set();
  let time = 0;
  for (; time < 400 && !hazards.done && !exam.failed; time += STEP) {
    const f = car.forward;
    const { x, z } = car.body.position;
    const { path, back = false, signal: side = null } = legs[Math.min(leg, legs.length - 1)];
    const axle = [x - f.x * AXLE, -z + f.z * AXLE];
    // Nearest point ahead on the path, then aim a little further on
    const far = (i) => Math.hypot(path[i][0] - axle[0], path[i][1] - axle[1]);
    while (near < path.length - 1 && far(near + 1) <= far(near)) near++;
    const sign = back ? -1 : 1;
    const ahead = 1.6;
    let i = near;
    while (i < path.length - 1 && far(i) < ahead) i++;
    let goal = path[i];
    const left = (path.length - 1 - near) * 0.1; // roughly
    const h = [f.x * sign, -f.z * sign];
    if (i === path.length - 1) { const [a, b] = [path.at(-1), path.at(-2)]; const l = Math.hypot(a[0] - b[0], a[1] - b[1]); goal = [a[0] + ((a[0] - b[0]) / l) * 1.6, a[1] + ((a[1] - b[1]) / l) * 1.6]; }
    const to = [goal[0] - axle[0], goal[1] - axle[1]];
    const d2 = to[0] ** 2 + to[1] ** 2;
    const cross = h[0] * to[1] - h[1] * to[0]; // positive: the goal is to the left of the way we go
    const steer = Math.max(-1, Math.min(1, (-Math.atan((2 * CAR.wheelbase * cross) / d2) / 0.52) * sign));
    const toGo = (path.at(-1)[0] - axle[0]) * h[0] + (path.at(-1)[1] - axle[1]) * h[1];
    const reach = left < 3 ? Math.max(0, toGo) : left;
    const wait = yields && hazards.warned;
    const rolling = !stop && leg >= 1 && leg <= 4;
    let want = wait ? 0 : Math.min(back ? 1.2 : Math.abs(steer) > 0.5 ? 2.2 : top, Math.sqrt(1.6 * reach));
    if (rolling && !wait) want = Math.max(want, 1.2);
    if (reach < 0.05 && !rolling) want = 0;
    const v = Math.abs(car.speed);
    if (back && look && looked < 0.4) { want = 0; if (v < 0.1) looked += STEP; }
    const lever = want > v + 0.02 ? Math.min(0.6, 0.12 + (want - v) * 0.6) : 0;
    const pedal = want < v - 0.05 || want === 0 ? Math.min(0.75, 0.25 + (v - want) * 0.5) : 0;
    car.step({ gas: lever, lever: true, brake: pedal, pedal: true, steer, wheel: true, gear: back ? 'R' : 'D' });
    if (signal && side && left < 12 && signals.side !== side) signals.toggle(side);
    const g = car.forward;
    const player = { x: car.body.position.x, z: car.body.position.z, dx: g.x, dz: g.z, speed: car.speed, signal: signals.side };
    hazards.update(STEP, player);
    traffic.update(STEP, player);
    car.syncTraffic([...traffic.cars, ...hazards.movers]);
    if (hazards.warned) warnings.add(hazards.warned);
    exam.update(STEP, { mph: car.mph, speed: car.speed, gas: car.throttle, brake: car.brake, limit: 10, signal: signals.side, look: back && look && looked < 0.4 && v < 0.1 ? 'left' : null, place: net.locate(), alarm: !!hazards.warned, ...hazards.report() });
    signals.update(STEP, Math.atan2(g.z, g.x), steer, 0.3);
    hook({ time, car, hazards, exam, traffic, leg });
    rest = v < 0.05 && !wait ? rest + STEP : 0;
    if ((rest > 1.1 && reach < 0.3) || (rolling && reach < 0.1)) { leg++; near = 0; looked = 0; rest = 0; }
    if (until !== null && leg >= until) break;
  }
  return { exam, hazards, trip, tips, warnings, hits, time, leg, car, messages: exam.log.map((e) => `${e.points} ${e.message}`) };
}

test('a careful driver finishes all four drills with 100', () => {
  const r = drive();
  assert.deepEqual([r.messages, r.hits], [[], []], `leg ${r.leg}, ${JSON.stringify(r.trip.instruction)} ${JSON.stringify(r.hazards.drills.pos)}`);
  assert.ok(r.hazards.done, `leg ${r.leg}, ${JSON.stringify(r.trip.instruction)} ${JSON.stringify(r.hazards.drills.pos)}`);
  assert.deepEqual(r.trip.results.map((d) => d.state), ['Done', 'Done', 'Done', 'Done']);
  assert.match(r.trip.results[0].note, /^Stopped (1 ft )?\d+ in from the bar$/);
  assert.equal(r.trip.results[1].note, '5 of 5 cones rounded, 4 of 4 full stops');
  assert.deepEqual([...r.warnings].sort(), ['car', 'ped'], 'people and a backing car got in the way');
  assert.deepEqual([r.exam.tally.stops, r.exam.tally.turns], [{ done: 5, right: 5 }, { done: 5, right: 5 }]);
  assert.equal(r.exam.tally.looks.right, 2);
  assert.equal(r.exam.tally.yields.right, 4);
  console.log(`# lot course: ${r.time.toFixed(0)} s`);
});

test('the painted course fits together', () => {
  const net = new LotNetwork();
  for (const { x, n } of net.parked) assert.ok(!net.raised(x, n), `a car on a curb at ${x}, ${n}`);
  for (const { x, n } of net.poles) assert.ok(net.raised(x, n), `a pole in the way at ${x}, ${n}`);
  assert.ok(net.height(BAY.x0 - 0.5, -BAY.n0) === CURB && net.height(BAY.x0 + 0.5, -BAY.n0) === 0, 'the curb beside the bay');
  assert.ok(ISLANDS.every(([a, b, c, d]) => b > a && d > c));
});

test('mistakes on the course: no looks, no signals, no stops', () => {
  const blind = drive({ look: false });
  assert.deepEqual(blind.messages, Array(2).fill('2 Backed up without looking'));
  const silent = drive({ signal: false, until: 6 });
  assert.deepEqual(silent.messages, Array(4).fill('2 Turned left without signaling'));
  const rolling = drive({ stop: false, until: 4 });
  assert.ok(rolling.messages.filter((m) => m === '5 Rolled through a stop bar').length >= 2, rolling.messages.join());
});

test('practice mode asks for the signals and the looks first', () => {
  const r = drive({ coach: true, signal: false, look: false, legs: course() });
  assert.ok(r.tips.includes('Signal left before the stop'));
  assert.ok(r.tips.includes('Look over your shoulder when you back up'), r.tips.join());
});

test('crossing the stop bar costs 2, and R brings that drill back', () => {
  const r = drive({ legs: course({ bumper: -0.4 }), until: 1 });
  assert.deepEqual([r.messages, r.trip.results[0].state], [['2 Crossed the stop bar'], 'Missed']);
  const pose = r.trip.resetPose();
  assert.equal(r.hazards.drills.step.id, 'line');
  assert.equal(pose.x, -74);
});

test('driving on past people costs 8, or hits one', () => {
  const r = drive({ yields: false, until: 3 });
  assert.ok(r.messages.some((m) => m === '8 Failed to yield in parking lot'), r.messages.join());
});

/** The examiner alone, with a made-up report. */
function graded(coaching = false) {
  const exam = new Exam();
  exam.coaching = coaching;
  exam.restart();
  const go = (seconds, state = {}, lot = {}) => { for (let i = 0; i < Math.round(seconds * 60); i++) exam.update(STEP, { mph: Math.abs(state.speed ?? 0) * 2.237, limit: 10, signal: null, look: null, place: { type: 'lot', limit: 10 }, ...state, lot: { events: [], firm: false, drill: 0, ...lot } }); };
  return { exam, go, lost: () => exam.log.map((e) => `${e.points} ${e.message}`) };
}

test('pedals: flooring it or slamming the brakes costs 2, unless someone is in the way', () => {
  const jerky = '2 Jerky pedal control';
  const launch = graded();
  launch.go(0.6, { gas: 1, speed: 1 });
  assert.deepEqual(launch.lost(), [jerky]);
  const brake = (firm) => { const s = graded(); s.go(0.4, { brake: 1, speed: 3 }, { firm }); return s.lost(); };
  assert.deepEqual([brake(false), brake(true)], [[jerky], []]);
  const gentle = graded();
  gentle.go(3, { gas: 0.6, speed: 2 });
  gentle.go(1, { brake: 0.6, speed: 2 });
  assert.deepEqual(gentle.lost(), []);
  const coached = graded(true);
  coached.go(0.6, { gas: 1, speed: 1 });
  coached.go(4, { speed: 2 });
  assert.deepEqual([coached.lost(), coached.exam.coach.followed], [[], 1], 'the first is a warning');
  coached.go(0.6, { gas: 1, speed: 1 });
  assert.deepEqual(coached.lost(), [jerky]);
});

test('over 12 mph costs 2, and again every 3 seconds', () => {
  const s = graded();
  s.go(5, { speed: 11.9 / 2.237 });
  assert.deepEqual(s.lost(), []);
  s.go(5, { speed: 14 / 2.237 });
  assert.deepEqual(s.lost(), Array(2).fill('2 Speeding in the parking lot, 14 in a 10 zone'));
});

test('a held key is gentle on the lot, and never jerky on its own', () => {
  const car = new Vehicle();
  const s = graded();
  const run = (t, input) => { for (let i = 0; i < t * 60; i++) { car.step({ gas: 0, brake: 0, steer: 0, easy: true, ...input }); s.go(STEP, { gas: car.throttle, brake: car.brake, speed: car.speed }); } };
  run(2.2, { gas: 1 });
  assert.ok(car.mph > 6 && car.mph < 12, `${car.mph}`);
  run(1.8, { brake: 1 });
  assert.ok(car.mph < 0.5, `${car.mph}`);
  assert.deepEqual(s.lost(), []);
});

test('cutting across stalls costs 5; curbs cost 2, or 5 at speed', () => {
  const at = (path, speed) => {
    const net = new LotNetwork();
    const traffic = new LotTraffic();
    const hazards = new LotHazards(net, traffic, () => 0.5);
    traffic.populate();
    const s = graded();
    const [[x0, n0], [x1, n1]] = path;
    const l = Math.hypot(x1 - x0, n1 - n0);
    const [dx, dn] = [(x1 - x0) / l, (n1 - n0) / l];
    for (let d = 0; d < l; d += speed * STEP) {
      hazards.update(STEP, { x: x0 + dx * d, z: -(n0 + dn * d), dx, dz: -dn, speed });
      s.exam.update(STEP, { mph: speed * 2.237, speed, limit: 10, signal: null, look: null, place: net.locate(), ...hazards.report() });
    }
    return s.lost();
  };
  assert.deepEqual(at([[-30, 9.5], [-20, 4.5]], 3), ['5 Cut across parking stalls']);
  assert.deepEqual(at([[-68.5, 12], [-68.5, 6]], 2), [], 'straight into a stall is fine');
  assert.deepEqual(at([[-10, -36], [-10, -29]], 1.5), ['2 Touched a curb']);
  assert.deepEqual(at([[-10, -36], [-10, -29]], 4), ['5 Touched a curb']);
});

test('in reverse the driver can turn round to the rear window', async () => {
  const { Glance } = await import('../src/physics.js');
  const deg = (g) => Math.round((g.angle * 180) / Math.PI);
  const g = new Glance();
  g.drag(0.5); g.drag(0.1);
  assert.equal(deg(g), 75);
  g.letGo();
  g.behind(true);
  g.drag(0.5); g.drag(0.1);
  assert.equal(deg(g), 150);
  g.letGo();
  g.press('right');
  for (let i = 0; i < 90; i++) g.update(STEP);
  assert.equal(deg(g), -140);
});
