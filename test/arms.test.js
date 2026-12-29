// The arms of the driver: hands on the rim at any angle of the wheel, elbows that bend the right way, and a clear view of the dials.
import assert from 'node:assert/strict';
import test from 'node:test';
import * as THREE from 'three';
import { ARM, DriverArms, elbowOf, gripsAt, RIM, seated, TOP } from '../src/arms.js';
import { armsGeometry, cornerOf } from '../src/armsview.js';
import { VEHICLES } from '../src/garage.js';
import { SCREEN } from '../src/rearview.js';

const RAD = Math.PI / 180;
const FULL = Math.ceil(Math.max(...VEHICLES.map((v) => v.maxSteerAngle * 6 + 0.35)) / RAD); // as far as any wheel in the game turns
const turns = (step) => Array.from({ length: Math.floor((2 * FULL) / step) + 1 }, (_, i) => (i * step - FULL) * RAD);
const middle = new THREE.Vector3(RIM.x, RIM.y, 0), near = new THREE.Vector3(-Math.cos(RIM.lean), Math.sin(RIM.lean), 0);
const onRim = (at) => new THREE.Vector3(RIM.r * Math.cos(at) * Math.sin(RIM.lean), RIM.r * Math.cos(at) * Math.cos(RIM.lean), RIM.r * Math.sin(at)).add(middle);

test('the elbow is where both bones reach, on the side of the pole', () => {
  const [from, to, pole] = [new THREE.Vector3(0, 1, 0), new THREE.Vector3(0.4, 0.9, 0.05), new THREE.Vector3(0, -1, 0.3)];
  const elbow = elbowOf(from, to, pole, [0.29, 0.25]);
  assert.ok(Math.abs(elbow.distanceTo(from) - 0.29) < 1e-9 && Math.abs(elbow.distanceTo(to) - 0.25) < 1e-9);
  assert.ok(elbow.clone().sub(from.clone().lerp(to, 0.5)).dot(pole) > 0);
  const far = elbowOf(from, new THREE.Vector3(2, 1, 0), pole, [0.29, 0.25]); // out of reach: straight at it
  assert.ok(Math.abs(far.x - 0.29) < 1e-3 && Math.abs(far.y - 1) < 1e-3);
});

test('hands start at a quarter to three and turn exactly with the wheel; one of them always holds it', () => {
  const [left, right] = gripsAt(0);
  assert.ok(Math.abs(left.at + right.at) < 1e-9 && right.at > 70 * RAD && right.at < 85 * RAD);
  assert.deepEqual([left.loose, right.loose], [0, 0]);
  for (const wheel of turns(1)) {
    const [now, next] = [gripsAt(wheel), gripsAt(wheel + 0.1 * RAD)];
    const holds = now.map((hand, i) => Math.abs(next[i].at - hand.at - 0.1 * RAD) < 1e-9);
    assert.ok(holds[0] || holds[1] || holds.length && gripsAt(wheel - 0.1 * RAD).some((h, i) => Math.abs(now[i].at - h.at - 0.1 * RAD) < 1e-9), `${wheel / RAD}`);
    now.forEach((hand, i) => {
      assert.ok(Math.abs(next[i].at - hand.at) < 3 * 0.1 * RAD, 'no hand jumps');
      assert.ok(Math.abs(hand.at) > (TOP - 0.01) * RAD && Math.abs(hand.at) < 174 * RAD, 'neither over the dials nor past the bottom');
      assert.equal(Math.sign(hand.at), i ? 1 : -1, 'the arms never cross');
    });
  }
  // The pulling hand holds on for a good ninety degrees, and only then goes back for another pull
  const held = (deg) => Math.abs(gripsAt(deg * RAD)[1].at - gripsAt(0)[1].at - deg * RAD) < 1e-9;
  assert.ok(held(30) && held(92) && !held(100));
});

test('at any angle the hands are on the rim, no bone stretches, and the elbows hang down and out', () => {
  for (const seatHeight of [0, 0.23, 0.45]) {
    const arms = new DriverArms(seated({ seatHeight }));
    const last = [null, null];
    for (const wheel of turns(1)) {
      arms.solve(wheel);
      arms.sides.forEach((side, i) => {
        const { shoulder, elbow, wrist, grip, arm, thumb, back } = side;
        const where = `${(wheel / RAD).toFixed(0)}°, ${i ? 'right' : 'left'}`;
        assert.ok(grip.distanceTo(onRim(gripsAt(wheel)[i].at)) < 1e-9, where);
        assert.ok(Math.abs(shoulder.distanceTo(elbow) - ARM.upper) < 1e-6 && Math.abs(elbow.distanceTo(wrist) - ARM.fore) < 1e-6, `${where}: stretched`);
        assert.ok(shoulder.distanceTo(new THREE.Vector3(...arms.seat.shoulders, side.way * 0.19)) < 1e-9, `${where}: off the seat`);
        assert.ok(elbow.y < shoulder.y - 0.1 && elbow.y < wrist.y + 0.12, `${where}: elbow up`);
        assert.ok(elbow.z * side.way > 0.165, `${where}: elbow in the chest, ${elbow.z}`);
        const fore = wrist.clone().sub(elbow).normalize();
        assert.ok(-fore.dot(arm) > Math.cos(40 * RAD), `${where}: the wrist is bent by ${Math.acos(-fore.dot(arm)) / RAD}`);
        assert.ok(Math.abs(arm.dot(back)) < 1e-6 && Math.abs(arm.dot(thumb)) < 1e-6);
        if (last[i]) assert.ok(elbow.distanceTo(last[i].elbow) < 0.012 && Math.abs(arms.turns[i] - last[i].turn) < 0.2, `${where}: jumps`);
        last[i] = { elbow: elbow.clone(), turn: arms.turns[i] };
      });
    }
  }
});

test('low cars are for leaning back, pickups for sitting up; the shoulders stay below the eyes', () => {
  const [sedan, pickup] = [seated({ seatHeight: 0 }), seated({ seatHeight: 0.45 })];
  assert.ok(sedan.lean > pickup.lean + 0.05 && pickup.lean > 0);
  for (const v of VEHICLES) {
    const { shoulders, hips, lean } = seated(v);
    assert.ok(shoulders[1] > 0.96 && shoulders[1] < 1 && Math.abs(shoulders[0] + 0.176) < 0.01, v.slug);
    assert.ok(Math.abs(hips[1] - 0.5) < 0.012, 'on the cushion');
    assert.ok(Math.abs(Math.hypot(shoulders[0] - hips[0] , shoulders[1] - 0.1 - hips[1]) - 0.385) < 1e-9 && lean < 0.2);
  }
});

const geometry = armsGeometry({ skin: '#c69069', top: '#7e93ab' });
const posed = (arms) => Array.from({ length: geometry.attributes.position.count }, (_, i) => cornerOf(geometry, arms, i));

test('two sculpted arms in one smooth mesh of less than 1,750 triangles', () => {
  const { index, attributes: { position, normal, joint, loosened } } = geometry;
  assert.ok(index.count / 3 < 1750 && index.count / 3 > 1000, `${index.count / 3} triangles`);
  assert.ok(normal.count === position.count && position.count < (index.count / 3) * 0.75, 'corners are shared, so it is smooth');
  const arms = [0, 0];
  for (let i = 0; i < index.count; i += 3) arms[joint.getX(index.getX(i))]++;
  assert.ok(arms[0] > arms[1], 'the watch is on the left');
  let opens = 0;
  for (let i = 0; i < loosened.count; i++) if (Math.hypot(loosened.getX(i), loosened.getY(i)) > 0.02) opens++;
  assert.ok(opens > 40, 'fingers let go');
});

test('closed fingers go round the rim, not through it, and stay off the dashboard', () => {
  const arms = new DriverArms();
  for (const wheel of [0, 12, -12, 60, -90].map((d) => d * RAD)) {
    arms.solve(wheel);
    const corners = posed(arms);
    const round = [new Set(), new Set()];
    corners.forEach((p, i) => {
      const { joint } = geometry.attributes;
      if (joint.getZ(i) < 1) return;
      const v = p.clone().sub(middle);
      const high = v.dot(near);
      const out = Math.sqrt(Math.max(0, v.lengthSq() - high * high)) - RIM.r;
      const gap = Math.hypot(high, out);
      assert.ok(gap > RIM.tube - 0.002, `${(wheel / RAD).toFixed(0)}°: ${(gap * 1000).toFixed(1)} mm from the middle of the tube`);
      if (gap < 0.04) round[joint.getX(i)].add(Math.floor((Math.atan2(high, out) / Math.PI + 1) * 4) % 8);
      assert.ok(p.x < 0.47, 'clear of the instruments');
    });
    round.forEach((sides, i) => assert.ok(arms.loose[i] > 0 || sides.size >= 7, `all round the tube: ${sides.size} of 8`));
  }
});

test('from the driver\'s eye no hand covers a dial or the display, nor more than a corner of the screen', () => {
  const eye = new THREE.Vector3(-0.22, 1.18, 0);
  const face = (x, y, z, lean) => (u, v) => new THREE.Vector3(x + v * Math.sin(lean), y + v * Math.cos(lean), z + u);
  const [dials, screen] = [face(0.51, 0.834, 0, 0.4), face(0.487, 0.842, 0.4, 0.18)];
  const seen = [];
  for (const side of [-1, 1]) for (let i = 0; i < 20; i++) for (const r of [0.02, 0.035, 0.045]) seen.push(['dial', dials(side * 0.1034 + Math.cos(i * 0.314) * r, -0.001 + Math.sin(i * 0.314) * r)]);
  for (let i = 0; i < 5; i++) for (const y of [-0.02, 0, 0.02]) seen.push(['dial', dials((i - 2) * 0.018, y)]);
  for (let i = 0; i < 9; i++) for (let j = 0; j < 5; j++) seen.push(['screen', screen((i / 8 - 0.5) * SCREEN.width * 0.92, (j / 4 - 0.5) * SCREEN.height * 0.9)]);
  // What the rim hides anyway is not the hands' fault
  const free = seen.filter(([, p]) => {
    const way = p.clone().sub(eye);
    return Math.abs(eye.clone().addScaledVector(way, middle.clone().sub(eye).dot(near) / way.dot(near)).distanceTo(middle) - RIM.r) > 0.0185;
  });
  assert.ok(free.length > 150);
  const [ray, at] = [new THREE.Ray(eye.clone()), new THREE.Vector3()];
  const { array } = geometry.index;
  for (const seatHeight of [0, 0.45]) {
    const arms = new DriverArms(seated({ seatHeight }));
    for (const wheel of turns(12)) {
      const corners = posed(arms.solve(wheel));
      const hidden = { dial: 0, screen: 0 };
      const reach = corners.map((p) => p.clone().sub(eye).normalize());
      const [low, high] = [new THREE.Vector3(1, 1, 1), new THREE.Vector3(-1, -1, -1)];
      for (const v of reach) { low.min(v); high.max(v); }
      for (const [what, p] of free) {
        ray.direction.copy(p).sub(eye).normalize();
        if (ray.direction.y > high.y) continue;
        for (let i = 0; i < array.length; i += 3) if (ray.intersectTriangle(corners[array[i]], corners[array[i + 1]], corners[array[i + 2]], false, at)) { hidden[what]++; break; }
      }
      assert.equal(hidden.dial, 0, `${(wheel / RAD).toFixed(0)}°`);
      assert.ok(hidden.screen <= 1, `${(wheel / RAD).toFixed(0)}°: ${hidden.screen} of 45 points of the screen`);
      for (const p of corners) assert.ok(p.y < 0.98 + 0.06 || p.x < 0, 'below the road and the mirrors');
    }
  }
});
