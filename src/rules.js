// Exam grading. Pure logic: no rendering, DOM or physics imports.
import { CAR } from './physics.js';
import { Coach } from './coach.js';
import { DIM, GLARE_TIME } from './night.js';
import { wetMargin } from './network.js';

export const START_SCORE = 100;
export const PASS_SCORE = 70;

// A few small slips still pass; serious ones add up fast; any collision fails.
export const POINTS = {
  speeding: 1, workSpeeding: 2, school: 2, // every second
  signal: 2, look: 2, lane: 2, cone: 2, curve: 2,
  stop: 5, rollRed: 5, block: 5, tailgate: 5, weather: 5, turn: 5, curb: 5, bumper: 5,
  ranStop: 8, pass: 8, signRed: 8, arrow: 8, yield: 8,
  red: 10, wrongWay: 10, paddle: 10, rail: 10, park: 10,
  collision: 50,
  lotspeed: 2, jerk: 2, line: 2, bar: 2, softCurb: 2, cut: 5, lotyield: 8, // the parking lot
  check: 2, legs: 2, pullover: 2, // the DMV road test
  dark: 5, dim: 3, beams: 3, // at night
};
const SPEED_TOLERANCE = 5; // mph over the limit before points are lost
const STOP_ZONE = 12; // m: a full stop counts within this distance of the line
const LINE_TOLERANCE = 0.4; // m of bumper overhang forgiven
const FULL_STOP = 0.5; // mph, reads as 0 on the speedometer
const PASS_GRACE = 5; // s per log truck passed when faster than the limit is allowed
const PASS_EXTRA = 10; // mph over it for that long
const CURVE_TOLERANCE = 5; // mph over the yellow sign
const LOOK_MEMORY = 6; // s: how long a look over the shoulder counts; longer than a tip runs
const SIGNAL_MEMORY = 2; // s: a blinker that ended just before the line still counts
const LANE_SETTLE = 0.3; // s in the new lane before it counts as a change
const TURN_GRACE = 1.5; // s after an intersection to settle into a lane
const EDGE_TOLERANCE = 0.25; // m a wheel may stray past the paint
const DEPARTURE_TIME = 0.15; // s over the line before it counts
const DEPARTURE_REPEAT = 4; // s until staying there costs again
const TRUCK_GAP = 3; // s to keep behind a log truck
const TRUCK_GRACE = 3; // s allowed to open the gap again
const EASING = 0.3; // m/s²: losing speed this fast is dropping back, even with no pedal pressed
const FOLLOW_SPEED = 20; // mph; below this traffic is bunching up at a stop
const PASS_RANGE = 80; // m: this close to a truck, using the oncoming lane is passing it
const LIGHTS_TIME = 5; // s of rain before headlights and wipers must be on
const TOWN_BEAMS = 5; // s of high beams downtown
const BEHIND_TIME = 5; // s behind a car that show whether the beams are down
const EMPTY_TIME = 3; // s of empty road before high beams are suggested
const LOW_BEAM_SPEED = 60; // mph; faster than this, low beams do not show enough road
const WET_TIME = 4; // s allowed to slow down to that
const CONE_REPEAT = 3; // s; a run of cones is one mistake
const CROSSWALK_NEAR = 1.8; // m from the stop line to the crosswalk
const WRONG_WAY_TIME = 0.5; // s heading against a one-way street
const PARK_REPEAT = 3; // s; one bump of the curb or a bumper
// Coaching tips: s to comply, and how far ahead they come
const TIP_LONG = 4;
const TIP_SHORT = 2;
const TIP_NEAR = { slow: 50, move: 45 }; // m, or TIP_LONG seconds away at higher speeds
// The parking lot
const LOT_TOLERANCE = 5; // mph over its limit
const LOT_REPEAT = 3; // s until speeding or the curb costs again
// Jerky pedals: how far down, for how long, at which speeds in m/s, and s until one costs again
const FLOORED = { pedal: 0.92, time: 0.6, below: 3 };
const SLAMMED = { pedal: 0.9, time: 0.35, above: 2.2 };
const JERK_REPEAT = 6;
export const READY_BONUS = 5; // for a clean safety check: it soaks up the first points lost
const REVERSE_REST = 5; // s at rest before backing up again needs another look
const DEPARTURE_CLEAR = 1; // s back in place before a new departure can start
export const PER_SECOND = ['speeding', 'school']; // charged every second, shown as one entry
const GRADES = [[90, 'A'], [80, 'B'], [70, 'C'], [60, 'D'], [0, 'F']];

/** The average of several scores, to one decimal, and its letter. */
export function cumulative(scores) {
  const average = Math.round((scores.reduce((sum, s) => sum + s, 0) / scores.length) * 10) / 10;
  return { average, letter: GRADES.find(([from]) => average >= from)[1] };
}

/** The violations in an exam's log: a long stretch of speeding is one, not one per second. parts: its entries in the log. */
export function violations(log) {
  const entries = [];
  for (const e of log) {
    const last = entries.at(-1);
    if (last && PER_SECOND.includes(e.kind) && last.kind === e.kind && !last.fixed === !e.fixed && e.time - last.until < 2) {
      last.parts.push(e);
      last.points += e.points;
      last.until = e.time;
      last.message = e.message;
    } else entries.push({ ...e, until: e.time, parts: [e] });
  }
  return entries;
}

/** Those that still cost points: not driven again and done right since. */
export const unfixed = (log) => violations(log).filter((e) => !e.fixed);

export class Exam {
  /** onDeduct({ kind, points, message, score, failed }) fires for every deduction. */
  constructor(onDeduct = () => {}, onLaneChange = () => {}) {
    this.onDeduct = onDeduct;
    this.onLaneChange = onLaneChange; // ('left' | 'right', place)
    this.onTip = () => {}; // a coaching tip appeared
    this.coaching = false; // Practice Mode; takes effect at the next restart
    this.free = false; // Free Cruise: tips at most, never points
    this.restart();
  }

  restart() {
    this.score = START_SCORE;
    this.earned = 0; // the readiness bonus, if the check was clean
    this.bonus = 0; // points that can be lost before the score drops
    this.coach = new Coach(this.coaching, (tip) => this.onTip(tip));
    this.zone = null; // the last stretch of road, for tips given off it
    this.road = null;
    this.failed = false;
    this.log = []; // every deduction: { kind, points, message, time, where }
    this.time = 0;
    this.where = '';
    this.topSpeed = 0;
    this.distance = 0; // m
    // What the driver was tested on, right or wrong
    this.tally = Object.fromEntries(['stops', 'lights', 'turns', 'lanes', 'trucks', 'deer', 'storms', 'flaggers', 'walkers', 'redTurns', 'schools', 'vans', 'parking', 'looks', 'fourWays', 'trains', 'arrows', 'curves', 'yields', 'dims'].map((k) => [k, { done: 0, right: 0 }]));
    this.speedingFor = 0;
    this.storm = null;
    this.night = { unlit: 0, dark: false, town: 0, met: new Map(), empty: 0, high: 0, metres: 0 };
    this.deer = null;
    this.lastCone = this.lastCurb = this.lastBumper = -Infinity;
    this.drill = null; // in the parking lot
    this.lotSpeed = { over: 0, next: 1 };
    this.jerk = { gas: 0, brake: 0, until: -Infinity, tip: null, last: -Infinity };
    this.school = null;
    this.van = null;
    this.lastSignal = { left: -Infinity, right: -Infinity };
    this.lastLook = { left: -Infinity, right: -Infinity };
    this.looksAsked = 0;
    this.warnedAt = { left: -Infinity, right: -Infinity }; // still not looking after a tip ran out
    this.grace = { truck: null, left: 0 };
    this.clearApproach();
  }

  /** On to another map with the same score, log and tally; whatever was going on is forgotten. */
  nextPart() {
    const { score, earned, bonus, coach, failed, log, time, topSpeed, distance, tally, looksAsked } = this;
    this.restart();
    Object.assign(this, { score, earned, bonus, coach, failed, log, time, topSpeed, distance, tally, looksAsked });
    this.coach.clear();
  }

  /** Forget the current intersection approach (after a restart or a lane reset). */
  clearApproach() {
    this.reverse = { on: false, still: 0, asked: 0 };
    this.looksDue = []; // lane changes still waiting for a look
    this.coach.clear();
    this.approach = null;
    this.crossing = null;
    this.lane = null;
    this.laneGrace = 0;
    this.flagger = null;
    this.rail = null;
    this.curve = null;
    this.wrongWay = { time: 0, charged: false };
    this.pass = null; // a log truck being overtaken
    this.following = { close: 0, clear: 0, charged: false, tipped: false, mph: null, gain: 0 };
    this.departure = { over: 0, clear: DEPARTURE_CLEAR, next: DEPARTURE_TIME };
  }

  recentlySignaled(side) {
    return this.time - this.lastSignal[side] <= SIGNAL_MEMORY;
  }

  recentlyLooked(side) {
    if (side === 'back') return this.recentlyLooked('left') || this.recentlyLooked('right');
    return this.time - this.lastLook[side] <= LOOK_MEMORY;
  }

  /**
   * A lane change needs a look over that shoulder. In Practice Mode a forgotten one can still be made
   * up for, unless a tip has already asked for it in vain. onMiss runs if it is charged.
   */
  checkLook(side, onMiss = () => {}, camera = false) {
    this.looksDue.push({ id: `look:${++this.looksAsked}`, side, onMiss, camera, warned: this.time - this.warnedAt[side] < 1 });
    this.settleLooks();
  }

  settleLooks() {
    this.looksDue = this.looksDue.filter(({ id, side, onMiss, camera, warned }) => {
      const looked = this.recentlyLooked(side);
      const tip = side === 'back' ? { text: camera ? 'The camera helps, but look over your shoulder too' : 'Look over your shoulder when you back up', keys: ['Z', 'X'], tone: 'do', seconds: TIP_LONG }
        : { text: `Check your ${side} blind spot now`, keys: [side === 'left' ? 'Z' : 'X'], tone: 'do', seconds: TIP_LONG };
      if (!looked && !warned && this.coach.need(id, tip)) return true;
      if (looked) this.coach.met(id);
      this.count('looks', looked);
      if (!looked) {
        this.deduct('look', POINTS.look, side === 'back' ? 'Backed up without looking' : 'Failed to check blind spot');
        onMiss();
      }
      return false;
    });
  }

  count(item, right) {
    this.tally[item].done++;
    if (right) this.tally[item].right++;
  }

  /** Hitting anything ends the exam. */
  collision(what = 'another vehicle') {
    this.deduct('collision', POINTS.collision, `Collision with ${what}`, true);
  }

  /** A gentle touch on a parked car's bumper while parallel parking. */
  tap() {
    if (this.time - this.lastBumper > PARK_REPEAT) this.deduct('park', POINTS.bumper, 'Bumped a parked car');
    this.lastBumper = this.time;
  }

  deduct(kind, points, message, fatal = false) {
    if (this.failed || this.free) return;
    const soaked = Math.min(this.bonus, points);
    const before = this.score;
    this.bonus -= soaked;
    this.score = Math.max(0, before - (points - soaked));
    this.failed = fatal || this.score < PASS_SCORE;
    const event = { kind, points, message, soaked, lost: before - this.score, score: this.score, failed: this.failed, time: this.time, where: this.where, ...(this.drill !== null && { drill: this.drill }) };
    this.log.push(event);
    this.onDeduct(event);
  }

  /**
   * Story Mode: one of violations() was driven again and done right, so its points come back.
   * Returns how many went to the score; the rest had been covered by the bonus and goes back there.
   */
  makeRight({ parts }) {
    const open = parts.filter((e) => !e.fixed);
    const sum = (key) => open.reduce((total, e) => total + e[key], 0);
    const back = sum('lost');
    this.score = Math.min(START_SCORE, this.score + back);
    this.bonus = Math.min(this.earned, this.bonus + sum('soaked'));
    for (const e of open) e.fixed = true;
    this.failed = this.score < PASS_SCORE || this.log.some((e) => e.kind === 'collision' && !e.fixed);
    return back;
  }

  /** The safety check went without a mistake. The score stays capped at 100; the bonus covers what comes. */
  ready() { this.bonus = this.earned = READY_BONUS; }

  /** A step of the safety check was passed over. */
  skipCheck(name) { this.deduct('check', POINTS.check, `Skipped the safety check: ${name.toLowerCase()}`); }

  /**
   * state: { mph, limit, signal: 'left'|'right'|null, look: 'left'|'right'|null, place, where, headlights, wipers: on by hand, rain, truck, deer, cone }
   * and, downtown, crosswalk, van and parking from CityHazards.report().
   * rain, truck, deer and cone come from Hazards.report(): rain and cone are booleans, deer an id while
   * animals are crossing, truck { id, gap, length, between, slowing } the nearest log truck ahead or alongside.
   * cutOff names whose turn the driver has just taken, 'oncoming' or 'fourWay'; waiting is true at
   * a 4-way stop while another car goes first.
   * plan is Trip.plan(), the next signal the route calls for; alarm is true while a more urgent warning shows.
   * place comes from RoadNetwork.locate():
   *   { type: 'road', arm, inbound, toStopLine, control, light, leftLight, lane, ... }
   *   | { type: 'node' } | null
   */
  update(dt, state) {
    this.time += dt;
    this.where = state.where ?? '';
    this.topSpeed = Math.max(this.topSpeed, state.mph);
    this.distance += (state.mph / 2.236936) * dt;
    if (state.signal) this.lastSignal[state.signal] = this.time;
    if (state.look) this.lastLook[state.look] = this.time;
    this.zone = state.place?.zone ?? this.zone;
    if (this.free && state.place?.road && state.place.road !== this.road) this.coach.used.clear(); // a cruise can go on for hours
    this.road = state.place?.road ?? this.road;
    this.checkReverse(dt, state);
    this.settleLooks();
    if (state.lot) this.checkLot(dt, state);
    if (state.lot?.street) { this.checkSpeed(dt, state); this.checkDeparture(dt, state); }
    if (!state.lot && !state.pulledIn) this.checkRoad(dt, state);
    if (state.pulledIn) { this.checkSpeed(dt, state); this.clearRoad(); }
    this.coach.update(dt, { paused: !!state.alarm, stopped: state.mph < 1 });
  }

  checkRoad(dt, state) {
    this.checkAhead(state);
    this.checkSpeed(dt, state);
    this.checkIntersection(state);
    this.checkLane(dt, state);
    this.checkRightOfWay(state);
    this.checkFlagger(state);
    this.checkRail(state);
    this.checkCurve(state);
    this.checkTruck(dt, state);
    this.checkNight(dt, state);
    this.checkWeather(dt, state);
    this.checkDeer(state);
    this.checkCones(state);
    this.checkWrongWay(dt, state);
    this.checkCity(state);
    this.checkDeparture(dt, state);
  }

  /** At a pull-off: no lanes, no intersections, nothing left over from the road. */
  clearRoad() { this.approach = this.crossing = this.lane = this.pass = null; this.laneGrace = TURN_GRACE; }

  /** Every time the car starts to back up. speed is signed, in m/s. */
  checkReverse(dt, { speed = 0, lot = null, camera = false }) {
    const r = this.reverse;
    r.still = Math.abs(speed) < 0.15 ? r.still + dt : 0;
    if (speed > 0.3 || r.still > REVERSE_REST) r.on = false;
    if (speed > -0.3) return;
    if (r.on) {
      // The 50-foot reverse: keep looking back, not just once.
      if (lot?.backing && this.time - r.asked > LOOK_MEMORY && !this.recentlyLooked('back')) {
        r.asked = this.time;
        this.checkLook('back');
      }
      return;
    }
    r.on = true;
    r.asked = this.time;
    // camera: its picture is on. It never counts as looking, and the first tip says so.
    this.checkLook('back', undefined, camera && !r.camera);
    r.camera ||= camera;
  }

  // -------------------------------------------------------------- the parking lot

  /** lot: LotHazards.report(); gas and brake: how far the pedals are down, 0..1. */
  checkLot(dt, { mph, limit, lot, gas = 0, brake = 0, speed = 0 }) {
    this.drill = lot.drill;
    for (const { kind, message, hard } of lot.events) {
      if (kind === 'lotcurb') {
        if (this.time - this.lastCurb > LOT_REPEAT) this.deduct('curb', hard ? POINTS.curb : POINTS.softCurb, message);
        this.lastCurb = this.time;
      } else this.deduct(kind === 'ranStop' ? 'stop' : kind, POINTS[kind], message);
    }
    if (lot.stop !== undefined) this.count('stops', lot.stop);
    if (lot.turn !== undefined) this.count('turns', lot.turn);
    if (lot.yielded !== undefined) this.count('yields', lot.yielded);
    if (lot.met) this.coach.met(lot.met);
    if (lot.tip) this.coach.need(lot.tip.id, lot.tip.tip);
    if (lot.street) return;
    this.checkLotSpeed(dt, mph, limit);
    this.checkPedals(dt, { gas, brake, speed: Math.abs(speed), firm: lot.firm });
  }

  checkLotSpeed(dt, mph, limit) {
    const s = this.lotSpeed;
    if (mph <= limit + LOT_TOLERANCE) { Object.assign(s, { over: 0, next: 1 }); return; }
    if (this.coach.need('speed:lot', { text: `Ease off. The lot limit is ${limit} MPH`, keys: [], tone: 'slow', seconds: TIP_SHORT })) return;
    s.over += dt;
    if (s.over < s.next) return;
    s.next = s.over + LOT_REPEAT;
    this.deduct('lotspeed', POINTS.lotspeed, `Speeding in the parking lot, ${Math.round(mph)} in a ${limit} zone`);
  }

  /** Flooring it from a stop, or slamming on the brakes with nobody in the way. */
  checkPedals(dt, { gas, brake, speed, firm }) {
    const j = this.jerk;
    j.gas = gas > FLOORED.pedal && speed < FLOORED.below ? j.gas + dt : 0;
    j.brake = brake > SLAMMED.pedal && speed > SLAMMED.above && !firm ? j.brake + dt : 0;
    const kind = j.gas > FLOORED.time ? 'gas' : j.brake > SLAMMED.time ? 'brake' : null;
    if (kind && this.time - j.last > JERK_REPEAT) {
      const tip = { text: kind === 'gas' ? 'Squeeze the gas gently' : 'Brake earlier and more softly', keys: [], tone: 'slow', seconds: TIP_LONG };
      j.last = this.time;
      if (this.coach.need(`pedal:${kind}`, tip)) Object.assign(j, { until: this.time + TIP_SHORT, tip: { id: `pedal:${kind}`, tip } });
      else this.deduct('jerk', POINTS.jerk, 'Jerky pedal control');
    }
    if (this.time < j.until) this.coach.need(j.tip.id, j.tip.tip); // long enough to read
  }

  /** Tips for what is coming up. Nothing is charged here: ignoring one only means no second chance there. */
  checkAhead({ mph, limit, place, plan }) {
    if (place?.type !== 'road') return;
    const near = (dist, least) => dist < Math.max(least, (mph / 2.236936) * TIP_LONG);
    const { nextLimit, nextCurve } = place;
    if (nextLimit && nextLimit.mph < limit && mph > nextLimit.mph + SPEED_TOLERANCE && near(nextLimit.dist, TIP_NEAR.slow)) {
      this.coach.need(`speed:${nextLimit.zone}`, slowTo(nextLimit.mph));
    }
    if (nextCurve && mph > nextCurve.bend.mph + CURVE_TOLERANCE && near(nextCurve.dist, TIP_NEAR.slow)) {
      this.coach.need(`curve:${place.road}:${nextCurve.bend.from}`, slowTo(nextCurve.bend.mph, ' for the curve'));
    }
    if (!plan || !near(plan.dist, TIP_NEAR.move)) return;
    const { id, side, look, before } = plan;
    const signal = !this.recentlySignaled(side);
    const check = look && !this.recentlyLooked(side);
    if (!signal && !check) { this.coach.met(`move:${id}`); return; }
    if (check && this.coach.used.has(`move:${id}`)) this.warnedAt[side] = this.time;
    const act = signal && check ? 'Signal & check blind spot' : signal ? `Signal ${side}` : `Check ${side} blind spot`;
    this.coach.need(`move:${id}`, {
      text: before ? `${act} before ${before}` : `${act} for your turn`,
      keys: [signal && (side === 'left' ? 'Q' : 'E'), check && (side === 'left' ? 'Z' : 'X')].filter(Boolean),
      tone: 'do', seconds: TIP_LONG, strict: true,
    });
  }

  checkSpeed(dt, { mph, limit, place, truck, signal }) {
    if (mph <= limit + SPEED_TOLERANCE || this.passingGrace(dt, { mph, limit, place, truck, signal })) {
      this.speedingFor = 0;
      return;
    }
    const tip = { text: `Ease off throttle. Limit ${limit} MPH`, keys: [], tone: 'slow', seconds: TIP_SHORT };
    if (this.coach.need(`speed:${this.zone}`, this.coach.tip?.id === `speed:${this.zone}` ? {} : tip)) {
      this.speedingFor = 1; // the tip was the grace
      return;
    }
    this.speedingFor += dt;
    if (this.speedingFor >= 1) {
      this.speedingFor -= 1;
      if (place?.school) {
        this.deduct('school', POINTS.school, `Speeding in a school zone, ${Math.round(mph)} in a ${limit} zone`);
        return;
      }
      const work = !!place?.work;
      this.deduct('speeding', work ? POINTS.workSpeeding : POINTS.speeding,
        `Speeding${work ? ' in a work zone' : ''}, ${Math.round(mph)} in a ${limit} zone`);
    }
  }

  /** Getting past a log truck in a passing zone, blinker on: a few seconds a little over the limit. */
  passingGrace(dt, { mph, limit, place, truck, signal }) {
    const passing = truck && place?.roadway?.line === 'passing' && signal === 'left' && !place.work
      && truck.gap < PASS_RANGE && truck.gap > -(truck.length + 2 * CAR.front);
    if (!passing) return false;
    if (this.grace.truck !== truck.id) this.grace = { truck: truck.id, left: PASS_GRACE };
    if (mph > limit + PASS_EXTRA || this.grace.left <= 0) return false;
    this.grace.left -= dt;
    return true;
  }

  /** Taking somebody else's turn at a 4-way stop, or turning left across them on a flashing arrow. */
  checkRightOfWay({ cutOff = null, waiting = false }) {
    const c = this.crossing;
    if (waiting && this.approach) this.approach.waited = true;
    if (!cutOff || !c || c.cut) return;
    if (cutOff === 'fourWay') {
      c.cut = true;
      this.deduct('turn', POINTS.turn, 'Failed to yield right-of-way at 4-way stop');
    } else if (c.arrow === 'flash' || c.arrow === 'yellow') { // the steady yellow after it protects nobody either
      c.cut = true;
      this.deduct('arrow', POINTS.arrow, 'Failed to yield on flashing yellow arrow');
    }
  }

  checkIntersection({ mph, place }) {
    if (!place) return;

    // Leaving the intersection: compare the arm we came in on with the one we left by.
    if (place.type === 'road' && this.crossing && !place.inbound) {
      const { heading, signalled, red, arrow, noTurn } = this.crossing;
      const turn = turnDirection(heading, place.heading);
      // Right on red is legal after a full stop, unless a sign forbids it; any other way through is not.
      const wrongArrow = !red && turn === 'left' && arrow === 'red';
      const pending = red === 'turning' || red === 'rolled';
      const onRed = pending && turn === 'right';
      if (arrow) this.count('lights', !(red === 'charged' || (pending && !onRed) || wrongArrow));
      if (pending && !onRed) this.ranRed();
      else if (wrongArrow) this.ranRed('Turned left on a red arrow');
      if (onRed) {
        this.count('redTurns', red === 'turning' && !noTurn);
        if (noTurn) this.deduct('redturn', POINTS.signRed, 'Turned right at a NO TURN ON RED sign');
        else if (red === 'rolled') this.deduct('redturn', POINTS.rollRed, 'Rolled a right turn on red without stopping');
      }
      if (turn === 'left' && (arrow === 'flash' || this.crossing.cut)) this.count('arrows', !this.crossing.cut);
      if (this.crossing.waited || (this.crossing.cut && !arrow)) this.count('fourWays', !this.crossing.cut);
      if (turn === 'left' || turn === 'right') this.count('turns', signalled[turn]);
      if ((turn === 'left' || turn === 'right') && !signalled[turn]) {
        this.deduct('signal', POINTS.signal, `Turned ${turn} without signaling`);
      }
      this.crossing = null;
    }

    if (place.type !== 'road' || !place.inbound) {
      if (place.type === 'road') this.approach = null;
      else this.enterOnRed(place);
      return;
    }

    if (this.approach?.arm !== place.arm) {
      this.approach = { arm: place.arm, stopped: false, slowest: Infinity, ahead: false };
      this.crossing = null;
    }
    const a = this.approach;
    const bumper = place.toStopLine - CAR.front; // m from front bumper to the line
    if (bumper > STOP_ZONE) {
      Object.assign(a, { stopped: false, slowest: Infinity, ahead: true });
      return;
    }
    if (bumper > -LINE_TOLERANCE) {
      a.ahead = true;
      a.slowest = Math.min(a.slowest, mph);
      if (mph < FULL_STOP) a.stopped = true;
      return;
    }
    if (!a.ahead) { this.waitOverLine(bumper, mph, place); return; }
    if (!place.control) return;
    a.ahead = false;

    this.crossing = {
      heading: place.heading,
      signalled: { left: this.recentlySignaled('left'), right: this.recentlySignaled('right') },
      arrow: place.leftLight,
      red: null,
      noTurn: !!place.noTurnOnRed,
      rightmost: !!place.rightmost,
      waited: !!a.waited, // for another car's turn at a 4-way stop
      cut: false,
    };
    if (place.control === 'signal') {
      if (place.light !== 'red') return;
      // Whether this is a right turn or a run light shows once the car is in the intersection.
      this.crossing.red = a.stopped ? 'turning' : 'rolled';
      return;
    }
    this.count('stops', a.stopped);
    if (!a.stopped) {
      if (a.slowest < 15) this.deduct('stop', POINTS.stop, `Rolling stop, slowest speed ${Math.max(1, Math.round(a.slowest))} mph`);
      else this.deduct('stop', POINTS.ranStop, 'Ran the stop sign');
    }
  }

  /** Past the line but not yet in the intersection. */
  waitOverLine(bumper, mph, place) {
    const c = this.crossing;
    if (!c?.red) return;
    if (place.light !== 'red') { c.red = null; return; } // waited for the green after all
    const readyToTurn = c.red === 'turning' && this.recentlySignaled('right') && !c.noTurn;
    if (mph >= FULL_STOP || bumper > -CROSSWALK_NEAR || c.blocked || readyToTurn) return;
    c.blocked = true;
    this.deduct('block', POINTS.block, 'Blocked the crosswalk at a red light');
  }

  /** In the intersection on red: only a right turn from the right lane can still be legal. */
  enterOnRed({ dx, dz, heading }) {
    const c = this.crossing;
    if (!c?.red || c.red === 'charged') return;
    const past = heading && dx * c.heading.x + dz * c.heading.z > 3 && heading.x * c.heading.x + heading.z * c.heading.z > 0.7;
    if (c.rightmost && !past) return;
    c.red = 'charged';
    this.ranRed();
  }

  ranRed(message = 'Ran a red light') {
    this.deduct('red', POINTS.red, message);
  }

  /** Past a flagger's line on STOP is the violation, however slowly. */
  checkFlagger({ place }) {
    const sign = place?.type === 'road' ? place.flagger : null;
    if (!sign) { this.flagger = null; return; }
    const bumper = sign.toLine - CAR.front;
    if (bumper > -LINE_TOLERANCE) { this.flagger = sign.id; return; }
    if (this.flagger !== sign.id) return;
    this.flagger = null;
    this.count('flaggers', sign.paddle === 'slow');
    if (sign.paddle === 'stop') this.deduct('paddle', POINTS.paddle, 'Ran the flagger\'s STOP paddle');
  }

  /** Over the white line with the railroad lights flashing, whether or not the car stopped first. */
  checkRail({ place }) {
    const sign = place?.type === 'road' ? place.rail : null;
    if (!sign) { this.rail = null; return; }
    const bumper = sign.toLine - CAR.front;
    if (bumper > -LINE_TOLERANCE) { this.rail = { flashed: sign.active || !!this.rail?.flashed }; return; }
    if (!this.rail) return;
    const { flashed } = this.rail;
    this.rail = null;
    if (flashed) this.count('trains', !sign.active);
    if (sign.active) this.deduct('rail', POINTS.rail, 'Failed to stop at the railroad crossing');
  }

  /** The yellow sign's speed, once per bend. */
  checkCurve({ mph, place }) {
    const bend = place?.type === 'road' ? place.curve : null;
    if (bend !== this.curve?.bend && this.curve) this.count('curves', !this.curve.fast);
    if (!bend) { this.curve = null; return; }
    if (bend !== this.curve?.bend) this.curve = { bend, fast: false };
    if (this.curve.fast || mph <= bend.mph + CURVE_TOLERANCE) return;
    if (this.coach.need(`curve:${place.road}:${bend.from}`, slowTo(bend.mph, ' for the curve'))) return;
    this.curve.fast = true;
    this.deduct('curve', POINTS.curve, `Unsafe curve speed, ${Math.round(mph)} on a ${bend.mph} mph bend`);
  }

  /** Log trucks: keep a 3-second gap, and overtake only over a broken line with a signal. */
  checkTruck(dt, { mph, place, truck }) {
    const f = this.following;
    f.gain += ((mph - (f.mph ?? mph)) / 2.236936 / dt - f.gain) * Math.min(1, dt * 5); // m/s², smoothed
    f.mph = mph;
    if (place?.type !== 'road' || !truck) { this.pass = null; return; }
    const dashed = place.roadway?.line === 'passing';
    const pullingOut = dashed && this.recentlySignaled('left');
    if (truck.gap > 0 && !truck.between && place.lateral > 0 && !pullingOut && mph >= FOLLOW_SPEED && truck.gap / (mph / 2.236936) < TRUCK_GAP) {
      f.clear = 0;
      // Any gap in seconds shrinks behind a truck that is stopping: braking for it is all one can do
      if (truck.slowing && f.gain < -EASING) {
        if (f.tipped) Object.assign(f, { close: 0, tipped: false }); // the tip was followed
        return;
      }
      f.close += dt;
      const tip = { text: 'Increase following distance', keys: [], tone: 'slow', seconds: TIP_LONG };
      if (!f.charged && this.coach.need(`truck:${truck.id}`, tip)) Object.assign(f, { close: TRUCK_GRACE, tipped: true });
      else if (f.close > TRUCK_GRACE && !f.charged) {
        f.charged = true;
        this.deduct('tailgate', POINTS.tailgate, 'Tailgating commercial vehicle');
      }
    } else {
      f.clear += dt;
      if (f.clear > 2) Object.assign(f, { close: 0, charged: false });
    }

    const beside = truck.gap < PASS_RANGE && truck.gap > -(truck.length + 2 * CAR.front);
    if (place.lateral < 0 && place.roadway?.line !== 'work' && (this.pass || beside)) {
      if (!this.pass) {
        const signaled = this.recentlySignaled('left');
        this.pass = { clean: signaled, illegal: false };
        const { pass } = this;
        this.checkLook('left', () => { pass.clean = false; });
        this.count('lanes', signaled);
        if (!signaled) this.deduct('signal', POINTS.signal, 'Passed without signaling');
        this.onLaneChange('left', place);
      }
      if (beside && !dashed && !this.pass.illegal) {
        Object.assign(this.pass, { illegal: true, clean: false });
        this.deduct('pass', POINTS.pass, 'Passed on a double yellow line');
      }
    } else if (this.pass && place.lateral > 1) {
      if (truck.gap < 0) this.count('trucks', this.pass.clean); // got by, rather than giving up
      this.pass = null;
      this.onLaneChange('right', place);
    }
  }

  /**
   * night: null in the daytime, or { high: the high beams are on, town: the streets are lit,
   * cars: NightWatch.update() }.
   */
  checkNight(dt, { mph, headlights, night = null, rain, place }) {
    if (!night) return;
    const n = this.night;
    const { coach } = this;
    const high = headlights && night.high;
    const metres = (mph / 2.236936) * dt;
    n.metres += metres;
    if (high) n.high += metres;

    if (headlights) Object.assign(n, { unlit: 0, dark: false });
    else if (mph >= 1 && !n.dark) {
      if (coach.need('lights:night', { text: 'Turn on your headlights', keys: ['H'], tone: 'do', seconds: TIP_LONG })) n.unlit = LIGHTS_TIME;
      else n.unlit += dt;
      if (n.unlit > LIGHTS_TIME) {
        n.dark = true;
        this.deduct('dark', POINTS.dark, 'Drove at night without headlights');
      }
    }

    if (night.town) { // the streets are lit: high beams are out of place, whoever is there
      if (!high || n.town > TOWN_BEAMS) return;
      n.town += dt;
      if (coach.need('beams:town', { text: 'Lit streets. Use your low beams', keys: ['N'], tone: 'do', seconds: TIP_LONG })) n.town = Math.min(n.town, TOWN_BEAMS - 0.1);
      else if (n.town > TOWN_BEAMS) this.deduct('beams', POINTS.beams, 'High beams on lit city streets');
      return;
    }

    for (const { id, kind, gap, seen, glare } of night.cars) {
      let met = n.met.get(id);
      if (!met && seen && gap < DIM[kind]) n.met.set(id, met = { time: 0, charged: false, counted: false });
      if (met && kind === 'ahead' && gap < DIM.ahead && !met.counted && (met.time += dt) > BEHIND_TIME) this.countBeams(met);
      if (!high || !seen || !glare || (kind === 'ahead' && gap > DIM.ahead)) continue;
      if (coach.need(`dim:${id}`, { text: 'Dim your high beams', keys: ['N'], tone: 'do', seconds: TIP_SHORT })) continue;
      if (!met || met.charged || glare < GLARE_TIME || gap > DIM[kind]) continue;
      met.charged = true;
      this.deduct('dim', POINTS.dim, kind === 'oncoming' ? 'Failed to dim high beams for an oncoming car' : 'Failed to dim high beams behind another car');
      if (met.counted) this.tally.dims.right--; else this.countBeams(met);
    }
    for (const [id, met] of n.met) {
      if (night.cars.some((c) => c.id === id)) continue;
      this.countBeams(met);
      n.met.delete(id);
    }

    // Nothing is charged for these.
    if (high && rain) coach.need('beams:rain', { text: 'Rain reflects high beams. Use low beams', keys: ['N'], tone: 'do', seconds: TIP_LONG });
    const empty = headlights && !high && !rain && place?.type === 'road' && !night.cars.some((c) => c.seen);
    n.empty = empty && mph > 40 ? n.empty + dt : 0;
    if (n.empty > EMPTY_TIME && !n.high) coach.need(`beams:${place.road}`, { text: 'Empty road. Use your high beams', keys: ['N'], tone: 'do', seconds: TIP_LONG });
    else if (headlights && !high && mph > LOW_BEAM_SPEED) coach.need('beams:fast', { text: 'Slow down. Low beams show only 200 feet', keys: [], tone: 'slow', seconds: TIP_LONG });
  }

  countBeams(met) {
    if (!met.counted) this.count('dims', !met.charged);
    met.counted = true;
  }

  checkWeather(dt, { mph, limit, rain, headlights, wipers = false, night = null }) {
    if (!rain) {
      if (this.storm) this.count('storms', this.storm.clean);
      this.storm = null;
      return;
    }
    const s = this.storm ??= { id: this.tally.storms.done, unlit: 0, dark: false, fast: 0, slow: 0, tooFast: false, limit, clean: true };
    if (this.night.dark) s.clean = false;
    if (headlights || night) Object.assign(s, { unlit: 0, dark: false }); // checkNight() has already seen to it
    else if (this.coach.need(`lights:${s.id}`, { text: wipers ? 'Wipers on? Headlights too' : 'Turn on headlights & wipers', keys: ['H'], tone: 'do', seconds: TIP_LONG })) s.unlit = LIGHTS_TIME;
    else s.unlit += dt;
    if (s.unlit > LIGHTS_TIME && !s.dark) {
      Object.assign(s, { dark: true, clean: false });
      this.deduct('weather', POINTS.weather, wipers ? 'Rain: headlights not on' : 'Rain: headlights and wipers not on');
    }
    if (limit < s.limit) s.fast = Math.min(s.fast, 0); // time to slow for a lower limit
    s.limit = limit;
    if (mph >= limit - wetMargin(limit) + 1) { // as the speedometer rounds it
      s.slow = 0;
      if (!s.tooFast && this.coach.need(`wet:${s.id}`, slowTo(limit - wetMargin(limit), ' in the rain'))) s.fast = WET_TIME;
      else s.fast += dt;
      if (s.fast > WET_TIME && !s.tooFast) {
        Object.assign(s, { tooFast: true, clean: false });
        this.deduct('weather', POINTS.weather, `Driving too fast for wet conditions, ${Math.round(mph)} in a ${limit} zone`);
      }
    } else {
      s.slow += dt;
      if (s.slow > 2) Object.assign(s, { fast: 0, tooFast: false });
    }
  }

  checkDeer({ deer = null }) {
    if (deer === this.deer?.id) return;
    if (this.deer) this.count('deer', !this.log.some((e) => e.kind === 'lane' && e.time >= this.deer.since));
    this.deer = deer === null ? null : { id: deer, since: this.time };
  }

  checkCones({ cone }) {
    if (!cone) return;
    if (this.time - this.lastCone > CONE_REPEAT) this.deduct('cone', POINTS.cone, 'Hit a traffic cone');
    this.lastCone = this.time;
  }

  checkWrongWay(dt, { mph, place }) {
    const w = this.wrongWay;
    if (place?.type !== 'road' || !place.wrongWay) { if (place?.type === 'road') Object.assign(w, { time: 0, charged: false }); return; }
    if (mph > 2) w.time += dt;
    if (w.time < WRONG_WAY_TIME || w.charged) return;
    w.charged = true;
    this.deduct('wrongway', POINTS.wrongWay, 'Wrong way on a ONE WAY street');
  }

  /** Crosswalks, school zones, delivery vans and the parking test. */
  checkCity({ place, crosswalk = null, van = null, parking = null }) {
    if (crosswalk) {
      this.count('walkers', crosswalk.yielded);
      if (!crosswalk.yielded) this.deduct('yield', POINTS.yield, 'Failed to yield to a pedestrian');
    }
    const cleanSince = (t, kind) => !this.log.some((e) => e.kind === kind && e.time >= t);
    if (place?.type === 'road' && !!place.school !== (this.school !== null)) {
      if (this.school !== null) this.count('schools', cleanSince(this.school, 'school'));
      this.school = place.school ? this.time : null;
    }
    if (van !== (this.van?.id ?? null)) {
      if (this.van) this.count('vans', cleanSince(this.van.since, 'signal'));
      this.van = van === null ? null : { id: van, since: this.time };
    }
    if (parking?.curb) {
      if (this.time - this.lastCurb > PARK_REPEAT) this.deduct('park', POINTS.curb, 'Hit the curb while parking');
      this.lastCurb = this.time;
    }
    if (parking?.result) {
      this.count('parking', parking.result === 'parked');
      if (parking.result === 'failed') this.deduct('park', POINTS.park, 'Not parked after three tries');
    }
  }

  checkDeparture(dt, { mph, place, truck, parking }) {
    const id = `lane:${this.road}`;
    const tip = { text: 'Center in lane', keys: [], tone: 'do', seconds: TIP_SHORT };
    if (parking) { this.coach.drop(id); return; }
    if (mph < 1) { // standing still is not drifting, but it is not the way back either
      if (this.coach.tip?.id === id) this.coach.need(id, tip);
      return;
    }
    // Overtaking a truck is graded as a pass, not also as a drift.
    if (this.pass && (this.pass.illegal || truck?.gap > -(truck?.length + 2 * CAR.front))) { this.coach.drop(id); return; }
    const d = this.departure;
    const problem = departureFrom(place, this.laneGrace > 0);
    if (!problem) {
      d.clear += dt;
      if (d.clear >= DEPARTURE_CLEAR) Object.assign(d, { over: 0, next: DEPARTURE_TIME });
      return;
    }
    d.clear = 0;
    d.over += dt;
    const startingPass = truck && truck.gap < PASS_RANGE && place?.lateral > 0;
    if (d.over < d.next + (startingPass ? 1.2 : 0)) return;
    if (this.coach.need(id, tip)) return;
    d.next = d.over + DEPARTURE_REPEAT;
    this.deduct('lane', POINTS.lane, problem);
  }

  checkLane(dt, { place }) {
    if (place?.type !== 'road') {
      this.lane = null;
      this.laneGrace = TURN_GRACE;
      return;
    }
    this.laneGrace -= dt;
    const key = `${place.road}:${place.dir}`;
    if (this.laneGrace > 0 || place.lane === null || place.lane === undefined) return;
    if (this.lane?.key !== key) {
      this.lane = { key, index: place.lane, settling: 0 };
      return;
    }
    if (place.lane === this.lane.index) {
      this.lane.settling = 0;
      return;
    }
    this.lane.settling += dt;
    if (this.lane.settling < LANE_SETTLE) return;
    const side = place.lane > this.lane.index ? 'right' : 'left';
    this.lane = { key, index: place.lane, settling: 0 };
    this.count('lanes', this.recentlySignaled(side));
    if (!this.recentlySignaled(side)) this.deduct('signal', POINTS.signal, 'Failed to signal lane change');
    this.checkLook(side);
    this.onLaneChange(side, place);
  }
}

const slowTo = (mph, why = '') => ({ text: `Slow down to ${mph} MPH${why}`, keys: [], tone: 'slow', seconds: TIP_LONG });

/** What the driver has strayed over, or null. settling: just out of an intersection. */
function departureFrom(place, settling) {
  if (!place) return 'Drove off the pavement';
  if (place.type === 'node') return place.paved === false && place.curb ? 'Drove over the curb' : place.paved === false ? 'Drove off the pavement' : null;
  if (!place.roadway || settling) return null;
  const { left, right, line } = place.roadway;
  const reach = CAR.half - EDGE_TOLERANCE;
  const off = place.curb ? 'Drove over the curb' : 'Drifted off the paved shoulder';
  if (place.lateral + reach > right) return off;
  if (place.lateral - reach >= left) return null;
  if (line === 'edge' || line === 'curb' || line === 'passing' || line === 'work') return off;
  return line === 'median' ? 'Crossed the median line' : 'Crossed the double yellow line';
}

/** Headings are unit vectors { x, z } with x east and z south. */
export function turnDirection(from, to) {
  const dot = from.x * to.x + from.z * to.z;
  const cross = from.x * to.z - from.z * to.x; // positive = clockwise = right
  if (dot > 0.7) return 'straight';
  if (dot < -0.7) return 'u-turn';
  return cross > 0 ? 'right' : 'left';
}
