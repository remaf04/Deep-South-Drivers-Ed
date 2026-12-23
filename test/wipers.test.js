// The wipers stay on the glass at every angle, and still clear the driver's line of sight.
import test from 'node:test';
import assert from 'node:assert/strict';
import { DRIVER_WIPERS, onGlass, OUTSIDE_WIPERS, PIVOT_Y, swingLimit } from '../src/wipers.js';

test('no part of a blade leaves the glass anywhere in the sweep', () => {
  for (const wipers of [DRIVER_WIPERS, OUTSIDE_WIPERS]) {
    const { glass, pivots, reach, rest } = wipers;
    const top = swingLimit(glass, wipers);
    assert.ok(top - rest > 1.2, `sweeps ${top - rest} rad`);
    for (let a = rest; a <= top; a += 0.005) for (const x of pivots) for (const r of [0.3, 0.6, 1]) {
      assert.ok(onGlass(glass, x + reach * r * Math.cos(a), PIVOT_Y + reach * r * Math.sin(a)), `${x} at ${a}`);
    }
  }
});

test('the driver sees the road through the cleared part', () => {
  const { glass, pivots: [x], reach } = DRIVER_WIPERS;
  const top = swingLimit(glass, DRIVER_WIPERS);
  // Straight ahead of the seat, the horizon is 0.617 m up the glass.
  for (const y of [0.4, 0.5, 0.6]) {
    const [dx, dy] = [-0.38 - x, y - PIVOT_Y];
    assert.ok(Math.hypot(dx, dy) <= reach && Math.atan2(dy, dx) < top, `${y}`);
  }
});
