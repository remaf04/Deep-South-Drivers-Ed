// The bodies of the ten vehicles, for the student's car and everyone else's, and the AI traffic on the road.
import * as THREE from 'three';
import { mergeGeometries, toCreasedNormals } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { VEHICLES, vehicleOf } from './garage.js';
import { FINISH, paintwork, shade, shadePlane, trimwork } from './surfaces.js';
import { TRUCK } from './traffic.js';

const GLASS = '#1f2a31';
const DARK = '#17191b';
const CHROME = new Set(['#a9aeb2', '#b9bfc3', '#c3c9cd', '#8d9499', '#a9b0b5']);

/** One color all over, with the finish that goes with it in alpha (see FINISH in surfaces.js). */
export function paint(g, color) {
  const flat = g.index ? g.toNonIndexed() : g;
  const c = new THREE.Color(color);
  const { count } = flat.attributes.position;
  const finish = FINISH[color === GLASS ? 'glass' : CHROME.has(color) ? 'chrome' : 'matte'];
  const data = new Float32Array(count * 4);
  for (let i = 0; i < count; i++) data.set([c.r, c.g, c.b, finish], i * 4);
  flat.setAttribute('color', new THREE.BufferAttribute(data, 4));
  flat.deleteAttribute('uv');
  return flat;
}
export const box = (w, h, d, x, y, z, color) => paint(new THREE.BoxGeometry(w, h, d).translate(x, y, z), color);
const slab = (points, width, color, z = 0) => paint(new THREE.ExtrudeGeometry(
  points instanceof THREE.Shape ? points : new THREE.Shape(points.map(([x, y]) => new THREE.Vector2(x, y))), { depth: width, bevelEnabled: false, curveSegments: 7 }).translate(0, 0, z - width / 2), color);

const UP = new THREE.Vector3(0, 1, 0);
/** A bar between two points: w along the car, d across it. */
export function bar(a, b, w, d) {
  const [from, to] = [new THREE.Vector3(...a), new THREE.Vector3(...b)];
  const line = to.clone().sub(from);
  return new THREE.BoxGeometry(w, line.length(), d)
    .applyQuaternion(new THREE.Quaternion().setFromUnitVectors(UP, line.normalize()))
    .translate(...from.add(to).multiplyScalar(0.5).toArray());
}

// ---------------------------------------------------------------- the ten vehicles

const BELT = 0.46; // half the width of the windows' foot, as a share of the car's width
const ROOF = 0.8; // the roof's width, as a share of the windows' foot
const NOSE = 0.91; // the width of the front end, as a share of the car's

/** Every lamp of a vehicle as boxes [depth, height, width, x, y, z]. */
export function lampBoxes(v) {
  const { front: L, half, shape: { cabin, deck }, face, tail: [tw, th, ty, edge] } = v;
  const nose = half * NOSE;
  const both = (box) => [-1, 1].map((side) => box(side));
  const lamps = ([w, h, y, from]) => both((s) => [0.07, h, w, L - 0.01, y, s * (nose - from)]);
  const head = [...lamps(face.lamps), ...(face.second ? lamps(face.second) : [])];
  if (face.hook) { const [w, h, y, from] = face.lamps; head.push(...both((s) => [0.07, Math.max(0.17, h * 0.5), 0.07, L - 0.015, y - h / 2 - 0.04, s * (nose - from + w / 2 - 0.035)])); }
  const back = -L + 0.005;
  const brake = edge === null ? [[0.06, th, tw, back, ty, 0]] : both((s) => [0.06, th, tw, back, ty, s * (half * 0.95 - edge)]);
  if (v.hookTail) brake.push(...both((s) => [0.06, 0.13, 0.07, back, ty - 0.1, s * (half * 0.95 - 0.07)]));
  const low = ty - th / 2 - 0.08;
  const turn = (s) => [[0.07, 0.09, 0.2, back, low, s * (half * 0.95 - 0.14)], [0.08, 0.08, 0.17, L - 0.02, face.lamps[2] - Math.max(0.17, face.lamps[1] / 2 + 0.09), s * (nose - 0.1)]];
  return {
    head, brake,
    high: [0.05, 0.05, 0.4, cabin[1][0] - (v.class === 'suv' ? 0.12 : 0.05), cabin[1][1] - 0.02, 0], // the third brake light
    left: turn(-1), right: turn(1),
    reverse: both((s) => [0.065, 0.08, 0.16, back, Math.min(low, deck[1] - 0.2), s * (half * 0.95 - 0.36)]),
  };
}

/** The body in parts. painted: panels in the car's color; windows and trim carry their own. All in metres, +x forward, y up from the road. */
export function buildBody(v) {
  const { front: L, half, width: W, axle: A, wheelRadius: r, shape: { sill, hood, deck, cabin }, face } = v;
  const arch = r + 0.07;
  const pickup = v.class === 'pickup';
  const [backFoot, backTop, frontTop, frontFoot] = cabin;
  const roof = backTop[1];
  const belt = Math.max(backFoot[1], frontFoot[1]);
  const FLOOR = r + arch + 0.03; // of a pickup's bed

  // Rounds the ends in a little from beyond the wheels, and leans the windows in towards the roof
  const mould = (g) => {
    const p = g.attributes.position;
    const from = A + arch + 0.03;
    for (let i = 0; i < p.count; i++) {
      const [x, y] = [p.getX(i), p.getY(i)];
      const t = Math.max(0, (Math.abs(x) - from) / (L - from));
      const lean = Math.max(0, Math.min(1, (y - belt) / (roof - belt)));
      p.setZ(i, p.getZ(i) * (1 - (x > 0 ? 1 - NOSE : 0.05) * t * t) * (1 - (1 - ROOF) * lean));
    }
    g.computeVertexNormals();
    return g;
  };

  const lift = Math.asin((sill - r) / arch); // where the wheel arches meet the lower edge
  const side = new THREE.Shape();
  side.moveTo(-L + 0.05, sill);
  for (const x of [-A, A]) side.lineTo(x - arch * Math.cos(lift), sill).absarc(x, r, arch, Math.PI - lift, lift, true);
  side.lineTo(L - 0.05, sill).lineTo(L, sill + 0.14).lineTo(L - 0.01, hood[0] - 0.1).lineTo(L - 0.12, hood[0]);
  // The hood's line: up quickly over the grille, then flatter towards the windshield
  const [run, rise] = [L - 0.12 - frontFoot[0], hood[1] - hood[0]];
  const line = [[0, 0], [0.22, 0.42], [0.58, 0.8], [1, 1]].map(([a, b]) => [L - 0.12 - run * a, hood[0] + rise * b]);
  for (const p of line.slice(1, 3)) side.lineTo(...p);
  side.lineTo(frontFoot[0] - 0.03, hood[1]).lineTo(backFoot[0], backFoot[1]);
  if (pickup) side.lineTo(backFoot[0] - 0.03, FLOOR).lineTo(-L + 0.04, FLOOR);
  else side.lineTo(-L + 0.12, deck[1]).lineTo(-L, deck[1] - 0.09);
  side.lineTo(-L, sill + 0.12);

  const hoodAt = (x) => { const i = Math.max(1, line.findIndex((p) => p[0] <= x)); const [a, b] = [line[i - 1], line[i]]; return a[1] + ((b[1] - a[1]) * (a[0] - x)) / (a[0] - b[0]); };
  const bulge = line[2][0];
  const painted = [mould(slab(side, W, '#ffffff'))];
  for (const [w, across, h] of v.ridges) {
    const [a, b] = [frontFoot[0] + 0.05, L - 0.2];
    const ridge = [[a, hoodAt(a) - 0.03], [b, hoodAt(b) - 0.03], [b - 0.12, hoodAt(b - 0.12) + h * 0.8], [bulge, hoodAt(bulge) + h], [a, hoodAt(a) + h]];
    for (const s of across ? [-1, 1] : [0]) painted.push(mould(slab(ridge, w, '#ffffff', s * across)));
  }
  const windows = [mould(slab(cabin, W * BELT * 2, GLASS))];
  const trim = [box(2 * L - 0.7, 0.24, W * 0.76, 0, sill + 0.1, 0, DARK)]; // underbody, hides the inside of the arches
  const top = W * BELT * ROOF;
  const roofs = [paint(new THREE.BoxGeometry(frontTop[0] - backTop[0] + 0.08, 0.05, top * 2 + 0.03).translate((frontTop[0] + backTop[0]) / 2, roof + 0.012, 0), '#ffffff')];
  const pillar = (low, high, w) => { for (const s of [-1, 1]) roofs.push(paint(bar([low[0], low[1], s * W * BELT], [high[0], high[1], s * top], w, 0.035), '#ffffff')); };
  pillar(frontFoot, frontTop, 0.07);
  pillar(backFoot, backTop, v.class === 'suv' ? 0.2 : 0.13);
  const door = (frontTop[0] + backTop[0]) / 2 + (v.class === 'suv' ? 0.28 : 0.03);
  pillar([door, belt], [door - 0.03, roof], 0.09);
  if (v.class === 'suv') pillar([backTop[0] + 0.62, belt], [backTop[0] + 0.66, roof], 0.11);

  if (pickup) {
    const [from, to] = [backFoot[0] - 0.02, -L];
    const wall = [[from, FLOOR - 0.06], [from, deck[0]], [to + 0.03, deck[1]], [to, deck[1] - 0.05], [to, FLOOR - 0.06]];
    for (const s of [-1, 1]) painted.push(mould(slab(wall, 0.09, '#ffffff', s * (half - 0.045))));
    painted.push(box(0.07, deck[1] - FLOOR + 0.04, W * 0.86, to + 0.035, (deck[1] + FLOOR - 0.04) / 2, 0, '#ffffff')); // tailgate
    trim.push(box(from - to - 0.08, 0.02, W - 0.2, (from + to) / 2 + 0.03, FLOOR + 0.012, 0, DARK)); // bed
    trim.push(box(0.16, 0.17, W * 0.94, to + 0.02, sill + 0.13, 0, '#c3c9cd'), box(0.02, 0.05, 0.3, to - 0.005, deck[1] - 0.12, 0, DARK));
    for (const s of [-1, 1]) trim.push(box(1.9, 0.05, 0.12, (frontFoot[0] + from) / 2, sill - 0.02, s * (half - 0.03), DARK)); // step
  } else trim.push(box(0.05, 0.16, W * 0.7, -L + 0.005, sill + 0.14, 0, DARK));

  // The face
  const at = L + 0.005;
  trim.push(box(0.06, face.grille[1], face.grille[0], at - 0.01, face.grille[2], 0, face.grille[3]));
  if (face.inner) trim.push(box(0.06, face.inner[1], face.inner[0], at + 0.005, face.inner[2], 0, face.inner[3]));
  for (const [w, h, y, color] of face.extra) {
    const part = box(w > 1.9 ? 0.16 : 0.07, h, Math.min(w, W * NOSE + 0.03), w > 1.9 ? L - 0.03 : at + 0.005, y, 0, color);
    (color === '#ffffff' ? painted : trim).push(part);
  }
  for (const [d, h, w, x, y, z] of lampBoxes(v).head) trim.push(box(d, h + 0.045, w + 0.05, x - 0.012, y, z, '#23282c')); // housings of the lamps
  // Door mirrors, handles, seams and the license plate
  for (const s of [-1, 1]) {
    painted.push(box(0.1, 0.14, 0.2, frontFoot[0] - 0.22, belt + 0.09, s * (half + 0.07), '#ffffff'));
    for (const x of [door - 0.12, door + 0.86]) trim.push(box(0.16, 0.025, 0.02, x, belt - 0.1, s * (half + 0.004), '#8d9499'));
  }
  for (const x of [door, door + 0.98]) trim.push(box(0.012, belt - sill - 0.12, W + 0.004, x, (belt + sill) / 2 + 0.03, 0, '#33383c'));
  trim.push(box(0.03, 0.13, 0.32, -L - (pickup ? 0.07 : 0.01), pickup ? sill + 0.14 : Math.min(0.62, deck[1] - 0.34), 0, '#e9e6d8'));
  if (v.cladding) {
    for (const s of [-1, 1]) for (const x of [-A, A]) trim.push(paint(new THREE.RingGeometry(arch - 0.01, arch + 0.06, 10, 1, 0, Math.PI).rotateY(s > 0 ? 0 : Math.PI).translate(x, r, s * (half + 0.012)), '#2b2f32'));
    trim.push(box(2 * (A - arch), v.cladding, W + 0.03, 0, sill + v.cladding / 2, 0, '#2b2f32'));
  }
  return { painted, windows, roofs, trim, roof: roof + 0.04, door, belt };
}

/** Bodies loaded from public/models, by vehicle: { whole, parts, wheels }, see glb.js. */
const loaded = new Map();
export const bodyOf = (slug) => loaded.get(slug) ?? null;
/** Everything drawn from now on uses it, and so does the traffic already on the road. */
export function useBody(slug, body) { loaded.set(slug, body); }

const models = new Map();
/** Everything of a vehicle that is not the student's, merged: shell takes the car's color; fixed has its own. Shared by everyone who draws one. */
export function buildModel(v) {
  if (!models.has(v.slug)) models.set(v.slug, assemble(v));
  return models.get(v.slug);
}

/** Panels as one shell, round where they bend a little and sharp where they bend a lot. */
export const smooth = (parts) => toCreasedNormals(mergeGeometries(parts), 0.62);

/** A wheel round its hub at the middle, its face to side s: tire, rim and five spokes. */
export function wheel(r, wide, s, corners = 20) {
  const at = (g, out) => g.rotateY(s > 0 ? 0 : Math.PI).translate(0, 0, s * (wide / 2 + out));
  const parts = [
    paint(new THREE.CylinderGeometry(r, r, wide, corners).rotateX(Math.PI / 2), DARK),
    paint(at(new THREE.RingGeometry(r * 0.6, r * 0.7, corners, 1), 0.004), '#c3c9cd'),
    paint(at(new THREE.CircleGeometry(r * 0.6, corners), 0.002), '#0b0c0d'),
    paint(at(new THREE.CircleGeometry(r * 0.15, 8), 0.009), '#a9aeb2'),
  ];
  for (let k = 0; k < 5; k++) parts.push(paint(at(new THREE.PlaneGeometry(r * 0.17, r * 0.56).translate(0, r * 0.34, 0).rotateZ(k * 1.2566), 0.006), '#c3c9cd'));
  return mergeGeometries(parts);
}

function assemble(v) {
  const { painted, windows, roofs, trim } = buildBody(v);
  const { axle, half, wheelRadius: r } = v;
  const fixed = [...windows, ...trim];
  for (const x of [-axle, axle]) {
    for (const s of [-1, 1]) fixed.push(wheel(r, 0.24, s, 14).translate(x, r, s * (half - 0.13)));
  }
  const lamps = lampBoxes(v);
  const boxes = (list) => mergeGeometries(list.map(([w, h, d, x, y, z]) => new THREE.BoxGeometry(w, h, d).translate(x, y, z)));
  return {
    shell: smooth([...painted, ...roofs]), fixed: mergeGeometries(fixed),
    brake: boxes([...lamps.brake, lamps.high]), left: boxes(lamps.left), right: boxes(lamps.right), head: boxes(lamps.head),
  };
}

const headlights = (x, y, z) => mergeGeometries([-z, z].map((side) => new THREE.BoxGeometry(0.06, 0.13, 0.34).translate(x, y, side)));

/** Cab, frame and a load of pine logs that hangs out over the tail. */
function buildTruck({ length, width }) {
  const L = length / 2;
  const cab = L - 2.6; // back of the cab
  const log = (r, y, z, k) => {
    const long = length - 3.4 + k * 0.25;
    const x = -L + 0.1 + long / 2 - k * 0.1;
    const bark = new THREE.CylinderGeometry(r, r * 0.86, long, 9, 1, true).rotateZ(Math.PI / 2).translate(x, y, z);
    const ends = [-1, 1].map((s) => new THREE.CircleGeometry(r, 9).rotateY((s * Math.PI) / 2).translate(x + (s * long) / 2, y, z));
    return [paint(bark, k % 2 ? '#6e4d33' : '#7d5a3c'), ...ends.map((g) => paint(g, '#dcb47c'))];
  };
  const fixed = [
    box(length - 0.5, 0.28, 1, 0, 0.82, 0, DARK),
    box(0.06, 0.75, width * 0.8, cab + 1.42, 2.35, 0, GLASS), box(0.9, 0.6, width - 0.16, cab + 0.85, 2.35, 0, GLASS),
    box(0.08, 0.85, 1.2, L + 0.01, 1.2, 0, '#b9bfc3'), box(0.25, 0.3, width, L - 0.05, 0.55, 0, '#b9bfc3'),
    box(0.03, 0.13, 0.32, -L + 0.3, 0.62, 0, '#e9e6d8'), box(0.1, 0.12, width - 0.1, -L + 0.4, 0.86, 0, DARK),
  ];
  for (const x of [cab - 0.7, -0.3, -L + 1.3]) {
    fixed.push(box(0.14, 0.14, width, x, 1.05, 0, '#8d2f1d'));
    for (const z of [-1, 1]) fixed.push(box(0.1, 1.75, 0.1, x, 1.9, z * (width / 2 - 0.06), '#8d2f1d'));
  }
  let k = 0;
  for (const [y, row] of [[1.42, [-0.84, -0.28, 0.28, 0.84]], [1.9, [-0.56, 0, 0.56]], [2.36, [-0.8, -0.27, 0.27, 0.8]]]) for (const z of row) fixed.push(...log(0.28, y, z, k++ % 5));
  for (const x of [L - 0.95, -L + 1.2, -L + 2.4]) {
    for (const z of [-1, 1]) {
      const wheel = (r, w, color) => paint(new THREE.CylinderGeometry(r, r, w, 14).rotateX(Math.PI / 2).translate(x, 0.5, z * (width / 2 - 0.17)), color);
      fixed.push(wheel(0.5, 0.34, DARK), wheel(0.25, 0.36, '#a9aeb2'));
    }
  }
  const lamp = (z, w) => new THREE.BoxGeometry(0.06, 0.16, w).translate(-L + 0.33, 0.87, z);
  const blinker = (z) => mergeGeometries([lamp(z * (width / 2 - 0.15), 0.18), new THREE.BoxGeometry(0.1, 0.12, 0.2).translate(L - 0.02, 1.35, z * (width / 2 - 0.12))]);
  return {
    shell: mergeGeometries([
      box(1.5, 1.7, width - 0.12, cab + 0.65, 1.7, 0, '#ffffff'), box(1.5, 0.1, width - 0.2, cab + 0.65, 2.72, 0, '#ffffff'),
      box(1.25, 0.95, width - 0.5, L - 0.65, 1.2, 0, '#ffffff'),
    ]),
    fixed: mergeGeometries(fixed),
    brake: mergeGeometries([lamp(-0.7, 0.4), lamp(0.7, 0.4)]),
    left: blinker(-1), right: blinker(1),
    head: headlights(L + 0.05, 1.05, width / 2 - 0.3),
  };
}

/** Heights of the lamps by kind, for their glow in the dark. */
const LAMP_HEIGHTS = { truck: [1.05, 0.8], ...Object.fromEntries(VEHICLES.map((v) => [v.slug, [v.face.lamps[2], v.tail[2]]])) };

const size = new THREE.Matrix4();

export class TrafficView {
  constructor(scene) {
    this.scene = scene;
    this.truck = buildTruck(TRUCK);
    this.loaded = loaded.size;
    this.trim = trimwork();
    this.paints = new Map();
    const lamp = (off, on) => ({ off: new THREE.MeshLambertMaterial({ color: off }), on: new THREE.MeshBasicMaterial({ color: on, toneMapped: false }) });
    this.red = lamp('#5e1014', '#ff2418');
    this.amber = lamp('#7c4a12', '#ffa412');
    this.tail = new THREE.MeshBasicMaterial({ color: '#8f1610' }); // lights on, not braking
    this.head = new THREE.MeshBasicMaterial({ color: '#c9d0d4' }); // shared: everyone's go on together
    this.shades = new THREE.InstancedMesh(shadePlane(1, 1), shade(), 90); // under every car
    this.shades.frustumCulled = false;
    this.shades.userData.moves = true;
    scene.add(this.shades);
    this.meshes = new Map(); // car id -> { group, brake, left, right }
    this.clock = 0;
  }

  paint(color) {
    if (!this.paints.has(color)) this.paints.set(color, paintwork(color));
    return this.paints.get(color);
  }

  /** A loaded model's paint, in a car's color. */
  tint(material, color) {
    const key = `${material.uuid}${color}`;
    if (!this.paints.has(key)) this.paints.set(key, Object.assign(material.clone(), { color: new THREE.Color(color) }));
    return this.paints.get(key);
  }

  create(car) {
    const model = car.kind === 'truck' ? this.truck : buildModel(vehicleOf(car.kind));
    const body = bodyOf(car.kind);
    const group = new THREE.Group();
    const add = (g, material) => {
      const mesh = new THREE.Mesh(g, material);
      group.add(mesh);
      return mesh;
    };
    if (body) for (const { geometry, material, tinted } of body.whole) {
      add(geometry, tinted ? this.tint(material, car.paint) : material).castShadow = true;
    } else {
      add(model.shell, this.paint(car.paint)).castShadow = true;
      add(model.fixed, this.trim).castShadow = true;
      add(model.head, this.head);
    }
    group.rotation.order = 'YZX';
    this.scene.add(group);
    return { group, brake: add(model.brake, this.red.off), left: add(model.left, this.amber.off), right: add(model.right, this.amber.off) };
  }

  /** alpha blends between the last two simulation steps. */
  update(cars, alpha, dt, headlights) {
    this.head.color.set(headlights ? '#ffffff' : '#aeb6ba');
    this.clock += dt;
    if (this.loaded !== loaded.size) {
      this.loaded = loaded.size;
      for (const { group } of this.meshes.values()) this.scene.remove(group);
      this.meshes.clear();
    }
    const seen = new Set();
    for (const car of cars) {
      seen.add(car.id);
      if (!this.meshes.has(car.id)) this.meshes.set(car.id, this.create(car));
      const { group, brake, left, right } = this.meshes.get(car.id);
      const { prev } = car;
      const mix = (k) => prev[k] + (car[k] - prev[k]) * alpha;
      const turn = car.heading - prev.heading;
      group.position.set(mix('x'), mix('y'), mix('z'));
      group.rotation.set(0, -(prev.heading + Math.atan2(Math.sin(turn), Math.cos(turn)) * alpha), mix('pitch'));
      brake.material = car.braking ? this.red.on : headlights ? this.tail : this.red.off;
      const flash = (this.clock + car.id * 0.13) % 0.7 < 0.35;
      left.material = car.signal === 'left' && flash ? this.amber.on : this.amber.off;
      right.material = car.signal === 'right' && flash ? this.amber.on : this.amber.off;
    }
    this.shades.count = Math.min(cars.length, 90);
    for (let i = 0; i < this.shades.count; i++) {
      const { group } = this.meshes.get(cars[i].id);
      group.updateMatrix();
      this.shades.setMatrixAt(i, size.makeScale(cars[i].length, 1, cars[i].width).premultiply(group.matrix));
    }
    this.shades.instanceMatrix.needsUpdate = true;
    this.cars = cars;
    for (const [id, { group }] of this.meshes) {
      if (seen.has(id)) continue;
      this.scene.remove(group); // geometry and materials are shared, nothing to free
      this.meshes.delete(id);
    }
  }

  /** Everyone's lamps in the dark. flashes(id): is this driver flashing the student? */
  glow(glows, eye, flashes) {
    for (const { id, kind, length, width, braking } of this.cars) {
      const { group, left, right } = this.meshes.get(id);
      const p = group.position;
      const far = Math.hypot(p.x - eye.x, p.z - eye.z);
      if (far > 650) continue;
      const [fx, fz] = [Math.cos(group.rotation.y), -Math.sin(group.rotation.y)];
      const lamp = (along, side, up, tint, size, power, facing) => {
        glows.add(p.x + fx * along - fz * side, p.y + up + Math.sin(group.rotation.z) * along, p.z + fz * along + fx * side, tint, size, power, fx * facing, fz * facing);
      };
      const [up, low] = LAMP_HEIGHTS[kind];
      const flash = flashes(id);
      for (const side of [-1, 1]) {
        lamp(length / 2, side * (width / 2 - 0.27), up, '#fff0d0', flash ? 4.5 : far > 160 ? 2.6 : 1.7, flash ? 1.6 : 0.9, 1);
        lamp(-length / 2, side * (width / 2 - 0.3), low, '#ff2418', braking ? 1.4 : 0.8, braking ? 1 : 0.5, -1);
      }
      if (left.material === this.amber.on) lamp(-length / 2, -width / 2, low, '#ffa412', 1.1, 0.9, -1);
      if (right.material === this.amber.on) lamp(-length / 2, width / 2, low, '#ffa412', 1.1, 0.9, -1);
    }
  }
}
