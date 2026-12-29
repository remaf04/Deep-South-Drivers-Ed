// Shapes whose triangles share their corners. The graphics chip works out every corner of every shape in every picture, and
// for a shape that lists three of its own for each triangle, as most made in parts do, it works out each several times.
import * as THREE from 'three';

const WORTH = 0.85; // of its corners left: with more, the list of who shares what costs as much as it saves
const FEW = 60; // corners

/** The same shape, to the last bit, with corners that are alike in everything kept once. g itself where that saves little. */
export function sharing(g) {
  const lists = Object.entries(g.attributes);
  const { count } = g.attributes.position;
  // Not one that changes while it is drawn
  if (g.index || count < FEW || Object.keys(g.morphAttributes).length || g.drawRange.count !== Infinity || lists.some(([, a]) => a.usage !== THREE.StaticDrawUsage || a.isInterleavedBufferAttribute || a.isInstancedBufferAttribute || a.count !== count)) return g;
  const wide = lists.reduce((sum, [, a]) => sum + a.itemSize, 0);
  const all = new Float32Array(count * wide); // corner after corner
  let c = 0;
  for (const [, { array, itemSize }] of lists) {
    for (let k = 0; k < itemSize; k++, c++) for (let i = k, to = c; i < array.length; i += itemSize, to += wide) all[to] = array[i] + 0; // + 0: -0 is 0
  }
  const bits = new Uint32Array(all.buffer);
  const size = 2 ** Math.ceil(Math.log2(count * 2));
  const table = new Int32Array(size).fill(-1); // by what they are: which of those kept
  const index = count > 65535 ? new Uint32Array(count) : new Uint16Array(count);
  const first = new Uint32Array(count); // where each that is kept came from
  let n = 0;
  for (let i = 0; i < count; i++) {
    const from = i * wide;
    let hash = 0x811c9dc5;
    for (let k = 0; k < wide; k++) hash = Math.imul(hash ^ bits[from + k], 0x01000193) ^ (hash >>> 15);
    let slot = (hash ^ (hash >>> 13)) & (size - 1);
    for (; table[slot] >= 0; slot = (slot + 1) & (size - 1)) {
      const at = first[table[slot]] * wide;
      let k = 0;
      while (k < wide && bits[at + k] === bits[from + k]) k++;
      if (k === wide) break;
    }
    if (table[slot] < 0) {
      table[slot] = n;
      first[n++] = i;
    }
    index[i] = table[slot];
  }
  if (n > count * WORTH) return g;
  const own = new THREE.BufferGeometry();
  for (const [name, { array, itemSize, normalized }] of lists) {
    const less = new array.constructor(n * itemSize);
    for (let i = 0; i < n; i++) for (let k = 0; k < itemSize; k++) less[i * itemSize + k] = array[first[i] * itemSize + k];
    own.setAttribute(name, new THREE.BufferAttribute(less, itemSize, normalized));
  }
  own.setIndex(new THREE.BufferAttribute(index, 1));
  own.groups = g.groups;
  own.name = g.name;
  own.userData = g.userData;
  own.boundingBox = g.boundingBox;
  own.boundingSphere = g.boundingSphere;
  return own;
}

const known = new WeakMap();
/** All shapes in it, but for those that move by changing their corners. The same shape stays the same one. */
export function shareAll(root) {
  root.traverse((o) => {
    if (!o.isMesh || !o.geometry.attributes.position) return; // the pieces of a rig have no shape
    if (!known.has(o.geometry)) known.set(o.geometry, sharing(o.geometry));
    o.geometry = known.get(o.geometry);
  });
}
