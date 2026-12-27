// Pull-offs beside the country roads: welcome centers, gas stations and a rest area.
// Where they are, how they are laid out, and what is solid in them. No rendering (see stopsview.js).
//
// A stop has its own axes: a, metres along the road in the direction of whoever turns in from the near lane, 0 in the
// middle; and o, metres out from the edge of the pavement.

/** [id, kind, name, state, road, s of its middle, side (1 = right of the route), what a driver finds there] */
const STOPS = [
  ['ms-welcome', 'welcome', 'Mississippi Welcome Center', 'MS', 'us82', 915, 1, 'Maps, cold water and a shady picnic table.'],
  ['delta-fuel', 'gas', 'Delta Fuel', 'MS', 'us82', 1430, 1, 'Gas, boiled peanuts and sweet tea.'],
  ['al-welcome', 'welcome', 'Alabama Welcome Center', 'AL', 'red-clay-rd', 584, 1, 'Maps, clean restrooms and a view of the red clay.'],
  ['county-fuel', 'gas', 'County 12 Fuel', 'AL', 'county-12', 655, 1, 'Last gas before the interstate.'],
  ['tn-welcome', 'welcome', 'Tennessee Welcome Center', 'TN', 'interstate', 1255, 1, 'Maps, coffee and a look at the hills.'],
  ['rest-area', 'rest', 'Interstate Rest Area', 'TN', 'interstate', 800, -1, 'Restrooms, vending machines and picnic tables.'],
  ['overlook', 'overlook', 'Foothills Overlook', 'TN', 'interstate', 1962, 1, 'A lake, blue ridges and room to stretch your legs.'],
  ['ga-welcome', 'welcome', 'Georgia Welcome Center', 'GA', 'mall-blvd', 135, 1, 'Maps, peaches and rocking chairs.'],
  ['peach-fuel', 'gas', 'Peach State Fuel', 'GA', 'dogwood-dr', 140, 1, 'Gas, ice and hot biscuits.'],
];

/** m along or out: where things are. */
export const LOT = { from: 5, to: 24 }; // pavement
export const SHOP = { from: 27, to: 37 }; // building, behind a sidewalk
export const STALL = { from: 18.2, width: 2.95, count: 12 }; // nose in, towards the building
export const AISLE = 15; // m out: the way through, clear of everything
export const PUMPS = { o: 11.5, a: [-4.6, 4.6], canopy: [-9.5, 9.5, 6.5, 16.5], posts: [-7.6, 7.6] };
export const WALL = 25.6; // the stone wall at the edge of an overlook
const DEEP = 40; // level ground, from the pavement on
const MARGIN = 8; // level ground beyond each end of the lot
const TAPER = 16; // m in which it falls back to the usual verge
const VERGE = 10;
const SLOPE = 0.06;

/** Where the interstate's median can be crossed, so that nobody is stuck at its closed end. */
export const CROSSOVER = { road: 'interstate', from: 204, to: 240 };

const smoothstep = (a, b, v) => { const t = Math.min(1, Math.max(0, (v - a) / (b - a))); return t * t * (3 - 2 * t); };

export class Stop {
  constructor(net, [id, kind, name, state, road, s, side, about]) {
    Object.assign(this, { net, id, kind, name, state, side, s, about, road: net.road[road] });
    const fast = this.road.type === 'interstate';
    const small = kind === 'overlook';
    this.half = small || id === 'al-welcome' ? 30 : fast ? 50 : 36; // half its length
    this.gate = small ? 13 : fast ? 17 : 12; // m along that a driveway is wide
    this.flare = small ? 5 : fast ? 11 : 4; // more, where it meets the road
    this.deep = small ? 27 : DEEP;
    const p = net.sample(this.road, s);
    const edge = side * (side > 0 ? net.pavedRight(this.road, s) : this.road.paved);
    [this.x, this.z] = [p.x - p.dz * edge, p.z + p.dx * edge];
    [this.ax, this.az] = [p.dx * side, p.dz * side];
    [this.ox, this.oz] = [-this.az, this.ax]; // out is always to the right of a
  }

  at(a, o) { return { x: this.x + this.ax * a + this.ox * o, z: this.z + this.az * a + this.oz * o }; }

  local(x, z) {
    const [dx, dz] = [x - this.x, z - this.z];
    return { a: dx * this.ax + dz * this.az, o: dx * this.ox + dz * this.oz };
  }

  /** Height of the road beside a: the whole lot goes up and down with it. */
  level(a) { return this.net.sample(this.road, this.s + this.side * a).h; }

  /** How far out the ground is level at a. */
  reach(a) { return this.deep * (1 - smoothstep(this.half + MARGIN, this.half + MARGIN + TAPER, Math.abs(a))); }

  /** Height of the graded ground at a point, or null away from it. */
  height(x, z) {
    if (Math.abs(x - this.x) > 90 || Math.abs(z - this.z) > 90) return null;
    const { a, o } = this.local(x, z);
    const reach = Math.abs(a) < this.half + MARGIN + TAPER ? this.reach(a) : 0;
    if (!reach || o < -1 || o > reach + VERGE) return null;
    return this.level(a) - Math.max(0, o - reach) * SLOPE;
  }

  /** m from the level ground; 0 on it. */
  distance(x, z) {
    const { a, o } = this.local(x, z);
    return Math.hypot(Math.max(0, Math.abs(a) - this.half - MARGIN), Math.max(0, o - this.deep, -o));
  }

  /** Is a car's middle in here, off the road? */
  holds(x, z) {
    const { a, o } = this.local(x, z);
    return o > -0.6 && o < this.deep && Math.abs(a) < this.half + MARGIN;
  }

  /** On the pavement, where stopping counts as parked. */
  parks(x, z) {
    const { a, o } = this.local(x, z);
    return o > LOT.from - 1 && o < LOT.to + 2 && Math.abs(a) < this.half + 1;
  }

  /** Can a driver in direction dir turn in? Not across a median. */
  serves(dir) { return dir === this.side || !this.road.med; }

  /** Where the driveway in is, along the road, for a driver in direction dir. */
  entry(dir) { return this.s - dir * (this.half - this.gate / 2); }

  /** Middles of the parking spaces. */
  get stalls() {
    return Array.from({ length: STALL.count }, (_, i) => ({ a: (i - (STALL.count - 1) / 2) * STALL.width, o: (STALL.from + LOT.to) / 2 }));
  }

  /** Everything in it that a car can hit: { a, o, ha, ho, what, height }. */
  get things() {
    const things = this.kind === 'overlook'
      ? Array.from({ length: 15 }, (_, i) => ({ a: (i - 7) * 4, o: WALL, ha: 2, ho: 0.25, what: 'a stone wall', height: 0.9 }))
      : [{ a: 0, o: (SHOP.from + SHOP.to) / 2, ha: this.wide / 2, ho: (SHOP.to - SHOP.from) / 2, what: 'a building', height: 5 }];
    if (this.kind === 'gas') {
      for (const a of PUMPS.a) things.push({ a, o: PUMPS.o, ha: 2.1, ho: 0.55, what: 'a gas pump', height: 2 });
      for (const a of PUMPS.posts) things.push({ a, o: PUMPS.o, ha: 0.2, ho: 0.2, what: 'a canopy post', height: 5 });
    }
    for (const { a, o } of this.lamps) things.push({ a, o, ha: 0.14, ho: 0.14, what: 'a lamp post', height: 7 });
    things.push({ a: -this.half + this.gate + 4, o: 2.9, ha: 0.25, ho: 1.3, what: 'a sign', height: 6 });
    return things;
  }

  /** Height of the building's floor: over the highest ground beside it. */
  get floor() { return Math.max(...[-1, 0, 1].map((k) => this.level((k * this.wide) / 2))) + 0.1; }

  get wide() { return this.kind === 'gas' ? 18 : 24; }
  get lamps() { return [-1, 1].map((k) => ({ a: k * (this.half - 9), o: LOT.to + 0.9 })); }
}

export const layStops = (net) => STOPS.map((row) => new Stop(net, row));
