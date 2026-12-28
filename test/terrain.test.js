// The ground beside the roads: level shoulders, a ditch, and hills beyond it.
import test from 'node:test';
import assert from 'node:assert/strict';
import { RoadNetwork } from '../src/network.js';
import { stateWeights } from '../src/biomes.js';
import { ditchAt, roadside, STRIP, swells } from '../src/terrain.js';
import { CAR, useVehicle, VEHICLES } from '../src/garage.js';
import { STEP, Vehicle } from '../src/physics.js';

const net = new RoadNetwork();
/** The place lat m right of a road's centerline at s. */
const off = (road, s, lat) => { const p = net.sample(road, s); return [p.x - p.dz * lat, p.z + p.dx * lat]; };
const rise = (road, s, lat) => net.getTerrainHeight(...off(road, s, lat)) - net.sample(road, s).h;
/** Open stretches of two-lane road, with nothing beside them. */
const OPEN = [['us82', 1500], ['us82', 1560], ['delta-hwy', 250], ['delta-hwy', 420], ['county-12', 300]].map(([id, s]) => [net.road[id], s]);

test('beside a two-lane road: a level verge, the ditch of that state, and land beyond', () => {
  for (const [road, s] of OPEN) for (const side of [-1, 1]) {
    for (let lat = 0; lat < road.paved; lat += 0.4) assert.ok(Math.abs(rise(road, s, side * lat)) < 0.01, `${road.id} is not level at ${lat}`);
    const { x, z } = net.sample(road, s);
    const { from, to, deep } = ditchAt(stateWeights(x, z));
    assert.ok(rise(road, s, side * (road.paved + from)) > -0.13, 'verge');
    const bottom = rise(road, s, side * (road.paved + (from + to) / 2));
    assert.ok(Math.abs(bottom + deep) < 0.05, `${road.id} at ${s}: ${bottom.toFixed(2)}`);
    assert.ok(rise(road, s, side * (road.paved + to)) > -0.25 && rise(road, s, side * (road.paved + to)) < 0.3);
  }
});

test('the ground is the same every time, without a step anywhere', () => {
  assert.equal(new RoadNetwork().getTerrainHeight(1234, -321), net.getTerrainHeight(1234, -321));
  for (const road of net.roads) for (let s = 6; s < road.length - 6; s += 23) {
    if (net.land.spanAt(road, s) || Math.abs(s - 640) < 30 && road === net.rail.road) continue;
    for (const side of [-1, 1]) for (let out = 0.1; out < STRIP.buried + 3; out += 0.2) {
      const edge = side > 0 ? net.pavedRight(road, s) : road.paved;
      const [a, b] = [off(road, s, side * (edge + out)), off(road, s, side * (edge + out + 0.2))];
      if (net.near(...a).some((h) => h.out <= 0.3) || net.near(...b).some((h) => h.out <= 0.3) || net.land.taken(...b)) continue;
      const step = Math.abs(net.getTerrainHeight(...a) - net.getTerrainHeight(...b));
      assert.ok(step < 0.3, `${road.id} at ${s}, ${side * out}: ${step.toFixed(2)}`);
    }
  }
});

test('no ditch across a road, a driveway or the railroad', () => {
  for (const node of net.nodes) for (const [dx, dz] of [[1, 1], [1, -1], [-1, 1], [-1, -1]]) {
    const at = roadside(net, node.x + dx * (node.half + 1), node.z + dz * (node.half + 1));
    assert.ok(!at.low, `${node.id} has a ditch at its corner`);
  }
  for (const stop of net.stops) for (let a = -stop.half; a <= stop.half; a += 3) {
    const { x, z } = stop.at(a, 3);
    assert.ok(net.getTerrainHeight(x, z) > stop.level(a) - 0.1, `${stop.id} has a ditch at ${a}`);
  }
  for (let lat = 6; lat < 10; lat += 0.5) assert.ok(rise(net.rail.road, net.rail.s, lat) > -0.3);
});

test('the noise rolls gently, both ways', () => {
  let [low, high, steep] = [0, 0, 0];
  for (let x = 0; x < 3000; x += 13) for (let z = -2000; z < 0; z += 97) {
    const h = swells(x, z);
    [low, high, steep] = [Math.min(low, h), Math.max(high, h), Math.max(steep, Math.abs(swells(x + 1, z) - h))];
  }
  assert.ok(low < -0.4 && high > 0.4 && low >= -1 && high <= 1 && steep < 0.05, `${low} ${high} ${steep}`);
});

test('every vehicle gets into the ditch and out again on its wheels', () => {
  const own = CAR.slug;
  const [road, s] = OPEN[0];
  try {
    for (const { slug } of VEHICLES) {
      useVehicle(slug);
      const p = net.sample(road, s);
      const car = new Vehicle(net.height);
      // Along the bottom of it, then back up to the road at a slant
      const [x, z] = off(road, s, 8);
      car.reset(x, z, p.dx, p.dz);
      let lowest = 1;
      for (let t = 0; t < 9; t += STEP) {
        const { x: cx, z: cz } = car.body.position;
        const hit = net.near(cx, cz).find((h) => h.road === road);
        const f = car.forward;
        const turned = f.x * hit.point.dz - f.z * hit.point.dx; // to the left of the road
        const want = hit.lat > 2 ? 0.3 : 0;
        car.step({ gas: car.speed < 7 ? 1 : 0, brake: 0, steer: Math.max(-1, Math.min(1, (turned - want) * 4)), wheel: true });
        const up = car.body.quaternion.vmult(car.body.position.clone().set(0, 1, 0)).y;
        lowest = Math.min(lowest, up);
      }
      const end = net.near(car.body.position.x, car.body.position.z).find((h) => h.road === road);
      assert.ok(end && Math.abs(end.lat) < road.paved, `${slug} stayed ${end?.lat.toFixed(1)} m out`);
      assert.ok(lowest > 0.75, `${slug} leaned to ${lowest.toFixed(2)}`);
    }
  } finally { useVehicle(own); }
});
