// Tools to put landmarks together: painted parts that can shine at night, one picture for all their lettering, and a
// builder that gathers the parts of one sight into a few meshes.
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { lampMark, night } from './nightview.js';
import { canvasTexture, lambert, once, walls } from './surfaces.js';

const tone = new THREE.Color();

/** Paint a shape. lit: how much it shines by itself in the dark, 0..1. */
export function tint(g, color, lit = 0) {
  const flat = g.index ? g.toNonIndexed() : g;
  tone.set(color);
  const n = flat.attributes.position.count;
  const data = new Float32Array(n * 4);
  for (let i = 0; i < n; i++) data.set([tone.r, tone.g, tone.b, lit], i * 4);
  flat.setAttribute('color', new THREE.BufferAttribute(data, 4));
  return flat;
}

/** Adds its own light to a material whose vertex colors say in their alpha how much of it. */
export function shining(material, power = 1.7) {
  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, { night: night.night, power: { value: power }, lampMark });
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nuniform float night, power, lampMark;')
      .replace('#include <color_fragment>', 'diffuseColor.rgb *= vColor.rgb; // its alpha is light, not transparency')
      .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\ntotalEmissiveRadiance += diffuseColor.rgb * vColor.a * power * night;')
      .replace('#include <opaque_fragment>', '#include <opaque_fragment>\ngl_FragColor.a = 1.0 - lampMark * night * smoothstep(0.6, 0.9, vColor.a);');
  };
  return material;
}

export const box = (w, h, d, x = 0, y = 0, z = 0) => new THREE.BoxGeometry(w, h, d).translate(x, y, z);
export const pole = (r0, r1, h, x = 0, y = 0, z = 0, sides = 10) => new THREE.CylinderGeometry(r1, r0, h, sides).translate(x, y + h / 2, z); // r0 at the foot, which is at y
const X = new THREE.Vector3(1, 0, 0);
/** A square bar from one point to another. */
export function beam(a, b, t, deep = t) {
  const [from, to] = [new THREE.Vector3(...a), new THREE.Vector3(...b)];
  const line = to.clone().sub(from);
  return new THREE.BoxGeometry(line.length(), t, deep).applyQuaternion(new THREE.Quaternion().setFromUnitVectors(X, line.normalize())).translate(...from.add(to).multiplyScalar(0.5).toArray());
}
/** A flat outline pushed out along z by deep, from z 0. */
export const cutout = (points, deep, holes = []) => {
  const shape = new THREE.Shape(points.map(([x, y]) => new THREE.Vector2(x, y)));
  shape.holes = holes.map((h) => new THREE.Path(h.map(([x, y]) => new THREE.Vector2(x, y))));
  return new THREE.ExtrudeGeometry(shape, { depth: deep, bevelEnabled: false });
};

const stuff = once(() => shining(lambert('#ffffff', { vertexColors: true })));

/** All lettering in one picture. pieces: { name: [w, h, draw(ctx, w, h)] } in pixels. */
export class Lettering {
  constructor(pieces, wide = 2048) {
    this.at = {};
    let [x, y, row] = [0, 0, 0];
    for (const [name, [w, h]] of Object.entries(pieces).sort((a, b) => b[1][1] - a[1][1])) {
      if (x + w > wide) { y += row + 4; x = 0; row = 0; }
      this.at[name] = [x, y, w, h];
      x += w + 4;
      row = Math.max(row, h);
    }
    this.size = [wide, y + row];
    const map = canvasTexture(wide, y + row, (ctx) => {
      for (const [name, [w, h, draw]] of Object.entries(pieces)) {
        ctx.save();
        ctx.translate(this.at[name][0], this.at[name][1]);
        ctx.beginPath(); ctx.rect(0, 0, w, h); ctx.clip();
        draw(ctx, w, h);
        ctx.restore();
      }
    });
    this.material = shining(lambert('#ffffff', { map, vertexColors: true, alphaTest: 0.5 }));
  }

  /** A four-cornered face with that piece on it: corners bottom left, bottom right, top right, top left as it is read. */
  face(name, corners, lit = 0) {
    const [x, y, w, h] = this.at[name];
    const [W, H] = this.size;
    const g = new THREE.BufferGeometry();
    const [u0, u1, v0, v1] = [(x + 0.5) / W, (x + w - 0.5) / W, 1 - (y + h - 0.5) / H, 1 - (y + 0.5) / H];
    const uv = [[u0, v0], [u1, v0], [u1, v1], [u0, v1]];
    const order = [0, 1, 2, 0, 2, 3];
    g.setAttribute('position', new THREE.Float32BufferAttribute(order.flatMap((i) => corners[i]), 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(order.flatMap((i) => uv[i]), 2));
    g.computeVertexNormals();
    return tint(g, '#ffffff', lit);
  }

  /** The same upright, its middle at x, y, z, looking along turn (0: to +z). */
  plate(name, w, h, x, y, z, lit = 0, turn = 0) {
    const [c, s] = [Math.cos(turn), Math.sin(turn)];
    return this.face(name, [[-w / 2, -h / 2], [w / 2, -h / 2], [w / 2, h / 2], [-w / 2, h / 2]].map(([a, b]) => [x + a * c, y + b, z - a * s]), lit);
  }
}

const wallKinds = new Map();
const wall = (kind, color) => {
  const key = kind + color;
  if (!wallKinds.has(key)) wallKinds.set(key, walls(kind, color));
  return wallKinds.get(key);
};

/** One sight, in axes of its own: y up, and yaw turns its +z towards whoever looks at it. */
export class Sight {
  constructor({ x, y, z, yaw = 0 }) {
    Object.assign(this, { x, y, z, yaw, c: Math.cos(yaw), s: Math.sin(yaw) });
    this.parts = new Map();
    this.lamps = [];
    this.pools = [];
    this.solids = [];
  }

  put(material, g) {
    if (!this.parts.has(material)) this.parts.set(material, []);
    this.parts.get(material).push(g);
  }

  /** Painted parts. */
  add(color, ...shapes) { for (const g of shapes) { const t = tint(g, color); t.deleteAttribute('uv'); this.put(stuff(), t); } return this; }
  /** Painted parts that shine at night. */
  glow(color, lit, ...shapes) { for (const g of shapes) { const t = tint(g, color, lit); t.deleteAttribute('uv'); this.put(stuff(), t); } return this; }
  /** Parts laid of brick, planks, siding or stone. */
  wall(kind, color, ...shapes) { for (const g of shapes) this.put(wall(kind, color), g.index ? g.toNonIndexed() : g); return this; }
  letter(sheet, ...faces) { for (const g of faces) this.put(sheet.material, g); return this; }

  world(x, z) { return { x: this.x + x * this.c + z * this.s, z: this.z - x * this.s + z * this.c }; }
  /** A light that shows as a soft glow in the dark. way: [x, z] it shines, or all round. */
  lamp(x, y, z, color, size, power = 0.8, way = null) {
    const f = way ? [way[0] * this.c + way[1] * this.s, -way[0] * this.s + way[1] * this.c] : [0, 0];
    this.lamps.push({ ...this.world(x, z), y: this.y + y, color, size, power, f });
  }
  /** Light on the ground. */
  pool(x, y, z, r) { this.pools.push({ ...this.world(x, z), y: this.y + y, r }); }
  solid(x, z, hx, hz, what, height = 3, turn = 0) { this.solids.push({ ...this.world(x, z), hx, hz, yaw: this.yaw + turn, height, base: this.y, what }); }

  /** reach: m of its own size, added to the distance at which it stops being drawn. */
  finish(scene, reach) {
    for (const [material, list] of this.parts) {
      const mesh = new THREE.Mesh(mergeGeometries(list), material);
      mesh.position.set(this.x, this.y, this.z);
      mesh.rotation.y = this.yaw;
      mesh.castShadow = mesh.receiveShadow = true;
      mesh.userData.still = { x: this.x, z: this.z, r: reach };
      scene.add(mesh);
    }
  }
}
