// Vehicles whose skin is one smooth surface, worked out from our own measured outlines and thinned out by a tool, instead of
// put together from panels while the game runs. For other drivers' cars seen from near; coachwork.js draws all the rest.
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { level, onWheels, placed } from './bodies.js';
import { cabinCode } from './coachwork.js';
import { CAMRY } from './sculpted.camry.js';
import { FINISH } from './surfaces.js';

const SCULPTED = { 'toyota-camry': CAMRY };
export const isSculpted = (slug) => slug in SCULPTED;

const FINE = 12000, TURN = 32000; // steps in a metre, and in the length of a normal
/** Reads whole numbers one list after the other, each kept as the difference to the one before it (step: so many places back). */
function reader(bytes) {
  let at = 0;
  return (Kind, count, step = 0) => {
    const list = new Kind(bytes.buffer.slice(at, at += count * Kind.BYTES_PER_ELEMENT));
    if (step) for (let i = step; i < count; i++) list[i] += list[i - step];
    return list;
  };
}

/** A normal folded into two numbers: the two sides of a double pyramid, opened out flat. */
function unfold(a, b, out, i) {
  let x = a / TURN, z = b / TURN;
  const y = 1 - Math.abs(x) - Math.abs(z);
  if (y < 0) [x, z] = [(1 - Math.abs(z)) * (x < 0 ? -1 : 1), (1 - Math.abs(x)) * (z < 0 ? -1 : 1)];
  const l = Math.hypot(x, y, z);
  out[i] = x / l; out[i + 1] = y / l; out[i + 2] = z / l;
}

/** The pieces of a body, as { look: { piece: { part: geometry } } }. A corner's color has the dark of its surroundings in it already. */
function unpack({ tones, looks, data }, code) {
  const next = reader(Uint8Array.from(atob(data), (c) => c.charCodeAt(0)));
  const kinds = Object.values(tones).map(([hex, finish, part]) => ({ part, finish: FINISH[finish], color: new THREE.Color(hex) }));
  return Object.fromEntries(Object.entries(looks).map(([look, pieces]) => [look, Object.fromEntries(pieces.map(([name, corners, triangles]) => {
    const spots = next(Int16Array, corners * 3, 3), turns = next(Int16Array, corners * 2, 2), order = next(Uint16Array, triangles * 3, 1);
    const kind = next(Uint8Array, corners), light = next(Uint8Array, corners);
    const lists = {};
    for (const i of order) (lists[kinds[kind[i]].part] ??= []).push(i);
    return [name, Object.fromEntries(Object.entries(lists).map(([part, list]) => {
      const position = new Float32Array(list.length * 3), normal = new Float32Array(list.length * 3), color = new Float32Array(list.length * 4);
      list.forEach((i, k) => {
        for (let j = 0; j < 3; j++) position[k * 3 + j] = spots[i * 3 + j] / FINE;
        unfold(turns[i * 2], turns[i * 2 + 1], normal, k * 3);
        const { color: c, finish } = kinds[kind[i]];
        const dim = part === 'window' ? 1 : light[i] / 255;
        color.set([c.r * dim, c.g * dim, c.b * dim, finish], k * 4);
      });
      const g = new THREE.BufferGeometry();
      for (const [key, value, size] of [['position', position, 3], ['normal', normal, 3], ['color', color, 4]]) g.setAttribute(key, new THREE.BufferAttribute(value, size));
      return [part, part === 'window' ? placed(g, code) : level(g)];
    }))];
  }))]));
}

/** The same on the other side of the car. */
function mirrored(g) {
  const other = g.clone();
  for (const attribute of Object.values(other.attributes)) {
    const { array, itemSize: n } = attribute;
    for (let i = 0; i < array.length; i += n * 3) for (let j = 0; j < n; j++) [array[i + n + j], array[i + 2 * n + j]] = [array[i + 2 * n + j], array[i + n + j]];
  }
  for (const { array } of [other.attributes.position, other.attributes.normal]) for (let i = 2; i < array.length; i += 3) array[i] *= -1;
  return other;
}

const unpacked = new Map();
const piecesOf = (slug) => {
  const body = SCULPTED[slug];
  if (!unpacked.has(slug)) unpacked.set(slug, unpack(body, cabinCode(...body.cabin, 0)));
  return unpacked.get(slug);
};
const both = (g) => mergeGeometries([g, mirrored(g)]);

/** A vehicle in the parts that buildModel() in vehicles.js gives. look: one of LOOKS there. */
export function sculpted({ slug, axle, track, wheelRadius: r }, look) {
  const { half, wheel, single, still } = piecesOf(slug)[look];
  const spots = [-axle, axle].flatMap((x) => [-1, 1].map((s) => ({ x, s })));
  const at = (g, { x, s }) => (s > 0 ? g.clone() : mirrored(g)).translate(x, r, (s * track) / 2);
  const rest = [half.fixed, half.window, ...(half.reverse ? [half.reverse] : [])].map(both);
  const alone = [...(single ? [single.fixed] : []), ...(still ? spots.map((spot) => at(still.fixed, spot)) : [])]; // wipers; calipers
  return {
    shell: both(half.shell), cover: half.cover ? both(half.cover) : null, head: both(half.head), brake: both(half.brake), left: mirrored(half.turn), right: half.turn,
    ...onWheels([...rest, ...alone], spots.map((spot) => ({ g: at(wheel.fixed, spot), x: spot.x, r }))),
  };
}

/** The triangles of g whose middle is(x, y, z), as a shape of their own. */
function only(g, is) {
  const { array: p } = g.attributes.position;
  const kept = [];
  for (let i = 0; i < p.length; i += 9) if (is(...[0, 1, 2].map((k) => (p[i + k] + p[i + 3 + k] + p[i + 6 + k]) / 3))) kept.push(i / 3);
  const part = new THREE.BufferGeometry();
  for (const [name, { array, itemSize: n }] of Object.entries(g.attributes)) {
    const own = new Float32Array(kept.length * 3 * n);
    kept.forEach((corner, k) => own.set(array.subarray(corner * n, (corner + 3) * n), k * 3 * n));
    part.setAttribute(name, new THREE.BufferAttribute(own, n));
  }
  return part;
}

/** A lamp the way lampBoxes() in coachwork.js gives them, with its own shape. It glows from the middle of main. */
function lampOf(geometry, main = geometry) {
  main.computeBoundingBox();
  const { min, max } = main.boundingBox;
  const { x: deep, y: tall, z: wide } = main.boundingBox.getSize(new THREE.Vector3());
  return Object.assign([deep, tall, wide, max.x > 0 ? max.x : min.x, (min.y + max.y) / 2, (min.z + max.z) / 2], { geometry });
}

/**
 * The same vehicle for the student, whose car lights each lamp by itself, sweeps its wipers, steers and rolls: without wipers,
 * wheels and lamps in fixed. wheel(side) and caliper(side) stand round their hub, side -1 on the left and 1 on the right.
 */
export function sculptedOwn({ slug }) {
  const { half, wheel, still } = piecesOf(slug).fine;
  const pair = (g) => [lampOf(mirrored(g)), lampOf(g.clone())];
  const turns = [only(half.turn, (x) => x < 0), only(half.turn, (x) => x > 0)]; // the back, the front
  const high = (x, y) => y > 1.2; // the brake lamp in the back glass
  const sided = (g) => (side) => (side > 0 ? g.clone() : mirrored(g));
  return {
    shell: both(half.shell), fixed: both(half.fixed), windows: both(half.window), cover: both(half.cover), wheel: sided(wheel.fixed), caliper: sided(still.fixed),
    lamps: {
      head: [mirrored(half.head), half.head.clone()].map((g) => lampOf(g, only(g, (x, y) => y > 0.5))), // not from the fog lamps
      brake: pair(only(half.brake, (...at) => !high(...at))), high: lampOf(both(only(half.brake, high))), reverse: pair(half.reverse),
      left: turns.map((g) => lampOf(mirrored(g))), right: turns.map((g) => lampOf(g)),
    },
  };
}
