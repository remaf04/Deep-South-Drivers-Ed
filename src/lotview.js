// Draws the parking lot course: pavement, paint, parked cars, stores, and the people and cones in it.
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { addMesh, buildSky, canvasTexture, DECAL, freeze, lambert, limitSign, plate, random, signKit, signText, SIGNS, TREES, WHITE, YELLOW } from './world.js';
import { DowntownEffects, instances } from './downtown.js';
import { coneModel } from './effects.js';
import { box, buildModel, paint } from './vehicles.js';
import { KINDS } from './traffic.js';
import { AISLES, BARS, BAY, CROSSING, CURB, FOOT, ISLANDS, LANE, LINE, OUTLINE, ROWS, SLALOM, STALL, STALLS } from './lot.js';

export const BLUE = '#39c6ff';
const PAINTS = ['#b8bcc0', '#2d3136', '#f2f2ee', '#8c1f24', '#27476e', '#5d6b58', '#c9b48a', '#6f7a83'];
export const FACES = new THREE.MeshLambertMaterial({ color: '#ffffff', vertexColors: true });

export function speckled(base, spread) {
  const map = canvasTexture(512, 512, (ctx, w, h) => {
    const rnd = random(8);
    ctx.fillStyle = base;
    ctx.fillRect(0, 0, w, h);
    for (let i = 0; i < 9000; i++) {
      ctx.fillStyle = `rgba(${rnd() < 0.5 ? '0,0,0' : '255,255,255'},${rnd() * spread})`;
      ctx.fillRect(rnd() * w, rnd() * h, 2, 2);
    }
  });
  map.wrapS = map.wrapT = THREE.RepeatWrapping;
  return map;
}

function buildGround(scene) {
  const map = speckled('#5a5b5e', 0.16);
  map.repeat.set(230 / 12, 120 / 12);
  const asphalt = addMesh(scene, new THREE.PlaneGeometry(230, 120).rotateX(-Math.PI / 2), lambert('#ffffff', { map }));
  asphalt.position.set(0, 0, -5);

  // Grass all round, with the lot cut out of it; its edge is the curb.
  const outer = new THREE.Shape([[-700, -700], [700, -700], [700, 700], [-700, 700]].map(([x, n]) => new THREE.Vector2(x, n)));
  outer.holes.push(new THREE.Path(OUTLINE.map(([x, n]) => new THREE.Vector2(x, n))));
  const grass = speckled('#6f9c4d', 0.09);
  grass.repeat.set(1 / 9, 1 / 9);
  addMesh(scene, new THREE.ExtrudeGeometry(outer, { depth: CURB, bevelEnabled: false }).rotateX(-Math.PI / 2), lambert('#ffffff', { map: grass }));

  const slab = (x0, x1, n0, n1, top, color) => box(x1 - x0, top + 0.1, n1 - n0, (x0 + x1) / 2, (top - 0.1) / 2, -(n0 + n1) / 2, color);
  const parts = [];
  for (const [x0, x1, n0, n1] of ISLANDS) {
    parts.push(slab(x0, x1, n0, n1, CURB, '#c9c6bc'));
    if (Math.min(x1 - x0, n1 - n0) > 1.5) parts.push(slab(x0 + 0.25, x1 - 0.25, n0 + 0.25, n1 - 0.25, CURB + 0.02, '#75a052'));
  }
  OUTLINE.forEach(([x0, n0], i) => {
    const [x1, n1] = OUTLINE[(i + 1) % OUTLINE.length];
    if (Math.abs(x0) > 100 && x0 === x1) return; // the lane goes on here
    if (n0 === n1 && n0 === 60) return;
    // The curb stands just outside the pavement.
    const [ox, on] = [Math.sign(n1 - n0) * 0.12, -Math.sign(x1 - x0) * 0.12];
    parts.push(slab(Math.min(x0, x1) + ox - 0.13, Math.max(x0, x1) + ox + 0.13, Math.min(n0, n1) + on - 0.13, Math.max(n0, n1) + on + 0.13, CURB + 0.015, '#c9c6bc'));
  });
  parts.push(slab(-72, 64, 29.95, 36.2, CURB + 0.02, '#c3c0b6')); // sidewalk along the stores
  addMesh(scene, mergeGeometries(parts), FACES);
}

/** Paint on the ground: strips, outlines and arrows, gathered in parts. */
export function painter() {
  const parts = [];
  /** A painted strip from a to b, w wide. */
  const strip = ([x0, n0], [x1, n1], w, color = WHITE) => {
    const l = Math.hypot(x1 - x0, n1 - n0);
    parts.push(paint(new THREE.PlaneGeometry(l, w, Math.ceil(l / 8), 1).rotateX(-Math.PI / 2).rotateY(Math.atan2(n1 - n0, x1 - x0)).translate((x0 + x1) / 2, 0.02, -(n0 + n1) / 2), color));
  };
  const outline = ({ x0, x1, n0, n1 }, color, w = 0.14) => {
    for (const [a, b] of [[[x0, n0], [x1, n0]], [[x0, n1], [x1, n1]], [[x0, n0], [x0, n1]], [[x1, n0], [x1, n1]]]) strip(a, b, w, color);
  };
  const arrow = (x, n, dx, dn) => {
    strip([x, n], [x + dx * 1.8, n + dn * 1.8], 0.16);
    for (const side of [-1, 1]) strip([x + dx * 2.4, n + dn * 2.4], [x + dx * 1.5 - dn * 0.5 * side, n + dn * 1.5 + dx * 0.5 * side], 0.18);
  };
  const bars = (all) => {
    for (const { dir: [dx, dn], at, mid, half } of all) {
      const edge = at + 0.2; // the bumper must stop before the near edge
      if (dx) strip([dx * edge, mid - half], [dx * edge, mid + half], 0.4);
      else strip([mid - half, dn * edge], [mid + half, dn * edge], 0.4);
    }
  };
  const finish = (scene) => addMesh(scene, mergeGeometries(parts), lambert('#ffffff', { vertexColors: true, ...DECAL }));
  return { strip, outline, arrow, bars, finish };
}

function buildPaint(scene) {
  const { strip, outline, arrow, bars, finish } = painter();
  for (const { x0, x1, n0, n1 } of ROWS) for (let x = x0; x <= x1 + 0.01; x += STALL.width) strip([x, n0], [x, n1], 0.1, YELLOW);
  for (const r of Object.values(STALLS)) outline(r, BLUE, 0.2);
  outline(BAY, BLUE, 0.2);

  // Aisles: a dashed middle and arrows on both sides
  for (const n of [AISLES.south, AISLES.north, AISLES.front]) {
    for (let x = -66; x < 62; x += 6) if (Math.abs(x - AISLES.middle + 1) > 5) strip([x, n], [x + 2, n], 0.1, YELLOW);
    for (const x of [-52, -12, 30]) { arrow(x, n - LANE, 1, 0); arrow(x + 6, n + LANE, -1, 0); }
  }
  for (const x of [AISLES.west, AISLES.middle, AISLES.east]) {
    for (const n of [-8, -2, 4]) strip([x, n], [x, n + 2], 0.1, YELLOW);
    arrow(x + LANE, -6, 0, 1);
    arrow(x - LANE, 3, 0, -1);
  }
  bars(Object.values(BARS));

  // The walkway across the north aisle
  for (let n = AISLES.north - 3.4; n < AISLES.north + 3.6; n += 1.05) strip([CROSSING - 1.3, n], [CROSSING + 1.3, n], 0.5);

  // Drill 1: the line, the bar and the two feet before it
  strip([LINE.from, LINE.n], [LINE.bar - 2 * FOOT, LINE.n], 0.15, YELLOW);
  strip([LINE.bar + 0.2, LINE.n - 3], [LINE.bar + 0.2, LINE.n + 3], 0.4);
  outline({ x0: LINE.bar - 2 * FOOT, x1: LINE.bar - 0.05, n0: LINE.n - 1.6, n1: LINE.n + 1.6 }, BLUE, 0.08);
  // Drill 2: a dotted way through the cones
  const weave = (x) => SLALOM.n + 2.3 * Math.sin((Math.PI * (x - SLALOM.xs[0] + 6)) / 12);
  for (let x = SLALOM.xs[0] - 6; x < SLALOM.xs.at(-1) + 6; x += 2) strip([x, weave(x)], [x + 0.9, weave(x + 0.9)], 0.14, BLUE);
  // Drill 4: where to stop beside the front cones before backing up
  const mark = BAY.n0 - 5.4;
  strip([BAY.x1 + 0.6, mark], [BAY.x1 + 3.2, mark], 0.25, BLUE);
  arrow(AISLES.east - LANE, -20, 0, -1);
  finish(scene);

  // Numbers where each drill starts
  const number = (label, x, n, turn) => {
    const map = canvasTexture(128, 128, (ctx, w) => {
      ctx.strokeStyle = ctx.fillStyle = BLUE;
      ctx.lineWidth = 8;
      ctx.beginPath();
      ctx.arc(w / 2, w / 2, w * 0.44, 0, 7);
      ctx.stroke();
      signText(ctx, label, w / 2, w * 0.54, w * 0.62, w);
    });
    addMesh(scene, new THREE.PlaneGeometry(2.6, 2.6).rotateX(-Math.PI / 2).rotateY(turn).translate(x, 0.025, -n), lambert('#ffffff', { map, transparent: true, ...DECAL }));
  };
  number('1', -67, LINE.n + 2.6, -Math.PI / 2);
  number('2', -17, SLALOM.n + 2.6, -Math.PI / 2);
  number('3', 40, AISLES.south - LANE, -Math.PI / 2);
  number('4', AISLES.east - LANE, -23.5, Math.PI);
}

/** Parked cars: { x, n, kind, yaw, color }. */
export function buildParked(scene, parked) {
  const cars = KINDS.map(() => []);
  for (const { x, n, kind, yaw, color } of parked) cars[kind].push({ x, y: 0, z: -n, yaw, color });
  KINDS.forEach((k, i) => {
    if (!cars[i].length) return;
    const { shell, fixed, brake, head } = buildModel(k);
    instances(scene, shell, lambert('#ffffff'), cars[i]);
    instances(scene, mergeGeometries([fixed, paint(brake, '#5e1014'), paint(head, '#aeb6ba')]), FACES, cars[i].map(({ color, ...p }) => p));
  });
}

/** A shopping cart, pushed along +x. */
function cartModel() {
  const wire = '#9aa3a8';
  const parts = [box(0.8, 0.05, 0.5, 0, 0.5, 0, wire), box(0.7, 0.03, 0.45, 0.02, 0.2, 0, wire), box(0.05, 0.05, 0.55, -0.5, 1.0, 0, '#c0392b')];
  for (const z of [-0.26, 0.26]) parts.push(box(0.85, 0.04, 0.02, 0, 0.9, z, wire), box(0.85, 0.04, 0.02, 0, 0.7, z, wire), box(0.03, 0.5, 0.02, -0.4, 0.75, z, wire), box(0.03, 0.45, 0.02, 0.42, 0.72, z, wire), box(0.03, 0.4, 0.02, -0.3, 0.3, z, wire));
  parts.push(box(0.02, 0.4, 0.5, 0.42, 0.72, 0, wire));
  for (const x of [-0.3, 0.32]) for (const z of [-0.2, 0.2]) parts.push(box(0.12, 0.12, 0.04, x, 0.07, z, '#1c1c1c'));
  return mergeGeometries(parts);
}

function buildFurniture(scene, net) {
  const rail = '#3f7fb5';
  const corral = mergeGeometries([-1.15, 1.15].flatMap((x) => [box(0.06, 0.06, 5, x, 0.95, 0, rail), box(0.06, 0.06, 5, x, 0.5, 0, rail), ...[-2.4, 0, 2.4].map((z) => box(0.07, 1, 0.07, x, 0.5, z, rail))])
    .concat([box(2.3, 0.06, 0.06, 0, 0.95, -2.45, rail), box(0.07, 2.6, 0.07, 1.15, 1.3, -2.4, rail), box(1.1, 0.55, 0.05, 0.6, 2.3, -2.4, '#f2f2ee')]));
  instances(scene, corral, FACES, net.corrals.map((c) => ({ x: c.x, y: 0, z: -c.n, yaw: c.open < 0 ? 0 : Math.PI })));
  instances(scene, cartModel(), FACES, net.corrals.flatMap((c) => [0, 1, 2, 3, 4].flatMap((i) => [-0.5, 0.5].map((x) => ({ x: c.x + x, y: 0, z: -c.n + (i * 0.75 - 1.6), yaw: Math.PI / 2 })))).filter((_, i) => i % 7));
  const pole = mergeGeometries([paint(new THREE.CylinderGeometry(0.3, 0.3, 0.9, 12).translate(0, 0.45, 0), '#d8b83a'), paint(new THREE.CylinderGeometry(0.08, 0.12, 8, 8).translate(0, 4.5, 0), '#6d7478'), box(2.4, 0.12, 0.35, 0, 8.5, 0, '#4a5054'), box(0.7, 0.05, 0.3, 0.8, 8.42, 0, '#fff3d2'), box(0.7, 0.05, 0.3, -0.8, 8.42, 0, '#fff3d2')]);
  instances(scene, pole, FACES, net.poles.map((p) => ({ x: p.x, y: CURB, z: -p.n })));

  const rnd = random(21);
  const [low, tall] = [[], []];
  for (const [x0, x1, n] of [[-68, 6, -1], [22, 63, -1], [-70, 60, -25.7]]) {
    for (let x = x0; x < x1; x += 7) if (net.poles.every((p) => Math.abs(p.x - x) > 1.6 || Math.abs(p.n - n) > 2)) low.push({ x, y: CURB - 0.1, z: -n + rnd() - 0.5, scale: 0.75 + rnd() * 0.3, yaw: rnd() * 6 });
  }
  for (let i = 0; i < 150; i++) {
    const a = (i / 150) * Math.PI * 2;
    const r = 1 + rnd() * 0.5;
    const [x, n] = [Math.cos(a) * 125 * r, 5 + Math.sin(a) * 88 * r];
    if (Math.abs(n - AISLES.front) > 8 && !(Math.abs(x - AISLES.east) < 8 && n > 0)) tall.push({ x, y: CURB - 0.1, z: -n, scale: 0.8 + rnd() * 0.5, yaw: rnd() * 6 });
  }
  const leaves = lambert('#ffffff', { vertexColors: true, flatShading: true });
  instances(scene, TREES.myrtle(), leaves, low);
  instances(scene, TREES.oak(), leaves, tall.filter((_, i) => i % 2));
  instances(scene, TREES.pine(), leaves, tall.filter((_, i) => !(i % 2)));
  return low.map((t) => ({ x: t.x, z: t.z, hx: 0.16, hz: 0.16, what: 'a tree' }));
}

const STORES = [['FRESH MARKET', '#2f6b4a', 40], ['SHOES', '#8c2f28', 16], ['HARDWARE', '#b5642a', 26], ['PIZZA', '#a02c2c', 14], ['BOOKS', '#2c4a72', 16], ['FABRICS', '#6b4c8a', 20]];

/** Stores in a row. Each: { name, color, x0, width }; n: their front; side: 1 faces south, -1 north. */
export function buildStores(scene, stores, n, side = 1, deep = 20) {
  const parts = [];
  for (const { name, color, x0, width } of stores) {
    const tall = width > 20 ? 7.4 : 6;
    const mid = x0 + width / 2;
    const map = canvasTexture(1024, 384, (ctx, w, h) => {
      const m = w / width; // px per metre
      const y = (up) => h - (up * h) / tall;
      ctx.fillStyle = '#d9cdb6';
      ctx.fillRect(0, 0, w, h);
      ctx.fillStyle = '#b9a98c';
      ctx.fillRect(0, y(0.7), w, h);
      for (let a = 1; a < width - 2; a += 3.2) {
        const door = Math.abs(a + 1.4 - width / 2) < 1.7;
        ctx.fillStyle = '#efe9dc';
        ctx.fillRect(a * m - 4, y(3) - 4, 2.8 * m + 8, y(door ? 0 : 0.7) - y(3) + 8);
        ctx.fillStyle = door ? '#22313a' : '#3f5561';
        ctx.fillRect(a * m, y(3), 2.8 * m, y(door ? 0 : 0.7) - y(3));
      }
      ctx.fillStyle = color;
      ctx.fillRect(0, y(4), w, y(3.3) - y(4));
      ctx.save();
      ctx.scale(m / (h / tall), 1);
      signText(ctx, name, (w / 2) * (h / tall / m), (y(4.2) + y(tall - 0.5)) / 2, (h / tall) * 1.15, w * 0.9 * (h / tall / m));
      ctx.restore();
    });
    addMesh(scene, new THREE.PlaneGeometry(width, tall).rotateY(side > 0 ? 0 : Math.PI).translate(mid, CURB + tall / 2, -n), lambert('#ffffff', { map }));
    const back = -n - side * 0.05;
    parts.push(box(width, tall, deep - 0.1, mid, CURB + tall / 2, back - (side * (deep - 0.1)) / 2, '#cbbfa8'), box(width, 0.3, deep + 0.4, mid, CURB + tall + 0.1, back - (side * (deep - 0.1)) / 2, '#e8e0cf'), box(width, 0.14, 1.8, mid, CURB + 3.35, -n + side * 0.9, color));
  }
  addMesh(scene, mergeGeometries(parts), FACES).castShadow = true;
}

/** The strip of stores along the north side. */
function buildStrip(scene) {
  let x = -70;
  buildStores(scene, STORES.map(([name, color, width]) => { x += width; return { name, color, x0: x - width, width }; }), 36);
}

/** A blue sign that names a drill, in two lines. */
export const drillSign = (lines) => ({ w: 1.7, h: 1.05, y: 2.1, draw(ctx, w, h) { plate(ctx, w, h, '#0e4d8f', '#fff'); lines.forEach((t, i) => signText(ctx, t, w / 2, h * (i ? 0.7 : 0.33), h * (i ? 0.24 : 0.36), w * 0.86)); } });

function buildSigns(scene, net, solids) {
  const kit = signKit(scene, net, solids);
  const drill = drillSign;
  const stop = (x, n, dx, dn) => kit.add([SIGNS.stop], { x, z: -n, dx, dz: -dn });
  stop(66.5, -46.6, 1, 0);
  stop(76.5, 7, 0, 1);
  stop(18.9, 16.6, -1, 0);
  stop(9.4, -9, 0, -1);
  stop(64.4, -18.6, 1, 0);
  const ten = limitSign(10);
  kit.add([ten], { x: -79, z: 46.8 + 2, dx: 1, dz: 0 });
  kit.add([ten], { x: 76.7, z: 16, dx: 0, dz: -1 });
  kit.add([ten], { x: 9.2, z: -5, dx: 0, dz: 1 });
  const w = -26.9;
  kit.add([drill(['DRILL 1', 'BUMPER STOP'])], { x: -62, z: -w, dx: 1, dz: 0 });
  kit.add([drill(['DRILL 2', 'CONES'])], { x: -13, z: -w, dx: 1, dz: 0 });
  kit.add([drill(['DRILL 3', 'STALL PARKING'])], { x: 47, z: 1.4, dx: 1, dz: 0 });
  kit.add([drill(['DRILL 4', 'PARALLEL'])], { x: 64.6, z: -(BAY.n1 + 1.2), dx: 0, dz: 1 });
  kit.finish();
}

/** Same shape as buildWorld(): solids for the physics and an update for each frame. */
export function buildLot(scene, net) {
  const { update: updateSky } = buildSky(scene);
  const solids = net.solids();
  buildGround(scene);
  buildPaint(scene);
  buildParked(scene, net.parked.map((c) => ({ ...c, yaw: (c.north * Math.PI) / 2, color: PAINTS[c.paint % PAINTS.length] })));
  solids.push(...buildFurniture(scene, net));
  buildStrip(scene);
  buildSigns(scene, net, solids);
  freeze(scene);
  return { solids, beacons: [], update: updateSky };
}

const matrix = new THREE.Matrix4();
const turn = new THREE.Euler();

/** The people of downtown, plus their carts, the cones and a marker over the next goal. */
export class LotEffects extends DowntownEffects {
  constructor(scene, net, hazards, beacons) {
    super(scene, net, hazards, beacons);
    const { cone, orange } = coneModel();
    this.coneMesh = new THREE.InstancedMesh(cone, orange, hazards.cones.length);
    this.coneMesh.castShadow = true;
    this.coneMesh.frustumCulled = false; // they are at both ends of the course
    this.cartMesh = new THREE.InstancedMesh(cartModel(), FACES, Math.max(1, hazards.peds.filter((p) => p.cart).length));
    this.cartMesh.visible = hazards.peds.some((p) => p.cart);
    this.cartMesh.castShadow = true;
    this.cartMesh.frustumCulled = false;
    this.marker = new THREE.Mesh(new THREE.ConeGeometry(0.45, 0.9, 4).rotateX(Math.PI), new THREE.MeshBasicMaterial({ color: BLUE, transparent: true, opacity: 0.85 }));
    scene.add(this.coneMesh, this.cartMesh, this.marker);
  }

  update(alpha, dt) {
    super.update(alpha, dt);
    const { cones, peds, drills } = this.hazards;
    cones.forEach((c, i) => this.coneMesh.setMatrixAt(i, matrix.makeRotationFromEuler(turn.set(c.tilt, 0, 0)).setPosition(c.x, c.y, c.z)));
    this.coneMesh.instanceMatrix.needsUpdate = true;
    peds.filter((p) => p.cart).forEach((p, i) => {
      const [x, z] = [p.prev.x + (p.x - p.prev.x) * alpha, p.prev.z + (p.z - p.prev.z) * alpha];
      this.cartMesh.setMatrixAt(i, matrix.makeRotationFromEuler(turn.set(0, -p.heading, 0)).setPosition(x + Math.cos(p.heading) * 0.85, p.y, z + Math.sin(p.heading) * 0.85));
    });
    this.cartMesh.instanceMatrix.needsUpdate = true;
    const goal = drills.step?.target;
    this.marker.visible = !!goal;
    if (goal) this.marker.position.set(goal[0], 2.6 + Math.sin(this.clock * 3) * 0.15, -goal[1]);
    this.marker.rotation.y = this.clock;
  }
}
