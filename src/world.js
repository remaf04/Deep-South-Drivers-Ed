// Draws the road network: terrain, pavement, signs, traffic lights and scenery.
// Everything is generated; markings and signs are canvas textures.
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { DEER_ZONES } from './hazards.js';
import { flaggerSpot } from './effects.js';
import { LANE, BAY, VERGE, STATES, STATE_NAMES, TrafficLights, rolling, stateWeights, smoothstep } from './network.js';
import { buildTrack } from './railroad.js';
import { buildStars, isNight, litAtNight, MOON, night, PAINT, reflective, whenNight } from './nightview.js';

export const YELLOW = '#f0b323';
export const WHITE = '#eeeeea';
const HAZE = '#cfe0e6';
export const VIEW_DISTANCE = 950;
const DETAIL_DISTANCE = 400; // m: trees, poles, signs and buildings farther away are not drawn
const CHUNK = 160; // m, squares of forest that are drawn or skipped together

/** Per-state ground colours: base, alternate, bare soil, road edge. */
const GROUND = {
  MS: { base: '#8a9a4e', alt: '#c2ab6b', soil: '#a88f62', edge: '#a89470' },
  AL: { base: '#7c8f42', alt: '#9a8a45', soil: '#b9502a', edge: '#b4562f' },
  TN: { base: '#4c8436', alt: '#6f9f45', soil: '#7a7258', edge: '#8d897d' },
  GA: { base: '#6da04c', alt: '#86b05a', soil: '#b06a45', edge: '#c9c5b9' },
};

// ---------------------------------------------------------------- helpers

export function canvasTexture(w, h, draw) {
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  draw(canvas.getContext('2d'), w, h);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 16;
  return texture;
}

// Seeded so the scenery is the same on every load.
export function random(seed) {
  let a = seed;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export const lambert = (color, extra) => new THREE.MeshLambertMaterial({ color, ...extra });
export const DECAL = { polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 };
const up = new THREE.Vector3(0, 1, 0);
export const yawTowards = (dx, dz) => Math.atan2(dx, dz); // rotates +z onto (dx, dz)

export function geometry(position, index, attributes = {}) {
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(position, 3));
  for (const [name, [data, size]] of Object.entries(attributes)) g.setAttribute(name, new THREE.Float32BufferAttribute(data, size));
  g.setIndex(index);
  g.computeVertexNormals();
  return g;
}

/** Ribbon draped along a road from s0 to s1 between lateral offsets; uv(lat, s) -> [u, v]. */
function ribbon(net, road, { s0, s1, left, right, lift, uv, step = 4 }) {
  const position = [];
  const uvs = [];
  const index = [];
  const count = Math.max(1, Math.ceil((s1 - s0) / step));
  for (let i = 0; i <= count; i++) {
    const s = s0 + ((s1 - s0) * i) / count;
    const p = net.sample(road, s);
    for (const edge of [left, right]) {
      const lat = typeof edge === 'function' ? edge(s) : edge;
      position.push(p.x - p.dz * lat, p.h + lift, p.z + p.dx * lat);
      uvs.push(...uv(lat, s));
    }
    if (i) {
      const n = i * 2;
      index.push(n - 2, n - 1, n, n - 1, n + 1, n);
    }
  }
  return geometry(position, index, { uv: [uvs, 2] });
}

export function addMesh(scene, g, material) {
  const mesh = new THREE.Mesh(g, material);
  mesh.receiveShadow = true;
  scene.add(mesh);
  return mesh;
}

/** Something that is built again whenever the student's vehicle changes. build(group) fills it. Returns the function that does so. */
export function rebuilt(scene, build) {
  let group = null;
  const fit = () => {
    group?.traverse((o) => { o.geometry?.dispose(); if (o.isInstancedMesh) o.dispose(); });
    group?.removeFromParent();
    scene.add(group = new THREE.Group());
    build(group);
  };
  fit();
  return fit;
}

/** Every direction of travel that ends at an intersection. */
export function approaches(net) {
  return net.roads.flatMap((road) => [1, -1].flatMap((dir) => {
    const end = road.ends[dir > 0 ? 1 : 0];
    return end && !(road.oneWay && dir < 0) ? [{ road, dir, node: end.node, arm: end.arm }] : [];
  }));
}
const fromEnd = (road, dir, distance) => (dir > 0 ? road.length - distance : distance);

// ---------------------------------------------------------------- terrain

const palette = Object.fromEntries(Object.entries(GROUND).map(([state, set]) => [
  state, Object.fromEntries(Object.entries(set).map(([k, v]) => [k, new THREE.Color(v)]))]));

/** Ground colour at a point. out: metres from pavement; slope: rise over run. */
function groundColor(target, x, z, out, slope) {
  const w = stateWeights(x, z);
  const patch = smoothstep(0.05, 0.45, rolling(x * 1.9 + 50, z * 1.9)); // fields and meadows
  const c = new THREE.Color();
  target.setRGB(0, 0, 0);
  for (const state of STATES) {
    if (!w[state]) continue;
    const p = palette[state];
    c.copy(p.base).lerp(p.alt, patch * (state === 'MS' ? smoothstep(20, 34, out) : 0.8));
    const bare = state === 'AL'
      ? Math.max(smoothstep(0.1, 0.24, slope), 0.85 * smoothstep(26, 6, out)) // clay banks and ditches
      : smoothstep(0.3, 0.5, slope);
    c.lerp(p.soil, bare);
    target.r += c.r * w[state];
    target.g += c.g * w[state];
    target.b += c.b * w[state];
  }
  return target;
}

function groundTexture() {
  const texture = canvasTexture(256, 256, (ctx, w, h) => {
    const rnd = random(3);
    ctx.fillStyle = '#e6e6e6';
    ctx.fillRect(0, 0, w, h);
    for (let i = 0; i < 6000; i++) {
      const g = 200 + rnd() * 55;
      ctx.fillStyle = `rgb(${g},${g},${g})`;
      ctx.fillRect(rnd() * w, rnd() * h, 2, 3);
    }
  });
  texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
  return texture;
}

function buildTerrain(scene, net, material) {
  const { minX, minZ, nx, nz, step, height, out } = net.terrain;
  const normal = new THREE.Vector3();
  const color = new THREE.Color();
  const CHUNK = 32;
  for (let cj = 0; cj < nz - 1; cj += CHUNK) {
    for (let ci = 0; ci < nx - 1; ci += CHUNK) {
      const i1 = Math.min(nx - 1, ci + CHUNK);
      const j1 = Math.min(nz - 1, cj + CHUNK);
      const cols = i1 - ci + 1;
      const position = [], normals = [], colors = [], uv = [], index = [];
      for (let j = cj; j <= j1; j++) {
        for (let i = ci; i <= i1; i++) {
          const n = j * nx + i;
          const x = minX + i * step;
          const z = minZ + j * step;
          const gx = (height[n + (i < nx - 1 ? 1 : 0)] - height[n - (i ? 1 : 0)]) / (2 * step);
          const gz = (height[n + (j < nz - 1 ? nx : 0)] - height[n - (j ? nx : 0)]) / (2 * step);
          position.push(x, height[n], z);
          normal.set(-gx, 1, -gz).normalize();
          normals.push(normal.x, normal.y, normal.z);
          groundColor(color, x, z, out[n], Math.hypot(gx, gz));
          colors.push(color.r, color.g, color.b);
          uv.push(x / 12, z / 12);
          if (i < i1 && j < j1) {
            const a = (j - cj) * cols + i - ci;
            index.push(a, a + cols, a + 1, a + 1, a + cols, a + cols + 1);
          }
        }
      }
      const g = new THREE.BufferGeometry();
      for (const [name, data, size] of [['position', position, 3], ['normal', normals, 3], ['color', colors, 3], ['uv', uv, 2]]) {
        g.setAttribute(name, new THREE.Float32BufferAttribute(data, size));
      }
      g.setIndex(index);
      addMesh(scene, g, material);
    }
  }
}

/** Gravel edge and graded strip beside every road, and the skirt round each intersection. */
function buildVerges(scene, net, material) {
  const parts = [];
  const color = new THREE.Color();
  const edgeColor = (x, z) => {
    const w = stateWeights(x, z);
    color.setRGB(0, 0, 0);
    for (const s of STATES) {
      const e = palette[s].edge;
      color.r += e.r * w[s]; color.g += e.g * w[s]; color.b += e.b * w[s];
    }
  };
  const COLUMNS = [[-0.4, 0.03, true], [1.1, 0.08, true], [1.4, 0.1, false], [VERGE, 0.62, false]]; // out, drop, gravel
  for (const road of net.roads) {
    for (const side of [-1, 1]) {
      const position = [], colors = [], uv = [], index = [];
      const rows = Math.ceil(road.length / 4);
      for (let i = 0; i <= rows; i++) {
        const s = (road.length * i) / rows;
        const p = net.sample(road, s);
        const paved = side > 0 ? net.pavedRight(road, s) : road.paved;
        for (const [out, drop, gravel] of COLUMNS) {
          const lat = side * (paved + out);
          const x = p.x - p.dz * lat;
          const z = p.z + p.dx * lat;
          position.push(x, p.h - drop, z);
          if (gravel) edgeColor(x, z);
          else groundColor(color, x, z, out, 0);
          colors.push(color.r, color.g, color.b);
          uv.push(x / 12, z / 12);
        }
        if (i) {
          for (let c = 0; c < COLUMNS.length - 1; c++) {
            const b = i * COLUMNS.length + c;
            const a = b - COLUMNS.length;
            if (side > 0) index.push(a, a + 1, b, a + 1, b + 1, b);
            else index.push(a, b, a + 1, a + 1, b, b + 1);
          }
        }
      }
      parts.push(geometry(position, index, { color: [colors, 3], uv: [uv, 2] }));
    }
  }
  for (const node of net.nodes) {
    const position = [], colors = [], uv = [];
    for (const [r, drop] of [[0, 0.03], [node.half, 0.03], [node.half + VERGE, 0.63]]) {
      for (const [sx, sz] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) {
        const x = node.x + sx * r;
        const z = node.z + sz * r;
        position.push(x, node.h - drop, z);
        groundColor(color, x, z, 3, 0);
        colors.push(color.r, color.g, color.b);
        uv.push(x / 12, z / 12);
      }
    }
    const index = [];
    for (const ring of [0, 4]) {
      for (let k = 0; k < 4; k++) {
        const a = ring + k;
        const b = ring + ((k + 1) % 4);
        index.push(a, a + 4, b, b, a + 4, b + 4);
      }
    }
    // Wind every face upwards regardless of corner order.
    const g = geometry(position, index, { color: [colors, 3], uv: [uv, 2] });
    if (g.attributes.normal.getY(4) < 0) { g.index.array.reverse(); g.computeVertexNormals(); }
    parts.push(g);
  }
  addMesh(scene, mergeGeometries(parts), material);
}

// ---------------------------------------------------------------- pavement

function asphalt(ctx, w, h, pxPerM, seed = 7) {
  const rnd = random(seed);
  ctx.fillStyle = '#4b4c4f';
  ctx.fillRect(0, 0, w, h);
  for (let i = 0; i < (w * h) / 60; i++) {
    const g = 58 + rnd() * 44;
    ctx.fillStyle = `rgba(${g},${g},${g + 3},0.5)`;
    const r = pxPerM * (0.02 + rnd() * 0.03);
    ctx.fillRect(rnd() * w, rnd() * h, r * 2, r * 2);
  }
}

/** Shared by every road surface: 0 dry .. 1 soaked. */
const wet = { value: 0 };
const WET_SKY = { day: new THREE.Color('#8f9ba3'), night: new THREE.Color('#0d131b') };
const wetSky = { value: WET_SKY.day };
whenNight((on) => { wetSky.value = on ? WET_SKY.night : WET_SKY.day; });

/** Wet asphalt: darker, with sky glare that builds at low angles and breaks up into puddles. */
export function wettable(material) {
  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, { wet, wetSky }, night);
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vRoad;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvRoad = (modelMatrix * vec4(position, 1.0)).xyz;');
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>\nuniform float wet;\nuniform vec3 wetSky;\nvarying vec3 vRoad;${PAINT[0]}`)
      .replace('#include <opaque_fragment>', `#include <opaque_fragment>
        ${PAINT[1]}
        if (wet > 0.0) {
          float graze = pow(1.0 - clamp(normalize(cameraPosition - vRoad).y, 0.0, 1.0), 4.0);
          float pool = 0.5 + 0.5 * sin(vRoad.x * 0.61 + 2.6 * sin(vRoad.z * 0.23 + 1.3 * sin(vRoad.x * 0.11))) * sin(vRoad.z * 0.47 + 2.2 * sin(vRoad.x * 0.19));
          pool = mix(pool, 0.5, smoothstep(15.0, 60.0, distance(cameraPosition, vRoad))); // blurs together far off
          gl_FragColor.rgb *= 1.0 - 0.45 * wet;
          gl_FragColor.rgb = mix(gl_FragColor.rgb, wetSky, wet * graze * (0.4 + 0.4 * smoothstep(0.3, 0.9, pool)));
        }`);
  };
  return material;
}

const TILE = 12; // m of road per texture repeat: one 3 m dash, 9 m gap

/**
 * Cross-section texture, drawn once per road layout.
 * lines: [lateral offset, colour, 'solid' | 'dash' | 'dots', width]
 */
function crossSection(left, right, laneCentres, lines) {
  const texture = canvasTexture(2048, 1024, (ctx, w, h) => {
    const m = w / (right - left);
    const v = h / TILE;
    asphalt(ctx, w, h, m);
    ctx.fillStyle = 'rgba(30,30,32,0.15)'; // polished wheel paths
    for (const c of laneCentres) for (const d of [-0.8, 0.8]) ctx.fillRect((c + d - 0.3 - left) * m, 0, 0.6 * m, h);
    for (const [at, colour, kind = 'solid', width = 0.13] of lines) {
      ctx.fillStyle = colour;
      const x = (at - width / 2 - left) * m;
      if (kind === 'solid') ctx.fillRect(x, 0, width * m, h);
      if (kind === 'dash') ctx.fillRect(x, 0, width * m, 3 * v);
      if (kind === 'dots') for (let k = 0; k < 4; k++) ctx.fillRect(x, k * 3 * v, width * m, 1 * v);
    }
  });
  texture.wrapT = THREE.RepeatWrapping;
  return { material: wettable(lambert('#ffffff', { map: texture })), left, right };
}

const double = (at) => [[at - 0.12, YELLOW, 'solid', 0.12], [at + 0.12, YELLOW, 'solid', 0.12]];

function roadLayouts(net) {
  const { rural, suburban, interstate, ramp } = Object.fromEntries(net.roads.map((r) => [r.type, r]));
  const centres = (road, extra = 0) => {
    const list = [];
    for (let i = 0; i < road.lanes + extra; i++) list.push(net.laneOffset(road, i));
    return road.oneWay ? list : [...list, ...list.slice(0, road.lanes).map((v) => -v)];
  };
  const mirrored = (lines) => lines.flatMap(([at, ...rest]) => [[at, ...rest], [-at, ...rest]]);
  const outer = (road) => road.med + road.lanes * LANE;
  const multi = (road) => mirrored([[road.med + LANE, WHITE, 'dash'], [outer(road), WHITE]]);
  const bay = (side) => crossSection(-suburban.paved, suburban.paved, [...centres(suburban), 0],
    [...multi(suburban), ...double(-side * (suburban.med - 0.1)), [side * suburban.med, WHITE, 'solid', 0.2]]);
  const wide = interstate.paved + 2.2;
  return {
    rural: crossSection(-rural.paved, rural.paved, centres(rural), [...double(0), ...mirrored([[LANE, WHITE]])]),
    passing: crossSection(-rural.paved, rural.paved, centres(rural), [[0, YELLOW, 'dash', 0.14], ...mirrored([[LANE, WHITE]])]),
    ramp: crossSection(-ramp.paved, ramp.paved, [0], [[-LANE / 2, YELLOW], [LANE / 2, WHITE]]),
    suburban: crossSection(-suburban.paved, suburban.paved, centres(suburban),
      [...multi(suburban), ...mirrored([[suburban.med - 0.1, YELLOW]])]),
    bayAhead: bay(1),
    bayBehind: bay(-1),
    interstate: crossSection(-interstate.paved, interstate.paved, centres(interstate),
      [...multi(interstate), ...mirrored([[interstate.med - 0.1, YELLOW]])]),
    accel: crossSection(-interstate.paved, wide, centres(interstate, 1), [
      ...mirrored([[interstate.med + LANE, WHITE, 'dash'], [interstate.med - 0.1, YELLOW]]),
      [-outer(interstate), WHITE], [outer(interstate), WHITE, 'dots', 0.22], [outer(interstate) + LANE, WHITE]]),
    taper: crossSection(-interstate.paved, wide, centres(interstate), [
      ...mirrored([[interstate.med + LANE, WHITE, 'dash'], [interstate.med - 0.1, YELLOW]]), [-outer(interstate), WHITE]]),
  };
}

function buildPavement(scene, net) {
  const layouts = roadLayouts(net);
  const batches = new Map();
  const pave = (road, layout, s0, s1, lift = 0) => {
    const { left, right } = layout;
    const g = ribbon(net, road, {
      s0, s1, lift, left: -road.paved, right: (s) => net.pavedRight(road, s),
      uv: (lat, s) => [(lat - left) / (right - left), s / TILE],
    });
    batches.set(layout, [...(batches.get(layout) ?? []), g]);
  };
  const grassParts = [];
  const curbParts = [];
  for (const road of net.roads) {
    const { length: L } = road;
    if (road.type === 'suburban') {
      const a = road.ends[0] ? BAY : 0;
      const b = road.ends[1] ? L - BAY : L;
      if (a) pave(road, layouts.bayBehind, 0, a);
      pave(road, layouts.suburban, a, b);
      if (b < L) pave(road, layouts.bayAhead, b, L);
      const island = { s0: a + 12, s1: b - (b < L ? 12 : 4), uv: (lat, s) => [lat / 12, s / 12] };
      curbParts.push(ribbon(net, road, { ...island, left: -1.6, right: 1.6, lift: 0.05 }));
      grassParts.push(ribbon(net, road, { ...island, s0: island.s0 + 0.6, s1: island.s1 - 0.6, left: -1.3, right: 1.3, lift: 0.09 }));
    } else if (road.accel) {
      const { from, taper, end } = road.accel;
      pave(road, layouts.interstate, 0, from);
      pave(road, layouts.accel, from, taper);
      pave(road, layouts.taper, taper, end);
      pave(road, layouts.interstate, end, L);
      grassParts.push(ribbon(net, road, { s0: 0, s1: L - 25, left: -2.3, right: 2.3, lift: 0.05, uv: (lat, s) => [lat / 12, s / 12] }));
      const edge = (offset) => (s) => road.med + road.lanes * LANE + LANE * (1 - smoothstep(taper, end, s)) + offset;
      addMesh(scene, ribbon(net, road, { s0: taper, s1: end, left: edge(-0.07), right: edge(0.07), lift: 0.02, uv: () => [0, 0] }), lambert(WHITE, DECAL));
    } else {
      const { passing } = road;
      if (passing) {
        pave(road, layouts.rural, 0, passing.from);
        pave(road, layouts.passing, passing.from, passing.to);
        pave(road, layouts.rural, passing.to, L);
        continue;
      }
      // The ramp is laid slightly proud where it merges into the interstate shoulder.
      pave(road, layouts[road.type], 0, L, road.type === 'ramp' ? 0.02 : 0);
    }
  }
  for (const [layout, parts] of batches) addMesh(scene, mergeGeometries(parts), layout.material);
  addMesh(scene, mergeGeometries(curbParts), lambert('#c9c5b9'));
  addMesh(scene, mergeGeometries(grassParts), lambert('#6b9a48'));

  for (const node of net.nodes) {
    const g = new THREE.PlaneGeometry(node.half * 2, node.half * 2).rotateX(-Math.PI / 2);
    addMesh(scene, g, wettable(lambert('#ffffff', { map: intersectionTexture(node), alphaTest: 0.5 }))).position.set(node.x, node.h, node.z);
  }
  buildDecals(scene, net);
}

/** Intersection surface whose corners curve between the widths of its four arms. */
function intersectionTexture(node) {
  return canvasTexture(1024, 1024, (ctx, w, h) => {
    const m = w / (node.half * 2);
    asphalt(ctx, w, h, m);
    // Half-width of each arm on its left and right as seen from above, ramp included
    const { N, E, S, W } = Object.fromEntries(Object.entries(node.arms).map(([arm, a]) => [arm, a.road]));
    const corners = [[-1, -1, N, W], [1, -1, N, E], [1, 1, S, E], [-1, 1, S, W]];
    const edge = (cut, x, z, ns, ew) => {
      const rx = node.half - ns.paved + cut;
      const rz = node.half - ew.paved + cut;
      ctx.beginPath();
      ctx.ellipse(w / 2 + x * node.half * m, h / 2 + z * node.half * m, rx * m, rz * m, 0, 0, Math.PI * 2);
    };
    ctx.globalCompositeOperation = 'destination-out';
    for (const [x, z, ns, ew] of corners) { edge(0, x, z, ns, ew); ctx.fill(); }
    ctx.globalCompositeOperation = 'source-over';
    ctx.strokeStyle = WHITE;
    ctx.lineWidth = 0.14 * m;
    for (const [x, z, ns, ew] of corners) { edge(Math.min(ns.shoulder, ew.shoulder), x, z, ns, ew); ctx.stroke(); }
  });
}

function buildDecals(scene, net) {
  const paint = lambert(WHITE, DECAL);
  const legend = (draw) => lambert('#ffffff', { map: canvasTexture(256, 512, draw), transparent: true, ...DECAL });
  const word = (text) => (ctx, w, h) => {
    ctx.fillStyle = WHITE;
    ctx.scale(1, h / w);
    signText(ctx, text, w / 2, w / 2, 118, w * 0.96);
  };
  const arrow = (kinds) => (ctx, w, h) => {
    ctx.fillStyle = ctx.strokeStyle = WHITE;
    ctx.lineWidth = w * 0.13;
    const c = w / 2;
    ctx.beginPath();
    ctx.moveTo(c, h * 0.97);
    ctx.lineTo(c, kinds.includes('straight') ? h * 0.24 : h * 0.4);
    ctx.stroke();
    const head = (x, y, angle) => {
      ctx.save();
      ctx.translate(x, y);
      ctx.rotate(angle);
      ctx.beginPath();
      ctx.moveTo(0, -h * 0.17);
      ctx.lineTo(w * 0.2, h * 0.04);
      ctx.lineTo(-w * 0.2, h * 0.04);
      ctx.fill();
      ctx.restore();
    };
    if (kinds.includes('straight')) head(c, h * 0.22, 0);
    for (const [kind, side] of [['left', -1], ['right', 1]]) {
      if (!kinds.includes(kind)) continue;
      ctx.beginPath();
      ctx.moveTo(c, h * 0.62);
      ctx.quadraticCurveTo(c, h * 0.42, c + side * w * 0.22, h * 0.42);
      ctx.stroke();
      head(c + side * w * 0.22, h * 0.42, side * Math.PI / 2);
    }
  };
  const materials = {
    stop: legend(word('STOP')), only: legend(word('ONLY')),
    left: legend(arrow(['left'])), through: legend(arrow(['straight'])), throughRight: legend(arrow(['straight', 'right'])),
    crosswalk: lambert('#ffffff', {
      map: canvasTexture(64, 64, (ctx) => { ctx.fillStyle = WHITE; ctx.fillRect(12, 0, 40, 64); }), transparent: true, ...DECAL,
    }),
  };
  materials.crosswalk.map.wrapS = THREE.RepeatWrapping;
  const batches = new Map();
  const put = (material, g) => batches.set(material, [...(batches.get(material) ?? []), g]);

  // Stop lines at the flaggers
  for (const { road, line, back } of net.workZones) {
    put(paint, ribbon(net, road, { s0: line, s1: line + 0.6, left: road.med + 0.2, right: road.med + road.lanes * LANE - 0.1, lift: 0.03, uv: () => [0, 0] }));
    if (back) put(paint, ribbon(net, road, { s0: back - 0.6, s1: back, left: -LANE + 0.1, right: -0.2, lift: 0.03, uv: () => [0, 0] }));
  }
  if (net.rail) {
    const { road, line, back } = net.rail;
    for (const [s0, side] of [[line, 1], [back - 0.6, -1]]) {
      put(paint, ribbon(net, road, { s0, s1: s0 + 0.6, left: side > 0 ? 0.2 : -LANE + 0.1, right: side > 0 ? LANE - 0.1 : -0.2, lift: 0.03, uv: () => [0, 0] }));
    }
    const mark = legend((ctx, w, h) => {
      ctx.strokeStyle = ctx.fillStyle = WHITE;
      ctx.lineWidth = w * 0.09;
      for (const d of [-1, 1]) { ctx.beginPath(); ctx.moveTo(w * 0.08, h * (0.5 - d * 0.42)); ctx.lineTo(w * 0.92, h * (0.5 + d * 0.42)); ctx.stroke(); }
      signText(ctx, 'R', w * 0.18, h * 0.5, w * 0.34);
      signText(ctx, 'R', w * 0.82, h * 0.5, w * 0.34);
    });
    for (const [s0, dir] of [[line - 62, 1], [back + 56, -1]]) {
      if (s0 + 6 > road.length) continue;
      put(mark, ribbon(net, road, {
        s0, s1: s0 + 6, left: dir > 0 ? 0.6 : -LANE + 0.6, right: dir > 0 ? LANE - 0.6 : -0.6, lift: 0.03, step: 2,
        uv: (lat, s) => [dir > 0 ? (lat - 0.6) / (LANE - 1.2) : (-lat - 0.6) / (LANE - 1.2), dir > 0 ? (s - s0) / 6 : 1 - (s - s0) / 6],
      }));
    }
  }
  for (const { road, dir, node } of approaches(net)) {
    // near/far: metres back from the intersection; lateral range as the driver sees it
    const patch = (material, near, far, a, b, repeat = 1) => {
      const [s0, s1] = [fromEnd(road, dir, near), fromEnd(road, dir, far)].sort((p, q) => p - q);
      put(material, ribbon(net, road, {
        s0, s1, left: Math.min(a * dir, b * dir), right: Math.max(a * dir, b * dir), lift: 0.03, step: 2,
        uv: (lat, s) => [((lat * dir - a) / (b - a)) * repeat, (far - (dir > 0 ? road.length - s : s)) / (far - near)],
      }));
    };
    const setback = net.stopSetback(node);
    const first = road.bays ? -road.med + 0.3 : road.med + 0.2;
    patch(paint, setback - 0.6, setback, first, road.med + road.lanes * LANE - 0.1);
    const centre = (lane) => net.laneOffset(road, lane);
    const stencil = (material, lane, near, length, width) => patch(material, near, near + length, centre(lane) - width / 2, centre(lane) + width / 2);
    if (node.control === 'stop') stencil(materials.stop, 0, setback + 4, 2.8, 2.4);
    else {
      patch(materials.crosswalk, 1.4, 4.2, -road.paved + 0.4, road.paved - 0.4, Math.round(road.paved * 1.5));
      if (road.lanes > 1) {
        for (const near of [setback + 6, setback + 42]) {
          stencil(materials.through, 0, near, 4, 1.7);
          stencil(materials.throughRight, 1, near, 4, 1.7);
          if (road.bays) stencil(materials.left, -1, near, 4, 1.7);
        }
        if (road.bays) stencil(materials.only, -1, setback + 18, 3, 2.2);
      }
    }
  }
  for (const [material, parts] of batches) addMesh(scene, mergeGeometries(parts), material);
}

// ---------------------------------------------------------------- signs

const SIGN_FONT = '"Highway Gothic", "Overpass", "Arial Narrow", Arial, Helvetica, sans-serif';

export function signText(ctx, text, x, y, size, maxWidth) {
  ctx.font = `700 ${size}px ${SIGN_FONT}`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(text, x, y, maxWidth);
}

export function polygon(ctx, cx, cy, r, sides, turn) {
  ctx.beginPath();
  for (let i = 0; i < sides; i++) {
    const a = turn + (i / sides) * Math.PI * 2;
    ctx.lineTo(cx + Math.cos(a) * r, cy + Math.sin(a) * r);
  }
  ctx.closePath();
}

export function plate(ctx, w, h, fill, line, radius = 0.06) {
  const r = Math.min(w, h) * radius;
  const inset = Math.min(w, h) * 0.035;
  ctx.fillStyle = fill;
  ctx.beginPath();
  ctx.roundRect(0, 0, w, h, r);
  ctx.fill();
  ctx.strokeStyle = ctx.fillStyle = line;
  ctx.lineWidth = inset * 0.8;
  ctx.beginPath();
  ctx.roundRect(inset, inset, w - inset * 2, h - inset * 2, r * 0.8);
  ctx.stroke();
}

function diamond(symbol, fill = '#ffc20e') {
  return (ctx, w) => {
    const c = w / 2;
    for (const [colour, r] of [['#111', 0.99], [fill, 0.94]]) {
      ctx.fillStyle = colour;
      polygon(ctx, c, c, c * r, 4, 0);
      ctx.fill();
    }
    ctx.fillStyle = ctx.strokeStyle = '#111';
    symbol(ctx, w, c);
  };
}

function upArrow(ctx, w, c, top, bottom) {
  ctx.beginPath();
  for (const [x, y] of [[0, top], [0.08, top + 0.13], [0.03, top + 0.13], [0.03, bottom], [-0.03, bottom], [-0.03, top + 0.13], [-0.08, top + 0.13]]) ctx.lineTo(c + x * w, y * w);
  ctx.fill();
}

export const SIGNS = {
  stop: {
    w: 1.0, h: 1.0, y: 2.6, outline: 8,
    draw(ctx, w) {
      const c = w / 2;
      ctx.fillStyle = '#fff';
      polygon(ctx, c, c, c * 1.08, 8, Math.PI / 8);
      ctx.fill();
      ctx.fillStyle = '#b5121b';
      polygon(ctx, c, c, c, 8, Math.PI / 8);
      ctx.fill();
      ctx.fillStyle = '#fff';
      signText(ctx, 'STOP', c, c * 1.04, w * 0.35, w * 0.8);
    },
  },
  allWay: { w: 0.62, h: 0.26, y: 1.93, draw(ctx, w, h) { plate(ctx, w, h, '#b5121b', '#fff'); signText(ctx, 'ALL WAY', w / 2, h * 0.54, h * 0.5, w * 0.84); } },
  stopAhead: {
    w: 1.25, h: 1.25, y: 2.5, outline: 4,
    draw: diamond((ctx, w, c) => {
      upArrow(ctx, w, c, 0.12, 0.4);
      for (const [fill, r] of [['#fff', 0.2], ['#b5121b', 0.18]]) {
        ctx.fillStyle = fill;
        polygon(ctx, c, w * 0.62, w * r, 8, Math.PI / 8);
        ctx.fill();
      }
    }),
  },
  signalAhead: {
    w: 1.25, h: 1.25, y: 2.5, outline: 4,
    draw: diamond((ctx, w, c) => {
      ctx.beginPath();
      ctx.roundRect(c - w * 0.11, w * 0.24, w * 0.22, w * 0.52, w * 0.04);
      ctx.fill();
      ['#e02020', '#ffc20e', '#1fb34d'].forEach((colour, i) => {
        ctx.fillStyle = colour;
        ctx.beginPath();
        ctx.arc(c, w * (0.33 + i * 0.17), w * 0.065, 0, 7);
        ctx.fill();
      });
    }),
  },
  merge: {
    w: 1.25, h: 1.25, y: 2.5, outline: 4,
    draw: diamond((ctx, w, c) => {
      upArrow(ctx, w, c - w * 0.04, 0.2, 0.78);
      ctx.lineWidth = w * 0.055;
      ctx.beginPath();
      ctx.moveTo(c + w * 0.13, w * 0.74);
      ctx.quadraticCurveTo(c + w * 0.12, w * 0.58, c - w * 0.02, w * 0.48);
      ctx.stroke();
    }),
  },
  laneEnds: { w: 1.25, h: 1.25, y: 2.5, outline: 4, draw: diamond((ctx, w, c) => ['LANE ENDS', 'MERGE', 'LEFT'].forEach((t, i) => signText(ctx, t, c, w * (0.36 + i * 0.15), w * 0.14, w * 0.62))) },
};

const ORANGE = '#ff7a14';
export const words = (lines, fill, size = 0.15) => ({
  w: 1.25, h: 1.25, y: 2.5, outline: 4,
  draw: diamond((ctx, w, c) => lines.forEach((t, i) => signText(ctx, t, c, w * (0.51 + (i - (lines.length - 1) / 2) * size * 1.08), w * size, w * (i % 2 || lines.length === 1 ? 0.8 : 0.56))), fill),
});
const notice = (lines) => ({
  w: 0.95, h: 1.15, y: 2.4,
  draw(ctx, w, h) {
    plate(ctx, w, h, '#fff', '#111');
    lines.forEach((t, i) => signText(ctx, t, w / 2, (h * (i + 1)) / (lines.length + 1), h * 0.2, w * 0.8));
  },
});
export const plaque = (text, fill, ink = '#111') => ({ w: 1.1, h: 0.36, y: 1.4, draw(ctx, w, h) { plate(ctx, w, h, fill, ink); signText(ctx, text, w / 2, h * 0.54, h * 0.44, w * 0.86); } });

/** A leaping deer, drawn as a few strokes. */
function leapingDeer(ctx, w, c) {
  const p = (x, y) => [c + x * w, c + y * w];
  const stroke = (width, ...points) => {
    ctx.lineWidth = w * width;
    ctx.beginPath();
    for (const q of points) ctx.lineTo(...p(...q));
    ctx.stroke();
  };
  ctx.lineCap = ctx.lineJoin = 'round';
  stroke(0.12, [-0.13, 0.03], [0.09, -0.04]);
  stroke(0.07, [0.09, -0.05], [0.17, -0.17]);
  stroke(0.055, [0.17, -0.18], [0.24, -0.14]);
  stroke(0.02, [0.16, -0.19], [0.1, -0.28], [0.12, -0.33]);
  stroke(0.02, [0.11, -0.27], [0.05, -0.29]);
  stroke(0.035, [0.1, 0], [0.21, 0.03], [0.17, 0.11]);
  stroke(0.035, [0.08, 0.01], [0.15, 0.09], [0.09, 0.15]);
  stroke(0.04, [-0.15, 0.04], [-0.2, 0.13], [-0.29, 0.2]);
  stroke(0.035, [-0.12, 0.06], [-0.13, 0.15], [-0.21, 0.24]);
  stroke(0.03, [-0.18, 0], [-0.22, -0.05]);
}
function flaggerSymbol(ctx, w, c) {
  const rect = (x, y, rw, rh) => ctx.fillRect(c + x * w, c + y * w, rw * w, rh * w);
  ctx.beginPath();
  ctx.arc(c - 0.04 * w, c - 0.2 * w, w * 0.055, 0, 7);
  ctx.fill();
  rect(-0.1, -0.13, 0.12, 0.2); rect(-0.1, 0.07, 0.05, 0.2); rect(-0.03, 0.07, 0.05, 0.2);
  rect(0.02, -0.12, 0.13, 0.045); rect(0.14, -0.2, 0.025, 0.36);
  polygon(ctx, c + 0.153 * w, c - 0.22 * w, w * 0.075, 8, Math.PI / 8);
  ctx.fill();
}
const HAZARD_SIGNS = {
  roadWork: words(['ROAD', 'WORK', 'AHEAD'], ORANGE),
  oneLane: words(['ONE LANE', 'ROAD', 'AHEAD'], ORANGE, 0.13),
  laneClosed: words(['RIGHT', 'LANE CLOSED', 'AHEAD'], ORANGE, 0.12),
  flagger: { w: 1.25, h: 1.25, y: 2.5, outline: 4, draw: diamond(flaggerSymbol, ORANGE) },
  fines: plaque('FINES DOUBLE', '#fff'),
  endWork: { w: 1.5, h: 0.75, y: 2.1, draw(ctx, w, h) { plate(ctx, w, h, ORANGE, '#111'); signText(ctx, 'END', w / 2, h * 0.3, h * 0.32, w * 0.8); signText(ctx, 'ROAD WORK', w / 2, h * 0.7, h * 0.32, w * 0.86); } },
  deer: { w: 1.25, h: 1.25, y: 2.7, outline: 4, draw: diamond(leapingDeer) },
  deerPlaque: { ...plaque('DEER CROSSING', '#ffc20e'), w: 1.4, y: 1.62 },
  railroad: {
    w: 1.1, h: 1.1, y: 2.4, outline: 24,
    draw(ctx, w) {
      const c = w / 2;
      for (const [fill, r] of [['#111', 0.5], ['#ffc20e', 0.47]]) { ctx.fillStyle = fill; polygon(ctx, c, c, w * r, 40, 0); ctx.fill(); }
      ctx.strokeStyle = ctx.fillStyle = '#111';
      ctx.lineWidth = w * 0.09;
      for (const d of [-1, 1]) { ctx.beginPath(); ctx.moveTo(c - w * 0.32, c - d * w * 0.32); ctx.lineTo(c + w * 0.32, c + d * w * 0.32); ctx.stroke(); }
      signText(ctx, 'R', w * 0.23, c * 1.02, w * 0.24);
      signText(ctx, 'R', w * 0.77, c * 1.02, w * 0.24);
    },
  },
  yieldOnArrow: {
    w: 1.1, h: 1.3, y: 2.4,
    draw(ctx, w, h) { plate(ctx, w, h, '#fff', '#111'); ['LEFT TURN', 'YIELD ON', 'FLASHING', 'YELLOW', 'ARROW'].forEach((t, i) => signText(ctx, t, w / 2, h * (0.17 + i * 0.17), h * 0.14, w * 0.84)); },
  },
  pass: notice(['PASS', 'WITH', 'CARE']),
  noPass: notice(['DO', 'NOT', 'PASS']),
};

/** Advisory speed for a sharp bend. */
const curveSign = (mph) => ({
  w: 1.25, h: 1.25, y: 2.5, outline: 4,
  draw: diamond((ctx, w, c) => [['CURVE', 0.34, 0.15], [String(mph), 0.54, 0.3], ['MPH', 0.72, 0.12]].forEach(([t, y, size]) => signText(ctx, t, c, w * y, w * size, w * 0.6))),
});

export function limitSign(mph) {
  return {
    w: 0.9, h: 1.12, y: 2.4,
    draw(ctx, w, h) {
      plate(ctx, w, h, '#fff', '#111');
      signText(ctx, 'SPEED', w / 2, h * 0.18, h * 0.17, w * 0.8);
      signText(ctx, 'LIMIT', w / 2, h * 0.36, h * 0.17, w * 0.8);
      signText(ctx, String(mph), w / 2, h * 0.71, h * 0.5, w * 0.8);
    },
  };
}
function reducedAheadSign(mph) {
  return {
    w: 1.25, h: 1.25, y: 2.5, outline: 4,
    draw: diamond((ctx, w, c) => {
      upArrow(ctx, w, c, 0.1, 0.3);
      ctx.fillStyle = '#fff';
      ctx.fillRect(c - w * 0.17, w * 0.34, w * 0.34, w * 0.42);
      ctx.fillStyle = '#111';
      signText(ctx, 'SPEED', c, w * 0.4, w * 0.085);
      signText(ctx, 'LIMIT', c, w * 0.48, w * 0.085);
      signText(ctx, String(mph), c, w * 0.645, w * 0.24);
    }),
  };
}

const WELCOME = {
  MS: { fill: '#16407a', motto: "Birthplace of America's Music", art: magnolia },
  AL: { fill: '#9c1c2b', motto: 'Sweet Home Alabama', art: star(1) },
  TN: { fill: '#1d4a86', motto: 'The Volunteer State', art: star(3) },
  GA: { fill: '#1c6b45', motto: 'The Peach State', art: peach },
};
function magnolia(ctx, x, y, r) {
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2;
    ctx.fillStyle = i % 2 ? '#fffaf0' : '#ece2cf';
    ctx.beginPath();
    ctx.ellipse(x + Math.cos(a) * r * 0.55, y + Math.sin(a) * r * 0.55, r * 0.5, r * 0.27, a, 0, 7);
    ctx.fill();
  }
  ctx.fillStyle = '#e2b63c';
  ctx.beginPath();
  ctx.arc(x, y, r * 0.2, 0, 7);
  ctx.fill();
}
function star(count) {
  return (ctx, x, y, r) => {
    ctx.fillStyle = '#fff';
    const size = count > 1 ? r * 0.42 : r * 0.9;
    for (let k = 0; k < count; k++) {
      const a = -Math.PI / 2 + (k / count) * Math.PI * 2;
      const cx = x + (count > 1 ? Math.cos(a) * r * 0.52 : 0);
      const cy = y + (count > 1 ? Math.sin(a) * r * 0.52 : 0);
      ctx.beginPath();
      for (let i = 0; i < 10; i++) {
        const q = -Math.PI / 2 + (i / 10) * Math.PI * 2;
        const d = i % 2 ? size * 0.4 : size;
        ctx.lineTo(cx + Math.cos(q) * d, cy + Math.sin(q) * d);
      }
      ctx.fill();
    }
  };
}
function peach(ctx, x, y, r) {
  const g = ctx.createRadialGradient(x - r * 0.25, y, r * 0.1, x, y, r);
  g.addColorStop(0, '#ffc98a');
  g.addColorStop(1, '#f0733c');
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.arc(x - r * 0.22, y + r * 0.12, r * 0.6, 0, 7);
  ctx.arc(x + r * 0.22, y + r * 0.12, r * 0.6, 0, 7);
  ctx.fill();
  ctx.fillStyle = '#9fd36b';
  ctx.beginPath();
  ctx.ellipse(x + r * 0.35, y - r * 0.62, r * 0.42, r * 0.17, -0.4, 0, 7);
  ctx.fill();
}
function welcomeSign(state) {
  const { fill, motto, art } = WELCOME[state];
  return {
    w: 6, h: 3, y: 3.2, posts: 2,
    draw(ctx, w, h) {
      plate(ctx, w, h, fill, '#fff');
      art(ctx, w * 0.155, h * 0.5, h * 0.27);
      ctx.fillStyle = '#fff';
      signText(ctx, 'Welcome to', w * 0.62, h * 0.24, h * 0.15, w * 0.6);
      signText(ctx, STATE_NAMES[state], w * 0.62, h * 0.5, h * 0.29, w * 0.66);
      signText(ctx, motto, w * 0.62, h * 0.77, h * 0.12, w * 0.64);
    },
  };
}
const guideSign = (lines) => ({
  w: 3.6, h: 0.5 + lines.length * 0.62, y: 2.7, posts: 2,
  draw(ctx, w, h) {
    plate(ctx, w, h, '#0b5a3c', '#fff');
    lines.forEach((t, i) => signText(ctx, t, w / 2, (h * (i + 1)) / (lines.length + 1), h * (lines.length > 1 ? 0.27 : 0.45), w * 0.88));
  },
});
export const ROAD_CLOSED = { w: 3, h: 0.9, y: 1.1, draw(ctx, w, h) { plate(ctx, w, h, '#fff', '#111'); signText(ctx, 'ROAD CLOSED', w / 2, h * 0.53, h * 0.42, w * 0.86); } };

/** Stands signs beside roads. Call finish() once, when all are up. */
export function signKit(scene, net, solids) {
  const cache = new Map();
  const back = lambert('#9aa0a3', { side: THREE.BackSide });
  const post = lambert('#7d8488');
  const posts = [];
  const faces = (def) => {
    if (!cache.has(def)) {
      const width = def.w > 2 ? 1024 : 512;
      const map = canvasTexture(width, Math.round((width * def.h) / def.w), def.draw);
      const material = reflective(lambert('#ffffff', { map, alphaTest: 0.5, emissive: '#ffffff', emissiveMap: map, emissiveIntensity: 0.18 }));
      const front = new THREE.PlaneGeometry(def.w, def.h);
      const rear = def.outline ? new THREE.CircleGeometry(def.w * 0.51, def.outline, def.outline === 8 ? Math.PI / 8 : 0) : front;
      cache.set(def, { material, front, rear });
    }
    return cache.get(def);
  };
  /** Stand signs at a pose, facing drivers who travel along (dx, dz). */
  const add = (defs, { x, z, dx, dz }) => {
    const group = new THREE.Group();
    group.position.set(x, net.height(x, z), z);
    group.rotation.y = yawTowards(-dx, -dz);
    const [main] = defs;
    for (const def of defs) {
      const { material, front, rear } = faces(def);
      const a = new THREE.Mesh(front, material);
      const b = new THREE.Mesh(rear, back);
      a.position.y = def.y;
      b.position.set(0, def.y, -0.01);
      a.castShadow = true;
      group.add(a, b);
    }
    group.updateMatrixWorld();
    const top = main.y + (main.outline ? 0 : main.h * 0.4);
    if (main === ROAD_CLOSED) solids.push({ x, z, hx: main.w / 2, hz: 0.15, yaw: group.rotation.y, what: 'a barricade' });
    for (const px of main.posts ? [-main.w * 0.32, main.w * 0.32] : [0]) {
      const t = main.posts ? 0.12 : 0.07;
      const foot = new THREE.Vector3(px, 0, -0.06).applyMatrix4(group.matrixWorld);
      if (main !== ROAD_CLOSED) solids.push({ x: foot.x, z: foot.z, hx: t / 2, hz: t / 2, yaw: group.rotation.y, what: 'a sign' });
      posts.push(new THREE.BoxGeometry(t, top + 1, t * 0.7).translate(px, (top - 1) / 2, -0.06).applyMatrix4(group.matrixWorld));
    }
    group.userData.still = { x, z, r: main.w };
    scene.add(group);
  };
  const beside = (road, s, dir, extra = 1.5) => {
    const p = net.sample(road, s);
    const lat = dir > 0 ? net.pavedRight(road, s) + extra : -road.paved - extra;
    return { x: p.x - p.dz * lat, z: p.z + p.dx * lat, dx: p.dx * dir, dz: p.dz * dir };
  };
  const finish = () => { addMesh(scene, mergeGeometries(posts), post).castShadow = true; };
  return { add, beside, finish };
}

function buildSigns(scene, net, solids) {
  const { add, beside, finish } = signKit(scene, net, solids);
  const limits = new Map();
  const limit = (mph, make = limitSign) => {
    const key = `${make.name}${mph}`;
    if (!limits.has(key)) limits.set(key, make(mph));
    return limits.get(key);
  };

  for (const { road, dir, node } of approaches(net)) {
    if (node.control === 'stop') add([SIGNS.stop, SIGNS.allWay], beside(road, fromEnd(road, dir, 1.6), dir, 1.2));
    if (!road.stub) add([node.control === 'stop' ? SIGNS.stopAhead : SIGNS.signalAhead], beside(road, fromEnd(road, dir, 170), dir));
  }
  for (const road of net.roads) {
    const dirs = road.oneWay ? [1] : [1, -1];
    for (const dir of dirs) {
      if (road.ends[dir > 0 ? 0 : 1]) { // posted just after the intersection
        const early = dir > 0 && net.borders.some((b) => b.road === road.id && b.s > 40 && b.s < 150);
        const after = early ? 160 : 55; // never in front of a welcome sign
        const s = dir > 0 ? after : road.length - after;
        add([limit(net.limitAt(road, s))], beside(road, s, dir));
      }
      road.limits.forEach(([from, mph], i) => {
        const before = road.limits[i - 1]?.[1];
        if (!before) return;
        const [now, then] = dir > 0 ? [mph, before] : [before, mph];
        add([limit(now)], beside(road, from, dir));
        const warnAt = from - dir * 130;
        if (now < then && warnAt > 20 && warnAt < road.length - 20) add([limit(now, reducedAheadSign)], beside(road, warnAt, dir));
      });
    }
    if (road.length > 1200 && !road.accel) for (const s of [1100, 1650]) add([limit(net.limitAt(road, s))], beside(road, s, 1));
    // Barricade where a side road (or the unused end of the interstate) stops
    [[0, -1], [1, 1]].forEach(([end, dir]) => {
      if (road.ends[end] || road.type === 'ramp') return;
      const s = end ? road.length - 6 : 6;
      const p = net.sample(road, s);
      for (const lat of road.lanes > 1 ? [-5.5, 0, 5.5] : [-2, 2]) {
        add([ROAD_CLOSED], { x: p.x - p.dz * lat, z: p.z + p.dx * lat, dx: p.dx * dir, dz: p.dz * dir });
      }
    });
  }

  for (const road of net.roads) {
    if (road.passing) {
      const { from, to } = road.passing;
      add([HAZARD_SIGNS.pass], beside(road, from, 1));
      add([HAZARD_SIGNS.noPass], beside(road, to, 1));
      add([HAZARD_SIGNS.pass], beside(road, to, -1));
      add([HAZARD_SIGNS.noPass], beside(road, from, -1));
    }
  }
  for (const { road, line, back, end, divided } of net.workZones) {
    for (const [at, dir, far] of [[line, 1, end], [back, -1, line]]) {
      if (at === null) continue;
      add([HAZARD_SIGNS.roadWork, HAZARD_SIGNS.fines], beside(road, at - dir * 150, dir));
      add([divided ? HAZARD_SIGNS.laneClosed : HAZARD_SIGNS.oneLane], beside(road, at - dir * 115, dir));
      add([HAZARD_SIGNS.flagger], beside(road, at - dir * 85, dir));
      add([HAZARD_SIGNS.endWork], beside(road, far + dir * 45, dir));
      const spot = flaggerSpot(net, road, at, dir);
      solids.push({ x: spot.x, z: spot.z, hx: 0.25, hz: 0.25, height: 2, what: 'the flagger' });
    }
  }
  for (const { road: id, sign } of DEER_ZONES) {
    add([HAZARD_SIGNS.deer, HAZARD_SIGNS.deerPlaque], beside(net.road[id], sign, 1));
    if (!net.road[id].med) add([HAZARD_SIGNS.deer, HAZARD_SIGNS.deerPlaque], beside(net.road[id], 560, -1));
  }

  const { interstate } = net.road;
  const { accel } = interstate;
  add([limit(65)], beside(interstate, accel.from + 60, 1));
  add([SIGNS.merge], beside(net.road['on-ramp'], 330, 1));
  add([SIGNS.laneEnds], beside(interstate, accel.taper - 110, 1));
  for (const { from, mph } of interstate.curves) add([curveSign(mph)], beside(interstate, from - 45, 1));
  const { rail } = net;
  for (const [line, dir] of [[rail.line, 1], [rail.back, -1]]) if (line - dir * 150 < rail.road.length) add([HAZARD_SIGNS.railroad], beside(rail.road, line - dir * 150, dir));
  for (const { road, dir, node, arm } of approaches(net)) {
    if (!road.stub && TrafficLights.hasArrow(node, arm)) add([HAZARD_SIGNS.yieldOnArrow], beside(road, fromEnd(road, dir, 32), dir));
  }
  add([guideSign(['Foothills', 'Parkway'])], beside(interstate, 1225, 1, 3));
  add([guideSign(['Interstate East'])], beside(net.road['county-12'], 560, 1, 2.5));

  net.borders.forEach(({ state, from, road: id, s }) => {
    const road = net.road[id];
    add([welcomeSign(state)], beside(road, s, 1, 4.6));
    if (!road.oneWay) add([welcomeSign(from)], beside(road, s, -1, 4.6));
  });
  finish();
}

// ---------------------------------------------------------------- traffic lights

function buildSignals(scene, net, solids) {
  const COLORS = { red: '#ff2a1c', yellow: '#ffc21a', flash: '#ffc21a', green: '#22e06a' };
  const arrowMap = canvasTexture(64, 64, (ctx) => {
    ctx.fillStyle = '#000';
    ctx.fillRect(0, 0, 64, 64);
    ctx.fillStyle = '#fff';
    ctx.beginPath();
    for (const [x, y] of [[8, 32], [32, 10], [32, 24], [56, 24], [56, 40], [32, 40], [32, 54]]) ctx.lineTo(x, y);
    ctx.fill();
  });
  const lamp = (color, map = null) => new THREE.MeshBasicMaterial({ color, map, toneMapped: false });
  const lit = Object.fromEntries(Object.entries(COLORS).map(([k, c]) => [k, { through: lamp(c), left: lamp(c, arrowMap) }]));
  const dark = lamp('#171a1c');
  const housing = [];
  const steel = [];
  const disc = new THREE.CircleGeometry(0.27, 18);
  const heads = [];
  const matrix = new THREE.Matrix4();

  for (const { road, dir, node, arm } of approaches(net)) {
    if (node.control !== 'signal') continue;
    const end = net.sample(road, fromEnd(road, dir, 0));
    const f = { x: end.dx * dir, z: end.dz * dir };
    // Local frame: origin at the far side of the intersection, +z facing the driver, +x to their right
    const frame = new THREE.Object3D();
    const reach = node.half - 1;
    frame.position.set(node.x + f.x * reach, node.h, node.z + f.z * reach);
    frame.rotation.y = yawTowards(-f.x, -f.z);
    frame.updateMatrixWorld();
    const place = (g) => g.applyMatrix4(frame.matrixWorld);
    const poleX = Math.max(13.5, ...Object.values(node.arms).map((a) => a.road.paved + 2)); // clear of the widest road
    const foot = new THREE.Vector3(poleX, 0, 0).applyMatrix4(frame.matrixWorld);
    solids.push({ x: foot.x, z: foot.z, hx: 0.17, hz: 0.17, what: 'a traffic light pole' });
    const lanes = [];
    for (let i = 0; i < Math.max(2, road.lanes); i++) lanes.push(['through', road.lanes > 1 ? net.laneOffset(road, i) : 0.6 + i * 2.4]);
    if (TrafficLights.hasArrow(node, arm)) lanes.push(['left', road.bays ? -1.1 : -1.8]); // off center, clear of the oncoming side's
    const tip = Math.min(...lanes.map(([, x]) => x)) - 0.8;
    steel.push(place(new THREE.CylinderGeometry(0.11, 0.17, 7.6, 8).translate(poleX, 3.3, 0)));
    steel.push(place(new THREE.CylinderGeometry(0.07, 0.1, poleX - tip, 6).rotateZ(Math.PI / 2).translate((poleX + tip) / 2, 6.8, 0)));
    for (const [move, x] of lanes) {
      // A left arrow has a fourth lamp: the flashing one, under the steady yellow.
      const colors = move === 'left' ? ['red', 'yellow', 'flash', 'green'] : ['red', 'yellow', 'green'];
      const tall = 0.14 + 0.62 * colors.length;
      const middle = 7.1 - tall / 2;
      housing.push(place(new THREE.BoxGeometry(0.72, tall, 0.24).translate(x, middle, 0.12)));
      housing.push(place(new THREE.BoxGeometry(1.1, tall + 0.4, 0.03).translate(x, middle, 0)));
      const lamps = colors.map((color, i) => {
        const mesh = new THREE.Mesh(disc, dark);
        mesh.applyMatrix4(matrix.multiplyMatrices(frame.matrixWorld, new THREE.Matrix4().makeTranslation(x, 6.72 - i * 0.62, 0.25)));
        scene.add(mesh);
        return { color, mesh };
      });
      heads.push({ node, arm, move, lamps, f });
    }
  }
  addMesh(scene, mergeGeometries(housing), lambert('#1c1f21')).castShadow = true;
  addMesh(scene, mergeGeometries(steel), lambert('#8b9194')).castShadow = true;
  const glow = (glows, { x, z }) => {
    for (const { lamps, f } of heads) {
      for (const { color, mesh } of lamps) {
        const p = mesh.position;
        if (mesh.material !== dark && Math.hypot(p.x - x, p.z - z) < 420) glows.add(p.x, p.y, p.z, COLORS[color], 2.4, 0.9, -f.x, -f.z);
      }
    }
  };
  const refresh = () => {
    for (const { node, arm, move, lamps } of heads) {
      let now = net.lights.color(node, arm, move);
      if (now === 'flash' && !net.lights.blink(node)) now = null;
      for (const { color, mesh } of lamps) mesh.material = color === now ? lit[color][move] : dark;
    }
  };
  return { refresh, glow };
}

// ---------------------------------------------------------------- vegetation

export function tinted(g, color) {
  const c = new THREE.Color(color);
  const flat = g.index ? g.toNonIndexed() : g;
  const { count } = flat.attributes.position;
  const data = new Float32Array(count * 3);
  for (let i = 0; i < count; i++) data.set([c.r, c.g, c.b], i * 3);
  flat.setAttribute('color', new THREE.BufferAttribute(data, 3));
  flat.deleteAttribute('uv');
  flat.computeVertexNormals();
  return flat;
}
const blob = (r, x, y, z, squash, color) => tinted(new THREE.IcosahedronGeometry(r, r > 2.4 ? 1 : 0).scale(1, squash, 1).translate(x, y, z), color);
const trunk = (bottom, top, h, color) => tinted(new THREE.CylinderGeometry(top, bottom, h + 1, 5, 1, true).translate(0, h / 2 - 0.5, 0), color);

export const TREES = {
  // Loblolly: a tall bare trunk with a rounded crown up high
  pine: () => mergeGeometries([trunk(0.32, 0.18, 14, '#7a5440'), blob(2.6, 0.3, 14.2, 0, 1.0, '#3d6a33'), blob(2.1, -1.0, 11.8, 0.6, 0.7, '#35602d'), blob(1.7, 1.1, 10.4, -0.5, 0.65, '#2f5729')]),
  oak: () => mergeGeometries([trunk(0.42, 0.28, 4.5, '#5f4a38'), blob(3.4, 0, 6.8, 0, 0.8, '#4d7a34'), blob(2.3, 2.1, 5.6, 0.7, 0.75, '#456f2f'), blob(2.2, -1.8, 6.0, -1.0, 0.8, '#568440')]),
  hickory: () => mergeGeometries([trunk(0.34, 0.2, 6, '#5a4b3d'), blob(2.7, 0, 8.6, 0, 1.35, '#3f7a30'), blob(1.8, 1.0, 6.4, 0.8, 0.9, '#4b8838')]),
  cedar: () => mergeGeometries([trunk(0.2, 0.15, 1.5, '#5a4336'), tinted(new THREE.ConeGeometry(1.7, 6.5, 7).translate(0, 4.2, 0), '#33582f')]),
  myrtle: () => mergeGeometries([trunk(0.16, 0.12, 2.2, '#8a705c'), blob(1.6, 0, 3.4, 0, 0.9, '#5d8c3e'), blob(1.1, 0.2, 4.3, 0.1, 0.7, '#d9628c')]),
  bush: () => mergeGeometries([blob(1.1, 0, 0.5, 0, 0.75, '#5f8138'), blob(0.8, 0.9, 0.35, 0.4, 0.7, '#547533')]),
};
/** Species mix [kind, share], and how thickly each state is wooded near and far. */
const FORESTS = {
  MS: { near: 0.42, far: 0.12, mix: [['pine', 0.86], ['oak', 0.94], ['bush', 1]] },
  AL: { near: 0.24, far: 0.13, mix: [['pine', 0.45], ['oak', 0.7], ['cedar', 0.85], ['bush', 1]] },
  TN: { near: 0.3, far: 0.17, mix: [['hickory', 0.5], ['oak', 0.8], ['cedar', 0.92], ['bush', 1]] },
  GA: { near: 0.1, far: 0.1, mix: [['oak', 0.35], ['pine', 0.6], ['myrtle', 0.85], ['bush', 1]] },
};

/** Trunk radius at bumper height; bushes give way. */
const TRUNKS = { pine: 0.3, oak: 0.4, hickory: 0.32, cedar: 0.3, myrtle: 0.16 };

function buildTrees(scene, net, blocked, solids) {
  const rnd = random(42);
  const { minX, minZ, nx, nz, step, out } = net.terrain;
  const chunks = new Map();
  const woods = DEER_ZONES.flatMap(({ road, from, to }) => [from, (from + to) / 2, to, to + 120].map((s) => net.sample(net.road[road], s)));
  for (let j = 1; j < nz - 1; j++) {
    for (let i = 1; i < nx - 1; i++) {
      const o = out[j * nx + i];
      if (o < 11 || o > 150) continue;
      const x = minX + (i + rnd() - 0.5) * step;
      const z = minZ + (j + rnd() - 0.5) * step;
      const roll = rnd();
      const w = stateWeights(x, z);
      let pick = rnd();
      const state = STATES.find((s) => (pick -= w[s]) <= 0) ?? 'MS';
      const forest = FORESTS[state];
      const field = rolling(x * 1.9 + 50, z * 1.9); // same fields the ground is coloured with
      const wooded = o < 60 && woods.some((p) => Math.hypot(p.x - x, p.z - z) < 110); // deer country
      if (field > 0.3 && !wooded && state !== 'TN' && roll > 0.02) continue;
      if (roll > (wooded ? 0.42 : o < 45 ? forest.near : forest.far) || blocked(x, z)) continue;
      const species = rnd();
      const kind = forest.mix.find(([, share]) => species <= share)[0];
      if (net.clearance(x, z) < 10 || Math.abs(z - net.rail.z) < 8) continue; // the railroad keeps its line clear
      const key = `${kind}|${Math.floor(x / CHUNK)}|${Math.floor(z / CHUNK)}`;
      if (!chunks.has(key)) chunks.set(key, []);
      const scale = 0.75 + rnd() * 0.55;
      if (TRUNKS[kind]) solids.push({ x, z, hx: TRUNKS[kind] * scale, hz: TRUNKS[kind] * scale, what: 'a tree' });
      chunks.get(key).push({ x, z, y: net.terrainHeight(x, z), scale, turn: rnd() * 6.3, tint: 0.82 + rnd() * 0.36 });
    }
  }
  const material = growing(lambert('#ffffff', { vertexColors: true, flatShading: true }));
  const shapes = Object.fromEntries(Object.entries(TREES).map(([k, make]) => [k, make()]));
  const matrix = new THREE.Matrix4();
  const turn = new THREE.Quaternion();
  const color = new THREE.Color();
  for (const [key, spots] of chunks) {
    const mesh = new THREE.InstancedMesh(shapes[key.split('|')[0]], material, spots.length);
    spots.forEach((s, i) => {
      turn.setFromAxisAngle(up, s.turn);
      mesh.setMatrixAt(i, matrix.compose(new THREE.Vector3(s.x, s.y, s.z), turn, new THREE.Vector3(s.scale, s.scale, s.scale)));
      mesh.setColorAt(i, color.setScalar(s.tint));
    });
    mesh.castShadow = true;
    mesh.computeBoundingSphere();
    keepStill(mesh);
    scene.add(mesh);
  }
}

/** Instances rise out of the ground over the last stretch before the cut-off, so nothing pops in. */
function growing(material) {
  material.onBeforeCompile = (shader) => {
    shader.vertexShader = shader.vertexShader.replace('#include <begin_vertex>', `#include <begin_vertex>
      #ifdef USE_INSTANCING
        transformed *= 1.0 - smoothstep(${(DETAIL_DISTANCE * 0.8).toFixed(1)}, ${DETAIL_DISTANCE.toFixed(1)}, distance((modelMatrix * instanceMatrix[3]).xyz, cameraPosition));
      #endif`);
  };
  return material;
}

/** Mark something that never moves, so that it is skipped when far away. */
function keepStill(object) {
  const { center, radius } = object.boundingSphere ?? new THREE.Box3().setFromObject(object).getBoundingSphere(new THREE.Sphere());
  object.userData.still = { x: center.x, z: center.z, r: radius };
}

// ---------------------------------------------------------------- utility poles

const POLE_GAP = 45; // m
const POLE_RUN = 5; // poles drawn or skipped together
const WIRES = [[-1.05, 8.75], [0, 9.25], [1.05, 8.75]]; // [across the road, height]

/** A power line along the left side of the two-lane roads: instanced poles and sagging wires. */
function buildPoles(scene, net, solids) {
  const shape = mergeGeometries([
    tinted(new THREE.CylinderGeometry(0.11, 0.17, 10, 7).translate(0, 4.2, 0), '#6b5644'),
    tinted(new THREE.BoxGeometry(0.12, 0.14, 2.4).translate(0, 8.55, 0), '#5d4a3a'),
    ...WIRES.map(([z, y]) => tinted(new THREE.CylinderGeometry(0.05, 0.07, 0.2, 6).translate(0, y - 0.1, z), '#9fb0b4')),
  ]);
  const wood = growing(lambert('#ffffff', { vertexColors: true }));
  const cable = new THREE.LineBasicMaterial({ color: '#2b2e30' });
  const matrix = new THREE.Matrix4();
  for (const road of net.route.filter((r) => r.type === 'rural')) {
    const line = [];
    for (let s = 40; s < road.length - 30; s += POLE_GAP) {
      const p = net.sample(road, s);
      const lat = -road.paved - 7.5;
      const x = p.x - p.dz * lat;
      const z = p.z + p.dx * lat;
      const crowded = net.near(x, z).some((hit) => hit.road !== road && hit.out < 4) || Math.abs(z - net.rail.z) < 9
        || solids.some((o) => Math.hypot(o.x - x, o.z - z) < Math.max(o.hx, o.hz) + 1.5);
      line.push(crowded ? null : { x, z, y: net.height(x, z), yaw: -Math.atan2(p.dz, p.dx) });
    }
    const end = ({ x, y, z, yaw }, [across, up]) => [x + across * Math.sin(yaw), y + up, z + across * Math.cos(yaw)];
    for (let i = 0; i < line.length; i += POLE_RUN) {
      const run = line.slice(i, i + POLE_RUN).filter(Boolean);
      if (!run.length) continue;
      const mesh = new THREE.InstancedMesh(shape, wood, run.length);
      run.forEach((p, k) => {
        mesh.setMatrixAt(k, matrix.makeRotationY(p.yaw).setPosition(p.x, p.y, p.z));
        solids.push({ x: p.x, z: p.z, hx: 0.17, hz: 0.17, what: 'a utility pole' });
      });
      mesh.castShadow = true;
      mesh.computeBoundingSphere();
      keepStill(mesh);
      const points = [];
      for (let k = i; k < i + POLE_RUN; k++) { // to the next pole, the next run's first included
        if (!line[k] || !line[k + 1]) continue;
        for (const wire of WIRES) {
          const [a, b] = [end(line[k], wire), end(line[k + 1], wire)];
          const at = (t) => a.map((v, j) => v + (b[j] - v) * t - (j === 1 ? 3.2 * t * (1 - t) : 0));
          for (let q = 0; q < 6; q++) points.push(...at(q / 6), ...at((q + 1) / 6));
        }
      }
      scene.add(mesh);
      if (!points.length) continue;
      const wires = new THREE.LineSegments(new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute(points, 3)), cable);
      keepStill(wires);
      scene.add(wires);
    }
  }
}

// ---------------------------------------------------------------- buildings

/** [road, s, side (1 = right of travel), setback, width, depth, height, style, name] */
const BUILDINGS = [
  ['delta-hwy', 330, -1, 45, 16, 11, 6, 'barn'],
  ['pine-rd', 300, 1, 40, 12, 9, 4, 'house'],
  ['us82', 1300, 1, 42, 16, 11, 6, 'barn'],
  ['us82', 1750, -1, 38, 12, 9, 4, 'house'],
  ['red-clay-rd', 655, 1, 11, 15, 12, 5, 'brick', 'FEED & SEED'],
  ['red-clay-rd', 685, -1, 11, 14, 12, 5.5, 'brick', 'HARDWARE'],
  ['red-clay-rd', 720, 1, 11, 13, 12, 6.5, 'brick', 'DRUGS'],
  ['red-clay-rd', 740, 1, 11, 13, 12, 5, 'cream', "MAE'S DINER"],
  ['red-clay-rd', 755, -1, 11, 18, 12, 7, 'brick', 'FIRST BANK'],
  ['red-clay-rd', 800, -1, 11, 14, 12, 5, 'cream', 'BARBER SHOP'],
  ['red-clay-rd', 800, 1, 11, 16, 12, 6, 'brick', 'BAIT & TACKLE'],
  ['county-12', 45, 1, 11, 16, 12, 5.5, 'brick', 'TOWN HALL'],
  ['county-12', 50, -1, 11, 14, 12, 5, 'cream', 'BBQ'],
  ['county-12', 100, 1, 13, 12, 9, 4, 'house'],
  ['county-12', 110, -1, 13, 12, 9, 4, 'house'],
  ['county-12', 150, 1, 14, 12, 9, 4, 'house'],
  ['interstate', 1950, -1, 45, 16, 11, 6, 'barn'],
  ['peach-pkwy', 130, 1, 32, 60, 22, 6.5, 'mall', 'PEACH PLAZA'],
  ['peach-pkwy', 270, -1, 32, 46, 22, 7, 'mall', 'FURNITURE'],
  ['peach-pkwy', 290, 1, 30, 40, 20, 6, 'mall', 'GROCERY'],
  ['mall-blvd', 170, -1, 34, 70, 26, 8, 'mall', 'DOGWOOD MALL'],
  ['mall-blvd', 330, 1, 30, 44, 20, 6, 'mall', 'TIRES & BRAKES'],
  ['mall-blvd', 330, -1, 30, 40, 20, 6, 'mall', 'OUTLET SHOES'],
  ['dogwood-dr', 130, -1, 30, 48, 20, 6, 'mall', 'PEACHTREE CENTER'],
  ['dogwood-dr', 300, 1, 30, 44, 20, 6, 'mall', 'BURGERS'],
  ['dogwood-dr', 310, -1, 30, 44, 20, 6.5, 'mall', 'HOME & GARDEN'],
];
const STYLES = {
  brick: { wall: '#9a4f3a', trim: '#e8dfcf', roof: '#4a4543' },
  cream: { wall: '#ddcda6', trim: '#7a3329', roof: '#5a5450' },
  mall: { wall: '#d3c3a8', trim: '#8c4a34', roof: '#77736c' },
  barn: { wall: '#8e2f25', trim: '#f1ece0', roof: '#6d7276' },
  house: { wall: '#eceae2', trim: '#4a5a66', roof: '#4d4a48' },
};

/** lit: only the light that comes out of it at night. */
function facade(style, name, w, h, lit = false) {
  const { wall, trim } = lit ? { wall: '#000000', trim: '#000000' } : STYLES[style];
  const wide = lit ? 512 : 1024;
  return canvasTexture(wide, Math.round((wide * h) / w), (ctx, W, H) => {
    const m = W / w;
    const glass = lit ? '#ffc877' : '#33454f';
    ctx.fillStyle = wall;
    ctx.fillRect(0, 0, W, H);
    const box = (fill, x, y, bw, bh) => { ctx.fillStyle = fill; ctx.fillRect(x * m, H - (y + bh) * m, bw * m, bh * m); };
    if (style === 'barn') {
      box(trim, w / 2 - 2.4, 0, 4.8, 4.2);
      box(wall, w / 2 - 2.1, 0, 4.2, 3.9);
      ctx.strokeStyle = trim;
      ctx.lineWidth = 0.25 * m;
      ctx.beginPath();
      ctx.moveTo((w / 2 - 2.1) * m, H); ctx.lineTo((w / 2 + 2.1) * m, H - 3.9 * m);
      ctx.moveTo((w / 2 + 2.1) * m, H); ctx.lineTo((w / 2 - 2.1) * m, H - 3.9 * m);
      ctx.stroke();
      return;
    }
    if (style === 'house') {
      box(trim, w / 2 - 0.6, 0, 1.2, 2.3);
      for (const x of [1.6, w - 3.2]) box(glass, x, 1.1, 1.6, 1.5);
      return;
    }
    const bays = Math.round(w / 4.5);
    for (let i = 0; i < bays; i++) box(lit && (i * 7 + name.length) % 3 === 0 ? '#5a4022' : glass, (i + 0.12) * (w / bays), 0.5, (w / bays) * 0.76, 2.2);
    box(trim, 0, 3, w, 0.35);
    box(trim, 0, h - 0.4, w, 0.4);
    ctx.fillStyle = lit ? '#ffe2b8' : trim;
    const size = Math.min(1.5, h - 4.1) * m;
    signText(ctx, name, W / 2, H - ((h - 0.4 + 3.35) / 2) * m, size, W * 0.85);
  });
}

function buildBuildings(scene, net, solids) {
  const footprints = [];
  const lots = [];
  const stripes = [];
  for (const [id, s, side, setback, w, d, h, style, name] of BUILDINGS) {
    const road = net.road[id];
    const p = net.sample(road, s);
    const lat = side * ((side > 0 ? net.pavedRight(road, s) : road.paved) + setback + d / 2);
    const x = p.x - p.dz * lat;
    const z = p.z + p.dx * lat;
    const toRoad = { x: p.dz * side, z: -p.dx * side };
    const group = new THREE.Group();
    group.rotation.y = yawTowards(toRoad.x, toRoad.z);
    group.position.set(x, 0, z);
    group.updateMatrixWorld();
    let base = Infinity;
    let top = -Infinity;
    for (const [lx, lz] of [[-w / 2, -d / 2], [w / 2, -d / 2], [-w / 2, d / 2], [w / 2, d / 2]]) {
      const q = new THREE.Vector3(lx, 0, lz).applyMatrix4(group.matrixWorld);
      const y = net.terrainHeight(q.x, q.z);
      base = Math.min(base, y);
      top = Math.max(top, y);
    }
    group.position.y = top + 0.05;
    footprints.push({ x, z, r: Math.hypot(w, d) / 2 + 4 + (style === 'mall' ? 10 : 0) });
    const { wall, roof } = STYLES[style];
    const wallMat = lambert(wall);
    const roofMat = lambert(roof);
    const front = lambert('#ffffff', { map: facade(style, name, w, h) });
    const body = new THREE.Mesh(new THREE.BoxGeometry(w, h, d).translate(0, h / 2, 0), [wallMat, wallMat, roofMat, wallMat, front, wallMat]);
    if (style !== 'barn') litAtNight(body, () => lambert('#ffffff', { map: front.map, emissive: '#ffffff', emissiveMap: facade(style, name, w, h, true), emissiveIntensity: 0.85 }), 4);
    const footing = new THREE.Mesh(new THREE.BoxGeometry(w + 0.2, top - base + 1.2, d + 0.2).translate(0, -(top - base + 1.2) / 2, 0), lambert('#9a948a'));
    group.add(body, footing);
    if (style === 'barn' || style === 'house') {
      const rise = style === 'barn' ? 3.6 : 2;
      const gable = new THREE.Shape([[-w / 2 - 0.5, 0], [w / 2 + 0.5, 0], [0, rise]].map(([a, b]) => new THREE.Vector2(a, b)));
      group.add(new THREE.Mesh(new THREE.ExtrudeGeometry(gable, { depth: d + 0.8, bevelEnabled: false }).translate(0, h, -d / 2 - 0.4), roofMat));
    }
    for (const mesh of group.children) mesh.castShadow = mesh.receiveShadow = true;
    keepStill(group);
    scene.add(group);
    solids.push({ x, z, hx: w / 2, hz: d / 2, yaw: group.rotation.y, height: h, what: 'a building' });

    if (style === 'mall') { // parking lot between the shops and the road, draped on the ground
      lots.push(drape(net, road, s - w / 2 - 6, s + w / 2 + 6, side, road.paved + 8, road.paved + setback + 1));
      for (let q = s - w / 2; q <= s + w / 2; q += 2.8) stripes.push(drape(net, road, q, q + 0.12, side, road.paved + setback - 8, road.paved + setback - 3, 0.05));
    }
  }
  addMesh(scene, mergeGeometries(lots), lambert('#5b5c5f'));
  addMesh(scene, mergeGeometries(stripes), lambert(WHITE, DECAL));

  // Water tower over the Alabama town
  const at = net.lanePose(net.road['red-clay-rd'], 770, 1);
  const tx = at.x;
  const tz = at.z + 48;
  const ty = net.terrainHeight(tx, tz);
  const tower = mergeGeometries([
    ...[[-3, -3], [3, -3], [3, 3], [-3, 3]].map(([a, b]) => new THREE.CylinderGeometry(0.18, 0.22, 21, 6).translate(a, 9.5, b)),
    new THREE.CylinderGeometry(4.6, 4.6, 5, 18).translate(0, 22, 0),
    new THREE.ConeGeometry(4.8, 2.2, 18).translate(0, 25.6, 0),
    new THREE.SphereGeometry(4.6, 18, 8, 0, Math.PI * 2, Math.PI / 2, Math.PI / 2).scale(1, 0.4, 1).translate(0, 19.5, 0),
  ]);
  const tank = addMesh(scene, tower, lambert('#dfe5e6'));
  tank.position.set(tx, ty, tz);
  tank.castShadow = true;
  for (const [a, b] of [[-3, -3], [3, -3], [3, 3], [-3, 3]]) solids.push({ x: tx + a, z: tz + b, hx: 0.22, hz: 0.22, what: 'the water tower' });
  footprints.push({ x: tx, z: tz, r: 9 });
  return (x, z) => footprints.some((f) => Math.hypot(x - f.x, z - f.z) < f.r);
}

/** Sheet between two lateral offsets that hugs the ground. */
function drape(net, road, s0, s1, side, a, b, lift = 0.06) {
  const rows = Math.max(1, Math.ceil((s1 - s0) / 4));
  const cols = Math.max(1, Math.ceil((b - a) / 4));
  const position = [];
  const index = [];
  for (let i = 0; i <= rows; i++) {
    const p = net.sample(road, s0 + ((s1 - s0) * i) / rows);
    for (let c = 0; c <= cols; c++) {
      const lat = side * (a + ((b - a) * c) / cols);
      const x = p.x - p.dz * lat;
      const z = p.z + p.dx * lat;
      position.push(x, net.height(x, z) + lift, z);
      if (i && c) {
        const q = i * (cols + 1) + c;
        const r = q - cols - 1;
        if (side > 0) index.push(r - 1, r, q - 1, r, q, q - 1);
        else index.push(r - 1, q - 1, r, r, q - 1, q);
      }
    }
  }
  return geometry(position, index);
}

// ---------------------------------------------------------------- work zones

/** A roller and a dump truck parked behind the cones. */
function buildWorkSites(scene, net, solids) {
  const parts = [];
  for (const { road, shut } of net.workZones) {
    const lat = road.paved - 1.6;
    const place = (s, long, pieces) => {
      const p = net.sample(road, s);
      const x = p.x - p.dz * lat;
      const z = p.z + p.dx * lat;
      const yaw = -Math.atan2(p.dz, p.dx);
      for (const [g, color] of pieces) {
        const c = new THREE.Color(color);
        const flat = g.index ? g.toNonIndexed() : g;
        flat.setAttribute('color', new THREE.Float32BufferAttribute(Array.from({ length: flat.attributes.position.count }, () => [c.r, c.g, c.b]).flat(), 3));
        parts.push(flat.rotateY(yaw).translate(x, p.h, z));
      }
      solids.push({ x, z, hx: long / 2, hz: 1.05, yaw, height: 2.5, what: 'construction equipment' });
    };
    const box = (w, h, d, x, y, z) => new THREE.BoxGeometry(w, h, d).translate(x, y, z);
    const roll = (r, w, x) => new THREE.CylinderGeometry(r, r, w, 16).rotateX(Math.PI / 2).translate(x, r, 0);
    const yellow = '#f0a818';
    place(shut[0] + 18, 4.2, [
      [roll(0.65, 1.8, 1.3), '#6d7175'], [roll(0.65, 1.7, -1.2), '#1b1c1e'], [box(2.2, 0.6, 1.4, -0.7, 1.25, 0), yellow],
      [box(1.5, 0.25, 0.3, 1.0, 1.3, 0), yellow], [box(1.3, 0.08, 1.5, -0.4, 2.45, 0), yellow],
      [box(0.08, 0.9, 0.08, 0.15, 2, 0.65), '#222'], [box(0.08, 0.9, 0.08, 0.15, 2, -0.65), '#222'], [box(0.08, 0.9, 0.08, -0.95, 2, 0.65), '#222'], [box(0.08, 0.9, 0.08, -0.95, 2, -0.65), '#222'],
    ]);
    place(shut[0] + 40, 6.6, [
      [roll(0.5, 2.05, 2.2), '#1b1c1e'], [roll(0.5, 2.05, -1.3), '#1b1c1e'], [roll(0.5, 2.05, -2.4), '#1b1c1e'],
      [box(6.4, 0.25, 1.1, 0, 0.85, 0), '#2a2c2e'], [box(1.7, 1.5, 2.05, 2.3, 1.7, 0), yellow], [box(0.06, 0.6, 1.8, 3.16, 2.05, 0), '#26343d'],
      [box(4.1, 1.1, 2.1, -1.1, 1.6, 0), '#c98a10'], [box(3.8, 0.3, 1.8, -1.1, 2.2, 0), '#5a4a3a'],
    ]);
  }
  for (const g of parts) g.deleteAttribute('uv');
  addMesh(scene, mergeGeometries(parts), lambert('#ffffff', { vertexColors: true })).castShadow = true;
}

// ---------------------------------------------------------------- sky

const CLEAR = { fog: new THREE.Color(HAZE), near: 180, far: VIEW_DISTANCE - 40, sun: 2.6, sky: 1.5 };
const STORM = { fog: new THREE.Color('#6d777d'), near: 40, far: 430, sun: 0.35, sky: 0.8 };
const DARK = { fog: new THREE.Color('#0c1526'), near: 60, far: 700, sun: 0.75, sky: 0.42 };
const DARK_STORM = { fog: new THREE.Color('#0a0f17'), near: 30, far: 400, sun: 0.05, sky: 0.5 };

/** A ceiling of storm cloud that fades in over the blue sky. */
function buildClouds(scene) {
  const map = canvasTexture(1024, 512, (ctx, w, h) => {
    const rnd = random(11);
    const g = ctx.createLinearGradient(0, 0, 0, h);
    g.addColorStop(0, '#39424a');
    g.addColorStop(0.36, '#4d575e');
    g.addColorStop(0.5, '#6d777d');
    g.addColorStop(1, '#6d777d');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, w, h);
    for (let i = 0; i < 260; i++) {
      const x = rnd() * w;
      const y = rnd() * h * 0.44;
      const r = 20 + rnd() * 60;
      ctx.fillStyle = rnd() < 0.55 ? 'rgba(32,38,44,0.1)' : 'rgba(128,140,148,0.07)';
      for (const wrap of [-w, 0, w]) { ctx.beginPath(); ctx.ellipse(x + wrap, y, r * 1.8, r * 0.45, 0, 0, 7); ctx.fill(); }
    }
  });
  const material = new THREE.MeshBasicMaterial({ map, side: THREE.BackSide, transparent: true, opacity: 0, depthWrite: false, fog: false });
  const dome = new THREE.Mesh(new THREE.SphereGeometry(VIEW_DISTANCE - 25, 32, 16), material);
  dome.renderOrder = -3;
  dome.userData.moves = true;
  dome.frustumCulled = false;
  scene.add(dome);
  return dome;
}

/** Blue ridgelines on the horizon. They follow the camera and rise out of the haze in Tennessee. */
function buildMountains(scene) {
  const group = new THREE.Group();
  const layers = [[900, 95, '#a9c3cf', 1], [860, 60, '#8fb0bb', 5]].map(([radius, height, color, seed]) => {
    const position = [];
    const index = [];
    const N = 180;
    for (let i = 0; i <= N; i++) {
      const a = (i / N) * Math.PI * 2;
      const ridge = 0.55 + 0.25 * Math.sin(a * 5 + seed) + 0.14 * Math.sin(a * 13 + seed * 2) + 0.06 * Math.sin(a * 31);
      position.push(Math.cos(a) * radius, -40, Math.sin(a) * radius, Math.cos(a) * radius, height * ridge, Math.sin(a) * radius);
      if (i) index.push(i * 2 - 2, i * 2, i * 2 - 1, i * 2, i * 2 + 1, i * 2 - 1);
    }
    const material = new THREE.MeshBasicMaterial({ color, fog: false, transparent: true, depthWrite: false, side: THREE.DoubleSide });
    const mesh = new THREE.Mesh(geometry(position, index), material);
    mesh.frustumCulled = false;
    mesh.renderOrder = -1;
    group.add(mesh);
    return material;
  });
  scene.add(group);
  whenNight((on) => layers.forEach((m, i) => m.color.set(on ? ['#101b30', '#0c1524'][i] : ['#a9c3cf', '#8fb0bb'][i])));
  return (position, storm) => {
    const w = stateWeights(position.x, position.z);
    const strength = w.TN + 0.25 * (w.AL + w.GA);
    group.position.set(position.x, position.y - 6, position.z);
    group.visible = strength > 0.01;
    for (const m of layers) m.opacity += (strength - m.opacity) * 0.02;
    group.visible &&= storm < 0.98;
    if (storm) for (const m of layers) m.opacity = Math.min(m.opacity, 1 - storm);
  };
}

/** Sky, haze, storm clouds, and the sun or the moon. lit: streetlights brighten the night. Returns update(position, { cloud, wet }). */
export function buildSky(scene, { lit = false } = {}) {
  const [day, dark] = [['#2f7dbd', '#77b2d6', HAZE], ['#040813', '#070e1d', '#0c1526']].map((colors) => {
    const texture = canvasTexture(16, 512, (ctx, w, h) => {
      const sky = ctx.createLinearGradient(0, 0, 0, h);
      [0, 0.3, 0.5].forEach((at, i) => sky.addColorStop(at, colors[i]));
      ctx.fillStyle = sky;
      ctx.fillRect(0, 0, w, h);
    });
    texture.mapping = THREE.EquirectangularReflectionMapping;
    return texture;
  });
  const stars = buildStars(scene);
  scene.fog = new THREE.Fog(HAZE, 180, VIEW_DISTANCE - 40);
  const clouds = buildClouds(scene);
  const skylight = new THREE.HemisphereLight('#d8ecff', '#7d8a55', CLEAR.sky);
  scene.add(skylight);
  const sun = new THREE.DirectionalLight('#fff1d6', 2.6);
  sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048);
  Object.assign(sun.shadow.camera, { left: -55, right: 55, top: 55, bottom: -55, near: 1, far: 240 });
  sun.shadow.normalBias = 0.05;
  scene.add(sun, sun.target);
  const hues = { day: ['#d8ecff', '#7d8a55', '#fff1d6'], dark: lit ? ['#d9cfc4', '#6f6a66', '#a9bfff'] : ['#8fa9e0', '#39456a', '#a9bfff'] };
  whenNight((on) => {
    scene.background = on ? dark : day;
    const [above, below, disc] = on ? hues.dark : hues.day;
    skylight.color.set(above);
    skylight.groundColor.set(below);
    sun.color.set(disc);
    sun.shadow.intensity = on ? 0 : 1; // the moon's would not be worth their price
    clouds.material.color.set(on ? '#20262e' : '#ffffff');
  });

  const update = (position, { cloud, wet: soaked }) => {
    const [fair, foul] = isNight() ? [DARK, DARK_STORM] : [CLEAR, STORM];
    const mix = (key) => fair[key] + (foul[key] - fair[key]) * cloud;
    scene.fog.color.copy(fair.fog).lerp(foul.fog, cloud);
    scene.fog.near = mix('near');
    scene.fog.far = mix('far');
    sun.intensity = mix('sun');
    skylight.intensity = mix('sky') * (lit && isNight() ? 1.7 : 1);
    clouds.visible = cloud > 0;
    clouds.material.opacity = cloud;
    clouds.position.copy(position);
    wet.value = soaked;
    if (isNight()) sun.position.copy(MOON).multiplyScalar(110).add(position);
    else sun.position.set(position.x - 60, position.y + 85, position.z + 45);
    sun.target.position.copy(position);
    stars.update(position, cloud);
  };
  return { update, stars };
}

/** Scenery never moves, so skip recomputing thousands of matrices per frame. */
export function freeze(scene) {
  scene.updateMatrixWorld(true);
  for (const child of scene.children) {
    if (!child.isLight && !child.isGroup && child.type !== 'Object3D' && !child.userData.moves) child.matrixAutoUpdate = false;
  }
}

/** Build all scenery; update(carPosition, weather) each frame moves the sun and refreshes the lights. */
export function buildWorld(scene, net) {
  const { update: updateSky, stars } = buildSky(scene);
  const ground = lambert('#ffffff', { vertexColors: true, map: groundTexture() });
  buildTerrain(scene, net, ground);
  buildVerges(scene, net, ground);
  const plain = new THREE.Mesh(new THREE.PlaneGeometry(9000, 9000).rotateX(-Math.PI / 2), lambert('#7f9a4c'));
  plain.position.set(1500, -0.6, -1000);
  scene.add(plain);
  buildPavement(scene, net);
  const solids = []; // everything a car can hit, for the physics
  buildSigns(scene, net, solids);
  const signals = buildSignals(scene, net, solids);
  const blocked = buildBuildings(scene, net, solids);
  buildTrees(scene, net, blocked, solids);
  buildTrack(scene, net, solids);
  buildWorkSites(scene, net, solids);
  buildPoles(scene, net, solids);
  const moveMountains = buildMountains(scene);
  let still = null; // filled at the first frame, once the hazards have added theirs

  freeze(scene);

  return {
    solids, stars, glow: signals.glow,
    /** weather: { cloud, wet }, both 0..1. */
    update(position, weather) {
      updateSky(position, weather);
      signals.refresh();
      still ??= scene.children.filter((o) => o.userData.still);
      for (const o of still) {
        const { x, z, r } = o.userData.still;
        o.visible = Math.hypot(x - position.x, z - position.z) - r < DETAIL_DISTANCE;
      }
      moveMountains(position, weather.cloud);
    },
  };
}
