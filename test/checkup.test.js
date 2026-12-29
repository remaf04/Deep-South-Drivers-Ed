import assert from 'node:assert/strict';
import test from 'node:test';
import { Checkup, resultOf, roundsOf, SLOT, wordsOf } from '../src/checkup.js';

/** A device on which a picture takes 8 ms to work out and draw, and these ms more for each thing in it. */
function device(costs, { drift = 0 } = {}) {
  let clock = 0;
  let queue = 0;
  const on = new Set(Object.keys(costs));
  const parts = Object.keys(costs).map((id) => ({ id, name: id, on: () => on.add(id), off: () => on.delete(id) }));
  const check = new Checkup(parts, {
    now: () => clock,
    draw: () => { clock += 3; queue += (5 + [...on].reduce((sum, id) => sum + costs[id], 0)) * (1 + drift * clock); },
    sync: () => { clock += queue; queue = 0; },
  });
  return { check, on, time: () => clock };
}

test('it finds what each thing costs, also on a phone that slows down as it warms up', () => {
  for (const drift of [0, 0.00001]) {
    const { check, on, time } = device({ mirrors: 6, shadows: 2, sharpness: 0 }, { drift });
    while (!check.done) check.step();
    const result = resultOf(check.results);
    assert.deepEqual(result.parts.map((p) => p.id), ['mirrors', 'shadows', 'sharpness']);
    const [mirrors, shadows, sharp] = result.parts.map((p) => p.saves);
    assert.ok(Math.abs(mirrors - 6) < 1 && Math.abs(shadows - 2) < 0.5 && sharp === 0, `${mirrors} ${shadows} ${sharp}`);
    assert.ok(Math.abs(result.ms - 16) < 2 && Math.abs(result.own - 3) < 0.1 && result.steady);
    assert.equal(on.size, 3); // all back on
    assert.ok(time() < SLOT * check.rounds.length * 1.15 && time() < 24000);
  }
});

test('everything is on before, between and after what is left out', () => {
  const parts = ['a', 'b', 'c', 'd', 'e'];
  assert.deepEqual(roundsOf(parts), [null, 'a', 'b', null, 'c', 'd', null, 'e', null]);
});

test('stopped halfway, everything is on again', () => {
  const { check, on } = device({ mirrors: 6, shadows: 2 });
  while (check.part?.id !== 'shadows') check.step();
  assert.equal(on.has('shadows'), false);
  check.stop();
  assert.equal(on.size, 2);
  assert.ok(check.done && check.progress <= 1);
});

test('the result in words', () => {
  const words = wordsOf({ ms: 20, own: 4, fps: 50, steady: true, parts: [{ name: 'Mirrors', saves: 5, share: 0.25 }, { name: 'Other cars', saves: 0, share: 0 }] });
  assert.equal(words.title, '20.0 ms a picture');
  assert.match(words.text, /about 50 a second/);
  assert.deepEqual(words.rows, [['Mirrors', '5.0 ms', 0.25], ['Other cars', 'hardly anything', 0], ['Working out what to draw', '4.0 ms', 0.2]]);
  assert.match(wordsOf({ ms: 10, own: 1, fps: 100, steady: false, parts: [] }).text, /6\.7 ms to spare/);
});
