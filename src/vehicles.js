// Everyone else's vehicles, and the AI traffic on the road. Their bodies come from bodies.js.
import * as THREE from 'three';
import { mergeGeometries, toCreasedNormals } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { bar, beveled, box, buildBody, DARK, GLASS, lampBoxes, lampShape, paint } from './bodies.js';
import { VEHICLES, vehicleOf } from './garage.js';
import { paintwork, shade, shadePlane, trimwork } from './surfaces.js';
import { TRUCK } from './traffic.js';

export { bar, box, paint };

/** Bodies loaded from public/models, by vehicle: { whole, parts, wheels }, see glb.js. */
const loaded = new Map();
export const bodyOf = (slug) => loaded.get(slug) ?? null;
/** Everything drawn from now on uses it, and so does the traffic already on the road. */
export function useBody(slug, body) { loaded.set(slug, body); }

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

/** Panels as one shell, round where they bend a little and sharp where they bend a lot. */
export const smooth = (parts) => toCreasedNormals(mergeGeometries(parts), 0.62);

/** A wheel round its hub at the middle, its face to side s: a rounded tire, and spokes in front of a dark barrel. */
export function wheel(r, wide, s, fine = true) {
  if (!fine) { // three rings on a drum
    const g = [paint(new THREE.CylinderGeometry(r, r, wide, 12).rotateX(Math.PI / 2), DARK)];
    for (const [radius, out, color] of [[0.7, 0.003, '#c3c9cd'], [0.6, 0.006, '#26292c']]) g.push(paint(new THREE.CircleGeometry(r * radius, 10).rotateY(s > 0 ? 0 : Math.PI).translate(0, 0, s * (wide / 2 + out)), color));
    for (let k = 0; k < 5; k++) g.push(paint(new THREE.PlaneGeometry(r * 0.17, r * 0.56).translate(0, r * 0.34, 0).rotateZ(k * 1.2566).rotateY(s > 0 ? 0 : Math.PI).translate(0, 0, s * (wide / 2 + 0.009)), '#c3c9cd'));
    return mergeGeometries(g);
  }
  const corners = 24;
  const at = (g) => g.rotateY(s > 0 ? 0 : Math.PI);
  const h = wide / 2;
  const turned = (points) => at(new THREE.LatheGeometry(points.map(([radius, z]) => new THREE.Vector2(radius, z)), corners).rotateX(Math.PI / 2));
  const parts = [
    paint(turned([[r * 0.5, -h], [r * 0.94, -h], [r, -h * 0.72], [r, h * 0.72], [r * 0.94, h], [r * 0.73, h + 0.004]]), DARK),
    paint(turned([[r * 0.74, h + 0.002], [r * 0.7, h + 0.008], [r * 0.64, h - 0.004]]), '#c3c9cd'),
    paint(turned([[r * 0.645, h - 0.004], [r * 0.6, h - 0.06], [0.001, h - 0.06]]), '#0b0c0d'),
    paint(at(new THREE.CylinderGeometry(r * 0.1, r * 0.16, 0.05, 10).rotateX(Math.PI / 2).translate(0, 0, h - 0.02)), '#a9aeb2'),
  ];
  for (let k = 0; k < 5; k++) {
    for (const lean of [-0.16, 0.16]) {
      const spoke = new THREE.BoxGeometry(r * 0.075, r * 0.56, 0.03);
      parts.push(paint(at(spoke.translate(0, r * 0.38, 0).rotateX(-0.03).translate(0, 0, h - 0.018).rotateZ(k * 1.2566 + lean)), '#c3c9cd'));
    }
  }
  return mergeGeometries(parts);
}

function assemble(v, fine) {
  const { painted, windows, roofs, trim } = buildBody(v, fine);
  const { axle, track, wheelRadius: r } = v;
  const fixed = [...windows, ...trim];
  for (const x of [-axle, axle]) for (const s of [-1, 1]) fixed.push(wheel(r, 0.24, s, fine).translate(x, r, (s * track) / 2));
  const lamps = lampBoxes(v);
  const lit = (list, kind) => mergeGeometries(list.map((at) => lampShape(v, at, kind, fine)));
  return {
    shell: smooth([...painted, ...roofs]), fixed: mergeGeometries([smooth(fixed)]),
    brake: mergeGeometries([lit(lamps.brake, 'brake'), lampShape(v, lamps.high, 'high')]), left: lit(lamps.left, 'turn'), right: lit(lamps.right, 'turn'), head: lit(lamps.head, 'head'),
  };
}

const headlights = (x, y, z) => mergeGeometries([-z, z].map((side) => new THREE.BoxGeometry(0.06, 0.13, 0.34).translate(x, y, side)));

const soft = (deep, tall, across, x, y, z, color, r = 0.04) => paint(beveled(deep, tall, across, r).translate(x, y, z), color);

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
  for (const x of [L - 0.95, -L + 1.2, -L + 2.4]) {
    for (const z of [-1, 1]) {
      const wheel = (r, w, color) => paint(new THREE.CylinderGeometry(r, r, w, 14).rotateX(Math.PI / 2).translate(x, 0.5, z * (width / 2 - 0.17)), color);
      fixed.push(wheel(0.5, 0.34, DARK), wheel(0.25, 0.36, '#a9aeb2'));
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
    fixed: mergeGeometries(fixed),
    brake: mergeGeometries([lamp(-0.7, 0.4), lamp(0.7, 0.4)]),
    left: blinker(-1), right: blinker(1),
    head: headlights(L + 0.05, 1.05, width / 2 - 0.3),
  };
}

/** Heights of the lamps by kind, for their glow in the dark. */
const LAMP_HEIGHTS = { truck: [1.05, 0.8], ...Object.fromEntries(VEHICLES.map((v) => [v.slug, [v.face.lamps[2], v.tail[2]]])) };

const size = new THREE.Matrix4();
const CLOSE = 45; // m within which a vehicle is drawn with all its curves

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
    // Two sets of shapes: with every curve for close by, and a plain one for far off
    const looks = car.kind === 'truck' ? [this.truck, this.truck] : [buildModel(vehicleOf(car.kind)), buildModel(vehicleOf(car.kind), false)];
    const [, model] = looks;
    const parts = {};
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
      parts.shell = add(model.shell, this.paint(car.paint));
      parts.fixed = add(model.fixed, this.trim);
      parts.shell.castShadow = parts.fixed.castShadow = true;
      parts.head = add(model.head, this.head);
    }
    Object.assign(parts, { brake: add(model.brake, this.red.off), left: add(model.left, this.amber.off), right: add(model.right, this.amber.off) });
    group.rotation.order = 'YZX';
    this.scene.add(group);
    return { group, ...parts, parts, looks, close: false };
  }

  /** alpha blends between the last two simulation steps. eye: where the student is. */
  update(cars, alpha, dt, headlights, eye) {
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
      const drawn = this.meshes.get(car.id);
      const { group, brake, left, right } = drawn;
      const { prev } = car;
      const mix = (k) => prev[k] + (car[k] - prev[k]) * alpha;
      const turn = car.heading - prev.heading;
      group.position.set(mix('x'), mix('y'), mix('z'));
      group.rotation.set(0, -(prev.heading + Math.atan2(Math.sin(turn), Math.cos(turn)) * alpha), mix('pitch'));
      const close = Math.hypot(group.position.x - eye.x, group.position.z - eye.z) < (drawn.close ? CLOSE + 4 : CLOSE);
      if (close !== drawn.close) {
        drawn.close = close;
        for (const [name, mesh] of Object.entries(drawn.parts)) mesh.geometry = drawn.looks[close ? 0 : 1][name];
      }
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
