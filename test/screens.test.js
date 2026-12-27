import assert from 'node:assert/strict';
import test from 'node:test';
import * as THREE from 'three';
import { COCKPITS } from '../src/cockpits.js';
import { LOOKS, SIDE } from '../src/screens.js';
import { STATE_NAMES } from '../src/network.js';
import { drawScreen } from '../src/tuner.js';

globalThis.Path2D ??= class {};
const [W, H] = [520, 300];

/** A pen that keeps the words written with it, and guesses how wide they are (as Arial Bold, a little wide). */
function pen() {
  const words = [];
  let size = 10;
  const set = { font: (v) => { size = parseFloat(v.split(' ')[1]); } };
  const wide = (s) => s.length * size * 0.56;
  const ctx = new Proxy({}, {
    get: (_, key) => (key === 'measureText' ? (s) => ({ width: wide(s) }) : key === 'fillText' ? (s, x, y, room) => words.push({ s, x, y, size, wide: wide(s), room }) : () => {}),
    set: (_, key, v) => { set[key]?.(v); return true; },
  });
  return { ctx, words };
}

test('every car has a screen of its own', () => {
  const looks = Object.values(COCKPITS).map((c) => c.screen.look);
  assert.equal(new Set(looks).size, 10);
  for (const look of looks) assert.ok(LOOKS[look]?.side, look);
});

test('directions stay left of the side that a phone covers, at a size that can be read', () => {
  const names = Object.values(STATE_NAMES).map((s) => `Cruising in ${s}`);
  const texts = [...names, 'Turn left on Main St', 'Mississippi Welcome Center on the right', 'Off the test route. Press R to go back', 'Road closed ahead. Turn around at the gap in the median', 'Parallel park in the marked space'];
  for (const [name, look] of Object.entries(LOOKS)) for (const text of texts) {
    const { ctx, words } = pen();
    drawScreen(ctx, W, H, { page: 'route', station: 'off', instruction: { text }, icon: '', look });
    const lines = words.filter((w) => text.includes(w.s));
    assert.equal(lines.map((l) => l.s).join(' '), text, name);
    for (const l of lines) {
      assert.ok(l.x + l.wide <= SIDE * W, `${name}: "${l.s}" is ${Math.round(l.x + l.wide)} px`);
      assert.ok(l.size >= 28, `${text}: ${l.size}`);
      assert.ok(l.y - l.size / 2 > 0 && l.y + l.size / 2 < H * 0.82, text);
    }
  }
});

const pens = new Proxy(() => pens, { get: (_, key) => (key === Symbol.toPrimitive ? () => 0 : key === 'data' ? new Uint8ClampedArray(4) : pens), set: () => true });
globalThis.document ??= { createElement: () => ({ width: 0, height: 0, style: {}, getContext: () => pens }) };

test('the screens face straight back, as in the photos', async () => {
  const { Cabin } = await import('../src/cabin.js');
  const { useVehicle } = await import('../src/garage.js');
  for (const slug of Object.keys(COCKPITS)) {
    useVehicle(slug);
    const cabin = new Cabin();
    cabin.root.updateMatrixWorld(true);
    const way = new THREE.Vector3(0, 0, 1).transformDirection(cabin.screen.mesh.matrixWorld);
    assert.ok(Math.abs(way.z) < 1e-6 && way.x < -0.9, `${slug}: ${way.toArray().map((n) => n.toFixed(2))}`);
  }
});
