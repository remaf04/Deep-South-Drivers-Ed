// The rendering pass: what of it can be checked without a screen.
import test from 'node:test';
import assert from 'node:assert/strict';
import { RoadNetwork } from '../src/network.js';
import { FOV, rush } from '../src/views.js';
import { onGravel } from '../src/effects.js';

test('the view widens by 2 to 4 degrees at highway speed, and not in town', () => {
  for (const view of ['chase', 'cockpit', 'wide', 'hood', 'bumper']) {
    assert.equal(rush(view, 0), 0);
    assert.equal(rush(view, 45), 0);
    assert.ok(rush(view, 70) >= 2 && rush(view, 70) <= 4, view);
    assert.equal(rush(view, 120), rush(view, 70));
    let last = 0;
    for (let mph = 45; mph <= 75; mph++) {
      const now = rush(view, mph);
      assert.ok(now >= last && now - last < 0.25, `${view} at ${mph}: no jump`);
      last = now;
    }
  }
  assert.ok(rush('cockpit', 70) < rush('chase', 70));
  assert.equal(rush('orbit', 70), 0);
  assert.ok(Object.keys(FOV).every((view) => Number.isFinite(rush(view, 60))));
});

test('dust rises from the shoulder, never from pavement, bridges or open country', () => {
  const net = new RoadNetwork();
  const at = (id, s, lat) => { const p = net.sample(net.road[id], s); return onGravel(net, p.x - p.dz * lat, p.z + p.dx * lat); };
  const { us82, interstate } = net.road;
  assert.equal(at('us82', 1700, 1.8), false, 'in the lane');
  assert.equal(at('us82', 1700, us82.paved - 0.1), false, 'on the paved shoulder');
  assert.equal(at('us82', 1700, us82.paved + 0.6), true, 'just off it, right');
  assert.equal(at('us82', 1700, -us82.paved - 0.6), true, 'and left');
  assert.equal(at('interstate', 1500, interstate.paved + 0.8), true);
  assert.equal(at('us82', 1700, us82.paved + 40), false, 'far out in the field');
  const span = net.land.spans[0];
  assert.equal(at(span.road.id, (span.from + span.to) / 2, span.road.paved + 0.5), false, 'at the edge of a bridge');
});
