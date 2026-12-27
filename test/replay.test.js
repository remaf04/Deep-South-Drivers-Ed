// The scorecard's pictures and practice: what is kept of a mistake, what is said about it, and
// whether practicing it really brings the same situation back.
import test from 'node:test';
import assert from 'node:assert/strict';
import './ten.js';
import { readFileSync } from 'node:fs';
import { CAR, MPH, STEP } from '../src/physics.js';
import { RoadNetwork } from '../src/network.js';
import { CityHazards, CityNetwork } from '../src/city.js';
import { LotHazards, LotNetwork, lotScenario, LotTraffic, LotTrip } from '../src/lot.js';
import { DmvHazards, DmvNetwork, dmvScenario, DmvTraffic } from '../src/dmv.js';
import { Traffic } from '../src/traffic.js';
import { Hazards } from '../src/hazards.js';
import { buildScenarios, cityScenario, Trip } from '../src/route.js';
import { Exam, violations } from '../src/rules.js';
import { feedback } from '../src/feedback.js';
import { Recorder } from '../src/replay.js';
import { Practice, practicePlan } from '../src/practice.js';

function random(seed) {
  let a = seed;
  return () => { a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}
const country = new RoadNetwork();
const city = new CityNetwork();
const states = buildScenarios(country);
const downtown = cityScenario(city);
const scenario = (id) => states.find((s) => s.id === id);
const legOf = (id, sc = scenario('ALL')) => { for (let leg = sc.start.road; ; leg++) if (country.route[leg % country.route.length].id === id) return leg; };

const mistake = (kind, message, shot) => ({ kind, message, shot: { net: country, scenario: scenario('ALL'), step: null, lately: 200, ...shot } });

test('every deduction in the code has advice of its own', () => {
  const source = ['rules', 'lot', 'dmv', 'city'].map((f) => readFileSync(new URL(`../src/${f}.js`, import.meta.url), 'utf8')).join('\n');
  // Any quoted text that reads like a deduction
  const starts = /^(Ran |Rol|Drove |Touched|Hit |Bumped|Backed|Failed|Turned |Signaled too|Passed |Started|Pulled over|Blocked|Wrong way on|Tailgating|Jerky|Speeding|Unsafe|Rain:|Driving too|Crossed|Drifted|Missed a|Wandered|Cut across|Needed|Not parked|Skipped the)/;
  const found = [...source.matchAll(/'((?:[^'\\\n]|\\.)+)'|`([^`\n]+)`/g)].map((m) => (m[1] ?? m[2]).replace(/\\'/g, "'")).filter((t) => starts.test(t) && !/^(Backed up \$|Turned around)/.test(t)); // those two name skills
  assert.ok(found.length > 45, `${found.length} messages`);
  const unknown = found.map((t) => t.replace(/\$\{[^}]*(mph|speed|limit|legs|slowest)[^}]*\}/gi, '30').replace('Speeding${', 'Speeding in a work zone${').replace(/\$\{[^}]*zone[^}]*\}/gi, '').replace(/\$\{[^}]*\}/g, 'left')).filter((t) => !feedback(t).known);
  assert.deepEqual(unknown, []);
  assert.deepEqual(feedback('Rolling stop, slowest speed 6 mph'), { what: 'You rolled through at 6 mph.', todo: 'Stop fully until you read 0, then go.', known: true });
  assert.match(feedback('Speeding, 63 in a 55 mph zone').what, /63 mph where the limit is 55/);
});

test('the recorder keeps 5 seconds of path and 10 of driving, and a copy that stays as it was', () => {
  const rec = new Recorder();
  let x = 0;
  for (let t = 0; t < 30; t += STEP) { x += 20 * STEP; rec.update(STEP, { x, z: 0, speed: 20 }); }
  for (let t = 0; t < 8; t += STEP) rec.update(STEP, { x, z: 0, speed: 0 }); // waiting at a light
  assert.ok(Math.abs(rec.lately - 200) < 25, `${rec.lately} m`);
  assert.ok(rec.trail.length <= 20);
  const traffic = { cars: [{ x: x + 10, z: 0, heading: 0, length: 4.5, width: 1.8, v: 5 }, { x: x + 400, z: 0 }] };
  const shot = rec.shoot({ net: { lights: {} }, traffic, hazards: { movers: [] }, trip: { s: 5 } }, { x, z: 0, dx: 1, dz: 0, speed: 0 });
  assert.equal(shot.cars.length, 1);
  traffic.cars[0].x = 0;
  rec.reset();
  assert.equal(shot.cars[0].x, x + 10);
  assert.ok(shot.trail.length > 15);
  // Speeding for ten seconds is one line with the first picture
  const log = [1, 2, 3].map((time) => ({ kind: 'speeding', points: 1, message: 'Speeding', time, shot: { time } }));
  assert.deepEqual(violations(log).map((e) => [e.points, e.shot.time]), [[3, 1]]);
});

test('practice starts on the route, short of the spot, and never just before another intersection', () => {
  const kinds = ['stop', 'red', 'signal', 'look', 'speeding', 'lane', 'curve', 'cone', 'weather', 'collision', 'rail', 'paddle'];
  for (const sc of [...states, downtown]) {
    const net = sc.park ? city : country;
    for (let leg = sc.start.road; leg <= sc.end.road; leg++) {
      const road = net.route[leg % net.route.length];
      for (let s = leg === sc.start.road ? sc.start.s + 5 : 5; s < (leg === sc.end.road ? sc.end.s : road.length); s += 37) {
        for (const kind of kinds) {
          const plan = practicePlan({ kind, message: 'x', shot: { net, scenario: sc, step: null, lately: 150, leg, s } });
          const { start, end } = plan;
          const r = net.route[start.leg % net.route.length];
          const at = `${sc.id} ${kind} on ${road.id} at ${s}: from ${r.id} ${start.s}`;
          assert.ok(start.leg >= sc.start.road && start.s >= Math.min(12, sc.start.s), at);
          assert.ok(start.s <= r.length - 20 || start.leg === leg, at);
          assert.ok(start.leg < end.leg || (start.leg === end.leg && start.s < end.s), at);
          assert.ok(!r.work || start.s < r.work.line - 60 || start.s > r.work.end, at);
        }
      }
    }
  }
});

/** A driver on rails: keeps to the right lane and the limit, and stops when stops() says so. */
function rehearse(entry, { careful = true, seed = 1, seconds = 240 } = {}) {
  const plan = practicePlan(entry);
  const { net, scenario: sc } = entry.shot;
  const traffic = new Traffic(net, random(seed));
  const hazards = net === city ? new CityHazards(net, traffic, random(seed + 9)) : new Hazards(net, traffic, random(seed + 9));
  const trip = new Trip(net, sc);
  Object.assign(trip, plan.start);
  const exam = new Exam();
  exam.coaching = true;
  exam.restart();
  net.lights.reset();
  let pose = net.lanePose(trip.road, trip.s);
  traffic.populate(pose);
  hazards.reset({ road: trip.road.id, s: trip.s });
  traffic.clearAround(pose.x, pose.z, 100);
  const practice = new Practice(entry, plan);
  practice.stage({ hazards });
  let [leg, s, inside, v, t, stood] = [trip.leg, trip.s, null, 0, 0, 0];
  const seen = { truck: 0, rain: 0, deer: 0, people: 0, train: 0, red: 0, others: 0 };
  while (t < seconds) {
    t += STEP;
    const road = net.route[leg % net.route.length];
    const place = net.locate(pose.x, pose.z, { x: pose.dx, z: pose.dz });
    let want = (place?.limit ?? 25) / MPH;
    const halt = (gap) => { want = Math.min(want, gap < 0.3 ? 0 : Math.sqrt(2 * 2.5 * gap)); };
    const gap = place?.type === 'road' && place.inbound ? place.toStopLine - CAR.front - 0.8 : Infinity;
    stood = v < 0.05 ? stood + STEP : 0;
    if (careful && gap > -1) {
      const people = hazards.peds?.some((p) => p.inRoad && Math.hypot(p.x - pose.x, p.z - pose.z) < 25) && gap < 8;
      if (place.control === 'stop' && !inside?.ok) { halt(gap); if (stood > 0.5 && gap < 1 && !traffic.ahead(net.road[place.road].ends[1].node)) inside = { ok: true }; }
      if (place.control === 'signal' && (place.light !== 'green' || people)) halt(gap);
    }
    if (careful && place?.rail?.active && place.rail.toLine > CAR.front) halt(place.rail.toLine - CAR.front - 1);
    if (careful && hazards.crossing) want = 0;
    if (careful && hazards.truck?.gap > 0 && hazards.truck.gap < 90) want = Math.min(want, 13);
    v += Math.max(-8 * STEP, Math.min(3 * STEP, want - v));
    // Along the lane, and straight across an intersection
    s += v * STEP;
    const next = net.route[(leg + 1) % net.route.length];
    if (s > road.length) {
      const a = net.lanePose(road, road.length), b = net.lanePose(next, next.accel?.from ?? 0);
      const l = Math.max(1, Math.hypot(b.x - a.x, b.z - a.z));
      const u = Math.min(1, (s - road.length) / l);
      pose = { x: a.x + (b.x - a.x) * u, z: a.z + (b.z - a.z) * u, dx: u < 0.5 ? a.dx : b.dx, dz: u < 0.5 ? a.dz : b.dz };
      if (u === 1) { leg++; s = (next.accel?.from ?? 0) + 0.1; inside = null; }
    } else pose = net.lanePose(road, s);
    const now = net.locate(pose.x, pose.z, { x: pose.dx, z: pose.dz });
    net.lights.update(STEP, net, now, traffic.occupiedBays);
    const player = { ...pose, speed: v, place: now };
    hazards.update(STEP, player);
    traffic.update(STEP, player);
    trip.update(now);
    const plan2 = trip.plan(now);
    exam.update(STEP, { mph: v * MPH, speed: v, limit: now?.limit ?? 25, signal: plan2?.side ?? null, look: plan2?.side ?? null, place: now, headlights: true, plan: plan2, ...hazards.report() });
    if (hazards.truck?.gap > 0) seen.truck++;
    if (hazards.weather.raining) seen.rain++;
    if (hazards.crossing) seen.deer++;
    if (hazards.peds?.some((p) => p.inRoad && Math.hypot(p.x - pose.x, p.z - pose.z) < 30)) seen.people++;
    if (net.rail?.active) seen.train++;
    if (now?.light === 'red' && now.inbound && now.toStopLine < 40) seen.red++;
    if (gap < 3 && traffic.ahead(net.road[place.road].ends[1].node)) seen.others++;
    if (practice.update(STEP, { exam, trip, hazards, net, place: now, speed: v })) break;
  }
  return { practice, seen, t, log: exam.log.map((e) => e.message), outcome: practice.outcome };
}

test('a red light is red again at every signal on both maps', () => {
  for (const [net, sc] of [[country, scenario('ALL')], [city, downtown]]) {
    for (let leg = 0; leg < net.route.length; leg++) {
      const road = net.route[leg];
      if (leg < sc.start.road + 1 || leg >= sc.end.road || road.ends[1]?.node.control !== 'signal') continue;
      const entry = mistake('red', 'Ran a red light', { net, scenario: sc, leg, s: road.length + 1 });
      const good = rehearse(entry);
      assert.ok(good.seen.red > 30, `${road.id}: red for ${good.seen.red} steps`);
      assert.notEqual(good.outcome, 'untried', road.id);
      assert.ok(good.t < 100, `${road.id} took ${good.t}`);
      const bad = rehearse(entry, { careful: false });
      assert.equal(bad.outcome, 'wrong', `${road.id}: ${bad.log}`);
    }
  }
});

test('stop signs: a full stop is right, rolling through is wrong', () => {
  let count = 0;
  for (let leg = scenario('ALL').start.road; leg < country.route.length; leg++) {
    const road = country.route[leg];
    if (road.ends[1]?.node.control !== 'stop') continue;
    count++;
    const entry = mistake('stop', 'Ran the stop sign', { leg, s: road.length });
    const good = rehearse(entry);
    assert.equal(good.outcome, 'right', `${road.id}: ${good.log}`);
    assert.equal(rehearse(entry, { careful: false }).outcome, 'wrong');
    const turn = rehearse(mistake('turn', 'Failed to yield right-of-way at 4-way stop', { leg, s: road.length }));
    assert.ok(turn.seen.others > 0, `${road.id}: nobody else at the 4-way stop`);
  }
  assert.ok(count > 1);
});

test('people, trucks, rain, deer and the train come back', () => {
  const all = scenario('ALL');
  const leg82 = legOf('us82');
  const truck = rehearse(mistake('tailgate', 'Tailgating commercial vehicle', { leg: leg82, s: 1000 }));
  assert.ok(truck.seen.truck > 60);
  assert.equal(truck.outcome, 'right', `${truck.log}`);
  const legRail = country.route.indexOf(country.rail.road);
  const rail = rehearse(mistake('rail', 'Failed to stop at the railroad crossing', { leg: legRail < all.start.road ? legRail + country.route.length : legRail, s: country.rail.line + 2 }));
  assert.ok(rail.seen.train > 0);
  assert.equal(rail.outcome, 'right', `${rail.log}`);
  let walks = 0;
  for (let leg = 0; leg < city.route.length - 1; leg++) {
    const entry = mistake('yield', 'Failed to yield to a pedestrian', { net: city, scenario: downtown, leg, s: city.route[leg].length });
    if (!practicePlan(entry)) continue;
    walks++;
    const r = rehearse(entry);
    assert.ok(r.seen.people > 0, `${city.route[leg].id}: nobody crossed`);
  }
  assert.ok(walks >= 6, `${walks} corners`);
});

test('weather and deer: wherever the examiner can charge for them, practice meets them', () => {
  // Drive each state once to learn where it rains and where deer cross
  const spots = { rain: [], deer: [] };
  for (const id of ['MS', 'AL', 'TN', 'GA']) {
    const sc = scenario(id);
    const entry = mistake('lane', 'x', { scenario: sc, leg: sc.start.road, s: sc.start.s });
    const plan = { ...practicePlan(entry), end: { leg: sc.end.road, s: sc.end.s } };
    const traffic = new Traffic(country, random(2));
    const hazards = new Hazards(country, traffic, random(3));
    hazards.reset({ road: country.route[sc.start.road].id, s: sc.start.s });
    const met = {};
    for (let leg = sc.start.road; leg <= plan.end.leg; leg++) {
      const road = country.route[leg % country.route.length];
      for (let s = leg === sc.start.road ? sc.start.s : 1; s < (leg === plan.end.leg ? plan.end.s : road.length); s += 0.4) {
        const pose = country.lanePose(road, s);
        const place = country.locate(pose.x, pose.z, { x: pose.dx, z: pose.dz });
        hazards.update(STEP, { ...pose, speed: 24, place });
        if (hazards.weather.raining && !met.rain) { met.rain = true; spots.rain.push([sc, leg, s + 60]); }
        if (hazards.crossing && !met[hazards.crossing.id]) { met[hazards.crossing.id] = true; spots.deer.push([sc, leg, hazards.crossing.s]); }
      }
    }
  }
  assert.ok(spots.rain.length >= 2 && spots.deer.length >= 2, JSON.stringify([spots.rain.length, spots.deer.length]));
  for (const [sc, leg, s] of spots.rain) {
    const r = rehearse(mistake('weather', 'Rain: headlights and wipers not on', { scenario: sc, leg, s }));
    assert.ok(r.seen.rain > 0, `${sc.id}: no rain`);
  }
  for (const [sc, leg, s] of spots.deer) {
    const r = rehearse(mistake('collision', 'Collision with a deer', { scenario: sc, leg, s }));
    assert.ok(r.seen.deer > 0, `${sc.id}: no deer at ${s}`);
  }
});

test('the drills start again at the step that went wrong, and end when it is done', () => {
  for (const [net, H, T, sc] of [[new LotNetwork(), LotHazards, LotTraffic, lotScenario()], [new DmvNetwork(), DmvHazards, DmvTraffic, dmvScenario()]]) {
    const traffic = new T(net, random(4));
    const hazards = new H(net, traffic, random(5));
    hazards.start?.(sc);
    const { length } = hazards.drills.steps;
    for (let step = 0; step < length; step++) {
      hazards.reset();
      const trip = new LotTrip(hazards, sc);
      const entry = { kind: 'stop', message: 'Rolled through a stop bar', shot: { net, scenario: sc, step } };
      const plan = practicePlan(entry);
      assert.deepEqual(plan, { step });
      const pose = hazards.rehearse(plan.step);
      const [x, n] = hazards.drills.steps[step].pose;
      assert.deepEqual([pose.x, -pose.z, hazards.drills.index], [x, n, step]);
      const practice = new Practice(entry, plan);
      const exam = new Exam();
      const run = () => practice.update(1, { exam, trip, hazards, net, place: null, speed: 0 });
      assert.equal(run(), false);
      hazards.drills.next();
      run();
      while (!run());
      assert.equal(practice.outcome, 'untried'); // no bar was reached
    }
  }
  assert.deepEqual(practicePlan({ kind: 'check', message: 'Skipped the safety check: horn' }), { check: true });
});
