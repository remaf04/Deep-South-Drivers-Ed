// Draws the landmarks that are part of the road: the river bridge and its water, the covered bridge, the tunnel under
// its ridge, the clay and rock cuts, and the overhead signs with interstate shields.
import * as THREE from 'three';
import { BRINK, FIELD, FOOT, VALLEY } from './landmarks.js';
import { groundTone } from './groundview.js';
import { geometry, signText, plate } from './world.js';
import { beam, box, cutout, Lettering, pole, Sight } from './kit.js';
import { glowing, night, reflective } from './nightview.js';
import { canvasTexture, lambert, random } from './surfaces.js';

const STEEL = '#8b9a9e';
const WARM = '#ffd89a';

/** A frame on a road: x along it, y up from its surface at s, z to the right. */
function onRoad(net, road, s) {
  const p = net.sample(road, s);
  return { x: p.x, y: p.h, z: p.z, yaw: -Math.atan2(p.dz, p.dx) };
}

// ---------------------------------------------------------------- water

export const tide = { value: 0 }; // s

/** Brown river water: slow ripples that the sky shows in. */
function water(color) {
  const material = new THREE.MeshStandardMaterial({ color, roughness: 0.24, metalness: 0, envMapIntensity: 0.5 });
  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, { tide, night: night.night });
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>
        uniform float tide, night;
        float chance(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
        float swell(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(chance(i), chance(i + vec2(1, 0)), f.x), mix(chance(i + vec2(0, 1)), chance(i + vec2(1, 1)), f.x), f.y); }
        vec2 ripple(vec2 p) { float h = swell(p); return vec2(swell(p + vec2(0.15, 0.0)) - h, swell(p + vec2(0.0, 0.15)) - h) / 0.15; }`)
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
        vec3 here = cameraPosition - vViewPosition * mat3(viewMatrix);
        float calm = 1.0 / (1.0 + length(vViewPosition) / 45.0);
        vec2 slope = ripple(here.xz * 0.9 + vec2(tide * 0.35, tide * 0.8)) + 0.8 * ripple(here.zx * 2.3 + vec2(tide * 0.9, -tide * 0.4)) + 0.5 * ripple(here.xz * 5.1 - tide * 1.3);
        normal = normalize((viewMatrix * vec4(normalize(vec3(slope.x * 0.17 * calm, 1.0, slope.y * 0.17 * calm)), 0.0)).xyz);
        diffuseColor.rgb *= 1.0 - 0.6 * night;`);
  };
  return material;
}

function buildWater(scene, net) {
  const { land } = net;
  const lay = (g, color, still) => {
    const mesh = new THREE.Mesh(g, water(color));
    mesh.receiveShadow = true;
    if (still) mesh.userData.still = still;
    scene.add(mesh);
  };
  for (const { id, path, half, bank, level } of land.channels) {
    const [position, index] = [[], []];
    const w = half + bank * 0.9;
    path.forEach(([x, z], i) => {
      const [a, b] = [path[Math.max(0, i - 1)], path[Math.min(path.length - 1, i + 1)]];
      const l = Math.hypot(b[0] - a[0], b[1] - a[1]);
      const [ux, uz] = [(b[0] - a[0]) / l, (b[1] - a[1]) / l];
      const on = i === 0 ? -w : i === path.length - 1 ? w : 0; // past its ends too
      for (const k of [-1, 1]) position.push(x + ux * on - uz * w * k, level, z + uz * on + ux * w * k);
      if (i) { const n = i * 2; index.push(n - 2, n - 1, n, n - 1, n + 1, n); }
    });
    const g = geometry(position, index);
    if (g.attributes.normal.getY(4) < 0) { g.index.array.reverse(); g.computeVertexNormals(); }
    const mid = path[path.length >> 1];
    lay(g, id === 'river' ? '#6a5a41' : '#5c4f36', { x: mid[0], z: mid[1], r: id === 'river' ? 420 : 100 });
  }
  lay(new THREE.CircleGeometry(135, 40).rotateX(-Math.PI / 2).translate(VALLEY.x, VALLEY.lake, VALLEY.z), '#3f5a5c', { x: VALLEY.x, z: VALLEY.z, r: 330 });
}

// ---------------------------------------------------------------- bridges

/** A steel through truss, its deck on piers, and a tow of barges on the river below. */
function trussBridge(net, { road, from, to }) {
  const mid = (from + to) / 2;
  const b = new Sight(onRoad(net, road, mid));
  const long = to - from;
  const y = (x) => net.sample(road, mid + x).h - b.y;
  const side = road.paved + 1.35; // to the middle of a truss
  const [bays, tall] = [10, 8.8];
  const bay = long / bays;
  const at = (i) => -long / 2 + i * bay;
  for (let i = 0; i < bays; i++) {
    const [x0, x1] = [at(i), at(i + 1)];
    b.add('#6f7274', beam([x0, y(x0) - 0.5, 0], [x1, y(x1) - 0.5, 0], 0.8, side * 2 + 0.3)); // the deck, under the pavement
    b.add('#b5b0a4', ...[-1, 1].map((k) => beam([x0, y(x0) + 0.02, k * (road.paved + 0.45)], [x1, y(x1) + 0.02, k * (road.paved + 0.45)], 0.24, 0.8)));
    for (const k of [-1, 1]) {
      const z = k * side;
      const [f0, f1] = [y(x0), y(x1)];
      b.add(STEEL, beam([x0, f0 - 0.4, z], [x1, f1 - 0.4, z], 0.62, 0.42));
      for (const h of [0.55, 0.95, 1.3]) b.add('#aab4b6', beam([x0, f0 + h, z - k * 0.35], [x1, f1 + h, z - k * 0.35], 0.13, 0.08)); // railing
      if (i === 0) b.add(STEEL, beam([x0, f0 - 0.3, z], [x1, f1 + tall, z], 0.5, 0.42));
      else if (i === bays - 1) b.add(STEEL, beam([x0, f0 + tall, z], [x1, f1 - 0.3, z], 0.5, 0.42));
      else {
        b.add(STEEL, beam([x0, f0 + tall, z], [x1, f1 + tall, z], 0.5, 0.42));
        b.add(STEEL, i < bays / 2 ? beam([x0, f0 + tall, z], [x1, f1, z], 0.26, 0.2) : beam([x0, f0, z], [x1, f1 + tall, z], 0.26, 0.2));
      }
      if (i > 0) b.add(STEEL, beam([x0, f0 - 0.3, z], [x0, f0 + tall, z], 0.3, 0.32));
    }
    if (i > 0) { // struts overhead
      b.add(STEEL, beam([x0, y(x0) + tall, -side], [x0, y(x0) + tall, side], 0.32));
      if (i < bays - 1) b.add(STEEL, beam([x0, y(x0) + tall, -side], [x1, y(x1) + tall, side], 0.14), beam([x0, y(x0) + tall, side], [x1, y(x1) + tall, -side], 0.14));
      for (const k of [-1, 1]) b.add(STEEL, beam([x0, y(x0) + tall - 1.9, k * side], [x0, y(x0) + tall - 0.1, k * (side - 2.1)], 0.16));
    }
  }
  for (const i of [1, bays - 1]) { // the portal at each end
    const [x, f] = [at(i), y(at(i))];
    b.add(STEEL, beam([x, f + tall - 1.5, -side], [x, f + tall - 1.5, side], 0.24));
    for (let k = 0; k < 6; k++) { const z = -side + (k * side) / 3; b.add(STEEL, beam([x, f + tall - (k % 2 ? 0 : 1.5), z], [x, f + tall - (k % 2 ? 1.5 : 0), z + side / 3], 0.12)); }
  }
  for (const x of [-long / 2 + 1.1, long / 2 - 1.1]) b.wall('stone', '#a39a88', box(4.6, 5, side * 2 + 5, x + Math.sign(x) * 1.2, y(x) - 3.3, 0)); // abutments
  for (const x of [-21, 21]) {
    b.wall('stone', '#a8a090', box(2.6, 12, side * 2 + 2.4, x, y(x) - 6.9, 0), box(3.6, 2.4, side * 2 + 5, x, -5.9, 0));
    b.add('#8f8878', ...[-1, 1].map((k) => new THREE.CylinderGeometry(1.3, 1.3, 12, 12).translate(x, y(x) - 6.9, k * (side + 1.2))));
  }
  // Bulbs along the top, lit at night
  for (let i = 1; i < bays * 2 - 1; i++) {
    const x = -long / 2 + (i * bay) / 2;
    if (i === 1) continue;
    for (const k of [-1, 1]) {
      b.glow('#fff0cf', 1, new THREE.IcosahedronGeometry(0.13, 0).translate(x, y(x) + tall + 0.38, k * side));
      b.lamp(x, y(x) + tall + 0.38, k * side, WARM, 0.95, 0.75);
    }
  }
  for (let x = -long / 2 + 2; x < long / 2; x += 4) for (const k of [-1, 1]) b.solid(x, k * (road.paved + 0.98), 2, 0.12, 'the bridge railing', 1.4);

  // A towboat pushing six barges of gravel downstream
  const c = new Sight({ x: 1384, y: -1.5, z: 0, yaw: 0.06 });
  for (const [i, x] of [-5.6, 5.6].entries()) {
    for (let j = 0; j < 3; j++) {
      const z = 30 + j * 24;
      c.add(j % 2 === i ? '#6d4a38' : '#5b4c44', box(10.8, 2.6, 23.2, x, 0.5, z));
      c.add('#7d6a58', box(9, 0.5, 21, x, 2, z));
      for (const d of [-6, 0, 6]) c.add('#b09a78', new THREE.ConeGeometry(4.1, 1.9, 9).translate(x, 3.1, z + d));
    }
  }
  c.add('#e9e6dc', box(8.6, 2.6, 17, 0, 1, 103), box(7, 2.5, 12, 0, 3.5, 103), box(5.6, 2.4, 8, 0, 5.9, 101), box(3.8, 2.4, 3.8, 0, 8.3, 99));
  c.add('#22303a', box(3.9, 1, 3.9, 0, 8.7, 99), box(7.05, 0.7, 10, 0, 3.8, 103), box(5.65, 0.7, 6.4, 0, 6.2, 101)).add('#a3302a', box(8.7, 0.4, 17.1, 0, 1.9, 103), pole(0.5, 0.5, 3, -1.8, 7, 105), pole(0.5, 0.5, 3, 1.8, 7, 105));
  c.lamp(0, 10.2, 99, '#fff1d0', 1.6); c.lamp(-4.3, 4, 96, '#ff3b2a', 1); c.lamp(4.3, 4, 96, '#38e070', 1);
  return [b, c];
}

/** Barn red, with a tin roof and daylight through its lattice. */
function coveredBridge(net, { road, from, to }, sheet) {
  const mid = (from + to) / 2;
  const b = new Sight(onRoad(net, road, mid));
  const [half, z, tall] = [(to - from) / 2, road.paved + 1, 5.3];
  const y = (x) => net.sample(road, mid + x).h - b.y;
  const red = '#8d3526';
  const low = Math.min(y(-half), y(half)) - 0.2;
  b.add('#5f4a38', ...[0, 1, 2, 3].map((i) => { const [x0, x1] = [-half + (i * half) / 2, -half + ((i + 1) * half) / 2]; return beam([x0, y(x0) - 0.42, 0], [x1, y(x1) - 0.42, 0], 0.7, z * 2 + 0.6); }));
  for (const k of [-1, 1]) {
    b.wall('planks', red, box(half * 2, 3.35 - low, 0.14, 0, (3.35 + low) / 2, k * (z + 0.1)), box(half * 2, 0.75, 0.14, 0, tall - 0.3, k * (z + 0.1)));
    const n = 8;
    for (let i = 0; i <= n; i++) {
      const x = -half + 0.25 + (i * (half * 2 - 0.5)) / n;
      b.add('#6b5038', box(0.26, tall, 0.26, x, tall / 2, k * (z - 0.1)));
      if (i < n) b.add('#6b5038', beam([x, i % 2 ? 0.3 : tall - 0.3, k * (z - 0.08)], [x + (half * 2 - 0.5) / n, i % 2 ? tall - 0.3 : 0.3, k * (z - 0.08)], 0.2, 0.12));
    }
  }
  // The roof, and rafters under it
  const eave = z + 0.75;
  const rise = 3.1;
  for (const k of [-1, 1]) {
    b.add('#7f8a8c', beam([-half - 0.9, tall + rise / 2 + 0.12, (k * eave) / 2], [half + 0.9, tall + rise / 2 + 0.12, (k * eave) / 2], 0.1, Math.hypot(eave, rise) + 0.1)
      .translate(0, -tall - rise / 2 - 0.12, (-k * eave) / 2).rotateX(k * Math.atan2(rise, eave)).translate(0, tall + rise / 2 + 0.12, (k * eave) / 2));
  }
  for (let x = -half + 0.4; x <= half; x += 3.4) b.add('#6b5038', box(0.2, 0.26, z * 2, x, tall, 0), beam([x, tall, -z], [x, tall + rise, 0], 0.16), beam([x, tall, z], [x, tall + rise, 0], 0.16));
  for (const k of [-1, 1]) { // the ends: a gable over a wide opening
    const x = k * (half + 0.55);
    const face = cutout([[-z - 0.35, low], [-z - 0.35, tall], [0, tall + rise], [z + 0.35, tall], [z + 0.35, low]], 0.16,
      [[[-road.paved - 0.7, low + 0.01], [road.paved + 0.7, low + 0.01], [road.paved + 0.7, 3.9], [road.paved - 0.5, 4.9], [-road.paved + 0.5, 4.9], [-road.paved - 0.7, 3.9]]]);
    b.wall('planks', red, face.rotateY(Math.PI / 2).translate(x - 0.08, 0, 0));
    b.add('#efe6d2', ...[-1, 1].map((q) => beam([x + k * 0.05, tall - 0.12, q * (z + 0.65)], [x + k * 0.05, tall + rise - 0.06, 0], 0.26, 0.3)), box(0.26, 0.24, road.paved * 2 - 0.8, x, 5, 0));
    b.letter(sheet, sheet.plate('creek', 5.2, 0.98, x + k * 0.16, 5.85, 0, 0.35, k * (Math.PI / 2)));
    b.wall('stone', '#9c8f7c', box(2.2, 4.4, z * 2 + 1.6, k * (half + 0.3), low - 2.35, 0));
  }
  for (const x of [-half * 0.55, 0, half * 0.55]) {
    b.glow('#ffe0a0', 1, new THREE.IcosahedronGeometry(0.14, 0).translate(x, tall - 0.35, 0));
    b.lamp(x, tall - 0.35, 0, '#ffcf8a', 0.9, 0.7);
    b.pool(x, y(x) + 0.05, 0, 5);
  }
  for (let x = -half + 1; x < half; x += 2) for (const k of [-1, 1]) b.solid(x, k * z, 1, 0.12, 'the covered bridge', 5);
  return [b];
}

// ---------------------------------------------------------------- the tunnel

/** Inside of one bore: [m right of the middle of the road, m up]. */
const BORE = [[2.35, -0.1], [2.35, 3.9], [3.5, 5.3], [5.8, 6.25], [10.6, 6.25], [12.9, 5.3], [14.05, 3.9], [14.05, 0.24], [13.1, 0.24], [13.1, -0.1]];

function buildTunnel(scene, net, material, sheet, trees) {
  const { land } = net;
  const { road, from, to } = land.tunnel;
  const sights = [];
  const cut = { ...land.cuts.find((c) => c.ridge) };

  // The bores: tiles that take their light from the lamps, day and night
  const [position, color, index] = [[], [], []];
  const tone = new THREE.Color();
  const rows = Math.round((to - from) / 2.5);
  const lampGap = 7.5;
  for (const k of [-1, 1]) {
    const start = position.length / 3;
    const cols = (BORE.length - 1) * 2;
    for (let i = 0; i <= rows; i++) {
      const s = from + ((to - from) * i) / rows;
      const p = net.sample(road, s);
      const bright = 0.8 + 0.16 * Math.cos((2 * Math.PI * (s - from - lampGap / 2)) / lampGap);
      for (let c = 0; c < BORE.length - 1; c++) {
        for (const [lat, y] of [BORE[c], BORE[c + 1]]) {
          position.push(p.x - p.dz * lat * k, p.h + y, p.z + p.dx * lat * k);
          tone.set(c === 0 || c === 6 ? '#cfc6ad' : c > 6 ? '#8c8577' : c === 1 || c === 5 ? '#9c9482' : '#6e675a').multiplyScalar(bright * (y > 5.5 ? 1.05 : y < 0.5 ? 0.6 : 0.92));
          color.push(tone.r, tone.g, tone.b);
        }
        if (i) { const n = start + i * cols + c * 2; index.push(n, n + 1, n - cols, n + 1, n - cols + 1, n - cols); }
      }
    }
  }
  const middle = net.sample(road, (from + to) / 2);
  const still = { x: middle.x, z: middle.z, r: 60 };
  const bores = new THREE.Mesh(geometry(position, index, { color: [color, 3] }), new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.DoubleSide }));
  bores.castShadow = true; // no sun comes through
  bores.userData.still = still;
  scene.add(bores);

  for (const [s, k] of [[from, -1], [to, 1]]) { // the way in and the way out
    const b = new Sight(onRoad(net, road, s));
    const front = 0.6;
    const wide = 24.6;
    const holes = [-1, 1].map((q) => BORE.slice(0, 8).map(([lat, y]) => [lat * q, Math.min(y, 6.2) + (y < 0 ? -0.8 : 0)]).map(([lat, y]) => [lat, y === 0.24 ? -0.9 : y]));
    const stone = cutout([[-wide, -1], [-wide, 10.4], [-15.4, 11.6], [-15.4, 12.2], [15.4, 12.2], [15.4, 11.6], [wide, 10.4], [wide, -1]], front * 2, holes).rotateY(-Math.PI / 2).translate(front, 0, 0);
    b.wall('stone', '#958a78', stone);
    b.add('#b9ae9a', box(1.7, 0.5, 31.6, 0, 12.3, 0), ...[-1, 1].map((q) => box(1.8, 13, 1.7, 0, 5.9, q * 15.4)), box(1.7, 7, 3.4, 0, 2.9, 0));
    for (const q of [-1, 1]) { // the ring of stones round each bore
      const ring = BORE.slice(1, 7);
      for (let i = 1; i < ring.length; i++) b.add('#c4baa6', beam([k * 0.62, ring[i - 1][1], ring[i - 1][0] * q], [k * 0.62, ring[i][1], ring[i][0] * q], 0.55, 0.3));
    }
    b.letter(sheet, sheet.plate('tunnel', 13, 1.62, k * 0.92, 9.4, 0, 0.8, k * (Math.PI / 2)));
    for (const z of [-15.4, 15.4, 0]) {
      b.glow('#ffe7b8', 1, box(0.35, 0.7, 0.35, k * 1.05, z ? 7.4 : 5.6, z));
      b.lamp(k * 1.2, z ? 7.4 : 5.6, z, WARM, 1.6, 0.9);
    }
    b.pool(k * 6, 0.07, 8, 9); b.pool(k * 6, 0.07, -8, 9);
    for (const q of [-1, 1]) for (let z = 15.2; z < wide; z += 3) b.solid(0, q * z, 0.6, 1.5, 'the tunnel wall', 10);
    b.solid(0, 0, 0.7, 1.6, 'the tunnel wall', 7);
    b.reach = 60;
    sights.push(b);
  }

  // Lamplight on the pavement, by day too
  const [floor, tiles] = [[], []];
  for (let i = 0; i <= rows; i++) {
    const p = net.sample(road, from + ((to - from) * i) / rows);
    for (const lat of [-13.1, -2.4, 2.4, 13.1]) floor.push(p.x - p.dz * lat, p.h + 0.03, p.z + p.dx * lat);
    if (i) for (const c of [0, 2]) { const n = i * 4 + c; tiles.push(n - 4, n - 3, n, n - 3, n + 1, n); }
  }
  const light = new THREE.Mesh(geometry(floor, tiles), new THREE.MeshBasicMaterial({ color: '#e0a860', transparent: true, opacity: 0.17, depthWrite: false, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4 }));
  light.userData.still = still;
  scene.add(light);

  // Lamps, and the walls as a car feels them
  const lamps = new Sight(onRoad(net, road, (from + to) / 2));
  for (let s = from + lampGap / 2; s < to; s += lampGap) {
    const p = net.sample(road, s);
    const turn = -Math.atan2(p.dz, p.dx) - lamps.yaw;
    for (const lat of [-8.2, 8.2]) {
      const [wx, wz] = [p.x - p.dz * lat - lamps.x, p.z + p.dx * lat - lamps.z];
      const [x, z] = [wx * lamps.c - wz * lamps.s, wx * lamps.s + wz * lamps.c];
      lamps.lit ??= [];
      lamps.lit.push(new THREE.BoxGeometry(2.6, 0.1, 0.5).rotateY(turn).translate(x, p.h - lamps.y + 6.18, z));
      lamps.lamp(x, p.h - lamps.y + 6.05, z, '#ffe3ad', 1.5, 0.7);
      lamps.pool(x, p.h - lamps.y + 0.06, z, 6.5);
    }
  }
  const strip = new THREE.Mesh(merge(lamps.lit), glowing(new THREE.MeshBasicMaterial({ color: '#ffefcc', toneMapped: false })));
  strip.position.set(lamps.x, lamps.y, lamps.z);
  strip.rotation.y = lamps.yaw;
  strip.userData.still = still;
  scene.add(strip);
  for (let s = from + 1.5; s < to; s += 3) {
    const p = net.sample(road, s);
    for (const lat of [-14.1, -1.9, 1.9, 14.1]) lamps.solids.push({ x: p.x - p.dz * lat, z: p.z + p.dx * lat, hx: 1.6, hz: 0.2, yaw: -Math.atan2(p.dz, p.dx), height: 5, what: 'the tunnel wall' });
  }
  sights.push(lamps);

  // The ridge over it
  const lats = [-41, -36, -31, -26, -20, -13, -6, 0, 6, 13, 20, 26, 31, 36, 41];
  const [at, tones, soil, faces] = [[], [], [], []];
  const n = Math.round((to - from) / 6);
  for (let i = 0; i <= n; i++) {
    const s = from + ((to - from) * i) / n;
    const p = net.sample(road, s);
    for (const [c, lat] of lats.entries()) {
      const [x, z] = [p.x - p.dz * lat, p.z + p.dx * lat];
      const terrain = net.getTerrainHeight(x, z);
      const y = c === 0 || c === lats.length - 1 ? terrain - 0.5 : Math.max(terrain + 0.15, p.h + land.rise(cut, s) + 0.5 * Math.sin(s * 0.3 + lat * 0.2) * (i && i < n ? 1 : 0));
      at.push(x, y, z);
      const g = groundTone(x, z, 30, 0.2);
      tones.push(...g.grass); soil.push(...g.soil, g.bare);
      if (i && c) { const q = i * lats.length + c; const r = q - lats.length; faces.push(r - 1, r, q - 1, r, q, q - 1); }
      if (i > 0 && i < n && Math.abs(lat) < 40 && (i * 7 + c * 5) % 3 < 2) trees.push({ aloft: true, kind: ['hickory', 'cedar', 'bush', 'oak'][(i * 3 + c) % 4], x: x + Math.sin(i * 5 + c) * 2, z: z + Math.cos(c * 7 + i) * 2, y: y - 0.3, scale: 0.6 + ((i * 5 + c * 3) % 5) * 0.08, turn: i + c, tint: 0.9 + ((i + c) % 4) * 0.08 });
    }
  }
  const g = geometry(at, faces, { color: [tones, 3], soil: [soil, 4] });
  if (g.attributes.normal.getY(20) < 0) { g.index.array.reverse(); g.computeVertexNormals(); }
  const cap = new THREE.Mesh(g, material);
  cap.castShadow = cap.receiveShadow = true;
  scene.add(cap);
  return sights;
}

function merge(list) {
  const [position, normal] = [[], []];
  for (const g of list) { const f = g.toNonIndexed(); position.push(...f.attributes.position.array); normal.push(...f.attributes.normal.array); }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(position, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(normal, 3));
  return g;
}

// ---------------------------------------------------------------- cuts

/** Bare banks right beside the road: red clay with gullies, or layers of rock. */
function buildCuts(scene, net, material, solids) {
  const { land } = net;
  const COLS = [[FOOT, -0.05], [10.7, 0.34], [11.3, 0.62], [11.9, 0.85], [BRINK, 0.97], [14.6, 1], [18, 1], [22, 1], [27, 1]];
  for (const cut of land.cuts) {
    const rnd = random(Math.round(cut.from) + (cut.side > 0 ? 1 : 0));
    const { road, side, from, to, kind, ridge } = cut;
    for (const [s0, s1] of ridge ? [[from, land.tunnel.from], [land.tunnel.to, to]] : [[from, to]]) {
      const [at, tones, soil] = [[], [], []];
      const rows = Math.round((s1 - s0) / 2.2);
      const grid = [];
      for (let i = 0; i <= rows; i++) {
        const s = s0 + ((s1 - s0) * i) / rows;
        const p = net.sample(road, s);
        const rise = land.rise(cut, s);
        const gully = kind === 'clay' ? 0.45 * Math.sin(s * 1.9) * Math.sin(s * 0.53 + 1) : 0;
        grid.push(COLS.map(([out, share], c) => {
          const rough = c && c < 5 ? (kind === 'rock' ? (rnd() - 0.5) * 1.1 : (rnd() - 0.5) * 0.35 + gully) : 0;
          const lat = side * ((side > 0 ? net.pavedRight(road, s) : road.paved) + out + rough);
          const [x, z] = [p.x - p.dz * lat, p.z + p.dx * lat];
          const terrain = net.getTerrainHeight(x, z);
          const up = share * rise + (c && c < 4 && kind === 'rock' ? (rnd() - 0.5) * rise * 0.07 : 0);
          const y = c === COLS.length - 1 ? terrain - 0.4 : rise < 0.35 ? terrain - 0.3 : c ? Math.max(p.h + up, terrain + 0.1) : p.h - 1.2;
          return { x, y, z, up: y - p.h, c, s };
        }));
        if (rise > 1.2 && i % 1 === 0) { const lat = side * ((side > 0 ? net.pavedRight(road, s) : road.paved) + FOOT + 0.5); solids.push({ x: p.x - p.dz * lat, z: p.z + p.dx * lat, hx: 1.15, hz: 0.35, yaw: -Math.atan2(p.dz, p.dx), height: rise, what: kind === 'rock' ? 'a rock wall' : 'a clay bank' }); }
      }
      const tone = new THREE.Color();
      const corner = (q) => {
        at.push(q.x, q.y, q.z);
        const g = groundTone(q.x, q.z, 22, 0.1);
        const bare = q.c < 5;
        if (kind === 'rock') { const layer = Math.sin(q.up * 2.6 + Math.sin(q.s * 0.06) * 1.6); tone.set(layer > 0.35 ? '#a39a86' : layer > -0.4 ? '#857a68' : '#645b4e'); } else tone.set(['#a34a2a', '#b45a34', '#95401f'][Math.abs(Math.floor(q.up * 0.8 + Math.sin(q.s * 0.2))) % 3]);
        tones.push(...g.grass);
        soil.push(...(bare ? [tone.r, tone.g, tone.b, 1.5] : [...g.soil, q.c === 5 ? 0.45 : g.bare]));
      };
      for (let i = 1; i <= rows; i++) {
        for (let c = 1; c < COLS.length; c++) {
          const [a, b, d, e] = [grid[i - 1][c - 1], grid[i - 1][c], grid[i][c - 1], grid[i][c]];
          for (const q of side > 0 ? [a, b, d, b, e, d] : [a, d, b, b, d, e]) corner(q);
        }
      }
      const g = new THREE.BufferGeometry();
      for (const [name, data, size] of [['position', at, 3], ['color', tones, 3], ['soil', soil, 4]]) g.setAttribute(name, new THREE.Float32BufferAttribute(data, size));
      g.computeVertexNormals(); // every facet for itself
      const mesh = new THREE.Mesh(g, material);
      mesh.castShadow = mesh.receiveShadow = true;
      scene.add(mesh);
    }
  }
}

// ---------------------------------------------------------------- cotton

/** Long rows of cotton that run away from the road, ready to be picked. */
function buildCotton(scene, net) {
  const map = canvasTexture(512, 128, (ctx, w, h) => {
    const rnd = random(11);
    ctx.clearRect(0, 0, w, h);
    for (let i = 0; i < 230; i++) {
      const x = rnd() * w;
      ctx.strokeStyle = ['#5a4327', '#6d5a30', '#4c4a26'][i % 3]; ctx.lineWidth = 2 + rnd() * 2;
      ctx.beginPath(); ctx.moveTo(x, h); ctx.quadraticCurveTo(x + (rnd() - 0.5) * 20, h * 0.6, x + (rnd() - 0.5) * 34, h * (0.1 + rnd() * 0.35)); ctx.stroke();
    }
    for (let i = 0; i < 260; i++) { ctx.fillStyle = ['#5f6a35', '#77713a', '#6b5a30', '#4d5a2d'][i % 4]; ctx.beginPath(); ctx.ellipse(rnd() * w, h * (0.25 + rnd() * 0.7), 5 + rnd() * 6, 4 + rnd() * 4, rnd() * 3, 0, 7); ctx.fill(); }
    for (let i = 0; i < 330; i++) {
      const [x, y, r] = [rnd() * w, h * (0.08 + rnd() ** 1.3 * 0.75), 4 + rnd() * 5];
      ctx.fillStyle = '#d6cfc0'; ctx.beginPath(); ctx.arc(x + 1, y + 2, r, 0, 7); ctx.fill();
      ctx.fillStyle = '#f7f4ec'; ctx.beginPath(); ctx.arc(x, y, r, 0, 7); ctx.arc(x + r * 0.7, y + 1, r * 0.7, 0, 7); ctx.fill();
    }
  });
  map.wrapS = THREE.RepeatWrapping;
  const plants = lambert('#ffffff', { map, alphaTest: 0.4, side: THREE.DoubleSide });
  plants.onBeforeCompile = (shader) => { shader.fragmentShader = shader.fragmentShader.replace('#include <normal_fragment_begin>', '#include <normal_fragment_begin>\nnormal = normalize(vNormal); // the same light from both sides'); };
  const earth = lambert('#ffffff', { map: canvasTexture(256, 256, (ctx, w, h) => {
    const rnd = random(12);
    ctx.fillStyle = '#a08a68'; ctx.fillRect(0, 0, w, h);
    for (let k = 0; k < 4; k++) { ctx.fillStyle = 'rgba(80,66,42,0.55)'; ctx.fillRect(k * 64 + 18, 0, 26, h); }
    for (let i = 0; i < 900; i++) { ctx.fillStyle = i % 3 ? 'rgba(60,48,30,0.25)' : 'rgba(244,240,228,0.75)'; ctx.fillRect(rnd() * w, rnd() * h, 2 + rnd() * 3, 2 + rnd() * 3); }
  }) });
  earth.map.wrapS = earth.map.wrapT = THREE.RepeatWrapping;
  const [near, far, gap, piece] = [FIELD.near, FIELD.far, 1.8, 162];
  for (const { road, side, from, to } of net.land.fields) {
    for (let s0 = from; s0 < to; s0 += piece) {
      const s1 = Math.min(to, s0 + piece);
      const [position, uv, normal, index] = [[], [], [], []];
      const spot = (s, out) => { const p = net.sample(road, s); const lat = side * (road.paved + out); const [x, z] = [p.x - p.dz * lat, p.z + p.dx * lat]; return { x, z, y: net.getTerrainHeight(x, z), p }; };
      for (let s = s0; s < s1; s += gap) {
        const lean = 0.16 * Math.sin(s * 5);
        for (let k = 0; k <= 8; k++) {
          const q = spot(s, near + ((far - near) * k) / 8);
          const n = position.length / 3;
          position.push(q.x, q.y - 0.05, q.z, q.x + q.p.dx * lean, q.y + 1.12, q.z + q.p.dz * lean);
          uv.push(k * 2.25 + s, 0, k * 2.25 + s, 1);
          normal.push(0, 1, 0, 0, 1, 0);
          if (k) index.push(n - 2, n, n - 1, n - 1, n, n + 1);
        }
      }
      const mid = spot((s0 + s1) / 2, (near + far) / 2);
      const still = { x: mid.x, z: mid.z, r: 90 };
      const lay = (material, position_, uv_, normal_, index_) => {
        const g = new THREE.BufferGeometry();
        for (const [name, data, size] of [['position', position_, 3], ['uv', uv_, 2], ['normal', normal_, 3]]) g.setAttribute(name, new THREE.Float32BufferAttribute(data, size));
        g.setIndex(index_);
        const mesh = new THREE.Mesh(g, material);
        mesh.receiveShadow = true;
        mesh.userData.still = still;
        scene.add(mesh);
      };
      lay(plants, position, uv, normal, index);
      const [sp, su, sn, si] = [[], [], [], []];
      const [rows, cols] = [Math.ceil((s1 - s0) / 8), 9];
      for (let i = 0; i <= rows; i++) for (let k = 0; k <= cols; k++) {
        const s = s0 + ((s1 - s0) * i) / rows;
        const out = near - 1 + ((far - near + 2) * k) / cols;
        const q = spot(s, out);
        sp.push(q.x, q.y + 0.09, q.z); su.push(s / (gap * 4), out / 7.2); sn.push(0, 1, 0);
        if (i && k) { const b = i * (cols + 1) + k; const a = b - cols - 1; if (side > 0) si.push(a - 1, a, b - 1, a, b, b - 1); else si.push(a - 1, b - 1, a, a, b - 1, b); }
      }
      lay(earth, sp, su, sn, si);
    }
  }
}

// ---------------------------------------------------------------- overhead signs

const GREEN = '#0b5a3c';
export function shield(ctx, x, y, r, number) {
  const outline = (k) => {
    ctx.beginPath();
    ctx.moveTo(x, y - r * k * 0.88);
    ctx.quadraticCurveTo(x + r * k * 0.5, y - r * k * 0.78, x + r * k * 0.68, y - r * k);
    ctx.quadraticCurveTo(x + r * k * 1.25, y - r * k * 0.2, x + r * k * 0.8, y + r * k * 0.45);
    ctx.quadraticCurveTo(x + r * k * 0.5, y + r * k * 0.85, x, y + r * k * 1.08);
    ctx.quadraticCurveTo(x - r * k * 0.5, y + r * k * 0.85, x - r * k * 0.8, y + r * k * 0.45);
    ctx.quadraticCurveTo(x - r * k * 1.25, y - r * k * 0.2, x - r * k * 0.68, y - r * k);
    ctx.quadraticCurveTo(x - r * k * 0.5, y - r * k * 0.78, x, y - r * k * 0.88);
  };
  ctx.fillStyle = '#fff'; outline(1.08); ctx.fill();
  ctx.save(); outline(0.96); ctx.clip();
  ctx.fillStyle = '#1d428a'; ctx.fillRect(x - r * 1.3, y - r * 1.2, r * 2.6, r * 2.6);
  ctx.fillStyle = '#b3202c'; ctx.fillRect(x - r * 1.3, y - r * 1.2, r * 2.6, r * 0.72);
  ctx.fillStyle = '#fff'; ctx.fillRect(x - r * 1.3, y - r * 0.5, r * 2.6, r * 0.07);
  ctx.restore();
  ctx.fillStyle = '#fff';
  signText(ctx, 'INTERSTATE', x, y - r * 0.68, r * 0.24, r * 1.2);
  signText(ctx, number, x, y + r * 0.2, r * 0.95, r * 1.35);
}

function buildOverhead(scene, net, solids, list) {
  const panels = list.flatMap(([, , , p]) => p);
  const [cols, W, H] = [4, 512, 320];
  const rows = Math.ceil(panels.length / cols);
  const map = canvasTexture(cols * W, rows * H, (ctx) => panels.forEach(([number, way, city, what], i) => {
    ctx.save();
    ctx.translate((i % cols) * W, Math.floor(i / cols) * H);
    plate(ctx, W, H, GREEN, '#fff', 0.04);
    shield(ctx, 108, 100, 66, number);
    ctx.fillStyle = '#fff';
    signText(ctx, way, 336, 100, 78, 280);
    signText(ctx, city, W / 2, 200, 74, 460);
    signText(ctx, what, W / 2, 272, what.length < 2 ? 84 : 56, 420);
    ctx.restore();
  }));
  const material = reflective(lambert('#ffffff', { map, emissive: '#ffffff', emissiveMap: map, emissiveIntensity: 0.12 }));
  let i = 0;
  for (const [id, s, dir, mine] of list) {
    const road = net.road[id];
    const p = net.sample(road, s);
    const edge = (dir > 0 ? net.pavedRight(road, s) : road.paved) + 2.4;
    const lat = dir * edge;
    const b = new Sight({ x: p.x - p.dz * lat, y: p.h, z: p.z + p.dx * lat, yaw: Math.atan2(-p.dx * dir, -p.dz * dir) });
    const two = road.lanes > 1;
    const [w, h] = two ? [5.6, 3.5] : [4.5, 2.8];
    const middle = two ? road.med + 3.7 : 1.9;
    const xs = mine.map((_, k) => middle - edge + (k - (mine.length - 1) / 2) * (w + 0.25));
    const reach = -xs[0] + w / 2;
    const y = 5.6 + h / 2;
    b.add('#8f979b', pole(0.27, 0.2, y + 1.6, 0, -0.6), pole(0.45, 0.45, 0.5, 0, -0.2));
    for (const dy of [-0.75, 0.75]) b.add('#8f979b', beam([0, y + dy, 0], [-reach, y + dy, 0], 0.17));
    for (let k = 0; k < 8; k++) b.add('#8f979b', beam([(-k * reach) / 8, y + (k % 2 ? 0.75 : -0.75), 0], [(-(k + 1) * reach) / 8, y + (k % 2 ? -0.75 : 0.75), 0], 0.09));
    const faces = [];
    for (const x of xs) {
      const g = new THREE.PlaneGeometry(w, h).translate(x, y, 0.3);
      const { uv } = g.attributes;
      const [cx, cy] = [i % cols, Math.floor(i / cols)];
      for (let k = 0; k < uv.count; k++) uv.setXY(k, (cx + uv.getX(k)) / cols, 1 - (cy + 1 - uv.getY(k)) / rows);
      faces.push(g);
      b.add('#9aa0a3', new THREE.PlaneGeometry(w, h).rotateY(Math.PI).translate(x, y, 0.28), box(0.1, h * 0.9, 0.2, x - w * 0.3, y, 0.17), box(0.1, h * 0.9, 0.2, x + w * 0.3, y, 0.17));
      i++;
    }
    b.solid(0, 0, 0.3, 0.3, 'a sign', 8);
    for (const g of faces) b.put(material, g.toNonIndexed());
    b.finish(scene, 12);
    solids.push(...b.solids);
  }
}

/** Everything above. earth: the ground's material; trees: list to which those on the ridge are added. Returns what glows. */
export function buildLandmarks(scene, net, solids, earth, overhead, trees) {
  const sheet = new Lettering({
    creek: [512, 96, (ctx, w, h) => { ctx.fillStyle = '#efe6d2'; ctx.fillRect(0, 0, w, h); ctx.fillStyle = '#4a2b1e'; signText(ctx, 'RED CLAY CREEK · 1889', w / 2, h * 0.53, h * 0.56, w * 0.92); }],
    tunnel: [1024, 128, (ctx, w, h) => { ctx.fillStyle = '#6d6455'; ctx.fillRect(0, 0, w, h); ctx.strokeStyle = '#d9cfb8'; ctx.lineWidth = 6; ctx.strokeRect(9, 9, w - 18, h - 18); ctx.fillStyle = '#efe6cf'; signText(ctx, 'SMOKY GAP TUNNEL', w / 2, h * 0.54, h * 0.62, w * 0.9); }],
  }, 1024);
  buildWater(scene, net);
  const { spans } = net.land;
  const sights = [...trussBridge(net, spans.find((o) => o.kind === 'truss')), ...coveredBridge(net, spans.find((o) => o.kind === 'covered'), sheet), ...buildTunnel(scene, net, earth, sheet, trees)];
  buildCuts(scene, net, earth, solids);
  buildCotton(scene, net);
  buildOverhead(scene, net, solids, overhead);
  for (const b of sights) { b.finish(scene, b.reach ?? 80); solids.push(...b.solids); }
  return sights;
}
