// What keeps it smooth on phones: pictures packed on one sheet, scenery drawn in few goes, distant things drawn simply, and
// particles that are never allocated on the way.
import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { pack } from '../src/atlas.js';
import { inSquares, sidesOf, within } from '../src/batching.js';
import { VEHICLES } from '../src/garage.js';
import { frameOf, takePicture } from '../src/impostors.js';
import { Nearest, Puffs } from '../src/pool.js';
import { Puddles } from '../src/puddles.js';
import { Blocks } from '../src/storefronts.js';
import { ground, PART, puddle, roadway, SPARE_FROM } from '../src/surfaces.js';
import { FAR_TREES } from '../src/trees.js';
import { shortfall } from '../src/screen.js';
import { castShadows, REACH, restShadows, setUpShadows } from '../src/shadows.js';
import { Fleet, LOOKS, roll, TrafficView, useSculpted, wholeOf } from '../src/vehicles.js';

// The dark under a car is a picture; nobody looks at it here
const pen = new Proxy(() => pen, { get: (_, key) => (key === Symbol.toPrimitive ? () => 0 : pen), set: () => true });
globalThis.document ??= { createElement: () => ({ getContext: () => pen }) };
await Promise.all(VEHICLES.map((v) => useSculpted(v.slug)));

const triangles = (g) => (g.index ? g.index.count : g.attributes.position.count) / 3;

test('pictures on an atlas never touch each other and fit on what a phone takes', () => {
  const boxes = Array.from({ length: 60 }, (_, i) => [i % 7 ? 512 : 1024, 150 + ((i * 97) % 600)]);
  const margin = 16;
  const { spots, pages } = pack(boxes, { margin });
  assert.equal(spots.length, boxes.length);
  for (const [w, h] of pages) assert.ok(w <= 4096 && h <= 4096, `${w} x ${h}`);
  boxes.forEach(([w, h], i) => {
    const a = spots[i];
    assert.ok(a.x >= margin && a.y >= margin && a.x + w + margin <= pages[a.page][0] && a.y + h + margin <= pages[a.page][1]);
    for (let j = 0; j < i; j++) {
      const b = spots[j];
      if (a.page !== b.page) continue;
      assert.ok(a.x >= b.x + boxes[j][0] + 2 * margin || b.x >= a.x + w + 2 * margin || a.y >= b.y + boxes[j][1] + 2 * margin || b.y >= a.y + h + 2 * margin, `${i} on ${j}`);
    }
  });
  assert.equal(pack([[4000, 3000], [4000, 3000]]).pages.length, 2);
  assert.throws(() => pack([[5000, 10]]));
});

test('a shape cut into squares keeps every triangle, each in a sphere around it', () => {
  const g = new THREE.PlaneGeometry(900, 500, 30, 20).rotateX(-Math.PI / 2);
  const parts = inSquares(g, 300);
  assert.ok(parts.length > 4 && parts.length <= 16);
  assert.equal(parts.reduce((n, p) => n + triangles(p), 0), triangles(g));
  const p = new THREE.Vector3();
  for (const part of parts) {
    assert.equal(part.attributes.position, g.attributes.position); // corners are shared, not copied
    for (const i of part.index.array) assert.ok(part.boundingSphere.distanceToPoint(p.fromBufferAttribute(g.attributes.position, i)) < 1e-3);
    assert.ok(part.boundingSphere.radius < 300);
  }
  const box = new THREE.BoxGeometry(2, 4, 6);
  assert.equal(triangles(sidesOf(box, [0, 1, 4])), 6);
  assert.ok(Array.from(sidesOf(box, [2]).attributes.normal.array).every((n, i) => n === [0, 1, 0][i % 3]));
});

test('only what stands within reach is drawn, in one go', () => {
  const spots = Array.from({ length: 100 }, (_, i) => ({ x: i * 45, z: 0, matrix: new THREE.Matrix4().setPosition(i * 45, 0, 0) }));
  const [mesh, refresh] = within(new THREE.BoxGeometry(), new THREE.MeshBasicMaterial(), spots, 400);
  refresh({ x: 2000, z: 0 });
  assert.ok(mesh.count >= 17 && mesh.count <= 19, String(mesh.count));
  const { version } = mesh.instanceMatrix;
  refresh({ x: 2003, z: 0 });
  assert.equal(mesh.instanceMatrix.version, version); // not again for a few metres
  refresh({ x: 1e5, z: 0 });
  assert.equal(mesh.visible, false);
});

test('every vehicle has three looks, the last without small parts, all with its lamps', () => {
  for (const slug of [...VEHICLES.map((v) => v.slug), 'truck']) {
    const [fine, plain, spare] = LOOKS.map((look) => wholeOf(slug, look));
    assert.ok(triangles(spare) < 1400 && triangles(spare) < triangles(plain) * 0.65 && triangles(plain) <= triangles(fine), slug);
    for (const g of [fine, plain, spare]) {
      const marks = new Set(Array.from({ length: g.attributes.color.count }, (_, i) => g.attributes.color.getW(i)));
      for (const part of Object.values(PART)) assert.ok(marks.has(part), `${slug}: ${part}`);
    }
    // As large from afar as from close by
    for (const g of [plain, spare]) g.computeBoundingBox();
    const [a, b] = [plain, spare].map((g) => g.boundingBox.getSize(new THREE.Vector3()));
    assert.ok(Math.abs(a.x - b.x) < 0.15 && Math.abs(a.y - b.y) < 0.15 && Math.abs(a.z - b.z) < 0.35, `${slug}: ${a.toArray()} ${b.toArray()}`);
  }
});

const car = (id, x, extra = {}) => ({ id, x, y: 0, z: 0, heading: 0, pitch: 0, prev: { x, y: 0, z: 0, heading: 0, pitch: 0 }, kind: 'toyota-camry', paint: '#b3202a', length: 4.9, width: 1.84, signal: null, braking: false, ...extra });

test('traffic is drawn by model and distance, and makes nothing new once it is on the road', () => {
  const scene = new THREE.Scene();
  const view = new TrafficView(scene);
  const cars = [car(1, 20), car(2, 60, { braking: true }), car(3, SPARE_FROM + 5), car(4, 300), car(5, 25)];
  const eye = { x: 0, z: 0 };
  const count = (look) => view.fleet.rows.get(`toyota-camry|${look}`).mesh.count;
  view.update(cars, 1, 1 / 60, true, eye);
  assert.deepEqual(LOOKS.map(count), [2, 1, 2]);
  assert.equal(view.fleet.shades.count, 5);
  const { lamps } = view.fleet.rows.get('toyota-camry|plain');
  assert.deepEqual(Array.from(lamps.array.slice(0, 4)), [1, 1, 0, 0]); // headlights and brakes
  const [things, rows] = [scene.children.length, [...view.fleet.rows.values()]];
  for (let i = 0; i < 300; i++) {
    for (const c of cars) c.x = c.prev.x += 1;
    if (i === 100) { cars.pop(); cars.push(car(9, 40)); }
    view.update(cars, 1, 1 / 60, false, eye);
  }
  assert.equal(scene.children.length, things);
  assert.ok(rows.every((row, i) => row === [...view.fleet.rows.values()][i]));
  assert.deepEqual(LOOKS.map(count), [0, 0, 5]);
  assert.equal(view.drawn.size, 5);
});

test('the wheels of other drivers roll on the road, and nothing else on the car does', () => {
  for (const [slug, count] of [...VEHICLES.map((v) => [v.slug, 4]), ['truck', 6]]) {
    for (const look of ['fine', 'plain']) {
      const { hub, position } = wholeOf(slug, look).attributes;
      const hubs = new Map();
      for (let i = 0; i < hub.count; i++) {
        const [x, r] = [hub.getX(i), hub.getY(i)];
        if (!r) continue;
        assert.ok(Math.hypot(position.getX(i) - x, position.getY(i) - r) < r * 1.02, `${slug} ${look}: a corner off its wheel`);
        const key = `${x.toFixed(3)}|${position.getZ(i) > 0}`;
        hubs.set(key, Math.min(hubs.get(key) ?? 9, position.getY(i)));
      }
      assert.equal(hubs.size, count, slug);
      for (const low of hubs.values()) assert.ok(Math.abs(low) < 0.02, `${slug}: ${low}`); // all of the tire, down to the road
    }
  }
  const drawn = { x: NaN, z: NaN, turned: 0, blur: 0 };
  const drive = (speed, frames, heading = 0) => { for (let i = 0; i < frames; i++) roll(drawn, (drawn.x || 0) + (speed / 60) * Math.cos(heading), (drawn.z || 0) + (speed / 60) * Math.sin(heading), heading, 0.35, 1 / 60); };
  drive(2, 1); // where it appears
  assert.equal(drawn.turned, 0);
  drive(2, 60, 2);
  assert.ok(Math.abs(drawn.turned - 2 / 0.35) < 1e-6 && drawn.blur < 0.01); // two metres of road
  let before = drawn.turned;
  drive(0, 30);
  assert.equal(drawn.turned, before);
  for (const speed of [8, 20, 33]) { // never so far in a frame that its spokes seem to run backwards
    before = drawn.turned;
    drive(speed, 1);
    const step = (drawn.turned - before + 2 * Math.PI) % (2 * Math.PI);
    assert.ok(step > 0.29 && step < Math.PI / Math.max(...VEHICLES.map((v) => v.spokes.many)), `${speed}: ${step}`);
  }
  drive(25, 90);
  assert.ok(drawn.blur > 0.9);
  before = drawn.turned;
  roll(drawn, 5000, 0, 0, 0.35, 1 / 60); // put elsewhere
  assert.equal(drawn.turned, before);
});

test('the picture reaches over the strip that an iPhone leaves out, and only there', () => {
  const real = { width: 402, height: 874 };
  assert.equal(shortfall(true, { width: 402, height: 812 }, real), 62);
  assert.equal(shortfall(true, real, real), 0);
  assert.equal(shortfall(false, { width: 402, height: 812 }, real), 0); // in a browser that is its bar
  assert.equal(shortfall(true, { width: 874, height: 402 }, real), 0);
  assert.equal(shortfall(true, { width: 402, height: 520 }, real), 0); // a keyboard
});

test('shadows are drawn finer on a computer than on a phone, close round the car, and not by night', () => {
  const webgl = { shadowMap: {} };
  for (const [phone, size] of [[true, 1024], [false, 2048]]) {
    setUpShadows(webgl, phone);
    const sun = new THREE.DirectionalLight();
    const follow = castShadows(sun);
    const { camera, mapSize } = sun.shadow;
    assert.deepEqual([mapSize.x, mapSize.y, camera.left, camera.right, camera.bottom, camera.top], [size, size, -REACH, REACH, -REACH, REACH]);
    const pixel = (2 * REACH) / size;
    // Seen from the sun, a spot on the road keeps its place within a pixel of the map while the car moves on
    const spot = new THREE.Vector3(1700, 3, -420);
    const way = new THREE.Vector3(-88, 25, 38);
    const phases = [0, 0.13, 7.77, 31.4].map((moved) => {
      follow(way, new THREE.Vector3(1690 + moved, 3.2, -423 - moved * 0.3));
      const off = sun.target.position.clone().sub(new THREE.Vector3(1690 + moved, 3.2, -423 - moved * 0.3));
      const ray = way.clone().normalize();
      assert.ok(Math.abs(off.dot(ray)) <= 8, 'a little nearer to the sun or farther from it changes nothing');
      assert.ok(off.addScaledVector(ray, -off.dot(ray)).length() <= pixel);
      camera.position.copy(sun.position);
      camera.lookAt(sun.target.position);
      camera.updateMatrixWorld();
      const p = spot.clone().applyMatrix4(camera.matrixWorldInverse).divideScalar(pixel);
      return [p.x, p.y].map((v) => v - Math.floor(v));
    });
    for (const [x, y] of phases) for (const [a, b] of [[x, phases[0][0]], [y, phases[0][1]]]) assert.ok(Math.min(Math.abs(a - b), 1 - Math.abs(a - b)) < 0.01, `${a} ${b}`);
  }
  assert.equal(webgl.shadowMap.type, THREE.PCFShadowMap);
  restShadows(webgl, true);
  assert.ok(!webgl.shadowMap.autoUpdate && !webgl.shadowMap.needsUpdate);
  restShadows(webgl, false);
  assert.ok(webgl.shadowMap.autoUpdate && webgl.shadowMap.needsUpdate);
});

/** A renderer that only remembers what it was asked for. */
const camcorder = () => {
  const shots = [];
  return { shots, shadowMap: { autoUpdate: true, needsUpdate: false }, getDrawingBufferSize: (v) => v.set(1200, 600), setRenderTarget() {},
    render(scene, camera) { shots.push({ camera: camera.clone(), seen: scene.children.filter((o) => o.visible && o.material?.visible !== false).map((o) => o.name), shadows: this.shadowMap.autoUpdate }); } };
};
const street = () => {
  const scene = new THREE.Scene();
  const add = (name, material, y) => { const mesh = new THREE.Mesh(new THREE.BoxGeometry(20, 1, 20), material); mesh.name = name; mesh.position.set(30, y, 0); scene.add(mesh); return mesh; };
  add('road', roadway(), -0.5);
  add('meadow', ground(), -0.7);
  add('hill', ground(), 6);
  add('tree', new THREE.MeshBasicMaterial(), 3);
  const rain = add('rain', new THREE.MeshBasicMaterial(), 3);
  const view = new THREE.PerspectiveCamera(60, 2, 0.1, 900);
  view.position.set(0, 2.5, 0);
  view.lookAt(30, 0.5, 0);
  return { scene, view, rain };
};

test('puddles show what stands over them, where it would show in water', () => {
  const { scene, view, rain } = street();
  const film = camcorder();
  const slope = 0.03;
  const height = (x) => 0.4 + slope * x;
  new Puddles(film, false).update(scene, view, { wet: 0.8, rain: 0, dt: 0.016, height, hide: [rain] });
  const [{ camera, seen, shadows }] = film.shots;
  assert.deepEqual(seen, ['hill', 'tree']); // no road, no land below the water, no rain
  assert.ok(!shadows && film.shadowMap.autoUpdate && scene.children.every((o) => o.visible && o.material.visible));
  assert.equal(puddle.mirrorOn.value, 1);
  // The line from the eye to a tree top's image under the water meets the water where that tree top is looked up
  const up = new THREE.Vector3(-slope, 1, 0).normalize();
  const spot = new THREE.Vector3(0, height(0), 0);
  for (const top of [new THREE.Vector3(40, 9, 6), new THREE.Vector3(25, 4, -5)]) {
    const image = top.clone().addScaledVector(up, -2 * top.clone().sub(spot).dot(up));
    const eye = view.position;
    const t = spot.clone().sub(eye).dot(up) / image.clone().sub(eye).dot(up);
    const at = new THREE.Vector4(...eye.clone().lerp(image, t).toArray(), 1).applyMatrix4(puddle.mirrorWay.value);
    const drawn = top.clone().project(camera);
    assert.ok(Math.abs(at.x / at.w - (drawn.x * 0.5 + 0.5)) < 1e-6 && Math.abs(at.y / at.w - (drawn.y * 0.5 + 0.5)) < 1e-6, `${at.x / at.w} ${drawn.x}`);
    assert.ok(drawn.z > -1 && drawn.z < 1);
  }
  assert.ok(new THREE.Vector3(30, height(30) - 0.3, 2).project(camera).z < -1); // under water: cut off
});

test('puddles cost nothing on a dry road, half as much on a phone, and nothing on a slow one', () => {
  for (const phone of [false, true]) {
    const { scene, view } = street();
    const film = camcorder();
    const puddles = new Puddles(film, phone);
    const frames = (n, wet) => { const before = film.shots.length; for (let i = 0; i < n; i++) { puddles.update(scene, view, { wet, rain: 0, dt: 0.016, height: () => 0, hide: [] }); if (i < n - 1) puddles.rest(); } return film.shots.length - before; };
    assert.equal(frames(1, 0), 1); // once, so that its shaders are ready
    assert.equal(puddle.mirrorOn.value, 0);
    assert.equal(frames(20, 0), 0);
    assert.equal(frames(20, 1), phone ? 10 : 20);
    assert.equal(puddle.mirrorOn.value, 1);
    assert.deepEqual([puddles.target.width, puddles.target.height], phone ? [480, 240] : [600, 300]);
    assert.ok(puddles.stop() && !puddles.stop());
    assert.equal(puddle.mirrorOn.value, 0);
    assert.equal(frames(20, 1), 0);
    assert.equal(puddle.mirrorOn.value, 0);
  }
});

test('a fleet takes more room when it must, and loses nobody', () => {
  const fleet = new Fleet(new THREE.Scene(), { most: 40 });
  fleet.begin();
  const [m, c] = [new THREE.Matrix4(), new THREE.Color('#123456')];
  for (let i = 0; i < 30; i++) fleet.add('honda-civic', 'spare', m.makeTranslation(i, 0, 0), c, 1);
  fleet.end();
  const { mesh, lamps } = fleet.rows.get('honda-civic|spare');
  assert.equal(mesh.count, 30);
  for (let i = 0; i < 30; i++) { mesh.getMatrixAt(i, m); assert.equal(m.elements[12], i); assert.equal(lamps.getX(i), 1); }
});

test('a picture of a tree shows what the tree is: a crown, a trunk, and nothing beside them', () => {
  const g = FAR_TREES.pine();
  const frame = frameOf(g);
  const S = 96;
  const [tones, shapes] = [new Uint8Array(S * S * 4), new Uint8Array(S * S * 4)];
  const filled = takePicture(g, 0, frame, [0, 0, S, S], S, tones, shapes, (c, u, v, facing, out) => { for (let k = 0; k < 4; k++) out[k] = c[k]; return true; });
  assert.ok(filled > 0.12 && filled < 0.7, String(filled));
  const row = (up) => { let n = 0; const y = Math.floor(((up - frame.low) / (frame.high - frame.low)) * S); for (let x = 0; x < S; x++) n += tones[(y * S + x) * 4 + 3] > 0; return n; };
  assert.ok(row(5) >= 3 && row(5) < 20, `trunk ${row(5)}`);
  assert.ok(row(13) > 35, `crown ${row(13)}`);
  // Surfaces look towards the viewer, who stands at +x
  let [sum, n] = [0, 0];
  for (let i = 0; i < S * S; i++) if (tones[i * 4 + 3]) { sum += shapes[i * 4] / 127.5 - 1; n++; }
  assert.ok(sum / n > 0.4);
});

test('a street of shops is one mesh for every square of the town', () => {
  const blocks = new Blocks();
  const wall = blocks.as(1);
  for (const x of [10, 20, 400]) wall.face([[x, 0, 5], [x + 4, 0, 5], [x + 4, 3, 5], [x, 3, 5]], [0, 0, 1]);
  blocks.as(4, () => [0, 0, 0.5, 0.5]).face([[12, 0, 5], [16, 0, 5], [16, 3, 5], [12, 3, 5]], [0, 0, 1]);
  const meshes = blocks.meshes(new THREE.MeshBasicMaterial());
  assert.deepEqual(meshes.map((m) => triangles(m.geometry)), [6, 2]);
  assert.deepEqual([...new Set(meshes[0].geometry.attributes.wear.array)], [1, 4]);
});

test('dust and spray use the same places over and over', () => {
  const puffs = new Puffs(40);
  const arrays = Object.values(puffs).filter((v) => v instanceof Float32Array);
  let k = 5;
  const any = () => (k = (k * 16807) % 2147483647) / 2147483647;
  for (let i = 0; i < 2000; i++) {
    if (i < 1500) puffs.raise(1, 2, 3, 10, 0, 0.8, any);
    const n = puffs.step(1 / 60);
    assert.ok(n <= 40);
    for (let j = 0; j < n * 3; j++) assert.ok(Number.isFinite(puffs.at[j]));
  }
  assert.equal(puffs.up, 0); // it settles
  assert.deepEqual(Object.values(puffs).filter((v) => v instanceof Float32Array), arrays);

  const near = new Nearest(4);
  const slots = new Set(near.slots);
  for (let round = 0; round < 3; round++) {
    const own = near.begin();
    own.x = own.z = 0;
    for (const x of [50, 10, 95, 30, 20, 70]) near.offer(car(1, x), 90);
    assert.deepEqual(near.slots.slice(0, near.count).map((s) => s.x), [0, 10, 20, 30]);
    assert.deepEqual(new Set(near.slots), slots);
  }
});
