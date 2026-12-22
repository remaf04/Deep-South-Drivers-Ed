// The analog touch controls, and proof that the keyboard drives exactly as before.
import test from 'node:test';
import assert from 'node:assert/strict';
import { HeadSpring, Vehicle, TurnSignals, STEP } from '../src/physics.js';
import { distance, Lever, SteeringWheel, WHEEL_CENTERED } from '../src/ui.js';

/** Move a finger round the wheel from one angle to another, in degrees clockwise. */
function sweep(wheel, from, to, radius = 0.4) {
  const n = Math.max(1, Math.ceil(Math.abs(to - from) / 10));
  for (let i = 0; i <= n; i++) {
    const a = ((from + ((to - from) * i) / n) * Math.PI) / 180;
    wheel.drag(Math.cos(a) * radius, Math.sin(a) * radius);
  }
}

test('the wheel turns with the finger and stops at 135° each way, however far the finger goes', () => {
  const w = new SteeringWheel();
  sweep(w, -90, -90);
  assert.equal(w.angle, 0, 'touching it does not move it');
  sweep(w, -90, -22.5);
  assert.ok(Math.abs(w.angle - 67.5) < 1e-9);
  assert.ok(Math.abs(w.steer - 0.5 ** 1.25) < 1e-9);
  assert.equal(w.locked, false);
  sweep(w, -22.5, 800);
  assert.equal(w.angle, 135);
  assert.equal(w.steer, 1);
  assert.ok(w.locked);
  sweep(w, 800, 770);
  assert.ok(Math.abs(w.angle - 105) < 1e-6, 'turning back answers at once');
  sweep(w, 50, -700);
  assert.equal(w.angle, -135);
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
  w.angle = 135;
  let before = 136;
  let t = 0;
  for (; w.angle; t += STEP) { assert.ok(w.angle < before && w.angle > 0); before = w.angle; w.step(STEP); }
  assert.ok(t > 0.2 && t <= 0.45, `${t.toFixed(2)} s`);
});

test('a control that moves under the finger carries on without a jump', () => {
  const w = new SteeringWheel();
  sweep(w, -90, -30);
  w.last = null; // what TouchControls.regrip() does when the phone is turned
  sweep(w, 200, 200);
  assert.ok(Math.abs(w.angle - 60) < 1e-6 && w.held);
  sweep(w, 200, 230);
  assert.ok(Math.abs(w.angle - 90) < 1e-6);
  const l = new Lever();
  l.drag(0.4);
  l.regrip();
  l.drag(3);
  assert.ok(Math.abs(l.value - 0.4) < 1e-9);
  l.drag(3.1);
  assert.ok(Math.abs(l.value - 0.5) < 1e-9);
  l.release();
  l.drag(0.2);
  assert.equal(l.value, 0.2);
});

test('a lever jumps to where it is touched, follows the thumb, stops at its ends and springs back', () => {
  const l = new Lever();
  for (const [at, value] of [[0.25, 0.25], [0.8, 0.8], [0.1, 0.1], [1.4, 1], [0.9, 0.9], [-0.3, 0], [0.5, 0.5]]) {
    l.drag(at);
    assert.equal(l.value, value);
  }
  l.release();
  assert.equal(l.value, 0);
});

test('a lever put to 0 by a gear change waits for the thumb to move', () => {
  const l = new Lever();
  l.sleep();
  l.drag(0.6);
  assert.equal(l.value, 0.6, 'nobody was holding it');
  l.sleep();
  l.drag(0.61);
  assert.equal(l.value, 0);
  l.drag(0.7);
  assert.equal(l.value, 0.7);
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

/** Slowing in m/s² over one second, once the pedal has settled, from 50 mph. */
function slowing(input, grip = 1) {
  const car = fresh();
  car.setGrip(grip);
  while (car.mph < 50) car.step({ gas: 1, brake: 0, steer: 0 });
  drive(car, 0.6, input);
  const v = car.speed;
  drive(car, 1, input);
  return v - car.speed;
}

test('half the brake pedal is gentle, all of it is a firm stop, and rain weakens both', () => {
  const none = slowing({});
  const half = slowing({ brake: 0.5, pedal: true }) - none;
  const full = slowing({ brake: 1, pedal: true }) - none;
  assert.ok(Math.abs(half / full - 0.5 ** 1.6) < 0.05, `${half} of ${full}`);
  assert.ok(full > 6.5, `${full}`);
  assert.ok(slowing({ brake: 1, pedal: true }, 0.6) < full * 0.75);
});

test('the brake key eases from a quarter to the floor in 0.45 s, and a tap only sheds a little speed', () => {
  const car = fresh();
  drive(car, 6, { gas: 1 });
  car.step({ gas: 0, brake: 1, steer: 0 });
  assert.equal(car.brake, 0.25);
  drive(car, 0.2, { brake: 1 });
  assert.ok(car.brake > 0.5 && car.brake < 0.65, `${car.brake}`);
  drive(car, 0.27, { brake: 1 });
  assert.equal(car.brake, 1);
  drive(car, 0.15, {});
  assert.equal(car.brake, 0);
  const before = car.mph;
  drive(car, 0.1, { brake: 1 });
  drive(car, 0.2, {});
  assert.ok(before - car.mph > 0.1 && before - car.mph < 1.5, `${before - car.mph} mph`);
});

test('a light touch of the brake holds the stopped car on a hill', () => {
  const car = new Vehicle((x) => x * 0.04);
  car.reset(0, 0, 1, 0);
  drive(car, 1, { brake: 1, pedal: true, gear: 'D' });
  const { x } = car.body.position;
  drive(car, 5, { brake: 0.05, pedal: true, gear: 'D' });
  assert.ok(Math.abs(car.body.position.x - x) < 0.1);
});

test('after a turn the blinker stays on until the touch wheel is within 15° of center', () => {
  const w = new SteeringWheel();
  const s = new TurnSignals();
  const at = (angle, heading) => { w.angle = angle; s.update(STEP, heading, w.steer, WHEEL_CENTERED); return s.side; };
  s.toggle('right');
  assert.equal(at(5, 0), 'right');
  assert.equal(at(5, 0.5), 'right', 'a bend is not a turn');
  assert.equal(at(100, 1.5), 'right');
  assert.equal(at(16, 1.5), 'right');
  assert.equal(at(14, 1.5), null);
});

test("the driver's head smooths bumps, settles on a hill without swinging past it, at any frame rate", () => {
  const shake = (dt) => { const h = new HeadSpring(); let most = 0; for (let t = 0; t < 2; t += dt) most = Math.max(most, Math.abs(h.follow(0.02 * Math.sin(t * 40), dt))); return most; };
  assert.ok(shake(1 / 60) < 0.02 * 0.4, `${shake(1 / 60)}`);
  for (const dt of [1 / 30, 1 / 60, 1 / 120]) {
    const h = new HeadSpring();
    let last = 0;
    for (let t = 0; t < 1; t += dt) { const v = h.follow(0.06, dt); assert.ok(v >= last && v <= 0.06 + 1e-9); last = v; }
    assert.ok(last > 0.058, `${last}`);
  }
  const h = new HeadSpring();
  assert.equal(h.follow(1, 1 / 60), 1, 'a new place is taken at once');
});
