// The analog touch controls, and proof that the keyboard drives exactly as before.
import test from 'node:test';
import assert from 'node:assert/strict';
import { Vehicle, TurnSignals, STEP } from '../src/physics.js';
import { distance, SteeringWheel, ThrottleLever } from '../src/ui.js';

/** Move a finger round the wheel from one angle to another, in degrees clockwise. */
function sweep(wheel, from, to, radius = 0.4) {
  const n = Math.max(1, Math.ceil(Math.abs(to - from) / 10));
  for (let i = 0; i <= n; i++) {
    const a = ((from + ((to - from) * i) / n) * Math.PI) / 180;
    wheel.drag(Math.cos(a) * radius, Math.sin(a) * radius);
  }
}

test('the wheel turns with the finger, up to a full turn each way', () => {
  const w = new SteeringWheel();
  sweep(w, -90, -90);
  assert.equal(w.angle, 0, 'touching it does not move it');
  sweep(w, -90, 0);
  assert.ok(Math.abs(w.steer - 0.25) < 1e-9);
  sweep(w, 0, 500);
  assert.equal(w.angle, 360);
  sweep(w, 500, 470);
  assert.ok(Math.abs(w.angle - 330) < 1e-6, 'turning back answers at once');
  sweep(w, 110, -700);
  assert.equal(w.steer, -1);
});

test('in R the lever backs up smoothly and the brake only brakes', () => {
  const car = new Vehicle();
  const run = (input, s) => { for (let i = 0; i < s * 60; i++) car.step({ gas: 0, brake: 0, steer: 0, ...input }); };
  run({}, 0.5);
  run({ gas: 0.3, lever: true, gear: 'R' }, 8);
  assert.ok(car.speed < -0.8 && car.speed > -1.6, `a little lever creeps: ${car.speed}`);
  run({ gas: 1, lever: true, gear: 'R' }, 6);
  assert.ok(car.speed < -4 && car.speed > -5.3, `full lever: ${car.speed}`);
  run({ brake: 1, gear: 'R' }, 3);
  assert.ok(Math.abs(car.speed) < 0.05);
  run({ gear: 'D' }, 0.2);
  run({ brake: 1, gear: 'D' }, 3);
  assert.ok(Math.abs(car.speed) < 0.05, 'the brake does not select reverse');
  run({ gas: 0.5, lever: true, gear: 'D' }, 3);
  assert.ok(car.speed > 2);
});

test('crossing the hub does not spin the wheel, and letting go centers it', () => {
  const w = new SteeringWheel();
  for (let x = -0.4; x <= 0.4; x += 0.02) w.drag(x, 0.01);
  assert.ok(Math.abs(w.angle) < 10, `${w.angle}`);
  w.release();
  w.angle = 360;
  let before = 361;
  let t = 0;
  for (; w.angle; t += STEP) { assert.ok(w.angle < before && w.angle > 0); before = w.angle; w.step(STEP); }
  assert.ok(t > 0.2 && t < 0.8, `${t.toFixed(2)} s`);
});

test('a control that moves under the finger carries on without a jump', () => {
  const w = new SteeringWheel();
  sweep(w, -90, 30);
  w.last = null; // what TouchControls.regrip() does when the phone is turned
  sweep(w, 200, 200);
  assert.ok(Math.abs(w.angle - 120) < 1e-6 && w.held);
  sweep(w, 200, 230);
  assert.ok(Math.abs(w.angle - 150) < 1e-6);
  const l = new ThrottleLever();
  l.drag(0);
  l.drag(-0.4);
  l.last = null;
  l.drag(3);
  assert.ok(Math.abs(l.value - 0.4) < 1e-9);
});

test('the lever is proportional, starts at zero wherever it is touched, and springs back', () => {
  const l = new ThrottleLever();
  l.drag(0.3);
  assert.equal(l.value, 0);
  l.drag(-0.1);
  assert.ok(Math.abs(l.value - 0.4) < 1e-9);
  l.drag(-5);
  assert.equal(l.value, 1);
  l.release();
  assert.equal(l.value, 0);
});

const drive = (car, seconds, input) => { for (let t = 0; t < seconds; t += STEP) car.step({ gas: 0, brake: 0, steer: 0, ...input }); };
const fresh = () => { const car = new Vehicle(() => 0); car.reset(0, 0, 1, 0); return car; };

test('each lever position settles at its own speed', () => {
  let last = 0;
  for (const [gas, lo, hi] of [[0.15, 9, 14], [0.3, 22, 28], [0.5, 38, 46], [0.75, 58, 68]]) {
    const car = fresh();
    drive(car, 40, { gas, lever: true });
    const settled = car.mph;
    drive(car, 20, { gas, lever: true });
    assert.ok(car.mph > lo && car.mph < hi && car.mph > last, `${gas}: ${car.mph.toFixed(1)} mph`);
    assert.ok(Math.abs(car.mph - settled) < 1.5, `${gas} still creeping`);
    last = car.mph;
    const top = car.mph;
    drive(car, 3, {});
    assert.ok(car.mph < top - 0.5, 'slows down once released');
  }
});

test('letting go of the lever never pushes the car', () => {
  const car = fresh();
  drive(car, 30, { gas: 0.4, lever: true });
  let v = car.speed;
  for (let i = 0; i < 60; i++) { car.step({ gas: 0, brake: 0, steer: 0 }); assert.ok(car.speed <= v + 1e-3); v = car.speed; }
});

test('the brake beats the lever, and selects reverse only from a stop', () => {
  const car = fresh();
  drive(car, 8, { gas: 0.5, lever: true });
  drive(car, 5, { gas: 0.5, lever: true, brake: 1 });
  assert.ok(car.mph < 0.3, `${car.mph}`);
  drive(car, 0.2, {});
  drive(car, 2, { brake: 1 });
  assert.ok(car.speed < -1);
});

test('blinkers cancel once the wheel is nearly centered', () => {
  const s = new TurnSignals();
  s.toggle('right');
  for (let i = 0; i < 90; i++) s.update(STEP, (i / 90) * 1.5, 0.4);
  assert.equal(s.side, 'right');
  s.update(STEP, 1.5, 0.05);
  assert.equal(s.side, null);
});

test('the distance reads in hundredths of a mile, then every foot from 999 down to 0', () => {
  const read = (feet) => distance(feet).join(' ');
  assert.deepEqual([5280, 2217.6, 1000, 999.9, 412.3, 0.4, -7].map(read), ['1.00 mi', '0.42 mi', '0.19 mi', '999 ft', '412 ft', '0 ft', '0 ft']);
});
