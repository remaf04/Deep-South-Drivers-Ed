// Builds the real scenery in Node, with a stand-in canvas, to check what is solid.
import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { RoadNetwork, LANE } from '../src/network.js';
import { Traffic } from '../src/traffic.js';
import { buildWorld } from '../src/world.js';
import { CityNetwork, PAVED } from '../src/city.js';
import { buildDowntown } from '../src/downtown.js';

const pen = new Proxy({}, {
  get: (_, key) => (key === 'createLinearGradient' || key === 'createRadialGradient' ? () => ({ addColorStop() {} }) : () => {}),
  set: () => true,
});
globalThis.document = { createElement: () => ({ getContext: () => pen }) };

const net = new RoadNetwork();
const { solids } = buildWorld(new THREE.Scene(), net);

test('every kind of obstacle is solid', () => {
  const kinds = new Set(solids.map((s) => s.what));
  for (const what of ['a tree', 'a sign', 'a traffic light pole', 'a barricade', 'a building', 'the water tower', 'construction equipment', 'the flagger', 'a utility pole', 'a crossing signal']) assert.ok(kinds.has(what), what);
});

test('nothing solid stands on the pavement', () => {
  for (const s of solids) {
    if (s.what === 'a barricade') continue; // meant to be there
    if (s.what === 'construction equipment') { // stays behind the cones
      const { road, s: at, lat } = net.near(s.x, s.z)[0];
      const edge = road.work.divided ? road.med + LANE : 0;
      assert.ok(at - s.hx > road.work.shut[0] && at + s.hx < road.work.shut[1] && lat - s.hz > edge + 0.4, `equipment sticks out on ${road.id}`);
      continue;
    }
    const reach = Math.max(s.hx, s.hz);
    for (const hit of net.near(s.x, s.z)) assert.ok(hit.out > 0.8, `${s.what} ${hit.out.toFixed(1)} m from ${hit.road.id} at ${hit.s.toFixed(0)}`);
    for (const node of net.nodes) {
      const inside = Math.abs(s.x - node.x) < node.half && Math.abs(s.z - node.z) < node.half;
      assert.ok(!inside || !net.pavedNode(node, s.x, s.z), `${s.what} in the ${node.id} intersection`);
    }
    if (reach > 2) assert.ok(net.clearance(s.x, s.z) > reach * 0.5, `${s.what} too close`);
  }
});

test('no AI lane passes within a car width of an obstacle', () => {
  const traffic = new Traffic(net, () => 0.5);
  const cells = new Map();
  const key = (x, z) => `${Math.floor(x / 8)},${Math.floor(z / 8)}`;
  for (const s of solids) if (s.hx < 2) cells.set(key(s.x, s.z), [...(cells.get(key(s.x, s.z)) ?? []), s]);
  const ways = traffic.paths.flatMap((p) => [p, ...p.links.filter((l) => l.link)]);
  for (const path of ways) {
    const last = path.link || path.end || path.links.length ? path.length : path.length - 16;
    const first = path.link || path.road.ends[path.dir > 0 ? 0 : 1] || path.road.type === 'ramp' ? 0 : 30; // cars join past the barricade
    for (let d = first; d < last; d += 2) {
      const p = traffic.pose(path, d);
      for (const dx of [-8, 0, 8]) for (const dz of [-8, 0, 8]) {
        for (const s of cells.get(key(p.x + dx, p.z + dz)) ?? []) {
          assert.ok(Math.hypot(s.x - p.x, s.z - p.z) > 1.2 + s.hx, `${s.what} blocks ${path.road?.id ?? path.node.id} at ${d}`);
        }
      }
    }
  }
});

test('the painted road and the graded road agree on their edges', () => {
  const at = (id, s, dir = 1) => net.roadway(net.road[id], s, dir);
  const { left, right, line } = at('pine-rd', 100);
  assert.ok(left === 0 && Math.abs(right - 4.8) < 1e-9 && line === 'yellow');
  assert.equal(at('mall-blvd', 250).line, 'median');
  assert.equal(at('mall-blvd', net.road['mall-blvd'].length - 40).left, -2, 'the turn bay is open');
  assert.equal(at('on-ramp', 100).line, 'edge');
  const { accel } = net.road.interstate;
  assert.ok(at('interstate', accel.from + 50).right > at('interstate', accel.end + 50).right);
  const node = net.node.pines;
  assert.equal(net.pavedNode(node, node.x, node.z), true);
  assert.equal(net.pavedNode(node, node.x + 12, node.z + 12), false);
});

test('downtown obstacles leave the lanes, the parking space and the crosswalks clear', () => {
  const city = new CityNetwork();
  const { solids: things } = buildDowntown(new THREE.Scene(), city);
  const kinds = new Set(things.map((s) => s.what));
  for (const what of ['a building', 'a parked car', 'a delivery van', 'a sign', 'a walk signal', 'a traffic light pole', 'a tree', 'a street light']) assert.ok(kinds.has(what), what);
  const { bay } = city;
  const start = bay.road.points[0];
  for (const s of things) {
    if (s.what === 'a delivery van') continue; // meant to be there
    const turned = Math.abs(Math.sin(s.yaw ?? 0)) > 0.7 && s.what !== 'a sign';
    const [hx, hz] = turned ? [s.hz, s.hx] : [s.hx, s.hz];
    for (const road of city.roads) {
      const p = city.sample(road, 0);
      const along = (s.x - p.x) * p.dx + (s.z - p.z) * p.dz;
      const lat = Math.abs((s.z - p.z) * p.dx - (s.x - p.x) * p.dz);
      if (along < 0 || along > road.length) continue;
      const half = Math.abs(p.dx) > 0.5 ? hz : hx;
      if (s.what === 'a parked car') {
        if (lat < PAVED) assert.ok(lat - half > LANE - 0.05 && lat + half < PAVED && along > 12 && along < road.length - 12, `parked car on ${road.id} at ${along.toFixed(0)}, ${lat.toFixed(1)}`);
      } else if (!(['a sign', 'a barricade'].includes(s.what) && road.stub)) assert.ok(lat - half > PAVED, `${s.what} on ${road.id} at ${along.toFixed(0)}, ${lat.toFixed(1)}`);
    }
    for (const node of city.nodes) {
      const inside = Math.abs(s.x - node.x) < node.half && Math.abs(s.z - node.z) < node.half;
      assert.ok(!inside || !city.pavedNode(node, s.x, s.z), `${s.what} in the ${node.id} intersection`);
    }
    const inBay = s.x + hx > start.x + bay.from && s.x - hx < start.x + bay.to && s.z + hz > start.z + bay.left && s.z - hz < start.z + bay.right;
    assert.ok(!inBay, `${s.what} in the parking space`);
  }
});
