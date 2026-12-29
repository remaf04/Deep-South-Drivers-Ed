// The skills yard: an old airstrip with ten short practice situations, one reference point or mirror habit each.
// No rendering and no points. Positions here are x (metres east) and n (metres north); z = -n.
import { BEHIND, cornerLead, feet, lineGap, pullOutRoom } from './aims.js';
import { CAR, PAINTS, trafficKind, vehicleOf, wider } from './garage.js';
import { pushCones } from './hazards.js';
import { CURB, FOOT, inches, LotHazards, LotTrip, within } from './lot.js';

/** The pavement, and what stands on it. */
export const PAD = [-60, 460, -78, 84];
const ROW = 30; // n of the lane that the northern situations share
export const LANE_WIDTH = 3.6;
export const STRIP = { n: 70, x0: -45, x1: 440, shut: 330 }; // the long road; its right lane is closed from shut on
export const KERB = { n: -35, x0: -4, x1: 122, deep: 3 }; // the pavement ends at n
export const BAR = 105; // x of the near edge of the stop line
export const WALK = [106.6, 109.6]; // the crosswalk after it
export const STALL = { x: 157, n0: -55.8, n1: -50.4, far: -41 }; // far: where the aisle ends
export const WALL = { x0: 206, x1: 238, n: -60, height: 1 };
export const SIDE_LANE = { x0: 287.6, x1: 292, n0: -62, n1: -46 };
const STALLED = 162, NARROW = 226, SPOT = 94, PULL = [22, 46];

const HOLD = 0.8; // s at rest to finish
const ft = (m) => `${feet(m)} ft`;
const tire = () => CAR.track / 2 + 0.1; // from the middle of the car to the outside of a tire

/** A car that stands somewhere, or drives as its situation says. */
const other = (slug, x, n, dx = 1, dn = 0, extra = {}) => ({ slug, x, n, dx, dn, ...extra });
const length = (slug) => vehicleOf(slug).length;
const width = (slug) => vehicleOf(slug).width;

/**
 * The situations. scene: what to imagine; tip: the habit, from the seat (inside) and from outside; marks: see aims.js;
 * pose: where the car starts, [x, n, dx, dn]; check: runs every step, see SkillDrills.
 */
export const SKILLS = [
  {
    id: 'behind', name: 'Stop behind a car', blurb: 'How close is too close in a line of traffic', move: 'straight', go: 'Pull up behind the stopped car',
    scene: 'You come up to a red light, and a car is already waiting.',
    tip: () => ({ inside: `Stop when its rear tires sit on the yellow mark. You should still see them touch the road. That leaves about ${ft(BEHIND)}, enough to steer out around it.`, outside: `Stop with about ${ft(BEHIND)} between you, close to one car length. From the driver's seat you would still see its rear tires touch the road.` }),
    marks: ['tail'], pose: () => [6, ROW, 1, 0], target: () => [47 - BEHIND, ROW],
    cars: () => [other('toyota-rav4', 48 + length('toyota-rav4') / 2, ROW, 1, 0, { braking: true })],
  },
  {
    id: 'line', name: 'Stop at a crosswalk', blurb: 'Where your bumper is when you can\'t see the line', move: 'straight', go: 'Stop at the line for the crosswalk',
    scene: 'Someone is about to cross. The line you must stop at is further back than the crosswalk.',
    tip: () => ({ inside: `Stop as the line reaches the yellow mark and starts to slip under your hood. In this car it is then about ${ft(lineGap())} ahead of your bumper. Wait until the person is all the way across.`, outside: `Stop before the line, up to ${ft(lineGap())} short of it, and wait until the person is all the way across. Never creep up on someone on foot.` }),
    marks: ['line'], pose: () => [68, ROW, 1, 0], target: () => [BAR, ROW],
  },
  {
    id: 'around', name: 'Get around a stalled car', blurb: 'Leave room to steer out', move: 'straight', go: 'Stop behind the stalled car, then go around it',
    scene: 'The car ahead has broken down in your lane. Stop behind it first, then get past without backing up.',
    tip: () => ({ inside: 'Stop when its rear tires sit on the yellow mark. Then signal, look left, and turn the wheel all the way before you roll. Ease it straight as soon as your front corner is clear, and steer back once your windshield pillar is past its bumper.', outside: `Stop about ${ft(BEHIND)} back. Then signal, look left, and turn the wheel all the way before you roll. Closer than that, you would have to back up.` }),
    marks: ['tail'], pose: () => [134, ROW - 1.8, 1, 0], target: () => [180, ROW + 1.8],
    cars: () => [other('chevrolet-equinox', STALLED + length('chevrolet-equinox') / 2, ROW - 1.8, 1, 0, { signal: 'right' })],
  },
  {
    id: 'gap', name: 'Fit through a narrow gap', blurb: 'Know where your sides are', move: 'straight', go: 'Drive between the two parked cars',
    scene: 'Cars are parked on both sides of a narrow street. There are about 20 inches of air on each side of you.',
    tip: () => ({ inside: 'The two yellow marks show where your sides will pass. Line up early, keep both cars outside the marks, and then look through the gap, not at the cars. Walking pace.', outside: 'Line up early and straight, then look through the gap, not at the cars. Walking pace.' }),
    marks: ['left', 'right'], pose: () => [198, ROW + 1, 1, 0], target: () => [NARROW + 8, ROW],
    cars: () => [['toyota-corolla', 1], ['honda-cr-v', -1]].map(([slug, side]) => other(slug, NARROW, ROW + side * (CAR.half + 0.5 + width(slug) / 2))),
  },
  {
    id: 'curb', name: 'Pull over to the curb', blurb: 'Within 12 inches, without touching it', move: 'right', go: 'Stop beside the curb in the blue space',
    scene: 'You are parking along a street. The curb is on your right, where you can\'t see your tires.',
    tip: () => ({ inside: 'Ease over until the curb runs through the right yellow mark, a little right of the middle of your hood. Straighten there and stop. Your right tires are then about 6 inches from the curb.', outside: 'Ease over at a shallow angle, straighten beside the curb, and stop within 12 inches of it.' }),
    marks: ['right'], pose: () => [-1, KERB.n + 4, 1, 0], target: () => [(PULL[0] + PULL[1]) / 2, KERB.n + 1.3], overhead: true,
  },
  {
    id: 'pullout', name: 'Leave a parallel space', blurb: 'Out past the car in front', move: 'left', go: 'Pull out into the lane',
    scene: 'You are parked at the curb between two cars, and traffic is coming from behind.',
    tip: () => ({ inside: 'Signal and wait for a gap. Look over your left shoulder (Z). Turn the wheel all the way left before you roll. Ease it straight as soon as your front corner is clear, and don\'t steer back until your windshield pillar is past the bumper in front.', outside: 'Signal, look over your left shoulder (Z) and wait for a gap. Turn the wheel all the way left before you roll. Don\'t steer back until your windshield is past the car in front.' }),
    marks: [], pose: () => [SPOT, KERB.n + tire() + 0.2, 1, 0], target: () => [SPOT + 12, KERB.n + 5.4],
    cars: () => {
      const beside = (slug) => KERB.n + 0.2 + width(slug) / 2;
      return [
        other('honda-accord', SPOT + CAR.front + pullOutRoom() + 0.8 + length('honda-accord') / 2, beside('honda-accord')),
        other('honda-civic', SPOT - CAR.front - 1 - length('honda-civic') / 2, beside('honda-civic')),
        other('toyota-camry', SPOT - 62, KERB.n + 5.4, 1, 0, { drive: 'passer' }),
      ];
    },
  },
  {
    id: 'lanes', name: 'Change lanes by mirror', blurb: 'Is that car far enough back?', move: 'left', go: 'Move to the left lane when it is safe', limit: 35, tolerance: 5,
    scene: 'Your lane is closed ahead, and cars are coming up on your left.',
    tip: () => ({ inside: 'A car that is small and near the inner edge of your left mirror is well back. One that is large, or has moved to the outer edge, is beside you. Signal, wait for the small one, then look over your shoulder (Z) before you move.', outside: 'Signal and let the close cars go by. Look over your left shoulder (Z), then move over when the next one is several car lengths back.' }),
    marks: [], pose: () => [-30, STRIP.n - LANE_WIDTH / 2, 1, 0], target: () => [STRIP.shut - 25, STRIP.n + LANE_WIDTH / 2],
    cars: () => [['ford-f150', -4.5, 60], ['toyota-corolla', -20, 60], ['honda-cr-v', -66, -48]].map(([slug, from, to], i) => other(slug, -30 + from, STRIP.n + LANE_WIDTH / 2, 1, 0, { drive: 'beside', from, to, late: i })),
  },
  {
    id: 'backout', name: 'Back out of a stall', blurb: 'When to start turning', move: 'reverse', go: 'Back out between the two cars',
    scene: 'You are parked nose-in between two cars at the store.',
    tip: () => ({ inside: 'Look behind you, and back up straight. Don\'t turn the wheel until your windshield pillars pass the ends of the cars beside you. Turn sooner, and your front corner swings into one.', outside: 'Back up straight until your windshield passes the ends of the cars beside you, then turn. Turn sooner, and your front corner swings into one.' }),
    marks: [], pose: () => [STALL.x, STALL.n0 + CAR.front + 0.2, 0, -1], target: () => [STALL.x, STALL.n1 + 4.6], overhead: true,
    cars: () => [['toyota-camry', -1], ['toyota-rav4', 1]].map(([slug, side]) => other(slug, STALL.x + side * (3 + wider() / 2), STALL.n0 + 0.3 + length(slug) / 2, 0, -1)),
  },
  {
    id: 'backwall', name: 'Back up to a wall', blurb: 'Stop short of what you can\'t see', move: 'reverse', go: 'Back up and stop close to the wall',
    scene: 'You are backing into a space with a low wall behind it.',
    tip: () => ({ inside: 'Look back first. Then watch the bottom of a side mirror: stop as the foot of the wall reaches its lower edge. You have about a foot and a half left. The reverse camera helps, but it does not replace looking.', outside: 'Back up slowly, and stop with 1 to 3 feet left. In the driver\'s seat, that is when the foot of the wall reaches the lower edge of the side mirrors.' }),
    marks: [], pose: () => [(WALL.x0 + WALL.x1) / 2, WALL.n + 16, 0, 1], target: () => [(WALL.x0 + WALL.x1) / 2, WALL.n + 1], overhead: true,
  },
  {
    id: 'corner', name: 'Back around a corner', blurb: 'Turn a little before your rear wheels reach it', move: 'reverse', go: 'Back into the side lane on your right',
    scene: 'You drove past a narrow lane and want to back into it. It is behind you, on your right.',
    tip: () => ({ inside: `Look over your right shoulder and back up slowly. Start to turn right just before the corner disappears behind the rear pillar, with your rear wheels still about ${ft(cornerLead())} short of it. Watch your left front corner, which swings out.`, outside: `Back up slowly, and start to turn right while your rear wheels are still about ${ft(cornerLead())} short of the corner. Later, and your side catches it. Watch your left front corner, which swings out.` }),
    marks: [], pose: () => [SIDE_LANE.x1 + 11, SIDE_LANE.n1 + 1 + CAR.half, 1, 0], target: () => [(SIDE_LANE.x0 + SIDE_LANE.x1) / 2, SIDE_LANE.n1 - 5], overhead: true,
  },
];

export const skillOf = (id) => SKILLS.find((s) => s.id === id);
export const skillScenario = (id) => ({ id: `SKILL-${id}`, name: skillOf(id).name, level: 'yard', skill: id, free: true, miles: 0 });

/** Which skills the player has got right, kept on the device. */
export class SkillLog {
  constructor(storage) {
    this.storage = storage;
    this.got = new Set();
    try { for (const id of JSON.parse(storage?.getItem('skills') ?? '[]')) if (skillOf(id)) this.got.add(id); } catch { /* unreadable: none yet */ }
  }

  add(id) {
    this.got.add(id);
    try { this.storage?.setItem('skills', JSON.stringify([...this.got])); } catch { /* until the page closes */ }
  }
}

const raised = (x, n) => !within(PAD, x, n) || (x > KERB.x0 && x < KERB.x1 && n < KERB.n && n > KERB.n - KERB.deep);

export class YardNetwork {
  constructor() {
    this.lights = { reset() {}, update() {} };
    this.region = 'Skills yard';
    this.nodes = [];
    this.skill = null;
  }

  raised = raised;
  height = (x, z) => (raised(x, -z) ? CURB : 0);
  locate() { return { type: 'lot', limit: this.skill?.limit ?? 15 }; }

  /** The roads round a place, as in RoadNetwork: there are none. */
  near() { return []; }

  solids() {
    const { x0, x1, n, height } = WALL;
    return [{ x: (x0 + x1) / 2, z: -(n - 0.3), hx: (x1 - x0) / 2, hz: 0.3, height, what: 'the wall' }];
  }
}

// ---------------------------------------------------------------- the other cars

export class YardTraffic {
  constructor() { this.cars = []; this.occupiedBays = []; this.skill = null; }

  populate() {
    this.braked = false; // someone had to, for the student
    this.cars = (this.skill?.cars?.() ?? []).map(({ slug, x, n, dx, dn, ...rest }, i) => {
      const car = { id: `yard-${this.skill.id}-${i}`, ...trafficKind(vehicleOf(slug)), paint: PAINTS[(i * 3 + 2) % PAINTS.length], what: rest.drive ? 'another car' : 'a parked car', x, y: 0, z: -n, heading: Math.atan2(-dn, dx), pitch: 0, v: 0, braking: false, signal: null, ...rest };
      return { ...car, number: i, prev: { x, y: 0, z: -n, heading: car.heading, pitch: 0 } };
    });
    this.cars.forEach((car) => { car.id = `${car.id}-${this.round = (this.round ?? 0) + 1}`; });
  }

  clearAround() {} // they stand where they belong

  update(dt, player) {
    for (const car of this.cars) {
      Object.assign(car.prev, { x: car.x, z: car.z });
      if (!car.drive || car.crashed) { car.v = 0; continue; }
      const goal = Math.min(this[car.drive](car, player), this.room(car, player));
      car.braking = goal < car.v - 0.3;
      car.v = Math.max(0, goal < car.v ? Math.max(goal, car.v - 6 * dt) : Math.min(goal, car.v + 4 * dt));
      car.x += car.v * dt;
    }
  }

  /** m/s that leaves room behind whoever is ahead in this lane, the student too. */
  room(car, player) {
    let best = Infinity;
    const behind = (x, n, long, v) => {
      const gap = x - car.x - (long + car.length) / 2;
      if (x <= car.x || Math.abs(n + car.z) > 1.9) return Infinity;
      return Math.max(0, Math.min(v + (gap - 3 - v * 0.6) * 0.8, Math.sqrt(Math.max(0, 8 * (gap - 2)))));
    };
    for (const o of this.cars) if (o !== car) best = Math.min(best, behind(o.x, -o.z, o.length, o.v));
    const own = behind(player.x, -player.z, CAR.front * 2, Math.max(0, player.speed));
    if (own < car.v - 1.5) this.braked = true;
    return Math.min(best, own);
  }

  /** Comes along the lane past the parking spaces. */
  passer() { return 6.5; }

  /** Stays from m ahead of the student until they have driven a little, then goes to its next place. */
  beside(car, player) {
    if (player.x > 45 + car.late * 4) car.left = true;
    const gap = car.x - player.x;
    const goal = car.left ? car.to : car.from;
    const rate = Math.max(-4, Math.min(5, (goal - gap) * 0.8));
    return Math.max(0, Math.max(0, player.speed) + rate);
  }
}

// ---------------------------------------------------------------- the ten situations

/** One situation at a time. Stands in for the drills of the parking lot (see lot.js). */
export class SkillDrills {
  constructor() { this.names = SKILLS.map((s) => s.name); this.choose(SKILLS[0].id); }

  choose(id) { this.index = SKILLS.findIndex((s) => s.id === id); this.reset(); }

  get skill() { return SKILLS[this.index]; }
  get step() { return this.done ? null : { id: this.skill.id, target: this.skill.target() }; }
  get steps() { return SKILLS.map((s) => ({ id: s.id, pose: s.pose() })); }
  get drill() { return 0; }
  get overhead() { return !!this.skill.overhead; }

  reset() {
    this.outcome = null; // { right, note }
    this.still = 0;
    this.stopped = this.backed = false;
    this.asked = null;
    this.air = Infinity;
    this.looked = this.signaled = -Infinity; // s, when last
    this.time = 0;
    this.entered = null;
    const [x, n, dx, dn] = this.skill.pose();
    this.pos = { x, n, dx, dn };
  }

  get done() { return !!this.outcome; }
  begin(index) { this.index = index; this.reset(); }
  retry() { this.reset(); const [x, n, dx, dn] = this.skill.pose(); return { x, z: -n, dx, dz: -dn }; }

  finish(right, note) { this.outcome ??= { right, note }; }

  update(dt, { x, z, dx, dz, speed, signal = null, look = null }, traffic, peds) {
    const out = { events: [], tip: null, met: null };
    if (this.done) return out;
    this.time += dt;
    this.pos = { x, n: -z, dx, dn: -dz };
    this.still = Math.abs(speed) < 0.15 ? this.still + dt : 0;
    if (speed < -0.3) this.backed = true;
    if (look === 'left') this.looked = this.time;
    if (signal === 'left') this.signaled = this.time;
    this.traffic = traffic;
    this.peds = peds;
    this.asked = null;
    this[this.skill.id](speed);
    return out;
  }

  /** Corners of the car, as [x, n]; a car's own, or the student's. */
  body(front = CAR.front, side = CAR.half) {
    const { x, n, dx, dn } = this.pos;
    return [[front, side], [front, -side], [-front, side], [-front, -side]].map(([f, r]) => [x + dx * f + dn * r, n + dn * f - dx * r]);
  }

  ahead(to) { return to - this.pos.x - CAR.front; }
  recently(when, s = 4) { return this.time - when < s; }

  // Each: what to say while it goes on, and when it is over.

  behind() {
    const gap = this.ahead(48);
    if (this.still < HOLD || gap > 20) return;
    if (gap > BEHIND + 2.5) this.asked = 'A little closer';
    else if (gap < 2.4) this.finish(false, `You stopped ${ft(gap)} behind it. That is too close to steer out, and a push from behind would put you into it.`);
    else this.finish(true, `You stopped ${ft(gap)} behind it. You can see its tires, and you could steer out around it.`);
  }

  line() {
    const gap = this.ahead(BAR);
    if (gap < -0.05) { this.finish(false, 'Your front bumper went over the line. It is further forward than it looks from the seat.'); return; }
    if (this.still < HOLD) return;
    if (gap > lineGap() + 2) { if (gap < 25) this.asked = 'Roll up to the line'; return; }
    this.stopped = true;
    if (this.peds.some((p) => p.state === 'gone')) this.finish(true, `You stopped ${ft(gap)} before the line and waited until the person was across.`);
    else this.asked = 'Good. Wait until they are across';
  }

  around(speed) {
    const gap = this.ahead(STALLED);
    if (this.still > HOLD && gap > 0 && gap < 9 && !this.stopped) { this.stopped = true; this.gap = gap; }
    if (!this.stopped && gap < 1 && this.pos.n > ROW - 0.4) { this.finish(false, 'Stop behind it first. In real traffic you have to wait there for a gap.'); return; }
    if (this.backed) { this.finish(false, `You had to back up. ${this.stopped ? `You had stopped ${ft(this.gap)} behind it.` : ''} Leave about ${ft(BEHIND)}.`); return; }
    if (this.stopped && speed < 1) this.asked = 'Signal, look left, full wheel, then roll';
    if (this.pos.x - CAR.front > STALLED + 5.2) this.finish(this.signaled > 0 && this.looked > 0, this.signaled > 0 && this.looked > 0 ? `You left ${ft(this.gap)} and got around it in one go.` : `You got around it, but without ${[this.signaled > 0 ? '' : 'a signal', this.looked > 0 ? '' : 'a look over your left shoulder (Z)'].filter(Boolean).join(' or ')}.`);
  }

  gap(speed) {
    if (Math.abs(this.pos.x - NARROW) < 4) this.air = Math.min(this.air, ...this.body().map(([, n]) => CAR.half + 0.5 - Math.abs(n - ROW)));
    if (Math.abs(speed) > 5) this.asked = 'Slower. Walking pace';
    if (this.pos.x - CAR.front > NARROW + 2.6) this.finish(true, `Through, with at least ${inches(Math.max(0, this.air))} of air.`);
  }

  curb() {
    const { x, n, dn } = this.pos;
    const away = n - tire() - KERB.n;
    if (x > PULL[1] + 6) { this.finish(false, 'You drove past the space.'); return; }
    if (this.still < HOLD || x < PULL[0] - 6) return;
    if (away > 1.6) this.asked = 'Move over to the curb';
    else if (Math.abs(dn) > 0.09) this.asked = 'Pull forward and straighten up';
    else this.finish(away <= FOOT + 0.01, away <= FOOT + 0.01 ? `Your tires are ${inches(Math.max(0, away))} from the curb.` : `Your tires are ${inches(away)} from the curb. Most states want 12 in or less.`);
  }

  pullout(speed) {
    const front = this.traffic.cars[0];
    const out = Math.max(...this.body().map(([, n]) => n)) > KERB.n + 2.6;
    if (out && this.entered === null) this.entered = { signal: this.recently(this.signaled, 6), look: this.recently(this.looked, 8) };
    if (this.entered && this.traffic.braked) { this.finish(false, 'The car behind had to brake for you. Wait for a bigger gap.'); return; }
    if (this.backed) { this.finish(false, 'You had to back up. Turn the wheel all the way before you roll.'); return; }
    if (!this.entered && speed < 0.5) this.asked = this.recently(this.signaled, 1) ? 'Look over your left shoulder, and wait for a gap' : 'Signal left first';
    if (this.pos.x - CAR.front < front.x - front.length / 2) return;
    const { signal, look } = this.entered ?? {};
    const missing = [signal ? '' : 'a signal', look ? '' : 'a look over your left shoulder (Z)'].filter(Boolean).join(' or ');
    this.finish(!missing, missing ? `You cleared the car in front, but pulled out without ${missing}.` : 'Out in one go, clear of the car in front.');
  }

  lanes() {
    const { x, n } = this.pos;
    if (this.entered === null && this.ahead(STRIP.shut) < 0) { this.finish(false, 'Your lane ran out. Slow down, and stop if you must, until there is room.'); return; }
    if (this.entered === null) {
      this.asked = !this.recently(this.signaled, 1) ? 'Signal left' : this.traffic.cars[1].x < x + 6 ? 'Wait. Watch the left mirror' : 'Look over your shoulder, then move';
      if (Math.max(...this.body().map(([, k]) => k)) < STRIP.n + 0.15) return;
      const gaps = this.traffic.cars.map((c) => ({ c, along: c.x - x, gap: Math.abs(c.x - x) - CAR.front - c.length / 2 }));
      const back = Math.min(...gaps.filter((g) => g.along < 0).map((g) => g.gap), Infinity);
      this.entered = { beside: gaps.some((g) => g.gap < 1.5), back, signal: this.recently(this.signaled), look: this.recently(this.looked, 5) };
    }
    if (Math.abs(n - STRIP.n - LANE_WIDTH / 2) > 0.8) return;
    const { beside, back, signal, look } = this.entered;
    if (beside) this.finish(false, 'A car was right beside you. It had left the mirror: only a look over your shoulder shows it.');
    else if (back < 18) this.finish(false, `The next car was only ${ft(back)} behind you. Wait until it looks small in the mirror.`);
    else if (!signal || !look) this.finish(false, `There was room, but you moved without ${signal ? 'a look over your left shoulder (Z)' : 'signaling long enough'}.`);
    else this.finish(true, `Signal, mirror, shoulder, and ${ft(back)} to the next car.`);
  }

  backout() {
    if (this.pos.n > STALL.n1 - 1 && this.body().every(([, n]) => n > STALL.n1 + 0.1) && Math.abs(this.pos.dx) > 0.9) this.finish(true, 'Out of the stall, and clear of both cars.');
  }

  backwall() {
    const gap = this.pos.n - CAR.front - WALL.n;
    if (this.still < HOLD || gap > 9) return;
    if (gap > 1.15) this.asked = 'A little further back';
    else this.finish(gap > 0.25, `You stopped ${inches(Math.max(0, gap))} from the wall.${gap > 0.25 ? '' : ' That leaves nothing to spare, or to open the trunk.'}`);
  }

  corner() {
    const { x0, x1, n1 } = SIDE_LANE;
    if (this.body().some(([x, n]) => n < n1 - 0.4 && (x > x1 + 0.35 || x < x0 - 0.35 - wider()))) { this.finish(false, 'You left the lane beside the corner. Start to turn when your rear wheels are a few feet from it.'); return; }
    const inside = this.body().every(([x, n]) => x > x0 - wider() - 0.05 && x < x1 + 0.05 && n < n1 + 0.3);
    if (inside && this.pos.dn > 0.98 && this.still > HOLD) this.finish(true, 'Backed around the corner and into the lane.');
    else if (inside) this.asked = this.pos.dn > 0.98 ? 'In the lane. Stop and hold' : 'Straighten up';
  }

  instruction(dx = 0, dn = 0) {
    const { skill } = this;
    const [x, n] = skill.target();
    const gap = { behind: 48 - BEHIND, line: BAR, backwall: null }[skill.id];
    return { move: skill.move, text: this.done ? 'Done' : skill.go, feet: gap ? Math.max(0, gap - this.pos.x - dx - CAR.front) / FOOT : skill.id === 'lanes' ? Math.max(0, STRIP.shut - this.pos.x - dx - CAR.front) / FOOT : Math.hypot(x - this.pos.x - dx, n - this.pos.n - dn) > 30 ? Math.hypot(x - this.pos.x - dx, n - this.pos.n - dn) / FOOT : null };
  }

  hint() { return this.asked; }
}

const run = (from, to, step) => Array.from({ length: Math.floor((to - from) / step) + 1 }, (_, i) => from + i * step);

export class YardHazards extends LotHazards {
  constructor(net, traffic, rng) { super(net, traffic, rng, new SkillDrills()); }

  start({ skill }) {
    this.drills.choose(skill);
    this.net.skill = this.traffic.skill = skillOf(skill);
    this.tolerance = 5;
  }

  populate() {
    this.peds = [this.person('walker-0', [[108, ROW - 5.4], [108, ROW + 6]], { state: 'wait' })];
    const wide = wider();
    this.cones = this.standCones([
      ...run(150, 186, 6).map((x) => [x, ROW + 6]), // the far edge of the road round the stalled car
      ...run(0, 6, 1).map((i) => [STRIP.shut + i * 5, STRIP.n - LANE_WIDTH + 0.3 + i * 0.5]), // the closed lane
      ...run(STALL.x - 14, STALL.x + 14, 4).map((x) => [x, STALL.far]),
      ...run(SIDE_LANE.n0, SIDE_LANE.n1, 3.2).flatMap((n) => [[SIDE_LANE.x0 - 0.25 - wide, n], [SIDE_LANE.x1 + 0.25, n]]),
    ]);
  }

  retry() {
    const pose = super.retry();
    this.traffic.populate();
    return pose;
  }

  setsOff(ped, { x, speed }) {
    if (this.drills.skill.id !== 'line') return false;
    const gap = BAR - x - CAR.front;
    return gap < 26 || (gap < 34 && speed < 3);
  }

  update(dt, player) {
    this.time += dt;
    const { drills } = this;
    const out = drills.update(dt, player, this.traffic, this.peds);
    for (const ped of this.peds) this.walk(ped, dt, player);
    this.checkYield(player, out);
    for (let i = pushCones(this.cones, dt, player, this.net.height, this.rng); i > 0; i--) drills.finish(false, 'You touched a cone. In a street that is a car, or a wall.');
    if (!drills.done) this.checkCurb(player, out);
    if (out.events.some((e) => e.kind === 'lotcurb')) drills.finish(false, 'Your tire touched the curb.');
    if (out.events.some((e) => e.kind === 'lotyield')) drills.finish(false, 'You drove at someone on foot. Stop well back, and let them finish crossing.');
    out.events = [];
    this.result = out;
  }

  /** The student ran into something. */
  hit(what) { this.drills.finish(false, `You touched ${what}.`); }

  advice() {
    if (this.warned === 'ped') return { kind: 'stop', text: 'Pedestrian crossing. Stop and wait' };
    const text = this.drills.hint();
    return text && { kind: 'warn', text };
  }
}

export class YardTrip extends LotTrip {
  constructor(hazards, scenario) {
    super(hazards, scenario);
    const [x, n, dx, dn] = hazards.drills.skill.pose();
    this.startPose = { x, z: -n, dx, dz: -dn };
  }
}
