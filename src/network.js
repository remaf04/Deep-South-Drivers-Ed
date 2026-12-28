// The Deep South route as pure data and maths: roads, intersections, traffic-light
// timing, hills and lookups. No rendering, so tests can run it in Node.
// World axes: +x east, +z south, +y up; metres. Route tables below use (east, north).

import { City, CITY, CITY_NODES, CITY_ROADS, layExit, laySprawl } from './cityplan.js';
import { Land, levee } from './landmarks.js';
import { layStops } from './stops.js';
import { ZoneManager } from './zones.js';
import { softness } from './mud.js';
import { layGrid, naturalHeight, roadside, smoothstep, stateAt, STRIP } from './terrain.js';

export { rolling, smoothstep, stateAt, STATES, stateWeights } from './terrain.js';

/** mph below the limit that are safe in the rain: less where the limit is low already. */
export const wetMargin = (limit) => (limit <= 25 ? 5 : 10);
export const LANE = 3.7; // 12 ft
const DS = 2; // spacing of centreline samples
const CELL = 32; // lookup hash
export const VERGE = 10; // m beside the pavement that still belong to the road

export const STATE_NAMES = { MS: 'Mississippi', AL: 'Alabama', TN: 'Tennessee', GA: 'Georgia' };

/** lanes per direction; med: centreline to the first lane's left edge. */
const PROFILES = {
  rural: { lanes: 1, med: 0, shoulder: 1.1 },
  suburban: { lanes: 2, med: 2, shoulder: 0.8, bays: true }, // centre strip holds left-turn bays
  interstate: { lanes: 2, med: 3, shoulder: 2.6 },
  ramp: { lanes: 1, med: -LANE / 2, shoulder: 1.1, oneWay: true },
  // City streets: the shoulder is a parking lane that ends at a curb
  street: { lanes: 1, med: 0, shoulder: 2.5, curb: true },
  // Into Atlanta (see cityplan.js): a concrete barrier down the middle, and four lanes from curb to curb
  freeway: { lanes: 3, med: 2.2, shoulder: 3 },
  avenue: { lanes: 2, med: 0, shoulder: 0.5, curb: true },
  oneway: { lanes: 2, med: -LANE, shoulder: 2.5, curb: true, oneWay: true },
};
export const BAY = 85; // length of a left-turn bay

const NODES = {
  delta: { at: [0, 0], control: 'stop' },
  pines: { at: [0, 750], control: 'stop' },
  stateline: { at: [650, 750], control: 'stop' },
  town: { at: [1500, 900], control: 'signal', leftOnFlash: true },
  interchange: { at: [1500, 1650], control: 'stop' },
  parkway: { at: [3000, 1200], control: 'signal' },
  mall: { at: [3000, 750], control: 'signal' },
  arrow: { at: [2450, 750], control: 'signal' },
  outskirts: { at: [2450, 250], control: 'signal' },
};
const HALF = { stop: 13, signal: 20 }; // half-size of the intersection square
const ARMS = { N: [0, 1], E: [1, 0], S: [0, -1], W: [-1, 0] };

// via: [east, north, curve radius]. limits: [distance along road, mph].
const ROUTE = [
  { id: 'us82', type: 'rural', from: 'outskirts.W', to: 'delta.E', limits: [[0, 25], [195, 35], [260, 45], [370, 35], [641, 55]],
    via: [[2150, 250, 400], [1750, 60, 400], [1300, 60, 500], [900, 0, 500]] },
  { id: 'delta-hwy', type: 'rural', from: 'delta.N', to: 'pines.S', limits: [[0, 55]],
    via: [[0, 200, 220], [60, 380, 220], [0, 560, 220]] },
  { id: 'pine-rd', type: 'rural', from: 'pines.E', to: 'stateline.W', limits: [[0, 55], [230, 35], [501, 55]], via: [] },
  { id: 'red-clay-rd', type: 'rural', from: 'stateline.E', to: 'town.W', limits: [[0, 55], [190, 35], [461, 45], [600, 35], [705, 25]],
    via: [[860, 750, 180], [1050, 900, 180]] },
  { id: 'county-12', type: 'rural', from: 'town.N', to: 'interchange.S', limits: [[0, 25], [80, 35], [135, 45], [200, 55]],
    via: [[1500, 1110, 500], [1530, 1290, 500], [1500, 1470, 500]] },
  { id: 'on-ramp', type: 'ramp', from: 'interchange.N', end: [1760, 1987.75], limits: [[0, 45], [400, 65]],
    via: [[1500, 1987.75, 170]] },
  { id: 'interstate', type: 'interstate', start: [1150, 2000], to: 'parkway.N', limits: [[0, 65], [1270, 55], [1440, 35], [1690, 45]],
    via: [[2500, 2000, 400], [2950, 1850, 170], [2850, 1520, 170], [3000, 1370, 170]] },
  { id: 'peach-pkwy', type: 'suburban', from: 'parkway.S', to: 'mall.N', limits: [[0, 45]], via: [] },
  { id: 'mall-blvd', type: 'suburban', from: 'mall.W', to: 'arrow.E', limits: [[0, 45]], via: [] },
  { id: 'dogwood-dr', type: 'suburban', from: 'arrow.S', to: 'outskirts.N', limits: [[0, 45]], via: [] },
];
/** Straights where a broken yellow line lets drivers pass: [road, from, to]. */
/** [road, from, to]: where Main Street goes evenly up or down. */
const TOWN_GRADES = [['red-clay-rd', 672, 860], ['county-12', 0, 190]];
const PASSING = [['us82', 1640, 2200], ['county-12', 200, 575]];

/**
 * Construction: the travel lane in the direction of the route is coned off just past the
 * flagger's line. Two-lane roads share the other lane by turns; divided ones merge.
 */
const WORK = [['pine-rd', 290], ['red-clay-rd', 250], ['interstate', 1500], ['us82', 430]];

/** The railroad crosses the Delta highway on a straight east-west line. */
const RAIL = { road: 'delta-hwy', s: 640, setback: 7.5, west: -470, east: 590 };

/** Sharp bends with a yellow advisory sign: [road, radius below which a bend needs one, mph]. */
const CURVES = ['interstate', 200, 35];

const COUNTRY = { nodes: { ...NODES, ...CITY_NODES }, half: HALF, route: ROUTE, others: CITY_ROADS };

const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
const lerp = (a, b, t) => a + (b - a) * t;

/** Sample a polyline whose corners are rounded to circular arcs. v: [{ x, z, r }] */
function sampleCurve(v) {
  const dir = (a, b) => {
    const len = Math.hypot(b.x - a.x, b.z - a.z);
    return { x: (b.x - a.x) / len, z: (b.z - a.z) / len };
  };
  const dist = (a, b) => Math.hypot(b.x - a.x, b.z - a.z);
  const last = v.length - 1;
  const pieces = [];
  let from = v[0];
  for (let i = 1; i < last; i++) {
    const d0 = dir(v[i - 1], v[i]);
    const d1 = dir(v[i], v[i + 1]);
    const angle = Math.atan2(d0.x * d1.z - d0.z * d1.x, d0.x * d1.x + d0.z * d1.z);
    const tangent = v[i].r * Math.tan(Math.abs(angle) / 2);
    const start = { x: v[i].x - d0.x * tangent, z: v[i].z - d0.z * tangent };
    const straight = (start.x - from.x) * d0.x + (start.z - from.z) * d0.z;
    if (straight < -0.01) throw new Error('road curves overlap');
    pieces.push({ from, d: d0, len: straight, k: 0 });
    pieces.push({ from: start, d: d0, len: v[i].r * Math.abs(angle), k: Math.sign(angle) / v[i].r });
    from = { x: v[i].x + d1.x * tangent, z: v[i].z + d1.z * tangent };
  }
  pieces.push({ from, d: dir(v[last - 1], v[last]), len: dist(from, v[last]), k: 0 });

  const length = pieces.reduce((sum, p) => sum + p.len, 0);
  const count = Math.round(length / DS);
  const points = [];
  let piece = 0;
  let base = 0;
  for (let i = 0; i <= count; i++) {
    const s = (i / count) * length;
    while (piece < pieces.length - 1 && s > base + pieces[piece].len) base += pieces[piece++].len;
    const { from: o, d, k } = pieces[piece];
    const t = s - base;
    const a = t * k;
    const along = k ? Math.sin(a) / k : t;
    const across = k ? (1 - Math.cos(a)) / k : 0;
    points.push({
      s, k, h: 0,
      x: o.x + d.x * along - d.z * across,
      z: o.z + d.z * along + d.x * across,
      dx: d.x * Math.cos(a) - d.z * Math.sin(a),
      dz: d.z * Math.cos(a) + d.x * Math.sin(a),
    });
  }
  return { length, points };
}

/** Stretches of a road that curve more tightly than a radius: [{ from, to }]. */
function bends({ points }, radius) {
  const found = [];
  let last = 0;
  for (const { s, k } of points) {
    if (Math.abs(k) > 1 / radius) {
      if (k !== last) found.push({ from: s });
      found.at(-1).to = s;
    }
    last = k;
  }
  return found;
}

export class RoadNetwork {
  /** map: { nodes, half, route, others, level }. A map with a level is flat (see city.js). */
  constructor(map = COUNTRY) {
    this.map = map;
    this.nodes = Object.entries(map.nodes).map(([id, { at: [x, n], control, leftOnFlash = false, half = map.half[control], h = map.level ?? naturalHeight(x, -n), city = false }]) => ({
      id, x, z: -n, control, leftOnFlash, half, h, city, arms: {},
    }));
    this.node = Object.fromEntries(this.nodes.map((n) => [n.id, n]));
    this.roads = [];
    this.road = {};
    this.stops = []; // pull-offs, on the country map
    this.zones = null; // land use along its roads
    this.pads = []; // graded ground beside the roads: pull-offs and the parcels of buildings
    this.zoneOf = () => 'RURAL';
    this.workZones = [];
    this.land = null; // rivers, ridges and landmarks, on the country map
    for (const def of [...map.route, ...(map.others ?? [])]) this.addRoad(def);
    this.route = map.route.map(({ id }) => this.road[id]);
    if (map === COUNTRY) {
      layExit(this);
      this.finishCountry();
      this.city = new City(this);
    }

    this.gradeRoads();
    if (map === COUNTRY) {
      this.sprawl = laySprawl(this);
      this.stops = layStops(this);
      this.zones = new ZoneManager(this);
      this.pads = [...this.stops, ...this.zones.parcels];
      this.land = new Land(this);
    }
    if (this.rail) this.rail.h = this.sample(this.rail.road, this.rail.s).h;
    this.buildIndex();
    this.buildTerrain();
    this.lights = new TrafficLights(this);
    this.borders = this.findBorders();
  }

  /** Side streets, the acceleration lane, passing zones and construction. */
  finishCountry() {
    // Arms the route does not use become short side streets that end at a barricade.
    for (const node of this.nodes) {
      if (node.city) continue; // its closed streets are in the plan
      const suburban = Object.values(node.arms).filter((a) => a.road.type === 'suburban').length > 0
        && node.id !== 'parkway';
      for (const [arm, [e, n]] of Object.entries(ARMS)) {
        if (node.arms[arm]) continue;
        this.addRoad({
          id: `${node.id}-${arm}`, type: suburban ? 'suburban' : 'rural', from: `${node.id}.${arm}`, stub: true,
          end: [node.x + e * 420, -node.z + n * 420], via: [], limits: [[0, node.id === 'town' ? 35 : 45]],
        });
      }
    }

    // The acceleration lane starts where the ramp touches the interstate.
    const ramp = this.road['on-ramp'];
    const interstate = this.road.interstate;
    const tip = ramp.points.at(-1);
    const join = interstate.points.reduce((a, b) => (Math.hypot(b.x - tip.x, b.z - tip.z) < Math.hypot(a.x - tip.x, a.z - tip.z) ? b : a)).s;
    interstate.accel = { from: join, taper: join + 350, end: join + 430 };

    for (const [id, from, to] of PASSING) this.road[id].passing = { from, to };
    this.workZones = WORK.map(([id, line]) => {
      const road = this.road[id];
      const divided = road.lanes > 1;
      const shut = divided ? [line + 68, line + 128] : [line + 48, line + 108]; // fully closed
      const end = shut[1] + (divided ? 20 : 35);
      return (road.work = {
        id, road, line, shut, end, divided,
        taper: line + 8,
        back: divided ? null : end + 8, // line for drivers coming the other way
        from: line - 60, to: end + 68, // where fines double
        go: 1, // direction whose paddle shows SLOW; 0 while the lane clears
      });
    });

    const crossed = this.road[RAIL.road];
    this.rail = crossed.rail = {
      ...RAIL, id: 'rail', road: crossed, z: this.sample(crossed, RAIL.s).z,
      line: RAIL.s - RAIL.setback, back: RAIL.s + RAIL.setback, // stop lines for each direction
      active: false, // warning lights on: nobody may cross
    };
    const [winding, gentle, mph] = CURVES;
    this.road[winding].curves = bends(this.road[winding], gentle).map((bend) => ({ ...bend, mph }));
  }

  addRoad({ id, type, from, to, start, end, via = [], limits, stub = false, ...extra }) {
    const ends = [from, to].map((ref) => {
      if (!ref) return null;
      const [nodeId, arm] = ref.split('.');
      return { node: this.node[nodeId], arm };
    });
    const edge = ({ node, arm }) => ({ x: node.x + ARMS[arm][0] * node.half, z: node.z - ARMS[arm][1] * node.half });
    const free = ([e, n]) => ({ x: e, z: -n });
    const vertices = [
      ends[0] ? edge(ends[0]) : free(start),
      ...via.map(([e, n, r]) => ({ x: e, z: -n, r })),
      ends[1] ? edge(ends[1]) : free(end),
    ];
    const road = { id, type, stub, ends, limits, ...PROFILES[type], ...sampleCurve(vertices), ...extra };
    road.paved = road.med + road.lanes * LANE + road.shoulder; // centreline to pavement edge
    ends.forEach((e, i) => { if (e) e.node.arms[e.arm] = { road, end: i }; });
    this.roads.push(road);
    this.road[id] = road;
  }

  /** Pavement edge right of the +s direction; wider beside the acceleration lane. */
  pavedRight(road, s) {
    const a = road.accel;
    if (!a || s < a.from || s > a.end) return road.paved;
    return road.paved + 2.2 * (1 - smoothstep(a.taper, a.end, s));
  }

  /** How far right of its usual place the route's lane runs, past a closure on a two-lane road. */
  workShift(road, s) {
    const w = road.work;
    if (!w || w.divided || s < w.taper || s > w.end) return 0;
    return -LANE * smoothstep(w.taper, w.shut[0], s) * (1 - smoothstep(w.shut[1], w.end, s));
  }

  // ---------------------------------------------------------------- hills

  gradeRoads() {
    const { interstate } = this.road;
    const first = [interstate, this.road['atl-connector']];
    const order = [...first, ...this.roads.filter((r) => !first.includes(r))].filter(Boolean);
    for (const road of order) {
      const { points, length } = road;
      if (road.city) { for (const p of points) p.h = CITY.level; continue; }
      const main = road.beside ?? interstate; // what a ramp belongs to
      const calm = road.ends.map((end) => (end?.node.city ? [70, 230] : [12, 110])); // level before the city's curbs
      const raw = points.map((p) => naturalHeight(p.x, p.z));
      const reach = Math.round((road.type === 'interstate' || road.type === 'freeway' ? 90 : 40) / DS);
      points.forEach((p, i) => { // engineers flatten what nature left lumpy
        let sum = 0;
        let count = 0;
        for (let j = Math.max(0, i - reach); j <= Math.min(points.length - 1, i + reach); j++) { sum += raw[j]; count++; }
        p.h = sum / count;
        if (road.ends[0]) p.h = lerp(road.ends[0].node.h, p.h, smoothstep(...calm[0], p.s));
        if (road.ends[1]) p.h = lerp(road.ends[1].node.h, p.h, smoothstep(...calm[1], length - p.s));
        if (road.type === 'ramp') {
          let best = main.points[0];
          let bestD = Infinity;
          for (const q of main.points) {
            const d = Math.hypot(q.x - p.x, q.z - p.z);
            if (d < bestD) { bestD = d; best = q; }
          }
          p.h = lerp(best.h, p.h, smoothstep(22, 130, bestD));
        }
        if (this.map === COUNTRY) p.h += levee(road.id, p.s);
      });
      for (const [id, from, to] of this.map === COUNTRY ? TOWN_GRADES : []) { // shops need a street that climbs evenly
        if (id !== road.id) continue;
        const inside = points.filter((p) => p.s >= from && p.s <= to);
        const [low, high] = [inside[0], inside.at(-1)];
        const [h0, h1] = [low.h, high.h];
        const ease = 26; // m in which the old profile goes over into the new
        for (const p of inside) p.h = lerp(p.h, lerp(h0, h1, (p.s - low.s) / (high.s - low.s)), smoothstep(from, from + ease, p.s) * smoothstep(to, to - ease, p.s));
      }
    }
  }

  buildIndex() {
    this.cells = new Map();
    for (const road of this.roads) {
      road.points.forEach((point) => {
        const key = `${Math.floor(point.x / CELL)},${Math.floor(point.z / CELL)}`;
        if (!this.cells.has(key)) this.cells.set(key, []);
        this.cells.get(key).push({ road, point });
      });
    }
  }

  /** Roads no more than reach m from (x, z): [{ road, s, lat, out, h, point }]. out <= 0 is on pavement. */
  near(x, z, reach = VERGE) {
    const best = new Map();
    const cx = Math.floor(x / CELL);
    const cz = Math.floor(z / CELL);
    for (let i = cx - 1; i <= cx + 1; i++) {
      for (let j = cz - 1; j <= cz + 1; j++) {
        for (const entry of this.cells.get(`${i},${j}`) ?? []) {
          const d = (x - entry.point.x) ** 2 + (z - entry.point.z) ** 2;
          const b = best.get(entry.road);
          if (!b || d < b.d) best.set(entry.road, { d, point: entry.point });
        }
      }
    }
    const hits = [];
    for (const [road, { point: p }] of best) {
      const along = (x - p.x) * p.dx + (z - p.z) * p.dz;
      if (Math.abs(along) > DS) continue; // beyond the end of the road
      const lat = -(x - p.x) * p.dz + (z - p.z) * p.dx;
      const s = clamp(p.s + along, 0, road.length);
      const out = lat > 0 ? lat - this.pavedRight(road, s) : -lat - road.paved;
      if (out <= reach) hits.push({ road, s, lat, out, h: this.sample(road, s).h, point: p });
    }
    return hits;
  }

  sample(road, s) {
    const { points, length } = road;
    const f = (clamp(s, 0, length) / length) * (points.length - 1);
    const i = Math.min(points.length - 2, Math.floor(f));
    const t = f - i;
    const a = points[i];
    const b = points[i + 1];
    const mix = (key) => a[key] + (b[key] - a[key]) * t;
    return { x: mix('x'), z: mix('z'), dx: mix('dx'), dz: mix('dz'), h: mix('h'), k: a.k };
  }

  /** The hills, always just under the roads. */
  buildTerrain() {
    this.terrain = layGrid(this);
    this.land?.shape(this.terrain, this.terrain.apart);
  }

  /** Height of the hills' chunks alone, interpolated on the same triangles they are drawn with. */
  chunkHeight(x, z) {
    const { minX, minZ, nx, nz, step, height } = this.terrain;
    const u = (x - minX) / step;
    const v = (z - minZ) / step;
    if (u < 0 || v < 0 || u >= nx - 1 || v >= nz - 1) return 0;
    const i = Math.floor(u);
    const j = Math.floor(v);
    const fx = u - i;
    const fz = v - j;
    const n = j * nx + i;
    const b = height[n + 1];
    const c = height[n + nx];
    return fx + fz <= 1
      ? height[n] + fx * (b - height[n]) + fz * (c - height[n])
      : height[n + nx + 1] + (1 - fx) * (c - height[n + nx + 1]) + (1 - fz) * (b - height[n + nx + 1]);
  }

  /** Distance beyond the nearest pavement, from the terrain grid. */
  clearance(x, z) {
    const { minX, minZ, nx, nz, step, out } = this.terrain;
    const i = Math.round((x - minX) / step);
    const j = Math.round((z - minZ) / step);
    return i < 0 || j < 0 || i >= nx || j >= nz ? 1e6 : out[j * nx + i];
  }

  /** Height of the ground at (x, z), on or off the road: what a tire would touch and anything stands on. */
  getTerrainHeight = (x, z) => {
    if (this.city?.covers(x, z)) return this.city.height(x, z);
    const { minX, minZ, nx, nz, step, apart } = this.terrain;
    const n = Math.round((z - minZ) / step) * nx + Math.round((x - minX) / step);
    const hills = this.chunkHeight(x, z);
    if (n >= 0 && n < nx * nz && apart[n] > STRIP.buried + step) return hills; // no road anywhere near
    const beside = roadside(this, x, z);
    return !beside ? hills : beside.paved ? beside.y : Math.max(hills, beside.y);
  };

  /** By the name that the parking lot, the city and the test yard have it too. */
  height = (x, z) => this.getTerrainHeight(x, z);

  /** How soft the ground is, 0..1: thick mud and brush far from any road. */
  softness(x, z) { return this.city?.covers(x, z) ? 0 : softness(this, x, z); }

  // ---------------------------------------------------------------- lanes

  limitAt(road, s) {
    let mph = road.limits[0][1];
    for (const [from, value] of road.limits) if (s >= from) mph = value;
    return mph;
  }

  /** The stretch of one speed limit at s, and the next one in direction dir: { index, next: { index, mph, dist } | null }. */
  limitZone(road, s, dir) {
    const { limits } = road;
    const index = Math.max(0, limits.findLastIndex(([from]) => s >= from));
    const next = limits[index + dir];
    return { index, next: next ? { index: index + dir, mph: next[1], dist: dir > 0 ? next[0] - s : s - limits[index][0] } : null };
  }

  /** Lanes count outwards from the centre: 0, 1, ...; -1 is a left-turn bay; null is no lane. */
  laneAt(road, s, lat, dir) {
    const across = lat * dir;
    if (road.oneWay && dir < 0) return null;
    if (road.bays && Math.abs(across) < road.med) {
      return (dir > 0 ? road.length - s : s) < BAY && road.ends[dir > 0 ? 1 : 0] ? -1 : null;
    }
    if (across < road.med) return null;
    const lane = Math.floor((across - road.med) / LANE);
    if (lane < road.lanes) return lane;
    const a = road.accel;
    return lane === road.lanes && a && dir > 0 && s > a.from - 5 && s < a.end ? lane : null;
  }

  /**
   * How far left and right a driver in direction dir may go, in metres right of the
   * centreline. line names what bounds the left: 'yellow', 'median' or 'edge'; on 'passing'
   * and 'work' stretches the oncoming lane may be used and only the far edge counts.
   */
  roadway(road, s, dir) {
    const right = dir > 0 ? this.pavedRight(road, s) : road.paved;
    if (road.oneWay) return { left: -road.paved, right, line: road.curb ? 'curb' : 'edge' };
    const { passing, work } = road;
    if (passing && s > passing.from && s < passing.to) return { left: -road.paved, right, line: 'passing' };
    if (work && !work.divided && dir > 0 && s > work.line - 3 && s < work.end + 6) return { left: -road.paved, right, line: 'work' };
    const toEnd = dir > 0 ? road.length - s : s;
    // The median opens a little before the turn bay so drivers can move across.
    if (road.bays && road.ends[dir > 0 ? 1 : 0] && toEnd < BAY + 12) return { left: -road.med, right, line: 'yellow' };
    return { left: road.med, right, line: road.med ? 'median' : 'yellow' };
  }

  /** Is a point inside an intersection square on asphalt, not on a grass corner? */
  pavedNode(node, x, z) {
    const dx = x - node.x;
    const dz = z - node.z;
    const across = node.arms[dz < 0 ? 'N' : 'S'].road.paved;
    const along = node.arms[dx < 0 ? 'W' : 'E'].road.paved;
    // Same curve the pavement texture is cut with
    const u = (node.half - Math.abs(dx)) / (node.half - across);
    const v = (node.half - Math.abs(dz)) / (node.half - along);
    return u * u + v * v >= 1;
  }

  laneOffset(road, lane) { return lane < 0 ? 0 : road.med + (lane + 0.5) * LANE; }

  /** Pose at distance s along a road, in the given lane of direction dir. */
  lanePose(road, s, dir = 1, lane = road.lanes - 1) {
    const p = this.sample(road, s);
    const offset = this.laneOffset(road, lane) * dir;
    return { x: p.x - p.dz * offset, z: p.z + p.dx * offset, dx: p.dx * dir, dz: p.dz * dir };
  }

  /** Painted stop line: distance from the end of the road to its near edge. */
  stopSetback(node) { return node.control === 'signal' ? 6 : 1.6; }

  /** Where a car is, in the terms the examiner needs. fwd is its unit heading. */
  locate(x, z, fwd) {
    for (const node of this.nodes) {
      if (Math.abs(x - node.x) < node.half && Math.abs(z - node.z) < node.half) return { type: 'node', node: node.id, paved: this.pavedNode(node, x, z), dx: x - node.x, dz: z - node.z, heading: fwd };
    }
    let best = null;
    let bestScore = 7; // m from the nearest lane centre
    for (const hit of this.near(x, z)) {
      const { road, s, lat } = hit;
      let score = Infinity;
      const lanes = road.lanes + (road.accel && s > road.accel.from - 5 && s < road.accel.end ? 1 : 0);
      for (let i = 0; i < lanes; i++) score = Math.min(score, Math.abs(Math.abs(lat) - this.laneOffset(road, i)));
      if (score < bestScore) { bestScore = score; best = hit; }
    }
    if (!best) return null;
    const { road, s, lat, point } = best;
    const dir = fwd.x * point.dx + fwd.z * point.dz >= 0 ? 1 : -1;
    const toEnd = dir > 0 ? road.length - s : s;
    const end = road.ends[dir > 0 ? 1 : 0];
    const lane = this.laneAt(road, s, lat, dir);
    const { work, school, rail, curves } = road;
    const wrongWay = !!road.oneWay && dir < 0;
    const control = wrongWay ? null : end?.node.control ?? null;
    const line = work && (dir > 0 ? work.line : work.back);
    const zone = this.limitZone(road, s, dir);
    const bend = dir > 0 && curves?.find((c) => c.from >= s);
    return {
      type: 'road',
      road: road.id,
      dir,
      s,
      lateral: lat * dir, // metres right of the centreline, as the driver sees it
      lane,
      roadway: this.roadway(road, s, dir),
      rightmost: lane === road.lanes - 1,
      heading: { x: point.dx * dir, z: point.dz * dir },
      limit: this.limitAt(road, s),
      zone: `${road.id}:${zone.index}`, // stretch with one speed limit
      nextLimit: zone.next && { zone: `${road.id}:${zone.next.index}`, mph: zone.next.mph, dist: zone.next.dist },
      nextCurve: bend ? { bend, dist: bend.from - s } : null,
      work: !!work && s > work.from && s < work.to,
      flagger: line ? { id: work.id, toLine: (line - s) * dir, paddle: work.go === dir ? 'slow' : 'stop' } : null,
      rail: rail ? { id: rail.id, toLine: dir > 0 ? rail.line - s : s - rail.back, active: rail.active } : null,
      curve: (dir > 0 && curves?.find((c) => s > c.from && s < c.to)) || null, // a bend with an advisory speed
      inbound: !!end && toEnd < road.length / 2, // heading towards the intersection ahead
      arm: `${road.id}:${dir > 0 ? 'end' : 'start'}`,
      control,
      wrongWay, // against the arrows of a one-way street
      curb: !!road.curb,
      school: !!school && s > school.from && s < school.to,
      noTurnOnRed: dir > 0 && !!road.noTurnOnRed,
      toStopLine: end ? toEnd - this.stopSetback(end.node) : Infinity,
      light: control === 'signal' ? this.lights.color(end.node, end.arm, lane === -1 ? 'left' : 'through') : null,
      leftLight: control === 'signal' ? this.lights.color(end.node, end.arm, 'left') : null,
    };
  }

  /** State lines the route crosses, in driving order: { state, road, s }. */
  findBorders() {
    const borders = [];
    let previous = stateAt(this.route.at(-1).points.at(-1).x, this.route.at(-1).points.at(-1).z);
    for (const road of this.route) {
      for (const p of road.points) {
        const state = stateAt(p.x, p.z);
        if (state !== previous) borders.push({ state, from: previous, road: road.id, s: p.s });
        previous = state;
      }
    }
    return borders;
  }
}

// ---------------------------------------------------------------- traffic lights

const TIMES = { left: { green: 8, yellow: 3 }, through: { green: 14, yellow: 4 } };
const ALL_RED = 1.5;
const WALK = 4; // s of WALK; the rest of the green flashes DON'T WALK
const PHASES = [['NS', 'through'], ['NS', 'left'], ['EW', 'through'], ['EW', 'left']];

/**
 * Multi-phase signals. While a street has its green, its left arrow flashes yellow: turn when
 * nobody is coming. The protected green arrow follows, if somebody is still waiting in the bay.
 */
export class TrafficLights {
  constructor(net) {
    this.nodes = net.nodes.filter((n) => n.control === 'signal');
    this.reset();
  }

  reset() {
    this.state = new Map(this.nodes.map((n, i) => [n, { phase: i % 2 ? 0 : 2, time: i * 3 }]));
  }

  /**
   * Call each step to have the road that comes in at this end wait: a green turns yellow now, then
   * red, and the cross street stays open until the calls end.
   */
  close({ node, arm }) {
    const st = this.state.get(node);
    const [axis, move] = PHASES[st.phase];
    if (axis === TrafficLights.axis(arm)) st.time = Math.max(st.time, TIMES[move].green);
    else if (move === 'through' && st.time < TIMES.through.green) st.time = Math.min(st.time, TIMES.through.green - 3);
  }

  static axis(arm) { return arm === 'N' || arm === 'S' ? 'NS' : 'EW'; }

  /** place: the driver's RoadNetwork.locate() result; others: [{ node, arm }] more cars in turn bays. */
  update(dt, net, place, others = []) {
    const calls = [...others];
    if (place?.type === 'road' && place.lane === -1) {
      const end = net.road[place.road].ends[place.dir > 0 ? 1 : 0];
      calls.push(end);
    }
    for (const [node, st] of this.state) {
      st.time += dt;
      const [, move] = PHASES[st.phase];
      if (st.time < TIMES[move].green + TIMES[move].yellow + ALL_RED) continue;
      st.time = 0;
      do st.phase = (st.phase + 1) % PHASES.length;
      while (PHASES[st.phase][1] === 'left'
        && !calls.some((c) => c.node === node && TrafficLights.axis(c.arm) === PHASES[st.phase][0]));
    }
  }

  /** Sign for people walking across an arm, who go along with the traffic beside them. */
  walk(node, arm) {
    const { phase, time } = this.state.get(node);
    const [axis, active] = PHASES[phase];
    if (active !== 'through' || axis === TrafficLights.axis(arm)) return 'stop';
    return time < WALK ? 'walk' : time < TIMES.through.green ? 'clear' : 'stop';
  }

  /** Does this approach have a left arrow? Roads with a turn bay do, and the lights in the Alabama town. */
  static hasArrow(node, arm) { return node.leftOnFlash || !!node.arms[arm].road.bays; }

  /** 'red', 'yellow' or 'green', and for a left arrow also 'flash'. */
  color(node, arm, move) {
    const arrow = move === 'left' && TrafficLights.hasArrow(node, arm);
    const { phase, time } = this.state.get(node);
    const [axis, active] = PHASES[phase];
    if (axis !== TrafficLights.axis(arm) || (active === 'left' && !arrow)) return 'red';
    const { green, yellow } = TIMES[active];
    if (time < green) return arrow && active === 'through' ? 'flash' : 'green';
    return time < green + yellow ? 'yellow' : 'red';
  }

  /** The dark or the lit half of a flash. */
  blink(node) { return this.state.get(node).time % 1 < 0.5; }
}
