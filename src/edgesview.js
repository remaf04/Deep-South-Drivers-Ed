// Draws the ends of the drivable world: pasture fences, and concrete barriers, drums and lights across closed roads. The
// pines are planted with all the other trees, see buildTrees() in world.js.
import * as THREE from 'three';
import { within } from './batching.js';
import { pastureRuns, PASTURE, roadEnds } from './edges.js';
import { Mold } from './mold.js';

import { lambert, random } from './surfaces.js';

const RAILS = [0.42, 0.8, 1.18]; // m high
const WOOD = ['#8a7a66', '#7b6c5a', '#94846f', '#6f6252'];

/** One bay of a wooden fence: a post, and three rails to the next one along x. */
function bay() {
  const m = new Mold().box(0.15, 1.75, 0.15, 0, 0.5, 0, '#ffffff');
  for (const y of RAILS) m.box(1, 0.13, 0.045, 0.5, y, 0.09, '#e6ddd0');
  return m.done();
}

/** A concrete barrier 3 m long. */
function barrier() {
  const m = new Mold();
  const shape = [[-0.32, 0], [-0.32, 0.1], [-0.15, 0.36], [-0.09, 0.82], [0.09, 0.82], [0.15, 0.36], [0.32, 0.1], [0.32, 0]];
  for (let k = 0; k + 1 < shape.length; k++) {
    const [[a, h], [b, i]] = [shape[k], shape[k + 1]];
    m.quad([a, h, -1.48], [a, h, 1.48], [b, i, 1.48], [b, i, -1.48], k === 3 ? '#cbc6ba' : '#b1aca0');
  }
  m.box(0.3, 0.8, 2.9, 0, 0.4, 0, '#a7a297');
  return m.done();
}

/** An orange drum with white bands and a yellow light on top. */
function drum() {
  const m = new Mold();
  for (const [y, h, r, c] of [[0, 0.1, 0.33, '#1b1b1b'], [0.1, 0.2, 0.28, '#ff6a13'], [0.3, 0.14, 0.275, '#f4f3ee'], [0.44, 0.16, 0.27, '#ff6a13'], [0.6, 0.14, 0.262, '#f4f3ee'], [0.74, 0.2, 0.255, '#ff6a13']]) m.add(new THREE.CylinderGeometry(r * 0.985, r, h, 14).translate(0, y + h / 2, 0), c);
  m.box(0.16, 0.1, 0.1, 0, 0.99, 0, '#26282a').add(new THREE.CylinderGeometry(0.09, 0.09, 0.07, 12).rotateX(Math.PI / 2).translate(0, 1.12, 0), '#ffb21c');
  return m.done();
}

/** Returns { update(position), glow(glows, eye, time) }. */
export function buildEdges(scene, net, solids) {
  const rnd = random(77);
  const material = lambert('#ffffff', { vertexColors: true });
  const up = new THREE.Vector3(0, 1, 0);
  const refresh = [];
  const many = (shape, spots, reach) => {
    if (!spots.length) return;
    const [mesh, sort] = within(shape, material, spots, reach);
    mesh.castShadow = mesh.receiveShadow = true;
    scene.add(mesh);
    refresh.push(sort);
  };

  const bays = [];
  for (const posts of pastureRuns(net, solids)) {
    posts.forEach((p, i) => {
      const q = posts[i + 1] ?? { x: 2 * p.x - posts[i - 1].x, y: p.y, z: 2 * p.z - posts[i - 1].z };
      const last = !posts[i + 1];
      const way = new THREE.Vector3(q.x - p.x, q.y - p.y, q.z - p.z);
      const long = way.length();
      const matrix = new THREE.Matrix4().makeBasis(way.clone().multiplyScalar(last ? 0.03 : 1), up, way.clone().normalize().cross(up).normalize());
      matrix.elements[0] ||= 1e-4;
      matrix.setPosition(p.x, p.y, p.z);
      bays.push({ x: p.x, z: p.z, matrix, color: new THREE.Color(WOOD[Math.floor(rnd() * WOOD.length)]) });
      if (!last) solids.push({ x: (p.x + q.x) / 2, z: (p.z + q.z) / 2, hx: long / 2, hz: 0.09, yaw: -Math.atan2(q.z - p.z, q.x - p.x), height: 1.2, what: 'a fence' });
    });
  }
  // The post is as thick as the bay is long, so it is made narrow for it
  const shape = bay();
  const at = shape.attributes.position;
  for (let i = 0; i < at.count; i++) if (Math.abs(at.getX(i)) < 0.08) at.setX(i, at.getX(i) / PASTURE.gap);
  many(shape, bays, 300);

  const [blocks, drums, lamps] = [[], [], []];
  for (const { x, y, z, dx, dz, half } of roadEnds(net)) {
    const turn = new THREE.Quaternion().setFromAxisAngle(up, -Math.atan2(dz, dx)); // local x points out of the world
    const put = (list, along, lat, yaw = 0) => {
      const [px, pz] = [x + dx * along - dz * lat, z + dz * along + dx * lat];
      const h = Math.abs(lat) < half ? y : net.getTerrainHeight(px, pz);
      const spun = turn.clone().multiply(new THREE.Quaternion().setFromAxisAngle(up, yaw));
      list.push({ x: px, z: pz, y: h, matrix: new THREE.Matrix4().compose(new THREE.Vector3(px, h, pz), spun, new THREE.Vector3(1, 1, 1)) });
      return list.at(-1);
    };
    const count = Math.ceil((half * 2 + 5) / 3);
    for (let k = 0; k < count; k++) {
      const o = put(blocks, 1.6, (k - (count - 1) / 2) * 3);
      solids.push({ x: o.x, z: o.z, hx: 0.32, hz: 1.5, yaw: -Math.atan2(dz, dx), height: 1, what: 'a concrete barrier', end: true });
    }
    for (let k = 0; k < 4; k++) {
      const o = put(drums, -5.4 - (k % 2) * 0.8, (k - 1.5) * (half / 2) * 1.05, rnd() * 6);
      solids.push({ x: o.x, z: o.z, hx: 0.27, hz: 0.27, height: 1, what: 'a barricade' });
      lamps.push({ x: o.x, y: o.y + 1.12, z: o.z, k: lamps.length });
    }
  }
  many(barrier(), blocks, 330);
  many(drum(), drums, 330);
  return {
    update(position) { for (const sort of refresh) sort(position); },
    glow(glows, eye) {
      const t = performance.now() / 1000;
      for (const { x, y, z, k } of lamps) if (Math.hypot(x - eye.x, z - eye.z) < 330 && (t * 1.1 + k * 0.37) % 1 < 0.45) glows.add(x, y, z, '#ffb21c', 0.9, 0.9);
    },
  };
}
