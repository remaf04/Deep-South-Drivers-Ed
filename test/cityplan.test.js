// Atlanta: the way there, the streets, the ground they lie on, the traffic and the people.
import test from 'node:test';
import assert from 'node:assert/strict';
import './ten.js';
import { CITY, CURB } from '../src/cityplan.js';
import { ATLANTA } from '../src/atlanta.js';
import { CruiseTrip, cruiseScenario } from '../src/cruise.js';
import { Hazards } from '../src/hazards.js';
import { RoadNetwork } from '../src/network.js';
import { CAR, STEP, Vehicle } from '../src/physics.js';
import { DOWNTOWN, QuickDrive } from '../src/quickdrive.js';
import { Traffic } from '../src/traffic.js';

const net = new RoadNetwork();
const { city } = net;
const freeway = net.road['atl-connector'];
const { ramp } = freeway.exit;
const dice = (seed) => () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };

test('the freeway joins the country to the grid, and one can drive to every street from it', () => {
  assert.ok(freeway.ends[0] && freeway.ends[1].node.id === CITY.gate && ramp.ends[1].node.id === CITY.exit);
  assert.equal(city.nodes.length, 25);
  assert.equal(city.blocks.filter((o) => !o.ring).length, 16, 'four by four blocks');
  const seen = new Set([CITY.exit]);
  for (const id of seen) for (const { road } of Object.values(net.node[id].arms)) if (road.city && !road.stub) for (const end of road.ends) seen.add(end.node.id);
  assert.equal(seen.size, 25);
});

test('there is a clear run at the skyline before the exit, about 1.2 km out', () => {
  const p = net.sample(freeway, 960);
  const [dx, dz] = [ATLANTA.at.x - p.x, ATLANTA.at.z + ATLANTA.south - p.z];
  const away = Math.hypot(dx, dz);
  assert.ok(away > 1100 && away < 1350, `${away}`);
  assert.ok((dx * p.dx + dz * p.dz) / away > Math.cos(0.45), 'nearly straight ahead');
});

test('streets, sidewalks and buildings lie on level ground without a gap', () => {
  for (const road of net.roads.filter((r) => r.city)) for (let s = 2; s < road.length; s += 9) {
    const p = net.sample(road, s);
    for (const lat of [-6, 0, 6]) assert.ok(Math.abs(net.getTerrainHeight(p.x - p.dz * lat, p.z + p.dx * lat) - city.level) < 0.02, road.id);
    if (s > 12 && s < road.length - 12) assert.ok(Math.abs(net.getTerrainHeight(p.x - p.dz * 9.6, p.z + p.dx * 9.6) - city.level - CURB) < 0.02, `${road.id} sidewalk`);
  }
  for (const { x0, x1, z0, z1 } of city.parcels) for (const [x, z] of [[x0, z0], [x1, z0], [x0, z1], [x1, z1]]) assert.ok(!city.onAsphalt(x, z), 'a building on a street');
  // No steps where the ways in meet the grid
  for (const road of [freeway, ramp]) for (let s = road.length - 90; s < road.length - 1; s += 1) assert.ok(Math.abs(net.sample(road, s + 1).h - net.sample(road, s).h) < 0.07);
});

test('Start in Atlanta puts the car in a lane downtown', () => {
  const quick = new QuickDrive(net);
  const place = quick.along(DOWNTOWN.road, DOWNTOWN.heading).find((p) => p.id === DOWNTOWN.place);
  assert.equal(place.name, 'Start in Atlanta');
  assert.ok(net.road[place.road].city);
});

/** The city for a while, around someone parked in the park. */
function watch(seconds, seed) {
  const traffic = new Traffic(net, dice(seed));
  const hazards = new Hazards(net, traffic, dice(seed + 1));
  const observer = { x: city.center.x - 55, z: city.center.z + 55, dx: 1, dz: 0, speed: 0, place: null };
  traffic.populate(observer);
  hazards.update(STEP, observer);
  const report = { red: 0, crossed: 0, most: 0, walked: 0, hit: 0, exits: 0, touching: 0, stuck: 0, streets: new Set() };
  for (let t = 0; t < seconds; t += STEP) {
    net.lights.update(STEP, net, null, traffic.occupiedBays);
    const before = new Map(traffic.cars.map((c) => [c, { path: c.path, d: c.d }]));
    hazards.update(STEP, observer);
    traffic.update(STEP, observer);
    for (const c of traffic.cars) {
      const was = before.get(c);
      if (!was) continue;
      if (c.path.road?.city) report.streets.add(c.path.road.id);
      if (c.path !== was.path && c.path.road === ramp && was.path.road === freeway) report.exits++;
      const { end, road } = was.path;
      if (road?.city && end && c.path === was.path) {
        const line = was.path.length - net.stopSetback(end.node) - c.length / 2;
        if (was.d <= line && c.d > line) { report.crossed++; if (net.lights.color(end.node, end.arm, 'through') === 'red' && was.path.lane === 0) report.red++; }
      }
      for (const p of hazards.walkers.peds) if (p.inRoad && c.v > 1 && Math.hypot(p.x - c.x, p.z - c.z) < 1.3) report.hit++;
    }
    const here = traffic.cars.filter((c) => c.path.road?.city);
    report.most = Math.max(report.most, here.length);
    here.forEach((a, i) => here.slice(i + 1).forEach((b) => { if (Math.hypot(a.x - b.x, a.z - b.z) < 1.9) report.touching++; }));
    report.stuck = Math.max(report.stuck, ...traffic.cars.map((c) => c.idle ?? 0));
    report.walked = Math.max(report.walked, hazards.walkers.peds.filter((p) => p.inRoad).length);
  }
  return report;
}

test('traffic goes round the grid by the lights, people cross, and nobody is hit', (ctx) => {
  for (const seed of [3, 8]) {
    const r = watch(200, seed);
    ctx.diagnostic(JSON.stringify({ ...r, streets: r.streets.size }));
    assert.ok(r.most >= 12 && r.crossed > 40 && r.streets.size > 20 && r.walked > 2);
    assert.deepEqual([r.red, r.hit, r.touching], [0, 0, 0]);
    assert.ok(r.stuck < 90, `stuck for ${r.stuck} s`);
  }
});

test('some of the traffic takes the exit into town', () => {
  const traffic = new Traffic(net, dice(5));
  const p = net.sample(freeway, 700);
  const observer = { x: p.x, z: p.z, dx: p.dx, dz: p.dz, speed: 0, place: null };
  traffic.populate(observer);
  const exits = new Set();
  for (let t = 0; t < 240; t += STEP) { net.lights.update(STEP, net, null, traffic.occupiedBays); traffic.update(STEP, observer); for (const c of traffic.cars) if (c.path.road === ramp) exits.add(c.id); }
  assert.ok(exits.size > 1, `${exits.size}`);
});

test('the real car drives down the exit and into the streets without a bump', () => {
  // From the right lane over into the exit's own, down the ramp, through the lights and on
  const way = [];
  const put = (road, s, lat) => { const p = net.sample(road, s); way.push([p.x - p.dz * lat, p.z + p.dx * lat]); };
  const right = net.laneOffset(freeway, 2);
  for (let s = 860; s < freeway.exit.s + 20; s += 2) put(freeway, s, right);
  for (let s = 22; s < 60; s += 2) put(ramp, s, -3.6 * (60 - s) / 38);
  for (let s = 60; s < ramp.length; s += 2) put(ramp, s, 0);
  for (let s = 0; s < 2 * CITY.half; s += 2) way.push([way.at(-1)[0], way.at(-1)[1] + 2]);
  const next = net.road['atl-b0-b1'];
  for (let s = 2; s < next.length - 20; s += 2) put(next, s, net.laneOffset(next, 0));
  const car = new Vehicle(net.height);
  const hits = [];
  car.onCollision = ({ what }) => hits.push(what);
  const start = net.lanePose(freeway, 860, 1);
  car.reset(way[0][0], way[0][1], start.dx, start.dz);
  let [near, bump, off, time, last] = [0, 0, 0, 0, null];
  for (; time < 120 && near < way.length - 8; time += STEP) {
    const { x, y, z } = car.body.position;
    const away = (i) => Math.hypot(way[i][0] - x, way[i][1] - z);
    while (near < way.length - 1 && away(near + 1) <= away(near)) near++;
    const v = Math.abs(car.speed);
    const [gx, gz] = way[Math.min(way.length - 1, near + 3 + Math.round(v * 0.25))];
    const f = car.forward;
    const [ahead, side] = [(gx - x) * f.x + (gz - z) * f.z, -(gx - x) * f.z + (gz - z) * f.x];
    const steer = Math.max(-1, Math.min(1, 1.5 * Math.atan((2 * CAR.wheelbase * side) / (ahead ** 2 + side ** 2)) / CAR.maxSteerAngle));
    const at = net.near(x, z, 12).find((o) => o.road !== freeway) ?? net.near(x, z, 30)[0];
    const want = ((at ? net.limitAt(at.road, at.s) : 25) / 2.237) * 0.9; // none in an intersection
    car.step({ lever: true, pedal: true, wheel: true, gear: 'D', gas: want > v ? 0.6 : 0, brake: v > want + 1 ? 0.4 : 0, steer });
    off = Math.max(off, away(near));
    if (time > 2) bump = Math.max(bump, Math.abs((y - net.height(x, z)) - last));
    last = y - net.height(x, z);
  }
  assert.ok(near >= way.length - 8, `only came to ${near} of ${way.length} in ${time.toFixed(0)} s`);
  assert.deepEqual(hits, []);
  assert.ok(off < 2.6, `left the lane by ${off.toFixed(1)} m`);
  assert.ok(bump < 0.06, `a bump of ${bump.toFixed(2)} m`);
});

test('the card on the screen announces the exit, and then the street one is on', () => {
  const trip = new CruiseTrip(net, cruiseScenario());
  const told = (road, s) => { const p = net.lanePose(road, s, 1); trip.update(net.locate(p.x, p.z, { x: p.dx, z: p.dz }), { x: p.x, z: p.z, speed: 20 }, STEP); return trip.instruction; };
  assert.equal(told(freeway, 700).text, 'Exit Right \u2192 Downtown Atlanta');
  assert.equal(told(freeway, 700).move, 'right');
  assert.match(told(net.road['atl-c2-c3'], 40).text, /Peachtree Street/);
});
