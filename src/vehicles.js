// Draws the AI traffic: one procedural low-poly model per vehicle type.
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { KINDS, TRUCK } from './traffic.js';

const GLASS = '#1f2a31';
const DARK = '#17191b';

/** Side profiles in metres: +x forward, y up from the road. */
const SHAPES = {
  sedan: { hood: 0.92, deck: 0.96, cabin: [[-1.75, 0.95], [-1.05, 1.42], [0.2, 1.42], [1.0, 0.92]] },
  suv: { hood: 1.08, deck: 1.1, cabin: [[-2.3, 1.08], [-2.1, 1.72], [0.3, 1.72], [1.05, 1.06]] },
  pickup: { hood: 1.08, deck: 1.05, cabin: [[-0.75, 1.03], [-0.65, 1.72], [0.6, 1.72], [1.25, 1.06]] },
};

export function paint(g, color) {
  const flat = g.index ? g.toNonIndexed() : g;
  const c = new THREE.Color(color);
  const { count } = flat.attributes.position;
  const data = new Float32Array(count * 3);
  for (let i = 0; i < count; i++) data.set([c.r, c.g, c.b], i * 3);
  flat.setAttribute('color', new THREE.BufferAttribute(data, 3));
  flat.deleteAttribute('uv');
  return flat;
}
export const box = (w, h, d, x, y, z, color) => paint(new THREE.BoxGeometry(w, h, d).translate(x, y, z), color);
const slab = (points, width, color) => paint(new THREE.ExtrudeGeometry(
  new THREE.Shape(points.map(([x, y]) => new THREE.Vector2(x, y))), { depth: width, bevelEnabled: false }).translate(0, 0, -width / 2), color);

export function buildModel({ kind, length, width }) {
  const { hood, deck, cabin } = SHAPES[kind];
  const L = length / 2;
  const axle = L - 0.85;
  const roofY = cabin[1][1];
  // Painted panels take the car's colour; everything else is baked in.
  const shell = [
    slab([[-L, 0.3], [L, 0.3], [L, 0.62], [L - 0.15, hood - 0.14], [cabin[3][0], hood], [cabin[0][0], deck], [-L, deck - 0.05]], width, '#ffffff'),
    box(cabin[2][0] - cabin[1][0] + 0.06, 0.06, width * 0.86, (cabin[1][0] + cabin[2][0]) / 2, roofY + 0.02, 0, '#ffffff'),
  ];
  const fixed = [
    slab(cabin, width * 0.84, GLASS),
    box(0.05, 0.14, width * 0.6, L, 0.48, 0, DARK),
    box(0.03, 0.13, 0.32, -L - 0.01, 0.55, 0, '#e9e6d8'), // license plate
  ];
  if (kind === 'pickup') fixed.push(box(L + cabin[0][0] - 0.25, 0.03, width - 0.3, (cabin[0][0] - L) / 2, deck + 0.005, 0, DARK)); // open bed
  for (const x of [-axle, axle]) {
    for (const z of [-1, 1]) {
      const wheel = (r, w, color) => paint(new THREE.CylinderGeometry(r, r, w, 12).rotateX(Math.PI / 2).translate(x, 0.34, z * (width / 2 - 0.1)), color);
      fixed.push(wheel(0.34, 0.24, DARK), wheel(0.18, 0.26, '#a9aeb2'));
    }
  }
  const lampY = Math.min(deck - 0.17, 0.85);
  const lamp = (x, z, w = 0.26) => new THREE.BoxGeometry(0.06, 0.18, w).translate(x, lampY, z);
  const blinker = (z) => mergeGeometries([lamp(-L, z * (width / 2 - 0.08), 0.15), new THREE.BoxGeometry(0.08, 0.1, 0.15).translate(L - 0.02, 0.6, z * (width / 2 - 0.08))]);
  return {
    shell: mergeGeometries(shell), fixed: mergeGeometries(fixed),
    brake: mergeGeometries([lamp(-L, width / 2 - 0.3), lamp(-L, -width / 2 + 0.3), new THREE.BoxGeometry(0.04, 0.05, 0.4).translate(cabin[1][0] - 0.1, roofY - 0.02, 0)]),
    left: blinker(-1), right: blinker(1),
    head: headlights(L - 0.04, 0.7, width / 2 - 0.27),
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

export class TrafficView {
  constructor(scene) {
    this.scene = scene;
    this.models = Object.fromEntries(KINDS.map((k) => [k.kind, buildModel(k)]));
    this.models.truck = buildTruck(TRUCK);
    this.trim = new THREE.MeshLambertMaterial({ vertexColors: true });
    this.paints = new Map();
    const lamp = (off, on) => ({ off: new THREE.MeshLambertMaterial({ color: off }), on: new THREE.MeshBasicMaterial({ color: on, toneMapped: false }) });
    this.red = lamp('#5e1014', '#ff2418');
    this.amber = lamp('#7c4a12', '#ffa412');
    this.tail = new THREE.MeshBasicMaterial({ color: '#8f1610' }); // lights on, not braking
    this.head = new THREE.MeshBasicMaterial({ color: '#c9d0d4' }); // shared: everyone's go on together
    this.meshes = new Map(); // car id -> { group, brake, left, right }
    this.clock = 0;
  }

  paint(color) {
    if (!this.paints.has(color)) this.paints.set(color, new THREE.MeshLambertMaterial({ color }));
    return this.paints.get(color);
  }

  create(car) {
    const model = this.models[car.kind];
    const group = new THREE.Group();
    const add = (g, material) => {
      const mesh = new THREE.Mesh(g, material);
      group.add(mesh);
      return mesh;
    };
    add(model.shell, this.paint(car.paint)).castShadow = true;
    add(model.fixed, this.trim).castShadow = true;
    add(model.head, this.head);
    group.rotation.order = 'YZX';
    this.scene.add(group);
    return { group, brake: add(model.brake, this.red.off), left: add(model.left, this.amber.off), right: add(model.right, this.amber.off) };
  }

  /** alpha blends between the last two simulation steps. */
  update(cars, alpha, dt, headlights) {
    this.head.color.set(headlights ? '#ffffff' : '#aeb6ba');
    this.clock += dt;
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
      const up = kind === 'truck' ? 1.05 : 0.7;
      const flash = flashes(id);
      for (const side of [-1, 1]) {
        lamp(length / 2, side * (width / 2 - 0.27), up, '#fff0d0', flash ? 4.5 : far > 160 ? 2.6 : 1.7, flash ? 1.6 : 0.9, 1);
        lamp(-length / 2, side * (width / 2 - 0.3), 0.8, '#ff2418', braking ? 1.4 : 0.8, braking ? 1 : 0.5, -1);
      }
      if (left.material === this.amber.on) lamp(-length / 2, -width / 2, 0.8, '#ffa412', 1.1, 0.9, -1);
      if (right.material === this.amber.on) lamp(-length / 2, width / 2, 0.8, '#ffa412', 1.1, 0.9, -1);
    }
  }
}
