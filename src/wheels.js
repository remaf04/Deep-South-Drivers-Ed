// The wheels of the drawn vehicles, all solid: a tire with rounded shoulders, a rim with a deep dark barrel, spokes that dish
// toward the hub, a cap, and behind them the disc of the brake and its caliper.
import * as THREE from 'three';
import { mergeGeometries, toCreasedNormals } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { DARK, level, paint } from './bodies.js';

const [HUB, MID, RIM] = [0.13, 0.4, 0.68]; // where spokes begin and end, as shares of the radius

/**
 * The spokes of a wheel, each as [distance from the middle, angle, half its width] from the hub outward, distances in shares of
 * the radius. many: how many; hub and rim: how wide they are there; lean: rad that they swing round on their way out.
 */
export function spokesOf({ many, hub, rim, lean = 0 }) {
  return Array.from({ length: many }, (_, k) => {
    const a = (k / many) * 2 * Math.PI + Math.PI / 2;
    return [[HUB, a, hub / 2], [MID, a + lean * 0.4, (hub * 0.55 + rim * 0.45) / 2], [RIM, a + lean, rim / 2]];
  });
}

const metalOf = (v) => (v.dark ? '#8d9499' : '#c3c9cd');
/** Round the axis of a wheel: points as [radius, how far out]. */
const round = (points, n) => new THREE.LatheGeometry(points.map(([radius, z]) => new THREE.Vector2(Math.max(radius, 1e-3), z)), n).rotateX(Math.PI / 2);

/** One spoke as a bar with a flat face, broken edges and flanks. out(share): how far out its face is; deep: m from there to its back. */
function arm(line, r, out, deep, twist) {
  const rows = line.map(([d, a, w], i) => {
    const [c, s] = [Math.cos(a), Math.sin(a)];
    const at = (side, z) => [r * (d * c - side * s), r * (d * s + side * c), z];
    const z = out((d - HUB) / (RIM - HUB)), t = twist * (1 - i / line.length);
    return [at(-w * 1.16, z - deep), at(-w, z - 0.006 - t), at(-w * 0.8, z - t), at(w * 0.8, z), at(w, z - 0.006), at(w * 1.16, z - deep)];
  });
  const made = [];
  for (let i = 1; i < rows.length; i++) for (let j = 1; j < rows[0].length; j++) {
    const [a, b, c, d] = [rows[i - 1][j - 1], rows[i][j - 1], rows[i][j], rows[i - 1][j]];
    made.push(...a, ...b, ...c, ...a, ...c, ...d);
  }
  const g = new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute(made, 3));
  g.computeVertexNormals();
  const { array } = g.attributes.normal; // one for each face, though it is not quite even
  for (let i = 0; i < array.length; i += 18) for (let k = 0; k < 3; k++) { const mean = (array[i + k] + array[i + 9 + k]) / 2; for (let j = k; j < 18; j += 3) array[i + j] = mean; }
  return g;
}

/**
 * A wheel round its hub at the middle, r in radius and wide, its face to side s. fine: false for one that is far off: a tire,
 * a dark well and flat spokes. The caliper, which does not turn, is caliper().
 */
export function wheel(v, r, wide, s, fine = true) {
  const h = wide / 2;
  const turned = (list) => mergeGeometries(list.map((g) => level(g.index ? g.toNonIndexed() : g))).rotateY(s > 0 ? 0 : Math.PI);
  if (!fine) return turned(simple(v, r, h, 12, true));
  const metal = metalOf(v);
  const smoothed = (points, n, color, finish) => paint(toCreasedNormals(round(points, n), 0.7), color, finish);
  const [back, disc] = [-h * 0.55, h - 0.1];
  const parts = [
    smoothed([[r * 0.62, -h], [r * 0.95, -h], [r, -h * 0.76], [r, h * 0.76], [r * 0.985, h * 0.9], [r * 0.95, h], [r * 0.84, h + 0.006], [r * 0.725, h - 0.002]], 26, DARK, 'matte'),
    smoothed([[r * 0.74, h + 0.003], [r * 0.705, h + 0.005], [r * 0.675, h - 0.016]], 26, metal), // the rim's lip
    smoothed([[r * 0.675, h - 0.016], [r * 0.6, back], [0, back]], 16, '#101214', 'satin'), // its barrel
    smoothed([[r * 0.5, disc - 0.022], [r * 0.5, disc], [r * 0.24, disc]], 18, '#a9aeb2'), // the brake
    smoothed([[r * 0.185, h - 0.07], [r * 0.17, h - 0.03], [r * 0.1, h - 0.026]], 15, metal), // the hub, and its cap
    smoothed([[r * 0.1, h - 0.026], [r * 0.085, h - 0.012], [0, h - 0.009]], 12, '#3d4449', 'satin'),
  ];
  const out = (t) => h - 0.004 - 0.026 * (1 - t) ** 2; // further in at the hub
  for (const line of spokesOf(v.spokes)) parts.push(paint(arm(line, r, out, 0.034, 0.007), metal));
  for (let k = 0; k < 5; k++) { const a = (k / 5) * 2 * Math.PI; parts.push(paint(new THREE.CircleGeometry(0.008, 6).translate(r * 0.135 * Math.cos(a), r * 0.135 * Math.sin(a), h - 0.026), '#3d4449', 'satin')); }
  return turned(parts);
}

/** The same with few corners: a tire, a dark well in it, and spokes that are only their faces. */
function simple(v, r, h, n, inside) {
  const ring = (points, color, finish) => paint(round(points, n), color, finish);
  const made = [];
  for (const line of spokesOf(v.spokes)) {
    const [[d0, a0, w0], [d1, a1, w1]] = [line[0], line.at(-1)];
    const at = (d, a, w) => [r * (d * Math.cos(a) - w * Math.sin(a)), r * (d * Math.sin(a) + w * Math.cos(a)), h - 0.004];
    const [p0, p1, p2, p3] = [at(d0 * 0.4, a0, -w0), at(d1, a1, -w1), at(d1, a1, w1), at(d0 * 0.4, a0, w0)];
    made.push(...p0, ...p1, ...p2, ...p0, ...p2, ...p3);
  }
  const spokes = new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute(made, 3));
  spokes.computeVertexNormals();
  return [
    ring(inside ? [[r, -h], [r, h], [r * 0.72, h]] : [[r, -h * 0.6], [r, h], [r * 0.72, h]], DARK), ...(inside ? [ring([[r * 0.74, h + 0.002], [r * 0.67, h + 0.002]], metalOf(v))] : []),
    paint(new THREE.CircleGeometry(r * 0.73, n).translate(0, 0, h - 0.02), '#101214'), paint(spokes, metalOf(v)),
  ];
}
/** A wheel for very far off. */
export const drum = (v, r, wide, s) => mergeGeometries(simple(v, r, wide / 2, 8, false).map((g) => level(g.index ? g.toNonIndexed() : g))).rotateY(s > 0 ? 0 : Math.PI);

/** What clasps the brake of such a wheel, toward the back of the car: a small block that does not turn. */
export function caliper(r, wide, s) {
  const [a0, a1] = [Math.PI - 0.42, Math.PI + 0.42];
  const shape = new THREE.Shape();
  shape.absarc(0, 0, r * 0.56, a0, a1, false).absarc(0, 0, r * 0.34, a1, a0, true);
  const g = new THREE.ExtrudeGeometry(shape, { depth: 0.032, curveSegments: 3, bevelEnabled: false }).translate(0, 0, wide / 2 - 0.096);
  if (s < 0) g.translate(0, 0, -(wide - 0.16));
  return level(paint(g, '#6a7177', 'satin'));
}
