// The back row: three shaped seats, headrests, belts, armrest, and what is around them. src/cockpits.js says how each
// vehicle's is, after stills of the real ones where there were any.
// Metres, in the sedan that the cab is drawn for (see src/cabin.js). Parts are [geometry, color].
import * as THREE from 'three';
import { bar } from './bodies.js';
import { shade, skin, tile, tube } from './lining.js';

const DARK = '#17191b', RUBBER = '#0d0e10', METAL = '#a9b0b5', RED = '#c42a1c';
const HALF = 0.69; // of the row's width
const MIDDLE = 0.15; // half the middle seat
const INSERT = [0.235, 0.565]; // the soft part of an outer seat, from the middle of the car
const SEAM = 0.0022; // half of one
const smooth = THREE.MathUtils.smoothstep;
/** How far a round edge falls away, this near to it. */
const roll = (near, r) => (near >= r ? 0 : r - Math.sqrt(Math.max(0, r * r - (r - near) ** 2)));

const LEAN = 0.25, TALL = 0.57;
const [UP, OUT] = [[-Math.sin(LEAN), Math.cos(LEAN)], [Math.cos(LEAN), Math.sin(LEAN)]];
/** On the seat backs: z across the car, v up from the crease, d out of them. */
const back = (z, v, d) => [-1.24 + UP[0] * v + OUT[0] * d, 0.437 + UP[1] * v + OUT[1] * d, z];
const LONG = 0.5;
/** On the seats: v from their front edge to the crease, d up. */
const cushion = (z, v, d) => [-0.735 - v, 0.355 + d - v * 0.05, z];

/** The soft middles narrow towards the top and front, and the seams across them are bowed. bow: how far, and where the pad ends. */
const eased = (place, bow, end) => (z, v, d) => {
  const a = Math.abs(z);
  const [c, half] = [(INSERT[0] + INSERT[1]) / 2, (INSERT[1] - INSERT[0]) / 2];
  const near = 1 - smooth(Math.abs(a - c), half, half + 0.06);
  const inward = a > MIDDLE + 0.02 ? (c - a) * 0.16 * near * smooth(v, end * 0.1, end * 0.8) : 0;
  const up = bow * near * Math.max(0, 1 - ((a - c) / (half * 1.25)) ** 2) * Math.sin(Math.PI * Math.min(1, Math.max(0, v / end)));
  return place(z + Math.sign(z) * inward, v + up, d);
};

/** Lines across a pad where its color or its shape changes: a seam takes two. */
const cuts = (from, to, seams, extra = []) => [...new Set([from, to, ...extra, ...seams.flatMap((s) => [s - SEAM, s, s + SEAM])])].sort((a, b) => a - b);

/** A shaped pad in one piece, colored field by field: place(z, v, depth), hue(z, v). */
function sewn(place, zs, vs, depth, hue) {
  // One more row all around closes it to the back.
  const row = (v, sunk) => [place(zs[0], v, 0), ...zs.map((z) => place(z, v, sunk ? 0 : depth(z, v))), place(zs.at(-1), v, 0)];
  const g = skin([row(vs[0], true), ...vs.map((v) => row(v, false)), row(vs.at(-1), true)]).toNonIndexed();
  const across = [zs[0], ...zs, zs.at(-1)], along = [vs[0], ...vs, vs.at(-1)];
  const fields = new Map();
  let i = 0;
  for (let r = 1; r < along.length; r++) for (let c = 0; c < across.length - 1; c++, i += 18) {
    const color = hue((across[c] + across[c + 1]) / 2, (along[r - 1] + along[r]) / 2);
    if (!fields.has(color)) fields.set(color, { position: [], normal: [] });
    for (const name of ['position', 'normal']) for (let k = i; k < i + 18; k++) fields.get(color)[name].push(g.attributes[name].array[k]);
  }
  return [...fields].map(([color, data]) => {
    const field = new THREE.BufferGeometry();
    for (const name of ['position', 'normal']) field.setAttribute(name, new THREE.Float32BufferAttribute(data[name], 3));
    return [field, color];
  });
}

/** A soft, round-edged headrest, w wide, h high and d deep. */
export function headrest(w, h, d) {
  const g = new THREE.SphereGeometry(1, 20, 12);
  const { position } = g.attributes;
  const full = (k, p) => Math.sign(k) * Math.abs(k) ** p;
  for (let i = 0; i < position.count; i++) position.setXYZ(i, (full(position.getX(i), 0.75) * d) / 2, (full(position.getY(i), 0.6) * h) / 2, (full(position.getZ(i), 0.5) * w) / 2);
  g.computeVertexNormals();
  g.deleteAttribute('uv');
  return g;
}

/** Two cup holders at the end of an armrest, at x along the car, y up. */
const cups = (x, y) => [-0.05, 0.05].flatMap((z) => [
  [new THREE.CylinderGeometry(0.034, 0.034, 0.004, 20).translate(x, y, z), RUBBER],
  [new THREE.TorusGeometry(0.035, 0.0028, 6, 24).rotateX(Math.PI / 2).translate(x, y + 0.0015, z), METAL],
]);

/**
 * layout: { trim, seat, rear } of a vehicle in src/cockpits.js; rear: {
 *   heads: 'fixed' in one with the seat backs, 'low' ones that rest on them or on 'posts', yoke: how high up a seam parts
 *   the soft middle of the seat backs, with the pleats only above it, arm: the middle one folded 'down' or 'up',
 *   belt: the color of the belts, arc: a curved seam on the outer seats' front corners }
 */
export function backrow({ trim, seat = {}, rear = {} }, kind) {
  const { heads = 'posts', arm = 'up', yoke = 0, belt = '#1b1d20' } = rear;
  const dark = shade(trim.cloth, 0.42);
  const seam = seat.stitch ?? dark;
  const side = seat.bolster ? trim.edge : shade(trim.edge, 0.94);

  // Where the seams are, across the car: the split and the edges of the soft middles, which have their own pattern
  const [from, to] = INSERT;
  const pattern = (seat.along ? seat.pleats : 0) || 0;
  const pleats = Array.from({ length: pattern }, (_, i) => from + ((to - from) * (i + 1)) / (pattern + 1));
  const right = [...cuts(MIDDLE + 0.02, HALF, [from, ...pleats, to], [MIDDLE + 0.035, MIDDLE + 0.055, ...(seat.stripes ? [0.31, 0.35, 0.45, 0.49] : [0.32, 0.4, 0.48]), 0.59, 0.63, 0.65, 0.67, 0.682])];
  const middle = [0.06, 0.11, 0.13, 0.142, MIDDLE, MIDDLE + 0.004, MIDDLE + 0.012];
  const zs = [...right, ...middle].flatMap((z) => [z, -z]).concat(0).sort((a, b) => a - b);
  const bent = (list, seams) => cuts(list[0], list.at(-1), seams, list.slice(1, -1));
  const lines = (low, high, n) => (seat.along ? [] : Array.from({ length: n }, (_, i) => low + ((high - low) * (i + 1)) / (n + 1)));
  const isSeam = (at, seams) => seams.some((s) => Math.abs(at - s) < SEAM * 1.01);

  /** Depth and color of a pad whose soft parts go from low to high. */
  const shaped = ({ deep, swell, low, high, folds, edges, pleated = () => true, parted = true, cloth = trim.cloth }) => {
    const gap = (a) => a > MIDDLE + 0.002 && a < MIDDLE + 0.018; // between two seats
    const seams = [low, high, ...folds];
    const soft = (a, v) => a > from && a < to && v > low && v < high;
    const depth = (z, v) => {
      const a = Math.abs(z);
      if (gap(a)) return parted ? deep * 0.45 : deep + swell * 0.4 - edges(v) - 0.004;
      const outer = a > MIDDLE + 0.01;
      const [inside, outside] = outer ? [a - MIDDLE - 0.018, HALF - a] : [Infinity, MIDDLE + 0.003 - a];
      // Bolsters stand out on both sides of the hollow that one sits in
      const bolster = outer ? swell * (1 - smooth(a, from - 0.02, from + 0.075) * (1 - smooth(a, to - 0.075, to + 0.02))) * smooth(v, 0.02, 0.12) : swell * 0.55;
      const stitched = outer && ((v > low && v < high && isSeam(a, [from, to])) || (a > from && a < to && isSeam(v, seams)) || (soft(a, v) && pleated(v) && isSeam(a, pleats)));
      return deep + bolster - roll(inside, 0.02) - roll(outside, outer ? 0.04 : 0.02) - edges(v) - (stitched ? 0.004 : 0);
    };
    const hue = (z, v) => {
      const a = Math.abs(z);
      if (gap(a)) return parted ? DARK : a < MIDDLE + 0.006 ? dark : side;
      if (a < MIDDLE + 0.004) return isSeam(v, [low, high]) ? seam : side;
      if (v > low - SEAM && v < high + SEAM && a > from - SEAM && a < to + SEAM) {
        if (isSeam(a, [from, to]) || isSeam(v, [low, high])) return seam;
        if ((pleated(v) && isSeam(a, pleats)) || isSeam(v, folds)) return dark;
        if (seat.stripes && ((a > 0.31 && a < 0.35) || (a > 0.45 && a < 0.49))) return seat.stripes;
        return cloth;
      }
      return side;
    };
    return { depth, hue };
  };

  const n = seat.pleats ?? 0;
  const tops = yoke ? [yoke] : lines(0.1, 0.43, n);
  const upright = shaped({ deep: 0.115, swell: 0.03, low: 0.1, high: 0.43, folds: tops, edges: (v) => roll(TALL - v, 0.05) + 0.012 * smooth(v, 0.4, 0.56), pleated: (v) => v > yoke });
  const folds = lines(0.08, 0.4, Math.min(n, 3));
  const seated = shaped({ deep: 0.135, swell: 0.02, low: 0.08, high: 0.4, folds, edges: (v) => roll(v, 0.07), pleated: (v) => !yoke || v < 0.2, parted: kind !== 'sedan', cloth: seat.sit });
  const down = arm === 'down';
  // Behind an armrest that is folded down there is a hollow in the middle seat back
  const hollow = (z, v) => down && Math.abs(z) < 0.12 && v > 0.09 && v < 0.45;
  const parts = [
    ...sewn(eased(back, 0.022, TALL), zs, bent([0, 0.03, 0.06, 0.2, 0.32, 0.48, 0.52, 0.545, 0.56, TALL], [0.1, ...tops, 0.43]), (z, v) => upright.depth(z, v) - (hollow(z, v) ? 0.055 : 0), (z, v) => (hollow(z, v) ? DARK : upright.hue(z, v))),
    ...sewn(eased(cushion, -0.03, LONG), zs, bent([0, 0.004, 0.015, 0.035, 0.065, 0.2, 0.3, 0.46, LONG], [0.08, ...folds, 0.4]), seated.depth, seated.hue),
    [new THREE.BoxGeometry(0.42, 0.1, 2 * HALF - 0.06).translate(-1.0, 0.33, 0), DARK],
  ];

  if (seat.quilt) for (const s of [-1, 1]) { // staggered hexagons, as on the front seats
    for (let j = 0; j < 5; j++) for (let i = 0; i < 5 - (j % 2); i++) {
      const [z, v] = [s * (0.4 + (i - 2 + (j % 2) / 2) * 0.062), 0.265 + (j - 2) * 0.058];
      const [x, y] = back(z, v, upright.depth(z, v) + 0.005);
      parts.push([new THREE.RingGeometry(0.03, 0.033, 6).rotateY(Math.PI / 2).rotateZ(LEAN).translate(x, y, z), seat.quilt]);
    }
  }
  if (rear.arc) for (const s of [-1, 1]) { // a double seam that curves round the front of the seat
    parts.push(...[0, 0.012].map((o) => [tube([[0.24, 0.36], [0.25, 0.14 + o], [0.33, 0.06 + o], [0.47, 0.06 + o], [0.55, 0.14 + o], [0.56, 0.36]].map(([z, v]) => cushion(s * z, v, seated.depth(z, v) + 0.0005)), 0.0016, 20), seat.stitch ?? '#c9c8c2']));
  }

  // Headrests: fixed ones grow out of the seat back, the others stand on two posts
  for (const s of [-1, 0, 1]) {
    const fixed = heads === 'fixed' && s !== 0;
    const low = heads === 'low';
    const [w, h, d] = s === 0 ? [0.2, 0.1, 0.095] : fixed ? [0.25, 0.21, 0.105] : low ? [0.27, 0.125, 0.125] : [0.265, 0.15, 0.105];
    const [x, y] = back(0, TALL + (fixed ? 0.045 : low ? h * 0.38 : s === 0 ? 0.052 : 0.075), 0.065);
    parts.push([headrest(w, h, d).rotateZ(LEAN * 0.8).translate(x, y, s * 0.4), s === 0 ? side : seat.bolster ? trim.cloth : side]);
    if (!fixed && !low) for (const p of [-1, 1]) {
      const z = s * 0.4 + p * w * 0.23;
      parts.push([bar(back(z, TALL - 0.02, 0.06), back(z, TALL + 0.05, 0.06), 0.011, 0.011), METAL], [new THREE.CylinderGeometry(0.013, 0.015, 0.012, 12).rotateZ(LEAN).translate(...back(z, TALL + 0.002, 0.06)), RUBBER]);
    }
  }

  // The armrest in the middle: folded up with a strap to pull, or down with its cup holders
  if (down) {
    const y = 0.645;
    parts.push([tile(0.36, 0.225, 0.075, 0.035, -0.99, y, 0, -0.02), side], [tile(0.13, 0.19, 0.003, 0.02, -0.885, y + 0.0755, 0, -0.02), DARK], ...cups(-0.885, y + 0.0795));
  } else {
    const [a, b] = [back(0, 0.43, 0.137), back(0, 0.375, 0.146)];
    parts.push([bar(a, b, 0.004, 0.03), DARK]);
    for (const z of [-0.115, 0.115]) parts.push([bar(back(z, 0.1, 0.1307), back(z, 0.43, 0.1307), 0.002, 0.004), dark]);
  }

  // Belts: down the outer shoulders and one for the middle, with their buckles in the crease
  const ribbon = (points, w = 0.045) => points.slice(1).map((p, i) => [bar(points[i], p, 0.003, w), belt]);
  const lying = (z0, z1) => [TALL - 0.004, 0.555, 0.54, 0.5, 0.43, 0.3, 0.12, 0.04].map((v, i) => { const z = z0 + ((z1 - z0) * i) / 7; return back(z, v, upright.depth(z, v) + 0.005); });
  for (const s of [-1, 1]) {
    parts.push(...ribbon([[-1.47, kind === 'sedan' ? 0.97 : 1.12, s * 0.665], ...lying(s * 0.612, s * 0.63)]));
    parts.push([tile(0.05, 0.03, 0.012, 0.006, ...back(s * 0.622, 0.24, upright.depth(0.622, 0.24) + 0.006), Math.PI / 2 - LEAN), METAL]); // its tongue
    parts.push([tile(0.045, 0.07, 0.03, 0.01, -1.47, kind === 'sedan' ? 0.955 : 1.105, s * 0.665), RUBBER]);
  }
  if (!down) parts.push(...ribbon(lying(0.118, 0.118), 0.036));
  for (const z of [-0.255, -0.205, 0.215, 0.265]) {
    const lean = z > 0 ? 0.02 : -0.02;
    const [foot, head] = [cushion(z, 0.4, 0.12), cushion(z + lean, 0.355, 0.205)];
    parts.push([bar(foot, head, 0.02, 0.03), DARK], [bar(head, head.map((v, i) => v + (head[i] - foot[i]) * 0.09), 0.014, 0.022), RED]);
  }
  // Tags where child seats hook in
  for (const z of [-0.5, -0.3, 0.3, 0.5]) parts.push([tile(0.018, 0.026, 0.003, 0.004, ...back(z, 0.055, upright.depth(z, 0.055) + 0.002), Math.PI / 2 - LEAN), '#d8d6cc']);
  return [...parts, ...around(trim, kind, side)];
}

/** Behind the seats, and the rear doors beside them. */
function around(trim, kind, side) {
  const parts = [];
  if (kind === 'sedan') { // the shelf: loudspeakers, covers of the anchors, the brake light in the window
    for (const s of [-1, 1]) parts.push([tile(0.16, 0.26, 0.006, 0.05, -1.6, 0.953, s * 0.43), DARK], ...[-0.05, -0.025, 0, 0.025, 0.05].map((x) => [new THREE.BoxGeometry(0.004, 0.002, 0.22).translate(-1.6 + x, 0.96, s * 0.43), '#34383b']));
    for (const z of [-0.4, 0, 0.4]) parts.push([tile(0.05, 0.045, 0.006, 0.01, -1.46, 0.953, z), shade(side, 0.6)]);
    parts.push([tile(0.07, 0.24, 0.035, 0.015, -1.77, 0.953, 0), RUBBER]);
  }
  if (kind === 'pickup') for (const z of [-0.23, 0.23]) parts.push([bar([-1.71, 0.93, z], [-1.42, 1.37, z], 0.012, 0.018), RUBBER]); // the window in the back slides open
  if (kind === 'suv') for (const s of [-1, 1]) parts.push([tile(0.05, 0.032, 0.014, 0.008, ...back(s * 0.6, TALL - 0.004, 0.035)), RUBBER]); // to fold them down
  for (const s of [-1, 1]) {
    const z = s * 0.783;
    parts.push(
      [new THREE.BoxGeometry(0.13, 0.62, 0.014).translate(-0.395, 0.59, z), DARK], // the foot of the middle pillar, between the doors
      [new THREE.BoxGeometry(0.11, 0.024, 0.022).translate(-0.56, 0.772, z), METAL],
      [new THREE.BoxGeometry(0.13, 0.044, 0.01).translate(-0.56, 0.772, z), RUBBER],
      [new THREE.CylinderGeometry(0.06, 0.06, 0.012, 22).rotateX(Math.PI / 2).translate(-0.62, 0.46, s * 0.786), RUBBER],
      [new THREE.TorusGeometry(0.061, 0.0035, 6, 22).translate(-0.62, 0.46, s * 0.779), METAL],
      [tile(0.055, 0.03, 0.006, 0.006, -0.62, 0.684, s * 0.757), RUBBER], // window switch
    );
  }
  return parts;
}
