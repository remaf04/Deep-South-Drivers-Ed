// Everyone else's vehicles, and the AI traffic on the road. Their bodies come from coachwork.js.
import * as THREE from 'three';
import { mergeGeometries, toCreasedNormals } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { bar, beveled, box, DARK, GLASS, level, onWheels, paint, placed, rolling } from './bodies.js';
import { buildBody, lampBoxes, lampShape, lampSpots } from './coachwork.js';
import { chartOf, spokesOf, swatch } from './faces.js';
import { VEHICLES, vehicleOf } from './garage.js';
import { drawnAs } from './looks.js';
import { fleetwork, PART, shade, shadePlane, SPARE_FROM } from './surfaces.js';
import { TRUCK } from './traffic.js';
import { TRAFFIC_TRIANGLES, trafficShape, trianglesOf } from './traffickit.js';

export { bar, box, paint };

/** Bodies loaded from public/models for the student's car, by vehicle: { parts, wheels, lamps }, see glb.js. */
const loaded = new Map();
export const bodyOf = (slug) => loaded.get(slug) ?? null;
/**
 * Traffic and parked cars keep the drawn bodies, as a street shows dozens at once: unless the vehicle is marked isTraffic and
 * its model is light enough.
 */
export function useBody(slug, body) {
  loaded.set(slug, body);
  const v = vehicleOf(slug);
  if (!v.isTraffic) return;
  const triangles = trianglesOf(body);
  if (triangles > TRAFFIC_TRIANGLES) {
    console.warn(`${v.name} has ${triangles} triangles, too many for traffic (${TRAFFIC_TRIANGLES}): others keep the drawn one`);
    return;
  }
  const shape = whole(trafficShape(v, body));
  for (const look of ['fine', 'plain']) wholes.set(`${slug}|${look}`, shape); // from afar it stays the drawn one
}

const models = new Map();
/**
 * Everything of a vehicle that is not the student's, merged: shell takes the car's color; fixed has its own. Shared by
 * everyone who draws one. fine: false for one that is far off, with a fraction of the corners.
 */
export function buildModel(v, fine = true) {
  const key = `${v.slug}${fine}`;
  if (!models.has(key)) models.set(key, assemble(v, fine));
  return models.get(key);
}

/** Panels as one shell, round where they bend a little and sharp where they bend a lot. Those marked shaded are that already. */
export function smooth(parts) {
  const [done, rough] = [true, false].map((is) => parts.filter((g) => Boolean(g.userData.shaded) === is).map(level));
  return mergeGeometries([...done, ...(rough.length ? [toCreasedNormals(mergeGeometries(rough), 0.62)] : [])]);
}

/** A flat wheel with its picture, for vehicles that are far off. n: its corners. */
function disc(v, r, out, s, n) {
  const g = new THREE.CircleGeometry(r, n).toNonIndexed();
  const { position } = g.attributes, at = chartOf(`${drawnAs(v)[0]}|wheel`);
  const uv = Array.from({ length: position.count }, (_, i) => at(position.getX(i) / r, position.getY(i) / r));
  return placed(paint(g.rotateY(s > 0 ? 0 : Math.PI).translate(0, 0, s * out), '#ffffff', 'face'), (i) => uv[i]);
}
/**
 * A wheel round its hub at the middle, its face to side s: a rounded tire with its tread, and in front of a dark barrel and the
 * disc of the brake the spokes of v, see spokesOf() in faces.js. Its caliper, which does not turn, is caliper().
 */
export function wheel(v, r, wide, s, fine = true) {
  const h = wide / 2;
  if (!fine) return mergeGeometries([level(paint(new THREE.CylinderGeometry(r, r, wide, 12, 1, true).rotateX(Math.PI / 2), DARK)), disc(v, r, h, s, 12), disc(v, r, h, -s, 6)]);
  const corners = 24;
  const at = (g) => g.rotateY(s > 0 ? 0 : Math.PI);
  const turned = (points, n = corners) => at(new THREE.LatheGeometry(points.map(([radius, z]) => new THREE.Vector2(radius, z)), n).rotateX(Math.PI / 2));
  const metal = v.dark ? '#8d9499' : '#c3c9cd';
  const parts = [
    paint(turned([[r * 0.6, -h], [r, -h * 0.72]]), DARK), paint(turned([[r, h * 0.72], [r * 0.955, h * 0.99], [r * 0.73, h + 0.004]]), DARK),
    paint(turned([[r * 0.74, h + 0.002], [r * 0.7, h + 0.008], [r * 0.655, h - 0.012]]), metal),
    paint(turned([[r * 0.66, h - 0.012], [r * 0.63, h - 0.1], [0.001, h - 0.1]], 12), '#0b0c0d'),
    paint(turned([[r * 0.5, h - 0.09], [r * 0.5, h - 0.078], [r * 0.2, h - 0.078]], 16), '#8d9499'), // the brake
    paint(turned([[r * 0.24, h - 0.08], [r * 0.2, h - 0.05], [0.001, h - 0.05]], 12), '#2b2f32'),
    paint(turned([[r * 0.17, h - 0.03], [r * 0.15, h - 0.006], [r * 0.09, h - 0.004]], 15), metal), paint(at(new THREE.CircleGeometry(r * 0.092, 12).translate(0, 0, h - 0.006)), '#2b2f32'),
  ].map(level);
  const tread = turned([[r, -h * 0.72], [r, h * 0.72]]).toNonIndexed();
  const on = chartOf('tread');
  const { position } = tread.attributes;
  for (let i = 0, places = []; i < position.count; i += 3) { // each stretch has the whole pattern
    const turn = [0, 1, 2].map((k) => Math.atan2(position.getY(i + k), position.getX(i + k)));
    const first = Math.min(...turn), over = Math.max(...turn) - first > Math.PI;
    turn.forEach((a, k) => { const far = over ? a > 0 : a > first + 0.01; places.push(on(position.getZ(i + k) / (h * 1.44) + 0.5, far === over ? 0 : 1)); });
    if (i + 3 >= position.count) parts.push(placed(paint(tread, '#ffffff', 'matte'), (n) => places[n]));
  }
  const [front, back] = [h - 0.004, h - 0.045];
  const made = [];
  const quad = (a, b, c, d) => made.push(...a, ...b, ...c, ...a, ...c, ...d);
  for (const [p0, p1, p2, p3] of spokesOf(v.spokes)) { // each with a flat face, further in at the hub, and flanks that slope away from it
    const beside = ([x, y], [ox, oy]) => { const wide = Math.hypot(x - ox, y - oy); return [r * (x + ((x - ox) / wide) * 0.03), r * (y + ((y - oy) / wide) * 0.03), back]; };
    const top = ([x, y], in_ = 0) => [r * x, r * y, front - in_];
    const [a, b, c, d] = [top(p1, 0.014), top(p0, 0.014), top(p3), top(p2)];
    const [e, f, g, i] = [beside(p1, p0), beside(p0, p1), beside(p3, p2), beside(p2, p3)];
    quad(a, b, c, d);
    quad(e, a, d, i);
    quad(b, f, g, c);
  }
  const g = new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute(made, 3));
  g.computeVertexNormals();
  parts.push(level(paint(at(g), metal)));
  return mergeGeometries(parts);
}
/** What clasps the brake of such a wheel, toward the back of the car: way is -1 for one at the front, whose steering is there. */
export const caliper = (r, wide, s) => level(paint(new THREE.CylinderGeometry(r * 0.56, r * 0.56, 0.05, 5, 1, false, Math.PI * 1.32, 0.95).rotateX(Math.PI / 2).translate(0, 0, s * (wide / 2 - 0.08)), '#4a4f54'));

/** Marks every vertex of g as a part of PART. */
function part(g, kind) {
  const own = g.attributes.color ? g.clone() : paint(g.clone(), '#ffffff');
  const { uv } = g.attributes;
  placed(own, uv ? (i) => [uv.getX(i), uv.getY(i)] : swatch(kind === 'paint' ? 'white' : kind === 'head' || kind === 'brake' ? kind : 'turn'));
  const { color } = own.attributes;
  for (let i = 0; i < color.count; i++) color.setW(i, PART[kind]);
  return own;
}
/** A model from buildModel() or buildTruck() as one shape, for fleetwork(). */
const whole = ({ shell, fixed, hubs, ...lamps }) => mergeGeometries([rolling(part(shell, 'paint')), rolling(level(fixed.clone()), hubs), ...['head', 'brake', 'left', 'right'].map((k) => rolling(part(lamps[k], k)))]);

/** A wheel for far off: a drum with a bright face. */
const drum = (v, r, wide, s) => [paint(new THREE.CylinderGeometry(r, r, wide, 8, 1, true).rotateX(Math.PI / 2), DARK), disc(v, r, wide / 2, s, 8)];

/** How a vehicle is drawn: with every curve, with few, or without its small parts. */
export const LOOKS = ['fine', 'plain', 'spare'];
const wholes = new Map();
/** Shapes for fleetwork(), shared by everyone who draws one. slug: of a vehicle, or 'truck'. */
export function wholeOf(slug, look) {
  const key = `${slug}|${look}`;
  if (!wholes.has(key)) wholes.set(key, slug === 'truck' ? whole(truckOf(look)) : look === 'spare' ? spareOf(vehicleOf(slug)) : whole(buildModel(vehicleOf(slug), look === 'fine')));
  return wholes.get(key);
}
const trucks = new Map();
function truckOf(look) {
  const bare = look === 'spare';
  if (!trucks.has(bare)) trucks.set(bare, buildTruck(TRUCK, bare));
  return trucks.get(bare);
}
function spareOf(v) {
  const { painted, windows, trim } = buildBody(v, false, true);
  const wheels = [-v.axle, v.axle].flatMap((x) => [-1, 1].flatMap((s) => drum(v, v.wheelRadius, 0.24, s).map((g) => g.translate(x, v.wheelRadius, (s * v.track) / 2))));
  const { head, brake, left, right } = lampBoxes(v);
  const lit = (list, kind) => mergeGeometries(list.map((at) => lampShape(v, at, kind, 'spare')));
  return whole({ shell: smooth(painted), fixed: smooth([...windows, ...trim, ...wheels]), head: lit(head, 'head'), brake: lit(brake, 'brake'), left: lit(left, 'turn'), right: lit(right, 'turn') });
}

function assemble(v, fine) {
  const { painted, windows, trim, wipers } = buildBody(v, fine);
  const { axle, track, wheelRadius: r } = v;
  const wheels = [-axle, axle].flatMap((x) => [-1, 1].map((s) => ({ g: smooth([wheel(v, r, 0.24, s, fine).translate(x, r, (s * track) / 2)]), x, r })));
  const calipers = fine ? [-axle, axle].flatMap((x) => [-1, 1].map((s) => caliper(r, 0.24, s).translate(x, r, (s * track) / 2))) : [];
  const lamps = lampBoxes(v);
  const lit = (list, kind) => mergeGeometries(list.map((at) => lampShape(v, at, kind, fine)));
  return {
    shell: smooth(painted), ...onWheels([smooth([...windows, ...trim, ...wipers, ...calipers])], wheels),
    brake: mergeGeometries([lit(lamps.brake, 'brake'), lampShape(v, lamps.high, 'high', fine)]), left: lit(lamps.left, 'turn'), right: lit(lamps.right, 'turn'), head: lit(lamps.head, 'head'),
  };
}

const headlights = (x, y, z) => mergeGeometries([-z, z].map((side) => new THREE.BoxGeometry(0.06, 0.13, 0.34).translate(x, y, side)));

const rounded = (deep, tall, across, x, y, z, color, r = 0.04) => paint(beveled(deep, tall, across, r).translate(x, y, z), color);

/** Cab, frame and a load of pine logs that hangs out over the tail. bare: for far off. */
function buildTruck({ length, width }, bare = false) {
  const soft = (deep, tall, across, x, y, z, color, r) => (bare ? box(deep, tall, across, x, y, z, color) : rounded(deep, tall, across, x, y, z, color, r));
  const L = length / 2;
  const cab = L - 2.6; // back of the cab
  const log = (r, y, z, k) => {
    const long = length - 3.4 + k * 0.25;
    const x = -L + 0.1 + long / 2 - k * 0.1;
    const bark = new THREE.CylinderGeometry(r, r * 0.86, long, bare ? 5 : 9, 1, true).rotateZ(Math.PI / 2).translate(x, y, z);
    const ends = [-1, 1].map((s) => new THREE.CircleGeometry(r, bare ? 5 : 9).rotateY((s * Math.PI) / 2).translate(x + (s * long) / 2, y, z));
    return [paint(bark, k % 2 ? '#6e4d33' : '#7d5a3c'), ...ends.map((g) => paint(g, '#dcb47c'))];
  };
  const fixed = [
    box(length - 0.5, 0.28, 1, 0, 0.82, 0, DARK),
    soft(0.06, 0.68, width * 0.76, cab + 1.42, 2.33, 0, GLASS), soft(0.9, 0.6, width - 0.1, cab + 0.8, 2.33, 0, GLASS),
    soft(0.08, 0.85, 1.1, L - 0.01, 1.2, 0, '#b9bfc3', 0.03), ...[-0.3, -0.15, 0, 0.15, 0.3].map((y) => box(0.02, 0.05, 0.98, L + 0.035, 1.2 + y, 0, '#111416')),
    soft(0.3, 0.32, width, L - 0.08, 0.55, 0, '#b9bfc3', 0.1),
    ...[-1, 1].flatMap((s) => [ // stacks, tanks, mirrors, fenders
      paint(new THREE.CylinderGeometry(0.07, 0.07, 2.4, 10).translate(cab - 0.14, 2.3, s * (width / 2 - 0.25)), '#c3c9cd'),
      paint(new THREE.CylinderGeometry(0.3, 0.3, 1.1, 14).rotateZ(Math.PI / 2).translate(cab + 0.6, 0.72, s * (width / 2 - 0.3)), '#a9b0b5'),
      soft(0.1, 0.42, 0.2, cab + 1.5, 2.2, s * (width / 2 + 0.1), DARK, 0.04),
    ]),
    box(0.03, 0.13, 0.32, -L + 0.3, 0.62, 0, '#e9e6d8'), box(0.1, 0.12, width - 0.1, -L + 0.4, 0.86, 0, DARK),
  ];
  for (const x of [cab - 0.7, -0.3, -L + 1.3]) {
    fixed.push(box(0.14, 0.14, width, x, 1.05, 0, '#8d2f1d'));
    for (const z of [-1, 1]) fixed.push(box(0.1, 1.75, 0.1, x, 1.9, z * (width / 2 - 0.06), '#8d2f1d'));
  }
  let k = 0;
  for (const [y, row] of [[1.42, [-0.84, -0.28, 0.28, 0.84]], [1.9, [-0.56, 0, 0.56]], [2.36, [-0.8, -0.27, 0.27, 0.8]]]) for (const z of row) fixed.push(...log(0.28, y, z, k++ % 5));
  const wheels = [];
  for (const x of [L - 0.95, -L + 1.2, -L + 2.4]) {
    for (const z of [-1, 1]) {
      const wheel = (r, w, color) => paint(new THREE.CylinderGeometry(r, r, w, bare ? 7 : 24).rotateX(Math.PI / 2).translate(x, 0.5, z * (width / 2 - 0.17)), color);
      const nuts = bare ? [] : Array.from({ length: 6 }, (_, k) => box(0.05, 0.05, 0.4, x + 0.17 * Math.cos(k * 1.0472), 0.5 + 0.17 * Math.sin(k * 1.0472), z * (width / 2 - 0.17), '#3a3e41'));
      wheels.push({ g: mergeGeometries([wheel(0.5, 0.34, DARK), wheel(0.25, 0.36, '#a9aeb2'), ...nuts]), x, r: 0.5 });
    }
  }
  const lamp = (z, w) => new THREE.BoxGeometry(0.06, 0.16, w).translate(-L + 0.33, 0.87, z);
  const blinker = (z) => mergeGeometries([lamp(z * (width / 2 - 0.15), 0.18), new THREE.BoxGeometry(0.1, 0.12, 0.2).translate(L - 0.02, 1.35, z * (width / 2 - 0.12))]);
  return {
    shell: smooth([
      soft(1.5, 1.7, width - 0.12, cab + 0.65, 1.7, 0, '#ffffff', 0.12), soft(1.6, 0.18, width - 0.14, cab + 0.68, 2.73, 0, '#ffffff', 0.08),
      soft(1.25, 0.95, width - 0.7, L - 0.68, 1.22, 0, '#ffffff', 0.16),
      ...[-1, 1].map((s) => soft(1.15, 0.3, 0.42, L - 0.85, 1.05, s * (width / 2 - 0.23), '#ffffff', 0.12)),
    ]),
    ...onWheels(fixed, wheels),
    brake: mergeGeometries([lamp(-0.7, 0.4), lamp(0.7, 0.4)]),
    left: blinker(-1), right: blinker(1),
    head: headlights(L + 0.05, 1.05, width / 2 - 0.3),
  };
}

/** Where the lamps on the right are by kind, for their glow in the dark. */
const SPOTS = new Map();
function spotsOf({ kind, length, width }) {
  if (!SPOTS.has(kind)) {
    const v = vehicleOf(kind);
    const ahead = ([x, y, z]) => [Math.sign(x) * (length / 2 + 0.03), y, z]; // clear of the nose and the tail, which curve in front of them
    SPOTS.set(kind, v ? Object.fromEntries(Object.entries(lampSpots(v)).map(([k, at]) => [k, ahead(at)])) : { head: [length / 2, 1.05, width / 2 - 0.27], brake: [-length / 2, 0.8, width / 2 - 0.3], turn: [-length / 2, 0.8, width / 2] });
  }
  return SPOTS.get(kind);
}

const CLOSE = 45; // m within which a vehicle is drawn with all its curves

/**
 * Many vehicles in few draws: all of one model and look together, whatever their color and lamps, and the dark under all of
 * them. Between begin() and end(), add() every one of them. It takes more room only when there are more than ever before.
 */
export class Fleet {
  constructor(scene, { most = 90, standing = false } = {}) {
    this.scene = scene;
    this.standing = standing; // parked cars take the shadows of others
    this.material = fleetwork();
    this.rows = new Map(); // `slug|look` -> { mesh, lamps, rolls }
    this.shades = new THREE.InstancedMesh(shadePlane(1, 1), shade(), Math.max(1, most)); // under every car
    this.shades.frustumCulled = false;
    this.shades.userData.moves = true;
    this.shades.count = 0;
    scene.add(this.shades);
    this.at = new THREE.Vector3();
    this.size = new THREE.Matrix4();
  }

  row(slug, look, room = 6) {
    const key = `${slug}|${look}`;
    const old = this.rows.get(key);
    const shape = wholeOf(slug, look);
    if (old && old.room >= room && old.shape === shape) return old;
    if (old) room = Math.max(room, old.room);
    if (old) { old.mesh.removeFromParent(); old.mesh.dispose(); }
    const g = new THREE.BufferGeometry();
    for (const [name, attribute] of Object.entries(shape.attributes)) g.setAttribute(name, attribute);
    const lamps = new THREE.InstancedBufferAttribute(new Float32Array(room * 4), 4).setUsage(THREE.DynamicDrawUsage);
    g.setAttribute('lamps', lamps);
    const rolls = new THREE.InstancedBufferAttribute(new Float32Array(room * 2), 2).setUsage(THREE.DynamicDrawUsage);
    g.setAttribute('roll', rolls);
    const mesh = new THREE.InstancedMesh(g, this.material, room);
    mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    mesh.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(room * 3), 3).setUsage(THREE.DynamicDrawUsage);
    mesh.castShadow = look !== 'spare'; // beyond the reach of the sun's shadows
    mesh.receiveShadow = this.standing;
    mesh.boundingSphere = new THREE.Sphere();
    mesh.userData.moves = true;
    mesh.count = 0;
    mesh.visible = false;
    this.scene.add(mesh);
    const row = { mesh, lamps, rolls, room, shape };
    if (old) { // what was already added in this round
      mesh.instanceMatrix.array.set(old.mesh.instanceMatrix.array);
      mesh.instanceColor.array.set(old.mesh.instanceColor.array);
      lamps.array.set(old.lamps.array);
      rolls.array.set(old.rolls.array);
      mesh.count = old.mesh.count;
    }
    this.rows.set(key, row);
    return row;
  }

  begin() {
    for (const { mesh } of this.rows.values()) mesh.count = 0;
    this.shades.count = 0;
  }

  /** matrix: where it stands; color: THREE.Color; the rest: see fleetwork(). */
  add(slug, look, matrix, color, head = 0, brake = 0, left = 0, right = 0, turned = 0, blur = 0) {
    let row = this.row(slug, look);
    const i = row.mesh.count;
    if (i === row.room) row = this.row(slug, look, row.room * 2);
    row.mesh.setMatrixAt(i, matrix);
    row.mesh.setColorAt(i, color);
    row.lamps.setXYZW(i, head, brake, left, right);
    row.rolls.setXY(i, turned, blur);
    row.mesh.count++;
  }

  /** The dark under a vehicle of these measures. */
  shadeUnder(matrix, length, width) {
    const { shades } = this;
    if (shades.count < shades.instanceMatrix.count) shades.setMatrixAt(shades.count++, this.size.makeScale(length, 1, width).premultiply(matrix));
  }

  end() {
    for (const { mesh, lamps, rolls } of this.rows.values()) {
      mesh.visible = mesh.count > 0;
      if (!mesh.visible) continue;
      mesh.instanceMatrix.needsUpdate = mesh.instanceColor.needsUpdate = lamps.needsUpdate = rolls.needsUpdate = true;
      const { center } = mesh.boundingSphere; // around those that are in it now, so that it is skipped when all are out of sight
      const { array } = mesh.instanceMatrix;
      center.set(0, 0, 0);
      for (let i = 0; i < mesh.count; i++) center.add(this.at.fromArray(array, i * 16 + 12));
      center.divideScalar(mesh.count);
      let far = 0;
      for (let i = 0; i < mesh.count; i++) far = Math.max(far, center.distanceToSquared(this.at.fromArray(array, i * 16 + 12)));
      mesh.boundingSphere.radius = Math.sqrt(far) + 9;
    }
    this.shades.instanceMatrix.needsUpdate = true;
  }
}

const MOST_TURN = 0.3; // rad in one frame: with ten spokes, more would look slower, then backwards
/** Rolls the wheels of a car as far as it has come since the last frame. drawn: of TrafficView. */
export function roll(drawn, x, z, heading, r, dt) {
  const along = (x - drawn.x) * Math.cos(heading) + (z - drawn.z) * Math.sin(heading);
  Object.assign(drawn, { x, z });
  if (!(dt > 0) || !(Math.abs(along) < 6)) return; // it stands, or it is new here
  const turn = Math.max(-MOST_TURN, Math.min(MOST_TURN, along / r));
  drawn.turned = (drawn.turned + turn) % (2 * Math.PI);
  const t = Math.max(0, Math.min(1, (Math.abs(along) / dt - 4) / 10)); // spokes run together between 4 and 14 m/s
  drawn.blur += (t - drawn.blur) * Math.min(1, dt * 6);
}
const RADII = new Map([['truck', 0.5], ...VEHICLES.map((v) => [v.slug, v.wheelRadius])]);

export class TrafficView {
  constructor(scene) {
    this.fleet = new Fleet(scene);
    this.paints = new Map();
    this.drawn = new Map(); // car id -> { pose, close, left, right, x, z, turned, blur }
    this.spare = []; // of cars that have left, for those still to come
    this.clock = 0;
    this.round = 0;
  }

  paint(color) {
    if (!this.paints.has(color)) this.paints.set(color, new THREE.Color(color));
    return this.paints.get(color);
  }

  /** alpha blends between the last two simulation steps. eye: where the student is. */
  update(cars, alpha, dt, headlights, eye) {
    this.clock += dt;
    this.round++;
    const { fleet } = this;
    fleet.begin();
    for (const car of cars) {
      let drawn = this.drawn.get(car.id);
      if (!drawn) {
        drawn = this.spare.pop() ?? { pose: new THREE.Object3D(), close: false, left: false, right: false, round: 0 };
        drawn.pose.rotation.order = 'YZX';
        Object.assign(drawn, { x: NaN, z: NaN, turned: 0, blur: 0 });
        this.drawn.set(car.id, drawn);
        for (const look of LOOKS) fleet.row(car.kind, look); // all of it now, not at the moment it comes close
      }
      drawn.round = this.round;
      const { pose } = drawn;
      const { prev } = car;
      const turn = car.heading - prev.heading;
      pose.position.set(prev.x + (car.x - prev.x) * alpha, prev.y + (car.y - prev.y) * alpha, prev.z + (car.z - prev.z) * alpha);
      pose.rotation.set(0, -(prev.heading + Math.atan2(Math.sin(turn), Math.cos(turn)) * alpha), prev.pitch + (car.pitch - prev.pitch) * alpha);
      pose.updateMatrix();
      roll(drawn, pose.position.x, pose.position.z, -pose.rotation.y, RADII.get(car.kind), dt);
      const away = Math.hypot(pose.position.x - eye.x, pose.position.z - eye.z);
      drawn.close = away < (drawn.close ? CLOSE + 4 : CLOSE);
      const flash = (this.clock + car.id * 0.13) % 0.7 < 0.35;
      drawn.left = car.signal === 'left' && flash;
      drawn.right = car.signal === 'right' && flash;
      fleet.add(car.kind, drawn.close ? 'fine' : away < SPARE_FROM ? 'plain' : 'spare', pose.matrix, this.paint(car.paint), headlights ? 1 : 0, car.braking ? 1 : headlights ? 0.5 : 0, drawn.left ? 1 : 0, drawn.right ? 1 : 0, drawn.turned, drawn.blur);
      fleet.shadeUnder(pose.matrix, car.length, car.width);
    }
    fleet.end();
    this.cars = cars;
    for (const [id, drawn] of this.drawn) {
      if (drawn.round === this.round) continue;
      this.drawn.delete(id);
      this.spare.push(Object.assign(drawn, { close: false }));
    }
  }

  /** Everyone's lamps in the dark. flashes(id): is this driver flashing the student? */
  glow(glows, eye, flashes) {
    for (const car of this.cars) {
      const { id, braking } = car;
      const { pose, left, right } = this.drawn.get(id);
      const p = pose.position;
      const far = Math.hypot(p.x - eye.x, p.z - eye.z);
      if (far > 650) continue;
      const [fx, fz] = [Math.cos(pose.rotation.y), -Math.sin(pose.rotation.y)];
      const lamp = ([along, up, out], right, tint, size, power, facing) => {
        const side = right * out;
        glows.add(p.x + fx * along - fz * side, p.y + up + Math.sin(pose.rotation.z) * along, p.z + fz * along + fx * side, tint, size, power, fx * facing, fz * facing);
      };
      const { head, brake, turn } = spotsOf(car);
      const flash = flashes(id);
      for (const side of [-1, 1]) {
        lamp(head, side, '#fff0d0', flash ? 4.5 : far > 160 ? 2.6 : 1.7, flash ? 1.6 : 0.9, 1);
        lamp(brake, side, '#ff2418', braking ? 1.4 : 0.8, braking ? 1 : 0.5, -1);
      }
      if (left) lamp(turn, -1, '#ffa412', 1.1, 0.9, -1);
      if (right) lamp(turn, 1, '#ffa412', 1.1, 0.9, -1);
    }
  }
}
