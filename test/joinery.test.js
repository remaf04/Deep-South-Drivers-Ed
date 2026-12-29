// The details of the drawn vehicles are solid parts: nothing on them is a picture, and what should be sunk in is sunk in.
import assert from 'node:assert/strict';
import test from 'node:test';
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { buildBody, cabinCode } from '../src/coachwork.js';
import { VEHICLES } from '../src/garage.js';
import { HARDWARE } from '../src/hardware.js';
import { carve, panel, rim, sweep, within } from '../src/joinery.js';
import { outlineOf } from '../src/looks.js';
import { sculpted, sculptedOwn } from '../src/sculpted.js';
import { FINISH, fleetwork, lampwork, lenswork, paintwork, trimwork } from '../src/surfaces.js';
import { buildModel, LOOKS, useSculpted, wholeOf } from '../src/vehicles.js';
import { spokesOf, wheel } from '../src/wheels.js';

/** With three corners for every triangle again. */
const open = (g) => (g.index ? g.toNonIndexed() : g);

const solid = new THREE.MeshBasicMaterial({ side: THREE.DoubleSide });
/** How far along from a point the first thing in g is, or Infinity. */
function reach(g, from, way, far = Infinity) {
  const ray = new THREE.Raycaster(new THREE.Vector3(...from), new THREE.Vector3(...way), 0, far);
  return ray.intersectObject(new THREE.Mesh(g, solid))[0]?.distance ?? Infinity;
}
/** How far shapes reach, of the points that counts(x, y, z) is true for. */
function extent(shapes, counts) {
  const all = new THREE.Box3(), at = new THREE.Vector3();
  for (const { attributes: { position } } of shapes) for (let i = 0; i < position.count; i++) if (counts(...at.fromBufferAttribute(position, i))) all.expandByPoint(at);
  return all;
}
/** Points of a polygon, well away from its edge. */
function inner(polygon, n = 9) {
  const [xs, ys] = [0, 1].map((k) => polygon.map((p) => p[k])), found = [];
  const lerp = (list, t) => Math.min(...list) + t * (Math.max(...list) - Math.min(...list));
  for (let i = 1; i < n; i++) for (let j = 1; j < n; j++) {
    const [x, y] = [lerp(xs, i / n), lerp(ys, j / n)];
    if ([[0, 0], [0.012, 0], [-0.012, 0], [0, 0.012], [0, -0.012]].every(([a, b]) => within(polygon, x + a, y + b))) found.push([x, y]);
  }
  return found;
}

test('wheels have five or six solid spokes of their own over a deep barrel with a brake in it', () => {
  assert.equal(new Set(VEHICLES.map((v) => JSON.stringify(v.spokes))).size, VEHICLES.length);
  for (const v of VEHICLES) {
    const r = v.wheelRadius, wide = 0.24;
    const spokes = spokesOf(v.spokes);
    assert.ok(spokes.length === 5 || spokes.length === 6, v.name);
    assert.ok(spokes.flat().every(([d]) => d < 0.73), v.name);
    const g = wheel(v, r, wide, 1);
    const at = (d, a) => reach(g, [r * d * Math.cos(a), r * d * Math.sin(a), 1], [0, 0, -1]);
    const step = (2 * Math.PI) / spokes.length;
    for (const [, [d, a]] of spokes) {
      assert.ok(at(d, a + step / 2) - at(d, a) > 0.05, `${v.name}: no room between its spokes`); // the disc of the brake
      assert.ok(at(0.57, a + step / 2) - at(0.57, a) > 0.1, `${v.name}: no barrel`);
    }
    assert.ok(at(0.2, spokes[0][0][1]) > at(0.6, spokes[0][2][1]) + 0.005, `${v.name}: spokes dish toward the hub`);
    const { fixed, hubs } = buildModel(v);
    assert.ok(hubs[0].from > 0 && hubs.length === 4);
    for (let i = 0; i < hubs[0].from; i++) assert.ok(fixed.attributes.position.getY(i) > 0.05, `${v.name}: only wheels touch the road`);
  }
});

test('a skin cut into regions is all still there, once, and bars are closed', () => {
  // A plate of 2 m by 2 m, seen from the side
  const positions = [0, 0, 1, 2, 0, 1, 2, 2, 1, 0, 0, 1, 2, 2, 1, 0, 2, 1];
  const skin = { positions, normals: Array.from({ length: 18 }, (_, i) => Number(i % 3 === 2)), lifts: Array.from({ length: 18 }, (_, i) => Number(i % 3 === 2)), tip: 2, end: 0 };
  const box = (a, b, c, d) => [[a, b], [c, b], [c, d], [a, d]];
  const { body, of } = carve(skin, { first: ['side', [box(0.2, 0.2, 1, 1)]], second: ['side', [box(0.5, 0.5, 1.5, 1.5)]] });
  const size = (list) => { let sum = 0; for (let i = 0; i < list.length; i += 9) sum += ((list[i + 3] - list[i]) * (list[i + 7] - list[i + 1]) - (list[i + 6] - list[i]) * (list[i + 4] - list[i + 1])) / 2; return sum; };
  const sizes = [body.positions, ...['first', 'second'].map((name) => panel(of(name), -0.1).attributes.position.array)].map(size);
  [4 - 0.64 - 0.75, 0.64, 0.75].forEach((right, i) => assert.ok(Math.abs(sizes[i] - right) < 1e-3, `${sizes}`));
  const edge = rim(of('first'), 0, -0.1).attributes.position.array;
  assert.ok(edge.length >= 4 * 18 && edge.every((n, i) => i % 3 !== 2 || (n < 1.0001 && n > 0.8999)));
  const bar = sweep([0, 1, 2].map((x) => ({ p: [x, 0, 0], n: [0, 1, 0] })), 0.1, 0.05);
  bar.computeBoundingBox();
  const { min, max } = bar.boundingBox;
  assert.deepEqual([min.x, min.y, min.z, max.x, max.y, max.z].map((n) => Number(n.toFixed(3)) + 0), [0, 0, -0.05, 2, 0.05, 0.05]);
});

// Every vehicle twice: as it is drawn until its sculpted body has arrived, and with that.
for (const kind of ['drawn', 'sculpted']) {
  test(`every body is ${kind}`, async () => { if (kind === 'sculpted') await Promise.all(VEHICLES.map((v) => useSculpted(v.slug))); });

  test(`${kind}: no picture lies on any part of a vehicle`, () => { // there is no canvas here either, so drawing one would fail
    for (const m of [paintwork('#ffffff'), trimwork(), fleetwork(null, true), fleetwork(null, false), lampwork('head', '#ffffff'), lenswork()]) assert.equal(m.map, null);
    for (const { slug, name } of VEHICLES) for (const look of LOOKS) {
      const { uv, color, position, normal } = open(wholeOf(slug, look)).attributes;
      let windows = 0;
      for (let i = 0; i < position.count; i++) {
        const [u, v] = [uv.getX(i), uv.getY(i)];
        if (Math.abs(color.getW(i) - FINISH.glass) < 0.01 && u > 1) { windows++; assert.ok(u > 9 && u < 21 && v % 1 > 0.1 && v % 1 < 0.5, `${name} ${u} ${v}`); } else assert.ok(!u && !v, `${name} ${look} ${u} ${v}`);
        const long = Math.hypot(normal.getX(i), normal.getY(i), normal.getZ(i));
        if (!(long > 0.5 && long < 1.02)) assert.fail(`${name} ${look}: a normal of ${long}`);
      }
      assert.ok(windows > 10, `${name} ${look}`);
    }
    assert.deepEqual(cabinCode(0.25, 1.95, 1.2, true), [20.25, 195.3]);
  });

  test(`${kind}: lamps are hollows in the body, with parts in them and a clear cover in front`, () => {
    for (const v of VEHICLES) {
      const { shell, fixed, head, cover } = buildModel(v);
      const inside = mergeGeometries([fixed, head].map((g) => { const c = new THREE.BufferGeometry().setAttribute('position', g.attributes.position); return c; }));
      const polygon = outlineOf(v).front.head[0];
      let deepest = 0, open = 0, lit = 0;
      const spots = inner(polygon);
      for (const [z, y] of spots) {
        const from = [v.front + 1, y, z];
        const [paint, clear, behind, lamp] = [shell, cover, inside, head].map((g) => reach(g, from, [-1, 0, 0]));
        if (clear < paint && clear < behind) open++;
        if (lamp < Infinity) lit++;
        if (clear < Infinity && behind < Infinity) deepest = Math.max(deepest, behind - clear);
      }
      assert.ok(open > spots.length * 0.8, `${v.name}: ${open} of ${spots.length} behind the cover`);
      assert.ok(deepest > 0.035 && lit > 0, `${v.name}: ${deepest} m deep`);
    }
  });

  test(`${kind}: grilles are bars that stand before a sunken plate`, () => {
    for (const v of VEHICLES) {
      const { shell, fixed } = buildModel(v);
      const [most, bars] = HARDWARE[v.id].grille.map((g, i) => [i, g.bars?.[0] ?? 0]).reduce((a, b) => (b[1] > a[1] ? b : a));
      const polygon = outlineOf(v).front.black[most];
      const z = 0.13; // beside the middle, where posts and badges would be
      const [low, high] = [Math.min(...polygon.map((p) => p[1])), Math.max(...polygon.map((p) => p[1]))];
      const depths = [];
      for (let y = low; y <= high; y += 0.004) if (within(polygon, z, y)) {
        const at = reach(fixed, [v.front + 1, y, z], [-1, 0, 0]);
        if (at < reach(shell, [v.front + 1, y, z], [-1, 0, 0])) depths.push(at);
      }
      let steps = 0;
      for (let i = 3; i < depths.length; i++) if (depths[i] - depths[i - 3] > 0.012) { steps++; i += 3; }
      const wanted = kind === 'sculpted' ? 2 : bars - 1; // some of those have a honeycomb there, with fewer edges one above the other
      assert.ok(steps >= wanted && bars >= 2, `${v.name}: ${steps} of ${bars} bars`);
    }
  });

  test(`${kind}: what hangs on the body is there: pipes, hitches, wipers, mirrors, fins`, () => {
    for (const v of VEHICLES) {
      const { pipes } = HARDWARE[v.id];
      assert.ok(pipes.at.length >= 1, v.name);
      assert.equal(buildBody(v).wipers.length % 2, 0);
      assert.ok(buildBody(v).wipers.length >= 2, v.name);
      assert.equal(buildBody(v, false).wipers.length + buildBody(v, false, true).wipers.length, 0);
      assert.ok(buildBody(v, false, true).trim.length < buildBody(v).trim.length / 2);
      const { fixed, shell } = buildModel(v);
      if (v.class === 'pickup') assert.ok(reach(fixed, [-v.front - 1, 0.42, 0.045], [1, 0, 0], 1.3) < 1.3, `${v.name}: no hitch`);
      let widest = 0;
      for (const g of [shell, fixed]) { g.computeBoundingBox(); widest = Math.max(widest, g.boundingBox.max.z); }
      assert.ok(widest > v.half + 0.05, `${v.name}: no mirrors`);
    }
  });
}

test('a sculpted body is the same on both sides, light enough for traffic, and lighter the farther off it is', () => {
  for (const v of VEHICLES) {
    const sizes = LOOKS.map((look) => open(wholeOf(v.slug, look)).attributes.position.count / 3);
    assert.ok(sizes[0] < 25_000 && sizes[1] < 2_500 && sizes[2] < 1_200, `${v.name}: ${sizes}`);
    for (const look of LOOKS) {
      const { shell, fixed, left, right, hubs } = sculpted(v, look);
      for (const g of [shell, left, right]) g.computeBoundingBox();
      assert.ok(Math.abs(shell.boundingBox.min.z + shell.boundingBox.max.z) < 1e-4);
      assert.ok(left.boundingBox.max.z < 0 && right.boundingBox.min.z > 0, `${v.name} ${look}: turn signals`);
      assert.equal(hubs.length, 4);
      // as long, wide and high as vehicles.config.js says, but for the mirrors, the handles and the steps under the doors; its wheels stand where they say too
      const { min, max } = extent([shell, fixed], (x, y, z) => Math.abs(z) < v.half - 0.03 || (y < 0.8 && y > (v.class === 'pickup' ? 0.5 : 0)));
      const away = [max.x - v.front, min.x + v.front, max.z - v.half, min.z + v.half, ...(look === 'fine' ? [max.y - v.height] : [])].map(Math.abs);
      assert.ok(Math.max(...away) < (look === 'spare' ? 0.035 : 0.006), `${v.name} ${look}: ${away} m off`);
      assert.ok(Math.abs(min.y) < 0.012 && hubs.every((h) => Math.abs(Math.abs(h.x) - v.wheelbase / 2) < 1e-6 && h.r === v.wheelRadius), `${v.name} ${look}: wheels`);
      // every triangle faces the way its corners say
      const { position: p, normal: n } = open(wholeOf(v.slug, look)).attributes, [a, b, c, out, turn] = Array.from({ length: 5 }, () => new THREE.Vector3());
      let wrong = 0, whole = 0; // m2
      for (let i = 0; i < p.count; i += 3) {
        [a, b, c].forEach((q, k) => q.fromBufferAttribute(p, i + k));
        out.set(0, 0, 0);
        for (let k = 0; k < 3; k++) out.add(turn.fromBufferAttribute(n, i + k));
        const size = b.sub(a).cross(c.sub(a)).length() / 2;
        whole += size;
        if (b.dot(out) < 0) wrong += size;
      }
      assert.ok(wrong < whole * 0.005, `${v.name} ${look}: ${wrong} of ${whole} m2 inside out`);
    }
  }
});

test("the student's sculpted car is the same car, with lamps, wheels and wipers that can move by themselves", () => {
  for (const v of VEHICLES) {
    const { shell, fixed, windows, wheel, caliper, lamps } = sculptedOwn(v);
    const count = (...shapes) => shapes.reduce((n, g) => n + open(g).attributes.position.count / 3, 0);
    const { head, brake, high, reverse, left, right } = lamps;
    const lit = [...head, ...brake, high, ...reverse, ...left, ...right].map((at) => at.geometry);
    const round = [-1, 1].flatMap((side) => [wheel(side), caliper(side)]);
    const wipers = 96;
    assert.equal(count(shell, fixed, windows, ...lit, ...round, ...round) + wipers / 2, count(wholeOf(v.slug, 'fine')));
    for (const pair of [head, brake, reverse]) assert.ok(pair[0][5] < -0.4 && pair[1][5] > 0.4, 'left, then right');
    for (const [side, [behind, ahead]] of [[-1, left], [1, right]]) assert.ok(behind[3] < -1.8 && ahead[3] > 1.6 && behind[5] * side > 0.4 && ahead[5] * side > 0.4, 'the back, then the front');
    const [low, up] = [0, 1].map((k) => [Math.min, Math.max][k](...outlineOf(v).front.head.flat().map((p) => p[1])));
    assert.ok(head.every((at) => at[4] > low - 0.02 && at[4] < up + 0.02), `${v.name}: headlights glow from the headlight, not from the fog lamp`);
    assert.ok(high[4] > v.height * 0.82 && Math.abs(high[5]) < 0.01, `${v.name}: the high brake lamp`);
    for (const g of round) { g.computeBoundingBox(); assert.ok(Math.abs(g.boundingBox.min.y) <= v.wheelRadius + 0.001, 'round their hub'); }
  }
});
