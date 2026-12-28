// Coaching tips: a moment to put a mistake right before the examiner charges it.
import test from 'node:test';
import assert from 'node:assert/strict';
import { Coach } from '../src/coach.js';
import { feedback } from '../src/feedback.js';
import { Exam } from '../src/rules.js';
import { MPH, STEP, Vehicle } from '../src/physics.js';

const rural = { type: 'road', road: 'a', zone: 'a:0', dir: 1, arm: 'a', inbound: false, lane: null, lateral: 1.85, roadway: { left: 0, right: 4.8, line: 'yellow' } };
/** An exam in Practice Mode (or not) and a way to drive it for some seconds. */
function student(coaching = true) {
  const exam = new Exam();
  const tips = [];
  exam.coaching = coaching;
  exam.onTip = (tip) => tips.push(tip.text);
  exam.restart();
  const go = (seconds, state) => { for (let i = 0; i < Math.round(seconds * 60); i++) exam.update(STEP, { mph: 45, limit: 45, signal: null, place: rural, ...state }); };
  return { exam, tips, go, lost: () => exam.log.map((e) => e.points), kinds: () => exam.log.map((e) => e.kind) };
}

test('one tip at a time, and a held-back one gets its full time later', () => {
  const coach = new Coach(true);
  const tip = (text, seconds) => ({ text, seconds, keys: [], tone: 'do' });
  const run = (s, ...ids) => { let held = []; for (let t = 0; t < s; t += STEP) { held = ids.map((id) => coach.need(id, tip(id, 2))); coach.update(STEP); } return held; };
  run(1, 'a', 'b');
  assert.equal(coach.tip.id, 'a');
  assert.deepEqual(run(1.5, 'a', 'b'), [false, true]);
  assert.equal(coach.tip.id, 'b');
  assert.ok(coach.tip.left > 1.5);
  run(0.1);
  assert.deepEqual([coach.tip, coach.followed, coach.missed], [null, 1, 1]);
  assert.equal(coach.need('b', tip('b', 2)), false, 'each gets one tip');
});

test('a problem over in a blink shows no tip and uses none up', () => {
  const { exam, tips, go } = student();
  go(0.1, { mph: 52 });
  go(1);
  assert.deepEqual([tips.length, exam.coach.used.size], [0, 0]);
});

test('speeding: 2 seconds to ease off, once per zone, then a point a second', () => {
  const { exam, tips, go, lost } = student();
  go(1.5, { mph: 55 });
  go(1);
  assert.deepEqual([tips, lost(), exam.coach.followed], [['Ease off throttle. Limit 45 MPH'], [], 1]);
  go(3.05, { mph: 55 });
  assert.deepEqual([tips.length, lost()], [1, [1, 1, 1]], 'no second grace here');
  const slow = student();
  slow.go(2.2, { mph: 55 });
  assert.deepEqual(slow.lost(), []);
  slow.go(0.2, { mph: 55 });
  assert.deepEqual([slow.lost(), slow.exam.coach.missed], [[1], 1]);
  slow.go(2.3, { mph: 55, place: { ...rural, zone: 'a:1' } });
  assert.equal(slow.tips.length, 2, 'a new zone has its own tip');
});

test('drifting: 2 seconds to center, once per road', () => {
  const over = { place: { ...rural, lateral: 0.3 } };
  const { tips, go, lost } = student();
  go(1.5, over);
  go(2);
  assert.deepEqual([tips, lost()], [['Center in lane'], []]);
  go(0.5, over);
  assert.deepEqual([tips.length, lost()], [1, [2]]);
  const late = student();
  late.go(2.2, over);
  assert.deepEqual(late.lost(), []);
  late.go(0.4, over);
  assert.deepEqual(late.lost(), [2]);
});

test('rain with only the wipers on still asks for the headlights', () => {
  const s = student();
  s.go(3, { rain: true, mph: 30, wipers: true });
  assert.deepEqual([s.tips, s.lost()], [['Wipers on? Headlights too'], []]);
  s.go(3, { rain: true, mph: 30, wipers: true });
  assert.deepEqual(s.exam.log.map((e) => e.message), ['Rain: headlights not on']);
  assert.match(feedback('Rain: headlights not on').what, /wipers were on/);
  const dry = student();
  dry.go(8, { mph: 30, wipers: true });
  assert.deepEqual([dry.tips, dry.lost()], [[], []]);
});

test('rain: 4 seconds for the lights, and an urgent warning stops the clock', () => {
  const wet = { rain: true, mph: 30 };
  const quick = student();
  quick.go(3, wet);
  quick.go(3, { ...wet, headlights: true });
  assert.deepEqual([quick.tips, quick.lost(), quick.exam.coach.followed], [['Turn on headlights & wipers'], [], 1]);
  const late = student();
  late.go(2, wet);
  late.go(5, { ...wet, alarm: true });
  assert.deepEqual(late.lost(), []);
  late.go(2.5, wet);
  assert.deepEqual([late.lost(), late.exam.coach.missed], [[5], 1]);
});

test('tailgating: 4 seconds to drop back', () => {
  const close = { truck: { id: 1, gap: 25, length: 12, between: false } };
  const { tips, go, lost } = student();
  go(4.1, close);
  assert.deepEqual([tips, lost()], [['Increase following distance'], []]);
  go(1, close);
  assert.deepEqual(lost(), [5]);
});

test('behind a log truck that is stopping, slowing down costs nothing', () => {
  // [seconds, mph, gap in seconds] read off a real drive that was charged 5 points
  const real = [[0, 47, 3.6], [1.5, 46, 3.4], [2.2, 45, 3.0], [3, 42, 2.6], [3.7, 41, 2.3], [4.5, 39, 1.6], [5.2, 28, 2.0], [6, 15, 2.4]];
  const run = (points, slowing, coaching) => {
    const s = student(coaching);
    for (let i = 1; i < points.length; i++) {
      const [[t0, v0, g0], [t1, v1, g1]] = [points[i - 1], points[i]];
      for (let t = t0; t < t1; t += STEP) {
        const k = (t - t0) / (t1 - t0);
        const mph = v0 + (v1 - v0) * k;
        s.go(STEP, { mph, truck: { id: 1, gap: (g0 + (g1 - g0) * k) * mph / MPH, length: 12, between: false, slowing } });
      }
    }
    return s.lost();
  };
  for (const coaching of [true, false]) assert.deepEqual(run(real, true, coaching), []);
  const steady = [[0, 45, 1.5], [9, 45, 1.5]];
  assert.deepEqual(run(steady, true, false), [5], 'not slowing down for it');
  assert.deepEqual(run(steady, false, false), [5]);
  assert.deepEqual(run([[0, 50, 1], [6, 36, 1]], false, false), [5], 'the truck keeps its speed');
  assert.deepEqual(run([[0, 47, 2.5], [1, 47, 2.4], [3, 35, 2], [4.5, 35, 2]], true, true), [], 'a moment more after braking');
  assert.deepEqual(run([[0, 47, 2.5], [1, 47, 2.4], [3, 35, 2], [7.5, 35, 2]], true, true), [5], 'then it counts again');
});

test('no gas at all counts as slowing down, from 25 to 55 mph', () => {
  for (const mph of [25, 35, 45, 55]) {
    const car = new Vehicle(() => 0);
    car.reset(0, 0, 1, 0);
    car.body.velocity.set(mph / MPH, 0, 0);
    const s = student(false);
    for (let t = 0; t < 5; t += STEP) {
      car.step({ gas: 0, brake: 0, steer: 0 });
      s.go(STEP, { mph: car.speed * MPH, limit: 55, truck: { id: 1, gap: (car.speed * 2), length: 12, between: false, slowing: true } });
    }
    assert.deepEqual(s.lost(), [], `${mph} mph`);
  }
});

test('a slower zone or curve ahead: the tip comes 4 seconds early, 50 m at least', () => {
  const near = (dist, mph) => { const s = student(); s.go(1, { mph, limit: 65, place: { ...rural, nextLimit: { zone: 'a:1', mph: 35, dist } } }); return s.tips; };
  assert.deepEqual(near(100, 60), ['Slow down to 35 MPH']);
  assert.deepEqual(near(120, 60), []);
  assert.deepEqual(near(49, 41), ['Slow down to 35 MPH']);
  assert.deepEqual(near(49, 40), [], 'within the tolerance');
  const bend = { from: 100, mph: 35 };
  const s = student();
  s.go(3, { place: { ...rural, nextCurve: { bend, dist: 40 } } });
  s.go(1, { place: { ...rural, curve: bend } });
  assert.deepEqual([s.tips, s.lost()], [['Slow down to 35 MPH for the curve'], []]);
  s.go(1, { place: { ...rural, curve: bend } });
  assert.deepEqual(s.lost(), [2]);
});

test('before a lane change the tip asks for what is still missing', () => {
  const plan = { id: 'a:merge', side: 'left', look: true, before: 'merging', dist: 30 };
  const s = student();
  s.go(1, { plan });
  assert.equal(s.exam.coach.tip.text, 'Signal & check blind spot before merging');
  assert.deepEqual(s.exam.coach.tip.keys, ['Q', 'Z']);
  s.go(0.5, { plan, signal: 'left' });
  assert.equal(s.exam.coach.tip.text, 'Check left blind spot before merging');
  s.go(0.1, { plan, signal: 'left', look: 'left' });
  assert.deepEqual([s.exam.coach.tip, s.exam.coach.followed], [null, 1]);
  const ignored = student();
  ignored.go(1, { plan });
  ignored.go(1);
  assert.deepEqual([ignored.exam.coach.followed, ignored.exam.coach.missed], [0, 1], 'driving past it is not following it');
});

test('a signal tip that ran out counts as missed only if the move is made without it', () => {
  const plan = { id: 'a:merge', side: 'left', look: true, before: 'merging', dist: 0 };
  const result = (last) => { const s = student(); s.go(5, { plan }); assert.equal(s.exam.coach.tip, null); s.go(0.5, last); s.go(1); return [s.exam.coach.followed, s.exam.coach.missed]; };
  assert.deepEqual(result({ plan, signal: 'left', look: 'left' }), [0, 0]);
  assert.deepEqual(result({}), [0, 1]);
});

test('Exam Mode gives no tips, and hard safety failures never wait', () => {
  const off = student(false);
  off.go(1.05, { mph: 55 });
  off.go(1, { place: { ...rural, lateral: 0.3 } });
  assert.deepEqual([off.tips, off.lost()], [[], [1, 2]]);
  const { exam, tips, go, kinds } = student();
  const line = { type: 'road', road: 'a', zone: 'a:0', arm: 'a', inbound: true, heading: { x: 0, z: -1 } };
  for (const [control, light] of [['stop', null], ['signal', 'red']]) {
    go(0.02, { place: { ...line, control, light, toStopLine: 8 } });
    go(0.02, { place: { ...line, control, light, toStopLine: 1 } });
    go(0.02, { place: { type: 'node', dx: 0, dz: -9, heading: { x: 0, z: -1 } } });
    go(0.02, { place: { ...line, arm: 'b', inbound: false } });
  }
  go(0.02, { crosswalk: { yielded: false } });
  go(0.02, { place: { ...rural, rail: { toLine: 5, active: true } } });
  go(0.02, { place: { ...rural, rail: { toLine: 0, active: true } } });
  assert.deepEqual(kinds(), ['stop', 'red', 'yield', 'rail']);
  assert.equal(exam.failed, true);
  assert.deepEqual(tips, []);
});

test('a lane change without a look can still be made up for, unless a tip already asked in vain', () => {
  const lane = (n) => ({ place: { ...rural, lane: n }, signal: 'left' });
  const change = (coaching = true) => { const s = student(coaching); s.go(2, lane(1)); s.go(1, lane(0)); return s; };
  const saved = change();
  assert.equal(saved.exam.coach.tip.text, 'Check your left blind spot now');
  assert.deepEqual(saved.exam.coach.tip.keys, ['Z']);
  saved.go(1, { ...lane(0), look: 'right' });
  assert.ok(saved.exam.coach.tip, 'the wrong shoulder');
  saved.go(0.1, { ...lane(0), look: 'left' });
  saved.go(6, lane(0));
  assert.deepEqual([saved.lost(), saved.exam.coach.followed, saved.exam.tally.looks], [[], 1, { done: 1, right: 1 }]);
  const ignored = change();
  ignored.go(3, lane(0));
  assert.deepEqual(ignored.lost(), []);
  ignored.go(2, lane(0));
  assert.deepEqual([ignored.lost(), ignored.kinds()], [[2], ['look']]);
  assert.deepEqual(change(false).lost(), [2], 'Exam Mode charges it at once');
  const warned = student();
  warned.go(6, { ...lane(1), plan: { id: 'a:merge', side: 'left', look: true, before: 'merging', dist: 30 } });
  warned.go(1, lane(0));
  assert.deepEqual(warned.lost(), [2]);
});

test('a look made when the tip appears still counts when the lane change comes', () => {
  const s = student();
  const plan = { id: 'a:merge', side: 'left', look: true, before: 'merging', dist: 30 };
  const lane = (n) => ({ place: { ...rural, lane: n }, signal: 'left' });
  s.go(2, { ...lane(1), plan });
  s.go(0.2, { ...lane(1), plan, look: 'left' });
  s.go(4.5, { ...lane(1), plan });
  s.go(2, lane(0));
  assert.deepEqual(s.lost(), []);
});
