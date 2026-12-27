import assert from 'node:assert/strict';
import test from 'node:test';
import * as THREE from 'three';

let drawn = 0;
const pen = { getImageData: (x, y, w, h) => { assert.ok(w && h, 'read while empty'); return { data: new Uint8ClampedArray(w * h * 4), width: w, height: h }; } };
globalThis.document = { createElement: () => ({ width: 0, height: 0, getContext: () => pen }) };
const { canvasTexture, handOver, look, pixelsOf, setUpPictures } = await import('../src/pictures.js');

const sent = [];
const events = {};
const paint = () => { drawn++; };
const early = canvasTexture(64, 32, paint);

test('without a renderer pictures stay on their canvases', () => {
  handOver();
  assert.equal(early.image.width, 64);
});

test('a finished picture goes to the graphics chip at once, and its canvas gives back its memory', () => {
  setUpPictures({ initTexture: (t) => { assert.ok(t.image.width, 'sent while empty'); sent.push(t); }, domElement: { addEventListener: (name, f) => { events[name] = f; } } });
  const map = canvasTexture(128, 128, paint);
  handOver();
  assert.deepEqual(sent, [early, map]);
  assert.deepEqual([map.image.width, map.image.height, early.image.width], [0, 0, 0]);
  handOver();
  assert.equal(sent.length, 2, 'each only once');
});

test('one that changes keeps its canvas', () => {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 16;
  const texture = look(new THREE.CanvasTexture(canvas), canvas, paint);
  handOver();
  assert.equal(canvas.width, 16);
  texture.dispose();
});

test('its pixels can still be read afterwards', () => {
  const { width, height } = pixelsOf(early);
  assert.deepEqual([width, height, early.image.width], [64, 32, 0]);
});

test('all of them are drawn and sent again when a phone has thrown them away, but not those that were given up', () => {
  const gone = canvasTexture(8, 8, paint);
  handOver();
  gone.dispose();
  [sent.length, drawn] = [0, 0];
  events.webglcontextrestored();
  assert.equal(sent.length, 2);
  assert.equal(drawn, 2);
  assert.equal(early.image.width, 0);
});
