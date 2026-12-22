// Draws the DMV road test: its streets, shops and houses, and the marks for the three maneuvers.
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { addMesh, buildSky, DECAL, freeze, geometry, lambert, limitSign, plaque, random, ROAD_CLOSED, signKit, SIGNS, TREES, YELLOW } from './world.js';
import { instances } from './downtown.js';
import { BLUE, buildParked, buildStores, drillSign, FACES, painter, speckled } from './lotview.js';
import { box, paint } from './vehicles.js';
import { BARS, BAY, BLOCKS, LANES, NARROW, PULL, RADIUS, REVERSE, SHOP, SHOPS, STREETS, TURN, WALKS, WIDE } from './dmv.js';
import { CURB } from './lot.js';

const { maple: MAPLE, oak: OAK } = STREETS;
const FAR = 750; // how far the grass reaches
const WALK = [1.2, 2.8]; // the sidewalk on the residential streets, m from the curb

/** The outline of a block, with the corners at intersections rounded. */
function blockShape([x0, x1, n0, n1], round) {
  const far = (v) => (Math.abs(v) >= 300 ? Math.sign(v) * FAR : v);
  const shape = new THREE.Shape();
  const corners = [['sw', x0, n0, Math.PI], ['se', x1, n0, -Math.PI / 2], ['ne', x1, n1, 0], ['nw', x0, n1, Math.PI / 2]];
  corners.forEach(([name, x, n, from], i) => {
    if (round.includes(name)) shape.absarc(x + (name[1] === 'e' ? -RADIUS : RADIUS), n + (name[0] === 'n' ? -RADIUS : RADIUS), RADIUS, from, from + Math.PI / 2);
    else if (i) shape.lineTo(far(x), far(n));
    else shape.moveTo(far(x), far(n));
  });
  return shape;
}

function buildGround(scene) {
  const road = speckled('#55565a', 0.16);
  road.repeat.set(300 / 12, 190 / 12);
  addMesh(scene, new THREE.PlaneGeometry(300, 190).rotateX(-Math.PI / 2), lambert('#ffffff', { map: road })).position.set(65, 0, -20);

  // Blocks are concrete, with the curb as their edge; the lawns lie on top.
  const slabs = BLOCKS.map(({ at, round }) => new THREE.ExtrudeGeometry(blockShape(at, round), { depth: CURB, bevelEnabled: false, curveSegments: 8 }));
  addMesh(scene, mergeGeometries(slabs).rotateX(-Math.PI / 2), lambert('#c3c0b6'));

  const lawns = [];
  const lawn = (x0, x1, n0, n1) => {
    if (x1 - x0 < 0.2 || n1 - n0 < 0.2) return;
    const g = new THREE.PlaneGeometry(x1 - x0, n1 - n0).rotateX(-Math.PI / 2).translate((x0 + x1) / 2, CURB + 0.012, -(n0 + n1) / 2);
    const { position, uv } = g.attributes;
    for (let i = 0; i < uv.count; i++) uv.setXY(i, position.getX(i) / 9, position.getZ(i) / 9);
    lawns.push(g);
  };
  const shops = SHOP.from - WIDE;
  const [w, e] = [OAK - NARROW, OAK + NARROW];
  // Behind the sidewalks
  lawn(-FAR, w - WALK[1], -FAR, -WIDE - shops);
  lawn(e + WALK[1], FAR, -FAR, -WIDE - shops);
  lawn(-FAR, w - WALK[1], WIDE + shops, MAPLE - NARROW - WALK[1]);
  lawn(e + WALK[1], FAR, WIDE + shops, MAPLE - NARROW - WALK[1]);
  lawn(-FAR, FAR, MAPLE + NARROW + WALK[1], FAR);
  // Between the sidewalk and the curb
  const [near, wide] = [0.22, WALK[0]];
  for (const [a, b] of [[-45, w - 9], [e + 9, 215]]) lawn(a, b, MAPLE - NARROW - wide, MAPLE - NARROW - near);
  lawn(-45, 215, MAPLE + NARROW + near, MAPLE + NARROW + wide);
  for (const [a, b] of [[WIDE + 9, MAPLE - NARROW - 9], [-75, -WIDE - 9]]) {
    const [lo, hi] = [Math.min(a, b), Math.max(a, b)];
    lawn(w - wide, w - near, lo, hi);
    lawn(e + near, e + wide, lo, hi);
  }
  // Where the streets end
  lawn(-FAR, -85.3, -WIDE, WIDE);
  lawn(215.3, FAR, -WIDE, WIDE);
  lawn(-FAR, -45.3, MAPLE - NARROW, MAPLE + NARROW);
  lawn(215.3, FAR, MAPLE - NARROW, MAPLE + NARROW);
  lawn(w, e, -FAR, -75.3);
  addMesh(scene, mergeGeometries(lawns), lambert('#ffffff', { map: speckled('#6f9c4d', 0.09), ...DECAL }));
}

function buildPaint(scene, net) {
  const { strip, outline, arrow, bars, finish } = painter();
  const middle = (a, b) => {
    const [dx, dn] = [Math.sign(b[0] - a[0]), Math.sign(b[1] - a[1])];
    for (const s of [-0.13, 0.13]) strip([a[0] - dn * s, a[1] + dx * s], [b[0] - dn * s, b[1] + dx * s], 0.11, YELLOW);
  };
  middle([-85, 0], [WALKS.market - 2.2, 0]);
  middle([WALKS.market + 2.2, 0], [118, 0]);
  middle([142, 0], [215, 0]);
  middle([-45, MAPLE], [120, MAPLE]);
  middle([140, MAPLE], [215, MAPLE]);
  middle([OAK, 12.8], [OAK, 98.5]);
  middle([OAK, -75], [OAK, -12.8]);
  // Parking lanes on Commerce St
  for (const side of [-1, 1]) for (const [a, b] of [[-85, WALKS.market - 6], [WALKS.market + 6, 108], [152, 215]]) {
    strip([a, side * 3.7], [b, side * 3.7], 0.1);
    for (const x of [a, b]) strip([x, side * 3.7], [x, side * WIDE], 0.1);
  }
  bars([BARS[1], BARS[2], BARS[4], { dir: [-1, 0], at: -142, mid: LANES.wide, half: 1.9 }, { dir: [0, 1], at: -12.8, mid: OAK + LANES.narrow, half: 2.3 }]);
  for (const x of [WALKS.market, WALKS.commerce]) for (let n = -WIDE + 0.5; n < WIDE - 0.3; n += 1.05) strip([x - 1.3, n], [x + 1.3, n], 0.5);
  for (const n of [WALKS.oakSouth, WALKS.oakNorth]) for (let x = OAK - NARROW + 0.5; x < OAK + NARROW - 0.3; x += 1.05) strip([x, n - 1.3], [x, n + 1.3], 0.5);

  // The maneuvers, in blue
  const curb = MAPLE + NARROW;
  outline({ x0: REVERSE.x0 - 2.2, x1: REVERSE.x1 + 2.2, n0: curb - 2.9, n1: curb - 0.1 }, BLUE, 0.16);
  arrow(REVERSE.x1 + 7, curb - 1.6, 1, 0);
  for (const x of [TURN.x0, TURN.x1]) strip([x, MAPLE - NARROW + 0.1], [x, curb - 0.1], 0.16, BLUE);
  strip([PULL.x0, 3.7], [PULL.x1, 3.7], 0.18, BLUE);
  for (const x of [PULL.x0, PULL.x1]) strip([x, 3.7], [x, WIDE - 0.1], 0.18, BLUE);
  outline({ ...BAY, n1: WIDE - 0.08 }, BLUE, 0.18);
  finish(scene);
}

/** A small house, its front to +z: [walls that take a color, the rest]. */
function houseModel() {
  const [w, d, tall] = [13, 9, 3.1];
  const walls = [new THREE.BoxGeometry(w, tall, d).translate(0, tall / 2, 0)];
  const peak = tall + 2.3;
  for (const s of [-1, 1]) walls.push(geometry([s * w / 2, tall, -d / 2, s * w / 2, tall, d / 2, s * w / 2, peak, 0], s > 0 ? [0, 2, 1] : [0, 1, 2]).toNonIndexed());
  const plain = walls.map((g) => { const n = g.index ? g.toNonIndexed() : g; for (const k of Object.keys(n.attributes)) if (k !== 'position') n.deleteAttribute(k); n.computeVertexNormals(); return n; });
  const slope = Math.atan2(peak - tall, d / 2);
  const roof = (s) => paint(new THREE.BoxGeometry(w + 0.8, 0.16, Math.hypot(d / 2, peak - tall) + 0.6).rotateX(s * slope).translate(0, (tall + peak) / 2 + 0.03, s * (d / 4 + 0.05)), '#4d4a48');
  const trim = [roof(1), roof(-1), box(1.1, 2.1, 0.08, 0, 1.25, d / 2 + 0.03, '#5a2f22'), box(4.6, 0.14, 2, 0, 2.75, d / 2 + 0.95, '#efece2'), box(4.6, 0.2, 2, 0, 0.1, d / 2 + 0.95, '#b9b5aa'), box(0.9, 1.6, 0.9, -3.6, peak - 0.3, -1, '#8a5a48')];
  for (const x of [-2.1, 2.1]) trim.push(box(0.14, 2.7, 0.14, x, 1.4, d / 2 + 1.8, '#efece2'));
  for (const x of [-4.4, 4.4]) for (const s of [-1, 1]) trim.push(box(2, 1.4, 0.06, x, 1.75, s * (d / 2 + 0.02), '#efece2'), box(1.8, 1.2, 0.06, x, 1.75, s * (d / 2 + 0.04), '#3f5561'));
  return [mergeGeometries(plain), mergeGeometries(trim)];
}

const WALLS = ['#eceae2', '#c9d6dc', '#e6d9b8', '#b9c8b0', '#d9b9a6'];
const FACING = { S: 0, N: Math.PI, E: Math.PI / 2, W: -Math.PI / 2 };

function buildHouses(scene, net) {
  const [walls, trim] = houseModel();
  const poses = net.houses.map(({ x, n, face }, i) => ({ x, y: CURB, z: -n, yaw: FACING[face], color: WALLS[i % WALLS.length] }));
  instances(scene, walls, lambert('#ffffff'), poses);
  instances(scene, trim, FACES, poses.map(({ color, ...p }) => p));
  // A path from each door, and a driveway beside the house
  const paths = net.houses.flatMap(({ x, n, face }) => {
    const reach = 17 - NARROW - 4.5;
    const strip = (offset, w, from) => new THREE.PlaneGeometry(w, reach + from).rotateX(-Math.PI / 2).translate(offset, CURB + 0.03, 4.5 - from + (reach + from) / 2).rotateY(FACING[face]).translate(x, 0, -n);
    return [strip(0, 1.2, 0), strip(8.3, 3, 6)];
  });
  addMesh(scene, mergeGeometries(paths), lambert('#bdb9ae', DECAL));
}

function buildTrees(scene, net) {
  const rnd = random(33);
  const solids = [];
  const [oaks, pines, myrtles] = [[], [], []];
  const taken = [...net.houses.map(({ x, n }) => [x, n, 12]), ...SHOPS.map(([, x0, x1, side]) => [(x0 + x1) / 2, side * 17, (x1 - x0) / 2 + 6])];
  for (let i = 0; i < 420 && oaks.length + pines.length < 150; i++) {
    const [x, n] = [-150 + rnd() * 440, -120 + rnd() * 330];
    const open = Math.abs(n) > 13 && Math.abs(n - MAPLE) > 11.5 && Math.abs(x - OAK) > 11.5;
    if (!open || taken.some(([a, b, r]) => Math.hypot(a - x, b - n) < r)) continue;
    taken.push([x, n, 7]);
    (rnd() < 0.6 ? oaks : pines).push({ x, y: CURB - 0.1, z: -n, scale: 0.7 + rnd() * 0.45, yaw: rnd() * 6 });
  }
  for (const n of [28, 48, 72, 92]) for (const x of [OAK - 8.6, OAK + 8.6]) myrtles.push({ x, y: CURB - 0.1, z: -n, scale: 0.8 + rnd() * 0.3, yaw: rnd() * 6 });
  for (let x = -40; x < 116; x += 24) myrtles.push({ x: x + 0.5, y: CURB - 0.1, z: -(MAPLE + 9), scale: 0.8 + rnd() * 0.3, yaw: rnd() * 6 });
  for (const t of [...oaks, ...pines, ...myrtles]) solids.push({ x: t.x, z: t.z, hx: 0.2, hz: 0.2, what: 'a tree' });
  const leaves = lambert('#ffffff', { vertexColors: true, flatShading: true });
  instances(scene, TREES.oak(), leaves, oaks);
  instances(scene, TREES.pine(), leaves, pines);
  instances(scene, TREES.myrtle(), leaves, myrtles);
  return solids;
}

function buildSigns(scene, net, solids) {
  const kit = signKit(scene, net, solids);
  const add = (signs, x, n, dx, dn) => kit.add(signs, { x, z: -n, dx, dz: -dn });
  const all = [SIGNS.stop, plaque('ALL WAY', '#c1121f', '#fff')];
  add(all, 118.6, -7.1, 1, 0);
  add(all, 141.4, 7.1, -1, 0);
  add(all, OAK - 5.6, 13.4, 0, -1);
  add(all, OAK + 5.6, -13.4, 0, 1);
  add([SIGNS.stop], OAK + 5.6, 98.2, 0, 1);
  const slow = limitSign(25);
  add([slow], -26, -7.1, 1, 0);
  add([slow], 104, 7.1, -1, 0);
  add([slow], OAK + 5.5, 44, 0, 1);
  add([slow], OAK - 5.5, 84, 0, -1);
  add([slow], 114, MAPLE + 5.5, -1, 0);
  add([slow], 66, MAPLE - 5.5, 1, 0);
  add([drillSign(['REVERSE', '50 FEET'])], REVERSE.x1 + 3, MAPLE + 5.8, -1, 0);
  add([drillSign(['3-POINT', 'TURN HERE'])], TURN.x1 + 2, MAPLE + 5.8, -1, 0);
  add([drillSign(['PULL OVER', '12 INCHES'])], PULL.x1 + 1, 7.4, -1, 0);
  add([drillSign(['PARALLEL', 'PARK HERE'])], BAY.x1, 7.4, -1, 0);
  add([ROAD_CLOSED], -83, 0, -1, 0);
  add([ROAD_CLOSED], 213, 0, 1, 0);
  add([ROAD_CLOSED], -43, MAPLE, -1, 0);
  add([ROAD_CLOSED], 213, MAPLE, 1, 0);
  add([ROAD_CLOSED], OAK, -73, 0, -1);
  kit.finish();
}

/** Same shape as buildWorld(): solids for the physics and an update for each frame. */
export function buildDmv(scene, net) {
  const updateSky = buildSky(scene);
  const solids = net.solids();
  buildGround(scene);
  buildPaint(scene, net);
  buildParked(scene, net.curbside.map((c) => ({ ...c, yaw: c.side > 0 ? Math.PI : 0 })));
  for (const side of [1, -1]) buildStores(scene, SHOPS.filter((s) => s[3] === side).map(([name, x0, x1, , color]) => ({ name, color, x0, width: x1 - x0 })), side * SHOP.from, side, SHOP.deep);
  buildHouses(scene, net);
  solids.push(...buildTrees(scene, net));
  buildSigns(scene, net, solids);
  freeze(scene);
  return { solids, beacons: [], update: updateSky };
}
