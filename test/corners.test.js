import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { sharing } from '../src/corners.js';
import { Standing } from '../src/batching.js';
import { TREES } from '../src/trees.js';
import { castShadows } from '../src/shadows.js';
import { Fleet, LOOKS, wholeOf } from '../src/vehicles.js';

// A canvas that takes everything and draws nothing
const pen = new Proxy(() => pen, { get: (_, key) => (key === Symbol.toPrimitive ? () => 0 : key === 'data' ? new Uint8ClampedArray(1 << 20) : pen), set: () => true });
globalThis.document ??= { createElement: () => ({ width: 0, height: 0, style: {}, getContext: () => pen }) };

/** Every corner of every triangle, in order. */
const corners = (g) => Object.fromEntries(Object.entries(g.attributes).map(([name, { array, itemSize: n }]) => [name, g.index ? Array.from(g.index.array).flatMap((i) => Array.from(array.subarray(i * n, i * n + n))) : Array.from(array)]));

test('a shape that shares its corners is the same shape', () => {
  for (const made of [new THREE.TorusKnotGeometry(1, 0.3, 40, 8), new THREE.CylinderGeometry(1, 2, 3, 24)]) {
    const g = made.toNonIndexed();
    const less = sharing(g);
    assert.ok(less.attributes.position.count < g.attributes.position.count / 2);
    for (const [name, list] of Object.entries(corners(g))) assert.deepEqual(corners(less)[name].map((v) => v + 0), list.map((v) => v + 0), name);
    assert.equal(sharing(less), less, 'once is enough');
  }
  const loose = new THREE.BufferGeometry().setAttribute('position', new THREE.BufferAttribute(Float32Array.from({ length: 900 }, (_, i) => Math.sin(i * 7.3)), 3));
  assert.equal(sharing(loose), loose, 'nothing to share');
  const moving = new THREE.SphereGeometry(1, 20, 20).toNonIndexed();
  moving.attributes.position.setUsage(THREE.DynamicDrawUsage);
  assert.equal(sharing(moving), moving, 'it changes');
});

test('trees and vehicles share their corners', () => {
  for (const [name, g] of [['a pine', TREES.pine()], ...LOOKS.map((look) => [`a truck, ${look}`, wholeOf('truck', look)])]) {
    assert.ok(g.index && g.attributes.position.count < g.index.count * 0.8, `${name}: ${g.attributes.position.count} of ${g.index?.count}`);
  }
});

test('only what is in reach is in the scene', () => {
  const scene = new THREE.Scene();
  const at = (x, still) => { const o = new THREE.Object3D(); o.userData.still = { x, z: 0, r: 10, ...still }; scene.add(o); return o; };
  const [near, far, low, high] = [at(50), at(900), at(200, { to: 100 }), at(200, { from: 100 })];
  const other = new THREE.Object3D();
  scene.add(other);
  const standing = new Standing(scene, 400);
  const now = (x) => { standing.sort({ x, z: 0 }); return standing.children; };
  assert.deepEqual(scene.children, [other, standing]);
  assert.deepEqual(now(0), [near, high]);
  assert.deepEqual(now(2), [near, high], 'not for a step or two');
  assert.deepEqual(now(150), [near, low]);
  assert.deepEqual(now(800), [far]);
  assert.equal(far.parent, standing);
});

test('of the traffic only what can throw a shadow into sight is drawn for it, and all of it for the picture', () => {
  const follow = castShadows(new THREE.DirectionalLight());
  follow(new THREE.Vector3(-88, 60, 38), new THREE.Vector3(1000, 0, 0));
  const xs = [1300, 1010, 700, 1040, 990, 1200];
  for (const standing of [false, true]) {
    const fleet = new Fleet(new THREE.Scene(), { standing });
    for (const round of [0, 1]) {
      fleet.begin();
      xs.forEach((x, i) => fleet.add('truck', 'plain', new THREE.Matrix4().makeTranslation(x, 0, 0), new THREE.Color(i / 10, 0, 0), i));
      const { mesh, lamps } = fleet.row('truck', 'plain');
      const places = Array.from({ length: mesh.count }, (_, i) => mesh.instanceMatrix.array[i * 16 + 12]);
      assert.deepEqual([...places].sort(), [...xs].sort(), `round ${round}`);
      places.forEach((x, i) => { // its color and lamps came along
        assert.equal(lamps.getX(i), xs.indexOf(x));
        assert.ok(Math.abs(mesh.instanceColor.array[i * 3] - xs.indexOf(x) / 10) < 1e-6);
      });
      mesh.onBeforeShadow();
      assert.deepEqual(places.slice(0, mesh.count).sort(), standing ? [...xs].sort() : [1010, 1040, 990]);
      mesh.onAfterShadow();
      assert.equal(mesh.count, xs.length);
    }
  }
});
