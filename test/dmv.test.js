// The DMV road test: the safety check, and the drive with the real car.
import test from 'node:test';
import assert from 'node:assert/strict';
import './ten.js';
import { CAR } from '../src/physics.js';
import { LotTrip } from '../src/lot.js';
import { BARS, BAY, checkScenario, DmvHazards, DmvNetwork, DmvTraffic, dmvScenario, LANES, NARROW, PULL, REVERSE, STREETS, WIDE } from '../src/dmv.js';
import { CHECKS, PreDrive } from '../src/predrive.js';
import { Exam } from '../src/rules.js';
import { AXLE, before, driveCourse, R, rounded } from './robot.js';

const { maple, oak } = STREETS;
const HALF_LOCK = CAR.maxSteerAngle;

/** Backwards along Commerce St into the space, as the rear axle goes. */
function sCurve() {
  const [n0, n1] = [LANES.wide - 0.05, WIDE - 1.2];
  const end = (BAY.x0 + BAY.x1) / 2 + AXLE;
  const a = Math.acos(1 - (n1 - n0) / (2 * R));
  const start = end - 2 * R * Math.sin(a);
  const points = [];
  for (let t = 0; t <= a; t += 0.02) points.push([start + R * Math.sin(t), n0 + R * (1 - Math.cos(t))]);
  for (let t = a; t >= 0; t -= 0.02) points.push([end - R * Math.sin(t), n1 - R * (1 - Math.cos(t))]);
  points.push([end, n1]);
  return { start, points, n0 };
}

/** Full left to the far curb, full right back to the near one, and left again: always at the lock. */
function threePoint({ look = true, room = CAR.class === 'pickup' ? 0.65 : 0.35 } = {}) {
  let [phase, wait] = [0, 0];
  return (car) => {
    const f = car.forward;
    const { x, z } = car.body.position;
    const n = -z - maple;
    const wheels = [[AXLE, 1], [AXLE, -1], [-AXLE, 1], [-AXLE, -1]].map(([a, s]) => n - f.z * a - f.x * s * (CAR.track / 2 + 0.08));
    const near = NARROW - room;
    const stopped = Math.abs(car.speed) < 0.05;
    const back = phase % 2 === 1;
    if (phase >= 2 && f.x > 0.85) return null;
    if (phase % 2 === 0 && Math.min(...wheels) < -near) phase += 0.5;
    if (back && (f.x > 0.6 || Math.max(...wheels) > near)) phase += 0.5;
    if (phase % 1) { // stop, shift, look, set the wheel
      if (stopped) wait += 1 / 60;
      if (wait > 0.8) { phase += 0.5; wait = 0; }
      return { gas: 0, brake: 0.7, steer: phase % 2 === 0.5 ? 1 : -1, gear: 'D', look: look && stopped && phase % 2 === 0.5 };
    }
    const v = Math.abs(car.speed);
    return { gas: v < 0.9 ? 0.15 : 0, brake: v > 1.2 ? 0.3 : 0, steer: back ? 1 : -1, gear: back ? 'R' : 'D', look: false };
  };
}

function course({ turn = {}, gap = 0.18 } = {}) {
  const bar = (i, g = 0.5) => before(BARS[i], g);
  const s = sCurve();
  const w = maple + LANES.narrow; // westbound on Maple St
  const curb = maple + NARROW - 0.5 - CAR.track / 2 - 0.08;
  const box = (REVERSE.x0 + REVERSE.x1) / 2 + 0.5 + AXLE;
  const pull = (PULL.x0 + PULL.x1) / 2 + AXLE;
  const side = WIDE - gap - CAR.track / 2 - 0.08;
  const slant = (from, to) => { // ease over by a smooth curve
    const l = Math.abs(to[0] - from[0]);
    const points = [];
    for (let d = 0; d <= l; d += 0.1) { const t = Math.min(1, d / (l - 6)); points.push([from[0] + Math.sign(to[0] - from[0]) * d, from[1] + (to[1] - from[1]) * t * t * (3 - 2 * t)]); }
    points.push(to);
    return points;
  };
  return [
    { path: [...slant([-50, -(WIDE - 1.3)], [-20, -LANES.wide]), ...rounded([[-20, -LANES.wide], bar(1)])], signal: 'left', top: 9 },
    { path: rounded([bar(1), [oak + LANES.narrow, -LANES.wide], bar(2)]), signal: 'left', top: 9 },
    { path: [...rounded([bar(2), [oak + LANES.narrow, w], [115, w]]), ...slant([115, w], [box, curb])], top: 5 },
    { path: rounded([[box, curb], [box + REVERSE.length + 0.8, curb]]), back: true },
    { path: [...rounded([[box + REVERSE.length + 0.8, curb], [80, curb]]), ...slant([80, curb], [50, curb + 0.15])], signal: 'left', top: 6 },
    { script: threePoint(turn), signal: 'left' },
    { path: [...(CAR.class === 'pickup' ? slant([44, maple + 1.5], [72, maple - LANES.narrow]) : []), ...rounded([[CAR.class === 'pickup' ? 72 : 20, maple - LANES.narrow], bar(3)])], signal: 'right', top: 8 },
    { path: rounded([bar(3), [oak - LANES.narrow, maple - LANES.narrow], bar(4)], 5.6), signal: 'right', signalAt: 130, top: 8 },
    { path: [...rounded([bar(4), [oak - LANES.narrow, LANES.wide], [118, LANES.wide]]), ...slant([118, LANES.wide], [pull, side])], signal: 'right', top: 6, park: true },
    { path: slant([pull, side], [s.start, s.n0]), signal: 'left', top: 3 },
    { path: s.points, back: true },
  ];
}

function drive(options = {}) {
  const net = new DmvNetwork();
  const traffic = new DmvTraffic(net);
  const hazards = new DmvHazards(net, traffic, () => 0.5);
  return driveCourse({ net, traffic, hazards, trip: new LotTrip(hazards, dmvScenario()) }, { legs: course(), ...options });
}
const where = (r) => `leg ${r.leg}, ${JSON.stringify(r.trip.instruction)} ${JSON.stringify(r.hazards.drills.pos)}`;

test('a careful driver passes the road test with 100', () => {
  const r = drive();
  assert.deepEqual([r.messages, r.hits], [[], []], where(r));
  assert.ok(r.hazards.done, where(r));
  assert.deepEqual(r.hazards.drills.results.map((d) => d.state), Array(5).fill('Done'));
  assert.deepEqual([...r.warnings].sort(), ['ped', 'turn'], 'people and cars had to be let through');
  assert.deepEqual(r.exam.tally.stops, { done: 4, right: 4 });
  assert.match(r.hazards.drills.results[2].note, /3 moves/);
  for (const hint of ['Release the parking brake (P)', 'Drive past the space and stop beside the front car', 'Look back, then back up and steer right into the space']) assert.ok(r.hints.has(hint), hint);
  console.log(`# road test: ${r.time.toFixed(0)} s, ${r.hazards.drills.results.map((d) => d.note).join(' | ')}`);
});

test('the streets fit together', () => {
  const net = new DmvNetwork();
  for (const { dir, at, mid, half } of Object.values(BARS)) for (const s of [-half, 0, half]) {
    const [x, n] = dir[0] ? [at, mid + s * 0.99] : [mid + s * 0.99, at];
    assert.equal(net.raised(x, n), false, `bar at ${x}, ${n}`);
  }
  assert.ok(net.raised(100, maple + NARROW + 0.1) && !net.raised(100, maple + NARROW - 0.1));
  assert.ok(net.raised(oak - NARROW - 0.2, WIDE + 0.2) === false, 'corners are rounded');
  assert.ok(net.raised(oak - NARROW - 2, WIDE + 2));
  const solids = net.solids().filter((s) => s.what === 'a parked car');
  assert.ok(solids.every((s) => s.x + s.hx < BAY.x0 || s.x - s.hx > BAY.x1 || s.z > 0), 'the parking space is empty');
  // Right of the middle line on every street, whichever way the car goes
  for (const [x, z, f] of [[0, 1.85, { x: 1, z: 0 }], [0, -1.85, { x: -1, z: 0 }], [60, -maple - 2.3, { x: -1, z: 0 }], [oak + 2.3, -50, { x: 0, z: -1 }], [oak - 2.3, -50, { x: 0, z: 1 }]]) {
    const place = net.locate(x, z, f);
    assert.ok(place.roadway && place.lateral > 1.8 && place.lateral < 2.4, JSON.stringify(place));
  }
});

test('mistakes on the streets cost what the examiner says', () => {
  const rolled = drive({ yields: false, until: 1 });
  assert.ok(rolled.messages.some((m) => m.startsWith('8 ')), rolled.messages.join());
  const quiet = drive({ signal: false, until: 3 });
  assert.equal(quiet.messages.filter((m) => m.startsWith('2 ')).length, 2, quiet.messages.join());
});

test('the 50 feet need a look, and another on the way', () => {
  const blind = drive({ look: false, until: 4 });
  assert.ok(blind.messages.filter((m) => m === '2 Backed up without looking').length >= 2, blind.messages.join());
  const once = drive({ relook: false, until: 4 });
  assert.ok(once.messages.filter((m) => m === '2 Backed up without looking').length >= 1, once.messages.join());
});

test('the three-point turn: signal, curbs and moves', () => {
  const curb = drive({ legs: course({ turn: { room: -0.5 } }), until: 6 });
  assert.ok(curb.messages.includes('5 Touched a curb'), curb.messages.join());
  const quiet = drive({ signal: false, until: 6 });
  assert.ok(quiet.messages.includes('2 Started the three-point turn without signaling'), quiet.messages.join());
});

test('pulling over too far from the curb is a miss', () => {
  const r = drive({ legs: course({ gap: 0.6 }), until: 9 });
  assert.ok(r.messages.some((m) => /^2 Pulled over \d/.test(m)), r.messages.join());
  assert.equal(r.hazards.drills.results[3].state, 'Missed');
});

test('the safety check, done well, softens the first mistakes', () => {
  const check = new PreDrive(() => 0.3);
  const passed = () => { let n = 0; while (!check.update(0.1) && n++ < 20); };
  assert.equal(check.show('horn'), false, 'only what this step asks for');
  for (let i = 0; i < 3; i++) assert.ok(check.show('cabin'));
  passed();
  for (const id of ['hazards', 'left', 'brake', 'lights', 'right']) assert.ok(check.show(id), id);
  passed();
  for (const id of ['park', 'horn', 'defrost']) assert.ok(check.show(id));
  passed();
  for (let i = 0; i < 3; i++) assert.ok(check.show(check.asked.id));
  passed();
  assert.ok(check.clean && !check.active);
  const exam = new Exam();
  exam.restart();
  exam.ready();
  assert.equal(exam.score, 100);
  exam.deduct('signal', 2, 'x');
  assert.equal(exam.score, 100);
  exam.deduct('curb', 5, 'y');
  assert.equal(exam.score, 98);
  exam.restart();
  assert.equal(exam.bonus, 0);
});

test('a skipped step costs 2, and a wrong arm signal only the bonus', () => {
  const check = new PreDrive(() => 0.3);
  const exam = new Exam();
  exam.restart();
  check.show('cabin');
  exam.skipCheck(check.skip());
  assert.equal(exam.score, 98);
  assert.match(check.results[0].note, /Skipped: seat, mirrors/);
  check.skip(); check.skip();
  const wrong = CHECKS[3].items.find((i) => i !== check.asked).id;
  assert.equal(check.show(wrong), false);
  assert.equal(check.wrong, wrong);
  for (let i = 0; i < 3; i++) check.show(check.asked.id);
  check.update(1);
  assert.ok(!check.active && !check.clean);
  assert.deepEqual(check.results.map((r) => r.state), ['Skipped', 'Skipped', 'Skipped', 'Done']);
});

test('the practice check ends without a drive', () => {
  const net = new DmvNetwork();
  const hazards = new DmvHazards(net, new DmvTraffic(net), () => 0.5);
  const trip = new LotTrip(hazards, checkScenario());
  assert.equal(hazards.done, false);
  for (let i = 0; i < 4; i++) hazards.check.skip();
  assert.equal(hazards.done, true);
  assert.equal(trip.results.length, 4);
});

test('the parking brake holds the car', () => {
  const net = new DmvNetwork();
  const r = drive({ until: 1, hook: () => {} });
  const { car } = r;
  for (let i = 0; i < 120; i++) car.step({ gas: 1, lever: true, park: true, gear: 'D' });
  assert.ok(Math.abs(car.speed) < 0.05, `${car.speed}`);
  assert.ok(net);
});

test('every corner of the way is a stop, and practice never begins behind a car that will not go', () => {
  const net = new DmvNetwork();
  const traffic = new DmvTraffic(net);
  const hazards = new DmvHazards(net, traffic, () => 0.5);
  new LotTrip(hazards, dmvScenario());
  for (const [step, bar] of [[0, 1], [1, 2], [4, 3], [5, 4]]) {
    traffic.populate();
    hazards.rehearse(step);
    assert.match(hazards.drills.instruction().text, /^Stop at the bar/);
    traffic.follow(hazards.drills);
    const { dir, at, mid } = BARS[bar];
    const ahead = traffic.cars.filter((c) => { const [along, off] = dir[0] ? [c.x * dir[0], -c.z] : [-c.z * dir[1], c.x]; return c.phase === 'wait' && Math.abs(off - mid) < 1.5 && Math.abs(along - at) < 12; });
    assert.deepEqual(ahead.map((c) => c.id), [], `bar ${bar}`);
  }
});
