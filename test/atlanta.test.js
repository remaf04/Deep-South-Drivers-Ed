import test from 'node:test';
import assert from 'node:assert/strict';
import { ATLANTA } from '../src/atlanta.js';
import { RoadNetwork } from '../src/network.js';

const net = new RoadNetwork();

test('the tallest towers have room between them and make two humps', () => {
  const { towers } = ATLANTA;
  towers.forEach(([e, n, w, d], i) => towers.slice(i + 1).forEach(([f, m, v, c]) => assert.ok(Math.abs(e - f) > (w + v) / 2 || Math.abs(n - m) > (d + c) / 2, `${e} ${f}`)));
  const tall = (from, to) => Math.max(...towers.filter(([e]) => e > from && e < to).map((t) => t[4]));
  assert.ok(tall(90, 150) < tall(-250, 80) && tall(90, 150) < tall(150, 400));
});

test('the overpass clears the interstate, ends on the ground and has no trees on it', () => {
  const { road, s, from, to } = net.land.flyover;
  const p = net.sample(road, s);
  for (const lat of [from, to]) {
    const [x, z] = [p.x - p.dz * lat, p.z + p.dx * lat];
    assert.ok(net.getTerrainHeight(x, z) - p.h > -1 && net.getTerrainHeight(x, z) - p.h < 6.95);
    assert.ok(net.land.taken(x, z));
  }
});
