// Drives the real car physics around the real road network, with no browser.
import test from 'node:test';
import assert from 'node:assert/strict';
import { Vehicle, TurnSignals, Glance, STEP } from '../src/physics.js';
import { Exam, turnDirection } from '../src/rules.js';

function straightLine(targetMph) {
  const car = new Vehicle();
  let t = 0;
  while (car.mph < targetMph && t < 60) { car.step({ gas: 1, brake: 0, steer: 0 }); t += STEP; }
  return { car, t };
}

test('acceleration is that of an ordinary sedan', () => {
  const { t } = straightLine(60);
  assert.ok(t > 7 && t < 12, `0-60 in ${t.toFixed(1)} s`);
});

test('braking from 45 mph takes a realistic distance and ends at a true zero', () => {
  const { car } = straightLine(45);
  const x0 = car.body.position.x;
  let dive = 0;
  for (let i = 0; i < 60 * 6; i++) {
    car.step({ gas: 0, brake: 1, steer: 0 });
    dive = Math.min(dive, car.body.quaternion.z);
  }
  const feet = (car.body.position.x - x0) * 3.28084;
  assert.ok(feet > 85 && feet < 125, `${feet.toFixed(0)} ft`);
  assert.ok(car.mph < 0.05, `still at ${car.mph} mph`);
  assert.ok(dive < -0.002, 'nose dives under braking');
  assert.equal(car.reversing, false, 'holding the brake must not select reverse');
});

test('a fresh brake press at a standstill reverses; gas drives off again', () => {
  const car = new Vehicle();
  const run = (input, s) => { for (let i = 0; i < s * 60; i++) car.step({ gas: 0, brake: 0, steer: 0, ...input }); };
  run({}, 0.5);
  run({ brake: 1 }, 2);
  assert.ok(car.speed < -1);
  run({}, 5);
  run({ gas: 1 }, 3);
  assert.ok(car.speed > 1);
});

test('steering right turns the car right, and full lock at speed stays upright', () => {
  const { car } = straightLine(45);
  for (let i = 0; i < 90; i++) car.step({ gas: 0, brake: 0, steer: 1 });
  assert.ok(car.forward.z > 0.2, 'heading swings towards +z');
  assert.ok(Math.abs(car.body.quaternion.x) < 0.1, 'no rollover');
});

test('turn directions', () => {
  const north = { x: 0, z: -1 }, east = { x: 1, z: 0 };
  assert.equal(turnDirection(north, east), 'right');
  assert.equal(turnDirection(east, north), 'left');
  assert.equal(turnDirection(north, north), 'straight');
});

test('the wrong blinker does not count', () => {
  const exam = new Exam();
  const road = (arm, inbound, heading, toStopLine) => ({ type: 'road', arm, inbound, heading, toStopLine, control: 'stop' });
  const north = { x: 0, z: -1 };
  const step = (place, mph) => exam.update(STEP, { mph, limit: 45, signal: 'left', place });
  step(road('a', true, north, 8), 0);
  step(road('a', true, north, 1), 5);
  step({ type: 'node' }, 5);
  step(road('b', false, { x: 1, z: 0 }, 500), 10);
  assert.deepEqual(exam.log.map((e) => e.message), ['Turned right without signaling']);
});

test('speeding costs 2 per second, only above 5 over, and fails the exam below 70', () => {
  const exam = new Exam();
  const cruise = (mph, s) => { for (let i = 0; i < Math.round(s * 60); i++) exam.update(STEP, { mph, limit: 45, signal: null, place: { type: 'node' } }); };
  cruise(50, 10);
  assert.equal(exam.score, 100);
  cruise(55, 3.05);
  assert.equal(exam.score, 94);
  cruise(55, 12);
  assert.equal(exam.score, 70);
  assert.equal(exam.failed, false);
  cruise(55, 1);
  assert.equal(exam.score, 68);
  assert.equal(exam.failed, true);
});

/** Feed the examiner one signal approach: up to the line, through, and out on another arm. */
function light({ light, leftLight = light, lane = 1, stop, signal = null, exit }) {
  const exam = new Exam();
  const north = { x: 0, z: -1 };
  const base = { type: 'road', arm: 'a', road: 'a', dir: 1, inbound: true, heading: north, control: 'signal', light, leftLight, lane, rightmost: lane === 1 };
  const step = (place, mph) => exam.update(STEP, { mph, limit: 45, signal, place });
  step({ ...base, toStopLine: 8 }, stop ? 0 : 20);
  step({ ...base, toStopLine: 1 }, 10);
  step({ type: 'node' }, 10);
  step({ type: 'road', arm: 'b', road: 'b', dir: 1, inbound: false, heading: exit, lane: 1 }, 20);
  return exam.log.map((e) => `${e.points} ${e.message}`);
}

test('traffic lights', () => {
  const ahead = { x: 0, z: -1 }, right = { x: 1, z: 0 }, left = { x: -1, z: 0 };
  const ran = ['25 Ran a red light. Critical error'];
  assert.deepEqual(light({ light: 'green', exit: ahead }), []);
  assert.deepEqual(light({ light: 'yellow', exit: ahead }), []);
  assert.deepEqual(light({ light: 'red', exit: ahead }), ran);
  assert.deepEqual(light({ light: 'red', stop: true, exit: ahead }), ran);
  assert.deepEqual(light({ light: 'red', stop: true, signal: 'right', exit: right }), [], 'right on red after a stop');
  assert.deepEqual(light({ light: 'red', signal: 'right', exit: right }), ['15 Rolled a right turn on red without stopping']);
  assert.deepEqual(light({ light: 'red', stop: true, signal: 'right', exit: ahead }), ran);
  assert.deepEqual(light({ light: 'green', lane: -1, signal: 'left', exit: left }), [], 'green arrow');
  assert.deepEqual(light({ light: 'green', leftLight: 'red', lane: 0, signal: 'left', exit: left }), ['25 Turned left on a red arrow. Critical error']);
});

test('lane changes need the matching blinker, and brushing the line is not a change', () => {
  const change = (signal, seconds = 1, { look = 'left', ago = 0 } = {}) => {
    const exam = new Exam();
    const run = (lane, s, sig, side = null) => { for (let i = 0; i < s * 60; i++) exam.update(STEP, { mph: 45, limit: 45, signal: sig, look: side, place: { type: 'road', road: 'a', dir: 1, arm: 'a', inbound: false, lane } }); };
    run(1, 1, signal, look);
    run(1, ago, signal);
    run(0, seconds, signal);
    return exam.log.map((e) => e.message);
  };
  assert.deepEqual(change('left'), []);
  assert.deepEqual(change('right'), ['Failed to signal lane change']);
  assert.deepEqual(change(null), ['Failed to signal lane change']);
  assert.deepEqual(change(null, 0.2), []);
  const blind = ['Failed to check blind spot'];
  assert.deepEqual(change('left', 1, { look: null }), blind);
  assert.deepEqual(change('left', 1, { look: 'right' }), blind, 'the wrong shoulder');
  assert.deepEqual(change('left', 1, { ago: 2.5 }), []);
  assert.deepEqual(change('left', 1, { ago: 3.5 }), blind, 'too long ago');
});

test('a glance swings the view 45 degrees and is over in 0.8 seconds', () => {
  const g = new Glance();
  g.start('left');
  let widest = 0, t = 0;
  while (g.side) { g.update(STEP); t += STEP; widest = Math.max(widest, g.angle); }
  assert.ok(Math.abs(widest - Math.PI / 4) < 1e-6 && Math.abs(t - 0.8) < 0.03, `${widest} for ${t} s`);
  g.start('right');
  for (let i = 0; i < 24; i++) g.update(STEP);
  assert.ok(g.angle < -0.7);
});

test('passing a log truck allows 10 over for 5 seconds, with the left blinker on', () => {
  const lost = (mph, seconds, { signal = 'left', line = 'passing', truck = { id: 1, gap: 20, length: 12 } } = {}) => {
    const exam = new Exam();
    const place = { type: 'road', road: 'a', dir: 1, arm: 'a', inbound: false, lane: null, lateral: 1.85, roadway: { left: -4.8, right: 4.8, line } };
    for (let i = 0; i < seconds * 60; i++) exam.update(STEP, { mph, limit: 55, signal, place, truck });
    return exam.log.filter((e) => e.kind === 'speeding').length;
  };
  assert.equal(lost(64.9, 5.5), 0);
  assert.equal(lost(64.9, 8.1), 3, 'then every second counts');
  assert.equal(lost(66, 2.1), 2, 'more than 10 over');
  assert.equal(lost(64.9, 2.1, { signal: null }), 2);
  assert.equal(lost(64.9, 2.1, { line: 'yellow' }), 2);
  assert.equal(lost(64.9, 2.1, { truck: null }), 2);
});

test('the stalk cancels after a turn and after a lane change', () => {
  const s = new TurnSignals();
  s.toggle('right');
  for (let i = 0; i < 90; i++) s.update(STEP, (i / 90) * 1.5, 1);
  assert.equal(s.side, 'right', 'held while still steering');
  s.update(STEP, 1.5, 0);
  assert.equal(s.side, null);
  s.toggle('left');
  s.laneChanged('left');
  for (let i = 0; i < 60; i++) s.update(STEP, 0, 0);
  assert.equal(s.side, null);
});

test('any collision costs 50 and ends the exam', () => {
  const exam = new Exam();
  exam.collision();
  assert.equal(exam.score, 50);
  assert.equal(exam.failed, true);
  exam.collision();
  assert.equal(exam.log.length, 1);
});

test('the scorecard tally counts what was tested', () => {
  const exam = new Exam();
  const north = { x: 0, z: -1 };
  const run = (arm, mph, signal, exit) => {
    const base = { type: 'road', arm, inbound: true, heading: north, control: 'stop' };
    const step = (place, v) => exam.update(STEP, { mph: v, limit: 45, signal, place, where: 'Alabama' });
    step({ ...base, toStopLine: 8 }, mph);
    step({ ...base, toStopLine: 1 }, 10);
    step({ type: 'node' }, 10);
    step({ type: 'road', arm: `${arm}-out`, inbound: false, heading: exit }, 20);
  };
  run('a', 0, null, north);
  run('b', 9, 'right', { x: 1, z: 0 });
  assert.deepEqual(exam.tally.stops, { done: 2, right: 1 });
  assert.deepEqual(exam.tally.turns, { done: 1, right: 1 });
  assert.equal(exam.log[0].where, 'Alabama');
});

test('traffic boxes are solid: driving into a stopped car registers', () => {
  const { car } = straightLine(20);
  let hit = null;
  car.onCollision = ({ id }) => { hit = id; };
  const { x, z } = car.body.position;
  for (let i = 0; i < 180 && hit === null; i++) {
    car.syncTraffic([{ id: 7, x: x + 15, y: 0, z, heading: 0, v: 0, length: 4.5, width: 1.8 }]);
    car.step({ gas: 1, brake: 0, steer: 0 });
  }
  assert.equal(hit, 7);
});

test('scenery is solid and stops the car', () => {
  const { car } = straightLine(30);
  const { x, z } = car.body.position;
  car.setSolids([{ x: x + 20, z, hx: 0.3, hz: 0.3, what: 'a tree' }]);
  let hit = null;
  car.onCollision = ({ what }) => { hit ??= what; };
  for (let i = 0; i < 180; i++) car.step({ gas: hit ? 0 : 1, brake: hit ? 1 : 0, steer: 0 });
  assert.equal(hit, 'a tree');
  assert.ok(car.body.position.x < x + 19, 'did not pass through');
});

/** Hold a lateral position for some seconds and list what it cost. */
function hold(place, seconds, exam = new Exam(), mph = 40) {
  for (let i = 0; i < seconds * 60; i++) exam.update(STEP, { mph, limit: 45, signal: null, place });
  return exam.log.map((e) => `${e.points} ${e.message}`);
}
const rural = (lateral) => ({ type: 'road', road: 'a', dir: 1, arm: 'a', inbound: false, lane: null, lateral, roadway: { left: 0, right: 4.8, line: 'yellow' } });

test('lane departure', () => {
  const yellow = '5 Crossed the double yellow line';
  const shoulder = '5 Drifted off the paved shoulder';
  assert.deepEqual(hold(rural(1.85), 5), [], 'centred');
  assert.deepEqual(hold(rural(0.75), 5), [], 'wheels on the paint');
  assert.deepEqual(hold(rural(3.9), 5), [], 'on the paved shoulder');
  assert.deepEqual(hold(rural(0.3), 0.1), [], 'a brief touch');
  assert.deepEqual(hold(rural(0.3), 1), [yellow]);
  assert.deepEqual(hold(rural(4.5), 1), [shoulder]);
  assert.deepEqual(hold(rural(-1.85), 9), [yellow, yellow, yellow], 'staying on the wrong side keeps costing');
  assert.deepEqual(hold(rural(-1.85), 9, undefined, 0), [], 'not while parked');
  assert.deepEqual(hold(null, 1), ['5 Drove off the pavement']);
  assert.deepEqual(hold({ type: 'node', paved: false }, 1), ['5 Drove off the pavement']);
  const weave = new Exam();
  hold(rural(0.3), 0.5, weave);
  hold(rural(1.85), 0.5, weave); // back only for a moment: still the same departure
  hold(rural(0.3), 0.5, weave);
  assert.equal(weave.log.length, 1);
  hold(rural(1.85), 1.5, weave);
  hold(rural(0.3), 0.5, weave);
  assert.equal(weave.log.length, 2);
});

test('speeding costs double in a work zone', () => {
  assert.deepEqual(hold({ ...rural(1.85), work: true }, 2.05, new Exam(), 52), Array(2).fill('4 Speeding in a work zone, 52 in a 45 zone'));
});

test('a run of cones is one mistake', () => {
  const exam = new Exam();
  for (let i = 0; i < 360; i++) exam.update(STEP, { mph: 10, limit: 35, place: rural(1.85), cone: i % 30 === 0 && i < 100 });
  assert.deepEqual(exam.log.map((e) => e.message), ['Hit a traffic cone']);
});

test('rain lengthens braking by about half', () => {
  const stop = (grip) => {
    const { car } = straightLine(45);
    car.setGrip(grip);
    const x = car.body.position.x;
    while (car.mph > 0.1) car.step({ gas: 0, brake: 1, steer: 0 });
    return car.body.position.x - x;
  };
  const ratio = stop(0.65) / stop(1);
  assert.ok(ratio > 1.35 && ratio < 1.6, `${ratio}`);
});
