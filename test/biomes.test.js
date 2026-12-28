// The four states as presets, and what is built from them.
import test from 'node:test';
import assert from 'node:assert/strict';
import { airAt, BIOME_CONFIG, blend, pickState, stateAt, STATES, stateWeights, WOODS } from '../src/biomes.js';
import { RoadNetwork } from '../src/network.js';
import { ditchAt, STRIP } from '../src/terrain.js';
import { plantsOf, PROPS, scatterProps, stretches } from '../src/verge.js';

const net = new RoadNetwork();
const only = (state) => Object.fromEntries(STATES.map((s) => [s, s === state ? 1 : 0]));

test('every preset is complete and makes sense', () => {
  const shape = (o) => Object.keys(o).sort();
  for (const [state, b] of Object.entries(BIOME_CONFIG)) {
    assert.deepEqual(shape(b), shape(BIOME_CONFIG.MS), state);
    assert.deepEqual(shape(b.ground), shape(BIOME_CONFIG.MS.ground), state);
    for (const c of [b.asphalt, b.poles.wood, b.air.tint, ...Object.values(b.ground).filter((v) => typeof v === 'string'), ...b.foreground.map((f) => f.at(-1))]) assert.match(c, /^#[0-9a-f]{6}$/);
    assert.ok(Math.abs(Object.values(b.midground.mix).reduce((a, v) => a + v) - 1) < 1e-9);
    assert.ok(WOODS[b.midground.wall]);
    assert.ok(ditchAt(only(state)).to < STRIP.end - 5 && b.profile.bank.from >= STRIP.end, 'the fine strip along the road covers the ditch, the hills have the bank');
    for (const [kind] of b.props) assert.ok(PROPS[kind]);
  }
});

test('one state turns into the next without a step', () => {
  for (const road of net.roads) for (let s = 0; s < road.length; s += 9) {
    const p = net.sample(road, s);
    const [a, b] = [stateWeights(p.x, p.z), stateWeights(p.x + 1, p.z + 1)];
    assert.ok(Math.abs(STATES.reduce((sum, k) => sum + a[k], 0) - 1) < 1e-9);
    for (const k of STATES) assert.ok(a[k] > -1e-9 && Math.abs(a[k] - b[k]) < 0.03);
  }
  assert.equal(stateWeights(200, -900).MS, 1);
  assert.equal(stateWeights(1500, -2200).TN, 1);
  assert.equal(stateAt(1500, -1100), 'AL');
  assert.equal(pickState({ MS: 0, AL: 0.5, TN: 0.5, GA: 0 }, 0.7), 'TN');
  assert.ok(airAt({ x: 1500, z: -2200 }).far > airAt({ x: 200, z: -900 }).far); // Tennessee is clearer
});

test('the states differ as they do in life', () => {
  const of = (get) => Object.fromEntries(STATES.map((s) => [s, blend(only(s), get)]));
  const ditch = of((b) => b.profile.ditch.wide);
  assert.ok(ditch.MS > ditch.AL && ditch.AL > ditch.TN);
  const bank = of((b) => b.profile.bank.high);
  assert.ok(bank.AL > 2 * Math.max(bank.MS, bank.TN, bank.GA));
  // How much the land really goes up and down, 30 to 140 m from the roads
  const spread = Object.fromEntries(STATES.map((s) => [s, []]));
  for (const road of net.roads.filter((r) => !r.city)) for (let s = 0; s < road.length; s += 40) for (const lat of [-130, -80, -45, 45, 80, 130]) {
    const p = net.sample(road, s);
    const [x, z] = [p.x - p.dz * lat, p.z + p.dx * lat];
    if (net.city.away(x, z) < 200) continue; // Atlanta is built on level ground
    const w = stateWeights(x, z);
    const state = STATES.find((k) => w[k] === 1);
    if (state) spread[state].push(Math.abs(net.getTerrainHeight(x, z) - p.h));
  }
  const mean = (list) => list.reduce((a, b) => a + b, 0) / list.length;
  const [MS, AL, TN, GA] = STATES.map((s) => mean(spread[s]));
  assert.ok(MS < GA && GA < AL && AL < TN, [MS, AL, TN, GA].map((v) => v.toFixed(2)).join(' '));
});

test('plants grow on the ground, off the pavement, the same every time', () => {
  const parts = stretches(net);
  let most = 0;
  for (const part of parts.filter((_, i) => i % 5 === 0)) {
    const plants = plantsOf(part);
    most = Math.max(most, plants.length);
    for (const p of plants) {
      assert.equal(p.y, net.getTerrainHeight(p.x, p.z));
      assert.ok(!net.near(p.x, p.z, 1.3).length && !net.land.taken(p.x, p.z), `${part.road.id} ${part.from}`);
    }
  }
  assert.ok(most > 100 && most < 500, String(most));
  assert.deepEqual(plantsOf(parts[20]), plantsOf(parts[20]));
});

test('sheds, stumps and rocks lie clear of the road, limestone mostly in Tennessee', () => {
  const found = scatterProps(net);
  for (const o of found) assert.ok(net.clearance(o.x, o.z) > 5 && !net.near(o.x, o.z, 8).length, `${o.kind} ${net.clearance(o.x, o.z)}`);
  const count = (kind) => found.filter((o) => o.kind === kind).length;
  assert.ok(count('shed') >= 8 && count('stump') > 30 && count('rock') > 60);
  const rocks = found.filter((o) => o.kind === 'rock');
  assert.ok(rocks.filter((o) => stateWeights(o.x, o.z).TN > 0.5).length > 0.8 * rocks.length); // the rest lie just across the line
  assert.ok(!found.some((o) => o.kind === 'shed' && net.nodes.some((n) => Math.hypot(n.x - o.x, n.z - o.z) < 70)));
});
