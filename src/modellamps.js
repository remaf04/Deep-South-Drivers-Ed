// Lamps of a loaded body: the glass of the model itself, lit. The file says where they are, in metres on our car:
// tail and head: [from, to] across from the middle and [from, to] in height; high: [half its width, from, to], if any.
import * as THREE from 'three';

const NARROW = 0.3; // m: a tail lamp this slim is split from top to bottom, a wider one from the outside in

/** What is left of a shape on one side of a plane. */
const cut = (shape, axis, limit, way) => shape.flatMap((p, i) => {
  const q = shape[(i + 1) % shape.length];
  const [here, next] = [p, q].map((c) => (c[axis] - limit) * way >= 0);
  return [...(here ? [p] : []), ...(here !== next ? [p.clone().lerp(q, (limit - p[axis]) / (q[axis] - p[axis]))] : [])];
});

/** The same lists as lampBoxes() in bodies.js, each with the shape of its glass. none: nothing was found there. */
export function modelLamps({ parts, lamps: { tail, head, high } }, { front }) {
  /** end: 1 for the front, -1 for the back; reach: how far forward or back the piece must begin. */
  const pick = (end, [z0, z1, y0, y1], reach = front - 0.75) => {
    const points = [];
    let tip = front - 0.1;
    let found = 0;
    const corners = [0, 1, 2].map(() => new THREE.Vector3());
    for (const { geometry: { attributes: { position }, index }, material, tinted } of parts) {
      if (tinted || material.name === 'glass') continue;
      for (let i = 0; i < index.count; i += 3) {
        if (position.getX(index.getX(i)) * end < reach) continue;
        corners.forEach((c, k) => c.fromBufferAttribute(position, index.getX(i + k)));
        if (corners.some((c) => c.x * end < reach)) continue;
        let shape = corners;
        for (const [axis, limit, way] of [['y', y0, 1], ['y', y1, -1], ['z', z0, 1], ['z', z1, -1]]) shape = shape.length ? cut(shape, axis, limit, way) : shape;
        for (let k = 2; k < shape.length; k++) {
          for (const c of [shape[0], shape[k - 1], shape[k]]) { points.push(c.x, c.y, c.z); found = Math.max(found, c.x * end); }
        }
      }
    }
    if (points.length) tip = found - 0.12;
    const at = [0, 0, 0.3, end * tip, (y0 + y1) / 2, (z0 + z1) / 2];
    return Object.assign(at, { none: !points.length, geometry: new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute(points, 3)) });
  };
  const side = (s, [a, b, ...up]) => (s > 0 ? [a, b, ...up] : [-b, -a, ...up]);
  const slim = tail[1] - tail[0] < NARROW;
  const share = ([a, b, c, d], from, to, upright) => (upright ? [a, b, c + (d - c) * from, c + (d - c) * to] : [a + (b - a) * from, a + (b - a) * to, c, d]);
  const both = (end, box) => [-1, 1].map((s) => pick(end, side(s, box)));
  const turn = (s) => [pick(-1, side(s, share(tail, slim ? 0.68 : 0.6, 1, slim))), pick(1, side(s, share(head, 0.72, 1)))];
  return {
    head: both(1, head), brake: both(-1, tail), left: turn(-1), right: turn(1),
    reverse: both(-1, share(tail, 0, slim ? 0.3 : 0.35, slim)),
    high: high ? pick(-1, [-high[0], high[0], high[1], high[2]], 0.3) : pick(-1, [0, 0, 0, 0]),
  };
}
