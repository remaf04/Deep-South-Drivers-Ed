// What lines the country roads: woods, fences, hay, towers and the strips in the shoulder.
import test from 'node:test';
import assert from 'node:assert/strict';
import { RoadNetwork, LANE } from '../src/network.js';
import { FENCES, fenceRuns, hayBales, onStrip, plantWalls, powerLines, STRIP, stripAt, underWires, WALLS } from '../src/countryside.js';
import { rattle } from '../src/ambience.js';
import { CityNetwork } from '../src/city.js';
import { DmvNetwork } from '../src/dmv.js';
import { LotNetwork } from '../src/lot.js';
import { YardNetwork } from '../src/yard.js';

const net = new RoadNetwork();
const never = () => false;
const at = (road, s, lat) => { const p = net.sample(road, s); return [p.x - p.dz * lat, p.z + p.dx * lat]; };

test('woods stand along every stretch that should have them, seated on the ground', () => {
  const trees = plantWalls(net, never);
  assert.ok(trees.length > 1500 && trees.length < 4500, String(trees.length));
  for (const t of trees) {
    assert.ok(net.clearance(t.x, t.z) > 8, `${t.kind} ${net.clearance(t.x, t.z)} m from the pavement`);
    assert.ok(Math.abs(t.y - net.getTerrainHeight(t.x, t.z)) < 0.31);
    assert.ok(!net.stops.some((o) => o.distance(t.x, t.z) < 5) && !net.land.taken(t.x, t.z));
  }
  for (const [id, side, from, to] of WALLS) {
    if (from === 'mouth') continue;
    const [x, z] = at(net.road[id], (from + to) / 2, side * (net.road[id].paved + 16));
    assert.ok(trees.some((t) => Math.hypot(t.x - x, t.z - z) < 30), `${id} ${from}`);
  }
  assert.deepEqual(plantWalls(net, never), trees); // the same on every load
});

test('woods leave drivers their view at intersections and at the railroad', () => {
  const trees = plantWalls(net, never);
  for (const node of net.nodes) assert.ok(!trees.some((t) => Math.hypot(t.x - node.x, t.z - node.z) < node.half + 25), node.id);
  const { road, s } = net.rail;
  const [x, z] = at(road, s, 0);
  assert.ok(!trees.some((t) => Math.hypot(t.x - x, t.z - z) < 40));
});

test('fences stand clear of the road and run on the ground, with a gap at every driveway', () => {
  const runs = fenceRuns(net);
  assert.ok(runs.length >= FENCES.length);
  for (const { posts } of runs) for (const { x, y, z } of posts) {
    assert.ok(net.clearance(x, z) > 7);
    assert.equal(y, net.getTerrainHeight(x, z));
    for (const d of net.land.drives) assert.ok(d.dots.every((o) => Math.hypot(o.x - x, o.z - z) > 2.4));
  }
});

test('hay lies in open fields and towers beside the roads, their line free of trees', () => {
  const bales = hayBales(net);
  assert.ok(bales.length > 20, String(bales.length));
  for (const b of bales) assert.ok(net.clearance(b.x, b.z) > 13);
  const lines = powerLines(net);
  for (const t of lines.flat()) {
    assert.ok(net.clearance(t.x, t.z) > 12, `a tower ${net.clearance(t.x, t.z)} m from the pavement`);
    assert.ok(!net.stops.some((o) => o.distance(t.x, t.z) < 8) && !net.land.sites.some((o) => Math.hypot(o.x - t.x, o.z - t.z) < o.r));
  }
  assert.ok(!plantWalls(net, never).some((t) => underWires(lines, t.x, t.z)));
});

test('a strip hums under the tires at the white line, never in the lane, in town or at an intersection', () => {
  const road = net.road.us82;
  const strip = stripAt(net, road, 1650);
  assert.ok(strip - STRIP.half > LANE && strip + STRIP.half < road.paved);
  assert.equal(onStrip(net, ...at(road, 1650, LANE / 2)), 0); // where one drives
  assert.equal(onStrip(net, ...at(road, 1650, strip - 0.8)), 1); // drifting off to the right
  assert.equal(onStrip(net, ...at(road, 1650, 0.8 - strip)), 1); // and off the other side
  for (const s of [5, 100, 1075, road.length - 5]) assert.equal(stripAt(net, road, s), null, String(s)); // the junction, town, bridge
  for (const id of ['peach-pkwy', 'on-ramp']) assert.equal(stripAt(net, net.road[id], 200), null);
  const [slow, fast] = [rattle(1, 8), rattle(1, 26)];
  assert.ok(fast.hz > slow.hz * 3 && fast.level > slow.level);
  assert.equal(rattle(0, 26).level, 0);
});

test('wherever one can drive, the game may ask for the strips under the tires: lots, the yard and the city have none', () => {
  for (const Net of [LotNetwork, DmvNetwork, YardNetwork, CityNetwork]) {
    const place = new Net();
    for (const [x, z] of [[0, 0], [-73, 40], [12.5, 7]]) assert.equal(onStrip(place, x, z), 0, Net.name);
  }
});
