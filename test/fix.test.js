// Story Mode: going back to a mistake, making it right, and going on from where the drive was.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { CityHazards, CityNetwork } from '../src/city.js';
import { DmvHazards, DmvNetwork, dmvScenario, DmvTraffic } from '../src/dmv.js';
import { Hazards } from '../src/hazards.js';
import { LotHazards, LotNetwork, lotScenario, LotTraffic, LotTrip } from '../src/lot.js';
import { RoadNetwork } from '../src/network.js';
import { Practice, practicePlan } from '../src/practice.js';
import { buildScenarios, cityScenario, Trip } from '../src/route.js';
import { Exam, unfixed, violations } from '../src/rules.js';
import { Traffic } from '../src/traffic.js';

const find = (exam, message) => violations(exam.log).find((e) => e.message.startsWith(message));

test('a mistake made right gives back what it took, once', () => {
  const exam = new Exam();
  exam.time = 10;
  exam.deduct('stop', 5, 'Ran a stop sign');
  exam.deduct('lane', 2, 'Drove off the lane');
  const entry = find(exam, 'Ran');
  assert.equal(exam.score, 93);
  assert.equal(exam.makeRight(entry), 5);
  assert.deepEqual([exam.score, exam.failed, unfixed(exam.log).length, violations(exam.log).length], [98, false, 1, 2]);
  assert.equal(exam.makeRight(entry), 0);
  assert.equal(exam.score, 98);
});

test('a stretch of speeding comes back whole, and what the bonus covered goes back to the bonus', () => {
  const exam = new Exam();
  exam.ready();
  for (let t = 1; t <= 7; t++) { exam.time = t; exam.deduct('speeding', 1, `Speeding, ${60 + t} in a 55 mph zone`); }
  assert.deepEqual([exam.score, exam.bonus], [98, 0]);
  assert.equal(exam.makeRight(find(exam, 'Speeding')), 2);
  assert.deepEqual([exam.score, exam.bonus], [100, 5]);
  exam.time = 8;
  exam.deduct('speeding', 1, 'Speeding, 66 in a 55 mph zone'); // right after it: a new mistake
  assert.deepEqual(violations(exam.log).map((e) => [e.points, !!e.fixed]), [[7, true], [1, false]]);
});

test('a failed drive goes on once enough is made right, and after a crash only when that was', () => {
  const low = new Exam();
  for (const t of [1, 2, 3, 4]) { low.time = t * 10; low.deduct('red', 10, `Ran a red light ${t}`); }
  assert.deepEqual([low.score, low.failed, low.log.length], [60, true, 4]);
  low.makeRight(find(low, 'Ran a red light 2'));
  assert.deepEqual([low.score, low.failed], [70, false]);
  const crash = new Exam();
  crash.deduct('look', 2, 'Failed to check blind spot');
  crash.collision();
  crash.makeRight(find(crash, 'Failed'));
  assert.equal(crash.failed, true);
  crash.makeRight(find(crash, 'Collision'));
  assert.deepEqual([crash.score, crash.failed], [100, false]);
});

const country = new RoadNetwork();
const city = new CityNetwork();
const states = buildScenarios(country);

test('there is a way back to every mistake on every road', () => {
  const kinds = ['stop', 'red', 'redturn', 'block', 'turn', 'arrow', 'yield', 'rail', 'paddle', 'tailgate', 'pass', 'weather', 'collision', 'look', 'signal', 'lane', 'speeding', 'school', 'curve', 'cone', 'dark', 'dim', 'beams', 'wrongway'];
  let plain = 0;
  for (const scenario of [...states, cityScenario(city)]) {
    const net = scenario.park ? city : country;
    for (let leg = scenario.start.road; leg <= scenario.end.road; leg++) {
      const road = net.route[leg % net.route.length];
      const driven = (s) => (leg > scenario.start.road || s > scenario.start.s) && (leg < scenario.end.road || s < scenario.end.s);
      for (const s of [10, road.length / 2, road.length - 5].filter(driven)) for (const kind of kinds) {
        const entry = { kind, message: 'x', shot: { net, scenario, step: null, lately: 200, leg, s } };
        const plan = practicePlan(entry, true);
        assert.ok(plan?.start && plan.end, `${kind} on ${road.id}`);
        assert.equal(practicePlan(entry) === null, !!plan.plain);
        if (!plan.plain) continue;
        plain++;
        // Past the place without the same mistake is right; with it, wrong
        for (const wrong of [false, true]) {
          const practice = new Practice(entry, plan);
          const exam = new Exam();
          const run = (trip) => practice.update(1, { exam, trip: { finished: false, ...trip }, hazards: { weather: {} }, net, place: null, speed: 5 });
          assert.equal(run(plan.start), false);
          if (wrong) exam.deduct(kind, 5, 'x');
          run(plan.end);
          while (!run(plan.end));
          assert.equal(practice.outcome, wrong ? 'wrong' : 'right', `${kind} on ${road.id}`);
        }
      }
    }
  }
  assert.ok(plain > 0);
});

test('the drills go on at the step under way, with what was done before', () => {
  for (const [net, H, T, scenario] of [[new LotNetwork(), LotHazards, LotTraffic, lotScenario()], [new DmvNetwork(), DmvHazards, DmvTraffic, dmvScenario()]]) {
    const hazards = new H(net, new T(net));
    const trip = new LotTrip(hazards, scenario);
    hazards.reset();
    if (hazards.check) { hazards.check.skip(); while (hazards.check.active) hazards.check.advance(); }
    hazards.drills.finish('Stopped 4 in from the bar');
    hazards.drills.begin(5);
    const before = JSON.stringify([trip.results, hazards.drills.index, hazards.drills.stops]);
    const memory = hazards.keep();
    hazards.reset();
    hazards.rehearse(1);
    hazards.drills.finish('Something else', 'Missed');
    hazards.reset();
    const pose = hazards.restore(memory);
    assert.equal(JSON.stringify([trip.results, hazards.drills.index, hazards.drills.stops]), before);
    assert.deepEqual([pose.x, -pose.z], hazards.drills.steps[5].pose.slice(0, 2));
    // Over: nowhere to go, but the results are back
    hazards.drills.index = hazards.drills.steps.length;
    const over = hazards.keep();
    hazards.reset();
    assert.equal(hazards.restore(over), null);
    assert.equal(hazards.done, true);
  }
});

test('a drill missed, or a step of the check skipped, counts as done once made right', () => {
  const net = new LotNetwork();
  const lot = new LotHazards(net, new LotTraffic(net));
  lot.drills.finish('Crossed the stop bar', 'Missed');
  lot.drills.missed = true;
  lot.drills.next();
  const memory = lot.keep();
  lot.reset();
  lot.rehearse(0);
  lot.drills.finish('Stopped 9 in from the bar');
  lot.mend(memory, { kind: 'bar', shot: { step: 0 } });
  lot.reset();
  lot.restore(memory);
  assert.deepEqual([lot.drills.index, lot.drills.results[0].note, lot.drills.results[0].state], [1, 'Stopped 9 in from the bar', 'Done']);
  const dmv = new DmvNetwork();
  const road = new DmvHazards(dmv, new DmvTraffic(dmv));
  const name = road.check.skip();
  const kept = road.keep();
  road.reset();
  road.mend(kept, { kind: 'check', message: `Skipped the safety check: ${name.toLowerCase()}` });
  road.restore(kept);
  while (road.check.active) road.check.advance();
  assert.deepEqual([road.check.results[0].state, road.check.clean], ['Done', false]);
});

test('in the middle of the safety check, it goes on at the same step', () => {
  const net = new DmvNetwork();
  const hazards = new DmvHazards(net, new DmvTraffic(net));
  hazards.check.skip();
  hazards.check.advance();
  const memory = hazards.keep();
  hazards.reset();
  assert.equal(hazards.check.index, 0);
  hazards.restore(memory);
  assert.deepEqual([hazards.check.index, hazards.check.skipped.size, hazards.check.clean], [2, 1, false]);
});

test('on the road, what has happened does not happen again', () => {
  const hazards = new Hazards(country, new Traffic(country));
  hazards.deerDone.add('zone');
  hazards.met.add('truck');
  hazards.trainDone = true;
  hazards.weather.wet = 0.7;
  const memory = hazards.keep();
  hazards.reset({ road: 'us82', s: 100 });
  assert.equal(hazards.met.has('truck'), false);
  hazards.restore(memory);
  assert.deepEqual([hazards.deerDone.has('zone'), hazards.met.has('truck'), hazards.trainDone, hazards.weather.wet], [true, true, true, 0.7]);
  const downtown = new CityHazards(city, new Traffic(city));
  downtown.park.tries = 2;
  const tries = downtown.keep();
  downtown.reset();
  downtown.restore(tries);
  assert.equal(downtown.park.tries, 2);
  const trip = new Trip(country, states[0]);
  assert.ok(trip.resetPose(trip.startPose.x, trip.startPose.z));
});

test('the score is a button with a name', () => {
  const html = readFileSync(new URL('../index.html', import.meta.url), 'utf8');
  assert.match(html, /<button type="button" id="mistakes"[^>]*hidden><span id="mistakes-name">/);
});
