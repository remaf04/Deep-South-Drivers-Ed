// The looks that a player may switch on, the paint of the cars, and the rooms behind the windows downtown.
import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { measureWindows } from '../src/interiors.js';
import { ADDED, glowing, glowingGlass, lampMark, markLamps } from '../src/nightview.js';
import { blurAt, Post } from '../src/post.js';
import { DEFAULTS, Settings } from '../src/settings.js';
import { fleetwork, paintwork } from '../src/surfaces.js';
import { cabinLight, setTime } from '../src/sky.js';

test('motion blur starts at 30 mph and grows gently up to 70', () => {
  for (const mph of [0, 15, 30, -20]) assert.equal(blurAt(mph), 0);
  assert.equal(blurAt(70), 1);
  assert.equal(blurAt(110), 1);
  let last = 0;
  for (let mph = 31; mph <= 70; mph++) {
    const now = blurAt(mph);
    assert.ok(now > last && now - last < 0.04, `${mph} mph: ${last} to ${now}`);
    last = now;
  }
});

test('both are off until the player switches them on, and are kept', () => {
  assert.ok(!DEFAULTS.blur && !DEFAULTS.bloom);
  const kept = {};
  const storage = { getItem: (k) => kept[k] ?? null, setItem: (k, v) => { kept[k] = v; }, removeItem: (k) => { delete kept[k]; } };
  const settings = new Settings(storage);
  settings.setAll({ blur: true, bloom: 'yes' });
  assert.deepEqual([new Settings(storage).values.blur, new Settings(storage).values.bloom], [true, false]);
  settings.reset();
  assert.ok(!new Settings(storage).values.blur);
});

test('the arms of the driver show unless the player turns them off', () => {
  assert.equal(DEFAULTS.arms, true);
  const kept = {};
  const storage = { getItem: (k) => kept[k] ?? null, setItem: (k, v) => { kept[k] = v; }, removeItem: (k) => { delete kept[k]; } };
  new Settings(storage).set('arms', false);
  assert.equal(new Settings(storage).values.arms, false);
  kept.settings = JSON.stringify({ blur: true }); // saved before there was a choice
  assert.equal(new Settings(storage).values.arms, true);
});

test('while they are off, or the car is slow, the frame is not touched', () => {
  const asked = [];
  const renderer = new Proxy({}, { get: (_, key) => { asked.push(key); return () => {}; } });
  const post = new Post(renderer, true);
  for (let i = 0; i < 3; i++) { post.before({ blur: blurAt(25), bloom: false, inside: null }); post.after(); }
  assert.deepEqual(asked, []);
  assert.equal(post.frame, null);
  assert.equal(post.bloom, null);
});

test('blur stays out of the inside of the car, but not of the view through its glass', () => {
  const post = new Post({}, false);
  const inside = new THREE.Group();
  const [dash, glass, pane] = [{}, { transparent: true }, { transparent: true, depthTest: false }].map((o) => new THREE.MeshBasicMaterial(o));
  for (const m of [dash, glass, pane]) inside.add(new THREE.Mesh(new THREE.BufferGeometry(), m));
  post.before({ blur: 0.5, bloom: false, inside: [inside] });
  assert.deepEqual([dash, glass, pane].map((m) => m.stencilWrite), [true, false, true]);
  assert.ok(post.blur.stencilWrite);
  post.before({ blur: 0.5, bloom: false, inside: null });
  assert.ok(!post.blur.stencilWrite);
});

test('only lamps are marked for blooming, and only while the frame is drawn', () => {
  const source = (material) => { const shader = { uniforms: {}, vertexShader: '', fragmentShader: '#include <common>\n#include <opaque_fragment>' }; material.onBeforeCompile(shader); return shader; };
  const [lamp, sign] = [new THREE.MeshBasicMaterial(), new THREE.MeshLambertMaterial()].map(glowing);
  assert.equal(source(lamp).uniforms.lampMark, lampMark);
  assert.match(source(sign).fragmentShader, /totalEmissiveRadiance/);
  assert.notEqual(sign.customProgramCacheKey(), new THREE.MeshLambertMaterial().customProgramCacheKey());
  const glass = glowingGlass(new THREE.MeshBasicMaterial({ transparent: true, opacity: 0.8 }));
  assert.equal(lampMark.value, 0);
  assert.equal(glass.blendDstAlpha, THREE.OneFactor);
  markLamps(true);
  assert.deepEqual([lampMark.value, glass.blendDstAlpha], [1, THREE.OneMinusSrcAlphaFactor]);
  markLamps(false);
  assert.deepEqual([lampMark.value, glass.blendDstAlpha], [0, THREE.OneFactor]);
  assert.deepEqual([ADDED.blendSrcAlpha, ADDED.blendDstAlpha], [THREE.ZeroFactor, THREE.OneFactor]); // halos leave the marks alone
});

test('paint has a clear coat; other cars only where there is power for it, parked ones never', () => {
  const paint = paintwork('#ffffff');
  assert.ok(paint.isMeshPhysicalMaterial);
  assert.deepEqual([paint.clearcoat, paint.clearcoatRoughness], [1, 0.06]);
  assert.ok(fleetwork(null, true).isMeshPhysicalMaterial);
  assert.ok(!fleetwork(null, false).isMeshPhysicalMaterial);
  assert.ok(!fleetwork({ eye: { value: new THREE.Vector2() }, far: 300 }).isMeshPhysicalMaterial);
  assert.notEqual(fleetwork(null, true).customProgramCacheKey(), fleetwork(null, false).customProgramCacheKey());
});

test('each shop window knows its size and picture, and doors keep theirs', () => {
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute([0, 1, 0, 4, 1, 0, 4, 3, 0, 0, 3, 0, 5, 0, 0, 6, 0, 0, 6, 3, 0, 5, 3, 0], 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute([0, 0, 0.1, 0, 0.1, 0.2, 0, 0.2, 0.2, 0, 0.23, 0, 0.23, 0.2, 0.2, 0.2], 2));
  measureWindows(g, ([u0, , u1]) => u1 - u0 > 0.05);
  const { pane, rect } = g.attributes;
  assert.deepEqual([...pane.array.slice(0, 16)], [4, 2, 0, 0, 4, 2, 4, 0, 4, 2, 4, 2, 4, 2, 0, 2]);
  assert.ok(pane.array.slice(16).every((v) => v === 0));
  assert.deepEqual([...rect.array.slice(20, 24)].map((v) => +v.toFixed(3)), [0.2, 0, 0.23, 0.2]);
});

test('the cabin is lit by the time of day: full at noon, golden in the morning, dimmer in the evening, dark at night', () => {
  const color = new THREE.Color();
  const at = (time, cloud) => { setTime(time); const { r, g, b } = cabinLight(color, cloud); return { r, g, b, sum: r + g + b }; };
  const [morning, noon, evening, night] = ['morning', 'noon', 'evening', 'night'].map((time) => at(time, 0));
  assert.deepEqual([noon.r, noon.g, noon.b], [1, 1, 1]);
  assert.ok(noon.sum > morning.sum * 1.3 && morning.sum > evening.sum * 1.3 && evening.sum > night.sum * 3);
  for (const low of [morning, evening]) assert.ok(low.r > low.g && low.g > low.b, 'warm while the sun is low');
  assert.ok(night.b > night.r);
  const storms = ['morning', 'noon', 'evening'].map((time) => at(time, 1).sum);
  assert.ok(storms.every((s) => s === storms[0] && s < noon.sum * 0.6), 'under a storm all days are alike');
  assert.ok(at('night', 1).sum <= night.sum);
  setTime('noon');
});
