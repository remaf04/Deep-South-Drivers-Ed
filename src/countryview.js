// Draws what countryside.js lays out: fences, mailboxes, hay bales, the power company's towers and the strips in the shoulder.
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { inSquares } from './batching.js';
import { fenceRuns, hayBales, POST_GAP, powerLines, STRIP, stripAt, TOWER } from './countryside.js';
import { canvasTexture, DECAL, lambert, random, roadway } from './surfaces.js';
import { paint } from './vehicles.js';

const NEAR = 300; // m within which fences, bales and mailboxes are drawn
const HIGH = 1100; // and towers
const SQUARE = 240;

/** Wood, straw and steel, all of one material and in few pieces. */
function stand(scene, parts, to, casts = true, size = SQUARE) {
  if (!parts.length) return;
  const material = lambert('#ffffff', { vertexColors: true });
  for (const g of inSquares(mergeGeometries(parts), size)) {
    const mesh = new THREE.Mesh(g, material);
    mesh.castShadow = casts;
    mesh.receiveShadow = true;
    const { center, radius } = g.boundingSphere;
    mesh.userData.still = { x: center.x, z: center.z, r: radius, to };
    scene.add(mesh);
  }
}

const [from, to, away, middle, along] = Array.from({ length: 5 }, () => new THREE.Vector3());
const lying = new THREE.Quaternion();
const X = new THREE.Vector3(1, 0, 0);
/** A board or a bar from a to b, high and deep m thick, without its two ends. */
function bar(a, b, high, deep, color) {
  from.set(...a);
  to.set(...b);
  away.subVectors(to, from);
  const g = new THREE.BoxGeometry(away.length(), high, deep);
  g.setIndex([...g.index.array].slice(12)); // the first two sides are the ends
  lying.setFromUnitVectors(X, along.copy(away).normalize());
  return paint(g.applyQuaternion(lying).translate(...middle.addVectors(from, to).multiplyScalar(0.5).toArray()), color);
}

/** Lines that thin out before they are far enough away to flicker. */
function wires(scene, points, color, reach) {
  if (!points.length) return;
  const material = new THREE.LineBasicMaterial({ color, transparent: true });
  material.onBeforeCompile = (shader) => {
    shader.vertexShader = shader.vertexShader.replace('#include <common>', '#include <common>\nvarying float vAway;').replace('#include <project_vertex>', '#include <project_vertex>\nvAway = length(mvPosition.xyz);');
    shader.fragmentShader = shader.fragmentShader.replace('#include <common>', '#include <common>\nvarying float vAway;')
      .replace('#include <clipping_planes_fragment>', `#include <clipping_planes_fragment>\nif (vAway > ${reach.toFixed(1)}) discard;`)
      .replace('#include <color_fragment>', `#include <color_fragment>\ndiffuseColor.a *= 1.0 - smoothstep(${(reach * 0.35).toFixed(1)}, ${reach.toFixed(1)}, vAway);`);
  };
  material.customProgramCacheKey = () => `wires ${reach}`;
  scene.add(new THREE.LineSegments(new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute(points, 3)), material));
}

const BOARDS = [0.32, 0.64, 0.96, 1.28]; // m above the ground
const STRANDS = [0.4, 0.7, 1.0, 1.25];
const WEATHERED = ['#7d6f60', '#8a7c6b', '#6f6356', '#93836f'];

function buildFences(scene, net, solids) {
  const parts = [];
  const strands = [];
  const rnd = random(12);
  for (const { kind, posts } of fenceRuns(net, solids)) {
    posts.forEach((p, i) => {
      const board = kind === 'board';
      const lean = board ? 0 : (rnd() - 0.5) * 0.12;
      const tall = board ? 1.42 : 1.35 + rnd() * 0.15;
      const shape = board ? new THREE.BoxGeometry(0.13, tall + 0.4, 0.13) : new THREE.CylinderGeometry(0.055, 0.065, tall + 0.4, 6);
      parts.push(paint(shape.translate(0, tall / 2 - 0.2, 0).rotateZ(lean).translate(p.x, p.y, p.z), board ? '#26221f' : WEATHERED[Math.floor(rnd() * 4)]));
      const q = posts[i + 1];
      if (!q) return;
      for (const y of board ? BOARDS : STRANDS) {
        if (board) parts.push(bar([p.x, p.y + y, p.z], [q.x, q.y + y, q.z], 0.14, 0.035, '#2b2623'));
        else strands.push(p.x, p.y + y, p.z, q.x, q.y + y, q.z);
      }
      solids.push({ x: (p.x + q.x) / 2, z: (p.z + q.z) / 2, hx: POST_GAP[kind] / 2, hz: 0.08, yaw: -Math.atan2(q.z - p.z, q.x - p.x), height: 1.3, what: 'a fence' });
    });
  }
  stand(scene, parts, NEAR);
  wires(scene, strands, '#4c4a47', 90);
}

/** One round bale: straw on its flank, the coil on its two ends. */
function bale() {
  const g = new THREE.CylinderGeometry(0.82, 0.82, 1.5, 18, 1).rotateX(Math.PI / 2).translate(0, 0.74, 0);
  return g;
}

function buildHay(scene, net, solids) {
  const parts = hayBales(net).map(({ x, y, z, turn }, i) => {
    solids.push({ x, z, hx: 0.8, hz: 0.75, yaw: turn, height: 1.5, what: 'a hay bale' });
    const g = bale();
    const { position, normal } = g.attributes;
    const tone = [new THREE.Color('#b79a5c'), new THREE.Color('#8f7441'), new THREE.Color('#c7ac6f')];
    const colors = [];
    const c = new THREE.Color();
    for (let k = 0; k < position.count; k++) {
      const flat = Math.abs(normal.getZ(k)) > 0.7;
      c.copy(tone[flat ? 1 : k % 3 ? 0 : 2]).multiplyScalar(0.72 + 0.2 * position.getY(k) + (i % 3) * 0.04); // darker towards the ground
      colors.push(c.r, c.g, c.b);
    }
    g.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
    g.deleteAttribute('uv');
    return g.rotateY(turn).translate(x, y, z);
  });
  if (parts.length) stand(scene, parts, NEAR, true, 400);
}

/** A mailbox at each driveway's mouth, its flag up. */
function buildMailboxes(scene, net, solids) {
  const parts = [];
  net.land.drives.forEach(({ road, s, side }, i) => {
    const place = (at, out) => {
      const p = net.sample(road, at);
      const lat = side * ((side > 0 ? net.pavedRight(road, at) : road.paved) + out);
      return { x: p.x - p.dz * lat, z: p.z + p.dx * lat, yaw: Math.atan2(p.dz * side, -p.dx * side) }; // +z towards the road
    };
    const at = place(s - side * 3, 1.25);
    const ground = net.getTerrainHeight(at.x, at.z);
    const put = (g, color) => parts.push(paint(g, color).rotateY(at.yaw).translate(at.x, ground, at.z));
    const metal = ['#2a2d30', '#c9ccca', '#2a2d30', '#5d2320'][i % 4];
    put(new THREE.BoxGeometry(0.1, 1.4, 0.1).translate(0, 0.35, -0.05), '#6d5d4c');
    put(new THREE.BoxGeometry(0.1, 0.08, 0.5).translate(0, 1.02, 0), '#6d5d4c');
    put(new THREE.BoxGeometry(0.2, 0.13, 0.5).translate(0, 1.125, 0.03), metal);
    put(new THREE.CylinderGeometry(0.1, 0.1, 0.5, 12, 1, false, 0, Math.PI).rotateZ(Math.PI / 2).rotateY(Math.PI / 2).translate(0, 1.19, 0.03), metal);
    put(new THREE.BoxGeometry(0.015, 0.16, 0.05).translate(0.11, 1.28, 0), '#b3261c');
    solids.push({ x: at.x, z: at.z, hx: 0.1, hz: 0.1, height: 1.3, what: 'a mailbox' });
  });
  stand(scene, parts, NEAR, true, 400);
}

/** One steel tower, its arms along z. */
function tower() {
  const { high, arms, half } = TOWER;
  const steel = '#a9b0b2';
  const parts = [];
  const waist = 0.72; // share of the height where the legs meet the mast
  const wide = (y) => (y < high * waist ? half + (0.75 - half) * (y / (high * waist)) : 0.75 - 0.5 * ((y - high * waist) / (high * (1 - waist))));
  const levels = [-1, 5.5, 11, 16, high * waist, high];
  const corners = [[-1, -1], [1, -1], [1, 1], [-1, 1]];
  for (let i = 1; i < levels.length; i++) {
    const [y0, y1] = [levels[i - 1], levels[i]];
    const [w0, w1] = [wide(y0), wide(y1)];
    corners.forEach(([a, b], k) => {
      const [c, d] = corners[(k + 1) % 4];
      parts.push(bar([a * w0, y0, b * w0], [a * w1, y1, b * w1], 0.16, 0.16, steel));
      parts.push(bar([a * w0, y0, b * w0], [c * w1, y1, d * w1], 0.08, 0.08, steel), bar([c * w0, y0, d * w0], [a * w1, y1, b * w1], 0.08, 0.08, steel));
      parts.push(bar([a * w1, y1, b * w1], [c * w1, y1, d * w1], 0.08, 0.08, steel));
    });
  }
  for (const [y, reach] of arms) {
    for (const k of [-1, 1]) {
      for (const x of [-0.5, 0.5]) parts.push(bar([x, y, 0], [0, y, k * reach], 0.1, 0.1, steel));
      parts.push(bar([0, y + 1.6, 0], [0, y, k * reach], 0.1, 0.1, steel));
      parts.push(paint(new THREE.CylinderGeometry(0.09, 0.09, 1.3, 6).translate(0, y - 0.7, k * reach), '#5e4a3f'));
    }
  }
  return mergeGeometries(parts);
}

function buildPower(scene, net, solids) {
  const parts = [];
  const cables = [];
  const shape = tower();
  const { arms, high, half } = TOWER;
  const hung = [...arms.flatMap(([y, reach]) => [[-reach, y - 1.35], [reach, y - 1.35]]), [0, high]];
  for (const line of powerLines(net)) {
    const stands = line.map((t) => ({ ...t, y: net.getTerrainHeight(t.x, t.z) }));
    stands.forEach((t, i) => {
      parts.push(shape.clone().rotateY(t.yaw).translate(t.x, t.y, t.z));
      for (const a of [-1, 1]) for (const b of [-1, 1]) {
        const [lx, lz] = [a * half, b * half];
        solids.push({ x: t.x + lx * Math.cos(t.yaw) + lz * Math.sin(t.yaw), z: t.z - lx * Math.sin(t.yaw) + lz * Math.cos(t.yaw), hx: 0.12, hz: 0.12, what: 'a power line tower' });
      }
      const next = stands[i + 1];
      if (!next) return;
      const end = (o, [reach, up]) => [o.x + Math.sin(o.yaw) * reach, o.y + up, o.z + Math.cos(o.yaw) * reach];
      for (const h of hung) {
        const [a, b] = [end(t, h), end(next, h)];
        const at = (k) => a.map((v, j) => v + (b[j] - v) * k - (j === 1 ? 17 * k * (1 - k) : 0));
        for (let q = 0; q < 14; q++) cables.push(...at(q / 14), ...at((q + 1) / 14));
      }
    });
  }
  stand(scene, parts, HIGH, false, 60);
  wires(scene, cables, '#3a3e41', 900);
}

/** The strips milled into the shoulders. */
function buildStrips(scene, net) {
  const GROOVES = 8; // in one repeat of the picture
  const map = canvasTexture(64, 256, (ctx, w, h) => {
    ctx.clearRect(0, 0, w, h);
    for (let i = 0; i < GROOVES; i++) {
      const y = (i * h) / GROOVES;
      const g = ctx.createLinearGradient(0, y, 0, y + (h / GROOVES) * 0.66);
      for (const [at, color] of [[0, 'rgba(20,19,18,0.25)'], [0.25, 'rgba(16,15,14,0.85)'], [0.7, 'rgba(40,38,36,0.7)'], [1, 'rgba(120,116,110,0.35)']]) g.addColorStop(at, color);
      ctx.fillStyle = g;
      ctx.fillRect(3, y, w - 6, (h / GROOVES) * 0.66);
    }
  });
  map.wrapT = THREE.RepeatWrapping;
  map.anisotropy = 8;
  const [position, normal, uv, index] = [[], [], [], []];
  for (const road of net.roads) {
    if (road.city) continue;
    for (const side of [1, -1]) {
      let open = false;
      for (let s = 0; s <= road.length; s += 4) {
        const at = stripAt(net, road, s, side);
        if (at === null) { open = false; continue; }
        const p = net.sample(road, s);
        for (const [k, u] of [[at - STRIP.half, 0], [at + STRIP.half, 1]]) {
          position.push(p.x - p.dz * k * side, p.h + 0.012, p.z + p.dx * k * side);
          normal.push(0, 1, 0);
          uv.push(u, s / (STRIP.pitch * GROOVES));
        }
        const n = position.length / 3;
        if (open) index.push(...(side > 0 ? [n - 4, n - 3, n - 2, n - 3, n - 1, n - 2] : [n - 4, n - 2, n - 3, n - 3, n - 2, n - 1]));
        open = true;
      }
    }
  }
  const g = new THREE.BufferGeometry();
  for (const [name, data, size] of [['position', position, 3], ['normal', normal, 3], ['uv', uv, 2]]) g.setAttribute(name, new THREE.Float32BufferAttribute(data, size));
  g.setIndex(index);
  const material = roadway({ map, transparent: true, ...DECAL });
  for (const part of inSquares(g, 500)) {
    const mesh = new THREE.Mesh(part, material);
    mesh.receiveShadow = true;
    const { center, radius } = part.boundingSphere;
    mesh.userData.still = { x: center.x, z: center.z, r: radius, to: 160 };
    scene.add(mesh);
  }
}

/** All of it. Last of what is solid, so that fences leave room for the rest. */
export function buildCountryside(scene, net, solids) {
  buildStrips(scene, net);
  buildMailboxes(scene, net, solids);
  buildPower(scene, net, solids);
  buildHay(scene, net, solids);
  buildFences(scene, net, solids);
}
