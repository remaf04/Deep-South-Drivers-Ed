// How the vehicles look, as plain data: what the driver sees of their own from the seat, and the outlines that the bodies in
// coachwork.js are built from. Lengths in metres; x runs forward from the middle of the wheelbase and y up from the road.
import { OUTLINES } from './outlines.js';

/**
 * shape: hood [front, back] and trunk or bed rail [front, back] heights, the four corners of the windows
 * from the back glass's foot round to the windshield's, and sill, the lower edge, all as they appear from the seat.
 * ridges on the hood: [width, across, height]; cladding: dark plastic round the wheel arches, and rails on the roof;
 * spokes of the wheels, see spokesOf() in wheels.js; dark: their metal is.
 */
const LOOKS = {
  'ford-f150': {
    spokes: { many: 6, hub: 0.16, rim: 0.21 },
    shape: { sill: 0.5, hood: [1.13, 1.24], deck: [1.3, 1.3], cabin: [[-1.12, 1.27], [-1.0, 1.95], [0.72, 1.95], [1.42, 1.23]] },
    ridges: [[0.16, 0.72, 0.045]],
  },
  'chevrolet-silverado-1500': {
    spokes: { many: 5, hub: 0.2, rim: 0.3 },
    shape: { sill: 0.5, hood: [1.18, 1.26], deck: [1.33, 1.33], cabin: [[-1.1, 1.29], [-1.02, 1.92], [0.7, 1.92], [1.44, 1.25]] },
    ridges: [[0.34, 0.42, 0.05]],
  },
  'ram-1500': {
    spokes: { many: 5, hub: 0.24, rim: 0.17 },
    shape: { sill: 0.5, hood: [1.08, 1.24], deck: [1.29, 1.31], cabin: [[-1.2, 1.27], [-1.0, 1.95], [0.68, 1.95], [1.42, 1.23]] },
    ridges: [[0.95, 0, 0.07]],
  },
  'toyota-camry': {
    spokes: { many: 5, hub: 0.15, rim: 0.23, lean: 0.07 },
    shape: { sill: 0.28, hood: [0.79, 0.95], deck: [0.99, 0.95], cabin: [[-1.88, 0.97], [-1.12, 1.42], [0.14, 1.42], [1.0, 0.94]] },
    ridges: [[0.1, 0.55, 0.018]],
  },
  'honda-civic': {
    spokes: { many: 5, hub: 0.14, rim: 0.3, lean: -0.05 }, dark: true,
    shape: { sill: 0.26, hood: [0.77, 0.92], deck: [1.0, 0.98], cabin: [[-1.86, 0.98], [-0.92, 1.39], [0.14, 1.39], [1.04, 0.91]] },
    ridges: [],
  },
  'honda-accord': {
    spokes: { many: 6, hub: 0.13, rim: 0.18, lean: 0.07 },
    shape: { sill: 0.27, hood: [0.8, 0.94], deck: [1.0, 0.96], cabin: [[-2.02, 0.98], [-1.05, 1.425], [0.08, 1.425], [0.96, 0.93]] },
    ridges: [[0.08, 0.6, 0.02]],
  },
  'toyota-corolla': {
    spokes: { many: 5, hub: 0.17, rim: 0.2 }, dark: true,
    shape: { sill: 0.27, hood: [0.8, 0.94], deck: [1.0, 0.97], cabin: [[-1.7, 0.98], [-1.02, 1.41], [0.2, 1.41], [1.04, 0.93]] },
    ridges: [],
  },
  'toyota-rav4': {
    spokes: { many: 5, hub: 0.21, rim: 0.25 },
    shape: { sill: 0.36, hood: [1.0, 1.1], deck: [1.1, 1.1], cabin: [[-2.2, 1.09], [-1.95, 1.68], [0.4, 1.68], [1.06, 1.09]] },
    ridges: [[0.5, 0, 0.025]], cladding: 0.2,
  },
  'honda-cr-v': {
    spokes: { many: 5, hub: 0.17, rim: 0.24, lean: -0.09 },
    shape: { sill: 0.35, hood: [0.98, 1.07], deck: [1.08, 1.08], cabin: [[-2.26, 1.07], [-1.88, 1.67], [0.26, 1.67], [1.0, 1.06]] },
    ridges: [], cladding: 0.12,
  },
  'chevrolet-equinox': {
    spokes: { many: 6, hub: 0.17, rim: 0.15 },
    shape: { sill: 0.35, hood: [0.97, 1.07], deck: [1.08, 1.05], cabin: [[-2.2, 1.07], [-1.68, 1.65], [0.28, 1.65], [1.04, 1.06]] },
    ridges: [[0.3, 0.45, 0.025]], cladding: 0.1,
  },
};

/** Which of them a vehicle without a look of its own takes, stretched to its size: [look, length, height, width]. */
const LIKE = { sedan: ['toyota-camry', 4.88, 1.445, 1.84], suv: ['toyota-rav4', 4.6, 1.7, 1.855], pickup: ['ford-f150', 5.8, 1.95, 2.03] };

/** { shape, ridges, spokes, ... } of a vehicle. */
export function lookOf({ id, class: kind, length, height, width }) {
  if (LOOKS[id]) return LOOKS[id];
  const [like, l, h, w] = LIKE[kind];
  const look = LOOKS[like];
  const [x, y, z] = [length / l, height / h, width / w];
  const up = (list) => list.map((v) => v * y);
  const { sill, hood, deck, cabin } = look.shape;
  return {
    ...look, ridges: look.ridges.map(([a, b, c]) => [a * z, b * z, c]),
    shape: { sill: sill * y, hood: up(hood), deck: up(deck), cabin: cabin.map(([a, b]) => [a * x, b * y]) },
  };
}

/** Whose outlines a vehicle without any of its own takes. */
const DRAWN = { sedan: 'toyota-camry', suv: 'toyota-rav4', pickup: 'ford-f150' };
/** The vehicle that v is drawn as: [id, its length, width and height]. */
export const drawnAs = (v) => { const id = OUTLINES[v.id] ? v.id : DRAWN[v.class]; return [id, OUTLINES[id].size.slice(0, 3)]; };
/** By name and size, not by the object: CAR in garage.js is one vehicle now and another later. */
export const keyOf = (v) => [v.id, v.class, v.length, v.width, v.height, v.wheelbase, v.wheelRadius].join('|');
const known = new Map();

/** The outlines of v, stretched to its own measures: wheels, ends, height and width come out where they belong. */
export function outlineOf(v) {
  const key = keyOf(v);
  if (known.has(key)) return known.get(key);
  const o = OUTLINES[v.id] ?? OUTLINES[DRAWN[v.class]];
  const [length, width, height, wheelbase] = o.size;
  const [L, A, up, out] = [length / 2, wheelbase / 2, v.height / height, v.width / width];
  const x = (a) => Math.sign(a) * (Math.abs(a) < A ? (Math.abs(a) * v.axle) / A : v.axle + ((Math.abs(a) - A) * (v.front - v.axle)) / (L - A));
  const map = (value, f) => (typeof value[0] === 'number' ? f(value) : value.map((one) => map(one, f)));
  const side = ([a, b]) => [x(a), b * up];
  const face = ([a, b]) => [a * out, b * up];
  const all = (list, f) => Object.fromEntries(Object.entries(list).map(([k, value]) => [k, map(value, f)]));
  const end = (list) => Object.fromEntries(Object.entries(list).map(([k, value]) => [k, k === 'roof' || k === 'belt' ? value * out : k === 'slats' ? value.map((b) => b * up) : k === 'plate' ? value * up : map(value, face)]));
  const { size: _, plan, planTail, front, back, side: flank, ...lines } = o;
  const made = { ...all(lines, side), plan: map(plan, ([a, b]) => [(a * v.length) / length, b]), planTail: map(planTail, ([a, b]) => [(a * v.length) / length, b]), side: all(flank, side), front: end(front), back: end(back) };
  known.set(key, made);
  return made;
}

/** The point where a line turns upward the most on the way in from an end: the foot of a windshield or a back glass. */
export function footOf(line) {
  const turn = (i) => { const [a, b, c] = [line[i - 1], line[i], line[i + 1]]; return Math.atan2(c[1] - b[1], Math.abs(c[0] - b[0])) - Math.atan2(b[1] - a[1], Math.abs(b[0] - a[0])); };
  const roof = line.reduce((top, [, y], i) => (y > line[top][1] ? i : top), 0); // not the foot at the far end
  let best = 1;
  for (let i = 2; i < roof; i++) if (turn(i) > turn(best)) best = i;
  return line[best][0];
}

/** Where the windshield begins and ends in the middle of the car: { foot, top }, each [x, y]. */
export function windshieldOf(v) {
  const { top, front: { shield } } = outlineOf(v);
  const foot = footOf(top);
  const after = top.findIndex(([, y]) => y >= shield[0][1]);
  const [a, b] = [top[after - 1], top[after]];
  const t = (shield[0][1] - a[1]) / (b[1] - a[1]);
  return { foot: [foot, top.find(([x]) => x === foot)[1]], top: [a[0] + (b[0] - a[0]) * t, shield[0][1]] };
}
