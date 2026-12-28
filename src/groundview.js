// Draws the ground: the hills in chunks, and over them a finer strip along each road with its shoulder, ditch and slope.
// Each point's color comes from its state, its height and how steep it is there. The land itself is in terrain.js.
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { inSquares } from './batching.js';
import { DITCH, roadside, rolling, SHOULDER, smoothstep, STATES, stateWeights, STRIP, swells } from './terrain.js';

const CHUNK = 32; // squares of the grid along each side of a chunk
const ROW = 4; // m between the rows of the strip

/** Per-state ground colours: base, alternate, bare soil, road edge. */
const GROUND = {
  MS: { base: '#949463', alt: '#bba671', soil: '#a68c66', edge: '#a89a84' },
  AL: { base: '#7f8a55', alt: '#a09659', soil: '#a3603f', edge: '#a88b78' },
  TN: { base: '#7f8858', alt: '#ab9c62', soil: '#83765c', edge: '#96928a' },
  GA: { base: '#7d8f58', alt: '#a19e6a', soil: '#b06a48', edge: '#b9b4a8' },
};
const palette = Object.fromEntries(Object.entries(GROUND).map(([state, set]) => [
  state, Object.fromEntries(Object.entries(set).map(([k, v]) => [k, new THREE.Color(v)]))]));
const NEEDLES = new THREE.Color('#8b5f41'); // of the pines, on the ground of the woods
const CLAY = new THREE.Color('#9a5b42'); // red-brown, where water and mowers wore the grass off
const STRAW = new THREE.Color('#b9a067'); // dry grass on the rises
const LUSH = new THREE.Color('#75804f'); // and greener where the water gathers

const dirt = new THREE.Color();
const tone = new THREE.Color();
/**
 * Ground colour at a point, and its bare soil's in dirt. out: metres from pavement; slope: rise over run; low: 0..1, down
 * in a ditch. Returns how bare it is, 0..1.
 */
function groundColor(target, x, z, out, slope, low = 0) {
  const w = stateWeights(x, z);
  const field = rolling(x * 1.9 + 50, z * 1.9);
  const patch = smoothstep(0.05, 0.45, field); // fields and meadows
  const woods = (1 - smoothstep(0.15, 0.4, field)) * smoothstep(9, 15, out) * (1 - smoothstep(60, 110, out)); // where buildTrees() puts them
  const steep = slope * (0.3 + 0.7 * smoothstep(DITCH.to, STRIP.end, out)); // a ditch is mown, a bank is not
  let bareness = 0;
  target.setRGB(0, 0, 0);
  dirt.setRGB(0, 0, 0);
  for (const state of STATES) {
    if (!w[state]) continue;
    const p = palette[state];
    tone.copy(p.base).lerp(p.alt, patch * (state === 'MS' ? smoothstep(20, 34, out) : 0.8));
    const bare = state === 'AL'
      ? Math.max(smoothstep(0.08, 0.24, steep), 0.16 + 0.2 * smoothstep(12, 3, out)) // clay banks and ditches
      : Math.max(0.7 * smoothstep(0.12, 0.42, steep), state === 'MS' ? 0.32 : 0.2, 0.5 * smoothstep(5, 1.5, out)); // worn along the shoulder
    bareness += bare * w[state];
    for (const k of ['r', 'g', 'b']) {
      target[k] += tone[k] * w[state];
      dirt[k] += p.soil[k] * w[state];
    }
  }
  const high = swells(x, z);
  target.lerp(STRAW, 0.34 * smoothstep(0, 0.5, high)).lerp(LUSH, 0.3 * smoothstep(-0.05, -0.55, high) * smoothstep(8, 20, out));
  const cut = Math.max(low, 0.7 * smoothstep(DITCH.to + 5, DITCH.to - 1, out) * smoothstep(SHOULDER * 0.5, SHOULDER + 0.6, out)); // the ditch, and its brims
  dirt.lerp(CLAY, Math.max(0.6 * cut, 0.4 * smoothstep(0.12, 0.35, steep)));
  dirt.lerp(NEEDLES, woods * (1 - w.TN * 0.6) * 0.8);
  // Worn in some places and grown over in others
  const worn = 0.4 + 0.26 * Math.sin(x * 0.19 + z * 0.13) * Math.sin(x * 0.07 - z * 0.11 + 1);
  return Math.min(1, Math.max(bareness, cut * (worn + 0.24 * low)) + woods * 0.2);
}

/** The ground's looks at a point, for other meshes made of it: { grass, soil: [r, g, b], bare }. */
export function groundTone(x, z, out, slope) {
  const c = new THREE.Color();
  const bare = groundColor(c, x, z, out, slope);
  return { grass: [c.r, c.g, c.b], soil: [dirt.r, dirt.g, dirt.b], bare };
}

/** Takes the points of a piece of ground one by one. */
class Patch {
  constructor() { Object.assign(this, { position: [], color: [], soil: [], index: [] }); }

  add(x, y, z, bare, grass = shade, soil = dirt) {
    this.position.push(x, y, z);
    this.color.push(grass.r, grass.g, grass.b);
    this.soil.push(soil.r, soil.g, soil.b, bare);
  }

  get geometry() {
    const g = new THREE.BufferGeometry();
    for (const [name, size] of [['position', 3], ['color', 3], ['soil', 4]]) g.setAttribute(name, new THREE.Float32BufferAttribute(this[name], size));
    return g.setIndex(this.index);
  }
}
const shade = new THREE.Color();

function lay(scene, g, material) {
  const mesh = new THREE.Mesh(g, material);
  mesh.receiveShadow = true;
  scene.add(mesh);
}

/** The hills, in chunks, so that those out of sight are not drawn. */
function buildHills(scene, net, material) {
  const { minX, minZ, nx, nz, step, height, out } = net.terrain;
  for (let cj = 0; cj < nz - 1; cj += CHUNK) {
    for (let ci = 0; ci < nx - 1; ci += CHUNK) {
      const [i1, j1] = [Math.min(nx - 1, ci + CHUNK), Math.min(nz - 1, cj + CHUNK)];
      const cols = i1 - ci + 1;
      const patch = new Patch();
      const normals = []; // from the whole grid, so that no seam shows between two chunks
      for (let j = cj; j <= j1; j++) {
        for (let i = ci; i <= i1; i++) {
          const n = j * nx + i;
          const [x, z] = [minX + i * step, minZ + j * step];
          const gx = (height[n + (i < nx - 1 ? 1 : 0)] - height[n - (i ? 1 : 0)]) / (2 * step);
          const gz = (height[n + (j < nz - 1 ? nx : 0)] - height[n - (j ? nx : 0)]) / (2 * step);
          patch.add(x, height[n], z, groundColor(shade, x, z, out[n], Math.hypot(gx, gz)));
          const long = Math.hypot(gx, 1, gz);
          normals.push(-gx / long, 1 / long, -gz / long);
          if (i < i1 && j < j1) {
            const a = (j - cj) * cols + i - ci;
            patch.index.push(a, a + cols, a + 1, a + 1, a + cols, a + cols + 1);
          }
        }
      }
      lay(scene, patch.geometry.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3)), material);
    }
  }
}

/** m from the pavement, dense where the ditch bends. The first is under the pavement, the last under the hills. */
const middle = (DITCH.from + DITCH.to) / 2;
const COLUMNS = [-0.4, SHOULDER * 0.8, 1.7, 2.3, middle - 0.35, middle + 0.35, 4.1, 4.7, DITCH.to + 0.3, 8.5, STRIP.end, STRIP.buried];
const GRAVEL = 2; // this many of them

/** The ground at a point beside a road; under another road's pavement. */
function sample(net, x, z) {
  const here = roadside(net, x, z);
  if (!here) return { x, z, y: net.chunkHeight(x, z) - 0.2, out: STRIP.buried, low: 0 };
  return { x, z, y: here.y - (here.paved ? 0.3 : 0), out: here.out, low: here.low };
}

/** Sews rows of points into ground: { x, y, z, out, low, gravel }. open(row): no ground from the row before to this one; flip: they run the other way. */
function sew(rows, flip, open = () => false) {
  const patch = new Patch();
  const { index } = patch;
  const wide = rows[0].length;
  const run = (a, b) => (a && b ? Math.abs(a.y - b.y) / Math.max(0.3, Math.hypot(a.x - b.x, a.z - b.z)) : 0);
  rows.forEach((row, i) => {
    row.forEach((q, c) => {
      if (q.gravel) patch.add(q.x, q.y, q.z, 1.6, q.gravel, q.gravel);
      else patch.add(q.x, q.y, q.z, groundColor(shade, q.x, q.z, q.out, Math.max(run(row[c - 1], q), run(q, row[c + 1]), run(rows[i - 1]?.[c], q)) * (q.out ? 1 : 0), q.low));
    });
    if (i && !open(i)) for (let b = i * wide + 1; b < (i + 1) * wide; b++) {
      const a = b - wide;
      if (flip) index.push(a - 1, b - 1, a, a, b - 1, b);
      else index.push(a - 1, a, b - 1, a, b, b - 1);
    }
  });
  const g = patch.geometry;
  g.computeVertexNormals();
  return g;
}

/** Color of the gravel at the pavement's edge. */
function gravelAt(x, z) {
  const w = stateWeights(x, z);
  const c = new THREE.Color(0, 0, 0);
  for (const state of STATES) { const e = palette[state].edge; c.r += e.r * w[state]; c.g += e.g * w[state]; c.b += e.b * w[state]; }
  return c;
}

/** Gravel edge, shoulder, ditch and slope along both sides of every road. */
const buildRoadsides = (net) => net.roads.flatMap((road) => [-1, 1].map((side) => {
  const stops = net.stops.filter((o) => o.road === road && o.side === side); // where the shoulder widens into level ground
  const columns = COLUMNS.map((out) => [out, out > SHOULDER ? 1 : 0]);
  if (stops.length) columns.splice(GRAVEL, 0, ...[0, 0.3, 0.65].map((part) => [SHOULDER, part]));
  const count = Math.ceil(road.length / ROW);
  const rows = Array.from({ length: count + 1 }, (_, i) => {
    const s = (road.length * i) / count;
    const p = net.sample(road, s);
    const paved = side > 0 ? net.pavedRight(road, s) : road.paved;
    const level = stops.reduce((most, o) => Math.max(most, o.reach(s - o.s)), 0);
    return columns.map(([near, part], c) => {
      const lat = side * (paved + near + level * part);
      const [x, z] = [p.x - p.dz * lat, p.z + p.dx * lat];
      const q = c ? sample(net, x, z) : { x, y: p.h - 0.03, z, out: 0 };
      if (c < GRAVEL) q.gravel = gravelAt(x, z);
      return q;
    });
  });
  return sew(rows, side < 0, (i) => net.land?.spanAt(road, (road.length * (i - 0.5)) / count)); // nothing beside a bridge
}));

/** Gravel driveways, from the pavement to the houses. */
const buildDrives = (net) => net.land?.drives.map(({ road, s, side, long }) => {
  const ACROSS = [[-1.9, 0], [-1.5, 0.06], [-0.5, 0.05], [0.5, 0.05], [1.5, 0.06], [1.9, 0]];
  const count = Math.ceil(long / 1.5);
  return sew(ACROSS.map(([along, lift]) => Array.from({ length: count + 1 }, (_, i) => {
    const out = (long * i) / count - 0.1;
    const p = net.sample(road, s + along * (1 + 1.1 * smoothstep(4, 0, out))); // it widens towards the road
    const lat = side * (road.paved + out);
    const [x, z] = [p.x - p.dz * lat, p.z + p.dx * lat];
    return { x, y: net.getTerrainHeight(x, z) + lift - (i ? 0 : 0.03), z, out, low: 0, gravel: gravelAt(x, z) };
  })), side < 0);
}) ?? [];

/** The corners of each intersection and the ground round it, as far as no roadside covers it. */
const buildCorners = (net) => net.nodes.map(({ half, h, x, z }) => {
  const far = [0, 1, 4, 8, STRIP.end - 1, STRIP.end + 2].map((out) => half + out);
  const lines = [...far.map((v) => -v).reverse(), ...[-0.5, 0, 0.5].map((v) => v * half), ...far];
  return sew(lines.map((dz) => lines.map((dx) => {
    if (Math.max(Math.abs(dx), Math.abs(dz)) <= half) return { x: x + dx, y: h - 0.03, z: z + dz, out: 3, low: 0 };
    const q = sample(net, x + dx, z + dz);
    if (net.near(q.x, q.z, STRIP.end - 1).length) q.y -= 0.5; // out of sight under the strips of its roads
    return q;
  })), true);
});

export function buildGround(scene, net, material) {
  buildHills(scene, net, material);
  for (const part of inSquares(mergeGeometries([...buildRoadsides(net), ...buildDrives(net), ...buildCorners(net)]), 500)) lay(scene, part, material);
}
