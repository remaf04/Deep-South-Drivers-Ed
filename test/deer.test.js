import assert from 'node:assert/strict';
import test from 'node:test';
import { coatOf, DEER_CONFIG, Herds, herds, NOTICE } from '../src/deer.js';
import { DEER_ZONES, Hazards } from '../src/hazards.js';
import { RoadNetwork } from '../src/network.js';
import { random } from '../src/surfaces.js';
import { Traffic } from '../src/traffic.js';

const net = new RoadNetwork();
const rnd = random(5);
const trees = Array.from({ length: 60000 }, () => ({ x: rnd() * 3400, z: -rnd() * 2300 + 100 })).filter((t) => net.clearance(t.x, t.z) > 12);

test('herds graze off the road, among trees, two or three together', () => {
  const list = herds(net, trees);
  assert.ok(list.length > 12 && list.length < 60, `${list.length}`);
  for (const herd of list) {
    assert.ok(herd.deer.length >= 2 && herd.deer.length <= 4);
    for (const d of herd.deer) {
      assert.ok(net.clearance(d.x, d.z) >= 12);
      assert.ok(d.size >= 0.7 && d.size <= 1);
    }
    assert.ok(trees.filter((t) => Math.hypot(t.x - herd.x, t.z - herd.z) < 30).length >= 5);
  }
});

test('they look up at a car, run from it with their tails up, and never onto a road', () => {
  const all = new Herds(net, trees);
  for (const herd of all.herds.slice(0, 14)) {
    const car = { x: herd.x + herd.dx * 70, z: herd.z + herd.dz * 70, speed: 20 };
    const run = (seconds) => { for (let t = 0; t < seconds; t += 1 / 30) { all.update(1 / 30, car, 1); if (herd.state === 'bolt') for (const d of herd.deer) assert.ok(net.clearance(d.px, d.pz) > 7, herd.road); } };
    run(2);
    assert.equal(herd.state, 'look');
    assert.ok(herd.deer.every((d) => d.graze < 0.1));
    Object.assign(car, { x: herd.x + herd.dx * (NOTICE.bolt - 8), z: herd.z + herd.dz * (NOTICE.bolt - 8) });
    run(1.5);
    if (herd.state === 'look') continue; // hemmed in by roads: they stay
    assert.equal(herd.state, 'bolt');
    assert.ok(herd.deer[0].flag > 0.9 && herd.deer[0].run > 0.9);
    run(12);
    assert.equal(herd.state, 'gone');
    Object.assign(car, { x: herd.x + 500, z: herd.z + 500 });
    run(0.1);
    assert.equal(herd.state, 'graze', 'later on they are back');
  }
});

test('fewer are out at noon than at dusk; coats change with the season', () => {
  const all = new Herds(net, trees);
  const count = (out) => all.herds.reduce((n, h) => n + (all.update(0, { x: h.x + 100, z: h.z, speed: 0 }, out).length > 0), 0);
  assert.ok(count(0.35) < count(1));
  assert.deepEqual([6, 11].map(coatOf), ['summer', 'winter']);
  assert.ok(DEER_CONFIG.shoulder.buck < 1);
});

test('in dim light a third deer follows the first two across, and the road is clear soon after', () => {
  for (const dim of [false, true]) {
    const hazards = new Hazards(net, new Traffic(net, () => 0.4), () => 0.4);
    hazards.dim = dim;
    const zone = DEER_ZONES[0];
    const at = (s, speed) => { const p = net.lanePose(net.road[zone.road], s); return { ...p, speed, place: net.locate(p.x, p.z, { x: p.dx, z: p.dz }) }; };
    hazards.update(1 / 60, at(zone.from + 5, 20));
    assert.equal(hazards.deer.length, dim ? 3 : 2);
    let t = 0;
    for (; hazards.deer.length && t < 20; t += 1 / 60) hazards.update(1 / 60, at(zone.from + 5, 0));
    assert.ok(t < 11, `${t.toFixed(1)} s`);
  }
});
