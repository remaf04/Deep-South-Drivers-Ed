// Builds the real scenery in Node, with a stand-in canvas, to check what is solid.
import test from 'node:test';
import assert from 'node:assert/strict';
import './ten.js';
import * as THREE from 'three';
import { RoadNetwork, LANE } from '../src/network.js';
import { Traffic } from '../src/traffic.js';
import { buildWorld } from '../src/world.js';
import { buildScenery } from '../src/scenery.js';
import { buildStops } from '../src/stopsview.js';
import { AISLE, LOT } from '../src/stops.js';
import { CityNetwork, PAVED } from '../src/city.js';
import { buildDowntown } from '../src/downtown.js';
import { DEER_ZONES } from '../src/hazards.js';
import { railRuns } from '../src/roadside.js';
import { LOT as PARCEL } from '../src/zones.js';

const pen = new Proxy({}, {
  get: (_, key) => (key === 'createImageData' ? (w, h) => ({ data: new Uint8ClampedArray(w * h * 4) }) : key === 'getImageData' ? (x, y, w, h) => ({ data: new Uint8ClampedArray(w * h * 4) }) : key === 'measureText' ? () => ({ width: 10 }) : key === 'createLinearGradient' || key === 'createRadialGradient' ? () => ({ addColorStop() {} }) : () => {}),
  set: () => true,
});
globalThis.document = { createElement: () => ({ getContext: () => pen }) };

const net = new RoadNetwork();
const { solids } = buildWorld(new THREE.Scene(), net, buildStops, buildScenery);

test('every kind of obstacle is solid', () => {
  const kinds = new Set(solids.map((s) => s.what));
  for (const what of ['a tree', 'a sign', 'a traffic light pole', 'a barricade', 'a building', 'the water tower', 'construction equipment', 'the flagger', 'a utility pole', 'a crossing signal', 'a guardrail', 'a billboard', 'a gas pump', 'a parked car', 'a lamp post']) assert.ok(kinds.has(what), what);
});

test('nothing solid stands on the pavement', () => {
  for (const s of solids) {
    if (s.what === 'a barricade' || s.end) continue; // meant to be there
    if (s.what === 'construction equipment') { // stays behind the cones
      const { road, s: at, lat } = net.near(s.x, s.z)[0];
      const edge = road.work.divided ? road.med + LANE : 0;
      assert.ok(at - s.hx > road.work.shut[0] && at + s.hx < road.work.shut[1] && lat - s.hz > edge + 0.4, `equipment sticks out on ${road.id}`);
      continue;
    }
    const first = ['a guardrail', 'the tunnel wall', 'a concrete barrier', 'a bridge pier'].includes(s.what) && net.near(s.x, s.z).find((hit) => Math.abs(hit.lat) < hit.road.med);
    if (first) { // in the middle of the interstate, on grass
      assert.ok(first.road.med - Math.abs(first.lat) - (s.what === 'a guardrail' ? 0 : Math.min(s.hz, 1.6) - 0.7) > 0.8, `${s.what} at the median's edge at ${first.s.toFixed(0)}`);
      continue;
    }
    const curbside = s.what === 'a parked car' && net.zones.parcels.some((p) => p.kind === 'row' && p.distance(s.x, s.z) === 0);
    const reach = curbside ? s.hz : Math.max(s.hx, s.hz); // along the curb of Main Street a car shows its side
    if (curbside) assert.ok(net.near(s.x, s.z).every((hit) => hit.out > s.hz + 0.15), 'parked in the lane');
    for (const hit of net.near(s.x, s.z)) assert.ok(hit.out > 0.8, `${s.what} ${hit.out.toFixed(1)} m from ${hit.road.id} at ${hit.s.toFixed(0)}`);
    for (const node of net.nodes) {
      const inside = Math.abs(s.x - node.x) < node.half && Math.abs(s.z - node.z) < node.half;
      assert.ok(!inside || !net.pavedNode(node, s.x, s.z), `${s.what} in the ${node.id} intersection`);
    }
    if (reach > 2) assert.ok(net.clearance(s.x, s.z) > reach * 0.5, `${s.what} too close`);
  }
});

test('a pull-off keeps its driveways and its aisle clear, and room to park', () => {
  for (const stop of net.stops) {
    const inside = solids.filter((s) => stop.distance(s.x, s.z) === 0).map((s) => ({ ...stop.local(s.x, s.z), r: Math.hypot(s.hx, s.hz), hx: s.hx, what: s.what }));
    for (const s of inside) {
      if (s.o < LOT.to - 1) assert.ok(['a parked car', 'a gas pump', 'a canopy post', 'a sign'].includes(s.what), `${s.what} on the lot of ${stop.id}`);
      if (s.o < LOT.from) for (const side of [-1, 1]) assert.ok(Math.abs(s.a - side * (stop.half - stop.gate / 2)) > stop.gate / 2 - 1.5, `${s.what} in the driveway of ${stop.id} at ${s.a.toFixed(1)}`);
      if (s.what === 'a parked car') assert.ok(s.o - s.hx > AISLE + 1.6, `${s.what} in the aisle of ${stop.id}`);
    }
    const free = stop.stalls.filter(({ a }) => !inside.some((s) => s.what === 'a parked car' && Math.abs(s.a - a) < 1));
    assert.ok(free.length >= 6, stop.id);
  }
});

test('the ways into the lots of the strip malls are clear, and so is the way through', () => {
  for (const p of net.zones.parcels.filter((o) => o.kind === 'strip')) {
    for (const s of solids) {
      if (p.distance(s.x, s.z) > 0) continue;
      const { a, o } = p.local(s.x, s.z);
      if (o < PARCEL.from) for (const g of p.gates) assert.ok(Math.abs(a - g) > 4, `${s.what} in a driveway of ${p.id}`);
      else if (o < PARCEL.walk && a > -p.half + 1 && a < p.right) assert.ok(s.what === 'a parked car' && (o < PARCEL.front || o > PARCEL.back), `${s.what} on the lot of ${p.id}`);
    }
  }
});

test('guardrails leave room at ramps, work zones and where deer cross', () => {
  const runs = railRuns(net);
  assert.ok(runs.some((r) => r.road.id === 'interstate' && r.side === 0), 'one in the median');
  for (const { road, side, from, to } of runs) {
    assert.ok(to - from > 15 && from > 20 && to < road.length - 20, `${road.id} ${from}`);
    if (side !== -1 && road.work) assert.ok(to < road.work.from || from > road.work.end, `${road.id} rail through the work zone`);
    for (const zone of DEER_ZONES) if (zone.road === road.id) assert.ok(to < zone.from || from > zone.to, `${road.id} rail where deer cross`);
    for (let s = from; s < to; s += 4) {
      const p = net.sample(road, s);
      const lat = side && side * (road.paved + 1.05);
      assert.ok(net.near(p.x - p.dz * lat, p.z + p.dx * lat).every((hit) => hit.road === road || hit.out > 2.5), `${road.id} rail across a ramp at ${s.toFixed(0)}`);
    }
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
          const { hx, hz, yaw = 0 } = s;
          const [ax, az] = [p.x - s.x, p.z - s.z];
          const [along, across] = [ax * Math.cos(yaw) - az * Math.sin(yaw), ax * Math.sin(yaw) + az * Math.cos(yaw)];
          const away = hx > 1 ? Math.hypot(Math.max(0, Math.abs(along) - hx), Math.max(0, Math.abs(across) - hz)) : Math.hypot(ax, az) - hx;
          assert.ok(away > 1.2, `${s.what} blocks ${path.road?.id ?? path.node.id} at ${d}`);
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
