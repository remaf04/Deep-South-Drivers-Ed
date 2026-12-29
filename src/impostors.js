// Pictures that stand in for what is far away: two triangles instead of hundreds, turned to whoever looks. They are
// taken here, from the shapes themselves, with color, shape of the surface and depth, so that the light falls on them as on
// the real thing at any time of day.
import * as THREE from 'three';
import { sunlight } from './nightview.js';
import { lambert, leafMap, once } from './surfaces.js';
import { FAR_TREES, foliage, TREES } from './trees.js';
import { pixelsOf } from './pictures.js';

export const FACES = 4; // sides that a tree has its picture taken from
const CELL = 192; // px
export const IMPOSTOR_FROM = 130; // m beyond which a tree is a picture

const CURVE = Uint8Array.from({ length: 4097 }, (_, i) => { const n = i / 4096; return Math.round(255 * (n <= 0.0031308 ? n * 12.92 : 1.055 * n ** (1 / 2.4) - 0.055)); });
const toByte = (linear) => CURVE[Math.max(0, Math.min(4096, Math.round(linear * 4096)))];

/** What a picture of g from any side has to hold: half its width and from where to where it reaches up. */
export function frameOf(g) {
  const { position } = g.attributes;
  let [half, low, high] = [0, Infinity, -Infinity];
  for (let i = 0; i < position.count; i++) {
    half = Math.max(half, Math.hypot(position.getX(i), position.getZ(i)));
    low = Math.min(low, position.getY(i));
    high = Math.max(high, position.getY(i));
  }
  return { half: half * 1.02, low, high };
}

/**
 * Take a picture of g from angle (of the viewer round the y axis, from x to z) and put it into cell [x, y, w, h] of the
 * pixels tones (color; alpha: is anything there) and shapes (the normal; alpha: a number of paint's own), both width px wide and
 * with y going up. paint(color, u, v, facing, out) turns the vertex color [r, g, b, a] at a pixel into out [r, g, b, own], linear,
 * and returns false where one can see through.
 */
export function takePicture(g, angle, frame, [cx, cy, w, h], width, tones, shapes, paint) {
  const [P, N, C] = ['position', 'normal', 'color'].map((name) => g.attributes[name].array);
  const UV = g.attributes.uv?.array;
  const index = g.index?.array;
  const [dx, dz] = [Math.cos(angle), Math.sin(angle)];
  const { half, low, high } = frame;
  const depth = new Float32Array(w * h).fill(-Infinity);
  const at = new Float64Array(9); // of the corners: across, up in px, and towards the viewer
  const ids = [0, 0, 0];
  const [c, out] = [[0, 0, 0, 0], [0, 0, 0, 0]];
  const count = index ? index.length : P.length / 3;
  for (let t = 0; t < count; t += 3) { // no lists in here: it runs a million times
    for (let k = 0; k < 3; k++) {
      const i = ids[k] = index ? index[t + k] : t + k;
      at[k * 3] = ((P[i * 3] * dz - P[i * 3 + 2] * dx) / half * 0.5 + 0.5) * w;
      at[k * 3 + 1] = ((P[i * 3 + 1] - low) / (high - low)) * h;
      at[k * 3 + 2] = P[i * 3] * dx + P[i * 3 + 2] * dz;
    }
    const i = ids[0], j = ids[1], k = ids[2];
    const px = at[0], py = at[1], pd = at[2], qx = at[3], qy = at[4], qd = at[5], rx = at[6], ry = at[7], rd = at[8];
    const area = (qx - px) * (ry - py) - (rx - px) * (qy - py);
    if (Math.abs(area) < 1e-9) continue;
    const x0 = Math.max(0, Math.floor(Math.min(px, qx, rx))), x1 = Math.min(w - 1, Math.ceil(Math.max(px, qx, rx)));
    const y0 = Math.max(0, Math.floor(Math.min(py, qy, ry))), y1 = Math.min(h - 1, Math.ceil(Math.max(py, qy, ry)));
    const bx = (ry - py) / area, by = -(rx - px) / area, ex = -(qy - py) / area, ey = (qx - px) / area;
    for (let y = y0; y <= y1; y++) {
      for (let x = x0; x <= x1; x++) {
        const mx = x + 0.5 - px, my = y + 0.5 - py;
        const b = mx * bx + my * by;
        const e = mx * ex + my * ey;
        const a = 1 - b - e;
        if (a < 0 || b < 0 || e < 0) continue;
        const near = a * pd + b * qd + e * rd;
        if (near <= depth[y * w + x]) continue;
        const nx = a * N[i * 3] + b * N[j * 3] + e * N[k * 3];
        const ny = a * N[i * 3 + 1] + b * N[j * 3 + 1] + e * N[k * 3 + 1];
        const nz = a * N[i * 3 + 2] + b * N[j * 3 + 2] + e * N[k * 3 + 2];
        const long = Math.sqrt(nx * nx + ny * ny + nz * nz) || 1;
        const facing = (nx * dx + nz * dz) / long;
        for (let n = 0; n < 4; n++) c[n] = a * C[i * 4 + n] + b * C[j * 4 + n] + e * C[k * 4 + n];
        const u = UV ? a * UV[i * 2] + b * UV[j * 2] + e * UV[k * 2] : 0;
        const v = UV ? a * UV[i * 2 + 1] + b * UV[j * 2 + 1] + e * UV[k * 2 + 1] : 0;
        if (!paint(c, u, v, Math.abs(facing), out)) continue;
        depth[y * w + x] = near;
        const o = ((cy + y) * width + cx + x) * 4;
        for (let n = 0; n < 3; n++) tones[o + n] = toByte(out[n]);
        tones[o + 3] = 255;
        const flip = (facing < 0 ? -127 : 127) / long; // seen from behind
        shapes[o] = nx * flip + 128.5; shapes[o + 1] = ny * flip + 128.5; shapes[o + 2] = nz * flip + 128.5;
        shapes[o + 3] = 255 * Math.max(0, Math.min(1, out[3])) + 0.5;
      }
    }
  }
  const mean = [0, 0, 0, 0];
  // What lies round it takes its mean color, or its edge would be dark from far off
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const o = ((cy + y) * width + cx + x) * 4;
    if (tones[o + 3]) { for (let n = 0; n < 3; n++) mean[n] += tones[o + n]; mean[3]++; }
  }
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const o = ((cy + y) * width + cx + x) * 4;
    if (tones[o + 3]) continue;
    for (let n = 0; n < 3; n++) tones[o + n] = mean[n] / Math.max(1, mean[3]);
    shapes[o] = Math.round(dx * 127 + 128); shapes[o + 1] = 128; shapes[o + 2] = Math.round(dz * 127 + 128); shapes[o + 3] = 128;
  }
  return mean[3] / (w * h); // how much of the picture is filled
}

/** Both pictures as textures. */
export function textures(tones, shapes, w, h) {
  return [tones, shapes].map((data, i) => {
    const t = new THREE.DataTexture(data, w, h);
    if (!i) t.colorSpace = THREE.SRGBColorSpace;
    t.minFilter = THREE.LinearMipmapLinearFilter;
    t.magFilter = THREE.LinearFilter;
    t.generateMipmaps = true;
    t.anisotropy = 4;
    t.needsUpdate = true;
    return t;
  });
}

// ---------------------------------------------------------------- trees

/** The leaves as they look from afar: a sampler (u, v, channel) of their light, averaged to size x size. */
function leavesAt(size) {
  const { data, width, height } = pixelsOf(leafMap());
  const step = width / size;
  const small = new Float32Array(size * size * 3);
  for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) {
    const o = (Math.floor(y / step) * size + Math.floor(x / step)) * 3;
    for (let n = 0; n < 3; n++) { const s = data[(y * width + x) * 4 + n] / 255; small[o + n] += (s <= 0.04045 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4) / (step * step); }
  }
  const wrap = (n) => ((n % size) + size) % size;
  return (u, v, n) => small[(wrap(Math.floor(-v * size)) * size + wrap(Math.floor(u * size))) * 3 + n]; // pictures begin at the top
}

const smooth = (a, b, x) => { const t = Math.max(0, Math.min(1, (x - a) / (b - a))); return t * t * (3 - 2 * t); };

const TREE_KINDS = Object.keys(FAR_TREES);
/** Every kind of tree from every side: rows of kinds, columns of sides. Returns { tones, shapes, frames }. */
const album = once(() => {
  const [w, h] = [CELL * FACES, CELL * TREE_KINDS.length];
  const [tones, shapes] = [new Uint8Array(w * h * 4), new Uint8Array(w * h * 4)];
  const leaf = leavesAt(64);
  const paint = (c, u, v, facing, out) => { // as foliage() does it
    const green = leaf(u, v, 1);
    const leafy = c[3] > 0.5;
    if (leafy && facing < smooth(0.36, 0.1, green) * 0.8) return false;
    for (let n = 0; n < 3; n++) out[n] = c[n] * (leafy ? 0.045 + leaf(u, v, n) * 4.3 : leaf(u, v, n) * 4.2);
    out[3] = leafy ? 0.1 + Math.min(1, green * 2) * 0.9 : 0;
    return true;
  };
  const frames = TREE_KINDS.map((kind, row) => {
    const g = FAR_TREES[kind]();
    const frame = frameOf(g);
    for (let k = 0; k < FACES; k++) takePicture(g, (k / FACES) * 2 * Math.PI, frame, [k * CELL, row * CELL, CELL, CELL], w, tones, shapes, paint);
    return frame;
  });
  const [map, bumps] = textures(tones, shapes, w, h);
  return { map, bumps, frames };
});

/** The corners of a picture and what each instance needs to turn towards the viewer. */
const TURNED = `
  vec2 toViewer = cameraPosition.xz - spot.xz;
  float away = length(toViewer);
  toViewer /= max(away, 0.001);`;

function treework() {
  const { map, bumps, frames } = album();
  const material = lambert('#ffffff', { map, alphaTest: 0.5, side: THREE.DoubleSide });
  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, sunlight, { bumps: { value: bumps }, frames: { value: frames.map(({ half, low, high }) => new THREE.Vector3(half, low, high)) } });
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', `#include <common>
        attribute vec4 spot; // where, and how large
        attribute vec3 look; // turn, tint (below 0: none), kind
        uniform vec3 frames[${frames.length}];
        varying vec2 vCell;
        varying vec3 vTint;
        varying vec2 vSpin;`)
      .replace('#include <begin_vertex>', `${TURNED}
        vec3 frame = frames[int(look.z + 0.5)];
        float angle = atan(toViewer.y, toViewer.x);
        float side = floor((angle + look.x) / ${((2 * Math.PI) / FACES).toFixed(6)} + 0.5);
        float spin = side * ${((2 * Math.PI) / FACES).toFixed(6)} - angle; // from the picture's world to this one
        vSpin = vec2(cos(spin), sin(spin));
        vCell = vec2((mod(side, ${FACES}.0) + position.x * 0.5 + 0.5) / ${FACES}.0, (look.z + position.y) / ${frames.length}.0);
        bool plain = look.y < 0.0; // see buildTrees() in world.js
        vTint = plain ? vec3(1.0) : look.y * vec3(0.94 + look.x * 0.02, 1.0, 0.95);
        float grown = spot.w * (1.0 - smoothstep(reach * 0.8, reach, away)); // rises out of the ground before the cut-off
        vec3 transformed = spot.xyz + grown * vec3(toViewer.y * position.x * frame.x, mix(frame.y, frame.z, position.y) * (plain ? 1.0 : 0.9 + look.y * 0.12), -toViewer.x * position.x * frame.x);`)
      .replace('uniform vec3 frames', 'uniform float reach;\nuniform vec3 frames');
    shader.uniforms.reach = { value: material.userData.reach };
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nuniform sampler2D bumps;\nuniform vec3 sunWay, sunTint;\nuniform float through;\nvarying vec2 vCell;\nvarying vec3 vTint;\nvarying vec2 vSpin;')
      .replace('#include <map_fragment>', 'diffuseColor *= texture2D(map, vCell);\ndiffuseColor.a += 0.16 * smoothstep(160.0, 320.0, vViewPosition.z); // thin trunks, or they would fall apart\nvec4 shape = texture2D(bumps, vCell);')
      .replace('#include <color_fragment>', 'diffuseColor.rgb *= vTint;')
      .replace('#include <normal_fragment_maps>', `
        vec3 bump = shape.xyz * 2.0 - 1.0;
        normal = normalize((viewMatrix * vec4(vSpin.x * bump.x + vSpin.y * bump.z, bump.y, vSpin.x * bump.z - vSpin.y * bump.x, 0.0)).xyz);`)
      .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
        if (through > 0.0 && shape.a > 0.05) { // see foliage()
          vec3 sun = (viewMatrix * vec4(sunWay, 0.0)).xyz;
          vec3 toEye = normalize(vViewPosition);
          float behind = max(0.0, -dot(toEye, sun));
          float thin = 1.0 - abs(dot(normal, toEye));
          float passes = 0.3 * max(0.0, 0.4 - dot(normal, sun)) + behind * behind * (0.4 + 2.4 * thin * thin);
          totalEmissiveRadiance += (diffuseColor.rgb + 0.012) * sunTint * (through * passes * (0.5 + 2.6 * (shape.a - 0.1) * 0.5556));
        }`);
  };
  return material;
}

/**
 * Trees as pictures, all in one draw. spots: { kind, x, y, z, scale, turn, tint }, in groups that come and go together; reach: m beyond which there are none. show(i, on) for every group, then update().
 */
export class Treeline {
  constructor(scene, groups, reach) {
    this.groups = groups.map((spots) => ({
      on: false, count: spots.length,
      spot: Float32Array.from(spots.flatMap((s) => [s.x, s.y, s.z, s.scale])),
      look: Float32Array.from(spots.flatMap((s) => [s.turn, s.tint ?? -1, TREE_KINDS.indexOf(s.kind)])),
    }));
    const total = this.groups.reduce((n, g) => n + g.count, 0);
    const g = new THREE.InstancedBufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute([-1, 0, 0, 1, 0, 0, 1, 1, 0, -1, 1, 0], 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute([0, 0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1], 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute([0, 0, 1, 0, 1, 1, 0, 1], 2));
    g.setIndex([0, 1, 2, 0, 2, 3]);
    this.spot = new THREE.InstancedBufferAttribute(new Float32Array(total * 4), 4).setUsage(THREE.DynamicDrawUsage);
    this.look = new THREE.InstancedBufferAttribute(new Float32Array(total * 3), 3).setUsage(THREE.DynamicDrawUsage);
    g.setAttribute('spot', this.spot);
    g.setAttribute('look', this.look);
    g.instanceCount = 0;
    const material = treework();
    material.userData.reach = reach;
    this.mesh = new THREE.Mesh(g, material);
    this.mesh.frustumCulled = false;
    this.mesh.visible = false;
    this.changed = false;
    scene.add(this.mesh);
  }

  show(i, on) {
    const group = this.groups[i];
    if (group.on === on) return;
    group.on = on;
    this.changed = true;
  }

  update() {
    if (!this.changed) return;
    this.changed = false;
    let n = 0;
    for (const { on, count, spot, look } of this.groups) {
      if (!on) continue;
      this.spot.array.set(spot, n * 4);
      this.look.array.set(look, n * 3);
      n += count;
    }
    for (const [a, size] of [[this.spot, 4], [this.look, 3]]) {
      a.clearUpdateRanges();
      a.addUpdateRange(0, n * size);
      a.needsUpdate = true;
    }
    this.mesh.geometry.instanceCount = n;
    this.mesh.visible = n > 0;
  }
}

/**
 * Trees of one kind in a place where they stand free: with all their leaves close by, with fewer corners to IMPOSTOR_FROM, and
 * as pictures beyond. spots: { x, y, z, scale, turn }. Returns sort(position), to call as the student moves.
 */
export function grove(scene, kind, spots, { close = 34, reach = 1200 } = {}) {
  const leaves = foliage();
  const [near, far] = [TREES, FAR_TREES].map((shapes) => {
    const mesh = new THREE.InstancedMesh(shapes[kind](), leaves, spots.length);
    mesh.castShadow = mesh.receiveShadow = true;
    mesh.boundingSphere = new THREE.Sphere();
    mesh.userData.moves = mesh.userData.stays = true;
    mesh.count = 0; // until it is sorted
    scene.add(mesh);
    return mesh;
  });
  const line = new Treeline(scene, spots.map((s) => [{ ...s, kind }]), reach);
  const up = new THREE.Vector3(0, 1, 0);
  const matrices = spots.map(({ x, y, z, scale, turn }) => new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), new THREE.Quaternion().setFromAxisAngle(up, turn), new THREE.Vector3(scale, scale, scale)));
  let last = null;
  return ({ x, z }) => {
    if (last && Math.hypot(x - last.x, z - last.z) < 3) return;
    last = { x, z };
    near.count = far.count = 0;
    spots.forEach((s, i) => {
      const away = Math.hypot(s.x - x, s.z - z);
      line.show(i, away >= IMPOSTOR_FROM);
      const mesh = away < close ? near : away < IMPOSTOR_FROM ? far : null;
      mesh?.setMatrixAt(mesh.count++, matrices[i]);
    });
    for (const [mesh, r] of [[near, close], [far, IMPOSTOR_FROM]]) {
      mesh.boundingSphere.set(mesh.boundingSphere.center.set(x, 0, z), r + 12);
      mesh.instanceMatrix.needsUpdate = true;
      mesh.visible = mesh.count > 0;
    }
    line.update();
  };
}
