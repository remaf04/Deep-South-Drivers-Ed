// Cars that stand in lots and along curbs, however many there are, for every town and pull-off.
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { LEVEL } from './city.js';
import { vehicleOf } from './garage.js';
import { FINISH, fleetwork, SPARE_FROM } from './surfaces.js';
import { Fleet, wholeOf } from './vehicles.js';
import { addMesh } from './world.js';

const NEAR = 32; // m within which a parked car is drawn with all its curves
const FAR = 260; // m beyond which it is not drawn
const PLOT = 100; // m across the blocks that are drawn or left out as one

/**
 * Parked cars: { x, y, z, kind, yaw, color }. near, far, plot: other distances than these. Returns sort(position), to call as the student moves. Those farther away
 * than SPARE_FROM never change, so they are one mesh for every plot, which folds away whoever is nearer.
 */
export function buildParked(scene, parked, { near = NEAR, far = FAR, plot = PLOT } = {}) {
  if (!parked.length) return () => {};
  const fleet = new Fleet(scene, { most: parked.length, standing: true });
  const [turn, one] = [new THREE.Quaternion(), new THREE.Vector3(1, 1, 1)];
  const up = new THREE.Vector3(0, 1, 0);
  const eye = { value: new THREE.Vector2() };
  const plots = new Map(); // `x|z` -> the shapes in it
  const spots = parked.map((c) => {
    const { length, width } = vehicleOf(c.kind);
    const spot = { kind: c.kind, x: c.x, z: c.z, color: new THREE.Color(c.color), matrix: new THREE.Matrix4().compose(new THREE.Vector3(c.x, c.y ?? LEVEL, c.z), turn.setFromAxisAngle(up, c.yaw ?? 0), one) };
    fleet.shadeUnder(spot.matrix, length, width);
    fleet.row(c.kind, 'fine');
    fleet.row(c.kind, 'plain');
    const g = wholeOf(c.kind, 'spare').clone().applyMatrix4(spot.matrix);
    g.deleteAttribute('hub'); // they stand
    const { color: tones, position: { count } } = g.attributes;
    for (let i = 0; i < count; i++) {
      const part = tones.getW(i);
      if (part < 1.5) continue;
      if (part < 2.5) tones.setXYZW(i, spot.color.r, spot.color.g, spot.color.b, part);
      else tones.setW(i, FINISH.lens); // its lamps are off
    }
    g.setAttribute('spot', new THREE.BufferAttribute(Float32Array.from({ length: count * 2 }, (_, i) => (i % 2 ? c.z : c.x)), 2));
    const key = `${Math.floor(c.x / plot)}|${Math.floor(c.z / plot)}`;
    plots.set(key, [...plots.get(key) ?? [], g]);
    return spot;
  });
  fleet.shades.computeBoundingSphere();
  fleet.shades.frustumCulled = true;
  const folding = fleetwork({ eye, far });
  const away = [...plots.values()].map((list) => {
    const mesh = addMesh(scene, mergeGeometries(list), folding);
    mesh.geometry.computeBoundingSphere();
    return mesh;
  });
  let last = null;
  return ({ x, z }) => {
    if (last && Math.hypot(x - last.x, z - last.z) < 3) return;
    last = { x, z };
    eye.value.set(x, z);
    const { count } = fleet.shades;
    fleet.begin();
    fleet.shades.count = count; // they stay where they are
    for (const { kind, matrix: at, color: coat, ...spot } of spots) {
      const gap = Math.hypot(spot.x - x, spot.z - z);
      if (gap < SPARE_FROM) fleet.add(kind, gap < near ? 'fine' : 'plain', at, coat);
    }
    fleet.end();
    for (const mesh of away) {
      const { center, radius } = mesh.geometry.boundingSphere;
      const gap = Math.hypot(center.x - x, center.z - z);
      mesh.visible = gap - radius < far && gap + radius > SPARE_FROM;
    }
  };
}
