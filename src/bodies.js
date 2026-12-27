// The parts that vehicles are made of: painted, beveled and rolling pieces, and the hood and trunk that the driver sees from
// the seat. The bodies that everyone sees from outside are in coachwork.js.
// All in metres: +x forward from the middle of the wheelbase, y up from the road, +z right.
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { swatch } from './faces.js';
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
/** Gives every corner of g its place on the sheet of faces.js: uv(i), or the same one for all of them. */
export function placed(g, uv) {
  const { count } = g.attributes.position;
  const data = new Float32Array(count * 2);
  for (let i = 0; i < count; i++) data.set(typeof uv === 'function' ? uv(i) : uv, i * 2);
  return g.setAttribute('uv', new THREE.BufferAttribute(data, 2));
}
/** The same, but only for what has no place yet: plain white, which leaves its own color as it is. */
export const level = (g) => (g.attributes.uv ? g : placed(g, swatch('white')));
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
 * below its middle; round: the fold between hood and flank; tuck: how much the flanks curve in; flare: of the arches.
 */
const FORMS = {
  sedan: { bow: 0.24, power: 3.2, rake: 0.1, tail: 0.15, drop: 0.045, round: 0.04, tuck: 1, flare: 0.02 },
  suv: { bow: 0.19, power: 3.6, rake: 0.06, tail: 0.11, drop: 0.045, round: 0.045, tuck: 0.8, flare: 0.028 },
  pickup: { bow: 0.12, power: 4, rake: 0.03, tail: 0.04, drop: 0.035, round: 0.05, tuck: 0.62, flare: 0.036 },
};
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

/** The shell from nose to tail without the cabin. begin, end: only the part between. */
function shell(v, s, begin = -Infinity, end = Infinity) {
  const { front: L, axle: A, wheelRadius: r, half, shape: { sill, deck, cabin, hood }, ridges } = v;
  const { arch, top, drop, round, inset, shoulder, flank, bend } = s;
  const pickup = v.class === 'pickup';
  const floor = r + arch + 0.03; // of a pickup's bed
  const [back, gate] = [cabin[0][0] - 0.03, -L + 0.07];
  const foot = cabin[3][0];
  // Points across the top, as shares of its width, with more where the hood has a ridge
  const across = new Set([0.985, 0.93, 0.8, 0.55, 0.28, 0]);
  for (const [w, a] of ridges) for (const z of [a - w / 2 - 0.05, a - w / 2, a + w / 2, a + w / 2 + 0.05]) if (z > 0 && z < half * 0.8) across.add(z / (half * 0.9));
  const shares = [...across].sort((a, b) => b - a);
  const heights = [0, 0.1, 0.28, 0.48, 0.7, 0.76, 0.9, 1];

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
  const turns = 10;
  for (const a of [-A, A]) {
    for (let k = 0; k <= turns; k++) xs.add(a - arch * Math.cos((Math.PI * k) / turns));
    for (const e of [0.004, 0.07, 0.15]) { xs.add(a - arch - e); xs.add(a + arch + e); }
  }
  for (let k = 1; k < 5; k++) { xs.add(lerp(-A + arch, A - arch, k / 5)); xs.add(lerp(foot, L - 0.1, k / 5)); }
  for (const [a, b] of [[-L + 0.1, -A - arch], [A + arch, L - 0.1]]) xs.add((a + b) / 2);
  if (ridges.length) xs.add(L - 0.3);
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
    const m = 12;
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
  return shell(seen, surfaceOf(seen), foot[0] - 0.021);
}
/** Trunk or bed, as far forward as x. */
export const tailOf = (v, x) => shell(v, surfaceOf(v), -Infinity, x);
