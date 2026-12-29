// Ways to draw much standing scenery in few goes.
import * as THREE from 'three';
import { sharing } from './corners.js';

/**
 * Cuts one big shape into squares of size m, by where the middle of each triangle lies, so that those out of view are
 * skipped. They all share its corners. Returns [geometry], each with its bounding sphere.
 */
export function inSquares(g, size) {
  const { position } = g.attributes;
  const index = g.index?.array ?? Uint32Array.from({ length: position.count }, (_, i) => i);
  const squares = new Map();
  for (let t = 0; t < index.length; t += 3) {
    const [a, b, c] = [index[t], index[t + 1], index[t + 2]];
    const mid = (axis) => Math.floor((position[axis](a) + position[axis](b) + position[axis](c)) / 3 / size);
    const key = `${mid('getX')}|${mid('getZ')}`;
    if (!squares.has(key)) squares.set(key, []);
    squares.get(key).push(a, b, c);
  }
  const [box, p] = [new THREE.Box3(), new THREE.Vector3()];
  return [...squares.values()].map((list) => {
    const part = new THREE.BufferGeometry();
    for (const [name, attribute] of Object.entries(g.attributes)) part.setAttribute(name, attribute);
    part.setIndex(list);
    box.makeEmpty();
    for (const i of list) box.expandByPoint(p.fromBufferAttribute(position, i));
    part.boundingSphere = box.getBoundingSphere(new THREE.Sphere());
    return part;
  });
}

/**
 * Many copies of one thing, of which only those within reach m are drawn, in one go. spots: [{ x, z, matrix, color? }]. Returns
 * [mesh, refresh(position)]; it only does something every few metres.
 */
export function within(g, material, spots, reach) {
  const mesh = new THREE.InstancedMesh(sharing(g), material, Math.max(1, spots.length));
  mesh.count = 0;
  mesh.boundingSphere = new THREE.Sphere();
  mesh.userData.moves = mesh.userData.stays = true; // it is filled anew now and then, but nothing in it moves
  let [lastX, lastZ] = [Infinity, Infinity];
  const STEP = 8;
  const painted = !!spots[0]?.color;
  if (painted) mesh.setColorAt(0, spots[0].color);
  return [mesh, ({ x, z }) => {
    if (Math.hypot(x - lastX, z - lastZ) < STEP) return;
    [lastX, lastZ] = [x, z];
    mesh.count = 0;
    for (const spot of spots) {
      if (Math.hypot(spot.x - x, spot.z - z) >= reach + STEP) continue;
      if (painted) mesh.setColorAt(mesh.count, spot.color);
      mesh.setMatrixAt(mesh.count++, spot.matrix);
    }
    if (painted) mesh.instanceColor.needsUpdate = true;
    mesh.boundingSphere.center.set(x, 0, z);
    mesh.boundingSphere.radius = reach + 60;
    mesh.visible = mesh.count > 0;
    mesh.instanceMatrix.needsUpdate = true;
  }];
}

/** Some of the six sides of a box: 0 to 5 are +x, -x, +y, -y, +z and -z. */
export function sidesOf(box, sides) {
  const g = box.clone();
  g.clearGroups();
  g.setIndex(sides.flatMap((s) => Array.from(box.index.array.slice(s * 6, s * 6 + 6))));
  return g.toNonIndexed();
}

/**
 * All that never moves and is only drawn from nearby: whatever in the scene has userData.still = { x, z, r, from, to }, its
 * middle, size and the distances between which it shows, m. The renderer goes through every child of a scene several times
 * a frame, shown or not, so the thousands that are out of reach are not children of anything.
 */
export class Standing extends THREE.Group {
  constructor(scene, reach) {
    super();
    this.all = scene.children.filter((o) => o.userData.still);
    this.isStanding = true;
    this.matrixAutoUpdate = false;
    this.last = null;
    this.spans = new Float64Array(this.all.length * 4); // x, z and the squares of from and to, as measured from its middle
    this.all.forEach((o, i) => {
      const { x, z, r, from = -Infinity, to = reach } = o.userData.still;
      this.spans.set([x, z, from + r > 0 ? (from + r) ** 2 : -1, (to + r) ** 2], i * 4);
      o.updateMatrixWorld(true);
      o.parent = this;
      o.matrixAutoUpdate = false;
      o.visible = true;
    });
    scene.children = scene.children.filter((o) => !o.userData.still);
    scene.add(this);
  }

  /** Bring in what is in reach. It only does something every few metres. */
  sort({ x, z }) {
    if (this.last && (x - this.last.x) ** 2 + (z - this.last.z) ** 2 < 9) return;
    this.last = { x, z };
    const { all, spans } = this;
    this.children.length = 0;
    for (let i = 0, k = 0; i < all.length; i++, k += 4) {
      const away = (spans[k] - x) ** 2 + (spans[k + 1] - z) ** 2;
      if (away >= spans[k + 2] && away < spans[k + 3]) this.children.push(all[i]);
    }
  }
}
