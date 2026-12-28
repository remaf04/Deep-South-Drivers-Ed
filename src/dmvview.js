// Draws the DMV road test: its streets, shops and houses, and the marks for the three maneuvers.
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { addMesh, ASPHALT, freeze, geometry, limitSign, plaque, rebuilt, ROAD_CLOSED, signKit, SIGNS, YELLOW } from './world.js';
import { buildSky } from './sky.js';
import { canvasTexture, DECAL, edgeShade, lambert, lawn as grass, random, roadway, walls as wallsOf } from './surfaces.js';
import { foliage, TREES } from './trees.js';
import { buildParked } from './downtown.js';
import { instances } from './streetkit.js';
import { BLUE, buildStores, drillSign, FACES, painter } from './lotview.js';
import { box, paint } from './vehicles.js';
import { BARS, BAY, BLOCKS, LANES, NARROW, PULL, RADIUS, REVERSE, SHOP, SHOPS, STREETS, TURN, WALKS, WIDE } from './dmv.js';
import { CURB } from './lot.js';

const { maple: MAPLE, oak: OAK } = STREETS;
const FAR = 750; // how far the grass reaches
const TOP = 0.24; // m, width of the curb
const BEVEL = 0.035; // m
const WALK = [1.2, 2.8]; // the sidewalk on the residential streets, m from the curb

/** The outline of a block, with the corners at intersections rounded. */
function blockShape([x0, x1, n0, n1], round, radius = RADIUS) {
  const far = (v) => (Math.abs(v) >= 300 ? Math.sign(v) * FAR : v);
  const shape = new THREE.Shape();
  const corners = [['sw', x0, n0, Math.PI], ['se', x1, n0, -Math.PI / 2], ['ne', x1, n1, 0], ['nw', x0, n1, Math.PI / 2]];
  corners.forEach(([name, x, n, from], i) => {
    if (round.includes(name)) shape.absarc(x + (name[1] === 'e' ? -radius : radius), n + (name[0] === 'n' ? -radius : radius), radius, from, from + Math.PI / 2);
    else if (i) shape.lineTo(far(x), far(n));
    else shape.moveTo(far(x), far(n));
  });
  return shape;
}

const PIECE = 8; // m: long thin triangles are cut up, or their depth is too rough and they show through the car

/** A level rectangle whose picture repeats every tile metres. */
function ground(x0, x1, n0, n1, y, tile) {
  const thin = Math.min(x1 - x0, n1 - n0) < 6;
  const g = new THREE.PlaneGeometry(x1 - x0, n1 - n0, thin ? Math.ceil((x1 - x0) / PIECE) : 1, thin ? Math.ceil((n1 - n0) / PIECE) : 1)
    .rotateX(-Math.PI / 2).translate((x0 + x1) / 2, y, -(n0 + n1) / 2);
  const { position, uv } = g.attributes;
  for (let i = 0; i < uv.count; i++) uv.setXY(i, position.getX(i) / tile, position.getZ(i) / tile);
  return g;
}

/** The foot of every curb: lines of { x, n, ix, in }, where (ix, in) points into the block. */
function curbLines() {
  const [w, e, s, t] = [OAK - NARROW, OAK + NARROW, MAPLE - NARROW, MAPLE + NARROW];
  // Each goes round its block with the block on the left.
  const routes = [
    [[w, -80], [w, -WIDE], [-90, -WIDE]], [[220, -WIDE], [e, -WIDE], [e, -80]],
    [[-90, WIDE], [w, WIDE], [w, s], [-50, s]], [[220, s], [e, s], [e, WIDE], [220, WIDE]],
    [[-50, t], [220, t]],
    [[-85, -WIDE], [-85, WIDE]], [[215, WIDE], [215, -WIDE]], [[-45, s], [-45, t]], [[215, t], [215, s]], [[e, -75], [w, -75]],
  ];
  return routes.map((corners) => {
    const line = [];
    const run = (a, b) => {
      const l = Math.hypot(b[0] - a[0], b[1] - a[1]);
      const [dx, dn] = [(b[0] - a[0]) / l, (b[1] - a[1]) / l];
      const pieces = Math.ceil(l / PIECE);
      for (let i = 0; i <= pieces; i++) line.push({ x: a[0] + (dx * l * i) / pieces, n: a[1] + (dn * l * i) / pieces, ix: -dn, in: dx });
    };
    let from = corners[0];
    corners.slice(1).forEach((c, i) => {
      const next = corners[i + 2];
      const u = [Math.sign(c[0] - corners[i][0]), Math.sign(c[1] - corners[i][1])];
      if (!next) { run(from, c); return; }
      const v = [Math.sign(next[0] - c[0]), Math.sign(next[1] - c[1])];
      const start = [c[0] - u[0] * RADIUS, c[1] - u[1] * RADIUS];
      run(from, start);
      const center = [start[0] + v[0] * RADIUS, start[1] + v[1] * RADIUS];
      for (let k = 1; k < 8; k++) {
        const a = (k / 8) * (Math.PI / 2);
        const out = [u[0] * Math.sin(a) - v[0] * Math.cos(a), u[1] * Math.sin(a) - v[1] * Math.cos(a)];
        line.push({ x: center[0] + out[0] * RADIUS, n: center[1] + out[1] * RADIUS, ix: -out[0], in: -out[1] });
      }
      from = [c[0] + v[0] * RADIUS, c[1] + v[1] * RADIUS];
    });
    return line;
  });
}

/** A profile of [metres into the block, height] drawn along a line, with flat faces. */
function sweep(line, profile) {
  const position = [];
  const at = (p, [d, y]) => [p.x + p.ix * d, y, -(p.n + p.in * d)];
  for (let i = 1; i < line.length; i++) for (let j = 1; j < profile.length; j++) {
    const [a, b, c, d] = [at(line[i - 1], profile[j - 1]), at(line[i], profile[j - 1]), at(line[i], profile[j]), at(line[i - 1], profile[j])];
    position.push(...a, ...b, ...c, ...a, ...c, ...d);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(position, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(Array.from({ length: position.length / 3 }, (_, i) => [position[i * 3] / 1.5, position[i * 3 + 2] / 1.5]).flat(), 2));
  g.computeVertexNormals();
  return g;
}

function buildGround(scene) {
  addMesh(scene, new THREE.PlaneGeometry(300, 190).rotateX(-Math.PI / 2), roadway({ color: ASPHALT })).position.set(65, 0, -20);

  // What shows between the lawns far away
  const bases = BLOCKS.map(({ at: [x0, x1, n0, n1], round }) => new THREE.ShapeGeometry(blockShape([x0 + 0.1, x1 - 0.1, n0 + 0.1, n1 - 0.1], round, RADIUS - 0.1), 8));
  addMesh(scene, mergeGeometries(bases).rotateX(-Math.PI / 2).translate(0, CURB - 0.04, 0), lambert('#aaa79d'));

  // Light curbs with a beveled edge, and a darker sidewalk behind them
  const edges = curbLines();
  addMesh(scene, mergeGeometries(edges.map((line) => sweep(line, [[0, -0.02], [0, CURB - BEVEL], [BEVEL * 0.3, CURB - BEVEL * 0.3], [BEVEL, CURB], [TOP, CURB]]))), lambert('#e9e6dc', { emissive: '#4a4944' })); // light in its own shade too
  const gutters = edges.map((line) => {
    const g = sweep(line, [[-0.45, 0.012], [0.02, 0.012]]);
    const { uv } = g.attributes;
    for (let i = 0; i < uv.count; i++) uv.setXY(i, i % 6 < 2 || i % 6 === 3 ? 0 : 0.5, 0.5); // darkest at the curb
    return g;
  });
  addMesh(scene, mergeGeometries(gutters), edgeShade());
  const joints = canvasTexture(256, 256, (ctx, w, h) => {
    const rnd = random(12);
    ctx.fillStyle = '#aaa79d';
    ctx.fillRect(0, 0, w, h);
    for (let i = 0; i < 1500; i++) {
      ctx.fillStyle = `rgba(${rnd() < 0.5 ? '0,0,0' : '255,255,255'},${rnd() * 0.1})`;
      ctx.fillRect(rnd() * w, rnd() * h, 2, 2);
    }
    ctx.fillStyle = '#7d7a72';
    ctx.fillRect(0, 0, w, 5);
    ctx.fillRect(0, 0, 5, h);
  });
  joints.wrapS = joints.wrapT = THREE.RepeatWrapping;
  const walks = edges.map((line) => sweep(line, [[TOP, CURB - 0.002], [WALK[1] + 0.05, CURB - 0.002]]));
  for (const side of [-1, 1]) for (const [a, b] of [[-90, OAK - NARROW - 2], [OAK + NARROW + 2, 220]]) { // wider in front of the shops
    walks.push(ground(a, b, side * (WIDE + 3.5) - 0.9, side * (WIDE + 3.5) + 0.9, CURB - 0.002, 1.5).toNonIndexed());
  }
  addMesh(scene, mergeGeometries(walks), lambert('#ffffff', { map: joints }));

  const lawns = [];
  const lawn = (x0, x1, n0, n1) => {
    if (x1 - x0 < 0.2 || n1 - n0 < 0.2) return;
    lawns.push(ground(x0, x1, n0, n1, CURB + 0.012, 9));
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
  const [near, wide] = [TOP, WALK[0]];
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
  addMesh(scene, mergeGeometries(lawns), grass('#7f9a55', DECAL));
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
  bars([...Object.values(BARS), { dir: [-1, 0], at: -142, mid: LANES.wide, half: 1.9 }, { dir: [-1, 0], at: -142, mid: MAPLE + LANES.narrow, half: 2.3 }, { dir: [0, 1], at: -12.8, mid: OAK + LANES.narrow, half: 2.3 }]);
  for (const x of [WALKS.market, WALKS.commerce]) for (let n = -WIDE + 0.5; n < WIDE - 0.3; n += 1.05) strip([x - 1.3, n], [x + 1.3, n], 0.5);
  for (const n of [WALKS.oakSouth, WALKS.oakNorth]) for (let x = OAK - NARROW + 0.5; x < OAK + NARROW - 0.3; x += 1.05) strip([x, n - 1.3], [x, n + 1.3], 0.5);

  // The maneuvers, in blue
  const curb = MAPLE + NARROW;
  outline({ x0: REVERSE.x0 - 2.2, x1: REVERSE.x1 + 2.2, n0: curb - 2.9, n1: curb - 0.1 }, BLUE, 0.16);
  arrow(REVERSE.x1 + 7, curb - 1.6, 1, 0);
  for (const x of [TURN.x0, TURN.x1]) strip([x, MAPLE - NARROW + 0.1], [x, curb - 0.1], 0.16, BLUE);
  strip([PULL.x0, 3.7], [PULL.x1, 3.7], 0.18, BLUE);
  for (const x of [PULL.x0, PULL.x1]) strip([x, 3.7], [x, WIDE - 0.1], 0.18, BLUE);
  finish(scene);
  return rebuilt(scene, (group) => {
    const bay = painter();
    bay.outline({ ...BAY, n1: WIDE - 0.08 }, BLUE, 0.18);
    bay.finish(group);
  });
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
  instances(scene, walls, wallsOf('siding', '#ffffff'), poses);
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
  const leaves = foliage();
  instances(scene, TREES.oak(), leaves, oaks);
  instances(scene, TREES.pine(), leaves, pines);
  instances(scene, TREES.myrtle(), leaves, myrtles);
  return solids;
}

function buildSigns(scene, net, solids) {
  const kit = signKit(scene, net, solids);
  const add = (signs, x, n, dx, dn) => kit.add(signs, { x, z: -n, dx, dz: -dn });
  // Low enough for the driver to see the whole sign under the mirror, all the way to the bar.
  const stop = { ...SIGNS.stop, w: 0.92, h: 0.92, y: 1.86 };
  const all = [stop, { ...plaque('ALL WAY', '#c1121f', '#fff'), w: 0.8, h: 0.28, y: 1.2 }];
  add(all, 118.3, -(WIDE + 0.75), 1, 0);
  // Seen from the other street these are edge-on, just a pole, so they stand only while the
  // student is on their own street. They are out of view when they come and go.
  const own = (signs, x, n, [dx, dn], comes, goes) => {
    const group = new THREE.Group();
    scene.add(group);
    const poles = [];
    const alone = signKit(group, net, poles);
    alone.add(signs, { x, z: -n, dx, dz: -dn });
    alone.finish();
    solids.push(...poles);
    return (px, pn) => {
      if (goes(px, pn)) group.visible = false; else if (comes(px, pn)) group.visible = true;
      for (const pole of poles) pole.gone = !group.visible; // nothing to hit while it is hidden
    };
  };
  const standing = [
    // Across the first intersection, in view while the driver waits at the bar
    own(all, OAK + NARROW + 1.6, -(WIDE + 0.75), [1, 0], (x, n) => x < 100 && n < 10, (x, n) => n > 24),
    own(all, OAK - NARROW - 0.75, 13.1, [0, -1], (x, n) => n > 24, (x, n) => x < 105 && n < 10),
    own(all, OAK + NARROW + 0.75, 98.2, [0, 1], (x, n) => n < 60, (x, n) => x < 112 && n > 100),
    own(all, 118.3, MAPLE - NARROW - 0.75, [1, 0], (x, n) => x < 70 && n > 100, (x, n) => n < 85),
  ];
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
  return (x, n) => { for (const check of standing) check(x, n); };
}

/** Same shape as buildWorld(): solids for the physics and an update for each frame. */
export function buildDmv(scene, net) {
  const { update: updateSky } = buildSky(scene);
  const solids = net.solids();
  buildGround(scene);
  const fitBay = buildPaint(scene, net);
  const parked = net.curbside.map((c) => ({ ...c, y: 0, z: -c.n, yaw: c.side > 0 ? Math.PI : 0 }));
  const sort = buildParked(scene, parked.slice(1));
  let sortNeighbour = null;
  // The car in front of the parking space makes room for a pickup
  const fitNeighbour = rebuilt(scene, (group) => {
    solids[0].x = net.curbside[0].x;
    sortNeighbour = buildParked(group, [{ ...parked[0], x: solids[0].x }]);
  });
  for (const side of [1, -1]) buildStores(scene, SHOPS.filter((s) => s[3] === side).map(([name, x0, x1, , color]) => ({ name, color, x0, width: x1 - x0 })), side * SHOP.from, side, SHOP.deep);
  buildHouses(scene, net);
  solids.push(...buildTrees(scene, net));
  const showSigns = buildSigns(scene, net, solids);
  freeze(scene);
  return { solids, beacons: [], fit() { fitBay(); fitNeighbour(); }, update(position, weather) { updateSky(position, weather); sort(position); sortNeighbour(position); showSigns(position.x, -position.z); } };
}
