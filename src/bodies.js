// The bodywork of the ten vehicles. A body is drawn as a row of cross-sections from tail to nose, so that it
// bulges, tapers and rounds off; lamps, grilles and bumpers are beveled pieces bent to follow it.
// All in metres: +x forward from the middle of the wheelbase, y up from the road, +z right.
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { FINISH } from './surfaces.js';

export const GLASS = '#1f2a31', DARK = '#17191b';
const BLACK = '#090a0b';
const CHROME = new Set(['#a9aeb2', '#b9bfc3', '#c3c9cd', '#8d9499', '#a9b0b5']);

/** One color all over, with the finish that goes with it in alpha (see FINISH in surfaces.js). */
export function paint(g, color, finish = color === GLASS ? 'glass' : CHROME.has(color) ? 'chrome' : 'matte') {
  const flat = g.index ? g.toNonIndexed() : g;
  const c = new THREE.Color(color);
  const { count } = flat.attributes.position;
  const data = new Float32Array(count * 4);
  for (let i = 0; i < count; i++) data.set([c.r, c.g, c.b, FINISH[finish]], i * 4);
  flat.setAttribute('color', new THREE.BufferAttribute(data, 4));
  flat.deleteAttribute('uv');
  return flat;
}
/**
 * Everything on a vehicle that keeps its own color, with its wheels, each { g, x, r }: a shape round its hub at x along the
 * vehicle, r above the ground. hubs: which corners roll, for rolling().
 */
export function onWheels(rest, wheels) {
  let from = rest.reduce((n, g) => n + g.attributes.position.count, 0);
  const hubs = wheels.map(({ g, x, r }) => { const { count } = g.attributes.position; from += count; return { from: from - count, count, x, r }; });
  return { fixed: mergeGeometries([...rest, ...wheels.map(({ g }) => g)]), hubs };
}
/** Tells every corner of g the hub it rolls round, (x, r), or (0, 0) for none. */
export function rolling(g, hubs = []) {
  const data = new Float32Array(g.attributes.position.count * 2);
  for (const { from, count, x, r } of hubs) for (let i = from; i < from + count; i++) data.set([x, r], i * 2);
  return g.setAttribute('hub', new THREE.BufferAttribute(data, 2));
}
export const box = (w, h, d, x, y, z, color) => paint(new THREE.BoxGeometry(w, h, d).translate(x, y, z), color);

const UP = new THREE.Vector3(0, 1, 0);
/** A bar between two points: w along the car, d across it. */
export function bar(a, b, w, d) {
  const [from, to] = [new THREE.Vector3(...a), new THREE.Vector3(...b)];
  const line = to.clone().sub(from);
  return new THREE.BoxGeometry(w, line.length(), d)
    .applyQuaternion(new THREE.Quaternion().setFromUnitVectors(UP, line.normalize()))
    .translate(...from.add(to).multiplyScalar(0.5).toArray());
}

/** A block with beveled edges, long across the car. steps: how often it can bend on the way. */
export function beveled(deep, tall, across, r = 0.02, { steps = 1, segments = 2, bevel = true } = {}) {
  if (!bevel) return new THREE.BoxGeometry(deep, tall, across, 1, 1, steps).toNonIndexed();
  const e = Math.min(r, deep * 0.49, tall * 0.49, across * 0.49);
  const [a, b] = [deep / 2 - e, tall / 2 - e];
  const outline = new THREE.Shape([[-a, -b], [a, -b], [a, b], [-a, b]].map(([x, y]) => new THREE.Vector2(x, y)));
  return new THREE.ExtrudeGeometry(outline, { depth: across - 2 * e, steps, bevelEnabled: true, bevelThickness: e, bevelSize: e, bevelSegments: segments }).translate(0, 0, e - across / 2);
}

const clamp = (x, a = 0, b = 1) => Math.max(a, Math.min(b, x));
const ease = (a, b, x) => { const t = clamp((x - a) / (b - a)); return t * t * (3 - 2 * t); };
const lerp = (a, b, t) => a + (b - a) * t;
/** Along a broken line of [x, y] points in order of x. */
const along = (line, x) => {
  if (x <= line[0][0]) return line[0][1];
  for (let i = 1; i < line.length; i++) if (x <= line[i][0]) return lerp(line[i - 1][1], line[i][1], (x - line[i - 1][0]) / (line[i][0] - line[i - 1][0]));
  return line.at(-1)[1];
};

/** A sheet of points[row][column] as triangles, facing along (row to row) x (column to column). */
function sheet(points, flip = false) {
  const position = [];
  for (let i = 0; i + 1 < points.length; i++) {
    for (let j = 0; j + 1 < points[i].length; j++) {
      const [a, b, c, d] = [points[i][j], points[i + 1][j], points[i + 1][j + 1], points[i][j + 1]];
      for (const tri of flip ? [[a, c, b], [a, d, c]] : [[a, b, c], [a, c, d]]) {
        const [p, q, r] = tri;
        const same = (m, n) => Math.abs(m[0] - n[0]) + Math.abs(m[1] - n[1]) + Math.abs(m[2] - n[2]) < 1e-5;
        if (!same(p, q) && !same(q, r) && !same(p, r)) position.push(...p, ...q, ...r);
      }
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(position, 3));
  g.computeVertexNormals();
  return g;
}

// ---------------------------------------------------------------- the form of each class

/**
 * bow: m that the front corners lie behind the middle of the nose, and power: how late the curve sets in;
 * rake: m that the top of the nose leans back; tail: the bow of the back; drop: m that the edges of the hood lie
 * below its middle; round: the fold between hood and flank; tuck: how much the flanks curve in; flare: of the arches;
 * plan: corners of the cabin seen from above (higher is squarer).
 */
const FORMS = {
  sedan: { bow: 0.24, power: 3.2, rake: 0.1, tail: 0.15, drop: 0.045, round: 0.04, tuck: 1, flare: 0.02, plan: 4.6 },
  suv: { bow: 0.19, power: 3.6, rake: 0.06, tail: 0.11, drop: 0.045, round: 0.045, tuck: 0.8, flare: 0.028, plan: 5.4 },
  pickup: { bow: 0.12, power: 4, rake: 0.03, tail: 0.04, drop: 0.035, round: 0.05, tuck: 0.62, flare: 0.036, plan: 6.5 },
};
const BELT = 0.455; // half the width of the windows' foot, as a share of the car's width
const ROOF = 0.8; // the roof's width, as a share of the windows' foot
const NOSE = 0.93; // the width of the front end, as a share of the car's
const END = 0.055; // m that the edges round off by at both ends
/** The flank from the sill (0) to the shoulder (1), as a share of the half width. The fold at 0.76 catches the light. */
const FLANK = [[0, 0.93], [0.1, 0.965], [0.28, 0.988], [0.48, 1], [0.7, 0.985], [0.76, 0.994], [0.9, 0.968], [1, 0.935]];

/** The surface of a vehicle's body, as functions that everything on it can follow. */
export function surfaceOf(v) {
  const { front: L, half, axle: A, wheelRadius: r, shape: { sill, hood, deck, cabin }, class: kind } = v;
  const form = v.form ?? FORMS[kind];
  const arch = r + 0.07;
  const [backFoot, , , frontFoot] = cabin;
  const nose = half * NOSE;
  const from = A + arch + 0.03; // where the ends begin

  // The line over the middle: trunk or bed rail, belt, hood
  const [run, rise] = [L - 0.1 - frontFoot[0], hood[1] - hood[0]];
  const tail = kind === 'pickup' ? [[-L, deck[1]], [backFoot[0] - 0.031, deck[0]], [backFoot[0] - 0.03, backFoot[1]]] : [[-L, deck[1] - 0.02], [-L + 0.12, deck[1]], [backFoot[0], backFoot[1]]];
  const middle = [...tail, [frontFoot[0], hood[1]], ...(v.line ?? [[0.55, 0.8], [0.25, 0.45], [0, 0]]).map(([a, b]) => [L - 0.1 - run * a, hood[0] + rise * b])];
  const top = (x) => along(middle, x);
  const drop = (x) => (kind === 'pickup' && x < backFoot[0] ? 0.004 : form.drop);
  const round = (x) => (kind === 'pickup' && x < backFoot[0] ? 0.018 : form.round);
  /** How far the edges have rounded in at either end. */
  const inset = (x) => { const s = 1 - clamp((L - Math.abs(x)) / 0.1); return END * (1 - Math.sqrt(1 - s * s)); };
  const shoulder = (x) => top(x) - drop(x) - round(x) - inset(x);
  const width = (x) => { const t = clamp((Math.abs(x) - from) / (L - from)); return half * (1 - (x > 0 ? 1 - NOSE : 0.045) * t * t); };
  const flank = (x, y) => {
    const h = clamp((y - sill) / (shoulder(x) - sill));
    const d = Math.min(Math.hypot(x - A, y - r), Math.hypot(x + A, y - r)) - arch;
    return width(x) * (1 - (1 - along(FLANK, h)) * form.tuck) - inset(x) + form.flare * Math.exp(-((d / 0.075) ** 2)) * (1 - h * h * 0.7);
  };
  /** m that the front end lies behind its foremost point. */
  const low = sill + 0.16;
  const forward = (y, z) => form.bow * Math.min(1.15, Math.abs(z) / nose) ** form.power + form.rake * clamp((y - low - 0.08) / (hood[0] - low)) ** 1.6 + 0.07 * clamp((low - y) / 0.16) ** 2;
  const aft = (y, z) => form.tail * Math.min(1.1, Math.abs(z) / half) ** 4 + (kind === 'pickup' ? 0.01 : 0.05) * clamp((y - low - 0.12) / (deck[1] - low)) ** 2 + 0.06 * clamp((low - y) / 0.16) ** 2;
  const bend = ([x, y, z]) => {
    const t = clamp((Math.abs(x) - from) / (L - from));
    return [x - Math.sign(x) * t * t * (3 - 2 * t) * (x > 0 ? forward(y, z) : aft(y, z)), y, z];
  };
  return { form, arch, top, drop, round, inset, shoulder, flank, forward, aft, bend, nose, from };
}

/** The shell from nose to tail without the cabin. fine: with all its curves; spare: with hardly any. begin, end: only the part between. */
function shell(v, s, fine, begin = -Infinity, end = Infinity, spare = false) {
  const { front: L, axle: A, wheelRadius: r, half, shape: { sill, deck, cabin, hood }, ridges } = v;
  const { arch, top, drop, round, inset, shoulder, flank, bend } = s;
  const pickup = v.class === 'pickup';
  const floor = r + arch + 0.03; // of a pickup's bed
  const [back, gate] = [cabin[0][0] - 0.03, -L + 0.07];
  const foot = cabin[3][0];
  // Points across the top, as shares of its width, with more where the hood has a ridge
  const across = new Set(fine ? [0.985, 0.93, 0.8, 0.55, 0.28, 0] : spare ? (pickup ? [0.9, 0.5, 0] : [0.85, 0]) : pickup ? [0.96, 0.7, 0.35, 0] : [0.96, 0.6, 0]);
  if (fine) for (const [w, a] of ridges) for (const z of [a - w / 2 - 0.05, a - w / 2, a + w / 2, a + w / 2 + 0.05]) if (z > 0 && z < half * 0.8) across.add(z / (half * 0.9));
  const shares = [...across].sort((a, b) => b - a);
  const heights = fine ? [0, 0.1, 0.28, 0.48, 0.7, 0.76, 0.9, 1] : spare ? [0, 0.72, 1] : [0, 0.28, 0.72, 1];

  const section = (x, bed) => {
    const near = [-A, A].find((a) => Math.abs(x - a) < arch - 0.001);
    const low = (near === undefined ? sill : Math.max(sill, r + Math.sqrt(arch * arch - (x - near) ** 2))) + inset(x);
    const high = shoulder(x);
    const fold = sill + (high - sill) * 0.7;
    const points = heights.map((h, j) => {
      const y = h < 0.7 ? low + (Math.max(low, fold) - low) * (h / 0.7) : Math.max(low + 0.003 * j, sill + (high - sill) * h);
      return [y, flank(x, y)];
    });
    const edge = points.at(-1)[1];
    const [roll, crown] = [round(x), top(x) - inset(x)];
    points.push([high + roll * 0.62, edge - roll * 0.3]);
    const inner = edge - roll;
    if (bed) {
      const rest = shares.length - 3;
      points.push([crown, inner], [crown, inner - 0.05], [floor, inner - 0.055]);
      for (let k = 1; k <= rest; k++) points.push([floor, (inner - 0.055) * (1 - k / rest)]);
    } else {
      const strength = (1 - ease(L - 0.5, L - 0.12, x)) * ease(foot, foot + 0.3, x);
      for (const f of shares) {
        const z = inner * f;
        let y = crown - drop(x) * f ** 2.6;
        for (const [w, a, h] of ridges) y += strength * h * (1 - ease(w / 2, w / 2 + 0.05, Math.abs(z - a)));
        points.push([y, z]);
      }
    }
    return [...points.map(([y, z]) => [x, y, z]), ...points.slice(0, -1).reverse().map(([y, z]) => [x, y, -z])].map(bend);
  };

  const xs = new Set([-L, -L + 0.012, -L + 0.045, -L + 0.1, L - 0.1, L - 0.045, L - 0.012, L, foot, foot - 0.02, cabin[0][0]]);
  if (!fine) for (const x of [-L + 0.012, -L + 0.045, L - 0.012, L - 0.045, foot - 0.02]) xs.delete(x);
  const turns = fine ? 10 : spare ? 2 : 4;
  for (const a of [-A, A]) {
    for (let k = 0; k <= turns; k++) xs.add(a - arch * Math.cos((Math.PI * k) / turns));
    for (const e of fine ? [0.004, 0.07, 0.15] : [0.01]) { xs.add(a - arch - e); xs.add(a + arch + e); }
  }
  for (let k = 1; k < (fine ? 5 : 2); k++) { xs.add(lerp(-A + arch, A - arch, k / (fine ? 5 : 2))); xs.add(lerp(foot, L - 0.1, k / (fine ? 5 : 2))); }
  if (fine) for (const [a, b] of [[-L + 0.1, -A - arch], [A + arch, L - 0.1]]) xs.add((a + b) / 2);
  if (fine && ridges.length) xs.add(L - 0.3);
  if (pickup) xs.add(back).add(gate);
  const rows = [];
  for (const x of [...xs].filter((x) => Math.abs(x) <= L && x >= begin && x <= end).sort((a, b) => a - b)) {
    if (rows.length && x - rows.at(-1).x < 0.0015) continue;
    const bed = pickup && x >= gate - 1e-6 && x < back - 1e-6;
    if (pickup && Math.abs(x - gate) < 1e-6) rows.push({ x, points: section(x, false) }); // the tailgate's inner side
    rows.push({ x, points: section(x, bed) });
    if (pickup && Math.abs(x - back) < 1e-6) rows.splice(-1, 0, { x, points: section(x - 1e-4, true) }); // and the cab's back
  }
  // The ends: from flank to flank at every height
  const cap = (x) => {
    const one = section(x, false);
    const n = (one.length + 1) / 2;
    const m = fine ? 12 : spare ? 2 : 4;
    return Array.from({ length: n }, (_, j) => Array.from({ length: m + 1 }, (_, k) => {
      const z = one[j][2] * (2 * (k / m) - 1);
      return bend([x, one[j][1], z]);
    }));
  };
  const parts = [sheet(rows.map((row) => row.points))];
  if (end > L) parts.push(sheet(cap(L)));
  if (begin < -L) parts.push(sheet(cap(-L), true));
  return parts.map((g) => paint(g, '#ffffff'));
}

/**
 * The hood and front corners as the driver sees them, up to foot, where the windshield begins. nose: how high the front
 * is. They are squarer than from outside, because the driver judges the lane by where the corners are.
 */
export function hoodOf(v, nose, foot) {
  const form = { ...FORMS[v.class], bow: 0.07, power: 4, rake: 0, drop: 0.018, round: 0.03, tuck: 0.35, flare: 0 };
  const seen = { ...v, form, line: [[0.47, 0.614], [0.2, 0.3], [0, 0]], shape: { ...v.shape, hood: [nose, foot[1]], cabin: [...v.shape.cabin.slice(0, 3), foot] } };
  return shell(seen, surfaceOf(seen), true, foot[0] - 0.021);
}
/** Trunk or bed, as far forward as x. */
export const tailOf = (v, x) => shell(v, surfaceOf(v), true, -Infinity, x);

// ---------------------------------------------------------------- lamps

/** Every lamp of a vehicle as boxes [depth, height, width, x, y, z], on the skin of the car. */
export function lampBoxes(v) {
  const { front: L, half, shape: { cabin, deck, hood }, face, tail: [tw, th, set, edge] } = v;
  const { forward, aft, nose } = surfaceOf(v);
  // Below where the ends round off into the hood and the trunk
  const ty = Math.min(set, deck[1] - (v.class === 'pickup' ? 0.085 : 0.12) - th / 2);
  const both = (one) => [-1, 1].map((side) => one(side));
  const ahead = (d, h, w, y, z) => [d, h, w, L - forward(y, z) + 0.006, y, z];
  const behind = (d, h, w, y, z) => [d, h, w, -L + aft(y, z) - 0.008, y, z];
  const lamps = ([w, h, y, from]) => both((s) => ahead(0.06, h, w, Math.min(y, hood[0] - 0.08 - h / 2), s * (nose - from)));
  const head = [...lamps(face.lamps), ...(face.second ? lamps(face.second) : [])];
  if (face.hook) { const [w, h, y, from] = face.lamps; head.push(...both((s) => ahead(0.06, Math.max(0.15, h * 0.5), 0.05, y - h / 2 - 0.045, s * (nose - from + w / 2 - 0.05)))); }
  const brake = edge === null ? [behind(0.06, th, tw, ty, 0)] : both((s) => behind(0.06, th, tw, ty, s * (half * 0.94 - edge)));
  if (v.hookTail) brake.push(...both((s) => behind(0.06, 0.12, 0.06, ty - 0.1, s * (half * 0.94 - 0.08))));
  const low = ty - th / 2 - 0.08;
  const turn = (s) => [behind(0.06, 0.07, 0.2, low, s * (half * 0.94 - 0.16)), ahead(0.05, 0.05, 0.16, face.lamps[2] - Math.max(0.17, face.lamps[1] / 2 + 0.09), s * (nose - 0.13))];
  return {
    head, brake,
    high: [0.05, 0.035, 0.36, cabin[1][0] - (v.class === 'suv' ? 0.1 : 0.03), cabin[1][1] + (v.class === 'sedan' ? -0.03 : -0.005), 0], // the third brake light
    left: turn(-1), right: turn(1),
    reverse: both((s) => behind(0.06, 0.06, 0.15, Math.min(low, deck[1] - 0.2), s * (half * 0.94 - 0.38))),
  };
}

/** Bends a piece that was made for a flat front or back end round it. x: the piece's own depth from the skin. */
function fit(g, v, front) {
  const { forward, aft, flank } = surfaceOf(v);
  const p = g.attributes.position;
  const way = front ? 1 : -1;
  const LONG = 0.1; // the corner is a quarter of an oval, this long and END wide
  for (let i = 0; i < p.count; i++) {
    const [out, y, across] = [p.getX(i) * way, p.getY(i), p.getZ(i)];
    const side = Math.sign(across);
    const edge = flank(way * v.front, clamp(y, v.shape.sill + 0.02, 9)) ; // where the flat end turns into the flank
    const over = Math.max(0, Math.abs(across) - edge);
    const a = Math.min(Math.PI / 2, over / 0.08);
    const past = Math.max(0, over - 0.08 * (Math.PI / 2)); // and on along the flank
    const [nx, nz] = [Math.cos(a) * END, Math.sin(a) * LONG];
    const n = Math.hypot(nx, nz);
    const z = side * (Math.min(Math.abs(across), edge) + END * Math.sin(a) + (nz / n) * out);
    const x = -LONG * (1 - Math.cos(a)) - past + (nx / n) * out;
    p.setXYZ(i, way * (v.front - (front ? forward : aft)(y, z) + x), y, z);
  }
  g.computeVertexNormals();
  return g;
}
const steps = (w) => Math.max(1, Math.round(w / (w < 0.6 ? 0.06 : 0.11)));
/** A beveled plate on the front or the back end: across, tall, deep; proud: m that it stands out. */
function plate(v, front, across, tall, y, z, { deep = 0.06, proud = 0.01, r = 0.012, fine = true } = {}) {
  const x = (front ? 1 : -1) * (proud - deep / 2);
  return fit(beveled(deep, tall, across, r, { steps: fine ? steps(across) : across > 0.7 ? 4 : 1, segments: fine ? 2 : 1, bevel: fine }).translate(x, y, z), v, front);
}

/** What lights up of a lamp, inside its housing: at is one of lampBoxes. Front lamps have a strip and two lenses. */
export function lampShape(v, at, kind, fine = true) {
  const [d, h, w, x, y, z] = at;
  const front = x > 0;
  if (kind === 'high') return beveled(d, h, w, 0.012, { segments: 1 }).translate(x, y, z);
  const one = (across, tall, dy, dz, proud = 0.016) => plate(v, front, across, tall, y + dy, z + dz, { deep: 0.03, proud, r: 0.007, fine });
  if (kind !== 'head' || h > w * 1.6 || h < 0.055) return one(w * 0.93, h * 0.84, 0, 0);
  const strip = h * 0.22;
  const lens = Math.min(h * 0.5, w * 0.3);
  const parts = [one(w * 0.93, strip, h * 0.33, 0)];
  const out = Math.sign(z);
  for (const k of h > 0.25 ? [0] : [-0.24, 0.12]) parts.push(one(h > 0.25 ? w * 0.7 : Math.min(w * 0.27, lens * 1.6), lens, -h * 0.13, out * k * w));
  return mergeGeometries(parts);
}

// ---------------------------------------------------------------- the cabin

/** The windows and roof over the belt line. */
function cabinOf(v, fine, spare = false) {
  const { width: W, shape: { cabin: [backFoot, backTop, frontTop, frontFoot] }, class: kind } = v;
  const n = FORMS[kind].plan;
  const SKIRT = 0.13;
  /** angle: 0 at the middle of the windshield, a quarter turn at the side; t: 0 at the belt, 1 at the roof; out: m off the glass. */
  const raw = (angle, t) => {
    const k = Math.max(0, t);
    const [b, f] = [lerp(backFoot[0], backTop[0], k), lerp(frontFoot[0], frontTop[0], k)];
    const [c, s] = [Math.cos(angle), Math.sin(angle)];
    const x = (b + f) / 2 + ((f - b) / 2) * Math.sign(c) * Math.abs(c) ** (2 / n);
    const z = (W * BELT * lerp(1, ROOF, k) + 0.018 * Math.sin(Math.PI * k)) * Math.sign(s) * Math.abs(s) ** (2 / n);
    const y = lerp(lerp(backFoot[1], backTop[1], k), lerp(frontFoot[1], frontTop[1], k), (x - b) / (f - b)) + Math.min(0, t) * SKIRT;
    return [x, y, z];
  };
  const point = (angle, t, out) => {
    const p = raw(angle, t);
    if (!out) return p;
    const [a, b] = [raw(angle - 0.03, clamp(t, 0.02, 1)), raw(angle + 0.03, clamp(t, 0.02, 1))];
    const [c, d] = [raw(angle, clamp(t, 0, 0.9)), raw(angle, clamp(t, 0, 0.9) + 0.1)];
    const normal = new THREE.Vector3(b[0] - a[0], b[1] - a[1], b[2] - a[2]).cross(new THREE.Vector3(d[0] - c[0], d[1] - c[1], d[2] - c[2])).normalize().multiplyScalar(-out);
    return [p[0] + normal.x, p[1] + normal.y, p[2] + normal.z];
  };
  /** The angle at which the side is x m along the car. */
  const angleAt = (x, t, side) => {
    const [b, f] = [lerp(backFoot[0], backTop[0], t), lerp(frontFoot[0], frontTop[0], t)];
    const c = clamp((x - (b + f) / 2) / ((f - b) / 2), -1, 1);
    return side * Math.acos(Math.sign(c) * Math.abs(c) ** (n / 2));
  };
  /** A strip over the glass between two angles, which may change with the height, with edges down to it. */
  const strip = (a, b, [low, high], out, { cells = 3, levels = 4 } = {}) => {
    const at = (f, t) => (typeof f === 'function' ? f(t) : f);
    const rows = Array.from({ length: levels + 1 }, (_, i) => {
      const t = lerp(low, high, i / levels);
      const [from, to] = [at(a, t), at(b, t)];
      const row = Array.from({ length: cells + 1 }, (_, j) => point(lerp(from, to, j / cells), t, out));
      return [point(from, t, -0.004), ...row, point(to, t, -0.004)];
    });
    return sheet(rows);
  };

  // Evenly spaced angles round the cabin
  const count = fine ? 48 : spare ? 12 : 16;
  const lengths = [0];
  const dense = Array.from({ length: 721 }, (_, i) => raw((i / 720) * 2 * Math.PI, 0.5));
  for (let i = 1; i < dense.length; i++) lengths.push(lengths[i - 1] + Math.hypot(dense[i][0] - dense[i - 1][0], dense[i][2] - dense[i - 1][2]));
  const angles = Array.from({ length: count + 1 }, (_, k) => {
    const want = (lengths.at(-1) * k) / count;
    const i = clamp(lengths.findIndex((l) => l >= want - 1e-9), 1, 720);
    return ((i - 1 + (want - lengths[i - 1]) / (lengths[i] - lengths[i - 1])) / 720) * 2 * Math.PI;
  });
  const ring = (t, out = 0) => angles.map((a) => point(a, t, out));

  const glass = sheet((fine ? [-1, 0, 0.3, 0.62, 1] : [-1, 0, 1]).map((t) => ring(t)));
  // The roof: over the top of the windows, then in to the middle
  const roof = frontTop[1];
  const rise = 0.037;
  const lid = [...(fine ? [ring(0.9, -0.003)] : []), ring(0.905, 0.012), ring(1, 0.012)];
  const top = lid.at(-1);
  const middle = [(backTop[0] + frontTop[0]) / 2, 0];
  for (const [s, h] of fine ? [[0.985, 0.35], [0.95, 0.6], [0.86, 0.82], [0.6, 0.96], [0.25, 1], [0, 1]] : [[0.93, 0.6], [0, 1]]) {
    lid.push(top.map(([x, y, z]) => [lerp(middle[0], x, s), lerp(y, roof + rise, h), z * s]));
  }
  const painted = [sheet(lid)];
  const trim = [];
  const deg = Math.PI / 180;
  const detail = fine ? {} : { cells: 1, levels: 1 };
  const span = [-1, 0.93];
  const [rear, last] = { sedan: [118, 143], suv: [122, 142], pickup: [116, 142] }[kind];
  const door = (frontTop[0] + backTop[0]) / 2 + (kind === 'suv' ? 0.28 : 0.03);
  for (const s of [-1, 1]) {
    const pair = (a, b) => (s > 0 ? [a, b] : [b, a]);
    painted.push(strip(...pair(s * 41 * deg, s * 53 * deg), span, 0.011, detail)); // windshield pillar
    painted.push(strip(...pair(s * rear * deg, s * last * deg), span, 0.011, detail));
    const post = (x, w) => trim.push(paint(strip(...pair((t) => angleAt(x + w / 2, Math.max(0, t), s), (t) => angleAt(x - w / 2, Math.max(0, t), s)), [0, 0.92], 0.004, { cells: 1, levels: fine ? 3 : 1 }), '#0d0f10'));
    post(door, 0.09);
    if (kind === 'suv') post(backTop[0] + 0.64, 0.1);
    if (fine) trim.push(paint(strip(...pair(s * 47 * deg, s * (rear + 6) * deg), [0, 0.035], 0.009, { cells: 14, levels: 1 }), kind === 'sedan' ? '#8d9499' : '#121416')); // a bright line under the windows
  }
  if (kind !== 'pickup' && fine) trim.push(paint(new THREE.ConeGeometry(0.045, 0.045, 4, 1).scale(1.5, 1, 0.3).translate(backTop[0] + 0.2, roof + rise + 0.0155, 0), DARK)); // aerial
  return { windows: [paint(glass, GLASS)], painted: painted.map((g) => paint(g, '#ffffff')), trim, door };
}

// ---------------------------------------------------------------- all together

/** Can a part still be made out from 80 m? Its two longest sides decide. */
function large(g) {
  g.computeBoundingBox();
  const [a, b] = g.boundingBox.getSize(new THREE.Vector3()).toArray().sort((p, q) => q - p);
  return a * b > 0.12;
}

/**
 * The body in parts. painted: panels in the car's color; windows and trim carry their own; stripe(y, tall): a band
 * along both flanks. fine: false for a vehicle that is far off; spare: for one so far that its small parts are left out.
 */
export function buildBody(v, fine = true, spare = false) {
  const { front: L, half, width: W, axle: A, wheelRadius: r, shape: { sill, deck, cabin }, face } = v;
  const s = surfaceOf(v);
  const { arch, flank, shoulder, nose } = s;
  const pickup = v.class === 'pickup';
  const [backFoot, backTop, , frontFoot] = cabin;
  const belt = Math.max(backFoot[1], frontFoot[1]);
  const top = cabinOf(v, fine, spare);
  const { door } = top;
  const painted = shell(v, s, fine, undefined, undefined, spare);
  const trim = [...top.trim, box(2 * L - 0.9, 0.24, W * 0.74, 0, sill + 0.1, 0, BLACK)]; // underbody
  const front = (across, tall, y, z, color, more, finish) => paint(plate(v, true, across, tall, y, z, { fine, ...more }), color, finish);
  const back = (across, tall, y, z, color, more, finish) => paint(plate(v, false, across, tall, y, z, { fine, ...more }), color, finish);
  /** A band on a flank between two lines, lying on the metal. */
  const band = (side, xs, low, high, out, color, levels = 1) => paint(sheet(xs.map((x) => Array.from({ length: levels + 1 }, (_, i) => { const y = lerp(low(x), high(x), i / levels); return s.bend([x, y, side * (flank(x, y) + out)]); })), side < 0), color);
  const span = (a, b, n) => Array.from({ length: n + 1 }, (_, i) => lerp(a, b, i / n));

  for (const side of [-1, 1]) {
    // Wheel wells: a dark lining behind the arch
    for (const x of [-A, A]) {
      const [out, deep, turns] = [half - 0.035, 0.36, fine ? 12 : 4];
      const curve = Array.from({ length: turns + 1 }, (_, k) => { const a = -0.25 + (Math.PI + 0.5) * (k / turns); return [x + (arch + 0.004) * Math.cos(a), r + (arch + 0.004) * Math.sin(a)]; });
      trim.push(paint(sheet(curve.map(([px, py]) => [[px, py, side * out], [px, py, side * (out - deep)]]), side < 0), BLACK));
      trim.push(paint(sheet(curve.map(([px, py]) => [[px, py, side * (out - deep)], [x, r, side * (out - deep)]]), side < 0), BLACK));
      if (v.cladding) {
        const rows = span(0, Math.PI, fine ? 14 : 5).map((a) => [arch - 0.004, arch + 0.02, arch + 0.055].map((d, i) => { const [px, py] = [x + d * Math.cos(a), r + d * Math.sin(a)]; return s.bend([px, py, side * (flank(px, py) + [0.004, 0.02, 0.006][i])]); }));
        trim.push(paint(sheet(rows, side > 0), '#26292c'));
      }
    }
    // Along the sill
    trim.push(band(side, span(-A + arch + 0.03, A - arch - 0.03, 4), () => sill - 0.005, () => sill + (v.cladding ?? (pickup ? 0.05 : 0.055)), 0.008, v.cladding ? '#26292c' : DARK, fine ? 4 : 1));
    if (pickup) trim.push(paint(beveled(1.9, 0.05, 0.13, 0.015).translate((frontFoot[0] + backFoot[0]) / 2, sill - 0.03, side * (half - 0.03)), DARK)); // step
    if (!fine) continue;
    const seams = [frontFoot[0] - 0.13, door, ...(pickup ? [backFoot[0] + 0.02] : [Math.max(door - 0.92, -A + arch * 0.55)])];
    for (const x of seams) trim.push(band(side, [x - 0.005, x + 0.005], (px) => Math.max(sill + 0.07, Math.abs(px + A) < arch ? r + Math.sqrt(arch ** 2 - (px + A) ** 2) + 0.01 : 0), (px) => shoulder(px) + 0.012, 0.0045, '#2a2e31', 9));
    if (pickup) trim.push(band(side, [backFoot[0] - 0.045, backFoot[0] - 0.02], () => sill + 0.03, () => deck[0] - 0.03, 0.005, BLACK, 8)); // between cab and bed
    for (const x of [door - 0.15, door + 0.83 - (pickup ? 0.05 : 0)]) {
      const y = shoulder(x) - 0.055;
      if (x < seams[0] - 0.1 || x > door) trim.push(paint(beveled(0.17, 0.026, 0.03, 0.01).translate(x, y, side * (flank(x, y) + 0.012)), pickup ? DARK : '#8d9499'));
    }
  }
  // Door mirrors: a rounded shell on a foot, with the glass behind
  const size = { sedan: [0.085, 0.066, 0.105], suv: [0.09, 0.078, 0.11], pickup: [0.095, 0.115, 0.12] }[v.class];
  for (const side of [-1, 1]) {
    const [x, y, z] = [frontFoot[0] - 0.4, belt + size[1] + 0.012, side * (half * 0.97 + size[2] * 0.6)];
    const ball = new THREE.SphereGeometry(1, fine ? 14 : 6, fine ? 10 : 4);
    const p = ball.attributes.position;
    const full = (k) => Math.sign(k) * Math.abs(k) ** 0.72;
    for (let i = 0; i < p.count; i++) p.setXYZ(i, Math.max(-0.42, full(p.getX(i))) * size[0], full(p.getY(i)) * size[1], full(p.getZ(i)) * size[2]);
    ball.computeVertexNormals();
    painted.push(paint(ball.translate(x, y, z), '#ffffff'));
    trim.push(paint(beveled(0.012, size[1] * 1.66, size[2] * 1.7, 0.006, { segments: 1 }).translate(x - size[0] * 0.42, y, z), GLASS));
    if (fine) trim.push(paint(beveled(0.07, 0.03, 0.14, 0.012, { segments: 1 }).translate(x + 0.01, y - size[1] * 0.72, side * (half * 0.93)), DARK));
  }

  // The face. A grille is a dark mouth behind its slats, inside a frame that stands out
  const [gw, gh, gy, gcolor] = face.grille;
  const mouth = (w, h, y, color) => {
    const [across, bright] = [Math.min(w, nose * 1.92), CHROME.has(color)];
    trim.push(front(across + 0.035, h + 0.035, y, 0, bright ? '#c3c9cd' : '#22262a', { proud: 0.018, deep: 0.05, r: 0.016 }));
    trim.push(front(across, h, y, 0, BLACK, { proud: 0.021, deep: 0.03, r: 0.008 }));
    if (!fine) return;
    const rows = Math.max(1, Math.round(h / 0.055) - 1);
    for (let k = 1; k <= rows; k++) trim.push(front(across * 0.97, 0.012, y - h / 2 + (h * k) / (rows + 1), 0, '#34393d', { proud: 0.028, deep: 0.02, r: 0.004 }));
  };
  if (face.inner) { trim.push(front(gw, gh, gy, 0, gcolor, { proud: 0.03, r: 0.022 })); mouth(face.inner[0], face.inner[1], face.inner[2], DARK); trim.push(front(0.1, face.inner[1], gy, 0, gcolor, { proud: 0.036 }), front(face.inner[0], 0.045, gy, 0, gcolor, { proud: 0.036 })); } else mouth(gw, gh, gy, gcolor);
  for (const [w, h, y, color] of face.extra) {
    if (w > 1.9) (color === '#ffffff' ? painted : trim).push(front(W * 0.93, h, y, 0, color, { proud: 0.05, deep: 0.14, r: 0.035 })); // a bumper
    else if (h > 0.075 && color !== '#ffffff' && !CHROME.has(color)) mouth(w, h, y, color);
    else (color === '#ffffff' ? painted : trim).push(front(w, h, y, 0, color, { proud: color === '#ffffff' ? 0.04 : 0.034, r: 0.012 }));
  }
  if (!pickup) trim.push(front(W * 0.72, 0.06, sill + 0.045, 0, DARK, { proud: 0.02, r: 0.02 })); // lip under the bumper
  // Housings of the lamps: smoked glass, a little larger than what lights up in them
  const lamps = lampBoxes(v);
  for (const [, h, w, , y, z] of lamps.head) trim.push(front(w + 0.02, h + 0.022, y, z, '#262d33', { proud: 0.01, deep: 0.05, r: 0.014 }, 'glass'));
  for (const [, h, w, , y, z] of lamps.brake) trim.push(back(w + 0.02, h + 0.024, y, z, '#4a0a0e', { proud: 0.012, deep: 0.05, r: 0.014 }, 'glass'));

  // The back
  if (pickup) {
    trim.push(box(2 * L - 0.1 + backFoot[0] - L, 0.02, W - 0.34, (backFoot[0] - L) / 2 + 0.02, r + arch + 0.045, 0, DARK)); // bed
    trim.push(back(W * 0.95, 0.17, sill + 0.12, 0, '#c3c9cd', { proud: 0.1, deep: 0.17, r: 0.035 }), back(0.34, 0.06, deck[1] - 0.13, 0, DARK, { proud: 0.012 }));
    trim.push(back(0.34, 0.14, sill + 0.13, 0, '#e9e6d8', { proud: 0.108, deep: 0.02, r: 0.004 }));
  } else {
    trim.push(back(W * 0.8, 0.13, sill + 0.075, 0, DARK, { proud: 0.03, deep: 0.1, r: 0.03 }));
    const y = Math.min(0.62, deck[1] - 0.34);
    trim.push(back(0.42, 0.19, y, 0, '#1d2124', { proud: 0.004, r: 0.01 }), back(0.32, 0.13, y, 0, '#e9e6d8', { proud: 0.012, deep: 0.02, r: 0.004 }));
    if (fine) trim.push(back(half * 1.72, 0.007, y - 0.13, 0, '#2a2e31', { proud: 0.006, r: 0.002 })); // where the bumper begins
    if (v.class === 'sedan') painted.push(paint(beveled(0.1, 0.018, W * 0.72, 0.008, { steps: 6 }).rotateZ(0.12).translate(-L + 0.12, deck[1] + 0.004, 0), '#ffffff')); // lip of the trunk
    else painted.push(paint(beveled(0.24, 0.035, W * 0.62, 0.016).rotateZ(0.06).translate(backTop[0] + 0.06, backTop[1] + 0.004, 0), '#ffffff')); // spoiler over the back glass
  }
  const stripe = (y, tall) => mergeGeometries([-1, 1].map((side) => band(side, span(-A + arch + 0.04, A - arch - 0.04, 8), (x) => shoulder(x) - y - tall, (x) => shoulder(x) - y, 0.003, '#ffffff')));
  if (spare) for (const list of [painted, trim]) list.splice(0, Infinity, ...list.filter(large));
  return { painted, windows: top.windows, roofs: top.painted, trim, roof: cabin[1][1] + 0.04, door, belt, stripe };
}
