// The Deep South's landmarks as part of the land: the river and the creek under their bridges, the ridge with its
// tunnel, clay and rock cuts, the valley below the overlook, and where every sight stands. No rendering (see
// landmarksview.js for what is built into the road, and sights.js for what stands beside it).

const smoothstep = (a, b, v) => { const t = Math.min(1, Math.max(0, (v - a) / (b - a))); return t * t * (3 - 2 * t); };
const lerp = (a, b, t) => a + (b - a) * t;

/** Bridges, from abutment to abutment. */
export const SPANS = [
  { id: 'river', kind: 'truss', road: 'us82', from: 1010, to: 1140 },
  { id: 'creek', kind: 'covered', road: 'red-clay-rd', from: 498, to: 526 },
];
export const TUNNEL = { road: 'interstate', from: 2070, to: 2165, clear: 5.4 };

/** The road climbs a levee to the river bridge: [road, middle, half its level top, half its foot, m]. */
const LEVEE = { road: 'us82', s: 1075, top: 68, foot: 205, high: 2.7 };
export const levee = (road, s) => (road === LEVEE.road ? LEVEE.high * (1 - smoothstep(LEVEE.top, LEVEE.foot, Math.abs(s - LEVEE.s))) : 0);

/** Water in a bed along a line of [east, north]. half: of the bed; bank: m of slope beside it. */
const CHANNELS = [
  { id: 'river', span: 'river', half: 43, bank: 19, level: -1.5, floor: -5, path: [[1290, -335], [1345, -210], [1386, -70], [1391, 60], [1386, 170], [1345, 285], [1255, 390]] },
  { id: 'creek', span: 'creek', half: 4, bank: 9.5, drop: 3.5, deep: 5.6, path: [[1098, 815], [1122, 852], [1132, 900], [1136, 945], [1120, 985]] },
];
/** A bowl beside the interstate, with a lake at the bottom. */
export const VALLEY = { x: 2680, z: -1665, r: 195, deep: 15, lake: -2.9 };

/** Banks where the road was cut through: high m at most. */
export const CUTS = [
  { road: 'red-clay-rd', side: 1, from: 98, to: 188, high: 5.2, kind: 'clay' },
  { road: 'red-clay-rd', side: -1, from: 100, to: 158, high: 4.4, kind: 'clay' },
  { road: 'county-12', side: -1, from: 392, to: 575, high: 6.6, kind: 'clay' },
  { road: 'county-12', side: 1, from: 486, to: 588, high: 5.6, kind: 'clay' },
  { road: 'interstate', side: -1, from: 1338, to: 1440, high: 7.5, kind: 'rock' },
  ...[1, -1].map((side) => ({ road: TUNNEL.road, side, from: TUNNEL.from - 52, to: TUNNEL.to + 52, high: 11, kind: 'rock', ridge: true })),
];
export const FOOT = 10.2; // m from the pavement to the foot of a cut
export const BRINK = 12.6; // and to its upper edge

/** Rows of cotton: [road, side, from, to]. */
export const FIELDS = [['us82', 1, 1800, 2170], ['us82', -1, 1810, 2190], ['pine-rd', -1, 470, 590]];
export const FIELD = { near: 11.5, far: 86 };

/** Vines over everything: [road, side, from, to]. */
export const KUDZU = [['us82', -1, 640, 775], ['us82', -1, 1310, 1440], ['delta-hwy', 1, 90, 200], ['red-clay-rd', -1, 535, 645], ['county-12', 1, 205, 262], ['county-12', -1, 250, 380], ['dogwood-dr', -1, 5, 60]];

/** What stands beside a road: seen is where drivers should see it from; r is the radius kept free of trees; out is from the pavement to its middle. */
const SITES = [
  { id: 'juke', road: 'delta-hwy', s: 520, side: -1, out: 18, r: 15 },
  { id: 'silos', road: 'us82', s: 2232, side: 1, out: 44, r: 24 },
  { id: 'waffle', road: 'us82', s: 1240, side: -1, out: 22, r: 17 },
  { id: 'waffle', road: 'county-12', s: 636, side: -1, out: 23, r: 17 },
  { id: 'waffle', road: 'dogwood-dr', s: 222, side: -1, out: 23, r: 17 },
  { id: 'peanuts', road: 'county-12', s: 186, side: 1, out: 11, r: 9 },
  { id: 'barn', road: 'interstate', s: 1922, side: -1, out: 36, r: 20, seen: 1800 },
  { id: 'guitar', road: 'interstate', s: 1788, side: -1, out: 12, r: 9, seen: 1690 },
  { id: 'courthouse', road: 'us82', s: 135, side: 1, out: 46, r: 30, seen: 85 },
  { id: 'rocket', x: 1412, z: -1772, r: 24 },
  { id: 'peach', x: 3078, z: -1118, r: 15 },
];

/** Shops and houses: [road, s, side (1 = right of travel), setback, width, depth, height, style, name]. */
export const BUILDINGS = [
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
  ['us82', 58, 1, 11, 14, 12, 6, 'brick', 'BOOKS'],
  ['us82', 204, 1, 11, 15, 12, 5.5, 'cream', 'PEACH CAFE'],
  ['us82', 100, -1, 13, 15, 12, 5.5, 'cream', 'FLORIST'],
  ['us82', 160, -1, 13, 14, 12, 6.5, 'brick', 'RECORDS'],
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

/** Overhead signs with an interstate's shield: [road, s, dir, panels: [number, direction, city, what]]. */
export const OVERHEAD = [
  ['us82', 2262, 1, [['20', 'WEST', 'Vicksburg', '\u2190'], ['55', 'NORTH', 'Memphis', '\u2192']]],
  ['county-12', 470, 1, [['65', 'NORTH', 'Nashville', '1/2 MILE']]],
  ['interstate', 1118, 1, [['75', 'SOUTH', 'Atlanta', '\u2193'], ['85', 'SOUTH', 'Montgomery', '2 MILES']]],
  ['interstate', 1128, -1, [['65', 'SOUTH', 'Birmingham', '1 MILE']]],
  ['interstate', 2226, 1, [['85', 'NORTH', 'Greenville', '1 MILE'], ['75', 'SOUTH', 'Atlanta', '\u2193']]],
  ['atl-connector', 120, 1, [['20', 'EAST', 'Atlanta', '\u2193'], ['20', 'EAST', 'Augusta', '\u2193']]],
  ['atl-connector', 215, 1, [['20', 'EAST', 'Atlanta', '\u2193'], ['75', 'SOUTH', 'Downtown Atlanta', '1/2 MILE']]],
  ['atl-connector', 620, 1, [['20', 'EAST', 'I-75 / I-85', '\u2193'], ['75', 'SOUTH', 'Downtown Atlanta', '1/4 MILE']]],
  ['atl-connector', 985, 1, [['20', 'EAST', 'Midtown', '\u2193'], ['75', 'SOUTH', 'Downtown Atlanta', 'EXIT \u2198']]],
  ['atl-connector', 2080, -1, [['20', 'WEST', 'Birmingham', '\u2193'], ['75', 'NORTH', 'Chattanooga', '6 MILES']]],
];

/** A road over the interstate on the way into Atlanta: from and to, m to the right of travel, where it meets the hillsides. */
const FLYOVER = { road: 'interstate', s: 2270, from: -56, to: 88, half: 5.4 };

const toLine = (path, x, z) => {
  let best = 1e9;
  for (let i = 1; i < path.length; i++) {
    const [a, b] = [path[i - 1], path[i]];
    const [ux, uz] = [b[0] - a[0], b[1] - a[1]];
    const t = Math.min(1, Math.max(0, ((x - a[0]) * ux + (z - a[1]) * uz) / (ux * ux + uz * uz)));
    best = Math.min(best, Math.hypot(x - a[0] - ux * t, z - a[1] - uz * t));
  }
  return best;
};

/** Rounds the corners of a line of points. */
function smooth(path) {
  let line = path;
  for (let k = 0; k < 3; k++) line = [line[0], ...line.slice(1).flatMap((b, i) => { const a = line[i]; return [[lerp(a[0], b[0], 0.25), lerp(a[1], b[1], 0.25)], [lerp(a[0], b[0], 0.75), lerp(a[1], b[1], 0.75)]]; }), line.at(-1)];
  return line;
}

export class Land {
  /** Once the roads have their heights, and before the ground has. */
  constructor(net) {
    this.net = net;
    this.spans = SPANS.map((span) => ({ ...span, road: net.road[span.road] }));
    this.flyover = { ...FLYOVER, road: net.road[FLYOVER.road] };
    this.tunnel = { ...TUNNEL, road: net.road[TUNNEL.road] };
    const strip = (o) => { // its piece of road, and the box in which anything can be beside it
      const road = net.road[o.road];
      const points = road.points.filter((p) => p.s >= o.from && p.s <= o.to);
      const [xs, zs] = [points.map((p) => p.x), points.map((p) => p.z)];
      return { ...o, road, points, box: [Math.min(...xs) - 135, Math.max(...xs) + 135, Math.min(...zs) - 135, Math.max(...zs) + 135] };
    };
    this.cuts = CUTS.map(strip);
    this.channels = CHANNELS.map((c) => {
      const span = this.spans.find((o) => o.id === c.span);
      const deck = net.sample(span.road, (span.from + span.to) / 2).h;
      const path = smooth(c.path.map(([e, n]) => [e, -n]));
      const [xs, zs, far] = [path.map((p) => p[0]), path.map((p) => p[1]), c.half + c.bank + 40];
      return { ...c, level: c.level ?? deck - c.drop, floor: c.floor ?? deck - c.deep, path, box: [Math.min(...xs) - far, Math.max(...xs) + far, Math.min(...zs) - far, Math.max(...zs) + far] };
    });
    this.sites = SITES.map((site) => {
      if (!site.road) return { ...site, yaw: 0 };
      const road = net.road[site.road];
      const p = net.sample(road, site.s);
      const lat = site.side * ((site.side > 0 ? net.pavedRight(road, site.s) : road.paved) + site.out);
      const eye = site.seen && net.lanePose(road, site.seen, 1);
      return { ...site, road, eye, x: p.x - p.dz * lat, z: p.z + p.dx * lat, yaw: Math.atan2(p.dz * site.side, -p.dx * site.side), dx: p.dx, dz: p.dz };
    });
    // A gravel driveway beside every house, from the road to its back door
    this.drives = BUILDINGS.filter((b) => b[7] === 'house').map(([id, at, side, setback, w]) => {
      const road = net.road[id];
      const s = at + w / 2 + 3.4;
      const p = net.sample(road, s);
      const long = setback + 5;
      const dots = Array.from({ length: Math.ceil(long / 4) }, (_, i) => { const lat = side * (road.paved + i * 4 + 2); return { x: p.x - p.dz * lat, z: p.z + p.dx * lat }; });
      return { road, s, side, long, dots };
    });
    this.fields = FIELDS.map(([road, side, from, to]) => strip({ road, side, from, to }));
    this.yards = [VALLEY, ...this.sites, ...BUILDINGS.map(([id, s, side, setback, w, d]) => { // leveled before anything was built there
      const road = net.road[id];
      const p = net.sample(road, s);
      const lat = side * ((side > 0 ? net.pavedRight(road, s) : road.paved) + setback + d / 2);
      return { x: p.x - p.dz * lat, z: p.z + p.dx * lat, r: Math.hypot(w, d) / 2 + (setback > 25 && w > 30 ? 10 : 3) };
    })];
  }

  /** How even the ground was made, 0..1: in yards and parking lots, on fields and beside the water. */
  settled(x, z) {
    let most = 0;
    for (const o of this.yards) {
      if (Math.abs(x - o.x) > o.r + 24 || Math.abs(z - o.z) > o.r + 24) continue;
      const d = Math.hypot(x - o.x, z - o.z);
      if (d < o.r + 24) most = Math.max(most, 1 - smoothstep(o.r, o.r + 24, d));
    }
    for (const c of this.channels) if (most < 1 && x > c.box[0] && x < c.box[1] && z > c.box[2] && z < c.box[3]) most = Math.max(most, 1 - smoothstep(c.half + c.bank, c.half + c.bank + 40, toLine(c.path, x, z)));
    if (most < 0.7 && this.fields.some((f) => { const at = this.beside(f, x, z); return at && at.out > FIELD.near - 4 && at.out < FIELD.far + 8; })) return 0.7;
    return most;
  }

  /** Height of a cut above the road at s. */
  rise(cut, s) {
    const { from, to, high, ridge } = cut;
    if (s <= from || s >= to) return 0;
    const ends = smoothstep(0, ridge ? 46 : 26, Math.min(s - from, to - s));
    if (ridge) return high * ends + 6 * smoothstep(from + 40, (from + to) / 2, s) * smoothstep(to - 40, (from + to) / 2, s);
    return high * ends * (0.82 + 0.13 * Math.sin(s * 0.11 + high) + 0.05 * Math.sin(s * 0.37));
  }

  /** Where a point is beside a cut or a field: { s, out (m beyond the pavement on that side), h } or null. */
  beside({ road, side, points, box }, x, z) {
    if (x < box[0] || x > box[1] || z < box[2] || z > box[3]) return null;
    let best = null;
    let near = 130 ** 2;
    for (const p of points) {
      const d = (x - p.x) ** 2 + (z - p.z) ** 2;
      if (d < near) { near = d; best = p; }
    }
    if (!best) return null;
    const lat = -(x - best.x) * best.dz + (z - best.z) * best.dx;
    if (lat * side <= 0 || Math.abs((x - best.x) * best.dx + (z - best.z) * best.dz) > 4) return null;
    return { s: best.s, out: Math.abs(lat) - (side > 0 ? this.net.pavedRight(road, best.s) : road.paved), h: best.h };
  }

  /** Cut and fill the grid of heights. out: m from the nearest pavement or pull-off. */
  shape({ minX, minZ, nx, nz, step, height }, out) {
    const each = (x0, x1, z0, z1, fn) => {
      for (let j = Math.max(0, Math.ceil((z0 - minZ) / step)); j <= Math.min(nz - 1, (z1 - minZ) / step); j++) {
        for (let i = Math.max(0, Math.ceil((x0 - minX) / step)); i <= Math.min(nx - 1, (x1 - minX) / step); i++) {
          const n = j * nx + i;
          height[n] = fn(minX + i * step, minZ + j * step, height[n], out[n]);
        }
      }
    };
    for (const cut of this.cuts) {
      each(...cut.box, (x, z, h, o) => {
        if (o < 13) return h;
        const at = this.beside(cut, x, z);
        if (!at) return h;
        return Math.max(h, lerp(h, at.h + this.rise(cut, at.s), smoothstep(cut.ridge ? 16 : 13, cut.ridge ? 23 : 19, at.out) * (1 - smoothstep(38, cut.ridge ? 120 : 85, at.out))));
      });
    }
    const v = VALLEY;
    each(v.x - v.r, v.x + v.r, v.z - v.r, v.z + v.r, (x, z, h, o) => h - v.deep * (1 - smoothstep(35, v.r, Math.hypot(x - v.x, z - v.z))) * smoothstep(12, 60, o));
    for (const c of this.channels) {
      const span = this.spans.find((o) => o.id === c.span);
      const [xs, zs] = [c.path.map((p) => p[0]), c.path.map((p) => p[1])];
      const wide = c.half + c.bank;
      each(Math.min(...xs) - wide, Math.max(...xs) + wide, Math.min(...zs) - wide, Math.max(...zs) + wide, (x, z, h, o) => {
        const d = toLine(c.path, x, z);
        if (d >= wide) return h;
        if (o < 13 && !this.net.near(x, z).some((hit) => hit.road === span.road && hit.s > span.from && hit.s < span.to)) return h; // the road stays on its bank
        return Math.min(h, lerp(c.floor, h, smoothstep(c.half * 0.8, wide, d)));
      });
    }
  }

  /** Is this part of a road a bridge, with nothing beside it but air? */
  spanAt(road, s) { return this.spans.find((o) => o.road === road && s > o.from && s < o.to) ?? null; }

  /** Is there a roof over a place on the road, so that no rain falls there? */
  under(x, z) {
    return this.net.near(x, z).some(({ road, s, out }) => out < 0.5 && ((road === this.tunnel.road && s > this.tunnel.from && s < this.tunnel.to)
      || this.spanAt(road, s)?.kind === 'covered'));
  }

  /** Where to stand a sign instead of on a bridge, in the tunnel or in an overlook: before it, for drivers in direction dir. */
  clearOf(road, s, dir) {
    const taken = [...this.spans, this.tunnel, ...this.net.stops.filter((o) => o.kind === 'overlook' && o.side === dir).map((o) => ({ road: o.road, from: o.s - o.half - 8, to: o.s + o.half + 8 }))];
    for (const o of taken) if (o.road === road && s > o.from - 5 && s < o.to + 5) return dir > 0 ? o.from - 6 : o.to + 6;
    return s;
  }

  /** Is the ground here in the water, a cut, a field, the view from the overlook or a sight's yard? No tree grows there. */
  taken(x, z) {
    if (this.net.city?.taken(x, z)) return true;
    if (this.sites.some((o) => Math.hypot(x - o.x, z - o.z) < o.r || (o.eye && toLine([[o.x, o.z], [o.eye.x, o.eye.z]], x, z) < 9))) return true;
    for (const c of this.channels) if (toLine(c.path, x, z) < c.half + c.bank * 0.75) return true;
    const { road, s, from, to, half } = this.flyover;
    const p = this.net.sample(road, s);
    const [along, lat] = [(x - p.x) * p.dx + (z - p.z) * p.dz, -(x - p.x) * p.dz + (z - p.z) * p.dx];
    if (Math.abs(along) < half + 5 && lat > from - 6 && lat < to + 6) return true;
    if (this.net.stops.some((stop) => { if (stop.kind !== 'overlook') return false; const { a, o } = stop.local(x, z); return o > 0 && o < 190 && Math.abs(a) < stop.half + 8 + o * 0.35; })) return true;
    for (const cut of this.cuts) { const at = this.beside(cut, x, z); if (at && at.out < 25) return true; }
    return this.fields.some((f) => { const at = this.beside(f, x, z); return at && at.out < FIELD.far + 4; });
  }
}
