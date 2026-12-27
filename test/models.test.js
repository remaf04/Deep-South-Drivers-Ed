// The car models by other artists in public/models: what may be there, and that each names its artist.
import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { VEHICLES } from '../src/garage.js';
import { describe } from '../src/modelfile.js';

const folder = new URL('../public/models/', import.meta.url);
const files = existsSync(folder) ? readdirSync(folder) : [];
const read = (file) => new Uint8Array(readFileSync(new URL(file, folder)));

test('only vehicles of the garage have a model', () => {
  for (const file of files) assert.ok(VEHICLES.some((v) => v.filePath === `models/${file}`), file);
});

// CC BY-NC-SA is fine as long as the game is free, has no ads and promotes no business.
const SHARED = /^(CC-BY-4\.0|CC0-1\.0|CC-BY-NC-SA-4\.0)$/;

test('every model names its artist and has a license that lets a free game share it', () => {
  for (const file of files) {
    const { author, license, source, changes } = describe(file.slice(0, -4), read(file));
    assert.ok(author.name && author.url && source, `${file}: artist and source`);
    assert.match(license.name, SHARED, `${file}: ${license.name} is not free to share`);
    assert.ok(license.url, `${file}: license link`);
    assert.ok(changes, `${file}: CC-BY asks to say what was changed`);
    assert.match(changes, /emblems and lettering removed/, `${file}: no emblems`);
  }
});

test('models are light enough for a phone', () => {
  for (const file of files) {
    const bytes = read(file);
    assert.ok(bytes.length < 2.6e6, `${file}: ${bytes.length} bytes`);
    const json = JSON.parse(new TextDecoder().decode(bytes.subarray(20, 20 + new DataView(bytes.buffer, bytes.byteOffset).getUint32(12, true))));
    const parts = json.meshes.flatMap((m) => m.primitives);
    const triangles = parts.reduce((n, p) => n + json.accessors[p.indices].count / 3, 0);
    assert.ok(triangles < 72_000, `${file}: ${triangles} triangles`);
    assert.ok(parts.length <= 40, `${file}: ${parts.length} parts to draw`);
  }
});

const pack = (extras) => {
  const json = new TextEncoder().encode(JSON.stringify({ asset: { version: '2.0', extras } }));
  const bytes = new Uint8Array(20 + json.length);
  const view = new DataView(bytes.buffer);
  view.setUint32(0, 0x46546c67, true);
  view.setUint32(12, json.length, true);
  bytes.set(json, 20);
  return bytes;
};

test('a model without an artist or a license stops the build', () => {
  assert.throws(() => describe('x', pack({ title: 'A car' })), /no author or license/);
  assert.throws(() => describe('x', new Uint8Array(40)), /not a \.glb/);
});

test('artist and license come apart from their links', () => {
  const m = describe('x', pack({ title: 'A car', author: 'Someone (https://example.com/a)', license: 'CC-BY-4.0 (http://example.com/by/4.0/)' }));
  assert.deepEqual(m.author, { name: 'Someone', url: 'https://example.com/a' });
  assert.deepEqual(m.license, { name: 'CC-BY-4.0', url: 'http://example.com/by/4.0/' });
  assert.equal(m.source, null);
});
