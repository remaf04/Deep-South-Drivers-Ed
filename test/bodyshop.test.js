import assert from 'node:assert/strict';
import test from 'node:test';
import { readyBodies } from '../src/bodyshop.js';
import { VEHICLES } from '../src/garage.js';
import { inUse, useSculpted, wholeOf } from '../src/vehicles.js';

test('bodies are put together before the first drive, the student\'s own first, and only once', async () => {
  const shares = [];
  const list = await readyBodies('honda-civic')((share) => { shares.push(share); });
  assert.equal(list[0], 'honda-civic');
  assert.deepEqual([...list].sort(), VEHICLES.map((v) => v.slug).sort());
  assert.equal(shares.at(-1), 1);
  assert.ok(list.every(inUse));
  const shape = wholeOf('honda-civic', 'fine');
  await useSculpted('honda-civic');
  assert.equal(wholeOf('honda-civic', 'fine'), shape);
});

test('nobody waits long for a body that does not come', async () => {
  const used = [];
  const fetch = (slug) => (slug === 'ford-f150' ? Promise.reject(new Error('offline')) : slug === 'ram-1500' ? new Promise(() => {}) : Promise.resolve());
  const list = await readyBodies('ram-1500', { fetch, use: (slug) => used.push(slug), patience: 30 })();
  assert.deepEqual(used, list);
  assert.equal(list.length, VEHICLES.length - 2);
  assert.ok(!list.includes('ford-f150') && !list.includes('ram-1500'));
});
