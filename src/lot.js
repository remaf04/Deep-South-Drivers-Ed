// The parking lot course: its map, the people and cars in it, and the four guided drills.
// No rendering, no grading. Positions here are x (metres east) and n (metres north); z = -n.
import { CAR, longer, PAINTS, trafficKind, VEHICLES, vehicleOf, wider } from './garage.js';
import { pushCones } from './hazards.js';

export const CURB = 0.15;
export const FOOT = 0.3048;
const HALF = 3.8; // half an aisle
export const STALL = { width: 3, depth: 5.6 };

export const AISLES = { south: -14, north: 12, front: 26, west: -76, middle: 14, east: 72 };
const { south: S, north: N, middle: M, east: E } = AISLES;
export const LANE = 1.9; // keep right: metres from the middle of an aisle
export const LOT_LIMIT = 15; // mph

/** Paved ground, one outline: the lot, the lane along the stores and the way out. */
export const OUTLINE = [
  [-79.8, -48], [75.8, -48], [75.8, 22.2], [110, 22.2], [110, 29.8], [75.8, 29.8], [75.8, 60],
  [68.2, 60], [68.2, 29.8], [-110, 29.8], [-110, 22.2], [-79.8, 22.2],
];
const PAVED = [[-79.8, 75.8, -48, 29.8], [-110, 110, 22.2, 29.8], [68.2, 75.8, 29.8, 60]];

const WEST = [-70, 8];
const EAST = [20, 65];
/** Raised islands as [x0, x1, n0, n1]. */
export const ISLANDS = [
  [-72.2, 62, -28, -23.4], [8, 20, -23.4, -17.8], [-72.2, -70, -23.4, -17.8], [62, 65.6, -34, -17.8],
  ...[[-10.2, 8.2], [15.8, 22.2]].flatMap(([a, b]) => [[-72.2, -70], [8, 10.2], [17.8, 20], [65, 68.2]].map(([x0, x1]) => [x0, x1, a, b])),
  ...[WEST, EAST].flatMap(([a, b]) => [[a, b, -4.6, 2.6], [a, b, 21.4, 22.2]]),
];
/** Rows of stalls. open: the side cars drive in from, +1 for north. */
export const ROWS = [
  ...[WEST, [20, 62]].map(([a, b]) => ({ id: 'A', x0: a, x1: b, n0: -23.4, n1: -17.8, open: 1 })),
  ...[WEST, EAST].flatMap(([a, b]) => [
    { id: 'B', x0: a, x1: b, n0: -10.2, n1: -4.6, open: -1 },
    { id: 'C', x0: a, x1: b, n0: 2.6, n1: 8.2, open: 1 },
    { id: 'D', x0: a, x1: b, n0: 15.8, n1: 21.4, open: -1 },
  ]),
];

const DRILL_X = 51.5; // the pair of stalls for drill 3
export const STALLS = {
  forward: { x0: DRILL_X - 1.5, x1: DRILL_X + 1.5, n0: -10.2, n1: -4.6 },
  reverse: { x0: DRILL_X - 1.5, x1: DRILL_X + 1.5, n0: -23.4, n1: -17.8 },
};
export const CROSSING = 45.5; // the walkway across the north aisle
const LEAVING = 39.5; // the stall a car backs out of
const CORRALS = [['B', 27.5], ['D', 57.5], ['C', -14.5], ['D', -38.5]];

export const LINE = { n: -40, from: -78, bar: -24 };
export const SLALOM = { n: -40, xs: [-8, 4, 16, 28, 40], end: 50 };
/** The parallel parking bay, for a driver heading south, longer for a pickup. The curb is on its west side. */
export const BAY = { x0: 65.6, x1: 68.2, n0: -32.6, n1: -24 };
const BAY_END = BAY.n0;

/** Stop bars. dir: the way traffic heads there, [east, north]; at: the bar along it; mid: the middle of the lane. */
export const BARS = {
  1: { dir: [1, 0], at: 66.5, mid: -40, half: 5, turn: 'left' },
  2: { dir: [0, 1], at: N - 5, mid: E + LANE, half: HALF / 2, turn: 'left' },
  3: { dir: [-1, 0], at: -(M + 5), mid: N + LANE, half: HALF / 2, turn: 'left' },
  4: { dir: [0, -1], at: -(S + 5), mid: M - LANE, half: HALF / 2, turn: 'left' },
  5: { dir: [1, 0], at: 67, mid: S - LANE, half: HALF / 2, turn: 'right' },
};

export const within = ([x0, x1, n0, n1], x, n) => x >= x0 && x <= x1 && n >= n0 && n <= n1;
export const has = (r, x, n) => x >= r.x0 && x <= r.x1 && n >= r.n0 && n <= r.n1;

/** Same scenery on every load. */
function shuffle(seed) {
  let a = seed;
  return () => { a = (a * 1103515245 + 12345) % 2147483648; return a / 2147483648; };
}

function fillStalls() {
  const rnd = shuffle(11);
  const cars = [];
  for (const row of ROWS) {
    for (let x = row.x0 + STALL.width / 2; x < row.x1; x += STALL.width) {
      const [taken, kind, back] = [rnd(), rnd(), rnd()];
      const east = x > 20;
      if (CORRALS.some(([id, at]) => id === row.id && at === x)) continue;
      if (east && 'AB'.includes(row.id) && Math.abs(x - DRILL_X) < 4) continue;
      if (east && 'CD'.includes(row.id) && x === CROSSING) continue;
      if (row.id === 'B' && x === LEAVING) continue;
      if (taken > (row.id === 'D' ? 0.7 : 0.42)) continue;
      const north = back < 0.12 ? row.open : -row.open; // a few have backed in
      cars.push({ x, n: (row.n0 + row.n1) / 2 - row.open * 0.1, north, kind: VEHICLES[Math.floor(kind * VEHICLES.length)].slug, color: PAINTS[Math.floor(taken * 97) % PAINTS.length] });
    }
  }
  return cars;
}

/** What a parked car takes up: { x, z, hx, hz } for one that points east. */
export const parkedSolid = ({ x, n, kind }) => { const { length, width } = vehicleOf(kind); return { x, z: -n, hx: length / 2, hz: width / 2, height: 1.4, what: 'a parked car' }; };

export class LotNetwork {
  constructor() {
    this.lights = { reset() {}, update() {} };
    this.region = 'Parking lot';
    this.parked = fillStalls();
    this.corrals = CORRALS.map(([id, x]) => { const r = ROWS.find((row) => row.id === id && x > row.x0 && x < row.x1); return { x, n: (r.n0 + r.n1) / 2, open: r.open }; });
    const poles = [];
    for (const x of [-60, -31, -2, 29, 56]) poles.push([x, -1]);
    for (const x of [-60, -31, -2, 29, 56]) poles.push([x, -25.7]);
    this.poles = poles.map(([x, n]) => ({ x, n }));
    this.fit();
  }

  /** Make the parking space the right length for the student's vehicle. */
  fit() {
    BAY.n0 = BAY_END - longer();
    STEPS.find((s) => s.id === 'bay').target = [(BAY.x0 + BAY.x1) / 2, (BAY.n0 + BAY.n1) / 2];
  }

  /** Is this spot on a curb, an island or off the lot? */
  raised(x, n) { return !PAVED.some((r) => within(r, x, n)) || ISLANDS.some((r) => within(r, x, n)); }

  height = (x, z) => (this.raised(x, -z) ? CURB : 0);

  locate() { return { type: 'lot', limit: LOT_LIMIT }; }

  /** The roads round a place, as in RoadNetwork: there are none. */
  near() { return []; }

  /** What a car can hit; signs add their own posts. */
  solids() {
    return [
      ...this.parked.map((c) => { const s = parkedSolid(c); return { ...s, hx: s.hz, hz: s.hx }; }),
      ...this.corrals.map((c) => ({ x: c.x, z: -c.n, hx: 1.2, hz: 2.5, height: 1, what: 'a cart corral' })),
      ...this.poles.map((p) => ({ x: p.x, z: -p.n, hx: 0.3, hz: 0.3, what: 'a light pole' })),
      { x: -4, z: -46, hx: 66, hz: 10, height: 7, what: 'a building' },
    ];
  }
}

/** The menu entry. */
export const lotScenario = () => ({
  id: 'LOT', state: 'GA', name: 'Parking lot training', blurb: 'Four guided drills: stopping, cones, stalls and parallel parking', level: 'lot', finished: 'all four drills', miles: 0.3,
});

// ---------------------------------------------------------------- moving cars

export const KINDS = { sedan: trafficKind(vehicleOf('toyota-corolla')), suv: trafficKind(vehicleOf('honda-cr-v')) };
const AXLE = 1.38; // rear axle to the middle of a car
const ARC = 5; // m, turning radius
const QUARTER = (ARC * Math.PI) / 2;
const BACK_OUT = 2.12; // m straight back before the car swings round
const OUT = BACK_OUT + QUARTER;

/** Where the leaving car is after d metres: out of its stall, then east, north and away. */
function leavingPose(d) {
  let axle;
  let h; // heading, [east, north]
  if (d < BACK_OUT) { axle = [LEAVING, -8.78 - d]; h = [0, 1]; }
  else if (d < OUT) {
    const a = (d - BACK_OUT) / ARC;
    axle = [LEAVING - ARC + ARC * Math.cos(a), -10.9 - ARC * Math.sin(a)];
    h = [Math.sin(a), Math.cos(a)];
  } else {
    const run = d - OUT;
    const straight = E + LANE - ARC - (LEAVING - ARC);
    if (run < straight) { axle = [LEAVING - ARC + run, S - LANE]; h = [1, 0]; }
    else if (run < straight + QUARTER) {
      const a = (run - straight) / ARC;
      axle = [E + LANE - ARC + ARC * Math.sin(a), S - LANE + ARC - ARC * Math.cos(a)];
      h = [Math.cos(a), Math.sin(a)];
    } else { axle = [E + LANE, S - LANE + ARC + run - straight - QUARTER]; h = [0, 1]; }
  }
  return { x: axle[0] + h[0] * AXLE, n: axle[1] + h[1] * AXLE, h };
}
const EXIT_BAR = OUT + 67 - KINDS.sedan.length / 2 - AXLE - (LEAVING - ARC);

export class LotTraffic {
  constructor() { this.cars = []; this.occupiedBays = []; }

  populate() {
    this.cars = [];
    this.leaving = this.add(1, KINDS.sedan, '#1f3c6b', { d: 0, phase: 'parked', wait: 0 });
    this.passer = this.add(2, KINDS.suv, '#b9bdc1', { d: 40, wait: 0 });
  }

  add(id, kind, paint, extra) {
    const car = { id, ...kind, paint, v: 0, pitch: 0, braking: false, signal: null, ...extra };
    this.cars.push(car);
    this.place(car);
    car.prev = { x: car.x, y: 0, z: car.z, heading: car.heading, pitch: 0 };
    return car;
  }

  clearAround(x, z, radius = 9) { this.cars = this.cars.filter((c) => Math.hypot(c.x - x, c.z - z) > radius); }

  place(car) {
    const { x, n, h } = car.id === 1 ? leavingPose(car.d) : { x: 108 - car.d, n: AISLES.front + LANE, h: [-1, 0] };
    Object.assign(car, { x, y: 0, z: -n, heading: Math.atan2(-h[1], h[0]) });
  }

  get backing() { const c = this.leaving; return c && this.cars.includes(c) && c.phase === 'backing' ? c : null; }

  /** Is the student in the way of a car, over the next few metres it covers? sign: -1 backwards. */
  blocked(car, player, sign = 1) {
    const [dx, dz] = [Math.cos(car.heading) * sign, Math.sin(car.heading) * sign];
    const rx = player.x - car.x;
    const rz = player.z - car.z;
    const ahead = rx * dx + rz * dz;
    return ahead > 0 && ahead < car.length / 2 + CAR.front + 1.5 + car.v * 1.2 && Math.abs(rz * dx - rx * dz) < 2.9;
  }

  update(dt, player) {
    for (const car of [...this.cars]) {
      car.prev = { x: car.x, y: 0, z: car.z, heading: car.heading, pitch: 0 };
      if (car.crashed) { car.v = 0; continue; }
      const goal = car === this.leaving ? this.leave(car, dt, player) : this.blocked(car, player) ? 0 : 4.2;
      car.braking = goal < car.v;
      car.v = goal < car.v ? Math.max(goal, car.v - 4 * dt) : Math.min(goal, car.v + 1.3 * dt);
      car.d += car.v * dt;
      if (car === this.passer && car.d > 216) car.d = 0;
      this.place(car);
      if (car === this.passer && car.d === 0) Object.assign(car.prev, { x: car.x, z: car.z });
      if (car === this.leaving && -car.z > 58) this.cars = this.cars.filter((c) => c !== car);
    }
  }

  /** The speed the leaving car wants. */
  leave(car, dt, player) {
    if (car.phase === 'parked') return 0;
    if (car.phase === 'backing') {
      if (car.d >= OUT - 0.05) { Object.assign(car, { phase: 'away', wait: 1, v: 0 }); return 0; }
      return this.blocked(car, player, -1) ? 0 : Math.min(1.4, 0.3 + (OUT - car.d));
    }
    if (car.wait > 0) { car.wait -= dt; return 0; }
    car.signal = car.d > EXIT_BAR - 14 && car.d < EXIT_BAR + 12 ? 'left' : null;
    if (!car.stopped && car.d > EXIT_BAR - 0.2) { Object.assign(car, { stopped: true, wait: 1.2 }); return 0; }
    if (this.blocked(car, player)) return 0;
    return car.stopped ? 3.6 : Math.min(3.6, 0.4 + Math.sqrt(Math.max(0, 3 * (EXIT_BAR - car.d))));
  }
}

// ---------------------------------------------------------------- the drills

export const DRILLS = ['Bumper stop', 'Cones and corners', 'Stall parking', 'Parallel parking'];
const HOLD = 0.8; // s at rest to finish a stop or a parking job
const STOPPED = 0.15; // m/s
const SIGNAL_BY = 5; // m before the bar that the blinker must be on
const TIP_AT = 13; // m before it that the coach speaks up
const BUMPER = 2 * FOOT;

export const inches = (m) => { const total = Math.round(m / FOOT * 12); return total >= 12 ? `${Math.floor(total / 12)} ft ${total % 12} in` : `${total} in`; };

const STEPS = [
  { id: 'line', drill: 0, pose: [-74, LINE.n, 1, 0], area: [-80, -18, -46, -34], target: [LINE.bar, LINE.n] },
  { id: 'slalom', drill: 1, pose: [-20, SLALOM.n, 1, 0], area: [-30, 64, -48, -32], target: [SLALOM.end, SLALOM.n] },
  { id: 'corner', bar: 1, drill: 1, pose: [52, -40, 1, 0], area: [40, 76, -48, -32] },
  { id: 'corner', bar: 2, drill: 1, pose: [E + LANE, -28, 0, 1], area: [62, 76, -46, 18] },
  { id: 'corner', bar: 3, drill: 1, pose: [60, N + LANE, -1, 0], area: [8, 76, 2, 21] },
  { id: 'corner', bar: 4, drill: 1, pose: [M - LANE, 6, 0, -1], area: [6, 26, -18, 18] },
  { id: 'forward', drill: 2, pose: [24, S - LANE, 1, 0], area: [8, 66, -22, -4], target: [DRILL_X, -8] },
  { id: 'reverse', drill: 2, pose: [DRILL_X, -7.4, 0, 1], area: [30, 66, -24, -4], target: [DRILL_X, -20.6] },
  { id: 'corner', bar: 5, drill: 3, pose: [DRILL_X, -20.6, 0, 1], area: [36, 74, -24, -4] },
  { id: 'bay', drill: 3, pose: [E - LANE, -12, 0, -1], area: [60, 76, -48, -4], target: [(BAY.x0 + BAY.x1) / 2, (BAY.n0 + BAY.n1) / 2] },
];
const COURSE = { names: DRILLS, steps: aimed(STEPS, BARS), bars: BARS };

/** Stop bars are where their steps lead. */
export function aimed(steps, bars) {
  for (const step of steps) {
    if (!step.bar) continue;
    const { dir, at, mid } = bars[step.bar];
    step.target = dir[0] ? [dir[0] * at, mid] : [mid, dir[1] * at];
  }
  return steps;
}

/** Works through a course one step at a time. Each kind of step is a method, named by its id. */
export class Drills {
  /** course: { names, steps, bars }; a step's drill is its place in names. */
  constructor(course = COURSE) { Object.assign(this, course); this.reset(); }

  reset() {
    this.index = 0;
    this.results = this.names.map((name) => ({ name, note: 'Not reached', state: null }));
    const [x, n, dx, dn] = this.steps[0].pose;
    this.pos = { x, n, dx, dn };
    this.stops = { made: 0, asked: 0 };
    this.cones = { right: 0, seen: 0 };
    this.missed = false; // the last drill may be tried again until the next one is under way
    this.begin(0);
  }

  get step() { return this.steps[this.index] ?? null; }
  get done() { return this.index >= this.steps.length; }
  /** The drill being driven, for the scorecard. */
  get drill() { return (this.step ?? this.steps.at(-1)).drill; }

  begin(index) {
    this.index = index;
    this.still = 0;
    this.inside = false;
    this.engaged = false;
    this.strayed = false;
    this.stopping = { slowest: Infinity, stopped: false, signal: null, ahead: false };
    if (this.step?.id === 'slalom') this.cones = { right: 0, seen: 0, side: 0 };
    if (this.step?.bar === 1) this.stops = { made: 0, asked: 0 };
    if (this.step?.id === 'bay') this.tries = 1;
  }

  finish(note, state = 'Done') {
    Object.assign(this.results[this.step.drill], { note, state });
  }

  next() { this.begin(this.index + 1); }

  /** Where R puts the car: the start of this step, or of the drill that just went wrong. */
  retry() {
    if (this.missed) { this.missed = false; this.begin(0); } else this.begin(this.index);
    const [x, n, dx, dn] = this.step.pose;
    return { x, z: -n, dx, dz: -dn };
  }

  /** m from the front bumper to a stop bar, and how far off the middle of the lane. */
  toBar({ dir, at, mid }, { x, n } = this.pos) {
    return { gap: at - (x * dir[0] + n * dir[1]) - CAR.front, off: Math.abs((dir[0] ? n : x) - mid), facing: this.pos.dx * dir[0] + this.pos.dn * dir[1] };
  }

  /** player: { x, z, dx, dz, speed, signal }. Returns what happened: { events, tip, met }. */
  update(dt, { x, z, dx, dz, speed, signal = null }) {
    const out = { events: [], tip: null, met: null };
    if (this.done) return out;
    this.pos = { x, n: -z, dx, dn: -dz };
    this.still = Math.abs(speed) < STOPPED ? this.still + dt : 0;
    this.lost = !within(this.step.area, x, -z);
    this[this.step.id](out, speed, signal);
    return out;
  }

  line(out) {
    if (this.lost) return;
    const gap = LINE.bar - this.pos.x - CAR.front;
    if (!this.strayed && Math.abs(this.pos.n - LINE.n) > 1) {
      this.strayed = true;
      out.events.push({ kind: 'line', message: 'Wandered off the painted line' });
    }
    this.inside = gap >= 0 && gap <= BUMPER;
    if (gap < -0.02) {
      out.events.push({ kind: 'bar', message: 'Crossed the stop bar' });
      this.finish('Crossed the stop bar', 'Missed');
      this.missed = true;
      this.next();
    } else if (this.inside && this.still > HOLD) {
      this.finish(`Stopped ${inches(gap)} from the bar`);
      this.next();
    }
  }

  slalom(out) {
    const { cones, pos } = this;
    const at = SLALOM.xs[cones.seen];
    if (at !== undefined && pos.x > at) {
      const off = pos.n - SLALOM.n;
      const side = Math.sign(off);
      const right = Math.abs(off) < 6 && side !== cones.side;
      cones.seen++;
      cones.side = side;
      this.missed = false;
      if (right) cones.right++;
      else out.events.push({ kind: 'cone', message: 'Missed a turn in the cone slalom' });
    }
    if (pos.x < SLALOM.end) return;
    this.next();
  }

  /** A stop bar at the end of an aisle: blinker on early, full stop, then turn. */
  corner(out, speed, signal) {
    const bar = this.bars[this.step.bar];
    const signalBy = bar.signalBy ?? SIGNAL_BY;
    const { gap, off, facing } = this.toBar(bar);
    const c = this.stopping;
    if (off > bar.half + 1.2 || facing < 0.6) return;
    const id = `corner:${this.step.bar}`;
    if (gap > signalBy) c.signal = signal === bar.turn ? 'early' : null;
    else if (gap > -0.4 && signal === bar.turn) c.signal ??= 'late';
    if (gap > signalBy && gap < signalBy + TIP_AT - SIGNAL_BY + (bar.tipAt ?? 0)) {
      if (c.signal) out.met = id;
      else out.tip = { id, tip: { text: `Signal ${bar.turn} before the ${bar.stop === false ? 'turn' : 'stop'}`, keys: [bar.turn === 'left' ? 'Q' : 'E'], tone: 'do', seconds: 4, strict: true } };
    }
    if (gap > 6) return;
    if (gap > -0.4) {
      c.ahead = true;
      c.slowest = Math.min(c.slowest, Math.abs(speed));
      if (this.still > 0) c.stopped = true;
      return;
    }
    if (!c.ahead) return;
    if (bar.stop !== false) {
      this.stops.asked++;
      if (c.stopped) this.stops.made++;
      out.stop = c.stopped;
      if (!c.stopped) out.events.push(c.slowest > 2.2 ? { kind: 'ranStop', message: 'Drove through a stop bar' } : { kind: 'stop', message: 'Rolled through a stop bar' });
    }
    out.turn = c.signal === 'early';
    if (!c.signal) out.events.push({ kind: 'signal', message: `Turned ${bar.turn} without signaling` });
    else if (c.signal === 'late') out.events.push({ kind: 'signal', message: 'Signaled too late' });
    this.passed(this.step.bar);
    this.next();
  }

  /** The bar with this number is behind the car. */
  passed(bar) {
    if (bar === 4) this.finish(`${this.cones.right} of ${SLALOM.xs.length} cones rounded, ${this.stops.made} of 4 full stops`);
  }

  /** Corners of the car, as [x, n]. */
  body(front = CAR.front, side = CAR.half) {
    const { x, n, dx, dn } = this.pos;
    return [[front, side], [front, -side], [-front, side], [-front, -side]].map(([f, r]) => [x + dx * f + dn * r, n + dn * f - dx * r]);
  }

  /** In a stall, between its lines. Bumpers may hang over the ends a little, a long pickup's a little more. */
  parked(stall) {
    const over = 0.25 + longer() / 4;
    this.inside = Math.abs(this.pos.dn) > 0.98 && this.body().every(([x, n]) => has({ x0: stall.x0 + 0.02, x1: stall.x1 - 0.02, n0: stall.n0 - over, n1: stall.n1 + over }, x, n));
    return this.inside && this.still > HOLD;
  }

  forward() {
    if (this.pos.dn > 0 && this.parked(STALLS.forward)) {
      this.finish('Parked forward only', 'Missed');
      this.next();
    }
  }

  reverse() {
    if (this.pos.dn > 0 && this.parked(STALLS.reverse)) {
      this.finish('Parked forward, then backed into the stall behind');
      this.next();
    }
  }

  bay() {
    const wide = { x0: BAY.x0 - 0.25, x1: BAY.x1 + 0.05 + wider(), n0: BAY.n0, n1: BAY.n1 };
    const body = this.body();
    this.inside = Math.abs(this.pos.dn) > 0.985 && body.every(([x, n]) => has(wide, x, n));
    if (body.some(([x, n]) => has(wide, x, n))) this.engaged = true;
    else if (this.engaged) { this.engaged = false; this.tries++; }
    if (this.inside && this.still > HOLD) {
      this.finish(`Parked on try ${this.tries}`);
      this.next();
    }
  }

  /** Is the car working on a parking space, so the outside view should rise? */
  get overhead() {
    const { step, pos } = this;
    if (!step) return true;
    return step.id === 'reverse' || (step.id === 'forward' && pos.x > DRILL_X - 14) || (step.id === 'bay' && pos.n < -18) || (step.id === 'line' && pos.x > LINE.bar - 12);
  }

  /** What the examiner says. dx, dn: where the car is drawn, relative to its last position. */
  instruction(dx = 0, dn = 0) {
    const { step } = this;
    const at = { x: this.pos.x + dx, n: this.pos.n + dn };
    if (!step) return { move: 'park', text: 'All drills finished', feet: null };
    if (this.lost) return { move: 'back', text: 'Off the course. Press R to go back', feet: null };
    const feet = (m) => Math.max(0, m) / FOOT;
    switch (step.id) {
      case 'line': return { move: 'straight', text: 'Follow the line and stop at the bar', feet: feet(LINE.bar - at.x - CAR.front) };
      case 'slalom': return { move: 'straight', text: 'Weave left and right through the cones', feet: feet(SLALOM.end - at.x) };
      case 'corner': {
        const bar = this.bars[step.bar];
        return { move: bar.turn, text: bar.stop === false ? `Turn ${bar.turn}` : `Stop at the bar, then turn ${bar.turn}`, feet: feet(this.toBar(bar, at).gap) };
      }
      case 'forward': return { move: 'park', text: 'Pull into the blue stall on the left', feet: at.x < DRILL_X - 6 ? feet(DRILL_X - at.x) : null };
      case 'reverse': return { move: 'reverse', text: 'Back straight into the stall behind you', feet: null };
      default: return { move: 'park', text: 'Parallel park between the cones', feet: null };
    }
  }

  /** A hint for the banner, or null. */
  hint() {
    const { step, pos } = this;
    if (!step || this.lost) return null;
    if (this.missed) return 'Over the bar. Drive on, or press R to try again';
    switch (step.id) {
      case 'line': {
        const gap = LINE.bar - pos.x - CAR.front;
        if (this.inside) return 'At the bar. Stop and hold';
        if (this.still > 0.5 && gap < 12) return `Creep forward. Stop within 2 feet of the bar`;
        return gap < 14 ? 'Ease off and stop within 2 feet of the bar' : null;
      }
      case 'forward': return this.inside ? 'In the stall. Stop and hold' : pos.x > DRILL_X - 14 ? 'Stay right, then turn left into the blue stall' : null;
      case 'reverse': return this.inside ? 'In the stall. Stop and hold' : 'Look over your shoulder, then back up slowly';
      case 'bay':
        if (this.inside) return 'In the bay. Stop and hold';
        if (this.engaged) return 'Steer in, then straighten as the front clears';
        if (pos.n > -34) return 'Drive past the bay to the mark beside the front cones';
        return 'Look back, then back up and steer right into the bay';
      default: return null;
    }
  }
}

// ---------------------------------------------------------------- people, cones and etiquette

const WALKERS = [
  // path: where they walk; bar: they set off as the student nears that stop bar; behind: once the student is in a stall
  { path: [[67.4, -3], [76.8, -3]], bar: 2, cart: true },
  { path: [[CROSSING, 7.2], [CROSSING, 16.8]], bar: 3 },
  { path: [[65.6, -9.9], [62, -12.2], [24, -12.2], [18.8, -9.8]], behind: true, cart: true },
];
const STROLLERS = [[-60, 4, 31.5], [-20, 50, 32.6], [58, 0, 31.9], [-5, -64, 32.9]]; // along the stores
const NEAR = [15, 21]; // m away when a walker steps out: always room to stop
const YIELD_WARN = 9; // m ahead, plus more at speed
const CALM = 1.5; // s after a hazard in which hard braking is still fair

/** Would another step or so take this person into a car? A cart needs more room. */
function inside(ped, c, dx, dz, length, width) {
  const reach = ped.cart ? 1.6 : 0.8;
  const rx = ped.x + ped.ux * reach - c.x;
  const rz = ped.z + ped.uz * reach - c.z;
  return Math.abs(rx * dx + rz * dz) < length / 2 + 0.4 && Math.abs(rz * dx - rx * dz) < width / 2 + 0.4;
}
const HELD = 1.5; // s: whoever the student's car stands in front of lets it go first after that

export class LotHazards {
  constructor(net, traffic, rng = Math.random, drills = new Drills()) {
    this.net = net;
    this.traffic = traffic;
    this.rng = rng;
    this.easy = true; // keys press the pedals gently
    this.tolerance = 5; // mph over the limit before the speed shows red
    this.failedYield = { kind: 'lotyield', message: 'Failed to yield in parking lot' };
    this.warnAhead = 1.2; // s of driving, on top of YIELD_WARN
    this.weather = { cloud: 0, rain: 0, wet: 0, raining: false };
    this.grip = 1;
    this.vans = [];
    this.drills = drills;
    this.reset();
  }

  reset() {
    this.drills.reset();
    this.time = 0;
    this.warned = null; // 'ped' | 'car' to wait for
    this.lastHazard = -Infinity;
    this.met = new Map(); // people and cars the student has had to wait for -> 'waiting' | 'charged'
    this.curbed = false;
    this.cut = { run: 0, charged: false, clear: 0 };
    this.result = { events: [] };
    this.populate();
  }

  /** Everyone on foot, and the cones. */
  populate() {
    this.peds = [
      ...WALKERS.map((w, i) => this.person(`walker-${i}`, w.path, { ...w, state: 'wait' })),
      ...STROLLERS.map(([a, b, n], i) => this.person(`stroller-${i}`, [[a, n], [b, n]], { state: 'walk', stroll: true, cart: i === 1 })),
    ];
    const corners = ({ x0, x1, n0, n1 }) => [[x0, n0], [x1, n0], [x0, n1], [x1, n1]];
    const spots = [
      ...SLALOM.xs.map((x) => [x, SLALOM.n]),
      // The two cars the bay lies between are boxes of cones.
      ...corners({ x0: BAY.x0 + 0.3, x1: BAY.x1 - 0.2, n0: BAY.n0 - 4.5, n1: BAY.n0 - 0.35 }), ...corners({ x0: BAY.x0 + 0.3, x1: BAY.x1 - 0.2, n0: BAY.n1 + 0.35, n1: BAY.n1 + 4.9 }),
    ];
    this.cones = this.standCones(spots);
  }

  standCones(spots) {
    return spots.map(([x, n]) => ({ x, y: 0, z: -n, home: [x, -n], tilt: 0, hit: false, vx: 0, vy: 0, vz: 0 }));
  }

  person(id, path, extra) {
    const [from, to] = path;
    const ped = { id, what: 'a pedestrian', length: 0.5, width: 0.5, path, from, to, x: from[0], z: -from[1], v: 0, pace: 1.3 + this.rng() * 0.2, look: this.rng(), ...extra };
    this.face(ped);
    ped.prev = { x: ped.x, y: ped.y, z: ped.z };
    return ped;
  }

  face(ped) {
    const [dx, dz] = [ped.to[0] - ped.from[0], ped.from[1] - ped.to[1]];
    const l = Math.hypot(dx, dz);
    Object.assign(ped, { ux: dx / l, uz: dz / l, heading: Math.atan2(dz, dx) });
    ped.y = this.net.height(ped.x, ped.z);
  }

  get movers() { return this.peds; }
  get done() { return this.drills.done; }
  get overhead() { return this.drills.overhead; }
  /** True while, or just after, someone is in the way: hard braking is the right thing to do. */
  get firm() { return this.time - this.lastHazard < CALM; }
  strike(id) { const ped = this.peds.find((p) => p.id === id); if (ped) ped.struck = true; }
  noise() { return {}; }

  /** How far the course has been driven, to come back to it after going back to a mistake. */
  keep() { return { drills: { ...this.drills } }; }

  /** After reset(). Returns where the car goes: the start of the step under way. */
  restore({ drills }) {
    Object.assign(this.drills, drills, { missed: false }); // not from the first drill again
    return this.drills.done ? null : this.retry();
  }

  /** The step where a mistake was made has just been driven again, without it: a drill that was missed counts as done. */
  mend({ drills }, { shot }) {
    const { drill } = this.drills.steps[shot.step] ?? {};
    if (drills.results[drill]?.state === 'Missed' && this.drills.results[drill].state === 'Done') drills.results[drill] = { ...this.drills.results[drill] };
  }

  /** For practice: start at one step of the course. */
  rehearse(step) {
    this.drills.begin(step);
    return this.retry();
  }

  /** Put the course back in order for another go. */
  retry() {
    const pose = this.drills.retry();
    for (const c of this.cones) Object.assign(c, { x: c.home[0], z: c.home[1], y: 0, tilt: 0, hit: false });
    for (const p of this.peds) if (p.stroll !== true && p.state !== 'gone') {
      Object.assign(p, { from: p.path[0], to: p.path[1], x: p.path[0][0], z: -p.path[0][1], state: 'wait', v: 0 });
      this.face(p);
    }
    this.met.clear();
    this.curbed = false;
    return pose;
  }

  update(dt, player) {
    this.time += dt;
    const out = this.drills.update(dt, player);
    for (const ped of this.peds) this.walk(ped, dt, player);
    this.sendCar(player);
    this.checkYield(player, out);
    for (let i = pushCones(this.cones, dt, player, this.net.height, this.rng); i > 0; i--) out.events.push({ kind: 'cone', message: 'Hit a cone' });
    this.checkCurb(player, out);
    this.checkCut(dt, player, out);
    this.result = out;
  }

  /** What the examiner needs to know this step. */
  report() { return { lot: { ...this.result, firm: this.firm, drill: this.drills.drill } }; }

  // -------------------------------------------------------------- people

  walk(ped, dt, player) {
    ped.prev = { x: ped.x, y: ped.y, z: ped.z };
    ped.v = 0;
    ped.watch = Math.hypot(player.x - ped.x, player.z - ped.z) < 24 ? player : null;
    if (ped.struck || ped.state === 'gone') return;
    if (ped.state === 'wait') {
      if (!this.setsOff(ped, player)) return;
      ped.state = 'walk';
    }
    ped.held = this.standing(ped, player) ? (ped.held ?? 0) + dt : 0;
    if (ped.held || this.blocked(ped)) return;
    ped.v = ped.pace;
    ped.x += ped.ux * ped.pace * dt;
    ped.z += ped.uz * ped.pace * dt;
    ped.y = this.net.height(ped.x, ped.z);
    if ((ped.to[0] - ped.x) * ped.ux + (-ped.to[1] - ped.z) * ped.uz > 0) return;
    const next = ped.stroll ? ped.from : ped.path[ped.path.indexOf(ped.to) + 1];
    if (!next) { ped.state = 'gone'; return; }
    [ped.from, ped.to] = [ped.to, next];
    this.face(ped);
  }

  setsOff(ped, { x, z, dz, speed }) {
    const { step } = this.drills;
    if (ped.behind) return step?.id === 'reverse' || (step?.id === 'forward' && x > DRILL_X - 5 && dz < -0.6);
    if (step?.bar !== ped.bar) return false;
    const far = Math.hypot((ped.from[0] + ped.to[0]) / 2 - x, -(ped.from[1] + ped.to[1]) / 2 - z);
    const room = Math.max(NEAR[0], 5 + speed * 2.2); // to stop
    return far < Math.max(ped.far ?? NEAR[1], room + 5) && far > room;
  }

  /** Is the student's own car where they are about to walk? */
  standing(ped, player) { return inside(ped, player, player.dx, player.dz, CAR.length, CAR.width); }

  /** Stop rather than walk into the side of a car. */
  blocked(ped) {
    return this.traffic.cars.some((c) => inside(ped, c, Math.cos(c.heading), Math.sin(c.heading), c.length, c.width));
  }

  /** A parked car backs out as the student turns into the aisle. */
  sendCar({ x, speed }) {
    const car = this.traffic.leaving;
    if (car?.phase === 'parked' && this.drills.step?.id === 'forward' && x > 14 && x < 27 && speed > 0.5) car.phase = 'backing';
  }

  // -------------------------------------------------------------- etiquette

  /** Whoever walks or backs into the student's path goes first. */
  checkYield({ x, z, dx, dz, speed }, out) {
    this.warned = null;
    const way = speed < 0 ? -1 : 1;
    const v = Math.abs(speed);
    const { backing } = this.traffic;
    const others = this.peds.filter((p) => p.state === 'walk' && !p.stroll && !p.struck && !(p.held > HELD)).map((p) => ({ p, half: 0.3, side: p.cart ? 1.5 : 1.2 }));
    if (backing) others.push({ p: backing, half: 1.9, side: 2.4 });
    const present = new Set();
    for (const { p, half, side } of others) {
      const rx = p.x - x;
      const rz = p.z - z;
      let ahead = (rx * dx + rz * dz) * way;
      // About to back out: anyone behind counts before the car moves.
      if (p.behind && v < 0.3) ahead = Math.abs(rx * dx + rz * dz);
      const lat = Math.abs(rz * dx - rx * dz);
      const gap = ahead - CAR.front - half;
      const before = Math.hypot(rx - (p.ux ?? 0) * 0.5, rz - (p.uz ?? 0) * 0.5);
      const coming = p === backing || Math.hypot(rx, rz) < before || lat < side;
      if (gap < -1 || gap > YIELD_WARN + v * this.warnAhead || lat > side + 3.4 || !coming) continue;
      present.add(p.id);
      this.warned = p === backing ? 'car' : 'ped';
      this.lastHazard = this.time;
      if (!this.met.has(p.id)) this.met.set(p.id, 'waiting');
      if (v > 1 && lat < side && gap < 0.4 + v * 0.5 && this.met.get(p.id) !== 'charged') {
        this.met.set(p.id, 'charged');
        out.events.push({ ...this.failedYield });
        out.yielded = false;
      }
    }
    for (const [id, state] of this.met) {
      if (present.has(id) || state !== 'waiting') continue;
      this.met.set(id, 'over');
      out.yielded = true;
    }
  }

  checkCurb({ speed }, out) {
    const up = this.drills.body(CAR.wheelbase / 2, CAR.track / 2 + 0.08).some(([x, n]) => this.net.raised(x, n));
    if (up && !this.curbed) out.events.push({ kind: 'lotcurb', hard: Math.abs(speed) * 2.236936 >= 5, message: 'Touched a curb' });
    this.curbed = up;
  }

  /** Driving across painted stalls instead of along the aisles. */
  checkCut(dt, { x, z, dx, speed }, out) {
    const { cut } = this;
    const row = ROWS.some((r) => has({ x0: r.x0, x1: r.x1, n0: r.n0 + 0.8, n1: r.n1 - 0.8 }, x, -z));
    const drilling = this.drills.drill >= 2 && x > DRILL_X - 6 && x < DRILL_X + 8;
    if (!row || drilling) {
      cut.clear += dt;
      if (cut.clear > 1) Object.assign(cut, { run: 0, charged: false });
      return;
    }
    cut.clear = 0;
    if (Math.abs(dx) > 0.5) cut.run += Math.abs(speed) * dt;
    if (cut.run < STALL.width || cut.charged) return;
    cut.charged = true;
    out.events.push({ kind: 'cut', message: 'Cut across parking stalls' });
  }

  advice() {
    if (this.warned === 'ped') return { kind: 'stop', text: this.drills.step?.id === 'reverse' ? 'Someone is behind you. Wait' : 'Pedestrian crossing. Stop and wait' };
    if (this.warned === 'car') return { kind: 'stop', text: 'Car backing out. Stop and wait' };
    if (this.cut.run > 0.8) return { kind: 'warn', text: 'Drive along the aisles, not across the stalls' };
    const text = this.drills.hint();
    return text && { kind: 'warn', text };
  }
}

/** The part of Trip that the game asks for, answered by the drills. */
export class LotTrip {
  constructor(hazards, scenario) {
    hazards.start?.(scenario);
    this.hazards = hazards;
    this.scenario = scenario;
    this.road = { id: null };
    this.s = 0;
    const [x, n, dx, dn] = hazards.drills.steps[0].pose;
    this.startPose = { x, z: -n, dx, dz: -dn };
  }

  get finished() { return this.hazards.done; }
  /** Rows for the scorecard: { name, note, state }. */
  get results() { return this.hazards.results ?? this.hazards.drills.results; }
  get instruction() { return this.instructionAt(0, 0); }
  instructionAt(dx, dz) { return this.hazards.drills.instruction(dx, -dz); }
  update() {}
  plan() { return null; }
  resetPose() { return this.hazards.retry(); }
}
