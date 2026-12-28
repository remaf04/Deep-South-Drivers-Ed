// Draws the skills yard: an old airstrip with painted lanes, a curb, a low wall, cones, and trees beyond the grass.
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { addMesh, ASPHALT, freeze, limitSign, rebuilt, signKit, WHITE, YELLOW } from './world.js';
import { buildSky } from './sky.js';
import { lawn, random, roadway } from './surfaces.js';
import { foliage, TREES } from './trees.js';
import { instances } from './streetkit.js';
import { box } from './vehicles.js';
import { wider } from './garage.js';
import { CURB } from './lot.js';
import { BLUE, drillSign, FACES, LotEffects, painter } from './lotview.js';
import { BAR, KERB, LANE_WIDTH, PAD, SIDE_LANE, STALL, STRIP, WALK, WALL } from './yard.js';

const ROW = 30;
const PARK = [22, 46]; // the space beside the curb

function buildGround(scene) {
  const [x0, x1, n0, n1] = PAD;
  const asphalt = addMesh(scene, new THREE.PlaneGeometry(x1 - x0, n1 - n0).rotateX(-Math.PI / 2), roadway({ color: ASPHALT }));
  asphalt.position.set((x0 + x1) / 2, 0, -(n0 + n1) / 2);
  const corners = [[x0, n0], [x1, n0], [x1, n1], [x0, n1]].map(([x, n]) => new THREE.Vector2(x, n));
  const outer = new THREE.Shape([[-700, -700], [1100, -700], [1100, 700], [-700, 700]].map(([x, n]) => new THREE.Vector2(x, n)));
  outer.holes.push(new THREE.Path(corners));
  addMesh(scene, new THREE.ExtrudeGeometry(outer, { depth: CURB, bevelEnabled: false }).rotateX(-Math.PI / 2), lawn('#8a9063'));
  const slab = (a, b, c, d, top, color) => box(b - a, top + 0.1, d - c, (a + b) / 2, (top - 0.1) / 2, -(c + d) / 2, color);
  const wall = (color, low, high, out = 0) => box(WALL.x1 - WALL.x0 + out, high - low, 0.6 + out, (WALL.x0 + WALL.x1) / 2, (low + high) / 2, -(WALL.n - 0.3), color);
  addMesh(scene, mergeGeometries([
    slab(KERB.x0, KERB.x1, KERB.n - 0.18, KERB.n, CURB, '#d2cfc5'), // the curb, and the sidewalk behind it
    slab(KERB.x0, KERB.x1, KERB.n - KERB.deep, KERB.n - 0.18, CURB, '#b9b5aa'),
    wall('#b4573f', 0, WALL.height - 0.08), wall('#d9d4c8', WALL.height - 0.08, WALL.height, 0.08),
  ]), FACES).castShadow = true;
}

function buildPaint(scene) {
  const { strip, outline, arrow, bars, finish } = painter();
  const half = LANE_WIDTH / 2;
  const dashed = (x0, x1, n, color = YELLOW) => { for (let x = x0; x < x1; x += 7) strip([x, n], [Math.min(x1, x + 3), n], 0.12, color); };
  // One lane: behind, line and the narrow street
  for (const [a, b] of [[-6, 56], [60, 124], [190, 246]]) for (const side of [-1, 1]) strip([a, ROW + side * (half + (a > 180 ? 2.6 : 0))], [b, ROW + side * (half + (a > 180 ? 2.6 : 0))], 0.12, side > 0 ? YELLOW : WHITE);
  arrow(16, ROW, 1, 0);
  arrow(78, ROW, 1, 0);
  bars([{ dir: [1, 0], at: BAR, mid: ROW, half }]);
  for (let n = ROW - half - 1.4; n < ROW + half + 1.6; n += 1.05) strip([WALK[0], n], [WALK[1], n], 0.5);
  // Two lanes, for getting around the stalled car
  strip([128, ROW - LANE_WIDTH], [188, ROW - LANE_WIDTH], 0.12);
  strip([128, ROW + LANE_WIDTH], [188, ROW + LANE_WIDTH], 0.12);
  dashed(128, 188, ROW, WHITE);
  // The street with the curb
  dashed(KERB.x0, KERB.x1, KERB.n + 7.2);
  strip([KERB.x0, KERB.n + 10.8], [KERB.x1, KERB.n + 10.8], 0.12);
  outline({ x0: PARK[0], x1: PARK[1], n0: KERB.n + 0.02, n1: KERB.n + 2.6 }, BLUE, 0.16);
  // The long road
  const { n, x0, x1, shut } = STRIP;
  strip([x0, n - LANE_WIDTH], [x1, n - LANE_WIDTH], 0.14);
  strip([x0, n + LANE_WIDTH], [x1, n + LANE_WIDTH], 0.14, YELLOW);
  for (let x = x0; x < x1; x += 12) strip([x, n], [x + 3, n], 0.12);
  for (const x of [shut - 120, shut - 60]) { arrow(x, n - half, 0.8, 0.6); }
  // Backing up to the wall
  outline({ x0: 219.4, x1: 224.6, n0: WALL.n + 0.3, n1: WALL.n + 7 }, BLUE, 0.14);
  // The road beside the side lane
  strip([262, SIDE_LANE.n1 + LANE_WIDTH * 2], [330, SIDE_LANE.n1 + LANE_WIDTH * 2], 0.12);
  dashed(262, 330, SIDE_LANE.n1 + LANE_WIDTH);
  strip([SIDE_LANE.x1 + 0.25, SIDE_LANE.n1], [330, SIDE_LANE.n1], 0.12);
  finish(scene);
  return rebuilt(scene, (group) => { // as wide as the student's vehicle asks for
    const own = painter();
    const w = wider();
    for (const side of [-3, -1, 1, 3]) own.strip([STALL.x + side * 1.5 + Math.sign(side) * (w / 2), STALL.n0], [STALL.x + side * 1.5 + Math.sign(side) * (w / 2), STALL.n1 + 0.2], 0.1, YELLOW);
    own.strip([262, SIDE_LANE.n1], [SIDE_LANE.x0 - 0.25 - w, SIDE_LANE.n1], 0.12);
    for (const x of [SIDE_LANE.x0 - 0.25 - w, SIDE_LANE.x1 + 0.25]) own.strip([x, SIDE_LANE.n0], [x, SIDE_LANE.n1], 0.12);
    own.finish(group);
  });
}

function buildTrees(scene) {
  const rnd = random(47);
  const [x0, x1, n0, n1] = PAD;
  const spots = [];
  for (let i = 0; i < 170; i++) {
    const far = 14 + rnd() * 60;
    const t = rnd();
    const [x, n] = rnd() < 0.72 ? [x0 - 40 + t * (x1 - x0 + 80), rnd() < 0.5 ? n1 + far : n0 - far] : [rnd() < 0.5 ? x0 - far : x1 + far, n0 + t * (n1 - n0)];
    spots.push({ x, y: CURB - 0.1, z: -n, scale: 0.8 + rnd() * 0.5, yaw: rnd() * 6 });
  }
  const leaves = foliage();
  instances(scene, TREES.oak(), leaves, spots.filter((_, i) => i % 3 === 0));
  instances(scene, TREES.pine(), leaves, spots.filter((_, i) => i % 3));
}

function buildSigns(scene, net, solids) {
  const kit = signKit(scene, net, solids);
  const put = (lines, x, n) => kit.add([drillSign(lines)], { x, z: -n, dx: 1, dz: 0 });
  put(['LANE ENDS', 'MERGE LEFT'], STRIP.shut - 130, STRIP.n - LANE_WIDTH - 2);
  put(['LANE ENDS', 'MERGE LEFT'], STRIP.shut - 60, STRIP.n - LANE_WIDTH - 2);
  put(['STOP HERE', 'FOR PEOPLE'], BAR, ROW - LANE_WIDTH / 2 - 1.4);
  kit.add([limitSign(35)], { x: 0, z: -(STRIP.n - LANE_WIDTH - 2), dx: 1, dz: 0 });
  kit.finish();
}

/** Same shape as buildWorld(): solids for the physics and an update for each frame. */
export function buildYard(scene, net) {
  const { update } = buildSky(scene);
  const solids = net.solids();
  buildGround(scene);
  const fit = buildPaint(scene);
  buildTrees(scene);
  buildSigns(scene, net, solids);
  freeze(scene);
  return { solids, beacons: [], fit, update };
}

export { LotEffects as YardEffects };
