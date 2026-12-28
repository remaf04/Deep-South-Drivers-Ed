// Traffic Frenzy: dense, pushy traffic that a careful driver still gets through without a scratch.
import assert from 'node:assert/strict';
import test from 'node:test';
import { CAR } from '../src/garage.js';
import { RoadNetwork } from '../src/network.js';
import { STEP } from '../src/physics.js';
import { Traffic } from '../src/traffic.js';

const net = new RoadNetwork();
function random(seed) {
  let a = seed;
  return () => { a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}
function overlap(a, b, spare = 0.1) {
  const axes = [a, b].flatMap((c) => [[Math.cos(c.heading), Math.sin(c.heading)], [-Math.sin(c.heading), Math.cos(c.heading)]]);
  const half = (c, [x, z]) => (c.length / 2 - spare) * Math.abs(Math.cos(c.heading) * x + Math.sin(c.heading) * z) + (c.width / 2 - spare) * Math.abs(-Math.sin(c.heading) * x + Math.cos(c.heading) * z);
  return axes.every((ax) => Math.abs((a.x - b.x) * ax[0] + (a.z - b.z) * ax[1]) < half(a, ax) + half(b, ax));
}

/** A student who keeps to one lane, leaves 2 seconds and takes most of one to react. */
function drive(road, from, to, lane, seed) {
  const traffic = new Traffic(net, random(seed));
  traffic.rush = true;
  net.lights.reset();
  let s = from;
  let v = 0;
  let gas = 0;
  const pose = () => net.lanePose(net.road[road], s, 1, lane);
  const state = () => { const p = pose(); return { x: p.x, z: p.z, dx: p.dx, dz: p.dz, speed: v, signal: null, place: net.locate(p.x, p.z, { x: p.dx, z: p.dz }) }; };
  traffic.populate(state());
  traffic.clearAround(state().x, state().z);
  const seen = { cut: 0, brake: 0, tail: 0, problems: [], cars: [], near: 0, changes: 0 };
  let last = null;
  const seenGaps = [];
  for (let t = 0; t < 200 && s < to; t += STEP) {
    const me = state();
    net.lights.update(STEP, net, me.place, traffic.occupiedBays);
    const before = new Map(traffic.cars.map((c) => [c, c.path]));
    traffic.update(STEP, me);
    for (const [c, path] of before) if (!path.link && c.path.road === path.road && c.path !== path) seen.changes++;
    const { scare } = traffic;
    if (scare && scare !== last) seen[scare.kind]++;
    if (scare) assert.ok(scare.kind === 'tail' || traffic.time > scare.until || traffic.wary().urgent);
    last = scare;
    // What is ahead, as it was 0.6 s ago
    let best = { gap: Infinity, v: 0 };
    for (const c of traffic.cars) {
      const [rx, rz] = [c.x - me.x, c.z - me.z];
      const ahead = rx * me.dx + rz * me.dz;
      if (ahead > 0 && Math.abs(rz * me.dx - rx * me.dz) < 1.95) { const gap = ahead - CAR.front - c.length / 2; if (gap < best.gap) best = { gap, v: c.v }; }
    }
    if (me.place?.inbound && me.place.control && me.place.toStopLine > 2) { // the lights, and the line at a stop sign
      const end = net.road[road].ends[1];
      if (me.place.control === 'signal' && net.lights.color(end.node, end.arm, 'through') !== 'green') { const gap = me.place.toStopLine - CAR.front; if (gap > -1 && gap < best.gap) best = { gap, v: 0 }; }
    }
    seenGaps.push(best);
    const known = seenGaps.length > 36 ? seenGaps.shift() : best;
    const gap = known.gap === Infinity ? 300 : best.gap;
    const wish = me.place?.limit ? me.place.limit / 2.237 : 20;
    const desired = 3 + Math.max(0, v * 2 + (v * (v - known.v)) / 5);
    gas = Math.max(-7, 2 * (1 - (v / wish) ** 4 - (known.gap === Infinity ? 0 : (desired / Math.max(0.5, gap)) ** 2)));
    v = Math.max(0, v + gas * STEP);
    s += v * STEP;
    const own = { x: me.x, z: me.z, heading: Math.atan2(me.dz, me.dx), length: CAR.front * 2, width: CAR.half * 2 };
    if (Math.round(t / STEP) % 6) continue;
    for (const [i, a] of traffic.cars.entries()) {
      if (overlap(a, own)) seen.problems.push(`${a.mood} into the student at ${t.toFixed(0)} s, ${a.v.toFixed(1)} against ${v.toFixed(1)} m/s`);
      for (const b of traffic.cars.slice(i + 1)) if (Math.abs(a.x - b.x) < 14 && overlap(a, b, 0.2)) seen.problems.push(`${a.mood} and ${b.mood} at ${t.toFixed(0)} s on ${a.path.road?.id ?? 'a crossing'} ${a.d?.toFixed(0)}`);
    }
    seen.cars.push(traffic.cars.length);
  }
  return seen;
}

test('there are more cars than usual, and more of them near', () => {
  const at = net.lanePose(net.road.interstate, 900, 1, 0);
  const count = (rush) => { const t = new Traffic(net, random(4)); t.rush = rush; t.populate({ x: at.x, z: at.z }); return t.cars.length; };
  assert.ok(count(true) >= count(false) * 1.8, `${count(true)} against ${count(false)}`);
  const phone = new Traffic(net, random(4));
  Object.assign(phone, { rush: true, most: 30 });
  phone.populate({ x: at.x, z: at.z });
  assert.ok(phone.cars.length <= 30);
});

test('pushy drivers turn up, and a careful student gets past them unharmed', () => {
  const all = { cut: 0, brake: 0, tail: 0, changes: 0 };
  for (const [road, from, to, lane, seeds] of [['interstate', 620, 1360, 1, [1, 2, 3]], ['interstate', 620, 2350, 0, [4, 5, 6]], ['interstate', 1700, 2350, 1, [7, 8]], ['mall-blvd', 40, 480, 0, [9]], ['us82', 300, 1500, 0, [10, 11]]]) {
    const end = Math.min(to, net.road[road].length - 80);
    for (const seed of seeds) {
      const seen = drive(road, from, end, lane, seed);
      assert.deepEqual(seen.problems.slice(0, 3), [], `${road} ${seed}`);
      for (const kind of Object.keys(all)) all[kind] += seen[kind];
    }
  }
  assert.ok(all.cut >= 3 && all.brake >= 3 && all.tail >= 2 && all.changes >= 10, JSON.stringify(all));
});

test('ordinary drives stay as they were', () => {
  const t = new Traffic(net, random(3));
  t.populate({ x: 0, z: 0 });
  assert.ok(t.cars.every((c) => c.mood === undefined && c.headway === undefined));
  assert.equal(t.wary(), null);
});
