// Practicing one mistake from the scorecard: where to start, what to bring back, when it is over.
// Pure logic; main.js drives it with an examiner of its own, so nothing here can count.
import { turnDirection } from './rules.js';

const LEAST = { stop: 80, turn: 100, arrow: 150, rail: 150, paddle: 140, tailgate: 150, pass: 150, weather: 100, collision: 90, dim: 150 }; // m of run-up
const AFTER = { tailgate: 250, pass: 350, look: 250, signal: 250, speeding: 150, school: 60, weather: 220, collision: 60, dark: 150, dim: 350, beams: 120 }; // m past the spot
const CROSSINGS = ['stop', 'red', 'redturn', 'block', 'turn', 'arrow', 'yield']; // these happen at an intersection
const AT_RED = ['red', 'redturn', 'block']; // practicing one of these, none of them is right
const ROOM = 70; // m to an intersection from a start before it
const CLEAR = 20; // m into a road by which the intersection before it has been graded
const ENDING = 1.6; // s from the moment that decides it to the card

const heading = (net, road, s) => { const p = net.sample(road, s); return { x: p.dx, z: p.dz }; };

/** The mistake, in the terms used here: a crash with a person is a failure to yield, and so on. */
function kindOf({ kind, message }) {
  if (kind === 'collision') return /pedestrian/.test(message) ? 'yield' : /train/.test(message) ? 'rail' : 'collision';
  if (/^Passed without/.test(message)) return 'pass';
  return kind;
}

/**
 * How to practice a deduction, or null if the same situation cannot be brought back:
 * { check } the safety check, { step } a step of a drill, or
 * { start: { leg, s }, end: { leg, s } | null, leg, red, people, fourWay, truck, car } on the route.
 * always: for a mistake whose situation cannot be brought back, the same stretch of road without it (plain).
 */
export function practicePlan(entry, always = false) {
  if (entry.kind === 'check') return { check: true };
  const { shot } = entry;
  if (!shot) return null;
  if (shot.step !== null) return { step: shot.step };
  const { net, scenario } = shot;
  const kind = kindOf(entry);
  const first = scenario.start;
  const roadOf = (leg) => net.route[leg % net.route.length];
  let { leg, s } = shot;
  if (kind === 'park') return { start: { leg, s: Math.max(12, net.bay.from - 45) }, end: null };

  const turned = /^Turned/.test(entry.message);
  if (CROSSINGS.includes(kind) || turned) {
    // Measure from the end of the road that led into the intersection.
    if (s < roadOf(leg).length / 2 && leg > first.road) leg--;
    s = roadOf(leg).length;
  }
  const road = roadOf(leg);
  const after = AFTER[turned ? 'stop' : kind] ?? 40;
  let run = Math.max(shot.lately, LEAST[kind] ?? 80);
  let end = { leg, s: s + after };

  const bend = road.curves?.find((c) => s > c.from - 5 && s < c.to + 5);
  if (kind === 'curve' && bend) { run = Math.max(run, s - bend.from + 150); end.s = bend.to + 15; }
  if (kind === 'school' && road.school) run = Math.max(run, s - road.school.from + 60);
  if (kind === 'rail' && road.rail) { s = road.rail.line; end.s = road.rail.back + 40; }
  // From the ramp again, for a mistake made while merging
  if (road.accel && s < road.accel.end + 30) run = Math.max(run, s - road.accel.from + ROOM);
  if (end.s > road.length - 5) end = { leg: leg + 1, s: (roadOf(leg + 1).accel?.from ?? 0) + 40 };

  const start = back(roadOf, leg, s, run, first);
  // Never among the cones: from before the flagger instead
  const { work } = roadOf(start.leg);
  if (work && start.s > work.line - 130 && start.s < work.end + 4) start.s = Math.max(12, work.line - 130);

  const plan = { start, end, leg }; // leg: the road where it is tested
  const signal = road.ends[1]?.node.control === 'signal';
  if (signal && ['red', 'redturn', 'block', 'arrow', 'yield'].includes(kind)) plan.red = road.id;
  if (kind === 'yield') {
    // People cross the street that a turning driver enters; going straight there is nobody to wait for.
    const next = roadOf(leg + 1);
    if (!signal || turnDirection(heading(net, road, road.length), heading(net, next, 0)) === 'straight') return always ? { ...plan, plain: true } : null;
    plan.people = { node: road.ends[1].node, arms: [next.ends[0].arm, road.ends[1].arm] };
  }
  if (kind === 'turn') plan.fourWay = road.ends[1];
  if (kind === 'dim') {
    // Somebody to dim for, on the road the practice starts on
    const from = roadOf(start.leg);
    plan.car = /oncoming/.test(entry.message) ? { road: from.id, s: Math.min(from.length - 25, start.s + 480), dir: -1, speed: 21 } : { road: from.id, s: Math.min(from.length - 25, start.s + 80), dir: 1, speed: 15 };
    plan.leg = start.leg;
  }
  if (kind === 'tailgate' || kind === 'pass') {
    const without = always ? { ...plan, plain: true } : null;
    if (road.lanes > 1 || road.oneWay) return without;
    plan.truck = start.leg === leg ? { road: road.id, s: start.s + 75, speed: 8 } : { road: road.id, s: 45, speed: 3 };
    if (plan.truck.s > road.length - 60) return without;
  }
  return plan;
}

/** run metres back along the route, never just short of an intersection. */
function back(roadOf, leg, s, run, first) {
  for (;;) {
    const from = roadOf(leg).accel?.from ?? 0;
    const at = s - run;
    if (leg === first.road && at < first.s) return { leg, s: first.s };
    if (at >= from) return { leg, s: Math.max(from + 12, at) };
    run = Math.max(ROOM, run - (s - from));
    leg--;
    s = roadOf(leg).length;
  }
}

/** What the examiner counts when the skill comes up, by kind; the rest always counts as tried. */
const TESTED = {
  stop: ['stops'], red: ['lights'], redturn: ['redTurns', 'lights'], block: ['lights'], turn: ['fourWays', 'yields'], arrow: ['arrows'], rail: ['trains'],
  paddle: ['flaggers'], yield: ['walkers', 'yields'], lotyield: ['yields'], look: ['looks'], signal: ['turns', 'lanes'], curve: ['curves'], dim: ['dims'],
};

export class Practice {
  constructor(entry, plan) {
    this.entry = entry;
    this.plan = plan;
    this.kind = kindOf(entry);
    this.met = false; // the truck, the rain or the animals were there
    this.wrong = false;
    this.tried = false;
    this.ending = null;
    this.before = 0; // graded on the way there, at other intersections
  }

  /** Put the situation back in place, once everything else is reset. */
  stage({ hazards }) {
    const { truck, people, fourWay, car } = this.plan;
    if (car) hazards.sendCar(car);
    if (truck) hazards.sendTruck(truck);
    if (people) hazards.gather(people);
    if (fourWay) hazards.sendCrossing(fourWay);
  }

  /** Call after each step's grading. True when the practice is over. */
  update(dt, { exam, trip, hazards, net, place, speed }) {
    const { plan, kind } = this;
    // A light that must be red is still changed with room to stop. It opens for a car that waits.
    if (plan.red && speed > 2 && place?.type === 'road' && place.road === plan.red && place.dir > 0 && place.toStopLine > 12 + speed * 1.5 + (speed * speed) / 4) {
      net.lights.close(net.road[plan.red].ends[1]);
    }
    if (this.ending !== null) { this.ending -= dt; return this.ending <= 0; }
    if (hazards.truck?.gap > 0 && hazards.truck.gap < 110) this.met = true;
    if (hazards.weather.raining) this.met = true;
    if (hazards.crossing) this.met = true;
    this.judge(exam);
    const graded = (TESTED[kind] ?? []).reduce((sum, item) => sum + exam.tally[item].done, 0);
    if (plan.leg !== undefined && (trip.leg < plan.leg || (trip.leg === plan.leg && trip.s < CLEAR))) this.before = graded;
    const tested = graded > this.before;
    this.tried = this.wrong || plan.plain || (TESTED[kind] ? tested : ['tailgate', 'pass', 'weather'].includes(kind) || /deer/.test(this.entry.message) ? this.met : true);
    // On the route a skill is over as soon as it was graded; a drill goes on to its end.
    if (this.wrong || (plan.end && tested && !plan.plain) || this.past(trip, hazards)) this.ending = ENDING;
    return false;
  }

  /** Also called when a crash cuts it short. */
  judge(exam) { this.wrong = exam.failed || exam.log.some((e) => kindOf(e) === this.kind || (AT_RED.includes(this.kind) && AT_RED.includes(e.kind))); }

  past(trip, hazards) {
    const { step, end } = this.plan;
    if (hazards.done) return true;
    if (step !== undefined) return hazards.drills.index !== step;
    if (trip.finished) return true;
    return !!end && !trip.offRoute && (trip.leg > end.leg || (trip.leg === end.leg && trip.s >= end.s));
  }

  /** 'right', 'wrong', or 'untried' when the situation never came up. */
  get outcome() { return this.wrong ? 'wrong' : this.tried ? 'right' : 'untried'; }
}
