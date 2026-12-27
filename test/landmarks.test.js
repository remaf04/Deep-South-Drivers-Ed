// The Deep South's landmarks: water stays in its bed, bridges and the tunnel leave the road free, and all of it is where it belongs.
import test from 'node:test';
import assert from 'node:assert/strict';
import { FIELDS, FOOT, OVERHEAD, VALLEY } from '../src/landmarks.js';
import { RoadNetwork, stateAt } from '../src/network.js';
import { CityNetwork } from '../src/city.js';
import { Vehicle, STEP } from '../src/physics.js';
import { railRuns } from '../src/roadside.js';

const net = new RoadNetwork();
const { land } = net;
const off = (road, s, lat) => { const p = net.sample(road, s); return [p.x - p.dz * lat, p.z + p.dx * lat]; };

test('every landmark stands in its own state', () => {
  const where = { juke: 'MS', silos: 'MS', peanuts: 'AL', rocket: 'AL', barn: 'TN', guitar: 'TN', courthouse: 'GA', peach: 'GA' };
  for (const [id, state] of Object.entries(where)) { const { x, z } = land.sites.find((o) => o.id === id); assert.equal(stateAt(x, z), state, id); }
  const at = (road, s) => stateAt(...off(net.road[road], s, 0));
  assert.deepEqual(land.spans.map((o) => stateAt(...off(o.road, o.from, 0))), ['MS', 'AL']);
  assert.equal(at('interstate', land.tunnel.from), 'TN');
  for (const [road, , s] of FIELDS) assert.equal(at(road, s), 'MS');
  assert.equal(stateAt(VALLEY.x, VALLEY.z), 'TN');
  for (const cut of land.cuts) assert.equal(stateAt(...off(cut.road, cut.from, 0)), cut.kind === 'clay' ? 'AL' : 'TN');
  assert.deepEqual([...new Set(OVERHEAD.flatMap(([, , , p]) => p.map(([n]) => n)))].sort(), ['20', '55', '65', '75', '85']);
  assert.equal(new CityNetwork().land ?? null, null);
});

test('rivers flow under their bridges and nowhere over their banks', () => {
  for (const c of land.channels) {
    const { road, from, to } = land.spans.find((o) => o.id === c.span);
    const [x, z] = off(road, (from + to) / 2, 0);
    assert.ok(net.terrainHeight(x, z) < c.level - 0.8, `${c.id} is dry under the bridge`);
    assert.ok(net.sample(road, (from + to) / 2).h > c.level + 2.8, `${c.id} reaches the deck`);
    for (const [px, pz] of c.path) {
      for (let a = 0; a < 6.28; a += 0.2) {
        const d = c.half + c.bank + 3;
        const [qx, qz] = [px + Math.cos(a) * d, pz + Math.sin(a) * d];
        if (c.path.some(([bx, bz]) => Math.hypot(qx - bx, qz - bz) < d - 0.5)) continue;
        assert.ok(net.terrainHeight(qx, qz) > c.level + 0.3, `${c.id} spills at ${qx.toFixed()}, ${qz.toFixed()}`);
      }
    }
  }
});

test('the road is on firm ground, in the clear and never steep', () => {
  for (const road of net.roads) {
    for (let s = 4; s < road.length - 4; s += 4) {
      const p = net.sample(road, s);
      for (const lat of [-road.paved, 0, road.paved]) assert.ok(net.terrainHeight(p.x - p.dz * lat, p.z + p.dx * lat) < p.h - 0.05, `${road.id} buried at ${s}`);
      assert.ok(Math.abs(net.sample(road, s + 4).h - p.h) / 4 < 0.1, `${road.id} steep at ${s}`);
    }
  }
  for (const cut of land.cuts) {
    if (cut.ridge) continue;
    let most = 0;
    for (let s = cut.from; s < cut.to; s += 4) {
      const paved = cut.side > 0 ? net.pavedRight(cut.road, s) : cut.road.paved;
      const h = (out) => net.terrainHeight(...off(cut.road, s, cut.side * (paved + out))) - net.sample(cut.road, s).h;
      assert.ok(h(FOOT - 3) < 0.4, `${cut.road.id} cut spills onto the verge at ${s}`);
      most = Math.max(most, h(26));
    }
    assert.ok(most > cut.high * 0.75, `${cut.road.id} cut is only ${most.toFixed(1)} m high`);
  }
});

test('there is a roof in the tunnel and the covered bridge, and nowhere else', () => {
  const { road, from, to } = land.tunnel;
  assert.ok(land.under(...off(road, (from + to) / 2, 7)) && land.under(...off(road, (from + to) / 2, -7)));
  assert.ok(!land.under(...off(road, from - 5, 7)) && !land.under(...off(road, (from + to) / 2, 30)));
  const [truss, covered] = land.spans;
  assert.ok(land.under(...off(covered.road, covered.from + 5, 2)));
  assert.ok(!land.under(...off(truss.road, truss.from + 50, 2)));
});

test('no sign, guardrail or tree is put on a bridge, in the tunnel or in the water', () => {
  for (const { road, from, to } of [...land.spans, land.tunnel]) {
    for (const dir of [1, -1]) for (let s = from; s <= to; s += 7) { const q = land.clearOf(road, s, dir); assert.ok(dir > 0 ? q < from : q > to); }
    for (const run of railRuns(net)) if (run.road === road) assert.ok(run.to < from || run.from > to, `${road.id} guardrail`);
    assert.equal(land.clearOf(road, from - 60, 1), from - 60);
  }
  for (const c of land.channels) for (const [x, z] of c.path) assert.ok(land.taken(x, z));
});

test('a car keeps its wheels on the road over the bridges and through the tunnel', () => {
  for (const { road, from, to } of [...land.spans, land.tunnel]) {
    const car = new Vehicle(net.height);
    const p = net.lanePose(road, from - 25, 1);
    car.reset(p.x, p.z, p.dx, p.dz);
    car.body.velocity.set(p.dx * 14, 0, p.dz * 14);
    let s = 0;
    for (let t = 0; t < 25 && s < to + 10; t += STEP) {
      const { x, y, z } = car.body.position;
      const hit = net.near(x, z).find((h) => h.road === road);
      s = hit.s;
      const ahead = net.lanePose(road, Math.min(road.length, s + 12), 1);
      const { x: vx, z: vz } = car.body.velocity;
      const turn = Math.atan2(vx * (ahead.z - z) - vz * (ahead.x - x), vx * (ahead.x - x) + vz * (ahead.z - z));
      car.step({ gas: Math.hypot(vx, vz) < 14 ? 0.4 : 0, brake: 0, steer: Math.max(-1, Math.min(1, turn * 2.2)) });
      assert.ok(Math.abs(y - hit.h) < 1.6, `off the ${road.id} at ${s.toFixed()}: ${(y - hit.h).toFixed(1)}`);
    }
    assert.ok(s >= to + 10, `only got to ${s.toFixed()} on ${road.id}`);
  }
});

test('the overlook is a stop with a wall at its edge and a valley beyond', () => {
  const stop = net.stops.find((o) => o.kind === 'overlook');
  assert.equal(stop.state, 'TN');
  assert.ok(stop.things.filter((t) => t.what === 'a stone wall').length > 10);
  const view = stop.at(0, 150);
  assert.ok(net.terrainHeight(view.x, view.z) < stop.level(0) - 7);
  assert.ok(land.taken(view.x, view.z), 'no trees in the way');
});
