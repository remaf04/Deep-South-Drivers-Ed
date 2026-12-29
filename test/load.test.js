import test from 'node:test';
import assert from 'node:assert/strict';
import { isSlow, Sharpness } from '../src/load.js';

/** Frames a second of a phone that needs so many ms a frame for its own work, and so many for each full picture of pixels. */
const phone = (own, pixels) => (ratio) => Math.min(60, 1000 / Math.max(own, pixels * (ratio / 1.5) ** 2));
const drive = (fps, looks) => { const s = new Sharpness(1.5); const seen = []; for (let i = 0; i < looks; i++) seen.push(s.look(fps(s.ratio))); return seen; };

test('a phone that waits for its pixels draws fewer of them, until it keeps up', () => {
  const seen = drive(phone(10, 30), 20);
  assert.equal(seen[0], 1.25);
  assert.ok(seen.every((r) => r >= 1) && seen.at(-1) < 1.5);
  assert.ok(!isSlow(phone(10, 30)(1)));
});

test('one that waits for something else keeps its sharp picture', () => {
  const seen = drive(phone(28, 9), 200); // as in a recording from an iPhone 13 Pro: 35 a second, sharp or not
  assert.ok(seen.filter((r) => r < 1.5).length <= 4, 'only a look now and then');
  assert.equal(seen.at(-1), 1.5);
});

test('a smooth one gets its sharp picture back after a slow stretch', () => {
  const s = new Sharpness(1.5);
  s.look(40); s.look(50); // it helped
  for (let i = 0; i < 12; i++) s.look(60);
  assert.equal(s.ratio, 1.5);
  for (let i = 0; i < 50; i++) assert.equal(s.look(60), 1.5);
});

test('never below the least, and no going to and fro', () => {
  assert.ok(drive(() => 20, 100).every((r) => r >= 1));
  const seen = drive(phone(10, 21), 300); // sharp it is too slow, one step down it is smooth
  const turns = seen.filter((r, i) => i && r !== seen[i - 1]).length;
  assert.ok(turns < 12, `${turns} changes in a quarter of an hour`);
});
