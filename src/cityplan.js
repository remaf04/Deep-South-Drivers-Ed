// Atlanta's plan as data and maths: the freeway into town, its exit, a grid of streets and what stands on every block.
// It is part of the country map (see network.js). No rendering: see cityview.js.

import { random } from './surfaces.js';

export const CURB = 0.15; // m
const EAST = [4000, 4110, 4220, 4330, 4440]; // m, the avenues
const NORTH = [760, 650, 540, 430, 320]; // m, the streets
const AVENUES = ['Spring Street', 'West Peachtree Street', 'Peachtree Street', 'Juniper Street', 'Piedmont Avenue'];
const STREETS = ['14th Street', '10th Street', '5th Street', 'Ponce de Leon Avenue', 'North Avenue'];

export const CITY = {
  level: 4, // m, height of the streets
  half: 14, // of an intersection
  gateHalf: 20, // of the one where the freeway comes in
  stub: 45, // m of closed-off street outside the grid
  walk: 4.2, // m of sidewalk
  at: { x: 4220, z: -540 }, // the middle of the grid
  exit: 'atl-b0', // where the ramp comes in
  gate: 'atl-e2', // where the freeway ends
  cars: 24,
  local: 0.88, // share of the traffic that is put on the city's streets while the student is there
  gone: 380, // m away at which a car on any other road is taken out meanwhile
  detail: 420, // m from the streets within which they are drawn with all that stands on them
};
export const DECK_FLOOR = 3.1; // m from one level of a parking deck to the next
const id = (i, j) => `atl-${'abcde'[i]}${j}`;
const AT = {}; // node -> [column, row]

/** Nodes for the map. */
export const CITY_NODES = Object.fromEntries(EAST.flatMap((e, i) => NORTH.map((n, j) => {
  AT[id(i, j)] = [i, j];
  return [id(i, j), { at: [e, n], control: 'signal', half: id(i, j) === CITY.gate ? CITY.gateHalf : CITY.half, h: CITY.level, city: true }];
})));

/** The freeway's bends: [east, north, radius]. */
const FREEWAY = [[3180, 1200, 250], [3560, 1640, 340], [4080, 1000, 300], [4700, 950, 200], [4700, 540, 130]];
const EXIT_AT = 1010; // m along the freeway, on the straight towards the towers

function streets() {
  const roads = [];
  const outer = [['N', 0, -1], ['S', 0, 1], ['W', -1, 0], ['E', 1, 0]];
  EAST.forEach((e, i) => NORTH.forEach((n, j) => {
    if (EAST[i + 1]) roads.push({ id: `${id(i, j)}-${'abcde'[i + 1]}${j}`, name: STREETS[j], from: `${id(i, j)}.E`, to: `${id(i + 1, j)}.W` });
    if (NORTH[j + 1] !== undefined) roads.push({ id: `${id(i, j)}-${'abcde'[i]}${j + 1}`, name: AVENUES[i], from: `${id(i, j)}.S`, to: `${id(i, j + 1)}.N` });
    for (const [arm, dx, dz] of outer) {
      if (EAST[i + dx] !== undefined && NORTH[j + dz] !== undefined) continue;
      if ((id(i, j) === CITY.exit && arm === 'N') || (id(i, j) === CITY.gate && arm === 'E')) continue;
      const far = (id(i, j) === CITY.gate ? CITY.gateHalf : CITY.half) + CITY.stub;
      roads.push({ id: `${id(i, j)}-${arm}`, name: dx ? STREETS[j] : AVENUES[i], stub: true, from: `${id(i, j)}.${arm}`, end: [e + dx * far, n - dz * far] });
    }
  }));
  return roads.map((road) => ({ type: 'avenue', limits: [[0, 30]], city: true, ...road }));
}

/** Roads for the map; the ramp comes last, once the freeway it leaves is laid: see layExit(). */
export const CITY_ROADS = [
  { id: 'atl-connector', type: 'freeway', name: 'I-20 East', from: 'parkway.E', to: `${CITY.gate}.E`, limits: [[0, 45], [170, 65], [940, 55], [1740, 45], [2130, 35]], via: FREEWAY },
  ...streets(),
];

/** The exit ramp: it starts beside the freeway's right lane, runs along it for a while and bends off into town. */
export function layExit(net) {
  const road = net.road['atl-connector'];
  const p = net.sample(road, EXIT_AT);
  const lat = net.laneOffset(road, road.lanes);
  const [x, z] = [p.x - p.dz * lat, p.z + p.dx * lat];
  const node = net.node[CITY.exit];
  const along = (node.x - x) / p.dx; // to where it is right above the avenue
  net.addRoad({
    id: 'atl-exit', type: 'ramp', name: 'Exit to Downtown Atlanta', start: [x, -z], to: `${CITY.exit}.N`, via: [[node.x, -(z + p.dz * along), 150]],
    limits: [[0, 55], [130, 45], [330, 30]], beside: road,
  });
  const ramp = net.road['atl-exit'];
  let apart = 60; // m along the ramp where it leaves the freeway's side: that one bends away first
  const gap = (s) => { const q = net.sample(ramp, s); const on = net.sample(road, EXIT_AT + s); return Math.hypot(q.x - on.x, q.z - on.z); };
  while (apart < ramp.length / 2 && gap(apart) < lat + 1.2) apart += 2;
  road.exit = { ramp, s: EXIT_AT, apart };
}

const SQUARE = { x0: EAST[0], x1: EAST.at(-1), z0: -NORTH[0], z1: -NORTH.at(-1) };
const EDGE = CITY.half + CITY.stub; // m from the outer avenues to where the closed streets end
/** All land that was leveled: the grid, the buildings round it and the towers to the south. */
const FLAT = { x0: SQUARE.x0 - 125, x1: SQUARE.x1 + 125, z0: SQUARE.z0 - 105, z1: SQUARE.z1 + 330 };
const beyond = (o, x, z) => Math.hypot(Math.max(o.x0 - x, 0, x - o.x1), Math.max(o.z0 - z, 0, z - o.z1));
const smoothstep = (a, b, v) => { const t = Math.min(1, Math.max(0, (v - a) / (b - a))); return t * t * (3 - 2 * t); };

/** The grid's own ground, and what stands on it. */
export class City {
  constructor(net) {
    this.net = net;
    this.level = CITY.level;
    this.nodes = net.nodes.filter((n) => n.city);
    this.paved = net.road['atl-a0-b0'].paved; // centerline to curb
    this.center = CITY.at;
    this.blocks = cityBlocks(this.paved);
    Object.assign(this, cityParcels(this.paved, random(1996))); // the summer everybody came
  }

  /** Who is about, for Walkers: two people strolling round every block, and others who stand outside the shops or in the park. */
  get people() {
    const y = this.level + CURB;
    const strollers = this.blocks.filter((o) => !o.ring).flatMap((o) => { const [x0, x1, z0, z1] = strollOf(o); return [0, 0.7].map((k) => ({ x0: x0 - k, x1: x1 + k, z0: z0 - k, z1: z1 + k, y })); });
    const idlers = [];
    const rnd = random(404);
    for (const o of this.parcels) {
      if (o.kind === 'deck' || o.ring || rnd() < 0.35) continue;
      const face = o.streets[Math.floor(rnd() * o.streets.length)];
      const t = 0.2 + rnd() * 0.6;
      const [x, z, turn] = { N: [o.x0 + (o.x1 - o.x0) * t, o.z0 - 0.75, -1], S: [o.x0 + (o.x1 - o.x0) * t, o.z1 + 0.75, 1], E: [o.x1 + 0.75, o.z0 + (o.z1 - o.z0) * t, 0], W: [o.x0 - 0.75, o.z0 + (o.z1 - o.z0) * t, 2] }[face];
      const [dx, dz] = { N: [1, 0], S: [1, 0], E: [0, 1], W: [0, 1] }[face];
      const facing = turn * (Math.PI / 2);
      if (rnd() < 0.55) { // two who talk to each other
        const along = Math.atan2(dz, dx);
        idlers.push({ x: x - dx * 0.55, z: z - dz * 0.55, y, heading: along }, { x: x + dx * 0.55, z: z + dz * 0.55, y, heading: along + Math.PI });
      } else idlers.push({ x, z, y, heading: facing });
    }
    for (const p of this.parks) for (let k = 0; k < 9; k++) {
      const a = rnd() * 6.3;
      const r = 15.5 + rnd() * 3;
      idlers.push({ x: (p.x0 + p.x1) / 2 + Math.cos(a) * r, z: (p.z0 + p.z1) / 2 + Math.sin(a) * r, y, heading: a + Math.PI + (rnd() - 0.5) });
    }
    return { strollers, idlers };
  }

  /** Streets, sidewalks and the buildings between them. */
  covers(x, z) { return beyond(SQUARE, x, z) === 0 || (x > SQUARE.x0 - EDGE && x < SQUARE.x1 + EDGE && z > SQUARE.z0 - EDGE && z < SQUARE.z1 + EDGE); }

  /** m from the streets and sidewalks. */
  away(x, z) { return beyond({ x0: SQUARE.x0 - EDGE, x1: SQUARE.x1 + EDGE, z0: SQUARE.z0 - EDGE, z1: SQUARE.z1 + EDGE }, x, z); }

  onAsphalt(x, z) {
    const { paved, nodes, net } = this;
    if (EAST.some((e) => Math.abs(x - e) <= paved) || NORTH.some((n) => Math.abs(-z - n) <= paved)) return true;
    if (nodes.some((node) => Math.abs(x - node.x) < node.half && Math.abs(z - node.z) < node.half && net.pavedNode(node, x, z))) return true;
    const { ramp } = net.road['atl-connector'].exit;
    return beyond(SQUARE, x, z) > 0 && net.near(x, z, 0).some(({ road }) => road === ramp || road.id === 'atl-connector');
  }

  height(x, z) { return this.onAsphalt(x, z) ? this.level : this.level + CURB; }

  /** How far the land was leveled, 0..1; the pit under the streets' own ground is deeper: m. */
  leveled(x, z) { return 1 - smoothstep(0, 60, beyond(FLAT, x, z)); }

  pit(x, z) { return this.covers(x, z) ? 0.8 : 0.12; }

  /** No tree of the country grows here. */
  taken(x, z) { return beyond(FLAT, x, z) < 6 || SPRAWL.some((o) => Math.hypot(x - o.x, z - o.z) < o.r + 5); }
}

// ---------------------------------------------------------------- blocks

/** Every block, curb to curb: { x0, x1, z0, z1, i, j, ring: outside the grid }. */
export function cityBlocks(paved) {
  const spans = (lines) => [-1, ...lines.keys()].map((k) => [k < 0 ? lines[0] - EDGE : lines[k] + paved, k === lines.length - 1 ? lines[k] + EDGE : lines[k + 1] - paved]);
  const [xs, zs] = [EAST, NORTH.map((n) => -n)];
  const gate = AT[CITY.gate];
  const wide = 16.3; // m from the freeway's middle to its edge, to which the blocks beside it keep
  return spans(xs).flatMap(([x0, x1], i) => spans(zs).map(([z0, z1], j) => ({
    x0, x1, i, j, ring: i === 0 || j === 0 || i === xs.length || j === zs.length,
    z0: i === xs.length && j === gate[1] + 1 ? zs[gate[1]] + wide : z0, z1: i === xs.length && j === gate[1] ? zs[gate[1]] - wide : z1,
  })));
}

/** The block with the park, and what kinds of parcels the others have, clockwise from the northwest: glass tower, brick or parking deck. */
const PARK = '2|3';
const KINDS = ['tbbt', 'btdb', 'tbtb', 'bbtd', 'dtbt', 'tbbd', 'btbt', 'bdtb', 'ttbb', 'bttd'];

/** Parcels flush with the sidewalks: [{ kind, x0, x1, z0, z1, streets: 'NESW' it faces, tall }] and the parks. */
export function cityParcels(paved, rnd) {
  const parcels = [];
  const parks = [];
  let k = 0;
  for (const { x0, x1, z0, z1, i, j, ring } of cityBlocks(paved)) {
    const w = CITY.walk;
    const [a, b, c, d] = [x0 + (i ? w : 0), x1 - (i < EAST.length ? w : 0), z0 + (j ? w : 0), z1 - (j < NORTH.length ? w : 0)];
    if (`${i}|${j}` === PARK) { parks.push({ x0: a, x1: b, z0: c, z1: d }); continue; }
    if (ring) { // one or two deep behind the outer avenues
      const corner = (i === 0 || i === EAST.length) && (j === 0 || j === NORTH.length);
      const streets = [j > 0 && 'N', i < EAST.length && 'E', j < NORTH.length && 'S', i > 0 && 'W'].filter(Boolean).join('');
      const wide = !corner && b - a > 60;
      const deep = !corner && d - c > 60;
      const half = (p, q, two) => (two ? [[p, (p + q) / 2], [(p + q) / 2, q]] : [[p, q]]);
      for (const [p, q] of half(a, b, wide)) for (const [r, s] of half(c, d, deep)) {
        const faces = [...streets].filter((f) => !(f === 'E' && q < b) && !(f === 'W' && p > a) && !(f === 'S' && s < d) && !(f === 'N' && r > c)).join('');
        parcels.push({ kind: rnd() < 0.62 ? 'brick' : rnd() < 0.6 ? 'tower' : 'deck', x0: p, x1: q, z0: r, z1: s, streets: faces, ring });
      }
      continue;
    }
    const [mx, mz] = [(a + b) / 2, (c + d) / 2];
    const plan = KINDS[k++ % KINDS.length];
    [[a, mx, c, mz, 'NW'], [mx, b, c, mz, 'NE'], [mx, b, mz, d, 'ES'], [a, mx, mz, d, 'SW']].forEach(([p, q, r, s, streets], n) => {
      parcels.push({ kind: { t: 'tower', b: 'brick', d: 'deck' }[plan[n]], x0: p, x1: q, z0: r, z1: s, streets, ring });
    });
  }
  for (const o of parcels) {
    const near = 1 - Math.min(1, Math.hypot((o.x0 + o.x1) / 2 - CITY.at.x, (o.z0 + o.z1) / 2 - CITY.at.z - 90) / 380); // taller towards the south of the middle
    o.floors = o.kind === 'tower' ? 2 : o.kind === 'deck' ? 4 + Math.floor(rnd() * 3) : 1 + Math.floor(rnd() ** 1.4 * 5);
    o.tall = o.kind === 'tower' ? 45 + 95 * near + rnd() * 45 : 0;
  }
  return { parcels, parks };
}

/** How round the corners of a block are where it meets its intersections: [across, along] for the southeast, southwest, northwest and northeast. */
export function cornersOf(net, { i, j }) {
  const at = (a, b, [ns, ew]) => {
    const node = EAST[a] !== undefined && NORTH[b] !== undefined ? net.node[id(a, b)] : null;
    if (!node) return [0.4, 0.4];
    const wide = (arm) => (node.arms[arm].road.beside ? net.city.paved : node.arms[arm].road.paved);
    return [Math.max(0.5, node.half - wide(ns)), Math.max(0.5, node.half - wide(ew))];
  };
  return [at(i, j, 'NW'), at(i - 1, j, 'NE'), at(i - 1, j - 1, 'SE'), at(i, j - 1, 'SW')];
}

/** Where someone can walk round a block: a rectangle of sidewalk, [x0, x1, z0, z1]. */
export const strollOf = ({ x0, x1, z0, z1 }) => [x0 + 2.3, x1 - 2.3, z0 + 2.3, z1 - 2.3];

/** Suburbs along the freeway: [m along it, side, m from the pavement, width, depth, height, style]. */
const ALONG = [
  [300, 1, 66, 38, 22, 14, 'flats'], [390, -1, 60, 40, 18, 11, 'flats'], [470, 1, 62, 34, 24, 17, 'office'], [560, 1, 70, 44, 20, 14, 'flats'], [600, -1, 60, 40, 18, 17, 'flats'],
  [700, -1, 64, 34, 26, 24, 'office'], [790, -1, 62, 46, 20, 17, 'flats'], [880, -1, 78, 30, 28, 38, 'office'], [960, -1, 60, 36, 24, 21, 'flats'], [1040, -1, 74, 34, 28, 46, 'office'], [1130, -1, 60, 46, 20, 17, 'flats'],
  [1230, -1, 64, 34, 30, 42, 'office'], [1330, -1, 60, 46, 22, 21, 'flats'], [1430, -1, 62, 34, 30, 52, 'office'], [1540, -1, 58, 44, 22, 24, 'flats'], [1650, -1, 60, 34, 30, 46, 'office'], [1760, -1, 56, 44, 22, 24, 'flats'], [1870, -1, 58, 34, 28, 40, 'office'],
  [1250, 1, 62, 40, 22, 24, 'flats'], [1370, 1, 60, 34, 26, 38, 'office'], [1500, 1, 60, 40, 24, 28, 'office'],
];
let SPRAWL = [];
/** Lays them out: [{ x, z, yaw, w, d, h, style, r }]. */
export function laySprawl(net) {
  const road = net.road['atl-connector'];
  const others = net.roads.filter((r) => !r.stub || r.city).flatMap((r) => r.points.filter((_, i) => i % 8 === 0));
  SPRAWL = ALONG.map(([s, side, out, w, d, h, style]) => {
    const p = net.sample(road, s);
    const lat = side * (road.paved + out + d / 2);
    return { x: p.x - p.dz * lat, z: p.z + p.dx * lat, yaw: Math.atan2(p.dz * side, -p.dx * side), w, d, h, style, r: Math.hypot(w, d) / 2 };
  }).filter((o) => beyond(FLAT, o.x, o.z) > o.r + 12 && others.every((q) => Math.hypot(q.x - o.x, q.z - o.z) > o.r + 24));
  return SPRAWL;
}
