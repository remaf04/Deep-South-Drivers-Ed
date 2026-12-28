// Tips before maneuvers: the right one, at the right moment, and never too often.
import assert from 'node:assert/strict';
import test from 'node:test';
import { marks } from '../src/aims.js';
import { useVehicle, VEHICLES } from '../src/garage.js';
import { RoadNetwork } from '../src/network.js';
import { Guide, TIPS, upcoming } from '../src/tips.js';

const net = new RoadNetwork();
const none = { parking: null };
/** On a road, at s, in a lane. */
function on(road, s, lane = 0, more = {}) {
  const p = net.lanePose(net.road[road], s, 1, lane);
  return { player: { x: p.x, z: p.z, dx: p.dx, dz: p.dz, speed: 12, signal: null, ...more }, place: net.locate(p.x, p.z, { x: p.dx, z: p.dz }), cars: [], net, hazards: none, trip: null, drills: null };
}
/** Hold a situation for some seconds; the ids of the tips that came up. */
function hold(guide, state, seconds, options) {
  const ids = [];
  let last = null;
  for (let t = 0; t < seconds; t += 0.05) { const tip = guide.update(0.05, state, options); if (tip && tip !== last) ids.push(tip.id); last = tip; }
  return ids;
}
const open = on('interstate', 700, 1);

test('nothing is said on an open road', () => {
  assert.equal(upcoming(open), null);
  assert.deepEqual(hold(new Guide(), open, 60), []);
});

test('each maneuver has its tip', () => {
  const ahead = net.lanePose(net.road.interstate, 725, 1, 1);
  const car = { x: ahead.x, z: ahead.z, heading: Math.atan2(ahead.dz, ahead.dx), length: 4.7, v: 0 };
  assert.equal(upcoming({ ...open, cars: [car] }), 'behind');
  assert.equal(upcoming({ ...open, cars: [{ ...car, v: 20 }] }), null, 'a car that is moving');
  assert.equal(upcoming(on('interstate', 700, 1, { signal: 'left', speed: 25 })), 'lane');
  assert.equal(upcoming({ ...open, player: { ...open.player, speed: -1 } }), 'backing');
  assert.equal(upcoming({ ...open, hazards: { parking: {} } }), 'parallel');
  const stop = net.roads.map((r) => on(r.id, r.length - 32)).find((s) => s.place?.control === 'stop' && s.place.toStopLine > 8 && s.place.toStopLine < 45);
  assert.equal(upcoming(stop), 'line');
  assert.equal(upcoming(on('interstate', net.road.interstate.work.line + 10, 0)), 'narrow');
});

test('steps of the lots', () => {
  const at = (step, speed = 3) => ({ ...open, player: { ...open.player, x: 0, z: 0, speed }, drills: { step: { target: [10, 0], ...step }, bars: { a: {} } } });
  assert.equal(upcoming(at({ id: 'line', bar: 'a' })), 'line');
  assert.equal(upcoming(at({ id: 'reverse' }, 0)), 'backing');
  assert.equal(upcoming(at({ id: 'bay' })), 'parallel');
  assert.equal(upcoming(at({ id: 'pullover' })), 'curb');
  assert.equal(upcoming(at({ id: 'forward', target: [90, 0] })), null, 'still far off');
});

test('not too often, never over something more important, and off when switched off', () => {
  const signal = on('interstate', 700, 1, { signal: 'left', speed: 25 });
  assert.equal(hold(new Guide(), signal, 60).length, 1);
  assert.equal(hold(new Guide(), signal, 1000).length, 3, 'three times in one drive');
  assert.equal(hold(new Guide(), signal, 60, { on: false }).length, 0);
  assert.equal(hold(new Guide(), signal, 60, { busy: true }).length, 0);
  const guide = new Guide();
  hold(guide, signal, 3);
  assert.equal(guide.update(0.05, signal, { busy: true }), null, 'makes way');
  assert.ok(guide.update(0.05, signal), 'and comes back');
  const two = new Guide();
  let shown = 0;
  for (let t = 0; t < 30; t += 0.05) if (two.update(0.05, Math.floor(t / 3) % 2 ? signal : { ...open, hazards: { parking: {} } })) shown += 0.05;
  assert.ok(shown < 15, `${shown.toFixed(0)} s of 30 taken up by tips`);
});

test('short enough to read, in every vehicle, with marks that exist', () => {
  for (const { slug } of VEHICLES) {
    useVehicle(slug);
    for (const [id, tip] of Object.entries(TIPS)) {
      for (const seat of ['inside', 'outside']) {
        const text = tip[seat]();
        assert.ok(text.length < 125 && !/undefined|NaN|\.$/.test(text), `${id} ${seat}: ${text}`);
        assert.equal(/yellow mark/.test(text), seat === 'inside' && tip.marks.length > 0, `${id} ${seat}`);
      }
      assert.ok(tip.marks.every((m) => marks()[m]));
    }
  }
  const signal = on('interstate', 700, 1, { signal: 'left', speed: 25 });
  const guide = new Guide();
  hold(guide, { ...signal, hazards: { parking: {} } }, 3, { inside: false });
  assert.deepEqual(guide.tip.marks, [], 'no marks to see from outside');
});
