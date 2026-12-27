// The faces of the drawn vehicles: one sheet with every lamp, grille and wheel, and shapes that have their places on it.
import assert from 'node:assert/strict';
import test from 'node:test';

const drawn = []; // what the painters call
globalThis.document = { createElement: () => ({ getContext: () => new Proxy({}, { get: (_, name) => (...args) => { drawn.push([name, args]); return { addColorStop() {} }; }, set: () => true }) }) };
const { chartOf, facesMap, spokesOf, swatch } = await import('../src/faces.js');
const { VEHICLES } = await import('../src/garage.js');
const { OUTLINES } = await import('../src/outlines.js');
const { buildBody, cabinCode, lampBoxes, lampShape } = await import('../src/coachwork.js');
const { FINISH, fleetwork, lampwork, trimwork } = await import('../src/surfaces.js');
const { buildModel, LOOKS, wholeOf } = await import('../src/vehicles.js');

test('one sheet for all of them, which any phone takes, without a letter on it', () => {
  const map = facesMap();
  assert.ok(map.image.width <= 2048 && map.image.height <= 2048, `${map.image.width} x ${map.image.height}`);
  assert.ok(drawn.length > 1000 && !drawn.some(([name]) => /text/i.test(name)));
  assert.ok(drawn.every(([, args]) => args.every((a) => typeof a !== 'number' || Number.isFinite(a))));
  assert.equal(facesMap(), map);
  assert.ok(map.userData.shared); // so that nobody throws it away with a car
  for (const material of [trimwork(), fleetwork(null, true), fleetwork(null, false), lampwork('head', '#ffffff')]) assert.equal(material.map, map);
});

test('every vehicle has its own front, back, lamps and wheel there', () => {
  const boxes = Object.keys(OUTLINES).flatMap((id) => ['front', 'back', 'headside', 'tailside', 'wheel'].map((part) => {
    const at = chartOf(`${id}|${part}`);
    const [[u0, v0], [u1, v1]] = [at(0, 0), at(0.1, 0.1)];
    assert.ok(u1 > u0 && v1 > v0, `${id} ${part}`);
    return at;
  }));
  assert.equal(boxes.length, VEHICLES.length * 5);
  const heads = VEHICLES.map((v) => chartOf(`${v.id}|headside`)(...OUTLINES[v.id].side.headside[0]).map((n) => n.toFixed(3)).join());
  assert.equal(new Set(heads).size, VEHICLES.length);
});

test('all that is drawn has a place on the sheet, and glass says what cabin is behind it', () => {
  for (const { slug, name } of VEHICLES) for (const look of LOOKS) {
    const { uv, color, position } = wholeOf(slug, look).attributes;
    assert.equal(uv.count, position.count);
    let [faces, windows] = [0, 0];
    for (let i = 0; i < uv.count; i++) {
      const [u, v, finish] = [uv.getX(i), uv.getY(i), color.getW(i)];
      if (Math.abs(finish - FINISH.glass) < 0.01 && u > 1) { windows++; assert.ok(u > 9 && u < 21 && v % 1 > 0.1 && v % 1 < 0.5, `${name} ${u} ${v}`); continue; }
      assert.ok(u >= 0 && u <= 1 && v >= 0 && v <= 1, `${name} ${look} ${u} ${v}`);
      if (Math.abs(finish - FINISH.face) < 0.01) faces++;
    }
    assert.ok(faces > 50 && windows > 10, `${name} ${look} ${faces} ${windows}`);
  }
  assert.deepEqual(cabinCode(0.25, 1.95, 1.2, true), [20.25, 195.3]);
});

test('a lamp shows the picture of its own vehicle, wherever on it the lamp is', () => {
  for (const v of VEHICLES) {
    const { head, brake } = lampBoxes(v);
    for (const [at, kind, part] of [[head[1], 'head', 'front'], [brake[1], 'brake', 'back']]) {
      const [view, polygon] = at.lamp[0];
      assert.equal(view, part);
      const { uv } = lampShape(v, { ...at, lamp: [[view, polygon]] }, kind).attributes;
      const spots = polygon.map(([z, y]) => chartOf(`${v.id}|${part}`)(z, y));
      const reach = [0, 1].map((k) => [Math.min(...spots.map((p) => p[k])) - 1e-4, Math.max(...spots.map((p) => p[k])) + 1e-4]);
      for (let i = 0; i < uv.count; i++) [uv.getX(i), uv.getY(i)].forEach((n, k) => assert.ok(n >= reach[k][0] && n <= reach[k][1], `${v.name} ${kind}`));
    }
  }
});

test('wheels: every vehicle its own spokes within the rim, and brakes that do not turn', () => {
  assert.equal(new Set(VEHICLES.map((v) => v.spokes.join())).size, VEHICLES.length);
  for (const v of VEHICLES) {
    for (const p of spokesOf(v.spokes).flat()) assert.ok(Math.hypot(...p) < 0.73, v.name);
    const { fixed, hubs } = buildModel(v);
    assert.ok(hubs[0].from > 0 && hubs.length === 4);
    const before = Array.from({ length: hubs[0].from }, (_, i) => fixed.attributes.position.getY(i));
    assert.ok(before.length && Math.min(...before) > 0.05, `${v.name}: only wheels touch the road`);
  }
});

test('small parts: wipers for other drivers alone, and none of it on cars far off', () => {
  for (const v of VEHICLES) {
    assert.equal(buildBody(v).wipers.length, 2, v.name);
    assert.equal(buildBody(v, false).wipers.length + buildBody(v, false, true).wipers.length, 0);
    assert.ok(buildBody(v, false, true).trim.length < buildBody(v).trim.length / 2);
  }
  assert.deepEqual(swatch('white'), swatch('white'));
});
