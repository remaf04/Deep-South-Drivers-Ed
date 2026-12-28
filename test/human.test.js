import test from 'node:test';
import assert from 'node:assert/strict';
import { CityHazards, CityNetwork } from '../src/city.js';
import { BODY, createHumanCharacter, EXTRAS, footOf, reach } from '../src/human.js';
import { humanGeometry } from '../src/humanview.js';
import { Traffic } from '../src/traffic.js';

const feet = ({ a }) => ['L', 'R'].map((s) => footOf(a[`hip${s}`], a[`knee${s}`], a[`ankle${s}`]));
const walked = (person, speed, seconds = 2) => { for (let t = 0; t < seconds; t += 1 / 60) person.update(1 / 60, { speed }); return person; };

test('people have human measures, and no two crowds look the same', () => {
  assert.ok(Math.abs(BODY.height / BODY.head - 7.5) < 0.1);
  const crowd = Array.from({ length: 120 }, (_, seed) => createHumanCharacter({ seed }));
  for (const { look } of crowd) assert.ok(look.height >= 0.92 && look.height <= 1.08);
  assert.ok(new Set(crowd.map(({ look }) => [look.skin, look.hair, look.top, look.bottom, look.extras].join())).size > 110);
  for (const thing of ['phone', 'backpack', 'briefcase', 'cap', 'long', 'trousers']) assert.ok(crowd.some((p) => p.extras.includes(thing)), thing);
  assert.ok(crowd.some((p) => !p.extras.includes('trousers')), 'shorts');
  const worker = createHumanCharacter({ role: 'worker', seed: 1 });
  assert.ok(worker.extras.includes('vest') && worker.extras.includes('hardhat'));
});

test('walking: feet do not slide, knees do not bend backwards, arms swing against the legs', () => {
  for (const speed of [1.1, 1.4, 1.7]) {
    const person = walked(createHumanCharacter({ seed: 3, look: { height: 1, extras: [] } }), speed);
    let [slip, n, against, low, high, last] = [0, 0, 0, 9, -9, null];
    for (let i = 0; i < 240; i++) {
      person.update(1 / 60, { speed });
      const { a, drop } = person;
      const both = feet(person);
      let [leg, end] = [0, 0];
      for (const j of [0, 1]) for (const k of [0, 1]) if (both[j][k][1] < both[leg][end][1]) [leg, end] = [j, k];
      const x = (i * speed) / 60 + both[leg][end][0];
      if (last?.key === leg * 2 + end) { slip += Math.abs(x - last.x) * 60; n++; }
      last = { key: leg * 2 + end, x };
      against += (a.hipL - a.hipR) * (a.shoulderL - a.shoulderR);
      assert.ok(a.kneeL >= 0 && a.kneeR >= 0 && a.kneeL < 1.4);
      assert.ok(Math.abs(BODY.hip - drop + both[leg][end][1]) < 1e-9, 'the lower foot is on the ground');
      [low, high] = [Math.min(low, drop), Math.max(high, drop)];
    }
    assert.ok(slip / n < 0.12, `${speed} m/s: slides at ${(slip / n).toFixed(2)} m/s`);
    assert.ok(against < 0);
    assert.ok(high - low > 0.015 && high - low < 0.06, `hips go up and down by ${(high - low).toFixed(3)} m`);
  }
});

test('standing people breathe, shift their weight and look around; before crossing they check both ways', () => {
  const person = createHumanCharacter({ seed: 9 });
  const [yaw, breath, sway] = [[], [], []];
  for (let i = 0; i < 60 * 25; i++) { person.update(1 / 60); yaw.push(person.a.yaw); breath.push(person.a.breath); sway.push(person.a.sway); }
  const span = (list) => Math.max(...list) - Math.min(...list);
  assert.ok(span(yaw) > 0.3 && span(breath) > 1 && span(sway) > 0.02);
  const looks = [];
  for (let i = 0; i < 120; i++) { person.update(1 / 60, { checks: true }); looks.push(person.a.yaw); }
  assert.ok(Math.min(...looks) < -0.7 && Math.max(...looks) > 0.7);
});

test('a driver holds the wheel at ten and two, and the hands follow it', () => {
  const arm = reach([0.3, -0.1, 0.05]);
  const [up, low] = [BODY.shoulder - BODY.elbow, BODY.elbow - BODY.wrist + 0.07];
  const x = up * Math.sin(arm.shoulder) + low * Math.sin(arm.shoulder + arm.elbow);
  assert.ok(Math.abs(x - 0.3) < 0.01, `reaches ${x}`);
  const driver = createHumanCharacter({ role: 'driver', pose: 'drive', seed: 2 });
  assert.ok(Math.abs(driver.a.shoulderL - driver.a.shoulderR) < 1e-6);
  driver.update(0.1, { steer: 0.6 });
  assert.ok(driver.a.shoulderL > driver.a.shoulderR + 0.05, 'to the right: the left hand goes up');
});

test('one body for everybody, with about 800 triangles and what they wear', () => {
  const g = humanGeometry();
  const { part } = g.attributes;
  const of = new Map();
  for (let i = 0; i < g.index.count; i += 3) { const only = part.getY(g.index.getX(i)); of.set(only, (of.get(only) ?? 0) + 1); }
  assert.ok(of.get(0) > 400 && of.get(0) < 850, `${of.get(0)} triangles`);
  assert.equal(of.size, 12); // everybody's, and eleven extras with a shape
  assert.ok(EXTRAS.length < 16);
  g.computeBoundingBox();
  assert.ok(Math.abs(g.boundingBox.min.y) < 0.01);
});

test('at a crosswalk they look first, and wait for a car that is close', () => {
  const net = new CityNetwork();
  const traffic = new Traffic(net, () => 0.4);
  const hazards = new CityHazards(net, traffic, () => 0.4);
  const far = { x: 9999, z: 9999, dx: 1, dz: 0, speed: 0 };
  let looked = false;
  let crossed = null;
  for (let t = 0; t < 90 && !crossed; t += 1 / 30) {
    net.lights.update?.(1 / 30);
    hazards.update(1 / 30, far);
    looked ||= hazards.peds.some((p) => p.checks);
    crossed = hazards.peds.find((p) => p.state === 'cross');
  }
  assert.ok(looked && crossed);
  const waiting = hazards.peds.find((p) => p.state === 'wait');
  const l = { x: waiting.x - waiting.ux * 3, z: waiting.z - waiting.uz * 3 };
  assert.ok(hazards.carComing(waiting, { x: l.x - 6, z: l.z, dx: 1, dz: 0, speed: 4 }) || hazards.carComing(waiting, { x: l.x, z: l.z - 6, dx: 0, dz: 1, speed: 4 }));
  assert.ok(!hazards.carComing(waiting, { x: l.x - 6, z: l.z, dx: 1, dz: 0, speed: 0 }));
});
