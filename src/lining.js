// The roof and the pillars from inside: molded trim, sun visors, console, handles, and what stands between the windshield
// pillar and the side mirror. src/cockpits.js says how each vehicle's are, after photos of the real ones.
// Metres, in the sedan that the cab is drawn for (see src/cabin.js). Parts are [geometry, color].
import * as THREE from 'three';
import { bar } from './bodies.js';

const DARK = '#17191b', RUBBER = '#0d0e10', METAL = '#a9b0b5';
const lerp = (a, b, t) => a + (b - a) * t;
const ease = (a, b, x) => THREE.MathUtils.smoothstep(x, a, b);
export const shade = (color, by) => `#${new THREE.Color(color).multiplyScalar(by).getHexString()}`;

/** How far from the middle the side windows are at this height; the pillars lean in with them. */
const LEAN = 0.1856;
const window = (y) => 0.838 - (y - 0.77) * LEAN;
/** The front edge of the windshield pillar, t = 0 at the dashboard and 1 at the roof. */
const FOOT = [0.962, 0.765], HEAD = [0.312, 1.385];
const [ALONG, ACROSS] = (() => { const [x, y] = [HEAD[0] - FOOT[0], HEAD[1] - FOOT[1]]; const l = Math.hypot(x, y); return [[x / l, y / l], [-y / l, x / l]]; })();
const edgeAt = (x) => FOOT[1] + ((FOOT[0] - x) * (HEAD[1] - FOOT[1])) / (FOOT[0] - HEAD[0]);

/** Everything here is made for the right side, +z; the left one is its mirror image. */
function mirrored(g) {
  const flat = g.index ? g.toNonIndexed() : g.clone();
  for (const { array } of [flat.attributes.position, flat.attributes.normal]) {
    for (let i = 0; i < array.length; i += 9) {
      for (let k = 0; k < 3; k++) [array[i + 3 + k], array[i + 6 + k]] = [array[i + 6 + k], array[i + 3 + k]];
      for (let k = 2; k < 9; k += 3) array[i + k] *= -1;
    }
  }
  return flat;
}

/** A smooth skin over rows of points; closed: each row is a ring. */
export function skin(rows, closed = false) {
  const n = rows[0].length;
  const index = [];
  for (let i = 1; i < rows.length; i++) for (let k = 0; k < (closed ? n : n - 1); k++) {
    const [a, b, c, d] = [(i - 1) * n + k, (i - 1) * n + ((k + 1) % n), i * n + k, i * n + ((k + 1) % n)];
    index.push(a, c, b, b, c, d);
  }
  const g = new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute(rows.flat(2), 3)).setIndex(index);
  g.computeVertexNormals();
  return g;
}

/** A flat tile with round corners: deep along the car, across it, thick, its underside at y; tilt lifts its back. */
export function tile(deep, across, thick, r, x, y, z, tilt = 0) {
  const e = Math.min(0.004, thick * 0.4);
  const [a, b] = [deep / 2 - e, across / 2 - e];
  const c = Math.min(r, a, b);
  const s = new THREE.Shape();
  s.moveTo(-a + c, -b).lineTo(a - c, -b).quadraticCurveTo(a, -b, a, -b + c).lineTo(a, b - c).quadraticCurveTo(a, b, a - c, b)
    .lineTo(-a + c, b).quadraticCurveTo(-a, b, -a, b - c).lineTo(-a, -b + c).quadraticCurveTo(-a, -b, -a + c, -b);
  return new THREE.ExtrudeGeometry(s, { depth: thick - 2 * e, bevelSize: e, bevelThickness: e, bevelSegments: 2, curveSegments: 4 })
    .translate(0, 0, e).rotateX(-Math.PI / 2).rotateZ(-tilt).translate(x, y, z);
}

/** A panel along the side windows, given from the side as [x, y], so thick towards the middle of the car. */
function leaf(points, thick, soft = 0.008) {
  const g = new THREE.ExtrudeGeometry(new THREE.Shape(points.map(([x, y]) => new THREE.Vector2(x, y))), { depth: thick - 2 * soft, bevelSize: soft, bevelOffset: -soft, bevelThickness: soft, bevelSegments: 3 });
  return g.translate(0, 0, soft - thick).applyMatrix4(new THREE.Matrix4().set(1, 0, 0, 0, 0, 1, 0, 0, 0, -LEAN, 1, window(0), 0, 0, 0, 1));
}

/** Through these points, as thick as r. */
export const tube = (points, r, steps = 18) => new THREE.TubeGeometry(new THREE.CatmullRomCurve3(points.map((p) => new THREE.Vector3(...p))), steps, r, 8);

/** The windshield pillar: wide at the dashboard, where it flows out over it, and round towards the driver. slim: for the far side. */
function pillar(slim) {
  const section = [[0, -0.3], [0, 0.25], [0.08, 0.6], [0.26, 0.9], [0.5, 1], [0.76, 0.86], [0.95, 0.48], [1, 0], [1, -0.3]].reverse();
  const size = (t) => {
    const flow = Math.max(0, 1 - t / 0.2) ** 2;
    return { wide: (lerp(0.082, 0.07, Math.min(1, t * 2)) + 0.012 * ease(0.75, 1, t)) * slim + 0.03 * flow, deep: 0.036 + 0.006 * ease(0.7, 1, t) + 0.04 * flow, ahead: -0.022 * flow };
  };
  const at = (t, a, b) => {
    const { wide, deep, ahead } = size(t);
    const [x, y] = [0, 1].map((k) => lerp(FOOT[k], HEAD[k], t) + ACROSS[k] * (ahead + a * (wide - ahead)));
    return [x, y, window(y) - b * deep];
  };
  const rows = Array.from({ length: 19 }, (_, i) => { const t = -0.05 + (i / 18) * 1.1; return section.map(([a, b]) => at(t, a, b)); });
  return { skin: skin(rows, true), at };
}

/** Lies on the pillar at t: a disc or a plate, facing the driver. */
function on(at, g, t, a, up = 0.002) {
  const [p, along, across] = [at(t, a, 1), at(t + 0.03, a, 1), at(t, a + 0.2, a > 0.5 ? 0.92 : 1.02)].map((v) => new THREE.Vector3(...v));
  const u = along.sub(p).normalize();
  const n = new THREE.Vector3().crossVectors(across.sub(p), u).normalize();
  if (n.z > 0) n.negate();
  const v = new THREE.Vector3().crossVectors(n, u);
  return g.applyMatrix4(new THREE.Matrix4().makeBasis(u, v, n).setPosition(p.addScaledVector(n, up)));
}
const round = (r, deep) => new THREE.CylinderGeometry(r, r, deep, 20).rotateX(Math.PI / 2);

/** A small loudspeaker behind its grille: [the rim, the mesh]. */
const speaker = (place, color) => [[place(round(0.031, 0.01), 0), color], [place(round(0.025, 0.004), 0.005), RUBBER], [place(new THREE.TorusGeometry(0.013, 0.0016, 6, 18), 0.0075), '#3a3e42']];

/** One side of the car, as if it were the right one. driver: it is the left one. */
function flank({ trim, roof }, kind, driver) {
  const { corner = 'panel', speakers = null, grips = 'right', cap = false, handles = 'right' } = roof;
  const parts = [];
  const { skin: post, at } = pillar(driver ? 1 : 0.8);
  parts.push([post, trim.pillar]);
  if (cap) parts.push([on(at, tile(0.055, 0.026, 0.004, 0.006, 0, 0, 0).rotateX(Math.PI / 2), 0.15, 0.4), shade(trim.pillar, 0.86)]);
  if (speakers === 'pillar') parts.push(...speaker((g, up) => on(at, g, 0.17, 0.46, up + 0.003), shade(trim.pillar, 0.88)));
  parts.push([on(at, tile(0.045, 0.02, 0.003, 0.005, 0, 0, 0).rotateX(Math.PI / 2), 0.8, 0.45, 0.001), shade(trim.pillar, 0.9)]); // where the airbag is
  if (roof.grab === 'both' || (roof.grab === 'right' && !driver)) { // to climb up by
    const [from, to] = [0.24, 0.6];
    const stand = [[0, 0.8], [0.06, 1.75], [0.25, 2.05], [0.5, 2.1], [0.75, 2.05], [0.94, 1.75], [1, 0.8]];
    parts.push([tube(stand.map(([k, out]) => at(lerp(from, to, k), 0.52, out)), 0.0125, 24), shade(trim.pillar, 0.92)]);
    if (grips) parts.push([tube([0.22, 0.4, 0.6, 0.78].map((k) => at(lerp(from, to, k), 0.52, 2.08)), 0.0142, 12), roof.grip ?? shade(trim.pillar, 0.84)]);
  }
  // Rubber along the side window, and the black frame over the doors
  const [low, high] = [at(0.02, 1.03, 0.1), at(0.78, 1.03, 0.1)];
  const roofline = 1.352;
  const meets = low[0] + ((roofline - low[1]) * (high[0] - low[0])) / (high[1] - low[1]); // the corner itself, before it is rounded
  const bend = Array.from({ length: 9 }, (_, i) => { const t = i / 8; return [0, 1].map((k) => (1 - t) ** 2 * high[k] + 2 * t * (1 - t) * [meets, roofline][k] + t * t * [meets - 0.16, roofline][k]); });
  const line = [low.slice(0, 2), ...bend, [-0.4, roofline], [-1.1, roofline]];
  parts.push([tube(line.map(([x, y]) => [x, y, window(y) - 0.006]), 0.008, 48), RUBBER]);
  const seam = bend.at(-1)[0]; // the pillar's trim goes round the corner, and the roof's on from there
  parts.push([leaf([...bend, [seam, 1.392], [0.285, 1.392], [high[0] + 0.012, high[1] + 0.012]], 0.03, 0.01), trim.pillar]);
  parts.push([leaf([[seam, roofline], [-1.36, roofline], [-1.36, 1.392], [seam, 1.392]], 0.03, 0.01), trim.lining]);

  // Before the mirror: a black panel in the corner of the window, or a small fixed window with a bar behind it
  const end = driver ? 0.6 : 0.685;
  const top = edgeAt(end) - (driver ? 0.075 : 0.06);
  if (corner === 'panel') {
    parts.push([leaf([[0.93, 0.74], [0.93, 0.8], [end + 0.012, top + 0.01], [end, top - 0.004], [end, 0.76]], 0.024), DARK]);
    if (speakers === 'corner') {
      const y = (edgeAt(end + 0.075) + 0.83) / 2 - 0.035;
      parts.push(...speaker((g, up) => g.scale(0.85, 0.85, 1).rotateX(Math.PI).translate(end + 0.05, y, window(y) - 0.024 - up), '#24272a'));
    }
  } else {
    parts.push([bar([end + 0.008, 0.78, window(0.78) - 0.008], [end + 0.008, top + 0.01, window(top) - 0.008], 0.024, 0.02), DARK], [bar([end + 0.034, 0.78, window(0.78) - 0.004], [end + 0.034, top - 0.01, window(top) - 0.004], 0.008, 0.012), RUBBER]);
  }

  // Between the doors, with the belt
  parts.push([leaf([[-0.29, 0.84], [-0.312, 1.1], [-0.306, 1.27], [-0.25, 1.385], [-0.52, 1.385], [-0.472, 1.27], [-0.468, 1.1], [-0.5, 0.84]], 0.042, 0.012), trim.pillar]);
  const belt = (x, y, out) => [x, y, window(y) - out];
  parts.push(
    [bar(belt(-0.39, 1.31, 0.043), belt(-0.39, 1.17, 0.043), 0.013, 0.004), RUBBER], // it slides up and down in this
    [bar(belt(-0.39, 1.272, 0.05), belt(-0.39, 1.222, 0.05), 0.042, 0.016), DARK],
    [bar(belt(-0.39, 1.232, 0.062), belt(-0.41, 0.6, 0.05), 0.045, 0.004), DARK],
  );

  // The back
  parts.push([bar([-1, 0.88, window(0.88) - 0.01], [-1, 1.37, window(1.37) - 0.01], 0.028, 0.02), DARK]); // in the rear door's window
  parts.push([leaf(kind === 'suv' ? [[-1.03, 0.86], [-1.045, 1.12], [-1.0, 1.385], [-1.23, 1.385], [-1.19, 1.12], [-1.2, 0.86]]
    : kind === 'pickup' ? [[-1.2, 0.86], [-1.18, 1.2], [-1.1, 1.385], [-1.38, 1.385], [-1.8, 0.88], [-1.76, 0.84]]
      : [[-1.5, 0.88], [-1.36, 1.02], [-1.22, 1.24], [-1.08, 1.385], [-1.38, 1.385], [-1.83, 0.9]], 0.05, 0.014), trim.pillar]);

  // Handles over the doors; the driver has the wheel to hold on to
  const hold = (x) => [tube([[-0.1, 1.374, 0.7], [-0.088, 1.35, 0.682], [-0.05, 1.338, 0.672], [0.05, 1.338, 0.672], [0.088, 1.35, 0.682], [0.1, 1.374, 0.7]].map(([dx, y, z]) => [x + dx, y, z]), 0.0105), shade(trim.lining, 0.86)];
  if (!driver || handles === 'all') parts.push(hold(0.06));
  parts.push(hold(-0.8));
  return driver ? parts.map(([g, color]) => [mirrored(g), color]) : parts;
}

const EDGE = 0.722; // half the width of the roof lining
/** The molded lining: higher in the middle, and rolled down to the windshield, the doors and the back. */
function ceiling(back) {
  const front = 0.316;
  const y = (x, z) => 1.374 + 0.036 * ease(0, 0.17, EDGE - Math.abs(z)) * ease(0, 0.13, front - x) * ease(0, 0.12, x - back);
  const across = [-1, -0.985, -0.95, -0.9, -0.85, -0.8, -0.6, -0.3, 0, 0.3, 0.6, 0.8, 0.85, 0.9, 0.95, 0.985, 1];
  const steps = [0, 0.015, 0.03, 0.05, 0.075, 0.1, 0.13];
  const xs = [...steps.map((s) => front - s), ...Array.from({ length: 8 }, (_, i) => lerp(front - 0.13, back + 0.13, (i + 1) / 9)), ...steps.toReversed().map((s) => back + s)];
  return skin(xs.map((x) => across.map((k) => [x, y(x, k * EDGE), -k * EDGE])));
}

/**
 * Roof and pillars. trim: { lining, pillar }, roof: {
 *   corner: 'panel' or 'window' between the pillar and the mirror, speakers: on the 'pillar' or in the 'corner',
 *   grab: handles on the windshield pillars, 'both' or 'right', grip: the color of their rubber, cap: a lid at their foot,
 *   console: [its size across the car, color], handles: over 'all' the doors or not the driver's, glass: a glass roof }
 * back: where the lining ends.
 */
export function lining({ trim, roof = {} }, kind, { seat, back = -1.36 }) {
  const { console: [across, dark] = [0.17, null], glass = false } = roof;
  const box = dark ?? shade(trim.lining, 0.88);
  const parts = [
    [ceiling(back), trim.lining],
    [tube([[0.316, 1.379, -0.72], [0.316, 1.379, 0], [0.316, 1.379, 0.72]], 0.0125, 2), shade(trim.lining, 0.94)], // over the windshield
    [bar([0.327, 1.374, -0.72], [0.327, 1.374, 0.72], 0.012, 0.012), DARK], // and its seal
    // Console with two lamps
    [tile(0.17, across, 0.022, 0.03, 0.18, 1.361, 0), box],
    ...[-1, 1].map((side) => [tile(0.05, across * 0.27, 0.003, 0.01, 0.142, 1.3595, side * across * 0.3), '#efe9d6']),
    [tile(0.03, across * 0.26, 0.003, 0.006, 0.142, 1.3595, 0), RUBBER],
    [tile(0.055, across * 0.62, 0.002, 0.01, 0.212, 1.3602, 0), shade(box, 0.82)], // for the sunglasses
    // The lamp over the back seat
    [tile(0.1, 0.15, 0.014, 0.02, -0.6, 1.399, 0), shade(trim.lining, 0.9)],
    [tile(0.06, 0.1, 0.004, 0.012, -0.6, 1.3965, 0), '#efe9d6'],
  ];
  for (const side of [-1, 1]) {
    const z = side * -seat;
    parts.push(
      [tile(0.172, 0.43, 0.017, 0.035, 0.188, 1.3585, z, 0.03), shade(trim.lining, 0.93)], // sun visor, folded up
      [tile(0.03, 0.17, 0.0015, 0.002, 0.225, 1.3565, z + side * 0.02, 0.03), '#d6d3c6'], // its label
      [tile(0.03, 0.035, 0.0017, 0.002, 0.225, 1.3562, z + side * 0.125, 0.03), '#d9b64a'],
      [tile(0.03, 0.022, 0.024, 0.006, 0.25, 1.356, z - side * 0.225), shade(trim.lining, 0.8)], // what holds it
      ...flank({ trim, roof }, kind, side < 0),
    );
  }
  if (glass) parts.push([tile(0.62, 0.86, 0.012, 0.05, -0.36, 1.4, 0), RUBBER], [tile(0.56, 0.78, 0.012, 0.04, -0.36, 1.396, 0), '#3d4d58']);
  return parts;
}
