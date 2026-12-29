import assert from 'node:assert/strict';
import test from 'node:test';
import * as THREE from 'three';
import { LAYER, seesAll } from '../src/layers.js';
import { castShadows, setUpShadows, stateOf } from '../src/shadows.js';

const square = { middle: new THREE.Vector3(), across: new THREE.Vector3(1, 0, 0), up: new THREE.Vector3(0, 0.6, -0.8), half: 50, place: 1 };
const copies = (spots, stays) => {
  const mesh = new THREE.InstancedMesh(new THREE.BoxGeometry(), new THREE.MeshBasicMaterial(), 9);
  mesh.userData.stays = stays;
  fill(mesh, spots);
  new THREE.Scene().add(mesh);
  return mesh;
};
const fill = (mesh, spots) => {
  mesh.count = spots.length;
  spots.forEach(([x, z], i) => mesh.setMatrixAt(i, new THREE.Matrix4().makeTranslation(x, 0, z)));
  mesh.instanceMatrix.needsUpdate = true;
};

test('shadows that stay are drawn again when something near is hidden, moved or added, not when that happens far off', () => {
  const cones = copies([[0, 0], [5, 5]], false);
  const bushes = copies([[10, 0], [20, 0], [300, 0]], true);
  const roll = { loose: [cones, bushes], far: null, by: new Map(), last: null, near: [] };
  const [state, near] = stateOf(roll, square);
  assert.deepEqual(stateOf(roll, square), [state, near]);
  fill(bushes, [[20, 0], [-250, 0], [10, 0], [0, 400]]); // the same two in reach, in another order
  assert.deepEqual(stateOf(roll, square), [state, near]);
  fill(bushes, [[20, 0]]);
  assert.equal(stateOf(roll, square)[0], state);
  assert.notEqual(stateOf(roll, square)[1], near);
  fill(cones, [[0, 0], [5, 6]]);
  assert.notEqual(stateOf(roll, square)[0], state);
  const moved = stateOf(roll, square)[0];
  cones.visible = false;
  assert.notEqual(stateOf(roll, square)[0], moved);
});

/** The game's shadows with a renderer that only counts what it is asked for. */
function stage() {
  const drawn = [];
  const renderer = { shadowMap: { autoUpdate: true, render: (lights) => drawn.push(...lights) } };
  setUpShadows(renderer, true);
  const scene = new THREE.Scene();
  const sun = new THREE.DirectionalLight();
  const box = () => new THREE.Mesh(new THREE.BoxGeometry(), new THREE.MeshBasicMaterial());
  const [house, car] = [box(), box()];
  house.castShadow = car.castShadow = true;
  house.matrixAutoUpdate = false;
  scene.add(sun, sun.target, house, car);
  const follow = castShadows(sun);
  const way = new THREE.Vector3(60, 80, 30);
  const frame = (x) => { drawn.length = 0; follow(way, new THREE.Vector3(x, 0, 0)); renderer.shadowMap.render([sun], scene, seesAll(new THREE.PerspectiveCamera())); return drawn.length; };
  return { frame, house, car, sun, way };
}

test('while the student drives along, what stands is drawn into the shadow map only every few metres', () => {
  const { frame, house, car, sun, way } = stage();
  assert.equal(frame(0), 2); // the kept map, and the sun's own
  assert.equal(house.layers.mask, 1 << LAYER.stands);
  assert.equal(car.layers.mask, 1);
  assert.ok(sun.shadow.camera.layers.test(car.layers) && !sun.shadow.camera.layers.test(house.layers));
  let anew = 0;
  for (let x = 0.5; x <= 50; x += 0.5) anew += frame(x) - 1;
  assert.ok(anew >= 3 && anew <= 8, `${anew} times in 50 m`);
  way.set(60, 70, 30); // another time of day
  assert.equal(frame(50), 2);
  assert.equal(frame(50), 1);
  house.visible = false;
  assert.equal(frame(50), 2);
});

test('mirrors see what stands in for fine things, everyone else the things themselves', () => {
  const [view, mirror] = [seesAll(new THREE.PerspectiveCamera()), seesAll(new THREE.PerspectiveCamera(), true)];
  const on = (layer) => { const o = new THREE.Object3D(); o.layers.set(layer); return o.layers; };
  assert.deepEqual([LAYER.close, LAYER.mirrored, LAYER.stands, LAYER.casts, LAYER.shade, LAYER.copy].map((layer) => [view, mirror].map((c) => c.layers.test(on(layer)))),
    [[true, false], [false, true], [true, true], [false, false], [false, false], [false, false]]);
});
