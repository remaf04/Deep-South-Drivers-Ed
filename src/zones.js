// Land use along the country roads: which zone a stretch of road is in, and the parcels its buildings stand on. A parcel is
// graded ground with a way in from the road; what is on it is listed here, so that the physics, the ground and the tests
// know as much as the picture does. No rendering (see zoneview.js).
import { Pad, smoothstep } from './pads.js';
import { random } from './surfaces.js';

/** setback: m from the pavement to the buildings; poles: share of the usual gap between utility poles; lamps: m between street lights. */
export const ZONES = {
  RURAL: { setback: [25, 45], poles: 1, lamps: 0 },
  HIGHWAY_NODE: { setback: [20, 30], poles: 0.85, lamps: 0 },
  STRIP_CORRIDOR: { setback: [20, 30], poles: 0.72, lamps: 42 },
  MAIN_STREET: { setback: [0, 0], poles: 0.6, lamps: 22 },
};

/** [road, from, to, zone]; all the rest is RURAL. */
const PLAN = [
  ['red-clay-rd', 540, 702, 'STRIP_CORRIDOR'], ['red-clay-rd', 702, 860, 'MAIN_STREET'],
  ['county-12', 0, 78, 'MAIN_STREET'], ['county-12', 600, 720, 'HIGHWAY_NODE'],
  ['us82', 0, 192, 'MAIN_STREET'], ['peach-pkwy', 70, 335, 'STRIP_CORRIDOR'], ['mall-blvd', 90, 375, 'STRIP_CORRIDOR'], ['dogwood-dr', 80, 355, 'STRIP_CORRIDOR'],
];

/**
 * What the parcels are made from: [id, road, s of the middle, side, kind, half its length, more]. strip: wing makes it an L, anchor
 * its first shop twice as wide. row: lots are [shop, m wide, floors upstairs], { lawn: m } for a green, or null for a way through.
 */
const PARCELS = [
  ['clay-plaza', 'red-clay-rd', 608, -1, 'strip', 38, { name: 'RED CLAY PLAZA', wing: true, bays: 4, shops: ['GROCERY', 'PHARMACY', 'PIZZA', 'SALON', 'COIN LAUNDRY'] }],
  ['depot-shops', 'red-clay-rd', 672, 1, 'strip', 27, { name: 'DEPOT CORNER', bays: 4, shops: ['DONUTS', 'TIRES', 'TAX HELP', 'NAILS'] }],
  ['main-north', 'red-clay-rd', 778, -1, 'row', 72, { lots: [null, ['HARDWARE', 15, 1], ['COFFEE', 13, 1], ['FIRST BANK', 18, 2], ['BARBER SHOP', 12, 1], ['BAKERY', 13, 1], null, ['THEATRE', 20, 2], ['RECORDS', 14, 1], ['BOOKS', 14, 1]] }],
  ['main-south', 'red-clay-rd', 778, 1, 'row', 72, { lots: [null, ['BOOKS', 13, 1], ['DRUGS', 14, 1], ["MAE'S DINER", 15, 1], ['BAIT & TACKLE', 15, 1], null, ['FLORIST', 13, 1], ['FEED & SEED', 17, 1], ['HARDWARE', 14, 2], ['BAKERY', 14, 1]] }],
  ['town-hall', 'county-12', 41, 1, 'row', 33, { lots: [['TOWN HALL', 22, 2], null, ['COFFEE', 14, 1], ['BOOKS', 11, 1], null] }],
  ['bbq-row', 'county-12', 41, -1, 'row', 33, { lots: [['DRUGS', 13, 1], ['BBQ', 15, 1], null, ['FLORIST', 14, 1], null] }],
  // Georgia: round the courthouse where the route begins, and the malls between there and the interstate
  ['square-north', 'us82', 99, 1, 'row', 89, { lots: [['PEACH CAFE', 15, 1], null, { lawn: 62 }, null, ['DRUGS', 13, 1], ['BOOKS', 14, 1], ['FIRST BANK', 16, 2], ['HARDWARE', 14, 1], null] }],
  ['square-south', 'us82', 80, -1, 'row', 70, { lots: [['BARBER SHOP', 12, 1], ['RECORDS', 14, 1], null, ['THEATRE', 20, 2], ['FLORIST', 14, 1], ['BAKERY', 13, 1], null, ['FEED & SEED', 16, 1], ['BBQ', 15, 1], null] }],
  ['peach-plaza', 'peach-pkwy', 128, 1, 'strip', 44, { name: 'PEACH PLAZA', wing: true, anchor: true, bays: 4, shops: ['GROCERY', 'PHARMACY', 'SALON', 'PIZZA', 'DOLLAR SHOP'] }],
  ['parkway-market', 'peach-pkwy', 285, 1, 'strip', 34, { name: 'PARKWAY MARKET', anchor: true, bays: 4, shops: ['GROCERY', 'COIN LAUNDRY', 'DONUTS', 'SALON'] }],
  ['parkway-shops', 'peach-pkwy', 285, -1, 'strip', 36, { name: 'PARKWAY SHOPS', wing: true, anchor: true, bays: 4, shops: ['FURNITURE', 'NAILS', 'TAX HELP', 'SHOES', 'WINGS'] }],
  ['dogwood-mall', 'mall-blvd', 170, -1, 'strip', 52, { name: 'DOGWOOD MALL', wing: true, anchor: true, bays: 5, shops: ['FURNITURE', 'SHOES', 'PETS', 'SALON', 'PIZZA', 'DOLLAR SHOP'] }],
  ['tire-corner', 'mall-blvd', 328, 1, 'strip', 32, { name: 'TIRES & BRAKES', bays: 4, shops: ['TIRES', 'WINGS', 'TAX HELP', 'PHARMACY'] }],
  ['shoe-outlet', 'mall-blvd', 328, -1, 'strip', 32, { name: 'OUTLET SHOES', anchor: true, bays: 4, shops: ['SHOES', 'DOLLAR SHOP', 'NAILS', 'DONUTS'] }],
  ['peachtree-center', 'dogwood-dr', 130, -1, 'strip', 36, { name: 'PEACHTREE CENTER', wing: true, bays: 4, shops: ['PHARMACY', 'PETS', 'COIN LAUNDRY', 'NAILS', 'PIZZA'] }],
  ['burger-corner', 'dogwood-dr', 300, 1, 'strip', 34, { name: 'BURGER CORNER', bays: 4, shops: ['BURGERS', 'DONUTS', 'TAX HELP', 'GROCERY'] }],
  ['home-garden', 'dogwood-dr', 310, -1, 'strip', 34, { name: 'HOME & GARDEN', anchor: true, bays: 4, shops: ['HOME & GARDEN', 'TIRES', 'PETS', 'WINGS'] }],
];

/** Names over the shops of the strip malls and of Main Street, sixteen each. */
export const STRIP_SHOPS = ['GROCERY', 'PHARMACY', 'PIZZA', 'SALON', 'COIN LAUNDRY', 'DONUTS', 'TIRES', 'TAX HELP', 'NAILS', 'FURNITURE', 'DOLLAR SHOP', 'SHOES', 'BURGERS', 'HOME & GARDEN', 'WINGS', 'PETS'];
export const MAIN_SHOPS = ['HARDWARE', 'BOOKS', 'FIRST BANK', 'BARBER SHOP', 'BAKERY', 'PEACH CAFE', 'COFFEE', 'FLORIST', 'DRUGS', "MAE'S DINER", 'BAIT & TACKLE', 'RECORDS', 'FEED & SEED', 'BBQ', 'THEATRE', 'TOWN HALL'];

/** m out from the pavement, on a strip parcel. */
export const LOT = {
  from: 6.5, // where the asphalt begins; before it a green verge with two aprons
  front: 11.5, // stalls along the road side end here
  back: 18.5, // and those before the shops begin; between them is the way through
  walk: 23.7, // a raised walk along the shops
  shops: 26.7, end: 39.7,
  alley: 45.7, // behind them
  deep: 48,
};
const STALL = 2.75; // m wide
export const WING = 13; // m across the short arm of an L
export const GATE = { wide: 8, flare: 3.5 };
/** The same on Main Street. */
export const STREET = { park: 2.5, walk: 4.2, deep: 13, back: 4, curb: 0.15, bay: 6.6 };
STREET.front = STREET.park + STREET.walk;

class Parcel extends Pad {
  constructor(net, [id, road, s, side, kind, half, more], rnd) {
    super(net, road, s, side, kind === 'row' ? { margin: 0.6, taper: 12 } : { margin: 2, taper: 16 });
    Object.assign(this, { id, kind, half, ...more, zone: net.zoneOf(road, s) });
    this.deep = kind === 'row' ? STREET.front + STREET.deep + STREET.back : LOT.deep;
    if (kind === 'row') this.layRow(rnd);
    else this.layStrip(rnd);
  }

  // -------------------------------------------------------------- a strip mall behind its parking lot

  layStrip(rnd) {
    const { half: H, wing } = this;
    const [low, high] = [this.beside(-H), this.beside(H)];
    this.middle = (low + high) / 2 * 0.5 + this.beside(0) * 0.5;
    this.tilt = ((high - low) / (2 * H)) * 0.5; // the lot follows the road at half its slope
    this.right = wing ? H - WING - 5 : H - 1; // where the parking lot ends
    this.gates = [-H + 7, this.right - 6];
    this.bar = [-H + 8, wing ? H - WING - 2 : H - 2]; // the buildings, along the road
    const more = this.anchor ? 1 : 0;
    const wide = (this.bar[1] - this.bar[0]) / (this.bays + more);
    const edge = (i) => this.bar[0] + (i ? i + more : 0) * wide;
    this.units = Array.from({ length: this.bays }, (_, i) => ({ shop: this.shops[i], a0: edge(i), a1: edge(i + 1), o0: LOT.shops, o1: LOT.end, faces: 'o', tall: more && !i ? 7.6 : i % 2 ? 5.4 : 6.7 }));
    if (wing) this.units.push({ shop: this.shops.at(-1), a0: H - WING - 2, a1: H - 2, o0: LOT.front + 1.5, o1: LOT.end, faces: 'a', tall: 6.1 });
    for (const u of this.units) u.floor = Math.max(this.level(u.a0, u.o0), this.level(u.a1, u.o0)) + 0.16;
    const row = (from, to, o, nose) => Array.from({ length: Math.max(0, Math.floor((to - from) / STALL)) }, (_, i) => ({ a: from + (i + 0.5) * STALL, o, nose }));
    this.stalls = [
      ...row(this.bar[0], this.right - 1, (LOT.back + LOT.walk) / 2, 1),
      ...row(this.gates[0] + GATE.wide / 2 + 1.5, this.gates[1] - GATE.wide / 2 - 1.5, (LOT.from + LOT.front) / 2, -1),
    ];
    this.lamps = [this.gates[0] + GATE.wide / 2 + 0.6, 0, this.gates[1] - GATE.wide / 2 - 0.6].map((a) => ({ a, o: LOT.from - 0.7 }));
    this.pylon = { a: this.gates[0] + GATE.wide / 2 + 4, o: 2.9 };
    this.dumpsters = [this.bar[0] + 5, this.bar[1] - 7].map((a) => ({ a, o: LOT.end + 1.5 }));
    this.shrubs = [];
    for (let a = this.gates[0] + GATE.wide / 2 + 6.5; a < this.gates[1] - GATE.wide / 2 - 2; a += 2.1) if (Math.abs(a) > 1.4) this.shrubs.push({ a, o: LOT.from - 1.1 - rnd() * 0.5 });
    for (let o = LOT.shops + 1; o < LOT.end - 1; o += 2.4) this.shrubs.push({ a: H - 0.9, o });
    this.parked = this.stalls.filter((p) => rnd() < (p.nose > 0 ? 0.45 : 0.22)).map((p) => ({ ...p, turn: p.nose > 0 === rnd() < 0.8 ? 1 : -1 }));
  }

  // -------------------------------------------------------------- brick shops up to the sidewalk

  layRow(rnd) {
    const free = 2 * this.half - this.lots.reduce((sum, o) => sum + (o?.lawn ?? o?.[1] ?? 0), 0);
    const alley = free / this.lots.filter((o) => !o).length; // a way through to the back
    this.units = [];
    this.alleys = [];
    let a = -this.half;
    for (const lot of this.side > 0 ? [...this.lots].reverse() : this.lots) { // as one drives by on the route
      const [shop, wide, floors] = lot?.lawn ? [null, lot.lawn] : lot ?? [null, alley];
      if (lot?.lawn) this.lawn = [a, a + wide];
      else if (lot) this.units.push({ shop, a0: a, a1: a + wide, o0: STREET.front, o1: STREET.front + STREET.deep, floors, floor: this.level(a + wide / 2, 5) + 0.03 });
      else this.alleys.push([a, a + wide]);
      a += wide;
    }
    const count = Math.floor((2 * this.half - 4) / STREET.bay);
    this.stalls = Array.from({ length: count }, (_, i) => ({ a: (i - (count - 1) / 2) * STREET.bay, o: STREET.park / 2 }))
      .filter(({ a }) => { const s = this.s + this.side * a; return s > 22 && s < this.road.length - 22; }); // nobody parks where drivers must see the crosswalk
    this.parked = this.stalls.filter(() => rnd() < 0.42);
    const every = (gap, from, o) => Array.from({ length: Math.floor((2 * this.half - from - 2) / gap) + 1 }, (_, i) => ({ a: -this.half + from + i * gap, o }));
    const [near, wall] = [STREET.park + 0.7, STREET.front - 0.6];
    this.lamps = every(ZONES.MAIN_STREET.lamps, this.side > 0 ? 6 : 14, near);
    this.trees = every(ZONES.MAIN_STREET.lamps, this.side > 0 ? 17 : 25, near + 0.3);
    this.benches = every(31, 11, wall - 0.1);
    this.planters = every(27, 23, near + 0.2);
    this.bins = every(44, 9, near);
  }

  /** Height of the graded ground. */
  level(a, o = 99) {
    if (this.kind === 'row') return this.beside(Math.max(-this.half - 14, Math.min(this.half + 14, a))) + (o > STREET.park ? STREET.curb : 0);
    const plane = this.middle + this.tilt * a;
    const out = smoothstep(0.4, LOT.from + 1.5, o);
    return out === 1 ? plane : this.beside(a) * (1 - out) + plane * out;
  }

  /** Is there asphalt, concrete or a building here? Else grass shows. */
  surfaced(a, o) {
    if (this.kind === 'row') return Math.abs(a) <= this.half && o < (this.lawn && a > this.lawn[0] && a < this.lawn[1] ? STREET.front : STREET.front + STREET.deep);
    if (o < LOT.from) return this.gates.some((g) => Math.abs(a - g) < GATE.wide / 2 + GATE.flare * (1 - Math.max(0, o) / LOT.from));
    if (o < LOT.walk) return a > -this.half + 1 && a < this.right || (this.wing && a >= this.right && a < this.half - 2 && o > LOT.front + 1.5);
    return o < LOT.alley && a > -this.half + 1 && a < this.half - 2;
  }

  /** May a utility pole or a street light of the road stand at a? */
  clearAt(a) { return this.kind === 'row' || Math.abs(a) > this.half || this.gates.every((g) => Math.abs(a - g) > GATE.wide / 2 + GATE.flare + 0.8) && Math.abs(a - this.pylon.a) > 3; }

  /** Everything a car can hit but the buildings of a row, which are drawn and made solid by brickwork(): { a, o, ha, ho, height, what }. */
  get things() {
    const things = this.lamps.map(({ a, o }) => ({ a, o, ha: 0.14, ho: 0.14, height: 6, what: 'a lamp post' }));
    if (this.kind === 'row') {
      for (const { a, o } of this.benches) things.push({ a, o, ha: 0.85, ho: 0.3, height: 0.9, what: 'a bench' });
      for (const { a, o } of this.planters) things.push({ a, o, ha: 0.85, ho: 0.35, height: 0.6, what: 'a planter' });
      for (const { a, o } of this.trees) things.push({ a, o, ha: 0.12, ho: 0.12, height: 4, what: 'a tree' });
      return things;
    }
    for (const u of this.units) things.push({ a: (u.a0 + u.a1) / 2, o: (u.o0 + u.o1) / 2, ha: (u.a1 - u.a0) / 2, ho: (u.o1 - u.o0) / 2, height: u.tall, what: 'a building' });
    for (const { a, o } of this.dumpsters) things.push({ a, o, ha: 1, ho: 0.7, height: 1.4, what: 'a dumpster' });
    things.push({ ...this.pylon, ha: 0.3, ho: 1.4, height: 7, what: 'a sign' });
    return things;
  }
}

export const createBuildingParcel = (net, spec, rnd = random(24)) => new Parcel(net, spec, rnd);

/** Zones and parcels of a map: net.zones. */
export class ZoneManager {
  constructor(net) {
    this.net = net;
    net.zoneOf = (road, s) => PLAN.find(([id, from, to]) => id === road && s >= from && s <= to)?.[3] ?? 'RURAL';
    const rnd = random(24);
    this.parcels = PARCELS.map((spec) => createBuildingParcel(net, spec, rnd));
    this.streets = PLAN.filter(([, , , zone]) => ZONES[zone].lamps).map(([road, from, to, zone]) => ({ road: net.road[road], from, to, zone, ...ZONES[zone] }));
  }

  /** m from the middle of the nearest parcel to a point, less half its length. */
  away(x, z) { return Math.min(...this.parcels.map((p) => Math.hypot(p.x - x, p.z - z) - p.half)); }

  /** Where no sign may stand on this side of the roads: the ways into the lots, and their own signs. [{ road, from, to }]. */
  ways(side) { return this.parcels.filter((p) => p.kind === 'strip' && p.side === side).flatMap((p) => [...p.gates.map((g) => [g, 5]), [p.pylon.a, 0]].map(([a, r]) => { const s = p.s + side * a; return { road: p.road, from: s - r, to: s + r }; })); }

  at(road, s) { return this.net.zoneOf(road.id, s); }

  /** How many m farther out a road sign stands where cars park along the curb. */
  aside(road, s, side) { return this.parcels.some((p) => p.kind === 'row' && p.road === road && p.side === side && Math.abs(s - p.s) < p.half + 1) ? STREET.park - 0.7 : 0; }

  /** Those who stroll up and down Main Street, and those who stand outside the shops, for Walkers. */
  get people() {
    const rnd = random(61);
    const [strollers, idlers] = [[], []];
    for (const p of this.parcels) {
      if (p.kind !== 'row') { // out shopping
        for (const u of p.units) if (u.faces === 'o' && rnd() < 0.5) { const q = p.at(u.a0 + (0.15 + rnd() * 0.7) * (u.a1 - u.a0), LOT.shops - 0.9); idlers.push({ ...q, y: p.level(p.local(q.x, q.z).a) + 0.15, heading: rnd() * 6 }); }
        continue;
      }
      const y = (x, z) => p.level(p.local(x, z).a, 5);
      const [from, to] = [p.at(-p.half + 1.5, 4.4), p.at(p.half - 1.5, 5.2)];
      const block = { x0: Math.min(from.x, to.x), x1: Math.max(from.x, to.x), z0: Math.min(from.z, to.z), z1: Math.max(from.z, to.z), y };
      for (let k = 0; k < Math.round(p.half / 17); k++) strollers.push(block);
      for (const u of p.units) {
        if (rnd() < 0.45) continue;
        const a = u.a0 + (0.2 + rnd() * 0.6) * (u.a1 - u.a0);
        const { x, z } = p.at(a, STREET.front - 0.7);
        const facing = Math.atan2(-p.oz, -p.ox);
        if (p.benches.some((b) => Math.abs(b.a - a) < 1.6)) continue;
        if (rnd() < 0.5) { // two who talk
          const along = Math.atan2(p.az, p.ax);
          for (const k of [-1, 1]) { const q = p.at(a + k * 0.55, STREET.front - 0.8); idlers.push({ ...q, y: y(q.x, q.z), heading: along + (k > 0 ? Math.PI : 0) }); }
        } else idlers.push({ x, z, y: y(x, z), heading: facing + (rnd() - 0.5) });
      }
    }
    return { strollers, idlers };
  }
}
