// Draws what src/cockpits.js describes: parts as [geometry, color, finish], to be merged by src/cabin.js.
// Car axes as in cabin.js: +x forward, +y up, +z right. Panels are drawn flat, seen from the seat (+x right, +y up,
// +z toward the driver), and then put in place with set().
import * as THREE from 'three';
import { rounded, SCREEN } from './rearview.js';

export const FACE = 0.525; // where the front of the dashboard is
const METAL = '#a9b0b5', DARK = '#17191b', MOUTH = '#050607', KEY = '#33373b', GLOSS = '#16181a';
const SHINY = 'chrome';
const V2 = (list) => list.map(([x, y]) => new THREE.Vector2(x, y));

/** Moves flat parts to a place in the car: facing the back, leaning back by lean, turned to the driver by turn. */
export function set(parts, [x, y, z], lean = 0, turn = 0) {
  const m = new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(-lean, -Math.PI / 2 - turn, 0, 'YXZ')).setPosition(x, y, z);
  for (const [g] of parts) g.applyMatrix4(m);
  return parts;
}

/** A side view, as wide across the car as said. */
const slab = (points, width, z = 0) => new THREE.ExtrudeGeometry(new THREE.Shape(V2(points)), { depth: width, bevelEnabled: false }).translate(0, 0, z - width / 2);
const box = (w, h, d, x, y, z) => new THREE.BoxGeometry(w, h, d).translate(x, y, z);

/** A flat piece with its front at z and depth behind it. */
const plate = (shape, depth, x, y, z) => new THREE.ExtrudeGeometry(shape, { depth, bevelEnabled: false, curveSegments: 6 }).translate(x, y, z - depth);
/** The same with a soft edge. */
const cushion = (shape, depth, x, y, z, e = 0.006) => new THREE.ExtrudeGeometry(shape, { depth: Math.max(0.001, depth - 2 * e), bevelThickness: e, bevelSize: e, bevelOffset: -e, bevelSegments: 2, curveSegments: 6 }).translate(x, y, z - depth + e);
const spline = (points, n = 24) => (points.length < 3 ? V2(points) : new THREE.SplineCurve(V2(points)).getPoints(n));

/** A strip of even width along a curve. */
function strip(points, w, depth, z) {
  const line = spline(points);
  const [one, other] = [[], []];
  line.forEach((p, i) => {
    const [a, b] = [line[Math.max(0, i - 1)], line[Math.min(line.length - 1, i + 1)]];
    const [dx, dy] = [b.x - a.x, b.y - a.y];
    const l = (Math.hypot(dx, dy) || 1) * 2 / w;
    one.push(new THREE.Vector2(p.x - dy / l, p.y + dx / l));
    other.unshift(new THREE.Vector2(p.x + dy / l, p.y - dx / l));
  });
  return plate(new THREE.Shape([...one, ...other]), depth, 0, 0, z);
}

/** A rounded opening whose top leans to one side by slant. */
function opening(w, h, r, slant) {
  const shape = rounded(w, h, r);
  if (!slant) return shape;
  return new THREE.Shape(shape.getPoints(4).map((p) => p.set(p.x + (slant * p.y) / h, p.y)));
}

/** An air vent: its frame, a dark mouth and the blades in it. up: they stand. */
function vent({ x, y, w, h, frame = 0.006, slant = 0, up = false, thin = false }, z = 0, color = METAL) {
  const r = Math.min(w, h) * 0.18;
  const ring = opening(w + 2 * frame, h + 2 * frame, r + frame, slant);
  ring.holes.push(opening(w, h, r, slant));
  const [long, across] = up ? [w, h] : [h, w];
  const n = Math.max(3, Math.round(long / (thin ? 0.012 : 0.0145)));
  return [
    [plate(ring, 0.02, x, y, z + 0.007), color, SHINY],
    [plate(opening(w + 0.002, h + 0.002, r, slant), 0.004, x, y, z + 0.0012), MOUTH],
    ...Array.from({ length: n - 1 }, (_, i) => {
      const at = ((i + 1) / n - 0.5) * long;
      const lean = up ? Math.atan2(slant, h) : 0;
      return [(up ? new THREE.BoxGeometry(0.0034, across - 0.004, 0.006).rotateZ(-lean).translate(x + at, y, z + 0.0035) : box(across - 0.002, 0.0036, 0.006, x + (slant * at) / h, y + at, z + 0.0035)), '#2c3033'];
    }),
    [up ? box(0.008, 0.012, 0.005, x, y, z + 0.007) : box(0.009, 0.01, 0.005, x, y, z + 0.007), METAL],
  ];
}

/** A knob with a bright ring and a mark. */
const knob = ([x, y, r], z, bright = true) => [
  [new THREE.CylinderGeometry(r * 0.86, r * 0.95, 0.016, 20).rotateX(Math.PI / 2).translate(x, y, z + 0.008), '#1b1e20'],
  [new THREE.TorusGeometry(r, r * 0.13, 6, 22).translate(x, y, z + (bright ? 0.012 : 0.003)), METAL],
  [box(0.0022, r * 0.6, 0.001, x, y + r * 0.45, z + 0.0165), '#d9dee0'],
];
const key = ([x, y, w, h], z) => [
  [plate(rounded(w, h, Math.min(w, h) * 0.25), 0.004, x, y, z + 0.0025), KEY],
  [box(w * 0.36, 0.0014, 0.0004, x, y, z + 0.0026), '#b9c0c4'],
];

/** Honeycomb: dark cells in a bright net. */
function honeycomb(x0, x1, y0, y1, z) {
  const [w, h] = [x1 - x0, y1 - y0];
  const parts = [[plate(rounded(w, h, 0.004), 0.004, (x0 + x1) / 2, (y0 + y1) / 2, z), '#6b7276', SHINY]];
  const rows = Math.max(2, Math.round(h / 0.0125));
  const [dy, dx] = [h / rows, 0.0144];
  const cells = [];
  for (let j = 0; j < rows; j++) {
    for (let x = x0 + dx * (j % 2 ? 1 : 0.5); x < x1 - dx * 0.4; x += dx) cells.push([x, y0 + dy * (j + 0.5)]);
  }
  for (const [x, y] of cells) parts.push([new THREE.CircleGeometry(0.0074, 6).rotateZ(Math.PI / 6).translate(x, y, z + 0.0008), MOUTH]);
  return parts;
}

/** Wood: a board with streaks along it, some darker and some lighter. */
function wood(x0, x1, y0, y1, z) {
  const h = y1 - y0;
  return [
    [plate(rounded(x1 - x0, h, 0.003), 0.004, (x0 + x1) / 2, (y0 + y1) / 2, z), '#5a4335'],
    ...Array.from({ length: 9 }, (_, i) => {
      const y = y0 + h * (0.1 + 0.1 * i);
      const wave = Array.from({ length: 7 }, (_, k) => [x0 + 0.004 + ((x1 - x0 - 0.008) * k) / 6, y + h * 0.035 * Math.sin(k * 1.9 + i * 2.3)]);
      return [strip(wave, h * (i % 3 ? 0.03 : 0.05), 0.0004, z + 0.0005), i % 2 ? '#3e2d23' : '#745a48'];
    }),
  ];
}

/** The lid of a glove box: a dark gap around it, and a handle. */
const glove = (x, y, w, h, z, color, handle = true) => [
  [plate(rounded(w + 0.006, h + 0.006, 0.012), 0.004, x, y, z + 0.001), MOUTH],
  [cushion(rounded(w, h, 0.01), 0.02, x, y, z + 0.006, 0.004), color],
  ...(handle ? [[plate(rounded(0.09, 0.018, 0.006), 0.002, x, y + h * 0.26, z + 0.0072), MOUTH], [plate(rounded(0.074, 0.009, 0.004), 0.003, x, y + h * 0.26 - 0.002, z + 0.0095), KEY]] : []),
];

/** The dashboard, from door to door. */
export function dashboard({ trim, dash, start }) {
  const [y1, y2, y3] = dash.y; // bottom of the upper part, of the strip and of the lower part
  const bright = trim.bright ?? METAL;
  const face = (parts) => set(parts, [FACE, 0, 0]);
  const from = -0.18; // right of the wheel's binnacle, where a strip starts that passes under it
  const across = { mesh: () => honeycomb(-0.785, 0.785, y2 + 0.004, y1 - 0.004, -0.006), wood: () => [...wood(-0.785, from - 0.2, y2, y1, -0.007), ...wood(0.2, 0.785, y2, y1, -0.007)] }[dash.strip]?.() ?? [];
  const line = (y) => [plate(rounded(1.57, 0.005, 0.002), 0.012, 0, y, 0.0035), METAL];
  const parts = [
    [slab([[0.955, 0.28], [0.955, 0.7], [0.56, 0.7], [0.56, 0.62], [0.69, 0.5], [0.8, 0.42], [0.8, 0.28]], 1.58), trim.soft], // behind it all, down to the floor
    [slab([[0.955, 0.7], [0.955, 0.795], [0.66, 0.835], [0.572, 0.825], [0.54, 0.808], [FACE, 0.79], [FACE, y1 + 0.006], [FACE + 0.006, y1], [0.7, y1]], 1.6), trim.upper],
    [slab([[0.664, 0.8365], [0.575, 0.8275], [0.572, 0.83], [0.661, 0.839]], 1.6), '#1b1d20'], // the seam along its top
    [slab([[0.7, y1], [FACE + 0.011, y1], [FACE + 0.011, y2], [0.7, y2]], 1.58), dash.strip === 'pad' ? trim.lower : trim.soft],
    [slab([[0.7, y2], [FACE + 0.004, y2], [FACE - 0.002, y2 - 0.006], [FACE - 0.004, (y2 + y3) / 2], [FACE + 0.012, y3 + 0.02], [FACE + 0.045, y3], [0.7, y3]], 1.6), dash.strip === 'pad' ? trim.soft : trim.lower],
    [box(0.1, 0.018, 1.62, 0.985, 0.787, 0), '#1c1f22'], // the cowl below the windshield, and its slots
    ...[-0.55, -0.2, 0.2, 0.55].map((z) => [box(0.05, 0.004, 0.22, 0.99, 0.797, z), '#08090a']),
    ...face(across),
    ...face(dash.vents?.flatMap((v) => vent(v, 0.002, bright)) ?? []),
    // The binnacle around the gauges, with rounded shoulders
    ...set(binnacle(trim), [0, 0, -0.38]),
  ];
  if (dash.strip === 'pad') { // a soft pad on the passenger's side, with a seam
    parts.push(...face([
      [cushion(rounded(0.62, y1 - y2 - 0.004, 0.02), 0.03, 0.485, (y1 + y2) / 2, 0.006, 0.008), trim.lower],
      [strip([[0.19, y2 + 0.022], [0.485, y2 + 0.026], [0.785, y2 + 0.022]], 0.0024, 0.001, 0.0068), trim.soft],
    ]));
  }
  if (dash.line === 'over' || dash.line === 'both') parts.push(...face([line(y1)]));
  if (dash.line === 'under' || dash.line === 'both') parts.push(...face([line(y2)]));
  if (dash.sweep) { // a light panel that comes across from the door and runs down into the console
    const top = [[0.79, 0.742], [0.6, 0.748], [0.42, 0.746], [0.3, 0.722], [0.215, 0.655], [0.165, 0.56], [0.15, 0.47]];
    const bottom = [[0.215, 0.47], [0.25, 0.56], [0.33, 0.628], [0.45, 0.65], [0.62, 0.652], [0.79, 0.648]];
    const shape = new THREE.Shape([...spline(top), ...spline(bottom)]);
    parts.push(...face([
      [cushion(shape, 0.09, 0, 0, 0.034, 0.01), dash.sweep],
      [strip(top.map(([x, y]) => [x, y + 0.004]), 0.007, 0.07, 0.036), METAL],
      [strip([[0.785, 0.732], [0.6, 0.738], [0.42, 0.735], [0.31, 0.712], [0.232, 0.648], [0.185, 0.56]], 0.002, 0.001, 0.0348), trim.soft], // its seam
    ]));
  }
  const low = (y2 + y3) / 2 - 0.004;
  if (dash.glove === 'two') parts.push(...face([...glove(0.46, 0.786, 0.42, 0.058, -0.001, trim.upper), ...glove(0.46, low, 0.42, 0.105, 0.002, trim.lower)]));
  else if (!dash.sweep) parts.push(...face(glove(0.47, dash.strip === 'pad' ? low + 0.004 : low - 0.004, 0.44, (y2 - y3) * 0.72, 0.002, dash.strip === 'pad' ? trim.soft : trim.lower)));
  if (start) parts.push(...face([[new THREE.CylinderGeometry(0.016, 0.016, 0.01, 22).rotateX(Math.PI / 2).translate(-0.172, 0.722, 0.006), start], [new THREE.TorusGeometry(0.0175, 0.0024, 6, 24).translate(-0.172, 0.722, 0.01), METAL]]));
  // Where little light gets in, as in cabin.js
  const wall = 0.79;
  const bands = [
    [[[FACE - 0.0045, (y2 + y3) / 2, -wall], [FACE - 0.0045, (y2 + y3) / 2, wall], [FACE + 0.011, y3 + 0.02, -wall], [FACE + 0.011, y3 + 0.02, wall]].reverse(), 0.5],
    [[[0.955, 0.7965, -wall], [0.955, 0.7965, wall], [0.86, 0.8105, -wall], [0.86, 0.8105, wall]], 0.6],
  ];
  return { parts, bands };
}

/** Seen from the seat, straight ahead: drawn around x = 0, and as deep as from FACE - 0.045 to 0.66. */
function binnacle(trim) {
  const [w, top, foot] = [0.2, 0.914, 0.792];
  const r = 0.034;
  // Up the outside and back down the inside. It is open below, where the dash is.
  const side = (half, y, round) => new THREE.Path().moveTo(-half, foot).lineTo(-half, y - round - 0.006).quadraticCurveTo(-half, y - 0.005, -half + round, y - 0.003)
    .quadraticCurveTo(0, y + 0.002, half - round, y - 0.003).quadraticCurveTo(half, y - 0.005, half, y - round - 0.006).lineTo(half, foot).getPoints(8);
  const arch = new THREE.Shape([...side(w, top, r), ...side(w - 0.013, top - 0.012, r - 0.01).reverse()]);
  return [
    [cushion(arch, 0.17, 0, 0, -0.48, 0.003), trim.upper],
    [box(0.38, 0.1, 0.09, 0, 0.85, -0.6), DARK],
  ];
}

/** Around the screen, drawn from its middle: a tablet that stands on the dash, or the stack that it is set into. */
export function around({ trim, screen }) {
  const { width: w, height: h } = SCREEN;
  const { side = 0.01, low = 0, stand, stack, bright } = screen;
  const metal = trim.bright ?? METAL;
  const wide = w + 0.014 + 2 * side;
  const parts = [];
  if (stand) {
    const at = rounded(wide, h + 0.026, 0.012);
    parts.push([plate(at, 0.013, 0, -0.005, -0.0012), '#0b0c0d', screen.gloss ? SHINY : undefined], [plate(rounded(wide + 0.005, h + 0.031, 0.014), 0.008, 0, -0.005, -0.005), bright ? '#c3c8ca' : '#3b4044', SHINY], [plate(rounded(wide - 0.03, h - 0.012, 0.014), 0.07, 0, -0.014, -0.013), trim.upper]);
  } else if (!stack) { // set into the dash, whose top comes over it
    const tall = h + 0.03 + low;
    parts.push(
      [plate(rounded(wide, tall, 0.012), 0.016, 0, (0.004 - low) / 2 - 0.002, -0.0012), '#0d0e10', SHINY],
      [cushion(new THREE.Shape(V2([[-0.232, 0.076], [-0.2, 0.09], [0.2, 0.09], [0.232, 0.076], [0.196, -0.14], [-0.196, -0.14]])), 0.13, 0, 0, -0.004, 0.006), trim.upper],
    );
  } else {
    const [W, tall] = [screen.width, h + 0.024 + low];
    const y = (0.0 - low) / 2;
    const r = screen.round ?? 0.02;
    parts.push([cushion(rounded(W, tall, r), 0.13, 0, y, -0.004, 0.006), stack], [plate(new THREE.Shape(V2([[-0.17, -0.12], [-0.15, -0.44], [0.15, -0.44], [0.17, -0.12]])), 0.1, 0, 0, -0.03), DARK], // what it stands on
      [plate(rounded(wide, h + 0.018, 0.01), 0.01, 0, -0.001, -0.0012), '#08090a', SHINY]);
    if (screen.rim) { // a bright line all around it
      const ring = rounded(W + 0.004, tall + 0.004, r + 0.002);
      ring.holes.push(rounded(W - 0.012, tall - 0.012, r - 0.004));
      parts.push([plate(ring, 0.014, 0, y, 0.0005), metal, SHINY]);
    }
    if (screen.cheeks) for (const s of [-1, 1]) parts.push([plate(rounded(0.022, tall - 0.17, 0.005), 0.02, s * (W / 2 - 0.013), y - 0.079, 0.002), metal, SHINY]);
    parts.push([box(wide - 0.02, 0.0016, 0.0006, 0, -0.138, -0.0036), MOUTH]);
  }
  if (screen.dial) { // the plate that the gear dial sits on, with a mark for each gear
    const [x, y] = DIAL;
    parts.push([cushion(rounded(0.082, 0.096, 0.016), 0.03, x, y + 0.007, 0.004, 0.004), '#15171a'], ...[-1.5, -0.5, 0.5, 1.5].map((i) => [box(0.005, 0.0065, 0.0006, x + i * 0.0125, y + 0.0435 - i * i * 0.0025, 0.0043), '#c9ced1']));
  }
  const front = stand ? -0.0012 : stack ? -0.004 : -0.0012;
  parts.push(...(screen.vents ?? []).flatMap((v) => vent(v, stack ? -0.002 : -0.003, metal)), ...(screen.knobs ?? []).flatMap((k) => knob(k, front, k[2] > 0.0125)), ...(screen.keys ?? []).flatMap((k) => key(k, front)));
  return parts;
}

/** The climate panel below the screen, on the slope that runs down to the console. */
export function climate({ trim, climate: c }) {
  if (!c) return [];
  const gloss = c.gloss ? SHINY : undefined;
  const parts = [
    [cushion(new THREE.Shape(V2([[-0.148, 0.1], [0.148, 0.1], [0.138, -0.105], [-0.138, -0.105]])), 0.12, 0, 0, 0, 0.006), trim.soft],
    [plate(rounded(0.272, c.slim ? 0.046 : 0.056, 0.01), 0.004, 0, c.knobs[0][1] - (c.slim ? 0.004 : 0), 0.0016), GLOSS, gloss],
    ...(c.vents ?? []).flatMap((v) => vent({ frame: 0.004, ...v }, 0.001)),
    ...c.knobs.flatMap((k) => knob(k, 0.0016, c.bright)),
    ...c.keys.flatMap((k) => key(k, 0.0016)),
  ];
  if (c.show) {
    const [x, y, w, h] = c.show;
    parts.push([plate(rounded(w, h, 0.003), 0.002, x, y, 0.0022), '#07131a'], ...[-1, 1].flatMap((s) => [-1, 1].map((k) => [box(0.006, h * 0.5, 0.0004, x + s * w * 0.4 + k * 0.005, y, 0.0024), '#7fd0e8'])));
  }
  if (c.tray) parts.push([plate(rounded(0.2, 0.05, 0.012), 0.002, 0, -0.06, 0.0008), '#3a3e42'], [plate(rounded(0.192, 0.042, 0.01), 0.002, 0, -0.061, 0.0016), MOUTH]);
  return set(parts, [0.472, 0.655, 0.01], 0.5);
}

/** Between the seats: a console with its armrest, or the middle seat of a pickup, folded down. */
export function console({ trim, console: c, seat }) {
  const cup = (x, y, z) => [
    [new THREE.CylinderGeometry(0.036, 0.036, 0.004, 22).translate(x, y, z), MOUTH],
    [new THREE.TorusGeometry(0.037, 0.0032, 6, 26).rotateX(Math.PI / 2).translate(x, y + 0.001, z), METAL],
  ];
  const lid = (color, w, long, x, y) => { // soft edges all around, and a seam down the middle
    const parts = set([[cushion(rounded(w, long, 0.03), 0.05, 0, 0, 0, 0.012), color], [box(w - 0.03, 0.002, 0.0006, 0, long * 0.36, 0), trim.soft]], [x, y, 0], Math.PI / 2);
    return parts;
  };
  if (c.bench) {
    const top = 0.625;
    return [
      [slab([[0.6, 0.28], [0.56, 0.36], [-0.3, 0.33], [-0.3, 0.28]], 0.34), trim.soft], // the hump in the floor
      [box(0.62, top - 0.05 - 0.28, 0.33, -0.36, (top + 0.23) / 2, 0), trim.soft],
      ...set([[cushion(rounded(0.36, 0.64, 0.03), 0.06, 0, 0, 0, 0.012), c.bench]], [-0.36, top, 0], Math.PI / 2),
      ...(c.lid ? set([[cushion(rounded(0.29, 0.4, 0.02), 0.02, 0, 0, 0.006, 0.006), c.lid]], [-0.47, top, 0], Math.PI / 2) : []),
      ...(c.tray ? set([[plate(rounded(0.17, 0.2, 0.02), 0.002, 0, 0, 0.002), MOUTH], [plate(rounded(0.15, 0.18, 0.018), 0.002, 0, 0, 0.003), '#202326']], [-0.36, top, 0], Math.PI / 2) : []),
      ...(c.tray ? [-0.09, 0, 0.09] : [-0.075, 0.075]).flatMap((z) => cup(-0.12, top + 0.002, z)),
    ];
  }
  const W = c.width;
  const deck = consoleDeck(c);
  const parts = [
    [slab([[0.46, 0.28], [0.46, deck + 0.015], [0.4, deck], [-0.18, deck - 0.018], [-0.2, 0.58], [-0.62, 0.58], [-0.62, 0.28]], W), trim.soft],
    ...set([[plate(rounded(W - 0.05, 0.5, 0.02), 0.004, 0, 0, 0), GLOSS, c.gloss ? SHINY : undefined]], [0.12, deck - 0.004, 0], Math.PI / 2 - 0.031),
    ...set([[plate(rounded(0.1, 0.17, 0.02), 0.004, 0, 0, 0), '#0d0e10']], [0.15, deck - 0.0015, c.wide ? 0.045 : 0], Math.PI / 2 - 0.031),
    ...lid(c.lid ?? trim.edge, W - 0.01, 0.42, -0.41, 0.63),
  ];
  const y = (x) => deck - 0.0035 + (x - 0.12) * 0.031;
  if (c.cups) parts.push(...cup(-0.02, y(-0.02) + 0.001, c.wide ? 0 : 0.0), ...cup(-0.11, y(-0.11) + 0.001, 0));
  else parts.push(...cup(-0.08, y(-0.08) + 0.001, -0.042), ...cup(-0.08, y(-0.08) + 0.001, 0.042));
  if (c.dial) parts.push([new THREE.CylinderGeometry(0.024, 0.027, 0.018, 24).translate(0.16, y(0.16) + 0.009, -0.065), '#1b1e20'], [new THREE.TorusGeometry(0.026, 0.0034, 6, 26).rotateX(Math.PI / 2).translate(0.16, y(0.16) + 0.013, -0.065), METAL]);
  if (c.rails) {
    for (const s of [-1, 1]) {
      const z = s * (W / 2 - 0.008);
      const pts = [[0.42, deck + 0.012], [0.36, deck + 0.004], [-0.17, deck - 0.012]];
      for (let i = 0; i < 2; i++) parts.push([slab([pts[i], pts[i + 1], [pts[i + 1][0], pts[i + 1][1] - 0.012], [pts[i][0], pts[i][1] - 0.012]], c.wide ? 0.016 : 0.009, z), METAL]);
    }
  }
  return parts;
}
const consoleDeck = (c) => (c.high ? 0.585 : 0.552);

/** Where the gear selector turns, and what it is made of. Its place is from the ground up in the middle of the car. */
export function selector({ trim, gear, console: c }) {
  if (gear === 'lever') {
    return {
      at: [0.15, consoleDeck(c), c.wide ? 0.045 : 0],
      parts: [
        [new THREE.CylinderGeometry(0.013, 0.04, 0.062, 4).rotateY(Math.PI / 4).translate(0, 0.03, 0), '#1c1e21'], // its leather boot
        [new THREE.CylinderGeometry(0.0145, 0.0145, 0.006, 16).translate(0, 0.062, 0), METAL],
        [new THREE.CylinderGeometry(0.008, 0.009, 0.05, 12).translate(0, 0.082, 0), METAL],
        ...set([[cushion(rounded(0.042, 0.062, 0.014), 0.036, 0, 0, 0, 0.009), '#1e2124'], [plate(rounded(0.022, 0.034, 0.008), 0.002, 0, 0.004, 0.0012), METAL]], [-0.018, 0.122, 0], 0.25),
        ...(trim.cloth ? [[new THREE.TorusGeometry(0.036, 0.003, 5, 4).rotateX(Math.PI / 2).rotateY(Math.PI / 4).translate(0, 0.004, 0), METAL]] : []),
      ],
    };
  }
  if (gear === 'column') { // on the right of the steering column, seen from the seat
    const arm = new THREE.Vector3(0.112, 0.062, 0.02);
    const turn = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), arm.clone().normalize());
    const stick = (r0, r1, from, to) => new THREE.CylinderGeometry(r1, r0, (to - from) * arm.length(), 14).applyQuaternion(turn).translate(...arm.clone().multiplyScalar((from + to) / 2).toArray());
    return { column: true, at: [0.03, 0.02, -0.085], parts: [[stick(0.0085, 0.0075, 0, 1), '#24272a'], [stick(0.0125, 0.0145, 0.98, 1.72), '#2c3034'], [stick(0.0128, 0.0128, 0.95, 0.99), METAL], [stick(0.0145, 0.009, 1.72, 1.8), '#2c3034']] };
  }
  // A dial at the lower corner of the center stack, beside the wheel. at: from the middle of the screen
  return { dial: true, at: [...DIAL, 0.004], parts: [
    [new THREE.CylinderGeometry(0.0215, 0.025, 0.022, 28).rotateX(Math.PI / 2).translate(0, 0, 0.011), '#1b1e20'],
    [new THREE.TorusGeometry(0.0235, 0.0036, 8, 28).translate(0, 0, 0.018), METAL],
    [box(0.004, 0.017, 0.0015, 0, 0.011, 0.0225), '#ffb347'],
  ] };
}
const DIAL = [-0.152, -0.162];

/** The steering wheel without its rim, facing the driver. */
export function spokes({ wheel }) {
  const [top, bottom, tall] = wheel.hub;
  const [a, b, h] = [top / 2, bottom / 2, tall / 2];
  const hub = new THREE.Shape(new THREE.SplineCurve(V2([[0, h], [a * 0.8, h * 0.93], [a, h * 0.45], [(a + b) / 2, -h * 0.35], [b * 0.8, -h * 0.9], [0, -h], [-b * 0.8, -h * 0.9], [-(a + b) / 2, -h * 0.35], [-a, h * 0.45], [-a * 0.8, h * 0.93], [0, h]])).getPoints(60));
  const side = wheel.bright ? '#b4b7b6' : '#2a2d31';
  const parts = [
    [cushion(hub, 0.036, 0, 0, 0.018, 0.012), '#26292c'],
    [new THREE.TorusGeometry(0.0195, 0.0024, 8, 28).translate(0, 0.004, 0.0185), METAL],
    [new THREE.TorusGeometry(0.0095, 0.0018, 8, 20).translate(0, 0.004, 0.0185), METAL],
    ...[-1, 1].flatMap((s) => [
      [cushion(new THREE.Shape(V2(s > 0 ? [[0.045, 0.024], [0.176, 0.013], [0.176, -0.016], [0.045, -0.032]] : [[-0.045, -0.032], [-0.176, -0.016], [-0.176, 0.013], [-0.045, 0.024]])), 0.016, 0, 0, 0.001, 0.004), side, wheel.bright ? SHINY : undefined],
      [plate(rounded(0.066, 0.026, 0.008), 0.002, s * 0.108, 0.0005, 0.0022), '#111315'],
      ...[0.09, 0.108, 0.126].flatMap((x) => [[plate(rounded(0.0145, 0.02, 0.004), 0.002, s * x, 0.0005, 0.0036), '#24272a'], [box(0.006, 0.0018, 0.0004, s * x, 0.0005, 0.0038), '#c9ced1']]),
      ...(wheel.bright || wheel.plain ? [] : [[strip([[s * 0.06, -0.034], [s * 0.12, -0.026], [s * 0.172, -0.019]], 0.004, 0.012, 0.0022), METAL]]),
    ]),
  ];
  const infill = (w0, w1) => [cushion(new THREE.Shape(V2([[-w1, -0.178], [w1, -0.178], [w0, -0.03], [-w0, -0.03]])), 0.014, 0, 0, -0.001, 0.003), '#222528'];
  if (wheel.low === 'legs') { // two legs with a gap between them
    const [w0, w1] = wheel.wide ? [0.052, 0.034] : [0.036, 0.022];
    for (const s of [-1, 1]) parts.push([strip([[s * w0, -0.03], [s * w1, -0.178]], 0.02, 0.014, -0.002), '#222528'], [strip([[s * (w0 + 0.003), -0.035], [s * (w1 + 0.003), -0.176]], 0.007, 0.012, 0.0005), wheel.plain ? '#3a3e42' : METAL]);
  } else if (wheel.low === 'single') {
    parts.push(infill(0.04, 0.03), [cushion(new THREE.Shape(V2([[-0.021, -0.174], [0.021, -0.174], [0.026, -0.11], [-0.026, -0.11]])), 0.01, 0, 0, 0.002, 0.002), wheel.bright ? '#b4b7b6' : '#15171a', SHINY]);
  } else if (wheel.low === 'plate') { // a broad bright plate with an opening in it
    const shape = new THREE.Shape(V2([[-0.05, -0.18], [0.05, -0.18], [0.062, -0.03], [-0.062, -0.03]]));
    shape.holes.push(new THREE.Path(V2([[-0.03, -0.158], [0.03, -0.158], [0.042, -0.05], [-0.042, -0.05]])));
    parts.push([plate(shape, 0.012, 0, 0, 0.001), '#b4b7b6', SHINY]);
  } else parts.push(infill(0.046, 0.026), [strip([[-a * 0.98, h * 0.2], [-0.056, -0.05], [-0.036, -0.12], [-0.026, -0.172], [0, -0.178], [0.026, -0.172], [0.036, -0.12], [0.056, -0.05], [a * 0.98, h * 0.2]], 0.005, 0.012, 0.0025), METAL]); // a bright shield down to the rim
  return parts;
}

/** What is on top of a plain seat: seams, stripes and quilting. at: where its two pads are, [x, y, lean, deep]. */
export function upholstery({ trim, seat = {} }, z, at) {
  const parts = [];
  // On a pad: across the car, along the pad, and how wide and long. It stands out a little on both sides.
  const on = ([x, y, lean, deep], across, along, w, h, color, out = 0.003) => parts.push([new THREE.BoxGeometry(deep + 2 * out, h, w).translate(0, along, 0).rotateZ(lean).translate(x, y, z + across), color]);
  const dark = '#' + new THREE.Color(trim.cloth).multiplyScalar(0.42).getHexString();
  const seam = seat.stitch ?? dark;
  for (const pad of seat.sit ? at.slice(1) : at) { // plain cushions of another color have none of it
    const n = seat.pleats ?? 0;
    for (let i = 1; i <= n; i++) {
      if (seat.along) on(pad, (i / (n + 1) - 0.5) * 0.28, 0, 0.0035, 0.4, dark, 0.0006);
      else on(pad, 0, (i / (n + 1) - 0.5) * 0.46, 0.3, 0.0035, seam, 0.0006);
    }
    if (seat.stitch) for (const s of [-1, 1]) on(pad, s * 0.153, 0, 0.0035, 0.44, seam, 0.0008);
    if (seat.stripes) for (const s of [-1, 1]) on(pad, s * 0.075, 0, 0.038, 0.46, seat.stripes, 0.0012);
    if (seat.weave) for (let i = 0; i < 9; i++) on(pad, (i / 8 - 0.5) * 0.28, 0, 0.0016, 0.42, dark, 0.0005);
    if (seat.quilt) { // staggered hexagons
      const [x, y, lean, deep] = pad;
      for (let j = 0; j < 5; j++) for (let i = 0; i < 5 - (j % 2); i++) {
        const [c, k] = [(i - 2 + (j % 2) / 2) * 0.064, (j - 2) * 0.06];
        for (const s of [-1, 1]) parts.push([new THREE.RingGeometry(0.0318, 0.0345, 6).rotateY((s * Math.PI) / 2).translate(s * (deep / 2 + 0.0008), k, c).rotateZ(lean).translate(x, y, z), seat.quilt]);
      }
    }
  }
  return parts;
}
