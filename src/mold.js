// Puts low-poly shapes together face by face: every face has one color and, if it likes, its place in one shared picture.
import * as THREE from 'three';

const tone = new THREE.Color();
const [ab, ac] = [new THREE.Vector3(), new THREE.Vector3()];

export class Mold {
  /** cells: { name: [x, y, w, h] } in pixels of a picture size [W, H]; the cell named plain is where faces without one look. */
  constructor(cells = { plain: [0, 0, 1, 1] }, size = [1, 1]) {
    Object.assign(this, { cells, size, position: [], normal: [], uv: [], color: [] });
  }

  /** Four corners counterclockwise as seen from outside, the first at the bottom left of the picture. flip: mirrored. */
  quad(a, b, c, d, color, cell = 'plain', flip = false) {
    const [x, y, w, h] = this.cells[cell];
    const [W, H] = this.size;
    const inset = cell === 'plain' ? 0.5 * Math.min(w, h) : 0.5;
    const [u0, u1] = [(x + inset) / W, (x + w - inset) / W];
    const [v0, v1] = [1 - (y + h - inset) / H, 1 - (y + inset) / H];
    const [l, r] = flip ? [u1, u0] : [u0, u1];
    ab.set(b[0] - a[0], b[1] - a[1], b[2] - a[2]);
    ac.set(c[0] - a[0], c[1] - a[1], c[2] - a[2]);
    const n = ab.cross(ac).normalize();
    tone.set(color);
    for (const [p, u, v] of [[a, l, v0], [b, r, v0], [c, r, v1], [a, l, v0], [c, r, v1], [d, l, v1]]) {
      this.position.push(...p);
      this.normal.push(n.x, n.y, n.z);
      this.uv.push(u, v);
      this.color.push(tone.r, tone.g, tone.b);
    }
    return this;
  }

  /**
   * An outline [[z, y]], up the left side (-z) and down the right,, drawn out from x0 to x1. sides: { number of an edge:
   * [cell, flip] }; ends: also close the back and the front. outline1: another outline at x1.
   */
  prism(outline, x0, x1, color, { sides = {}, ends = true, outline1 = outline } = {}) {
    const n = outline.length;
    const at = (list, x, i) => [x, list[i % n][1], list[i % n][0]];
    for (let i = 0; i < n; i++) {
      const [cell, flip] = sides[i] ?? [];
      const round = [at(outline, x0, i + 1), at(outline1, x1, i + 1), at(outline1, x1, i), at(outline, x0, i)];
      const [a, b, c, d] = outline[(i + 1) % n][1] > outline[i][1] ? [round[2], round[3], round[0], round[1]] : round; // pictures stand upright on both sides
      this.quad(a, b, c, d, color, cell, flip);
    }
    if (ends) for (let i = 1; i + 1 < n; i += 2) {
      const last = Math.min(i + 2, n - 1);
      this.quad(at(outline1, x1, 0), at(outline1, x1, i), at(outline1, x1, i + 1), at(outline1, x1, last), color);
      this.quad(at(outline, x0, 0), at(outline, x0, last), at(outline, x0, i + 1), at(outline, x0, i), color);
    }
    return this;
  }

  /** w along x, h up, d across; x, y, z: its middle. Pictures for its right (+z), left, front (+x), back and top. */
  box(w, h, d, x, y, z, color, { right, left, front, back, top } = {}) {
    const [x0, x1, y0, y1, z0, z1] = [x - w / 2, x + w / 2, y - h / 2, y + h / 2, z - d / 2, z + d / 2];
    this.quad([x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1], color, right);
    this.quad([x1, y0, z0], [x0, y0, z0], [x0, y1, z0], [x1, y1, z0], color, left);
    this.quad([x1, y0, z1], [x1, y0, z0], [x1, y1, z0], [x1, y1, z1], color, front);
    this.quad([x0, y0, z0], [x0, y0, z1], [x0, y1, z1], [x0, y1, z0], color, back);
    this.quad([x0, y1, z1], [x1, y1, z1], [x1, y1, z0], [x0, y1, z0], color, top);
    return this.quad([x0, y0, z0], [x1, y0, z0], [x1, y0, z1], [x0, y0, z1], color);
  }

  /** Any geometry of three.js, in one color. */
  add(g, color) {
    const flat = g.index ? g.toNonIndexed() : g;
    const { position, normal } = flat.attributes;
    const [x, y, w, h] = this.cells.plain;
    tone.set(color);
    for (let i = 0; i < position.count; i++) {
      this.position.push(position.getX(i), position.getY(i), position.getZ(i));
      this.normal.push(normal.getX(i), normal.getY(i), normal.getZ(i));
      this.uv.push((x + w / 2) / this.size[0], 1 - (y + h / 2) / this.size[1]);
      this.color.push(tone.r, tone.g, tone.b);
    }
    return this;
  }

  done() {
    const g = new THREE.BufferGeometry();
    for (const [name, size] of [['position', 3], ['normal', 3], ['uv', 2], ['color', 3]]) g.setAttribute(name, new THREE.Float32BufferAttribute(this[name], size));
    return g;
  }
}
