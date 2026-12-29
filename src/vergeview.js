// Draws what verge.js scatters. Plants: one instanced mesh, filled again with whatever grows near the driver. Sheds,
// stumps and rocks: one instanced mesh of each.
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { within } from './batching.js';
import { canvasTexture, lambert, random } from './surfaces.js';
import { paint } from './vehicles.js';
import { plantsOf, scatterProps, STRETCH, stretches } from './verge.js';
import { onlyClose } from './layers.js';

const REACH = 75; // m within which plants are drawn; they have shrunk to nothing there
const MOST = 2800; // plants at once
const STEP = 8; // m that the driver moves before they are sorted again

const CELLS = ['grass', 'weeds', 'sedge']; // side by side in the picture
const WIDE = { grass: 2.6, weeds: 1.1, sedge: 0.75 }; // against their height

/** The three plants in shades of gray, dark at the foot; each instance brings its color. */
const plantPicture = () => canvasTexture(768, 256, (ctx, w, h) => {
  const rnd = random(5);
  const cell = w / 3;
  ctx.clearRect(0, 0, w, h);
  const gray = (up) => { const v = Math.round(128 + 92 * up + rnd() * 40); return `rgb(${v},${v},${v})`; };
  const blade = (x, wide, tall, lean) => {
    const g = ctx.createLinearGradient(0, h, 0, h - tall);
    g.addColorStop(0, gray(0)); g.addColorStop(1, gray(1));
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.moveTo(x - wide / 2, h);
    ctx.quadraticCurveTo(x - wide / 2 + lean * 0.3, h - tall * 0.6, x + lean, h - tall);
    ctx.quadraticCurveTo(x + wide / 2 + lean * 0.4, h - tall * 0.55, x + wide / 2, h);
    ctx.fill();
  };
  const middle = (i) => cell * (i + 0.5);
  for (let i = 0; i < 58; i++) { // grass: a fan of blades, lowest at both sides
    const at = rnd() * 2 - 1;
    blade(middle(0) + at * cell * 0.4, 6 + rnd() * 5, h * (0.95 - 0.55 * Math.abs(at)) * (0.6 + rnd() * 0.4), at * 24 + (rnd() - 0.5) * 24);
  }
  for (let i = 0; i < 9; i++) { // weeds: stalks with narrow leaves and a seed head
    const [x, tall, lean] = [middle(1) + (rnd() - 0.5) * cell * 0.66, h * (0.42 + rnd() * 0.54), (rnd() - 0.5) * 80];
    blade(x, 7, tall, lean);
    for (let k = 0.12; k < 0.98; k += 0.075) {
      const side = rnd() < 0.5 ? -1 : 1;
      const long = 15 * (1.2 - k * 0.75);
      ctx.fillStyle = gray(k);
      ctx.beginPath();
      ctx.ellipse(x + lean * k * k + side * long * 0.8, h - tall * k, long, 2.8, side * -(0.3 + rnd() * 0.7), 0, 7);
      ctx.fill();
    }
  }
  for (let i = 0; i < 34; i++) { // broom sedge: a sheaf of thin straw
    const at = rnd() * 2 - 1;
    blade(middle(2) + at * cell * 0.2, 5 + rnd() * 4, h * (0.98 - 0.25 * Math.abs(at)) * (0.7 + rnd() * 0.3), at * 52 + (rnd() - 0.5) * 16);
  }
});

/** Three upright squares through one line, seen from both sides and lit like the ground they stand on. */
function sheaf() {
  const parts = [0, 1, 2].flatMap((k) => [0, Math.PI].map((half) => new THREE.PlaneGeometry(1, 1).translate(0, 0.5, 0).rotateY((k * Math.PI) / 3 + half)));
  const g = mergeGeometries(parts);
  const { normal } = g.attributes;
  for (let i = 0; i < normal.count; i++) normal.setXYZ(i, 0, 1, 0);
  return g;
}

function buildPlants(scene, net) {
  const map = plantPicture();
  const material = lambert('#ffffff', { map, alphaTest: 0.36 });
  material.onBeforeCompile = (shader) => {
    shader.vertexShader = shader.vertexShader.replace('#include <common>', '#include <common>\nattribute float cell;')
      .replace('#include <uv_vertex>', `#include <uv_vertex>\nvMapUv.x = (cell + 0.02 + 0.96 * uv.x) / ${CELLS.length.toFixed(1)};`)
      .replace('#include <begin_vertex>', `#include <begin_vertex>
        transformed.y *= 1.0 - smoothstep(${(REACH * 0.62).toFixed(1)}, ${REACH.toFixed(1)}, distance((modelMatrix * instanceMatrix[3]).xyz, cameraPosition));`);
  };
  material.customProgramCacheKey = () => 'verge';
  const g = sheaf();
  const cells = new THREE.InstancedBufferAttribute(new Float32Array(MOST), 1);
  g.setAttribute('cell', cells);
  const mesh = new THREE.InstancedMesh(g, material, MOST);
  mesh.setColorAt(0, new THREE.Color());
  mesh.receiveShadow = true;
  mesh.boundingSphere = new THREE.Sphere(new THREE.Vector3(), REACH + 40);
  mesh.userData.moves = true;
  for (const a of [cells, mesh.instanceMatrix, mesh.instanceColor]) a.setUsage(THREE.DynamicDrawUsage);
  scene.add(onlyClose(mesh));

  const parts = stretches(net);
  const [matrix, turn, at, size, color, up] = [new THREE.Matrix4(), new THREE.Quaternion(), new THREE.Vector3(), new THREE.Vector3(), new THREE.Color(), new THREE.Vector3(0, 1, 0)];
  /** Worked out the first time that it comes near, then ready to be copied. */
  const grown = (part) => {
    if (part.matrices) return;
    const plants = plantsOf(part);
    Object.assign(part, { count: plants.length, matrices: new Float32Array(plants.length * 16), colors: new Float32Array(plants.length * 3), cells: new Float32Array(plants.length) });
    plants.forEach((p, i) => {
      matrix.compose(at.set(p.x, p.y - 0.04, p.z), turn.setFromAxisAngle(up, p.turn), size.set(p.tall * WIDE[p.kind], p.tall, p.tall * WIDE[p.kind])).toArray(part.matrices, i * 16);
      color.set(p.color).multiplyScalar(p.shade * 1.25).toArray(part.colors, i * 3); // the picture is not quite white
      part.cells[i] = CELLS.indexOf(p.kind);
    });
  };
  let last = null;
  return ({ x, y, z }) => {
    if (last && Math.hypot(x - last.x, z - last.z) < STEP) return;
    last = { x, z };
    let n = 0;
    for (const part of parts) {
      if (Math.hypot(part.x - x, part.z - z) > REACH + STRETCH / 2 + STEP) continue;
      grown(part);
      const count = Math.min(part.count, MOST - n);
      mesh.instanceMatrix.array.set(part.matrices.subarray(0, count * 16), n * 16);
      mesh.instanceColor.array.set(part.colors.subarray(0, count * 3), n * 3);
      cells.array.set(part.cells.subarray(0, count), n);
      n += count;
    }
    mesh.count = n;
    mesh.visible = n > 0;
    mesh.boundingSphere.center.set(x, y, z);
    for (const a of [cells, mesh.instanceMatrix, mesh.instanceColor]) a.needsUpdate = true;
  };
}

/** A tin-roofed tool shed, open on one side. */
function shed() {
  const box = (w, h, d, x, y, z, color) => paint(new THREE.BoxGeometry(w, h, d).translate(x, y, z), color);
  const parts = [box(4.6, 3.1, 0.1, 0, 1.05, -1.6, '#7a6c5c'), box(0.1, 3.1, 3.2, -2.3, 1.05, 0, '#85766a'), box(0.1, 3.1, 3.2, 2.3, 1.05, 0, '#75685a'), box(2.2, 3, 0.1, -1.2, 1, 1.6, '#6d6052')];
  for (let i = 0; i < 9; i++) parts.push(box(0.05, 3, 0.13, -2.1 + i * 0.52, 1.05, -1.62, '#5d5246')); // gaps between the boards
  parts.push(box(0.16, 3.2, 0.16, 2.2, 1, 1.55, '#5a4d40'), box(0.12, 3.2, 0.12, 0.2, 1, 1.55, '#5a4d40'));
  parts.push(paint(new THREE.BoxGeometry(5.3, 0.07, 4.2).rotateX(0.14).translate(0, 2.78, 0), '#8c6a52'));
  for (let i = 0; i < 4; i++) parts.push(paint(new THREE.BoxGeometry(0.62, 0.03, 4.22).rotateX(0.14).translate(-2 + i * 1.25, 2.82, 0), ['#9a938a', '#7d4d35', '#a39c92', '#86583f'][i])); // rust
  return mergeGeometries(parts);
}

function stump() {
  return mergeGeometries([
    paint(new THREE.CylinderGeometry(0.27, 0.4, 0.9, 9).translate(0, 0.1, 0), '#5f4a39'),
    paint(new THREE.CylinderGeometry(0.25, 0.27, 0.05, 9).translate(0, 0.57, 0), '#b7976b'),
  ]);
}

/** A slab of limestone, half in the ground. */
function rock() {
  const g = new THREE.IcosahedronGeometry(0.75, 1);
  const { position } = g.attributes;
  for (let i = 0; i < position.count; i++) {
    const [x, y, z] = [position.getX(i), position.getY(i), position.getZ(i)];
    const k = 1 + 0.2 * Math.sin(x * 5.1 + z * 3.3) + 0.14 * Math.sin(y * 7 + x * 2.2);
    position.setXYZ(i, x * k * 1.3, Math.min(0.42, y * k * 0.75) + 0.08, z * k);
  }
  g.computeVertexNormals();
  return paint(g, '#a19c90');
}

const SHAPES = { shed, stump, rock };
const SOLID = { shed: [2.35, 1.65, 2.8, 'a shed'], stump: [0.32, 0.32, 0.55, 'a stump'], rock: [0.8, 0.65, 0.5, 'a rock'] }; // half its length and depth, height
const SEEN = { shed: 320, stump: 120, rock: 160 }; // m

function buildProps(scene, net, solids, avoid) {
  const near = (x, z, room) => avoid(x, z) || solids.some((o) => Math.abs(o.x - x) < 25 && Math.hypot(o.x - x, o.z - z) < Math.max(o.hx, o.hz) + room);
  const found = scatterProps(net, near);
  const material = lambert('#ffffff', { vertexColors: true });
  return Object.entries(SHAPES).map(([kind, make]) => {
    const spots = found.filter((o) => o.kind === kind).map(({ x, y, z, turn, scale }) => {
      const [hx, hz, height, what] = SOLID[kind];
      solids.push({ x, z, hx: hx * scale, hz: hz * scale, yaw: turn, height: height * scale + 0.5, what });
      return { x, z, matrix: new THREE.Matrix4().makeRotationY(turn).scale(new THREE.Vector3(scale, scale, scale)).setPosition(x, y, z) };
    });
    const [mesh, sort] = within(make(), material, spots, SEEN[kind]);
    mesh.castShadow = mesh.receiveShadow = true;
    scene.add(mesh);
    return sort;
  });
}

/** avoid(x, z): kept free for something else. Returns sort(position), to call as the driver moves. */
export function buildVerge(scene, net, solids, avoid) {
  const sorts = [buildPlants(scene, net), ...buildProps(scene, net, solids, avoid)];
  return (position) => { for (const sort of sorts) sort(position); };
}
