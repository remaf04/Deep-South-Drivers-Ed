// The reverse camera's guide lines: they must show where the car really goes.
import test from 'node:test';
import assert from 'node:assert/strict';
import { CAR, STEP, Vehicle } from '../src/physics.js';
import { backPath, FOOT, LINES, onScreen } from '../src/rearview.js';
import { Exam } from '../src/rules.js';
import { speakable } from '../src/voice.js';

test('the car follows its guide lines, straight and at any lock', () => {
  for (const steer of [0, 0.3, -0.6, 1, -1]) {
    const car = new Vehicle(() => 0);
    car.reset(0, 0, 1, 0);
    const step = () => car.step({ gas: 0.3, brake: 0, steer, gear: 'R', lever: true });
    for (let i = 0; i < 60 * 8 && !(car.speed < -0.6); i++) step(); // up to a creep, wheels turned
    assert.ok(car.reversing && car.speed < -0.5);
    const start = { x: car.body.position.x, z: car.body.position.z, f: { ...car.forward }, angle: car.steerAngle };
    let s = 0;
    while (s < 2.5) { step(); s -= car.speed * STEP; }
    const f = car.forward;
    // The bumper's corners now, as seen from where the car was
    for (const side of [-1, 1]) {
      const x = car.body.position.x - f.x * CAR.front - f.z * side * CAR.half - start.x;
      const z = car.body.position.z - f.z * CAR.front + f.x * side * CAR.half - start.z;
      const real = { x: x * start.f.x + z * start.f.z, z: -x * start.f.z + z * start.f.x };
      const line = backPath(start.angle, side, s);
      const off = Math.hypot(real.x - line.x, real.z - line.z);
      assert.ok(off < 0.25, `steer ${steer}, side ${side}: ${off.toFixed(2)} m off`);
    }
  }
});

test('the lines are 1.5, 3 and 10 feet behind the bumper, and all in the picture', () => {
  assert.deepEqual(LINES.map((l) => +(l.at / FOOT).toFixed(2)), [1.5, 3, 10]);
  let below = 1;
  for (const { at } of LINES) {
    const [left, right] = [-1, 1].map((side) => onScreen(backPath(0, side, at)));
    assert.ok(left.u > 0.02 && left.u < 0.5 && Math.abs(left.u + right.u - 1) < 1e-9, 'the left of the car on the left');
    assert.ok(left.v < below - 0.05 && left.v > 0.05 && left.v < 0.9, `${at}: ${left.v}`);
    below = left.v;
  }
  const u = (steer) => (onScreen(backPath(steer, -1, LINES[2].at)).u + onScreen(backPath(steer, 1, LINES[2].at)).u) / 2;
  assert.ok(u(0.4) > 0.6 && u(-0.4) < 0.4, 'they bend the way the wheel is turned');
});

test('the camera never counts as looking, and the first tip says so', () => {
  const run = (coaching, camera) => {
    const exam = new Exam();
    const tips = [];
    exam.coaching = coaching;
    exam.onTip = (t) => tips.push(t.text);
    exam.restart();
    const go = (seconds, speed) => { for (let i = 0; i < seconds / STEP; i++) exam.update(STEP, { mph: Math.abs(speed) * 2.2, speed, limit: 25, signal: null, place: null, camera }); };
    go(6, -1);
    go(1, 1);
    go(6, -1);
    return [tips.filter((x) => /shoulder/.test(x)), exam.log.filter((e) => e.kind === 'look').map((e) => e.message)];
  };
  assert.deepEqual(run(false, true)[1], ['Backed up without looking', 'Backed up without looking']);
  assert.deepEqual(run(true, true)[0], ['The camera helps, but look over your shoulder too', 'Look over your shoulder when you back up']);
  assert.equal(run(true, false)[0][0], 'Look over your shoulder when you back up');
  assert.match(speakable('The camera helps, but look over your shoulder too'), /shoulder/);
});
