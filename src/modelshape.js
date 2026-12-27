// Turns any car model into a body for the game, whatever its size, direction and names: see readModel().
// Our cars face +x with +y up and +z to the right, stand on y = 0 and have the middle of the wheelbase at x = 0.
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { cornerOf, endOf, isGlass, kindOf, lightOf } from './nodenames.js';

const PAINTED = /paint|body/i; // materials that take the car's color, in a file made for the game
const CORNERS = ['front left', 'front right', 'rear left', 'rear right'];
const LIT = { head: '#fff6e0', tail: '#ff2418', brake: '#ff2418', reverse: '#ffffff', left: '#ffa412', right: '#ffa412' };

const middle = (b) => b.getCenter(new THREE.Vector3());
const sizeOf = (b) => b.getSize(new THREE.Vector3());
const around = (pieces) => pieces.reduce((b, p) => b.union(p.box), new THREE.Box3());

/** A copy with plain numbers and only what the game draws, moved to where it is in the scene. */
function plain(source, matrix, { map, colors }, from = 0, count = Infinity) {
  const { position, normal, uv, color } = source.attributes;
  const index = source.index;
  const end = Math.min(from + count, index ? index.count : position.count);
  const at = new Map(); // corner in the file -> here
  const order = [];
  const taken = [];
  for (let i = from; i < end; i++) {
    const v = index ? index.getX(i) : i;
    if (!at.has(v)) { at.set(v, taken.length); taken.push(v); }
    order.push(at.get(v));
  }
  const copy = (attribute, size, get) => { const a = new Float32Array(taken.length * size); taken.forEach((v, i) => get(attribute, v, a, i * size)); return new THREE.BufferAttribute(a, size); };
  const xyz = (a, v, out, i) => { out[i] = a.getX(v); out[i + 1] = a.getY(v); out[i + 2] = a.getZ(v); };
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', copy(position, 3, xyz));
  if (matrix.determinant() < 0) for (let i = 0; i < order.length; i += 3) [order[i + 1], order[i + 2]] = [order[i + 2], order[i + 1]]; // mirrored
  g.setIndex(order);
  if (normal) g.setAttribute('normal', copy(normal, 3, xyz)); else g.computeVertexNormals();
  if (map) g.setAttribute('uv', uv ? copy(uv, 2, (a, v, out, i) => { out[i] = a.getX(v); out[i + 1] = a.getY(v); }) : new THREE.BufferAttribute(new Float32Array(taken.length * 2), 2));
  if (colors) g.setAttribute('color', color ? copy(color, 3, xyz) : new THREE.BufferAttribute(new Float32Array(taken.length * 3).fill(1), 3));
  return g.applyMatrix4(matrix);
}

/** The triangles of a piece, apart by what sort(x and z of its middle, its corners in position) says of each. */
function split(piece, sort) {
  const { position } = piece.geometry.attributes;
  const { index } = piece.geometry;
  const heaps = new Map();
  for (let i = 0; i < index.count; i += 3) {
    const [a, b, c] = [index.getX(i), index.getX(i + 1), index.getX(i + 2)];
    const key = sort((position.getX(a) + position.getX(b) + position.getX(c)) / 3, (position.getZ(a) + position.getZ(b) + position.getZ(c)) / 3, [a, b, c]);
    if (!heaps.has(key)) heaps.set(key, []);
    heaps.get(key).push(a, b, c);
  }
  if (heaps.size === 1) return [piece];
  return [...heaps.values()].map((list) => {
    const g = piece.geometry.clone();
    g.setIndex(list);
    return measured({ ...piece, geometry: plain(g, new THREE.Matrix4(), { map: !!g.attributes.uv, colors: !!g.attributes.color }) });
  });
}
function measured(piece) {
  piece.geometry.computeBoundingBox();
  piece.box = piece.geometry.boundingBox;
  return piece;
}

/** Everything that can be drawn, each with the names that tell what it is. */
function collect(scene) {
  const pieces = [];
  scene.updateMatrixWorld(true);
  scene.traverse((o) => {
    if (!o.isMesh || !o.geometry.attributes.position) return;
    const names = [];
    for (let p = o; p && p !== scene; p = p.parent) names.push(p.userData.name ?? p.name); // the loader takes : and . out of names, and keeps the old one
    const add = (material, from, count) => pieces.push(measured({
      names, material, all: [...names, material.name], kind: kindOf([...names, material.name]), corner: names.map(cornerOf).find((c) => c !== null) ?? null,
      geometry: plain(o.geometry, o.matrixWorld, { map: !!material.map, colors: !!material.vertexColors }, from, count),
    }));
    if (Array.isArray(o.material)) for (const { start, count, materialIndex } of o.geometry.groups) add(o.material[materialIndex], start, count);
    else add(o.material);
  });
  return pieces.filter((p) => p.geometry.index.count);
}

const move = (pieces, matrix) => { for (const p of pieces) { p.geometry.applyMatrix4(matrix); measured(p); } };
const turned = (axis, angle) => new THREE.Matrix4()[`makeRotation${axis}`](angle);

/** Up is +y, the nose at +x: from the size, the names of the wheels, and what else sits at one end of a car. */
function orient(pieces, turn) {
  const named = pieces.filter((p) => p.kind === 'wheel' || p.kind === 'caliper');
  let size = sizeOf(around(pieces));
  // A car is the lowest way up, and by a good margin. Exports with z or x up lie on their side here
  const low = Math.min(size.x, size.y, size.z);
  if (low < size.y * 0.92) move(pieces, low === size.z ? turned('X', -Math.PI / 2) : turned('Z', Math.PI / 2));
  if (named.length) {
    const [all, wheels] = [middle(around(pieces)), middle(around(named))];
    if (wheels.y > all.y + 0.1 * sizeOf(around(pieces)).y) move(pieces, turned('X', Math.PI)); // on its roof
  }
  size = sizeOf(around(pieces));
  if (size.z > size.x) move(pieces, turned('Y', Math.PI / 2)); // glTF asks for a nose at +z

  const at = middle(around(pieces)).x;
  const ends = [[], []];
  for (const p of named) if (p.corner !== null) ends[p.corner < 2 ? 0 : 1].push(middle(p.box).x);
  const mean = (list) => list.reduce((a, b) => a + b, 0) / list.length;
  let forward = ends.every((e) => e.length) ? mean(ends[0]) - mean(ends[1]) : 0;
  if (!forward) for (const p of pieces) { const x = middle(p.box).x - at; if (Math.abs(x) > size.x * 0.12) forward += Math.sign(x) * endOf(p.all); }
  if (forward < 0) move(pieces, turned('Y', Math.PI));
  if (turn) move(pieces, turned('Y', turn * Math.PI / 180));
}

/** The real length, on the ground, in the middle; and the real width, if the model is a little off. */
function resize(pieces, v, warn) {
  const box = around(pieces);
  const size = sizeOf(box);
  const scale = v.targetLength / size.x;
  if (!(scale > 0 && scale < Infinity)) throw new Error('it has no length');
  const c = middle(box);
  move(pieces, new THREE.Matrix4().makeScale(scale, scale, scale).multiply(new THREE.Matrix4().makeTranslation(-c.x, -box.min.y, -c.z)));
  // Without the mirrors, which hang out above the doors' middle
  let half = 0;
  for (const { geometry: { attributes: { position } } } of pieces) for (let i = 0; i < position.count; i++) if (position.getY(i) < v.height * 0.45) half = Math.max(half, Math.abs(position.getZ(i)));
  const off = v.half / half;
  if (Math.abs(off - 1) > 0.15) warn(`is ${(half * 2).toFixed(2)} m wide at its length, not ${v.width}. Is that the right vehicle or class?`);
  if (Math.abs(off - 1) > 0.04) move(pieces, new THREE.Matrix4().makeScale(1, 1, Math.min(1.08, Math.max(0.92, off))));
}

const cornerAt = (x, z) => (x > 0 ? 0 : 2) + (z > 0 ? 1 : 0);

/** Where a wheel turns round, and how large it is: { at, radius }, or null if these pieces are no wheel. */
function hubOf(pieces) {
  if (!pieces.length) return null;
  const tall = Math.max(...pieces.map((p) => sizeOf(p.box).y));
  const tires = pieces.filter((p) => sizeOf(p.box).y > tall * 0.92);
  const box = around(tires);
  const { x: long } = sizeOf(box);
  if (tall < 0.3 || tall > 1.3 || long < tall * 0.8 || long > tall * 1.6) return null;
  // The tire's top and bottom are right over and under the hub, even when a bit of the axle hangs on it
  const [top, bottom] = [[], []];
  for (const { geometry: { attributes: { position } } } of tires) {
    for (let i = 0; i < position.count; i++) {
      const y = position.getY(i);
      if (y > box.max.y - tall * 0.015) top.push(position.getX(i));
      if (y < box.min.y + tall * 0.015) bottom.push(position.getX(i));
    }
  }
  const mid = (list) => (Math.min(...list) + Math.max(...list)) / 2;
  const at = middle(box);
  if (long > tall * 1.05) at.x = (mid(top) + mid(bottom)) / 2;
  return { at, radius: sizeOf(box).y / 2 };
}

/** Takes the wheels and calipers out of the pieces: { wheels, calipers, hubs, rest }, wheels null if they can't be told apart. */
function undress(pieces, v, warn, minor) {
  const [wheels, calipers] = [[[], [], [], []], [[], [], [], []]];
  let rest = [];
  const spans = ({ box }) => box.min.x < -0.5 && box.max.x > 0.5 || box.min.z < -0.3 && box.max.z > 0.3;
  for (const p of pieces) {
    if (p.kind !== 'wheel' && p.kind !== 'caliper') { rest.push(p); continue; }
    for (const q of spans(p) ? split(p, cornerAt) : [p]) { // all four in one mesh is common
      const c = middle(q.box);
      (p.kind === 'wheel' ? wheels : calipers)[cornerAt(c.x, c.z)].push(q);
    }
  }
  if (wheels.every((w) => !w.length)) {
    warn('has no parts that are named as wheels: they stay still with the body');
    return { wheels: null, calipers: null, rest: pieces };
  }
  const hubs = wheels.map(hubOf);
  const lost = hubs.flatMap((h, i) => (h ? [] : [CORNERS[i]]));
  if (lost.length) {
    warn(`has no wheel of its own at the ${lost.join(', ')}: all four stay still with the body`);
    return { wheels: null, calipers: null, rest: pieces };
  }
  // Whatever is round and sits on the same axle turns with it: tires, hub caps and discs with names that say nothing
  rest = rest.filter((p) => {
    const i = hubs.findIndex(({ at, radius }) => { const [c, s] = [middle(p.box), sizeOf(p.box)]; return Math.hypot(c.x - at.x, c.y - at.y) < 0.03 && Math.abs(c.z - at.z) < 0.25 && Math.abs(s.x / s.y - 1) < 0.08 && s.y < radius * 3.2 && s.z < 0.5; });
    if (i < 0) return true;
    wheels[i].push(p);
    hubs[i].radius = Math.max(hubs[i].radius, sizeOf(p.box).y / 2);
    return false;
  });
  // And bits of the body that hang on a wheel stay behind when it turns
  wheels.forEach((list, i) => {
    const { at, radius } = hubs[i];
    const out = (position, v) => Math.hypot(position.getX(v) - at.x, position.getY(v) - at.y) > radius * 1.05;
    wheels[i] = list.flatMap((p) => {
      const { position } = p.geometry.attributes;
      if (p.box.max.x - at.x < radius * 1.05 && at.x - p.box.min.x < radius * 1.05 && p.box.max.y - at.y < radius * 1.05) return [p];
      return split(p, (x, z, corners) => corners.some((v) => out(position, v))).filter((q) => {
        const g = q.geometry.attributes.position;
        for (let k = 0; k < g.count; k++) if (out(g, k)) { rest.push({ ...q, kind: null }); return false; }
        return true;
      });
    });
  });
  const bare = calipers.flatMap((c, i) => (c.length ? [] : [CORNERS[i]]));
  if (bare.length) minor(bare.length === 4 ? 'has no brake calipers of its own' : `has no brake caliper at the ${bare.join(', ')}`);
  return { wheels, calipers, hubs, rest };
}

/** Moves the wheel arches to where our wheels are. The ends of the car stay where they are. */
function seat(rest, hubs, v, warn) {
  // Up or down with the wheels: ours may be smaller than those of a raised truck
  const lift = v.wheelRadius - hubs.reduce((a, h) => a + h.at.y, 0) / 4;
  if (Math.abs(lift) > 0.005) move(rest, new THREE.Matrix4().makeTranslation(0, Math.max(-0.15, Math.min(0.15, lift)), 0));
  const [front, rear] = [(hubs[0].at.x + hubs[1].at.x) / 2, (hubs[2].at.x + hubs[3].at.x) / 2];
  if (Math.abs(front - v.axle) < 0.012 && Math.abs(rear + v.axle) < 0.012) return;
  if (Math.abs((front - rear) / v.wheelbase - 1) > 0.12) { warn(`has a wheelbase of ${(front - rear).toFixed(2)} m, not ${v.wheelbase}: its arches won't fit. Set wheelbase`); return; }
  const [tip, tail] = [v.targetLength / 2, -v.targetLength / 2];
  const bend = (x) => (x > front ? v.axle + (x - front) * (tip - v.axle) / (tip - front) : x < rear ? -v.axle + (x - rear) * (tail + v.axle) / (tail - rear) : -v.axle + (x - rear) * v.wheelbase / (front - rear));
  for (const p of rest) {
    const { position } = p.geometry.attributes;
    for (let i = 0; i < position.count; i++) position.setX(i, bend(position.getX(i)));
    measured(p);
  }
}

/** A light that has its own say over how bright it is, also when others share its material. */
function lamp(source, role) {
  const m = source.clone();
  if (!m.emissive) return m;
  if (!m.emissiveMap && m.emissive.r + m.emissive.g + m.emissive.b < 0.05) m.emissiveMap = m.map; // the pattern of the glass
  m.emissive.set(LIT[role]);
  m.emissiveIntensity = 0;
  return m;
}

/** Can the names it hangs in tell that this is a light? Not for the black housings and chrome round one. */
const shines = ({ material: { name } }) => !/black|dark|chrome|metal|plastic|paint|body/i.test(name);

/** Which lights a piece holds: [[role, piece]]. Those of both sides or ends in one mesh come apart. */
function lightsOf(p) {
  const role = lightOf(shines(p) ? p.all : [p.material.name]);
  if (!role || (role === 'light' && isGlass(p.material.name))) return null;
  const long = p.box.min.x < -1 && p.box.max.x > 1;
  const apart = role === 'turn' ? split(p, (x, z) => (z > 0 ? 1 : 0) + (x > 0 ? 2 : 0)) : long ? split(p, (x) => Math.sign(x)) : [p];
  return apart.map((q) => {
    const c = middle(q.box);
    return [role === 'turn' ? (c.z > 0 ? 'right' : 'left') : role === 'light' || role === 'tail' ? (c.x > 0 ? 'head' : 'tail') : role, q];
  });
}

/** See-through without a second look at the scene, which transmission would take. */
function clearGlass({ name, color }) {
  const tint = color?.clone() ?? new THREE.Color('#ffffff');
  return new THREE.MeshPhysicalMaterial({ name, color: tint, transmission: 0, transparent: true, opacity: 0.35, roughness: 0.05, metalness: 0, depthWrite: false });
}

/** Its own colors and pictures, in a material that the sky shows in as it does in our cars. */
function common(m) {
  const { color, map, vertexColors, transparent, opacity, alphaTest, side, emissive, emissiveMap, metalness = 0, name } = m;
  const material = new THREE.MeshStandardMaterial({ roughness: Math.max(0.15, m.roughness ?? 0.6), metalness: map ? 0 : Math.min(0.6, metalness), map, vertexColors, transparent, opacity, alphaTest, side, emissiveMap, name });
  if (color) material.color.copy(color);
  if (emissive) material.emissive.copy(emissive);
  if (metalness > 0.5 && !map && Math.max(material.color.r, material.color.g, material.color.b) < 0.05) material.color.set('#8d9499');
  return material;
}

/** One part for each material: some models come in hundreds of pieces. */
function merged(pieces) {
  const heaps = new Map();
  for (const p of pieces) {
    const key = `${p.material.uuid}|${p.geometry.attributes.uv ? 1 : 0}${p.geometry.attributes.color ? 1 : 0}`;
    if (!heaps.has(key)) heaps.set(key, []);
    heaps.get(key).push(p);
  }
  return [...heaps.values()].map((heap) => ({ material: heap[0].material, tinted: heap[0].tinted, geometry: heap.length > 1 ? mergeGeometries(heap.map((p) => p.geometry)) : heap[0].geometry }));
}

/**
 * scene: from the loader; v: the vehicle, see garage.js; lamps: from the file, see modellamps.js, or null.
 * Gives { parts, wheels, calipers, lights, lamps, warnings }. wheels: front left, front right, rear left, rear right, each a
 * list of parts round its hub, or null if they are part of the body. calipers: the same, for what steers but doesn't turn.
 * lights: { head, tail, brake, reverse, left, right }, each a list of { geometry, material, glow, tinted }, those that there are.
 * A part is { geometry, material, tinted }. Whatever a model lacks is said in warnings, and the rest of it still drives.
 */
export function readModel(scene, v, { lamps = null } = {}) {
  const warnings = [];
  const warn = (text) => warnings.push(`${v.name} ${text}`);
  const minor = lamps || v.isTraffic ? () => {} : warn; // a file made for the game leaves calipers out on purpose
  let pieces = collect(scene);
  if (!pieces.length) throw new Error('there is nothing to draw in it');
  orient(pieces, v.turn);
  resize(pieces, v, warn);
  let { wheels, calipers, hubs, rest } = undress(pieces, v, warn, minor);
  if (v.isTraffic) { // seen from outside, and many of them
    calipers = null;
    rest = rest.filter((p) => p.kind !== 'interior');
  }
  if (wheels) seat(rest, hubs, v, warn);

  // Materials, each made over once
  const own = new Map();
  const finish = (p) => {
    const { material: m } = p;
    if (!own.has(m)) own.set(m, v.glass === 'clear' && isGlass(m.name, m) ? clearGlass(m) : common(m));
    return { geometry: p.geometry, material: own.get(m), tinted: PAINTED.test(m.name) && !isGlass(m.name, m) };
  };
  const lights = {};
  if (!lamps) {
    const forms = new Map();
    rest = rest.filter((p) => {
      const found = p.kind === 'interior' ? null : lightsOf(p);
      if (!found) return true;
      for (const [role, { geometry, material }] of found) {
        const key = `${material.uuid}|${role}`;
        if (!forms.has(key)) forms.set(key, lamp(common(material), role));
        (lights[role] ??= []).push({ geometry, material: forms.get(key), tinted: false, glow: /glow/i.test(p.all.join(' ')) });
      }
      return false;
    });
    const missing = ['head', 'brake', 'reverse'].filter((k) => !lights[k] && !(k === 'brake' && lights.tail));
    if (missing.length) warn(`has no ${missing.join(', ')} lights of its own: the game's light up in their place`);
  }
  const center = (list, i) => {
    const { at, radius } = hubs[i];
    const s = v.wheelRadius / radius;
    const fit = new THREE.Matrix4().makeScale(s, s, 1).multiply(new THREE.Matrix4().makeTranslation(-at.x, -at.y, -at.z));
    return merged(list.map((p) => { p.geometry.applyMatrix4(fit); return finish(p); }));
  };
  return {
    parts: merged(rest.map(finish)), wheels: wheels?.map(center) ?? null, calipers: calipers?.some((c) => c.length) ? calipers.map(center) : null, lights, lamps, warnings,
  };
}
