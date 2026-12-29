// Draws the way into Atlanta and its streets: the freeway with its barrier, the exit, sidewalks, shops, parking decks, the
// park and everything that stands about. The plan is in cityplan.js; the towers over it are part of the skyline in atlanta.js.
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { ATLANTA, facade, jersey, medianLamp, windowSheets } from './atlanta.js';
import { atlas } from './atlas.js';
import { inSquares, within } from './batching.js';
import { CITY, cornersOf, CURB, DECK_FLOOR } from './cityplan.js';
import { grove } from './impostors.js';
import { box, pole } from './kit.js';
import { Mold } from './mold.js';
import { LANE } from './network.js';
import { lightPools, reflective } from './nightview.js';
import { brickwork, pavements, walkSigns } from './streetkit.js';
import { canvasTexture, DECAL, footShade, lambert, lawn, random, roadway, wheelMarks } from './surfaces.js';
import { paint } from './vehicles.js';
import {
  addMesh, approaches, ASPHALT, buildDecals, buildSignals, crossSection, plate, postRoads, ribbon, ROAD_CLOSED, signKit, signText, TILE, tonedAs, WHITE, YELLOW, yawTowards,
} from './world.js';

/** Roads that are drawn here. */
export const isAtlanta = (road) => road.city || road.type === 'freeway' || !!road.beside;

const SHOPS = ['COFFEE', 'NOODLES', 'BOOKS', 'BIKE SHOP', 'DELI', 'PHARMACY', 'RECORDS', 'BAKERY', 'GALLERY', 'TACOS', 'FLORIST', 'GYM', 'PIZZA', 'THEATRE', 'FIRST BANK', 'HOTEL'];
const up = new THREE.Vector3(0, 1, 0);
const colored = () => lambert('#ffffff', { vertexColors: true });
/** Stands things up: { x, y, z, yaw, scale } -> what within() takes. */
const upright = ({ x, y, z, yaw = 0, scale = 1 }) => ({ x, z, matrix: new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), new THREE.Quaternion().setFromAxisAngle(up, yaw), new THREE.Vector3().setScalar(scale)) });

// ---------------------------------------------------------------- the freeway

const EDGE_CUT = 39; // m before the lights at which the city's own asphalt begins

function buildFreeway(scene, net, solids) {
  const road = net.road['atl-connector'];
  const { exit: { ramp, s: from, apart }, length } = road;
  const outer = road.med + road.lanes * LANE;
  const centers = [0, 1, 2].flatMap((i) => [net.laneOffset(road, i), -net.laneOffset(road, i)]);
  const both = (lines) => lines.flatMap(([at, ...rest]) => [[at, ...rest], [-at, ...rest]]);
  const lines = both([[road.med - 0.1, YELLOW], [road.med + LANE, WHITE, 'dash'], [road.med + 2 * LANE, WHITE, 'dash']]);
  const usual = crossSection(-road.paved, road.paved, centers, [...lines, ...both([[outer, WHITE]])]);
  const atExit = crossSection(-road.paved, road.paved, centers, [...lines, [-outer, WHITE], [outer, WHITE, 'dots', 0.24]]);
  const single = crossSection(-ramp.paved, ramp.paved, [0], [[-LANE / 2, YELLOW], [LANE / 2, WHITE]]);
  const beside = crossSection(-LANE / 2 - 1.4, ramp.paved, [0], [[LANE / 2, WHITE]]);
  const parts = new Map();
  const pave = (way, layout, s0, s1, { left = layout.left, right = layout.right, lift = 0 } = {}) => {
    const g = ribbon(net, way, { s0, s1, lift, left, right, uv: (lat, s) => [(lat - layout.left) / (layout.right - layout.left), s / TILE] });
    parts.set(layout, [...(parts.get(layout) ?? []), tonedAs(g)]);
  };
  pave(road, usual, 0, from - 46);
  pave(road, atExit, from - 46, from + apart);
  pave(road, usual, from + apart, length - EDGE_CUT);
  pave(ramp, beside, 0, apart, { lift: 0.02, left: -LANE / 2 + 0.14 });
  pave(ramp, single, apart, ramp.length - CITY.stub, { lift: 0.02 });
  for (const [layout, list] of parts) for (const g of inSquares(mergeGeometries(list), 700)) addMesh(scene, g, layout.material);
  // Where the exit lane begins, and the wedge between it and the freeway
  const white = roadway({ color: WHITE, ...DECAL });
  const wedge = [];
  addMesh(scene, tonedAs(ribbon(net, road, { s0: from - 46, s1: from + 0.5, left: () => outer + 0.05, right: (s) => road.paved + 1.75 * Math.max(0, (s - from + 46) / 46), lift: 0.012, uv: (o, s) => [0.02 + (o - outer) / 60, s / TILE] })), usual.material);
  wedge.push(ribbon(net, road, { s0: from - 46, s1: from, left: (s) => outer + LANE * ((s - from + 46) / 46) - 0.06, right: (s) => outer + LANE * ((s - from + 46) / 46) + 0.06, lift: 0.03, uv: () => [0, 0] }));
  for (let k = 0; k < 7; k++) { // chevrons on the gore
    const s = apart + 5 + k * 4;
    const p = net.sample(ramp, s);
    const q = net.near(p.x, p.z, 40).find((o) => o.road === road);
    if (!q) break;
    const wide = q.lat - LANE / 2 - outer; // between the two edge lines
    if (wide < 0.5) continue;
    wedge.push(ribbon(net, ramp, { s0: s, s1: s + 0.9, left: -LANE / 2 - wide, right: -LANE / 2 - 0.1, lift: 0.045, step: 1, uv: () => [0, 0] }));
  }
  addMesh(scene, mergeGeometries(wedge), white);

  // The barrier down the middle, with the tall lights of the last mile on it
  for (const g of inSquares(jersey(net, road, 30, length - 30, solids), 300)) {
    const mesh = addMesh(scene, g, colored());
    mesh.castShadow = true;
    const { center, radius } = g.boundingSphere;
    mesh.userData.still = { x: center.x, z: center.z, r: radius, to: 480 };
  }
  const spots = [];
  const { high, arm } = ATLANTA.connector.lights;
  for (let s = 900; s < length - 40; s += 52) { const p = net.sample(road, s); spots.push({ x: p.x, y: p.h, z: p.z, yaw: -Math.atan2(p.dx, -p.dz), p }); }
  const [lamps, sort] = within(medianLamp(), colored(), spots.map(upright), 520);
  scene.add(lamps);
  const heads = spots.flatMap(({ p }) => [-1, 1].map((side) => { const o = side * (arm + 0.2); return { x: p.x - p.dz * o, y: p.h + high + 0.66, z: p.z + p.dx * o, ground: p.h }; }));
  lightPools(scene, heads.map(({ x, z, ground }) => ({ x, y: ground + 0.12, z, r: 15 })), '#ffdca0', 0.22);
  return { heads, sort };
}

/** Limits and warnings along the way, and the exit's own signs. */
function buildSigns(scene, net, way, solids) {
  const kit = signKit(scene, net, solids);
  const { add, beside, finish } = kit;
  const limit = postRoads(kit, way);
  for (const [id, at, dir] of [['atl-b0-b1', 24, 1], ['atl-d2-e2', 58, -1], ['atl-c2-c3', 26, 1], ['atl-c3-c4', 56, -1]]) add([limit(30)], beside(net.road[id], at, dir, 1.1));
  const road = net.road['atl-connector'];
  const { exit: { ramp, apart } } = road;
  const panel = (w, h, y, color, draw) => ({ w, h, y, posts: 2, draw(ctx, W, H) { plate(ctx, W, H, color, '#fff'); ctx.fillStyle = '#fff'; draw(ctx, W, H); } });
  const gore = net.sample(ramp, apart + 60);
  const q = net.near(gore.x, gore.z, 40).find((o) => o.road === road);
  const lat = -(ramp.paved + (q.lat - ramp.paved - road.paved) / 2); // midway between the two
  add([panel(1.9, 1.7, 2.1, '#0b5a3c', (ctx, w, h) => { signText(ctx, 'EXIT', w / 2, h * 0.36, h * 0.36, w * 0.8); signText(ctx, '\u2197', w / 2, h * 0.74, h * 0.4, w * 0.6); })],
    { x: gore.x - gore.dz * lat, z: gore.z + gore.dx * lat, dx: gore.dx, dz: gore.dz });
  add([{ w: 1.2, h: 1.5, y: 2.3, draw(ctx, w, h) { plate(ctx, w, h, '#ffc20e', '#111'); ctx.fillStyle = '#111'; signText(ctx, 'EXIT', w / 2, h * 0.24, h * 0.22, w * 0.8); signText(ctx, '30', w / 2, h * 0.55, h * 0.36, w * 0.8); signText(ctx, 'MPH', w / 2, h * 0.84, h * 0.18, w * 0.7); } }], beside(ramp, apart + 50, 1));
  add([panel(4.2, 1.5, 2.6, '#0b5a3c', (ctx, w, h) => { signText(ctx, 'Welcome to', w / 2, h * 0.3, h * 0.26, w * 0.8); signText(ctx, 'ATLANTA', w / 2, h * 0.68, h * 0.42, w * 0.86); })], beside(ramp, ramp.length - 150, 1, 3.4));
  add([panel(4.2, 1.5, 2.6, '#0b5a3c', (ctx, w, h) => { signText(ctx, 'Atlanta', w / 2, h * 0.33, h * 0.34, w * 0.8); signText(ctx, 'City Limit', w / 2, h * 0.72, h * 0.26, w * 0.8); })], beside(road, 1980, 1, 3.4));
  add([panel(3.8, 1.3, 2.5, '#0b5a3c', (ctx, w, h) => { signText(ctx, '20  WEST', w / 2, h * 0.32, h * 0.34, w * 0.8); signText(ctx, 'Birmingham', w / 2, h * 0.72, h * 0.3, w * 0.8); })], beside(road, road.length - 90, -1, 3));
  // At the ends of the closed streets
  for (const o of net.roads) {
    if (!o.city || !o.stub) continue;
    const p = net.sample(o, o.length - 2.6);
    for (const across of [-4.6, 0, 4.6]) add([ROAD_CLOSED], { x: p.x - p.dz * across, z: p.z + p.dx * across, dx: p.dx, dz: p.dz });
  }
  finish();
}

/** Suburbs beside the freeway: flats and offices between the trees, each on level ground of its own. */
function buildSprawl(scene, net, maps, solids) {
  const list = net.sprawl;
  const material = facade({ amount: { value: 0 }, tone: { value: new THREE.Color() } }, maps, false, { fog: true });
  const g = paint(new THREE.BoxGeometry(1, 1, 1).translate(0, 0.5, 0), '#ffffff');
  g.setAttribute('color', new THREE.Float32BufferAttribute(Array.from({ length: g.attributes.position.count }, () => [1, 1, 1, 0]).flat(), 4));
  const mesh = new THREE.InstancedMesh(g, material, list.length * 3);
  const front = [];
  const matrix = new THREE.Matrix4();
  const turn = new THREE.Quaternion();
  let n = 0;
  const put = (x, y, z, w, h, d, color, glass, u) => {
    mesh.setMatrixAt(n, matrix.compose(new THREE.Vector3(x, y, z), turn, new THREE.Vector3(w, h, d)));
    mesh.setColorAt(n++, new THREE.Color(color));
    front.push(u, 0.02, glass);
  };
  const rnd = random(285);
  const lots = [];
  for (const { x, z, yaw, w, d, h, style } of list) {
    turn.setFromAxisAngle(up, yaw);
    const [cos, sin] = [Math.cos(yaw), Math.sin(yaw)];
    const at = (a, b) => [x + a * cos + b * sin, z - a * sin + b * cos];
    const grounds = [[-1, -1], [1, -1], [1, 1], [-1, 1], [0, 0]].map(([a, b]) => net.getTerrainHeight(...at((a * w) / 2, (b * d) / 2)));
    const [low, top] = [Math.min(...grounds) - 0.6, Math.max(...grounds)];
    const color = style === 'flats' ? ['#b98a6c', '#c9b79a', '#a5705a', '#d3c8b2'][Math.floor(rnd() * 4)] : ['#8fa6b2', '#7e97a5', '#a9a49a', '#6f8896'][Math.floor(rnd() * 4)];
    put(x, low, z, w + 0.8, top - low + 0.35, d + 0.8, '#8f8b82', 0, rnd()); // what it stands on
    put(x, top + 0.3, z, w, h, d, color, style === 'office' ? 0.9 : 0, Math.floor(rnd() * 32) / 32);
    const [cx, cz] = at(w * 0.1, 0);
    put(cx, top + 0.3 + h, cz, w * 0.4, 2.6, d * 0.45, '#8b8d8c', 0, 0);
    solids.push({ x, z, hx: w / 2 + 0.4, hz: d / 2 + 0.4, yaw, height: h, what: 'a building' });
    lots.push({ x, y: top, z });
  }
  g.setAttribute('front', new THREE.InstancedBufferAttribute(new Float32Array(front), 3));
  mesh.computeBoundingSphere();
  mesh.castShadow = true;
  scene.add(mesh);
}

// ---------------------------------------------------------------- the streets

function buildStreets(scene, net) {
  const { city } = net;
  const { level } = city;
  const edge = { x0: Math.min(...city.blocks.map((o) => o.x0)), x1: Math.max(...city.blocks.map((o) => o.x1)), z0: Math.min(...city.blocks.map((o) => o.z0)), z1: Math.max(...city.blocks.map((o) => o.z1)) };
  const ground = addMesh(scene, new THREE.PlaneGeometry(edge.x1 - edge.x0, edge.z1 - edge.z0).rotateX(-Math.PI / 2), roadway({ color: ASPHALT }));
  ground.position.set((edge.x0 + edge.x1) / 2, level, (edge.z0 + edge.z1) / 2);
  pavements(scene, city.blocks.map((o) => ({ ...o, r: cornersOf(net, o) })), level);

  const streets = net.roads.filter((r) => r.city);
  const plain = { uv: () => [0, 0], lift: 0.02, step: 200 };
  const [white, yellow, marks] = [[], [], []];
  const line = (list, road, s0, s1, lat, wide = 0.12) => list.push(ribbon(net, road, { ...plain, s0, s1, left: lat - wide / 2, right: lat + wide / 2 }));
  for (const road of streets) {
    const [a, b] = [road.stub ? 6 : 6.2, road.stub ? road.length - 4 : road.length - 6.2];
    for (const lat of [-0.13, 0.13]) line(yellow, road, a, b, lat);
    for (const side of [-1, 1]) {
      for (let s = a + 1.5; s < b - 2; s += 9) line(white, road, s, s + 3, side * LANE);
      line(white, road, a, b, side * (2 * LANE + 0.12), 0.1);
      for (const lane of [0, 1]) for (const wheel of [-0.8, 0.8]) {
        const lat = side * net.laneOffset(road, lane) + wheel;
        marks.push(ribbon(net, road, { s0: 0, s1: road.length, left: lat - 0.58, right: lat + 0.58, lift: 0.012, step: 200, uv: (o) => [(o - lat + 0.58) / 1.16, 0.5] }));
      }
    }
  }
  // The last yards of the freeway and of the ramp lie on the city's asphalt
  const way = net.road['atl-connector'];
  const L = way.length;
  for (const side of [-1, 1]) {
    line(yellow, way, L - EDGE_CUT, L - 6, side * (way.med - 0.1));
    line(white, way, L - EDGE_CUT, L - 6, side * (way.med + way.lanes * LANE));
    for (let s = L - EDGE_CUT + 2; s < L - 8; s += 9) for (const k of [1, 2]) line(white, way, s, s + 3, side * (way.med + k * LANE));
  }
  const { ramp } = way.exit;
  line(yellow, ramp, ramp.length - CITY.stub, ramp.length - 6, -LANE / 2);
  line(white, ramp, ramp.length - CITY.stub, ramp.length - 6, LANE / 2);
  addMesh(scene, mergeGeometries(white), roadway({ color: WHITE, ...DECAL }));
  addMesh(scene, mergeGeometries(yellow), roadway({ color: YELLOW, ...DECAL }));
  addMesh(scene, mergeGeometries(marks), wheelMarks());
}

// ---------------------------------------------------------------- what stands on the blocks

/** Where the closed streets stop, and which way they lead there. The south has the towers behind it. */
const streetEnds = (net) => net.roads.filter((r) => r.city && r.stub).map((r) => { const p = net.sample(r, r.length); return { x: p.x, z: p.z, dx: Math.round(p.dx), dz: Math.round(p.dz) }; }).filter((p) => p.dz < 1);

/** Trees round the back of the city and along the ways into it. */
function plantOutskirts(scene, net) {
  const { blocks } = net.city;
  const [x0, x1, z0, z1] = [Math.min(...blocks.map((o) => o.x0)), Math.max(...blocks.map((o) => o.x1)), Math.min(...blocks.map((o) => o.z0)), Math.max(...blocks.map((o) => o.z1))];
  const rnd = random(47);
  const ends = streetEnds(net);
  const spots = [];
  const put = (x, z, least = 9) => {
    if (net.clearance(x, z) < least || net.city.covers(x, z) || net.sprawl.some((o) => Math.hypot(o.x - x, o.z - z) < o.r + 5)) return;
    if (ends.some((e) => Math.abs(x - e.x - e.dx * 15) < (e.dx ? 15 : 29) && Math.abs(z - e.z - e.dz * 15) < (e.dz ? 15 : 29))) return;
    spots.push({ x, z, y: net.getTerrainHeight(x, z) - 0.1, scale: 0.75 + rnd() * 0.55, turn: rnd() * 6 });
  };
  for (let x = x0 - 30; x < x1 + 30; x += 12) put(x + rnd() * 8, z0 - 8 - rnd() * 26);
  for (let z = z0 - 20; z < z1; z += 12) { put(x0 - 8 - rnd() * 26, z + rnd() * 8); put(x1 + 8 + rnd() * 26, z + rnd() * 8); }
  for (const road of [net.road['atl-exit'], net.road['atl-connector']]) for (let s = road.length - 260; s < road.length - 60; s += 13) for (const side of [-1, 1]) {
    const p = net.sample(road, s + rnd() * 8);
    const lat = side * (road.paved + 11 + rnd() * 16);
    put(p.x - p.dz * lat, p.z + p.dx * lat);
  }
  const sorts = ['oak', 'pine'].map((kind) => grove(scene, kind, spots.filter((_, k) => (kind === 'oak') === k % 3 > 0), { reach: 1100 }));
  return (eye) => { for (const sort of sorts) sort(eye); };
}

function buildDecks(parts, { x0, x1, z0, z1, floors }, y0, solids) {
  const [x, z, w, d] = [(x0 + x1) / 2, (z0 + z1) / 2, x1 - x0, z1 - z0];
  const bit = (g, color) => parts.push(paint(g, color));
  bit(box(w - 5, floors * DECK_FLOOR, d - 5, x, y0 + (floors * DECK_FLOOR) / 2, z), '#2b2c2d'); // the dark inside
  for (let k = 1; k <= floors; k++) {
    const y = y0 + k * DECK_FLOOR;
    bit(box(w, 0.35, d, x, y, z), '#a7a297');
    for (const s of [-1, 1]) { bit(box(w, 1.05, 0.2, x, y + 0.6, z + s * (d / 2 - 0.1)), '#c4beb1'); bit(box(0.2, 1.05, d, x + s * (w / 2 - 0.1), y + 0.6, z), '#c4beb1'); }
  }
  for (const s of [-1, 1]) {
    for (let k = 0; k <= 5; k++) bit(box(0.55, floors * DECK_FLOOR, 0.55, x - w / 2 + 0.3 + (k * (w - 0.6)) / 5, y0 + (floors * DECK_FLOOR) / 2, z + s * (d / 2 - 0.35)), '#b5afa2');
    for (let k = 1; k < 5; k++) bit(box(0.55, floors * DECK_FLOOR, 0.55, x + s * (w / 2 - 0.35), y0 + (floors * DECK_FLOOR) / 2, z - d / 2 + 0.3 + (k * (d - 0.6)) / 5), '#b5afa2');
  }
  bit(box(5, floors * DECK_FLOOR + 4, 5, x0 + 2.6, y0 + (floors * DECK_FLOOR + 4) / 2, z0 + 2.6), '#9c5a44'); // stairs
  solids.push({ x, z, hx: w / 2, hz: d / 2, height: floors * DECK_FLOOR, what: 'a parking deck' });
}

function buildBlocks(scene, net, solids) {
  const { city } = net;
  const base = city.level + CURB;
  const rnd = random(1864);
  const { building, finish } = brickwork(SHOPS, base, rnd, solids);
  const parts = [];
  const signs = [];
  city.parcels.forEach((o) => {
    const { kind, x0, x1, z0, z1, floors, streets } = o;
    if (kind === 'deck') {
      buildDecks(parts, o, base - 0.02, solids);
      for (const face of streets) signs.push({ ...o, face });
      return;
    }
    building(x0, x1, z0, z1, floors, [...streets]);
    const top = base + 4.2 + floors * 3.5;
    if (kind === 'brick') { // machines on the roof, and a water tank on some
      const [x, z] = [(x0 + x1) / 2, (z0 + z1) / 2];
      for (let k = 0; k < 4; k++) parts.push(paint(box(2 + rnd() * 2.5, 1.3 + rnd(), 1.8 + rnd() * 2, x + (rnd() - 0.5) * (x1 - x0 - 10), top + 1.2, z + (rnd() - 0.5) * (z1 - z0 - 10)), ['#a9aba8', '#8f9391', '#bcb8ae'][k % 3]));
      if (rnd() < 0.3) parts.push(paint(pole(1.9, 1.9, 3.4, x + 6, top + 2.4, z - 5, 14), '#7a5a42'), paint(new THREE.ConeGeometry(2.1, 1.2, 14).translate(x + 6, top + 6.4, z - 5), '#5b4433'), ...[-1, 1].flatMap((a) => [-1, 1].map((b) => paint(box(0.18, 2.4, 0.18, x + 6 + a * 1.2, top + 1.2, z - 5 + b * 1.2), '#4c4640'))));
    }
  });
  for (const { x, z, dx, dz } of streetEnds(net)) { // a building across the way behind every barricade
    const [cx, cz, hw, hd] = [x + dx * 15, z + dz * 15, dx ? 9 : 23, dz ? 9 : 23];
    parts.push(paint(box(hw * 2 + 4, 1.2, hd * 2 + 4, cx, base - 0.6, cz), '#a7a297'));
    building(cx - hw, cx + hw, cz - hd, cz + hd, 2 + Math.floor(rnd() * 4), [dx ? (dx > 0 ? 'W' : 'E') : dz > 0 ? 'N' : 'S']);
  }
  finish(scene);
  // PARKING, in the round letters every deck has
  const face = canvasTexture(256, 64, (ctx, w, h) => { plate(ctx, w, h, '#1d4f91', '#fff'); ctx.fillStyle = '#fff'; signText(ctx, 'P  PARKING', w / 2, h * 0.54, h * 0.56, w * 0.9); });
  const boards = signs.map(({ x0, x1, z0, z1, face: f }) => {
    const [x, z, dx, dz] = { N: [(x0 + x1) / 2, z0 - 0.1, 0, -1], S: [(x0 + x1) / 2, z1 + 0.1, 0, 1], E: [x1 + 0.1, (z0 + z1) / 2, 1, 0], W: [x0 - 0.1, (z0 + z1) / 2, -1, 0] }[f];
    return new THREE.PlaneGeometry(7.2, 1.8).rotateY(yawTowards(dx, dz)).translate(x, base + DECK_FLOOR + 0.55, z);
  });
  if (boards.length) addMesh(scene, mergeGeometries(boards), reflective(lambert('#ffffff', { map: face, emissive: '#ffffff', emissiveMap: face, emissiveIntensity: 0.3 })));
  return parts;
}

/** The park: lawns, crossing walks, and a ring of water jets to run through on a hot day. Returns its fountain's update(). */
function buildPark(scene, net, parts, trees, benches, solids) {
  const y = net.city.level + CURB;
  const rnd = random(1996);
  const jets = [];
  for (const { x0, x1, z0, z1 } of net.city.parks) {
    const [x, z] = [(x0 + x1) / 2, (z0 + z1) / 2];
    const grass = [];
    const [walk, plaza] = [3.4, 21];
    for (const [sx, sz] of [[1, 1], [-1, 1], [-1, -1], [1, -1]]) { // four lawns round a round plaza
      const shape = new THREE.Shape();
      const [w, d] = [(x1 - x0) / 2, (z1 - z0) / 2];
      const a = Math.asin(walk / 2 / plaza);
      const points = [[w - 0.4, walk / 2], [w - 0.4, d - 0.4], [walk / 2, d - 0.4]];
      for (let k = 0; k <= 8; k++) { const t = Math.PI / 2 - a - ((Math.PI / 2 - 2 * a) * k) / 8; points.push([Math.cos(t) * plaza, Math.sin(t) * plaza]); }
      points.forEach(([px, pz], k) => shape[k ? 'lineTo' : 'moveTo'](sx * px, -sz * pz));
      grass.push(new THREE.ExtrudeGeometry(shape, { depth: 0.09, bevelEnabled: false }).rotateX(-Math.PI / 2).translate(x, y, z));
      for (let k = 0; k < 7; k++) {
        const [tx, tz] = [x + sx * (17 + rnd() * (w - 21)), z + sz * (17 + rnd() * (d - 21))];
        if (Math.hypot(tx - x, tz - z) > plaza + 3) trees.push({ kind: k % 5 ? 'oak' : 'maple', x: tx, z: tz, y: y - 0.05, scale: 0.55 + rnd() * 0.3, turn: rnd() * 6 });
      }
      const t = Math.PI / 4;
      benches.push({ x: x + sx * Math.cos(t) * (plaza - 1.4), z: z + sz * Math.sin(t) * (plaza - 1.4), y, yaw: Math.atan2(sx, sz) + Math.PI });
    }
    addMesh(scene, mergeGeometries(grass), lawn('#8a9a5e'));
    parts.push(paint(new THREE.CylinderGeometry(12.4, 12.4, 0.05, 48).translate(x, y + 0.02, z), '#a39a8b'), paint(new THREE.TorusGeometry(9, 0.35, 6, 48).rotateX(Math.PI / 2).translate(x, y + 0.02, z), '#5f8294'));
    for (const [r, n] of [[9, 26], [4.6, 13]]) for (let k = 0; k < n; k++) jets.push({ x: x + Math.cos((k / n) * 6.283) * r, z: z + Math.sin((k / n) * 6.283) * r, y, k: k / n, r });
    parts.push(paint(box(5, 1.1, 0.7, x, y + 0.55, z0 + 3), '#8d8577'));
    solids.push({ x, z: z0 + 3, hx: 2.5, hz: 0.35, height: 1.1, what: 'a park sign' });
  }
  const water = new THREE.InstancedMesh(new THREE.ConeGeometry(0.16, 1, 7, 1, true).translate(0, 0.5, 0), new THREE.MeshLambertMaterial({ color: '#eef7fb', emissive: '#6f8d9a', transparent: true, opacity: 0.55, depthWrite: false }), Math.max(1, jets.length));
  water.frustumCulled = false;
  scene.add(water);
  const m = new THREE.Matrix4();
  let last = 0;
  return (eye) => {
    const now = performance.now() / 1000;
    if (now - last < 0.04) return;
    last = now;
    water.visible = jets.length > 0 && Math.hypot(jets[0].x - eye.x, jets[0].z - eye.z) < 160;
    if (!water.visible) return;
    jets.forEach((j, i) => { const h = Math.max(0.15, (j.r > 6 ? 2.6 : 4) * (0.62 + 0.38 * Math.sin(now * 1.6 + j.k * 12.6))); water.setMatrixAt(i, m.makeScale(1, h, 1).setPosition(j.x, j.y, j.z)); });
    water.instanceMatrix.needsUpdate = true;
  };
}

// ---------------------------------------------------------------- along the curbs

function buildCurbside(scene, net, trees, benches, solids) {
  const { city } = net;
  const { paved } = city;
  const y = city.level + CURB;
  const rnd = random(11);
  const lamps = [];
  const bits = { hydrant: [], bin: [], planter: [], meter: [] };
  const at = (road, s, lat) => { const p = net.sample(road, s); return { x: p.x - p.dz * lat, z: p.z + p.dx * lat, y, yaw: -Math.atan2(p.dz, p.dx) }; };
  for (const road of net.roads) {
    if (!road.city || road.stub) continue;
    for (const side of [-1, 1]) {
      for (const s of side > 0 ? [18, road.length - 22] : [22, road.length - 18]) lamps.push({ ...at(road, s, side * (paved + 0.95)), yaw: at(road, s, 0).yaw + (side > 0 ? 0 : Math.PI) });
      for (const s of [30, 41, 52]) if (rnd() < 0.85) trees.push({ kind: rnd() < 0.72 ? 'oak' : rnd() < 0.6 ? 'myrtle' : 'maple', ...at(road, s + (side > 0 ? 0 : 5), side * (paved + 1.25)), y: y - 0.1, scale: 0.42 + rnd() * 0.16, turn: rnd() * 6 });
      if (rnd() < 0.4) bits.hydrant.push(at(road, 14 + rnd() * 3, side * (paved + 0.98)));
      if (rnd() < 0.6) bits.bin.push(at(road, 13 + rnd() * 2, side * (paved + 1.15)));
      if (rnd() < 0.5) bits.planter.push(at(road, 35.5, side * (paved + 1.1)));
      if (rnd() < 0.45) benches.push({ ...at(road, 46.5 + (side > 0 ? 0 : 5), side * (paved + 1.3)), yaw: at(road, 0, 0).yaw + (side > 0 ? 0 : Math.PI) });
    }
  }
  const sorts = [];
  const many = (parts, spots, reach) => {
    if (!spots.length) return;
    const [mesh, sort] = within(mergeGeometries(parts), colored(), spots.map(upright), reach);
    mesh.castShadow = mesh.receiveShadow = true;
    scene.add(mesh);
    sorts.push(sort);
  };
  const [dark, wood] = ['#23282b', '#8a6547'];
  const reach = 2.2; // m of the lamp's arm over the street, towards local -z
  many([paint(pole(0.09, 0.07, 7.4, 0, 0, 0, 8), dark), paint(box(0.08, 0.08, reach, 0, 7.3, -reach / 2), dark), paint(box(0.3, 0.12, 0.75, 0, 7.24, -reach), '#fff3d6'), paint(pole(0.16, 0.12, 0.7, 0, 0, 0, 8), dark)], lamps, 300);
  many([paint(pole(0.13, 0.12, 0.6, 0, 0, 0, 10), '#c4352a'), paint(new THREE.SphereGeometry(0.13, 10, 6).translate(0, 0.62, 0), '#c4352a'), paint(box(0.4, 0.13, 0.13, 0, 0.42, 0), '#c4352a')], bits.hydrant, 90);
  many([paint(pole(0.29, 0.27, 0.95, 0, 0, 0, 12), '#2f4a3d'), paint(pole(0.31, 0.2, 0.12, 0, 0.95, 0, 12), '#1f2f28')], bits.bin, 90);
  many([paint(box(1.7, 0.5, 0.7, 0, 0.25, 0), '#a89f90'), ...[-0.55, -0.18, 0.2, 0.58].map((x, k) => paint(new THREE.IcosahedronGeometry(0.33, 0).translate(x, 0.65, (k % 2) * 0.12 - 0.06), ['#5d7a3c', '#6f8b45', '#547034', '#7a8f4d'][k]))], bits.planter, 110);
  many([...[-0.09, 0.09, 0.27].map((z) => paint(box(1.7, 0.05, 0.14, 0, 0.46, z), wood)), ...[0.62, 0.8].map((h) => paint(box(1.7, 0.13, 0.04, 0, h, 0.36), wood)), ...[-0.7, 0.7].map((x) => paint(box(0.06, 0.88, 0.5, x, 0.44, 0.13), dark))], benches, 110);
  for (const o of lamps) solids.push({ x: o.x, z: o.z, hx: 0.11, hz: 0.11, what: 'a street light' });
  for (const o of bits.hydrant) solids.push({ x: o.x, z: o.z, hx: 0.14, hz: 0.14, height: 0.8, what: 'a fire hydrant' });
  for (const o of bits.planter) solids.push({ x: o.x, z: o.z, hx: 0.85, hz: 0.35, yaw: o.yaw, height: 0.6, what: 'a planter' });
  for (const kind of new Set(trees.map((t) => t.kind))) {
    const mine = trees.filter((t) => t.kind === kind);
    sorts.push(grove(scene, kind, mine, { reach: 520 }));
    for (const t of mine) solids.push({ x: t.x, z: t.z, hx: 0.16, hz: 0.16, what: 'a tree' });
  }
  const shades = new THREE.InstancedMesh(new THREE.PlaneGeometry(2, 2).rotateX(-Math.PI / 2), footShade(), trees.length + lamps.length);
  [...trees.map((t) => ({ ...t, y: y + 0.02, scale: 0.9 })), ...lamps.map((t) => ({ ...t, y: y + 0.02, scale: 0.4 }))].forEach((o, i) => shades.setMatrixAt(i, upright(o).matrix));
  shades.computeBoundingSphere();
  scene.add(shades);
  const heads = lamps.map((o) => ({ x: o.x - Math.sin(o.yaw) * reach, y: y + 7.2, z: o.z - Math.cos(o.yaw) * reach }));
  lightPools(scene, heads.map(({ x, z }) => ({ x, y: city.level + 0.03, z, r: 11 })), '#ffd9a0', 0.2);
  return { heads, sort(position) { for (const f of sorts) f(position); } };
}

/** Concrete across the ends of the closed streets, and drums before it. */
function buildBarriers(scene, net, solids) {
  const parts = [];
  for (const road of net.roads) {
    if (!road.city || !road.stub) continue;
    const p = net.sample(road, road.length - 1.2);
    const yaw = -Math.atan2(p.dz, p.dx);
    const m = new Mold();
    for (let k = -2; k <= 2; k++) { m.box(0.6, 0.3, 3.3, 0, 0.15, k * 3.4, '#b4afa3'); m.box(0.26, 0.8, 3.3, 0, 0.65, k * 3.4, k % 2 ? '#c9c4b8' : '#bcb7ab'); m.box(0.28, 0.16, 0.6, 0, 0.8, k * 3.4, '#e8792b'); }
    for (const z of [-6.6, -3.3, 0, 3.3, 6.6]) { m.add(pole(0.28, 0.24, 1, -3.4, 0, z, 10), '#e8792b'); for (const h of [0.35, 0.7]) m.add(pole(0.275, 0.265, 0.14, -3.4, h, z, 10), '#f2efe6'); }
    const g = m.done().rotateY(yaw).translate(p.x, p.h, p.z);
    parts.push(g);
    solids.push({ x: p.x, z: p.z, hx: 0.35, hz: 8.8, yaw, height: 3, end: true, what: 'a concrete barrier' });
  }
  const mesh = addMesh(scene, mergeGeometries(parts), colored());
  mesh.castShadow = true;
}

/** The cross street's name over every light. */
function buildNames(scene, net) {
  const names = [...new Set(net.roads.filter((r) => r.city).map((r) => r.name))];
  const { maps, faces } = atlas(names.map((name) => ({ w: 512, h: 96, draw(ctx, w, h) { plate(ctx, w, h, '#0b5a3c', '#fff'); ctx.fillStyle = '#fff'; signText(ctx, name.replace(' Street', ' St').replace(' Avenue', ' Ave'), w / 2, h * 0.54, h * 0.6, w * 0.92); } })));
  const boards = maps.map(() => []);
  for (const { road, dir, node } of approaches(net)) {
    if (!node.city || road.stub) continue;
    const p = net.sample(road, dir > 0 ? road.length : 0);
    const f = { x: p.dx * dir, z: p.dz * dir };
    const cross = Object.values(node.arms).map((a) => a.road).find((r) => r.name !== road.name && r.city && Math.abs(net.sample(r, 0).dx * f.x + net.sample(r, 0).dz * f.z) < 0.5);
    const { page, uv: [u0, v0, u1, v1] } = faces[names.indexOf(cross.name)];
    const g = new THREE.PlaneGeometry(2.7, 0.5).translate(node.city && road.med ? 0 : -1.1, 6.35, 0.12);
    const { uv } = g.attributes;
    for (let k = 0; k < 4; k++) uv.setXY(k, u0 + (u1 - u0) * uv.getX(k), v0 + (v1 - v0) * uv.getY(k));
    const reach = node.half - 1;
    boards[page].push(g.rotateY(yawTowards(-f.x, -f.z)).translate(node.x + f.x * reach, node.h, node.z + f.z * reach));
  }
  maps.forEach((map, k) => { if (boards[k].length) addMesh(scene, mergeGeometries(boards[k]), reflective(lambert('#ffffff', { map, emissive: '#ffffff', emissiveMap: map, emissiveIntensity: 0.2, side: THREE.DoubleSide }))); });
}

/** Everything. Returns { update(eye), glow(glows, eye) }. */
export function buildAtlanta(scene, net, solids) {
  const { city } = net;
  const way = Object.assign(Object.create(net), { roads: net.roads.filter((r) => r.type === 'freeway' || r.beside), nodes: [], workZones: [], rail: null });
  const freeway = buildFreeway(scene, net, solids);
  buildDecals(scene, way);
  buildSigns(scene, net, way, solids);
  buildSprawl(scene, net, windowSheets(), solids);
  const outskirts = plantOutskirts(scene, net);

  const town = new THREE.Group(); // drawn as a whole or not at all
  const streets = Object.assign(Object.create(net), { roads: net.roads.filter((r) => r.city), nodes: city.nodes, workZones: [], rail: null });
  buildStreets(town, net);
  buildDecals(town, streets);
  const [trees, benches] = [[], []];
  const parts = buildBlocks(town, net, solids);
  const fountain = buildPark(town, net, parts, trees, benches, solids);
  for (const g of inSquares(mergeGeometries(parts.map((g) => { const o = g.index ? g.toNonIndexed() : g; o.deleteAttribute('uv'); return o; })), 180)) addMesh(town, g, colored()).castShadow = true;
  const curbs = buildCurbside(town, net, trees, benches, solids);
  buildBarriers(town, net, solids);
  buildNames(town, net);
  const signals = buildSignals(town, net, solids, (node, road) => node.city && !road.stub);
  const showWalk = walkSigns(town, net, city.nodes, solids);
  town.updateMatrixWorld(true);
  town.traverse((o) => { if (!o.userData.moves) o.matrixAutoUpdate = false; });
  town.userData.moves = town.userData.town = true;
  scene.add(town);
  let shown = '';
  return {
    update(eye) {
      freeway.sort(eye);
      if (city.away(eye.x, eye.z) < 1200) outskirts(eye);
      town.visible = city.away(eye.x, eye.z) < CITY.detail;
      if (!town.visible) return;
      curbs.sort(eye);
      fountain(eye);
      signals.refresh();
      const flash = performance.now() % 1000 < 500;
      const now = city.nodes.map((n) => net.lights.walk(n, 'N') + net.lights.walk(n, 'E')).join() + flash;
      if (now !== shown) { shown = now; showWalk(flash); }
    },
    glow(glows, eye) {
      for (const { x, y, z } of freeway.heads) if (Math.hypot(x - eye.x, z - eye.z) < 520) glows.add(x, y, z, '#ffd9a0', 2.4, 0.9);
      if (!town.visible) return;
      for (const { x, y, z } of curbs.heads) {
        const away = Math.hypot(x - eye.x, z - eye.z);
        if (away < 260) glows.add(x, y, z, '#ffd9a0', 2, 0.75);
        if (away < 110) glows.halo(x, y, z, '#ffd9a0', 2.2, 0.6);
      }
      signals.glow(glows, eye);
    },
  };
}
