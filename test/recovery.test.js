import test from 'node:test';
import assert from 'node:assert/strict';
import { edgeRuns, pastureRuns, plantBelt, roadEnds } from '../src/edges.js';
import { EDGE } from '../src/mud.js';
import { RoadNetwork } from '../src/network.js';
import { MPH, STEP, Vehicle } from '../src/physics.js';
import { Recovery, RECOVERY } from '../src/recovery.js';

const net = new RoadNetwork();
const run = (r, seconds, state) => { for (let t = 0; t < seconds; t += STEP) r.update(STEP, { speed: 0, up: 1, offRoad: false, ...state }); return r.offer; };
const speedOf = (car) => Math.hypot(car.body.velocity.x, car.body.velocity.z);

test('help is offered after a hard crash, on the roof and when stuck, never while driving', () => {
  const r = new Recovery();
  assert.equal(run(r, 10, { speed: 20 }), null);
  assert.equal(run(r, 10, {}), null, 'waiting at a light');
  assert.equal(run(r, 1, { offRoad: true }), null);
  assert.equal(r.hit(1), false, 'a bump');
  assert.equal(run(r, 5, {}), null);
  assert.ok(r.hit(12));
  assert.equal(run(r, 2, { speed: 6 }), null, 'still sliding');
  assert.equal(run(r, 1, {}), 'crash');
  assert.ok(r.postCrashStopped);
  assert.equal(run(r, 0.5, { speed: 5 }), null, 'drove on');
  r.clear();
  assert.equal(run(r, 1, { up: -0.9 }), 'flipped');
  assert.ok(r.isFlipped);
  r.clear();
  assert.equal(run(r, 3, { offRoad: true }), 'stuck');
  assert.ok(r.isOffRoad);
  r.clear();
  assert.equal(r.offer, null);
});

test('a hit car is knocked away, and nobody is teleported', () => {
  const car = new Vehicle();
  car.reset(0, 0, 1, 0);
  const other = { id: 1, x: 40, y: 0, z: 0.4, heading: 0, v: 0, length: 4.6, width: 1.8, path: {} };
  let impact = 0;
  car.onCollision = (_, v) => { impact ||= v; };
  car.body.velocity.x = 45 / MPH;
  let last = 0;
  for (let i = 0; i < 60 * 8; i++) {
    car.syncTraffic([other]);
    car.step({ gas: 0, brake: 0, steer: 0 });
    assert.ok(Math.hypot(car.body.position.x - last) < 1, 'no jump');
    last = car.body.position.x;
  }
  assert.ok(impact > RECOVERY.hard);
  assert.ok(other.loose && other.x > 42, `the other one went to ${other.x}`);
  assert.ok(other.v < 0.1);
});

test('for a moment after a reset other cars pass through', () => {
  const car = new Vehicle();
  car.reset(0, 0, 1, 0);
  car.grace = RECOVERY.grace;
  let hits = 0;
  car.onCollision = () => { if (car.grace <= 0) hits++; };
  const other = { id: 1, x: 6, y: 0, z: 0, heading: 0, v: 0, length: 4.6, width: 1.8, path: {} };
  car.body.velocity.x = 20;
  for (let i = 0; i < 60; i++) { car.syncTraffic([other]); car.step({ gas: 1, brake: 0, steer: 0 }); }
  assert.equal(hits, 0);
  assert.ok(car.body.position.x > 12 && !other.loose);
});

test('a car on its roof slides to rest there, and is upright after a reset', () => {
  const car = new Vehicle();
  car.reset(0, 0, 1, 0);
  car.body.position.y = 1.6;
  car.body.quaternion.setFromEuler(Math.PI * 0.97, 0, 0);
  car.body.velocity.set(12, 0, 0);
  for (let i = 0; i < 60 * 9; i++) car.step({ gas: 0, brake: 0, steer: 0 });
  assert.ok(car.upright < RECOVERY.flipped, `up ${car.upright}`);
  assert.ok(speedOf(car) < 0.6, `slides at ${speedOf(car)}`);
  assert.ok(car.body.position.y > 0.3 && car.body.position.y < 1.6, `lies at ${car.body.position.y}`);
  car.reset(3, 0, 1, 0);
  assert.ok(car.upright > 0.99 && speedOf(car) === 0 && car.body.angularVelocity.length() === 0);
});

test('far from the road the ground slows the car down but never holds it', () => {
  const road = net.road.us82;
  for (const s of [900, 1650, 2200]) for (const side of [1, -1]) {
    const at = (m) => { const p = net.sample(road, s); return net.softness(p.x - p.dz * side * m, p.z + p.dx * side * m); };
    for (const m of [2, 12, 25, 36]) assert.equal(at(m), 0, `${s} ${side} ${m}`);
  }
  assert.equal(net.softness(9000, 9000), 1);
  const car = new Vehicle();
  car.softness = () => 1;
  car.reset(0, 0, 1, 0);
  car.body.velocity.x = 25;
  for (let i = 0; i < 300; i++) car.step({ gas: 1, brake: 0, steer: 0 });
  assert.ok(car.mph < 12 && car.mph > 1, `${car.mph} mph`);
});

test('pines or fences line the roads, clear of everything', () => {
  const runs = edgeRuns(net);
  assert.ok(runs.length > 60);
  const trees = plantBelt(net, () => false);
  assert.ok(trees.length > 1500, `${trees.length} trees`);
  for (const t of trees) {
    assert.ok(net.clearance(t.x, t.z) > 4.9 && !net.land.taken(t.x, t.z));
    assert.ok(!net.stops.some((o) => o.distance(t.x, t.z) < 3));
  }
  assert.ok(EDGE.trees[0] >= 18 && EDGE.trees[1] <= 35);
  const posts = pastureRuns(net).flat();
  assert.ok(posts.length > 150, `${posts.length} posts`);
  for (const p of posts) assert.ok(net.clearance(p.x, p.z) > 5);
});

test('every road that stops short is closed off (the streets of Atlanta have their own barriers)', () => {
  const ends = roadEnds(net);
  const open = net.roads.filter((r) => r.type !== 'ramp' && !r.city).reduce((n, r) => n + r.ends.filter((e) => !e).length, 0);
  assert.equal(ends.length, open);
});
