// Atlanta: the skyline over the trees, and the last quarter mile of interstate before it, which already feels like the city:
// an overpass, a concrete barrier with tall lights on it, a sound wall and a message board.
import * as THREE from 'three';
import { CITY, DECK_FLOOR } from './cityplan.js';
import { hazy } from './horizon.js';
import { box, pole, tint } from './kit.js';
import { Mold } from './mold.js';
import { lightPools, whenNight } from './nightview.js';
import { SHOP_H } from './storefronts.js';
import { canvasTexture, lambert, random } from './surfaces.js';

/** m, and colors in hex. The towers are given from their own middle: east, north. */
export const ATLANTA = {
  at: { x: 4220, z: -540 }, // the middle of the streets one can drive in, see cityplan.js
  south: 430, // m from there to the middle of the towers
  seen: 1900, // m
  nearest: 700, // m at which it is drawn when it is farther away than that, and as much smaller
  /** [east, north, width, depth, height, top, glass 0..1, color]. Midtown is the left half as seen from Peach Parkway. */
  towers: [
    [40, 0, 47, 47, 238, 'lattice', 0.35, '#8a6a5c'], [-62, 6, 42, 42, 212, 'round', 0.85, '#66788a'], [-128, -14, 46, 40, 224, 'steps', 0.45, '#8f8c88'],
    [-22, -36, 40, 36, 202, 'twins', 0.3, '#a99c8e'], [-176, 24, 52, 32, 184, 'slab', 0.1, '#a3705f'], [-104, 50, 38, 38, 132, 'flat', 0.7, '#2f3438'],
    [172, -8, 42, 42, 206, 'pyramid', 0.25, '#b59a8b'], [232, 22, 36, 34, 176, 'fan', 0.55, '#8d99a3'], [292, -4, 40, 34, 168, 'fins', 0.95, '#7fa0b4'],
    [128, 34, 36, 34, 148, 'crown', 0.9, '#6d8ba0'], [336, 26, 34, 32, 126, 'flat', 0.95, '#86a6b6'], [-236, 2, 44, 36, 118, 'crown', 0.8, '#7391a5'],
  ],
  fill: 58, // more towers, lower and lower away from the two middles
  brick: { count: 60, high: [9, 24], tones: ['#8a5240', '#9c6650', '#75473a', '#a88a72', '#b7a48e'] }, // the old town at their feet
  canopy: { count: 170, r: [9, 17], tones: ['#4c6a38', '#587842', '#436034', '#6b8448'] },
  windows: { lit: 0.4, glow: ['#ffd694', '#ffe9bf', '#cfe2ff', '#ffc670'] },
  /** The way in, m along the interstate. */
  connector: { barrier: [2186, 2408], lights: { from: 2200, every: 44, high: 11.5, arm: 2.9 }, wall: [2306, 2402], board: 2352 },
};

function cells(lit) {
  const { windows } = ATLANTA;
  return canvasTexture(1024, 1024, (ctx) => { // 32 by 32 windows, 96 by 112 m
    const [w, h] = [512, 512];
    ctx.scale(2, 2);
    const rnd = random(9);
    ctx.fillStyle = lit ? '#000' : '#fff'; ctx.fillRect(0, 0, w, h);
    for (let y = 0; y < 32; y++) {
      const floor = rnd(); // some floors are lit from end to end, some are dark
      for (let x = 0; x < 32; x++) {
        if (lit) {
          if (rnd() > (floor > 0.9 ? 0.95 : floor < 0.12 ? 0.06 : windows.lit)) continue;
          ctx.fillStyle = windows.glow[Math.floor(rnd() * 4)]; ctx.globalAlpha = 0.35 + rnd() * 0.65;
        } else ctx.fillStyle = ['#5d6c7b', '#6b7b8a', '#53616f'][(x * 7 + y * 3) % 3];
        ctx.fillRect(x * 16 + 3, y * 16 + 3, 10, 9);
        ctx.globalAlpha = 1;
        if (lit) continue; // seen from the street: a sill, a mullion and the sky in the upper half
        ctx.fillStyle = 'rgba(210,226,236,0.35)'; ctx.fillRect(x * 16 + 3, y * 16 + 3, 10, 4);
        ctx.fillStyle = 'rgba(20,24,28,0.5)'; ctx.fillRect(x * 16 + 7.7, y * 16 + 3, 0.6, 9);
        ctx.fillStyle = 'rgba(0,0,0,0.12)'; ctx.fillRect(x * 16 + 2, y * 16 + 12, 12, 1);
      }
    }
  });
}

/** Facades of copies stretched to any size: windows stay as large as windows. round: the copies are cylinders. */
export function facade(haze, maps, round, options = {}) {
  const material = hazy({ map: maps[0], emissive: '#ffffff', emissiveMap: maps[1], ...options }, haze);
  const before = material.onBeforeCompile;
  material.onBeforeCompile = (shader, renderer) => {
    before(shader, renderer);
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nattribute vec3 front;\nvarying vec2 vPane;')
      .replace('#include <uv_vertex>', `
        vec3 size = vec3(length(instanceMatrix[0].xyz), length(instanceMatrix[1].xyz), length(instanceMatrix[2].xyz));
        float across = ${round ? 'uv.x * 3.1416 * size.x' : '(abs(normal.x) > 0.7 ? position.z * size.z : position.x * size.x)'};
        vPane = vec2(front.z, abs(normal.y) > 0.6 ? 0.0 : 1.0);
        vMapUv = vEmissiveMapUv = vec2(across / 96.0, position.y * size.y / 112.0) + front.xy;`);
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying vec2 vPane;')
      .replace('#include <map_fragment>', `
        vec3 pane = texture2D(map, vMapUv).rgb;
        float each = fract(sin(dot(floor(vMapUv * vec2(32.0, 32.0)), vec2(12.98, 78.23))) * 43758.5); // no two panes show the same piece of sky
        vec3 curtain = (vec3(0.82, 0.88, 0.92) + 0.22 * each) * (fract(vMapUv.y * 32.0) < 0.2 ? 0.62 : 1.0) * (fract(vMapUv.x * 64.0) < 0.1 ? 0.8 : 1.0); // glass from floor to floor
        diffuseColor.rgb *= vPane.y > 0.5 ? mix(pane, curtain, vPane.x) : vec3(0.7);
        diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.5, 0.6, 0.68), 0.38 * vPane.x * vPane.y);`)
      .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\ntotalEmissiveRadiance *= vPane.y;');
  };
  material.customProgramCacheKey = () => `atlanta ${round} ${!!options.fog}`;
  return material;
}

const white = (g) => tint(g, '#ffffff', 0);

/** The two sheets of windows, by day and by night. */
export function windowSheets() {
  const maps = [cells(false), cells(true)];
  for (const map of maps) map.wrapS = map.wrapT = THREE.RepeatWrapping;
  return maps;
}

/** The towers and all that stands round them: { group, haze, lamps, low }. city: what stands in the streets, see cityplan.js. */
function skyline(city) {
  const { towers, fill, brick, canopy } = ATLANTA;
  const rnd = random(1837); // the year the railroad reached it
  const haze = { amount: { value: 0 }, tone: { value: new THREE.Color() } };
  const group = new THREE.Group();
  const lamps = [];
  const [blocks, drums, green, crowns] = [[], [], [], []];
  const add = (list, x, z, w, h, d, y, color, glass = 0, turn = 0) => list.push({ x, y, z, w, h, d, color, glass, turn });
  const trim = (g, color, lit) => { const t = tint(g, color, lit); t.deleteAttribute('uv'); crowns.push(t); };

  for (const [e, n, w, d, h, top, glass, color] of towers) {
    const [x, z] = [e, -n];
    if (top === 'round') {
      add(drums, x, z, w, h, w, 0, color, glass); add(drums, x, z, w * 0.62, 14, w * 0.62, h + 7, color, glass);
      trim(pole(w / 2 + 1.4, w / 2 + 1.4, 7, x, h, z, 24), '#ffd9a0', 0.8); trim(pole(1, 0.4, 24, x, h + 21, z, 6), '#c9ced2', 0.2);
      lamps.push([x, h + 46, z, 4]);
      continue;
    }
    if (top === 'slab') { // steps down on one side, like a staircase
      for (let k = 0; k < 4; k++) add(blocks, x + w * (-0.375 + k * 0.25), z, w / 4, h - k * 20, d, 0, color, glass);
      continue;
    }
    add(blocks, x, z, w, h, d, 0, color, glass);
    if (top === 'lattice') { // a pyramid of gold girders, lit from within, and a spire
      trim(new THREE.CylinderGeometry(w * 0.07, w * 0.62, 46, 4, 1).rotateY(Math.PI / 4).translate(x, h + 23, z), '#d9a23f', 1);
      trim(pole(2.2, 0.4, 36, x, h + 45, z, 6), '#ffe3a0', 1); trim(box(w * 1.01, 3, d * 1.01, x, h - 2, z), '#ffd98a', 0.9);
      lamps.push([x, h + 83, z, 5]);
    } else if (top === 'steps') {
      for (const [s, tall, y] of [[0.8, 14, 0], [0.56, 12, 14], [0.3, 10, 26]]) add(blocks, x, z, w * s, tall, d * s, h + y, color, glass);
      trim(box(w * 0.32, 1.6, d * 0.32, x, h + 36.8, z), '#dff0ff', 0.9);
      lamps.push([x, h + 40, z, 4]);
    } else if (top === 'twins') { // two little temples of glass
      for (const s of [-1, 1]) { add(blocks, x + s * w * 0.26, z, w * 0.36, 16, d * 0.5, h, color, 0.6); trim(new THREE.ConeGeometry(w * 0.28, 14, 4).rotateY(Math.PI / 4).translate(x + s * w * 0.26, h + 23, z), '#ffe2ad', 0.8); }
    } else if (top === 'pyramid') {
      trim(new THREE.ConeGeometry(w * 0.7, 44, 4).rotateY(Math.PI / 4).translate(x, h + 22, z), '#6f7f74', 0.35); trim(pole(1, 0.3, 12, x, h + 42, z, 5), '#ffe3a0', 1);
      lamps.push([x, h + 55, z, 4]);
    } else if (top === 'fan') { // blades that rise to a needle
      for (let k = 0; k < 4; k++) trim(box(w * (0.8 - k * 0.2), 9, 2.4, x, h + 4.5 + k * 9, z), '#cfd8de', 0.35);
      trim(pole(1, 0.3, 28, x, h + 36, z, 5), '#dfe5e8', 0.4);
    } else if (top === 'fins') for (const s of [-1, 1]) trim(box(3, 26, d * 0.9, x + s * w * 0.42, h + 13, z), '#cfe6f2', 0.55);
    else if (top === 'crown') { add(blocks, x, z, w * 0.7, 13, d * 0.7, h, color, glass); trim(box(w * 0.72, 2.4, d * 0.72, x, h + 14, z), '#dff0ff', 0.8); trim(pole(0.8, 0.3, 24, x, h + 14, z, 5), '#c9ced2', 0.2); }
  }
  // Around them lower ones, by two bell curves
  const taken = towers.map(([e, n, w, d]) => [e, n, Math.max(w, d) / 2]);
  const roomy = (e, n, r) => taken.every(([a, b, c]) => Math.hypot(a - e, b - n) > (c + r) * 0.92);
  const bell = () => (rnd() + rnd() + rnd() - 1.5) / 1.5;
  const tones = ['#8d9aa6', '#a39d93', '#7f8c99', '#b0a596', '#94857b', '#8ea3ad', '#c2bcb0'];
  for (let k = 0, tries = 0; k < fill && tries < 4000; tries++) {
    const [middle, wide] = rnd() < 0.55 ? [-80, 230] : [225, 190];
    const [e, n, w] = [middle + bell() * wide, bell() * 95, 24 + rnd() * 22];
    if (!roomy(e, n, w / 2)) continue;
    const near = Math.max(0, 1 - Math.abs(e - middle) / wide);
    const h = 26 + 104 * near ** 1.3 * (0.35 + 0.65 * rnd());
    add(blocks, e, -n, w, h, 22 + rnd() * 16, 0, tones[Math.floor(rnd() * tones.length)], rnd() < 0.45 ? 0.85 : rnd() * 0.3);
    if (rnd() < 0.5) add(blocks, e + 3, -n, w * 0.4, 5, 9, h, '#8b8f91', 0);
    taken.push([e, n, w / 2]);
    k++;
  }
  for (let k = 0, tries = 0; k < brick.count && tries < 4000; tries++) {
    const [e, n, w] = [-370 + rnd() * 760, (rnd() < 0.75 ? 1 : -1) * (62 + rnd() * 70), 16 + rnd() * 24];
    if (!roomy(e, n, w / 2)) continue;
    add(blocks, e, -n, w, brick.high[0] + rnd() * (brick.high[1] - brick.high[0]), 14 + rnd() * 10, 0, brick.tones[Math.floor(rnd() * brick.tones.length)], 0);
    taken.push([e, n, w / 2]);
    k++;
  }
  // A stadium roofed with silver petals, and the big wheel
  const [sx, sz] = [-318, -34];
  trim(pole(48, 58, 26, sx, 0, sz, 8), '#8f969b', 0.1); trim(new THREE.CylinderGeometry(26, 58, 16, 8, 1).translate(sx, 34, sz), '#b8bfc3', 0.3); trim(pole(27, 27, 1.5, sx, 41, sz, 8), '#cfe2ff', 0.8);
  trim(new THREE.TorusGeometry(29, 1.1, 5, 30).translate(-262, 34, -86), '#f3ead8', 0.9);
  for (let k = 0; k < 6; k++) trim(box(56, 0.5, 0.5, 0, 0, 0).rotateZ((k * Math.PI) / 6).translate(-262, 34, -86), '#d8d4ca', 0.5);
  trim(box(1.6, 36, 1.6, -262, 17, -84), '#cfcbc2', 0.2);
  // Trees all round: from outside, the town rises out of a forest
  for (let k = 0; k < canopy.count; k++) {
    const front = rnd() < 0.7;
    const [e, n] = front ? [-440 + rnd() * 900, 116 + rnd() * 14] : [(rnd() < 0.5 ? -1 : 1) * (380 + rnd() * 90), -90 + rnd() * 210];
    const r = canopy.r[0] + rnd() * (canopy.r[1] - canopy.r[0]);
    add(green, e, -n, r * 2, r * 1.5, r * 2, -r * 0.35, canopy.tones[Math.floor(rnd() * 4)], 0, rnd() * 3);
  }

  for (const list of [blocks, drums, green]) for (const o of list) o.z += ATLANTA.south;
  for (const g of crowns) g.translate(0, 0, ATLANTA.south);
  for (const o of lamps) o[2] += ATLANTA.south;
  // The towers between the streets, and for as long as one is far away everything lower as plain blocks
  const lower = [];
  for (const { kind, x0, x1, z0, z1, floors, tall } of city.parcels) {
    const [x, z, w, d] = [(x0 + x1) / 2 - city.center.x, (z0 + z1) / 2 - city.center.z, x1 - x0, z1 - z0];
    const podium = kind === 'deck' ? floors * DECK_FLOOR : SHOP_H + floors * 3.5;
    add(lower, x, z, w, podium, d, 0, kind === 'deck' ? '#b6b1a6' : brick.tones[Math.floor(rnd() * 5)], 0);
    if (kind !== 'tower') continue;
    const glass = rnd() < 0.6 ? 0.92 : 0.3;
    const color = glass > 0.5 ? ['#7fa0b4', '#6d8ba0', '#86a6b6', '#5f7f92', '#93aab5'][Math.floor(rnd() * 5)] : ['#b59a8b', '#a99c8e', '#c2bcb0', '#9a8577'][Math.floor(rnd() * 4)];
    const [tw, td] = [w - 9, d - 9];
    add(blocks, x, z, tw, tall, td, podium, color, glass);
    add(blocks, x, z, tw * 0.72, 8, td * 0.72, podium + tall, color, glass);
    trim(box(tw * 0.74, 1.4, td * 0.74, x, podium + tall + 8.6, z), '#dff0ff', 0.7);
    if (tall > 120) { trim(pole(0.7, 0.2, 20, x, podium + tall + 9, z, 5), '#c9ced2', 0.2); lamps.push([x, podium + tall + 29, z, 3.5]); }
  }

  const maps = windowSheets();
  const [matrix, turn, up, color] = [new THREE.Matrix4(), new THREE.Quaternion(), new THREE.Vector3(0, 1, 0), new THREE.Color()];
  const many = (g, material, list) => {
    const mesh = new THREE.InstancedMesh(g, material, list.length);
    const front = new Float32Array(list.length * 3);
    list.forEach((o, i) => {
      mesh.setMatrixAt(i, matrix.compose(new THREE.Vector3(o.x, o.y, o.z), turn.setFromAxisAngle(up, o.turn), new THREE.Vector3(o.w, o.h, o.d)));
      mesh.setColorAt(i, color.set(o.color));
      front.set([Math.floor(rnd() * 32) / 32, Math.floor(rnd() * 32) / 32, o.glass], i * 3);
    });
    if (material.map) g.setAttribute('front', new THREE.InstancedBufferAttribute(front, 3));
    group.add(mesh);
    return mesh;
  };
  const glazed = facade(haze, maps, false);
  const cube = () => white(new THREE.BoxGeometry(1, 1, 1).translate(0, 0.5, 0));
  const tall = many(cube(), glazed, blocks);
  const low = many(cube(), glazed, lower);
  many(white(new THREE.CylinderGeometry(0.5, 0.5, 1, 24).translate(0, 0.5, 0)), facade(haze, maps, true), drums);
  many(white(new THREE.IcosahedronGeometry(0.5, 1).translate(0, 0.5, 0)), hazy({}, haze), green);
  const merged = new THREE.BufferGeometry();
  const [position, normal, tones4] = [[], [], []];
  for (const g of crowns) { position.push(...g.attributes.position.array); normal.push(...g.attributes.normal.array); tones4.push(...g.attributes.color.array); }
  for (const [name, data, size] of [['position', position, 3], ['normal', normal, 3], ['color', tones4, 4]]) merged.setAttribute(name, new THREE.Float32BufferAttribute(data, size));
  group.add(new THREE.Mesh(merged, hazy({}, haze)));
  for (const mesh of group.children) { mesh.frustumCulled = false; mesh.userData.moves = true; }
  group.userData.moves = true;
  return { group, haze, lamps, tall, low };
}

/** Where the overpass crosses: see Land. */
function flyover(net, solids, m, put) {
  const { road, s, from, to, half } = net.land.flyover;
  const p = net.sample(road, s);
  const high = 6.95; // m of its surface above the interstate
  const edge = road.paved + 5; // where the walls of its ramps begin
  const ground = (lat) => net.getTerrainHeight(p.x - p.dz * lat, p.z + p.dx * lat) - p.h;
  const [low, right] = [ground(from), ground(to)];
  const deck = (lat) => (lat < -edge ? high + ((low - high) * (-edge - lat)) / (-edge - from) : lat > edge ? high + ((right - high) * (lat - edge)) / (to - edge) : high);
  // Local x runs across the interstate to the right of travel, z back along it
  const stations = [from, -edge, 0, edge, to];
  const [concrete, dark, light] = ['#a8a398', '#77736b', '#bdb8ac'];
  for (let i = 0; i + 1 < stations.length; i++) {
    const [a, b] = [stations[i], stations[i + 1]];
    const [ya, yb] = [deck(a), deck(b)];
    const slab = (z0, z1, over, under, color, end = false) => { // a sloping bar between two heights over the deck
      m.quad([a, ya + under, z1], [b, yb + under, z1], [b, yb + over, z1], [a, ya + over, z1], color);
      m.quad([b, yb + under, z0], [a, ya + under, z0], [a, ya + over, z0], [b, yb + over, z0], color);
      m.quad([a, ya + over, z1], [b, yb + over, z1], [b, yb + over, z0], [a, ya + over, z0], color);
      m.quad([a, ya + under, z0], [b, yb + under, z0], [b, yb + under, z1], [a, ya + under, z1], color);
      if (end) { m.quad([b, yb + under, z1], [b, yb + under, z0], [b, yb + over, z0], [b, yb + over, z1], color); m.quad([a, ya + under, z0], [a, ya + under, z1], [a, ya + over, z1], [a, ya + over, z0], color); }
    };
    slab(-half, half, 0, -0.28, '#5d5b57');
    for (const side of [-1, 1]) slab(side * half - 0.18, side * half + 0.18, 0.85, -0.42, light, true);
    if (i === 1 || i === 2) for (const z of [-4.4, -2.2, 0, 2.2, 4.4]) slab(z - 0.22, z + 0.22, -0.28, -1.35, dark);
    else { // the ramp between two walls of concrete panels
      const bottom = Math.min(ground(a), ground(b), 0) - 1.5;
      for (const side of [-1, 1]) {
        const z = side * (half - 0.1);
        const count = Math.ceil((b - a) / 1.6);
        for (let k = 0; k < count; k++) {
          const [x0, x1] = [a + ((b - a) * k) / count, a + ((b - a) * (k + 1)) / count];
          const [y0, y1] = [deck(x0) - 0.28, deck(x1) - 0.28];
          const color = k % 2 ? concrete : '#9f9a8f';
          if (side > 0) m.quad([x0, bottom, z], [x1, bottom, z], [x1, y1, z], [x0, y0, z], color);
          else m.quad([x1, bottom, z], [x0, bottom, z], [x0, y0, z], [x1, y1, z], color);
        }
      }
      const x = i ? edge : -edge;
      const face = i ? -1 : 1;
      m.quad([x, bottom, face * half], [x, bottom, -face * half], [x, high - 0.28, -face * half], [x, high - 0.28, face * half], concrete);
    }
  }
  // A hammerhead pier in the median
  m.box(1.1, high - 2.2, 4.4, 0, (high - 2.2) / 2 - 0.1, 0, concrete);
  m.box(1.3, 0.9, half * 2 - 0.8, 0, high - 1.8, 0, light);
  put(p, m);
  const yaw = Math.atan2(p.dx, -p.dz);
  solids.push({ x: p.x, z: p.z, hx: 0.55, hz: 2.2, yaw: -Math.atan2(p.dx, -p.dz), height: 5, what: 'a bridge pier' });
  for (const [a, b] of [[from, -edge], [edge, to]]) {
    const mid = (a + b) / 2;
    solids.push({ x: p.x - p.dz * mid, z: p.z + p.dx * mid, hx: (b - a) / 2, hz: half, yaw: -yaw, height: 5, what: 'the overpass' });
  }
}

/** A concrete barrier along a road, broad at the foot; lat: m right of its middle. */
export function jersey(net, road, from, to, solids, lat = 0) {
  const shape = [[-0.34, -0.1], [-0.34, 0.08], [-0.16, 0.33], [-0.1, 1.06], [0.1, 1.06], [0.16, 0.33], [0.34, 0.08], [0.34, -0.1]];
  const m = new Mold();
  const at = (s, [across, y]) => { const p = net.sample(road, s); const o = lat + across; return [p.x - p.dz * o, p.h + 0.05 + y, p.z + p.dx * o]; };
  for (let s = from; s < to - 1; s += 6) {
    const e = Math.min(to, s + 6);
    for (let k = 0; k + 1 < shape.length; k++) m.quad(at(s, shape[k]), at(e, shape[k]), at(e, shape[k + 1]), at(s, shape[k + 1]), k === 3 ? '#c9c4b8' : ((s - from) / 6) % 2 < 1 ? '#b4afa3' : '#aaa599');
    const p = net.sample(road, (s + e) / 2);
    solids.push({ x: p.x - p.dz * lat, z: p.z + p.dx * lat, hx: (e - s) / 2, hz: 0.34, yaw: -Math.atan2(p.dz, p.dx), height: 1, what: 'a concrete barrier' });
  }
  for (const [s, way] of [[from, 1], [to, -1]]) {
    const c = shape.map((o) => at(s, o));
    for (let k = 1; k + 1 < c.length; k++) m.quad(c[0], ...(way > 0 ? [c[k + 1], c[k], c[k]] : [c[k], c[k + 1], c[k + 1]]), '#b4afa3');
  }
  return m.done();
}

/** A tall light with two arms, as it stands on the barrier. */
export function medianLamp() {
  const { high, arm } = ATLANTA.connector.lights;
  const lamp = new Mold();
  lamp.add(pole(0.15, 0.08, high - 1, 0, 1, 0, 8), '#9aa1a4');
  for (const side of [-1, 1]) {
    lamp.add(new THREE.CylinderGeometry(0.045, 0.06, arm * 1.08, 6).rotateZ(-side * 1.2).translate((side * arm) / 2, high + 0.3, 0), '#9aa1a4');
    lamp.box(0.75, 0.14, 0.3, side * (arm + 0.2), high + 0.78, 0, '#6f7679');
    lamp.box(0.6, 0.05, 0.24, side * (arm + 0.2), high + 0.7, 0, '#fff3d6');
  }
  return lamp.done();
}

/** The last stretch of interstate. Returns { glow(glows, eye) }. */
function connector(scene, net, solids) {
  const road = net.road.interstate;
  const { barrier, lights, wall, board } = ATLANTA.connector;
  const parts = [];
  /** Puts what was molded beside the road there: local x to the right of travel, z back along the road. */
  const put = (p, m, lat = 0, turn = 0) => {
    const g = m.done().rotateY(turn - Math.atan2(p.dx, -p.dz));
    parts.push(g.translate(p.x - p.dz * lat, p.h, p.z + p.dx * lat));
  };
  flyover(net, solids, new Mold(), put);

  parts.push(jersey(net, road, barrier[0], barrier[1], solids));

  // A wall against the noise, on the far side
  for (let s = wall[0]; s < wall[1]; s += 4.6) {
    const p = net.sample(road, s + 2.3);
    const lat = -(road.paved + 6);
    const y = net.getTerrainHeight(p.x - p.dz * lat, p.z + p.dx * lat) - p.h;
    const w = new Mold();
    for (let k = 0; k < 7; k++) w.box(0.16, 0.6, 4.3, 0, y + 0.1 + k * 0.6, 0, k % 2 ? '#b5a88f' : '#a99c84');
    w.box(0.36, 5, 0.34, 0, y + 1.9, 2.3, '#8d8371');
    put(p, w, lat);
    solids.push({ x: p.x - p.dz * lat, z: p.z + p.dx * lat, hx: 2.3, hz: 0.2, yaw: -Math.atan2(p.dz, p.dx), height: 4, what: 'the sound wall' });
  }

  // The message board on its truss
  const p = net.sample(road, board);
  const g = new Mold();
  const post = net.pavedRight(road, board) + 2.4;
  const steel = '#8f979b';
  const top = 7.6;
  g.box(0.42, top + 1.6, 0.42, post, (top + 1) / 2, 0, steel);
  for (const y of [6.5, 8.2]) for (const z of [-0.45, 0.45]) g.box(post - 0.9, 0.13, 0.13, (post + 0.9) / 2, y, z, steel);
  for (let k = 0; k <= 8; k++) for (const z of [-0.45, 0.45]) g.box(0.08, 1.8, 0.08, 0.95 + ((post - 1) * k) / 8, 7.35, z, steel);
  g.box(8.2, 2.7, 0.7, 7.1, 7.4, 0.95, '#1b1c1d');
  put(p, g);
  solids.push({ x: p.x - p.dz * post, z: p.z + p.dx * post, hx: 0.3, hz: 0.3, height: 8, what: 'a sign' });
  const words = canvasTexture(1024, 320, (ctx, w, h) => {
    ctx.fillStyle = '#0d0d0d'; ctx.fillRect(0, 0, w, h);
    ctx.fillStyle = '#ffb02e'; ctx.font = '700 86px "Courier New", monospace'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ['TRAVEL TIME TO', 'ATLANTA  8 MIN', "BUCKLE UP Y'ALL"].forEach((line, i) => ctx.fillText(line, w / 2, 58 + i * 100, w - 60));
    ctx.fillStyle = '#0d0d0d'; for (let x = 0; x < w; x += 6) ctx.fillRect(x, 0, 1.6, h); for (let y = 0; y < h; y += 6) ctx.fillRect(0, y, w, 1.6); // little lamps
  });
  const amber = new THREE.MeshLambertMaterial({ color: '#222222', emissive: '#ffffff', emissiveMap: words });
  whenNight((on) => { amber.emissiveIntensity = on ? 0.75 : 1.5; });
  const face = new THREE.Mesh(new THREE.PlaneGeometry(7.8, 2.4).translate(7.1, 7.4, 1.32).rotateY(-Math.atan2(p.dx, -p.dz)).translate(p.x, p.h, p.z), amber);

  // Tall lights with two arms, on the barrier
  const [high, arm] = [lights.high, lights.arm];
  const spots = [];
  for (let s = lights.from; s < barrier[1] - 8; s += lights.every) {
    if (Math.abs(s - net.land.flyover.s) < 12) continue;
    const o = net.sample(road, s);
    const grade = (net.sample(road, s + 8).h - net.sample(road, s - 8).h) / 16;
    spots.push({ ...o, rise: [grade * o.dx, grade * o.dz] });
  }
  const material = lambert('#ffffff', { vertexColors: true });
  const lamps = new THREE.InstancedMesh(medianLamp(), material, spots.length);
  const [matrix, turn, one, up] = [new THREE.Matrix4(), new THREE.Quaternion(), new THREE.Vector3(1, 1, 1), new THREE.Vector3(0, 1, 0)];
  spots.forEach((o, i) => lamps.setMatrixAt(i, matrix.compose(new THREE.Vector3(o.x, o.h, o.z), turn.setFromAxisAngle(up, -Math.atan2(o.dx, -o.dz)), one)));
  const heads = spots.flatMap((o) => [-1, 1].map((side) => { const lat = side * (arm + 0.2); return { x: o.x - o.dz * lat, y: o.h + high + 0.66, z: o.z + o.dx * lat, ground: o.h, rise: o.rise }; }));
  lightPools(scene, heads.map(({ x, z, ground, rise }) => ({ x, y: ground + 0.12, z, r: 14, rise })), '#ffdca0', 0.22);

  const [position, normal, color] = [[], [], []];
  for (const o of parts) for (const [list, name] of [[position, 'position'], [normal, 'normal'], [color, 'color']]) for (const v of o.attributes[name].array) list.push(v);
  const all = new THREE.BufferGeometry();
  for (const [name, data] of [['position', position], ['normal', normal], ['color', color]]) all.setAttribute(name, new THREE.Float32BufferAttribute(data, 3));
  const mid = net.sample(road, (barrier[0] + barrier[1]) / 2);
  for (const mesh of [new THREE.Mesh(all, material), lamps, face]) {
    mesh.castShadow = mesh.receiveShadow = mesh !== face;
    mesh.userData.still = { x: mid.x, z: mid.z, r: 130, to: 620 };
    scene.add(mesh);
  }
  return { glow(glows, eye) { for (const { x, y, z } of heads) if (Math.hypot(x - eye.x, z - eye.z) < 520) glows.add(x, y, z, '#ffd9a0', 2.4, 0.9); } };
}

/** Returns { update(eye, fogColor, storm), glow(glows, eye) }. */
export function createAtlantaSkyline(scene, net, solids) {
  const { at, seen, nearest } = ATLANTA;
  const { group, haze, lamps, tall, low } = skyline(net.city);
  const base = net.city.level;
  scene.add(group);
  const way = connector(scene, net, solids);
  let k = 0;
  return {
    update(eye, fog, storm) {
      const [dx, dz] = [at.x - eye.x, at.z - eye.z];
      const away = Math.hypot(dx, dz);
      group.visible = away < seen && storm < 0.97;
      k = Math.min(1, nearest / away);
      if (!group.visible) return;
      group.position.set(eye.x + dx * k, eye.y + (base - eye.y) * k, eye.z + dz * k);
      low.visible = net.city.away(eye.x, eye.z) >= CITY.detail; // nearer, cityview.js draws them
      tall.castShadow = !low.visible;
      group.scale.setScalar(k);
      const t = Math.min(1, Math.max(0, (away - 120) / 1500));
      haze.amount.value = Math.max(0.55 * t ** 0.8 + 0.3 * Math.max(0, (away - 1450) / 300), storm);
      haze.tone.value.copy(fog);
    },
    glow(glows, eye) {
      if (group.visible) for (const [x, y, z, size] of lamps) glows.add(group.position.x + x * k, group.position.y + y * k, group.position.z + z * k, '#ff3b2a', size * k, 0.9);
      way.glow(glows, eye);
    },
  };
}
