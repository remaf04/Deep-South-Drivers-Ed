// Vehicles whose skin is one smooth surface, worked out from our own measured outlines and thinned out by tools/cars, instead
// of put together from panels while the game runs. Each comes in a file of its own; until it is there, coachwork.js draws it.
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { level, onWheels, placed } from './bodies.js';
import { cabinCode } from './coachwork.js';
import { FINISH } from './surfaces.js';

const bodies = new Map(); // what src/sculpted/<slug>.js holds
export const isSculpted = (slug) => bodies.has(slug);
/** Fetches the body of a vehicle. */
export async function fetchSculpted(slug) {
  if (!bodies.has(slug)) bodies.set(slug, (await import(`./sculpted/${slug}.js`)).BODY);
}

const TURN = 32000; // steps in the length of a normal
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

const CORNER = 12, TRIANGLE = 6; // bytes
/** The pieces of one look of a body, as { piece: { part: geometry } }. A corner's color has the dark of its surroundings in it already. */
function unpack({ steps, tones, looks, cabin, data }, wanted) {
  const size = (look) => looks[look].reduce((n, [, corners, triangles]) => n + corners * CORNER + triangles * TRIANGLE, 0);
  const order = Object.keys(looks);
  const from = order.slice(0, order.indexOf(wanted)).reduce((n, look) => n + size(look), 0);
  const first = Math.floor(from / 3); // three bytes in four letters
  const bytes = Uint8Array.from(atob(data.slice(first * 4, Math.ceil((from + size(wanted)) / 3) * 4)), (c) => c.charCodeAt(0));
  const next = reader(bytes.slice(from - first * 3));
  const code = cabinCode(...cabin, 0);
  const kinds = Object.values(tones).map(([hex, finish, part]) => ({ part, finish: FINISH[finish], color: new THREE.Color(hex) }));
  return Object.fromEntries(looks[wanted].map(([name, corners, triangles]) => {
    const spots = next(Int16Array, corners * 3, 3), turns = next(Int16Array, corners * 2, 2), order = next(Uint16Array, triangles * 3, 1);
    const kind = next(Uint8Array, corners), light = next(Uint8Array, corners);
    const lists = {};
    for (const i of order) (lists[kinds[kind[i]].part] ??= []).push(i);
    return [name, Object.fromEntries(Object.entries(lists).map(([part, list]) => {
      const position = new Float32Array(list.length * 3), normal = new Float32Array(list.length * 3), color = new Float32Array(list.length * 4);
      list.forEach((i, k) => {
        for (let j = 0; j < 3; j++) position[k * 3 + j] = spots[i * 3 + j] / steps;
        unfold(turns[i * 2], turns[i * 2 + 1], normal, k * 3);
        const { color: c, finish } = kinds[kind[i]];
        const dim = part === 'window' ? 1 : light[i] / 255;
        color.set([c.r * dim, c.g * dim, c.b * dim, finish], k * 4);
      });
      const g = new THREE.BufferGeometry();
      for (const [key, value, size] of [['position', position, 3], ['normal', normal, 3], ['color', color, 4]]) g.setAttribute(key, new THREE.BufferAttribute(value, size));
      return [part, part === 'window' ? placed(g, code) : level(g)];
    }))];
  }));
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

const both = (g) => mergeGeometries([g, mirrored(g)]);

/** A vehicle in the parts that buildModel() in vehicles.js gives. look: one of LOOKS there. */
export function sculpted({ slug, axle, track, wheelRadius: r }, look) {
  const { half, wheel, single, still } = unpack(bodies.get(slug), look);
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
  const body = bodies.get(slug);
  const { half, wheel, still } = unpack(body, 'fine');
  const pair = (g) => [lampOf(mirrored(g)), lampOf(g.clone())];
  const turns = [only(half.turn, (x) => x < 0), only(half.turn, (x) => x > 0)]; // the back, the front
  const belt = body.cabin[2];
  const high = (x, y, z) => y > belt + 0.1 && z < 0.22; // the brake lamp in the back glass, or over it
  const sided = (g) => (side) => (side > 0 ? g.clone() : mirrored(g));
  half.head.computeBoundingBox();
  const lamp = half.head.boundingBox.max.y - 0.3; // the fog lamps are lower
  return {
    shell: both(half.shell), fixed: both(half.fixed), windows: both(half.window), cover: both(half.cover), wheel: sided(wheel.fixed), caliper: sided(still.fixed),
    lamps: {
      head: [mirrored(half.head), half.head.clone()].map((g) => lampOf(g, only(g, (x, y) => y > lamp))),
      brake: pair(only(half.brake, (...at) => !high(...at))), high: lampOf(both(only(half.brake, high))), reverse: pair(half.reverse),
      left: turns.map((g) => lampOf(mirrored(g))), right: turns.map((g) => lampOf(g)),
    },
  };
}
