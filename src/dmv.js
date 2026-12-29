// The DMV road test: a short loop of streets, its people and cars, and the three graded maneuvers.
// No rendering, no grading. Positions are x (metres east) and n (metres north), as in lot.js.
import { CAR, longer, vehicleOf, wider } from './garage.js';
import { aimed, CURB, Drills, FOOT, has, inches, KINDS, LotHazards, LotNetwork, LotTraffic, parkedSolid, within } from './lot.js';
import { PreDrive } from './predrive.js';

export const WIDE = 6.2; // Commerce St, middle to curb: a lane and a parking strip
export const NARROW = 4.8; // the residential streets
export const LANES = { wide: 1.85, narrow: 2.3 }; // middle of the street to the middle of a lane
export const STREETS = { commerce: 0, maple: 110, oak: 130 };
const { maple: MAPLE, oak: OAK } = STREETS;
const CORNER = 3; // m, radius of the curbs at an intersection

/** Everything between the streets: [x0, x1, n0, n1]. round: which corners meet an intersection. */
export const BLOCKS = [
  { at: [-400, OAK - NARROW, -300, -WIDE], round: ['ne'] }, { at: [OAK + NARROW, 500, -300, -WIDE], round: ['nw'] },
  { at: [-400, OAK - NARROW, WIDE, MAPLE - NARROW], round: ['se', 'ne'] }, { at: [OAK + NARROW, 500, WIDE, MAPLE - NARROW], round: ['sw', 'nw'] },
  { at: [-400, 500, MAPLE + NARROW, 400], round: [] },
  // Where the streets end
  { at: [-400, -85, -WIDE, WIDE], round: [] }, { at: [215, 500, -WIDE, WIDE], round: [] },
  { at: [-400, -45, MAPLE - NARROW, MAPLE + NARROW], round: [] }, { at: [215, 500, MAPLE - NARROW, MAPLE + NARROW], round: [] },
  { at: [OAK - NARROW, OAK + NARROW, -300, -75], round: [] },
];
export const RADIUS = CORNER;

const cornerOf = ([x0, x1, n0, n1], where) => [where[1] === 'e' ? x1 - CORNER : x0 + CORNER, where[0] === 'n' ? n1 - CORNER : n0 + CORNER];

export const BARS = {
  1: { dir: [1, 0], at: 118, mid: -LANES.wide, half: 1.9, turn: 'left', signalBy: 15, tipAt: 25 },
  2: { dir: [0, 1], at: 98.5, mid: OAK + LANES.narrow, half: 2.3, turn: 'left', signalBy: 15, tipAt: 25 },
  3: { dir: [1, 0], at: 118, mid: MAPLE - LANES.narrow, half: 2.3, turn: 'right', signalBy: 15, tipAt: 25 },
  4: { dir: [0, -1], at: -12.8, mid: OAK - LANES.narrow, half: 2.3, turn: 'right', signalBy: 15, tipAt: 25 },
};
/** Crosswalks: across the street at x or n. */
export const WALKS = { market: 15, commerce: 120.4, oakSouth: 10.6, oakNorth: 100.7 };

export const REVERSE = { x0: 84, x1: 92, length: 50 * FOOT }; // where to stop, then how far to back up
export const TURN = { x0: 24, x1: 50 };
export const PULL = { x0: 74, x1: 92 };
export const BAY = { x0: 46, x1: 54.6, n0: 3.7, n1: WIDE };
const BAY_END = BAY.x0;
const NEIGHBOUR = 'toyota-corolla';
const beyond = 0.4 + vehicleOf(NEIGHBOUR).front; // m from the end of the space to the middle of the car there
const CLOSE = 12.5 * FOOT / 12; // 12 inches, and half an inch for the examiner's tape

const PARKED = [ // along Commerce St: x, side, kind, color
  [BAY_END - beyond, 1, NEIGHBOUR, '#1f3c6b'], [BAY.x1 + beyond, 1, NEIGHBOUR, '#971d22'],
  [30, 1, 'toyota-rav4', '#b9bdc1'], [-14, 1, 'ford-f150', '#454b51'], [-38, 1, 'honda-civic', '#f2f2ee'],
  [34, -1, 'chevrolet-equinox', '#1b1e22'], [47, -1, 'honda-accord', '#b9bdc1'], [70, -1, 'ram-1500', '#971d22'], [92, -1, 'toyota-camry', '#454b51'],
];
const HOUSES = [
  ...[-28, -4, 20, 44, 68, 92, 116, 144, 170].map((x) => ({ x, n: MAPLE + 17, face: 'S' })),
  ...[-22, 4, 30, 56, 82].map((x) => ({ x, n: MAPLE - 17, face: 'N' })),
  ...[36, 60].flatMap((n) => [{ x: OAK - 17, n, face: 'E' }, { x: OAK + 17, n, face: 'W' }]), { x: OAK + 17, n: 84, face: 'W' },
];
/** Shops along Commerce St: [name, x0, x1, side, color]. */
export const SHOPS = [
  ['COFFEE', -40, -22, 1, '#6b4a2f'], ['HARDWARE', -22, 4, 1, '#b5642a'], ['BAKERY', 22, 40, 1, '#a02c5c'], ['PHARMACY', 40, 64, 1, '#2f6b4a'], ['BOOKS', 64, 82, 1, '#2c4a72'], ['DINER', 82, 108, 1, '#8c2f28'],
  ['DMV OFFICE', -72, -22, -1, '#0e4d8f'], ['FLORIST', 24, 44, -1, '#7a4c8a'], ['BARBER', 44, 60, -1, '#2c4a72'], ['FIRST BANK', 60, 86, -1, '#3f5a4a'], ['PIZZA', 86, 108, -1, '#a02c2c'],
];
export const SHOP = { from: 10.5, deep: 14 }; // m from the middle of the street to the shop fronts

export class DmvNetwork extends LotNetwork {
  constructor() {
    super();
    Object.assign(this, { region: 'DMV road test', corrals: [], poles: [], houses: HOUSES, parked: [] });
    this.curbside = PARKED.map(([x, side, kind, color]) => ({ x, n: side * (WIDE - 0.2) - side * vehicleOf(kind).half, side, kind, color }));
    this.fit();
  }

  /** Make the parking space the right length for the student's vehicle; the car in front makes room. */
  fit() {
    if (!this.curbside) return; // still being built
    BAY.x0 = BAY_END - longer();
    this.curbside[0].x = BAY.x0 - beyond;
    STEPS.find((s) => s.id === 'parallel').target = [(BAY.x0 + BAY.x1) / 2, (BAY.n0 + BAY.n1) / 2];
  }

  raised(x, n) {
    return BLOCKS.some(({ at, round }) => within(at, x, n) && !round.some((where) => {
      const [cx, cn] = cornerOf(at, where);
      const [ox, on] = [(x - cx) * (where[1] === 'e' ? 1 : -1), (n - cn) * (where[0] === 'n' ? 1 : -1)];
      return ox > 0 && on > 0 && Math.hypot(ox, on) > CORNER;
    }));
  }

  /** Which street the car is on, and how far right of its middle line. */
  locate(x, z, fwd) {
    const n = -z;
    const place = { type: 'lot', limit: 25, zone: 'dmv', road: 'dmv' };
    const near = Math.abs(x - OAK) < 15 && (Math.abs(n) < 17 || Math.abs(n - MAPLE) < 15);
    if (near || !fwd) return place;
    const along = (dir, lateral, road) => (Math.abs(dir) < 0.8 ? place : { ...place, road, lateral, curb: true, roadway: { left: 0, right: Infinity, line: 'yellow' } });
    if (Math.abs(n) < WIDE) return along(fwd.x, -n * Math.sign(fwd.x), 'commerce');
    if (Math.abs(n - MAPLE) < NARROW) return along(fwd.x, (MAPLE - n) * Math.sign(fwd.x), 'maple');
    if (Math.abs(x - OAK) < NARROW) return along(fwd.z, (x - OAK) * -Math.sign(fwd.z), 'oak');
    return place;
  }

  solids() {
    return [
      ...this.curbside.map(parkedSolid),
      ...HOUSES.map((h) => ({ x: h.x, z: -h.n, hx: 'NS'.includes(h.face) ? 6.5 : 4.5, hz: 'NS'.includes(h.face) ? 4.5 : 6.5, height: 5, what: 'a house' })),
      ...SHOPS.map(([, x0, x1, side]) => ({ x: (x0 + x1) / 2, z: -side * (SHOP.from + SHOP.deep / 2), hx: (x1 - x0) / 2, hz: SHOP.deep / 2, height: 6, what: 'a building' })),
    ];
  }
}

const SCENARIO = { state: 'GA', level: 'dmv' };
export const dmvScenario = () => ({ ...SCENARIO, id: 'DMV', name: 'DMV road test', blurb: 'Safety check, stops and yields, then reverse, three-point turn and parking', finished: 'the road test', miles: 0.4 });
export const checkScenario = () => ({ ...SCENARIO, id: 'CHECK', name: 'Safety check practice', blurb: 'Just the examiner\'s cabin checklist, without the drive', finished: 'the safety check', only: 'check', miles: 0 });

// ---------------------------------------------------------------- cross traffic

/**
 * Cars that cross the student's way. from, to: ends of a straight run; bar: the stop bar where they
 * matter; near: how close (m) the student is when they set off; clear: how far along the run they
 * must be before the student may go. Without a bar they only pass by.
 */
const YIELD_AT = 25; // m before the bar where the student hears of the other car
const CROSSERS = [
  { id: 11, kind: 'sedan', paint: '#971d22', from: [OAK - LANES.narrow, 12.8 + 2.3], to: [OAK - LANES.narrow, -70], v: 7, bar: 1, near: 12, clear: 23 },
  { id: 12, kind: 'suv', paint: '#f2f2ee', from: [118 - 2.6, MAPLE - LANES.narrow], to: [208, MAPLE - LANES.narrow], v: 9, bar: 2, near: 12, clear: 22.6 },
  { id: 13, kind: 'suv', paint: '#454b51', from: [108, LANES.wide], to: [-82, LANES.wide], v: 9, bar: 1, near: 150 },
  { id: 14, kind: 'sedan', paint: '#b9bdc1', from: [-80, -LANES.wide], to: [208, -LANES.wide], v: 9, step: 'pullover' },
];

export class DmvTraffic extends LotTraffic {
  populate() {
    this.cars = [];
    this.leaving = this.passer = null;
    for (const { kind, paint, ...run } of CROSSERS) this.add(run.id, KINDS[kind], paint, { ...run, d: 0, phase: run.step ? 'away' : 'wait' });
    // Those for later stay out of sight until their turn.
    this.later = this.cars.filter((c) => c.phase === 'away');
    this.cars = this.cars.filter((c) => c.phase !== 'away');
  }

  place(car) {
    const [dx, dn] = [car.to[0] - car.from[0], car.to[1] - car.from[1]];
    car.run = Math.hypot(dx, dn);
    const h = [dx / car.run, dn / car.run];
    Object.assign(car, { x: car.from[0] + h[0] * car.d, y: 0, z: -(car.from[1] + h[1] * car.d), heading: Math.atan2(-h[1], h[0]) });
  }

  /** drills: where the student is in the test. */
  follow(drills) {
    const { step } = drills;
    // Practice may begin beyond a car that still waits for its turn: it is not in the way then.
    this.cars = this.cars.filter((c) => c.phase !== 'wait' || !STEPS.slice(0, drills.index).some((past) => past.bar === c.bar));
    for (const car of this.later) if (car.step === step?.id) { this.later = this.later.filter((c) => c !== car); this.cars.push(car); car.phase = 'go'; }
    for (const car of this.cars) {
      if (car.phase !== 'wait' || step?.bar !== car.bar) continue;
      const { gap } = drills.toBar(drills.bars[car.bar]);
      if (gap < car.near || (gap < YIELD_AT && drills.still > 0.5)) car.phase = 'go'; // also for a student who stops early
    }
  }

  /** The car the student must let go first at a stop bar, if any. */
  first(bar) { return this.cars.find((c) => c.clear && c.bar === bar && c.d < c.clear && !c.crashed) ?? null; }

  update(dt, player) {
    for (const car of [...this.cars]) {
      car.prev = { x: car.x, y: 0, z: car.z, heading: car.heading, pitch: 0 };
      const goal = car.crashed || car.phase !== 'go' || this.blocked(car, player) ? 0 : car.top;
      car.braking = goal < car.v || (car.phase === 'wait' && !!car.clear);
      car.v = goal < car.v ? Math.max(goal, car.v - 5 * dt) : Math.min(goal, car.v + 2.4 * dt);
      car.d += car.v * dt;
      this.place(car);
      if (car.d > car.run) this.cars = this.cars.filter((c) => c !== car);
    }
  }

  add(id, kind, paint, { v, ...extra }) { return super.add(id, kind, paint, { ...extra, top: v }); }
}

// ---------------------------------------------------------------- the test

export const MANEUVERS = ['Street driving', '50-foot reverse', 'Three-point turn', 'Pull-over', 'Parallel park'];
const STEPS = [
  { id: 'corner', bar: 1, drill: 0, pose: [-48, -(WIDE - 1.3), 1, 0], area: [-80, 128, -9, 9] },
  { id: 'corner', bar: 2, drill: 0, pose: [OAK + LANES.narrow, 30, 0, 1], area: [116, 144, -9, 116] },
  { id: 'reverse', drill: 1, pose: [112, MAPLE + LANES.narrow, -1, 0], area: [70, 140, 100, 116], target: [(REVERSE.x0 + REVERSE.x1) / 2, MAPLE + 3.6] },
  { id: 'kturn', drill: 2, pose: [66, MAPLE + LANES.narrow, -1, 0], area: [0, 116, 104, 116], target: [(TURN.x0 + TURN.x1) / 2, MAPLE] },
  { id: 'corner', bar: 3, drill: 0, pose: [60, MAPLE - LANES.narrow, 1, 0], area: [0, 128, 102, 116] },
  { id: 'corner', bar: 4, drill: 0, pose: [OAK - LANES.narrow, 70, 0, -1], area: [114, 144, 4, 116] },
  { id: 'pullover', drill: 3, pose: [112, LANES.wide, -1, 0], area: [62, 144, -9, 16], target: [(PULL.x0 + PULL.x1) / 2, WIDE - 1.3] },
  { id: 'parallel', drill: 4, pose: [72, LANES.wide, -1, 0], area: [26, 96, -9, 9], target: [(BAY.x0 + BAY.x1) / 2, (BAY.n0 + BAY.n1) / 2] },
];
const HOLD = 0.8; // s at rest to finish a maneuver
const SIGNALED = 3; // s a blinker counts after it goes off

export class RoadTest extends Drills {
  constructor() { super({ names: MANEUVERS, steps: aimed(STEPS, BARS), bars: BARS }); }

  begin(index) {
    super.begin(index);
    if (index === 0) this.stops = { made: 0, asked: 0 };
    this.from = null; // x where the 50 feet begin
    this.turning = false;
    this.legs = 0;
    this.way = 0;
    this.moved = false; // left the lane to pull over
    this.tries = 1;
    this.engaged = false;
  }

  reset() { this.clock = 0; this.lastSignal = { left: -Infinity, right: -Infinity }; super.reset(); }

  update(dt, player) {
    this.clock += dt;
    if (player.signal) this.lastSignal[player.signal] = this.clock;
    this.held = !!player.parkBrake;
    return super.update(dt, player);
  }

  signaled(side) { return this.clock - this.lastSignal[side] < SIGNALED; }

  passed(bar) { if (bar === 4) this.finish(`${this.stops.made} of ${this.stops.asked} full stops, back to Commerce St`); }

  /** m from the outside of the right wheels to a curb on the north side. */
  curbGap(curb) { return curb - Math.max(...this.body(CAR.wheelbase / 2, CAR.track / 2 + 0.08).map(([, n]) => n)); }

  reverse(out) {
    const { pos } = this;
    const gap = this.curbGap(MAPLE + NARROW);
    if (this.from === null) {
      this.inside = pos.x > REVERSE.x0 && pos.x < REVERSE.x1 && gap < 1 && pos.dx < -0.985;
      if (this.inside && this.still > 0.5) this.from = pos.x;
      return;
    }
    const gone = pos.x - this.from;
    this.inside = gone >= REVERSE.length;
    if (!this.strayed && gone > 1 && gap > 1.7) {
      this.strayed = true;
      out.events.push({ kind: 'line', message: 'Drifted away from the curb while backing' });
    }
    if (gone < -4) this.from = null; // drove on instead: stop in the box again
    if (!this.inside || this.still < 0.3) return;
    this.finish(`Backed up ${Math.floor(gone / FOOT)} ft along the curb`);
    this.next();
  }

  kturn(out, speed) {
    const { pos } = this;
    if (!this.turning) {
      if (pos.dx < -0.88) return;
      this.turning = true;
      this.way = 1;
      this.legs = 1;
      const signaled = this.signaled('left');
      out.turn = signaled;
      if (!signaled) out.events.push({ kind: 'signal', message: 'Started the three-point turn without signaling' });
    }
    if (Math.abs(speed) > 0.25 && Math.sign(speed) !== this.way) { this.way = Math.sign(speed); this.legs++; }
    this.inside = pos.dx > 0.97 && pos.n < MAPLE - 0.7;
    if (!this.inside) return;
    if (this.legs > 3) out.events.push({ kind: 'legs', message: `Needed ${this.legs} moves to turn around` });
    this.finish(this.legs > 3 ? `Turned around in ${this.legs} moves` : 'Turned around in 3 moves or fewer');
    this.next();
  }

  pullover(out) {
    const { pos } = this;
    if (!this.moved && pos.n > 3.2 && pos.dx < -0.6 && pos.x < 118) {
      this.moved = true;
      const signaled = this.signaled('right');
      out.turn = signaled;
      if (!signaled) out.events.push({ kind: 'signal', message: 'Pulled over without signaling' });
    }
    this.gap = this.curbGap(WIDE);
    this.inside = this.gap >= 0 && this.gap <= CLOSE && Math.abs(pos.dx) > 0.99 && pos.x > PULL.x0 - 4 && pos.x < PULL.x1 + 4;
    if (!this.held || this.still < 0.3 || !this.moved) return;
    if (this.inside) this.finish(`${inches(this.gap)} from the curb, parking brake set`);
    else {
      const far = this.gap > CLOSE;
      out.events.push({ kind: 'pullover', message: far ? `Pulled over ${inches(this.gap)} from the curb` : 'Not parked straight along the curb' });
      this.finish(far ? `${inches(this.gap)} from the curb` : 'Not straight along the curb', 'Missed');
    }
    this.next();
  }

  parallel() {
    const space = { x0: BAY.x0 - 0.05, x1: BAY.x1 + 0.05, n0: BAY.n0 - 0.05 - wider(), n1: BAY.n1 + 0.2 };
    const body = this.body();
    this.inside = Math.abs(this.pos.dx) > 0.985 && body.every(([x, n]) => has(space, x, n));
    if (body.some(([x, n]) => has(space, x, n))) this.engaged = true;
    else if (this.engaged) { this.engaged = false; this.tries++; }
    if (!this.inside || this.still < HOLD) return;
    this.finish(`Parked on try ${this.tries}`);
    this.next();
  }

  /** Is this a maneuver rather than a drive along the street? */
  get maneuver() { return !!this.step && this.step.id !== 'corner'; }

  get overhead() {
    const { step, pos } = this;
    if (!step) return true;
    return (step.id === 'reverse' && pos.x < REVERSE.x1 + 22) || (step.id === 'kturn' && (this.turning || pos.x < TURN.x1 + 4)) || (step.id === 'pullover' && pos.x < PULL.x1 + 8) || step.id === 'parallel';
  }

  instruction(dx = 0, dn = 0) {
    const { step } = this;
    if (!step) return { move: 'park', text: 'Road test finished', feet: null };
    if (this.lost || step.id === 'corner') return super.instruction(dx, dn);
    const x = this.pos.x + dx;
    const until = (m) => (m > 0 ? m / FOOT : null);
    switch (step.id) {
      case 'reverse': return this.from === null ? { move: 'park', text: 'Stop beside the curb in the blue box', feet: until(x - REVERSE.x1) }
        : { move: 'reverse', text: 'Back up 50 feet, straight along the curb', feet: Math.max(0, REVERSE.length - (x - this.from)) / FOOT };
      case 'kturn': return this.turning ? { move: 'left', text: 'Turn all the way around', feet: null } : { move: 'left', text: 'Three-point turn between the blue lines', feet: until(x - TURN.x1) };
      case 'pullover': return { move: 'park', text: 'Signal right and pull over at the blue line', feet: until(x - PULL.x1) };
      default: return { move: 'park', text: 'Parallel park between the two cars', feet: null };
    }
  }

  hint() {
    const { step, pos } = this;
    if (!step || this.lost) return null;
    if (this.held && step.id !== 'pullover') return 'Release the parking brake (P)';
    switch (step.id) {
      case 'corner':
        if (step.bar === 1 && pos.n < -3.2 && pos.x < 0) return 'Signal left, look over your left shoulder, then pull out';
        return super.hint();
      case 'reverse':
        if (this.from === null) return this.inside ? 'In the box. Stop and hold' : pos.x < REVERSE.x1 + 8 ? 'Stop close to the curb, inside the blue box' : null;
        return this.inside ? '50 feet done. Stop' : 'Look back, reverse slowly, and look again on the way';
      case 'kturn':
        if (!this.turning) return pos.x < TURN.x1 + 6 ? 'Stop at the right curb, signal left, then turn hard left' : null;
        return this.way > 0 ? this.legs > 1 ? 'Finish the turn into the right lane' : 'Stop before the far curb, then shift to R' : 'Steer right while backing. Stop before the curb, then D';
      case 'pullover':
        if (this.still > 0.5 && this.moved) return this.inside ? 'Set the parking brake (P)' : this.gap > CLOSE ? `${inches(this.gap)} from the curb. Get within 12 inches` : 'Straighten along the curb';
        return pos.x < PULL.x1 + 25 ? 'Signal right and ease over to the curb' : null;
      case 'parallel':
        if (this.inside) return 'In the space. Stop and hold';
        if (this.engaged) return 'Steer in, then straighten as the front clears';
        return pos.x > BAY.x0 - beyond + 2 ? 'Drive past the space and stop beside the front car' : 'Look back, then back up and steer right into the space';
      default: return null;
    }
  }
}

const WALKERS = [
  { path: [[WALKS.market, -7.4], [WALKS.market, 7.8]], bar: 1, far: 48 },
  { path: [[OAK + 6, WALKS.oakNorth], [OAK - 6.4, WALKS.oakNorth]], bar: 3, far: 42 },
];
const STROLLERS = [[-20, 100, 8.4], [96, -30, -8.7], [0, 100, MAPLE + 6.6], [90, -10, MAPLE - 6.8]];
/** On the grass: they only mark where the 50 feet begin and end. */
const MARKERS = [REVERSE.x0, REVERSE.x1, REVERSE.x0 + REVERSE.length + 4, TURN.x0, TURN.x1].map((x) => [x, MAPLE + NARROW + 0.7]);

export class DmvHazards extends LotHazards {
  constructor(net, traffic, rng = Math.random) {
    super(net, traffic, rng, new RoadTest());
    this.tolerance = 5;
    this.failedYield = { kind: 'yield', message: 'Failed to yield to a pedestrian' };
    this.warnAhead = 2.2;
  }

  /** scenario.only: 'check' for the safety check without the drive. */
  start({ only = null }) { this.only = only; }

  reset() {
    this.check ??= new PreDrive(this.rng);
    this.check.reset();
    super.reset();
    this.yielding = null; // the car to let go first
    this.owed = false;
  }

  populate() {
    this.peds = [
      ...WALKERS.map((w, i) => this.person(`walker-${i}`, w.path, { ...w, state: 'wait' })),
      ...STROLLERS.map(([a, b, n], i) => this.person(`stroller-${i}`, [[a, n], [b, n]], { state: 'walk', stroll: true })),
    ];
    this.cones = this.standCones(MARKERS);
    for (const c of this.cones) c.y = CURB;
  }

  keep() { return { ...super.keep(), check: { ...this.check } }; }

  mend(kept, entry) {
    if (entry.kind === 'check') this.check.mend(kept.check, entry.message); else super.mend(kept, entry);
  }

  restore({ check, ...course }) {
    Object.assign(this.check, check);
    return super.restore(course);
  }

  retry() {
    const pose = super.retry();
    for (const c of this.cones) c.y = CURB;
    return pose;
  }

  rehearse(step) {
    while (this.check.active) this.check.advance();
    return super.rehearse(step);
  }

  get done() { return this.only ? !this.check.active : this.drills.done; }
  get results() { return this.only ? this.check.results : [...this.check.results, ...this.drills.results]; }
  get easy() { return this.drills.maneuver; }
  set easy(_) { /* the lot's default does not apply */ }
  /** Working on the space between two parked cars: bumpers may touch gently. */
  get parking() { return this.drills.step?.id === 'parallel'; }

  sendCar() { this.traffic.follow(this.drills); }
  checkCut() {}

  checkCurb(player, out) {
    super.checkCurb(player, out);
    for (const e of out.events) if (e.kind === 'lotcurb') e.hard = true; // always 5 points here
  }

  update(dt, player) {
    const before = this.drills.step?.bar;
    super.update(dt, player);
    const out = this.result;
    // A car that was there first, or that does not have to stop, goes first.
    const crossed = before && this.drills.step?.bar !== before;
    const first = before ? this.traffic.first(before) : null;
    if (first && crossed) {
      out.events.push({ kind: 'turn', message: 'Failed to yield right-of-way' });
      out.yielded = false;
      this.owed = false;
    } else if (first && this.drills.toBar(this.drills.bars[before]).gap < YIELD_AT) this.owed = true;
    else if (!first && this.owed) { this.owed = false; out.yielded = true; }
    this.yielding = !crossed && this.owed ? first : null;
    if (this.yielding) this.lastHazard = this.time;
  }

  report() {
    return { lot: { ...super.report().lot, street: true, backing: this.drills.step?.id === 'reverse' }, parking: this.drills.maneuver };
  }

  advice(place, limit, mph) {
    if (this.yielding && !this.warned) return { kind: 'stop', text: 'Stop at the bar. The other car goes first' };
    return super.advice(place, limit, mph);
  }
}
