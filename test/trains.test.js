import assert from 'node:assert/strict';
import test from 'node:test';
import { Hazards } from '../src/hazards.js';
import { RoadNetwork } from '../src/network.js';
import { Traffic } from '../src/traffic.js';
import { consist, HORN, lengthOf, sounding, TRAIN_CONFIG } from '../src/trains.js';

const net = new RoadNetwork();

test('every train has two engines of one paint, every kind of car, and is over in reasonable time', () => {
  const liveries = new Set();
  for (let k = 0; k < 60; k++) {
    const list = consist(k / 60);
    assert.deepEqual(list, consist(k / 60));
    assert.deepEqual(list.slice(0, 2).map((c) => c.kind), ['engine', 'engine']);
    for (const kind of Object.keys(TRAIN_CONFIG.cargo)) assert.ok(list.some((c) => c.kind === kind), kind);
    for (const c of list) assert.equal(c.boxes.length, c.kind === 'well' ? 2 : 0);
    for (let i = 1; i < list.length; i++) assert.ok(list[i].behind - list[i - 1].behind > (list[i].length + list[i - 1].length) / 2);
    assert.ok(lengthOf(list) / TRAIN_CONFIG.speed < 11, 'nobody waits long');
    liveries.add(list[0].livery);
  }
  assert.equal(liveries.size, 2);
});

test('the horn: two long, one short, one long, the last until the engine is on the road', () => {
  const lengths = HORN.map(([from, to]) => from - to);
  assert.ok(lengths[0] > 2 && lengths[1] > 2 && lengths[2] < 1.2 && lengths[3] > 2);
  assert.ok(sounding(0) && !sounding(12) && !sounding(20) && !sounding(-2));
  const hazards = new Hazards(net, new Traffic(net, () => 0.3), () => 0.3);
  const { rail } = net;
  const at = (s) => { const p = net.lanePose(rail.road, s); return { ...p, speed: 0, place: net.locate(p.x, p.z, { x: p.dx, z: p.dz }) }; };
  hazards.update(1 / 60, at(rail.line - 100));
  const me = at(rail.line - 5);
  const heard = { before: 0, after: 0, loud: 0 };
  let blows = 0, was = false;
  for (let t = 0; t < 30; t += 1 / 60) {
    hazards.update(1 / 60, me);
    const { horn, pitch } = hazards.noise(me.x, me.z);
    if (horn && !was) blows++;
    was = !!horn;
    heard.loud = Math.max(heard.loud, horn);
    if (hazards.train) heard[hazards.train.x * hazards.train.dir < 0 ? 'before' : 'after'] = pitch;
  }
  assert.equal(blows, 4);
  assert.ok(heard.loud > 0.8);
  assert.ok(hazards.trainCars.length, 'its tail is still rolling away');
  assert.ok(heard.after < 0.95);
});

test('the railroad lies on a bed of its own: the ground comes up to it and never through it', () => {
  const { west, east, z, h } = net.rail;
  for (let x = west + 4; x < east - 4; x += 3) {
    for (const lat of [-2.7, 0, 2.7]) {
      const y = net.getTerrainHeight(x, z + lat) - h;
      if (net.clearance(x, z) > 24) assert.ok(y > -0.68 && y < -0.5, `${x}, ${lat}: ${y.toFixed(2)}`);
      else if (Math.abs(x) > 7) assert.ok(y < -0.2 && y > -0.8, `${x}, ${lat}: ${y.toFixed(2)}`);
    }
  }
});
