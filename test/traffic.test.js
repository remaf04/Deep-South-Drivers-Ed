// Watches AI traffic on its own and checks that every driver keeps to the rules.
import test from 'node:test';
import assert from 'node:assert/strict';
import './ten.js';
import { STEP } from '../src/physics.js';
import { RoadNetwork } from '../src/network.js';
import { Hazards } from '../src/hazards.js';
import { Traffic } from '../src/traffic.js';
import { Exam } from '../src/rules.js';

const net = new RoadNetwork();
function random(seed) {
  let a = seed;
  return () => { a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}

/** Oriented rectangles overlap (separating axis test), shrunk a touch to ignore grazes. */
function overlap(a, b) {
  const axes = [a, b].flatMap((c) => [[Math.cos(c.heading), Math.sin(c.heading)], [-Math.sin(c.heading), Math.cos(c.heading)]]);
  const half = (c, [x, z]) => (c.length / 2 - 0.1) * Math.abs(Math.cos(c.heading) * x + Math.sin(c.heading) * z)
    + (c.width / 2 - 0.1) * Math.abs(-Math.sin(c.heading) * x + Math.cos(c.heading) * z);
  return axes.every((ax) => Math.abs((a.x - b.x) * ax[0] + (a.z - b.z) * ax[1]) < half(a, ax) + half(b, ax));
}

/** Run traffic around a parked observer, checking every car on every step. */
function watch(x, z, seconds, seed) {
  const traffic = new Traffic(net, random(seed));
  const hazards = new Hazards(net, traffic, random(seed));
  const observer = { x, z, dx: 1, dz: 0, speed: 0, place: null };
  traffic.populate(observer);
  const seen = { stops: 0, lights: 0, arrows: 0, merges: 0, yields: 0, crossed: 0, paddles: 0, trucks: new Set(), problems: [] };
  const slowest = new Map();
  for (let t = 0; t < seconds; t += STEP) {
    net.lights.update(STEP, net, null, traffic.occupiedBays);
    const before = new Map(traffic.cars.map((c) => [c.id, { path: c.path, d: c.d, yielded: c.yielded }]));
    hazards.update(STEP, observer);
    traffic.update(STEP, observer);
    for (const c of traffic.cars) {
      const was = before.get(c.id);
      if (!was) continue;
      if (c.kind === 'truck') seen.trucks.add(c.id);
      if (c.yielded !== was.yielded && was.yielded === undefined) seen.yields++;
      if (was.path === traffic.accelLane && c.path !== was.path) seen.merges++;
      const { work } = was.path.road ?? {};
      const at = work && (was.path.dir > 0 ? work.line : work.back && was.path.length - work.back) - c.length / 2;
      if (at && was.d <= at && c.d > at) {
        seen.paddles++;
        if (work.go !== was.path.dir && c.v < 3) seen.problems.push(`crept past a STOP paddle on ${work.id}`);
      }
      const { end } = was.path;
      if (!end || c.path !== was.path) continue;
      const line = was.path.length - net.stopSetback(end.node) - c.length / 2;
      const key = `${c.id}:${was.path.road.id}`;
      if (c.d > line - 4) slowest.set(key, Math.min(slowest.get(key) ?? 99, c.v));
      if (was.d <= line && c.d > line) {
        seen.crossed++;
        if (end.node.control === 'stop') {
          seen.stops++;
          if (slowest.get(key) > 0) seen.problems.push(`rolled a stop at ${slowest.get(key)}`);
        } else {
          seen.lights++;
          if (was.path.lane === -1) seen.arrows++;
          if (net.lights.color(end.node, end.arm, was.path.lane === -1 ? 'left' : 'through') === 'red') seen.problems.push(`ran a red at ${c.v.toFixed(1)} m/s`);
        }
      }
    }
    for (let i = 0; i < traffic.cars.length; i++) {
      for (let j = i + 1; j < traffic.cars.length; j++) {
        const a = traffic.cars[i], b = traffic.cars[j];
        if (Math.hypot(a.x - b.x, a.z - b.z) < 6 && overlap(a, b)) {
          const name = (c) => `${c.path.road?.id ?? `${c.path.node.id} ${c.path.move}`}/${c.path.lane ?? ''} d${c.d.toFixed(0)} v${c.v.toFixed(1)}`;
          seen.problems.push(`t=${t.toFixed(0)} overlap ${name(a)} with ${name(b)}`);
        }
      }
    }
    if (seen.problems.length) break;
    const stuck = traffic.cars.find((c) => c.idle > 120);
    if (stuck) { seen.problems.push(`stuck on ${stuck.path.road?.id ?? stuck.path.node.id}`); break; }
  }
  return seen;
}

const at = (road, s) => { const p = net.sample(net.road[road], s); return [p.x + p.dz * -60, p.z + p.dx * 60]; };
const POSTS = [
  ['Mississippi stops', at('pine-rd', 300), (r) => r.stops > 8],
  ['Alabama town', at('red-clay-rd', 800), (r) => r.lights > 8],
  ['Tennessee merge', at('interstate', 700), (r) => r.merges > 2 && r.yields > 2],
  ['Georgia lights', at('mall-blvd', 250), (r) => r.lights > 40 && r.arrows > 3],
  ['Mississippi flagger', at('pine-rd', 360), (r) => r.paddles > 8],
  ['Mississippi highway', at('us82', 1500), (r) => r.trucks.size > 1],
  ['Tennessee lane closure', at('interstate', 1500), (r) => r.paddles > 8],
  ['Georgia outskirts', at('dogwood-dr', 400), (r) => r.lights > 30],
];
for (const [name, [x, z], busy] of POSTS) {
  test(`${name}: AI drivers obey the rules and never touch`, (ctx) => {
    for (const seed of [11, 12]) {
      const r = watch(x, z, 420, seed);
      ctx.diagnostic(`${name} ${JSON.stringify({ ...r, trucks: r.trucks.size })}`);
      assert.deepEqual(r.problems, []);
      assert.ok(busy(r), 'expected more activity');
    }
  });
}

test('interstate drivers make room for the player to merge', () => {
  const { accel } = net.road.interstate;
  const traffic = new Traffic(net, random(5));
  const lane = traffic.lane(net.road.interstate, 1, 1);
  const blocker = traffic.lane(net.road.interstate, 1, 0);
  const car = traffic.add(lane, accel.from - 40, 27);
  traffic.add(blocker, accel.from - 36, 27); // boxed in, so it has to slow down
  let s = accel.from - 5;
  let least = 27;
  for (let t = 0; t < 8; t += STEP) {
    s += 22 * STEP;
    const p = net.lanePose(net.road.interstate, s, 1, 2);
    const place = net.locate(p.x, p.z, { x: p.dx, z: p.dz });
    traffic.update(STEP, { x: p.x, z: p.z, dx: p.dx, dz: p.dz, speed: 22, place });
    least = Math.min(least, car.v);
  }
  assert.ok(car.path === blocker || (car.d < s - 8 && least < 24), 'moved over or dropped back');
});

test('at a 4-way stop the first to arrive goes first, but nobody waits forever', () => {
  const node = net.node.stateline;
  const place = { type: 'road', road: 'pine-rd', dir: 1, inbound: true, toStopLine: 3 };
  const p = net.lanePose(net.road['pine-rd'], net.road['pine-rd'].length - 5);
  const player = { x: p.x, z: p.z, dx: p.dx, dz: p.dz, speed: 0, place };
  const traffic = new Traffic(net, random(9));
  traffic.recycle = () => {};
  const road = net.road['stateline-N'];
  const car = traffic.add(traffic.lane(road, -1, 0), road.length - 60, 12);
  let left = null;
  for (let t = 0; t < 40 && left === null; t += STEP) {
    traffic.update(STEP, player);
    if (car.path.link) left = t;
  }
  assert.ok(node && left > 8 && left < 25, `went after ${left}`);
});

/** The player and one other car stop at the stateline 4-way; the player then drives straight on. */
function fourWay({ from = 'S', playerFirst = 0, wait = false }) {
  const node = net.node.stateline;
  const traffic = new Traffic(net, random(9));
  const exam = new Exam();
  traffic.recycle = () => {};
  traffic.spawn = () => null;
  const { road, end } = node.arms[from];
  const lane = traffic.lane(road, end ? 1 : -1, 0);
  const car = traffic.add(lane, lane.length - 3.95, 0);
  car.plan = lane.links.find((l) => l.move === 'straight');
  const mine = net.road['pine-rd'];
  let s = mine.length - 12, v = 6, x = 0;
  const other = { d: car.d, held: playerFirst };
  for (let t = 0; t < 20; t += STEP) {
    const p = net.lanePose(mine, Math.min(s, mine.length));
    const stopped = mine.length - s < 4.3 && x === 0;
    const go = t > 1.6 + Math.max(0, playerFirst) && (!wait || !traffic.ahead(node)) && !traffic.cars.some((c) => wait && c.path.link);
    v = stopped && !go && x === 0 ? 0 : Math.min(6, v + 2.5 * STEP);
    s += v * STEP;
    if (s > mine.length) x = s - mine.length;
    const px = p.x + x * p.dx, pz = p.z + x * p.dz;
    const place = net.locate(px, pz, { x: p.dx, z: p.dz });
    if (t < other.held) { car.v = 0; car.d = other.d; car.arrived = null; traffic.stops.get(node).queue = []; }
    traffic.update(STEP, { x: px, z: pz, dx: p.dx, dz: p.dz, speed: v, place });
    exam.update(STEP, { mph: v * 2.24, limit: 35, place, cutOff: traffic.cutOff, waiting: false });
    if (x > 40) break;
  }
  return exam.log.map((e) => `${e.points} ${e.message}`);
}

test('4-way stop: taking another car\'s turn costs 5, taking your own is free', () => {
  const out = ['5 Failed to yield right-of-way at 4-way stop'];
  assert.deepEqual(fourWay({ from: 'S' }), out, 'it was there first');
  assert.deepEqual(fourWay({ from: 'N' }), out);
  assert.deepEqual(fourWay({ from: 'S', wait: true }), []);
  assert.deepEqual(fourWay({ from: 'S', playerFirst: 3 }), [], 'the player was first');
});

test('4-way stop: cars that stop together let the one on the right go first', () => {
  const traffic = new Traffic(net, random(1));
  const node = net.node.stateline;
  const stop = traffic.stops.get(node);
  const at = (arm, arrived) => ({ arrived, path: { end: { arm } } });
  stop.player = { arm: 'W', arrived: 10, eta: 99 };
  for (const [arm, arrived, first] of [['S', 10.3, true], ['N', 9.8, false], ['N', 9.2, true], ['S', 10.9, false]]) {
    stop.queue = [at(arm, arrived)];
    assert.equal(!!traffic.ahead(node), first, `${arm} at ${arrived}`);
  }
});
