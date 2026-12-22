// Exam scenarios and trip progress: where to start, what comes next, when it ends.
import { BAY, STATE_NAMES } from './network.js';
import { CAR } from './physics.js';
import { turnDirection } from './rules.js';

const FEET = 3.28084;

const BLURBS = {
  MS: 'Delta two-lane, 55 mph, log trucks, deer and road work',
  AL: 'Red-clay hills, a flagger, a storm and a log truck',
  TN: 'Merge to 65 mph, then deer and a lane closure',
  GA: 'Traffic lights in the rain, then road work',
};

/** Each state test runs from its own welcome sign to the next one. */
export function buildScenarios(net) {
  const { borders, route } = net;
  const index = (id) => route.findIndex((r) => r.id === id);
  const legs = ['MS', 'AL', 'TN', 'GA'].map((state) => {
    const i = borders.findIndex((b) => b.state === state);
    const from = borders[i];
    const to = borders[(i + 1) % borders.length];
    const start = { road: index(from.road), s: Math.max(12, from.s - 110) };
    let end = { road: index(to.road), s: to.s + 15 };
    if (end.road <= start.road) end = { ...end, road: end.road + route.length };
    return { id: state, name: STATE_NAMES[state], blurb: BLURBS[state], start, end };
  });
  const first = legs[0].start;
  const full = {
    id: 'ALL', name: 'Four-state road trip', blurb: 'The whole loop: Mississippi, Alabama, Tennessee, Georgia',
    start: first, end: { road: first.road + route.length, s: first.s - 10 },
  };
  return [full, ...legs].map((sc) => withMiles(net, sc));
}

/** The downtown exam ends in the parking space rather than at a line. */
export function cityScenario(net) {
  return withMiles(net, {
    id: 'CITY', state: 'GA', name: 'Downtown Georgia', blurb: 'One-way streets, crosswalks, a school zone and parallel parking',
    start: { road: 0, s: 14 }, end: { road: net.route.length - 1, s: net.bay.from }, park: net.bay,
  });
}

const withMiles = (net, sc) => ({ ...sc, miles: tripLength(net, sc) / 1609.34 });

function tripLength({ route }, { start, end }) {
  let total = end.s - start.s;
  for (let i = start.road; i < end.road; i++) total += route[i % route.length].length;
  return total;
}

export class Trip {
  constructor(net, scenario) {
    this.net = net;
    this.scenario = scenario;
    this.leg = scenario.start.road; // counts up past the end of the loop
    this.s = scenario.start.s;
    this.offRoute = false;
    this.wrongWay = false;
    this.finished = false;
  }

  get road() { return this.net.route[this.leg % this.net.route.length]; }
  get nextRoad() { return this.net.route[(this.leg + 1) % this.net.route.length]; }
  get startPose() { return this.net.lanePose(this.road, this.scenario.start.s); }

  update(place) {
    if (place?.type !== 'road') return;
    if (place.road === this.nextRoad.id) this.leg++;
    this.offRoute = place.road !== this.road.id;
    this.wrongWay = !this.offRoute && place.dir < 0;
    if (this.offRoute) return;
    this.s = place.s;
    if (this.scenario.park) return; // CityHazards says when the car is parked
    const { end } = this.scenario;
    if (this.leg > end.road || (this.leg === end.road && this.s >= end.s)) this.finished = true;
  }

  get instruction() { return this.instructionAt(0, 0); }

  /**
   * Next examiner instruction: { move: 'left'|'right'|'straight'|'merge'|'back', text, feet }.
   * dx, dz: where the car is drawn, relative to its place at the last update(). feet is exact, and
   * runs from the front bumper to a stop line, from the middle of the car to anything else.
   */
  instructionAt(dx, dz) {
    if (this.offRoute) return { move: 'back', text: 'Off the test route. Press R to go back', feet: null };
    if (this.wrongWay) return { move: 'back', text: 'Wrong way. Turn around or press R', feet: null };
    const { road, nextRoad } = this;
    const along = this.net.sample(road, this.s);
    const s = this.s + dx * along.dx + dz * along.dz;
    const { end } = this.scenario;
    const toEnd = road.length - s;
    if (road.type === 'ramp') return { move: 'merge', text: 'Speed up, signal and merge left', feet: toEnd * FEET };
    const a = road.accel;
    if (a && s < a.end) return { move: 'merge', text: 'Signal and merge left', feet: (a.end - s) * FEET };
    if (this.scenario.park && this.leg === end.road) {
      const feet = end.s - s;
      return { move: 'park', text: 'Parallel park in the marked space', feet: feet > 0 ? feet * FEET : null };
    }
    if (this.leg === end.road) return { move: 'straight', text: 'Drive to the finish', feet: Math.max(0, end.s - s) * FEET };
    const { node } = road.ends[1];
    const move = turnDirection(headingOf(this.net.sample(road, road.length)), headingOf(this.net.sample(nextRoad, 0)));
    const toLine = toEnd - this.net.stopSetback(node) - CAR.front;
    const at = node.control === 'signal' ? 'at the light' : 'at the stop sign';
    if (nextRoad.name) {
      const text = move === 'straight' ? `Go straight on ${nextRoad.name}` : `Turn ${move} onto ${nextRoad.name}`;
      return { move, text, feet: Math.max(0, toLine) * FEET };
    }
    const text = move === 'straight' ? `Go straight ${at}` : `Turn ${move} ${at}`;
    return { move, text, feet: Math.max(0, toLine) * FEET };
  }

  /**
   * The next signal the route calls for, or null: { id, side, look, before, dist }.
   * look: it is a lane change, so the blind spot matters too. dist: m left to do it in.
   */
  plan(place) {
    const { road, nextRoad } = this;
    if (place?.type !== 'road' || place.road !== road.id || place.dir < 0) return null;
    const { s, lane } = place;
    const change = (kind, side, before, dist) => (dist > 0 ? { id: `${road.id}:${kind}`, side, look: true, before, dist } : null);
    if (road.type === 'ramp') return { id: `${nextRoad.id}:merge`, side: 'left', look: true, before: 'merging', dist: road.length - s };
    if (road.accel && lane === road.lanes) return { id: `${road.id}:merge`, side: 'left', look: true, before: 'merging', dist: 0 };
    const { work } = road;
    if (work?.divided && lane === road.lanes - 1 && s < work.shut[0]) return change('closure', 'left', 'merging', Math.max(1, work.taper - s));
    const van = road.vans?.find((v) => v.lane === lane && v.s - v.length / 2 > s);
    if (van) return change(`van-${van.s}`, 'left', 'passing the van', van.s - van.length / 2 - s);
    if (this.leg >= this.scenario.end.road || !road.ends[1]) return null;
    const turn = turnDirection(headingOf(this.net.sample(road, road.length)), headingOf(this.net.sample(nextRoad, 0)));
    if (turn !== 'left' && turn !== 'right') return null;
    const { toStopLine } = place;
    if (turn === 'left' && road.bays && lane !== -1) return change('bay', 'left', 'the turn lane', Math.max(1, road.length - s - BAY));
    const wrongLane = lane >= 0 && lane !== null && (turn === 'left' ? !road.bays && lane > 0 : lane < road.lanes - 1);
    if (wrongLane && toStopLine > 30) return change('lane', turn, 'changing lanes', toStopLine - 30);
    return { id: `${road.id}:turn`, side: turn, look: false, before: null, dist: toStopLine };
  }

  /** Pose for the reset key: the nearest route lane, or before the turn that was missed. */
  resetPose(x, z) {
    const { road, net } = this;
    let s = Math.max(12, road.length - 70);
    let lane = road.lanes - 1;
    if (!this.offRoute) {
      const here = net.near(x, z).find((hit) => hit.road === road);
      s = Math.min(here ? here.s : this.s, road.length - (road.ends[1] ? 30 : 4));
      if (here && !road.oneWay) {
        const across = (here.lat - road.med) / 3.7;
        const last = road.accel && s > road.accel.from && s < road.accel.taper ? road.lanes : road.lanes - 1;
        lane = Math.min(last, Math.max(0, Math.floor(across)));
      }
    }
    // For another go at the parking space, start behind it.
    if (this.scenario.park && this.leg === this.scenario.end.road) s = this.scenario.end.s - 24;
    // Never inside a coned-off lane: go back to the flagger.
    const { work } = road;
    if (work && s > work.line - 8 && s < work.end + 4) {
      s = work.line - 25;
      if (work.divided) lane = 0;
    }
    return net.lanePose(road, Math.max(12, s), 1, lane);
  }
}

const headingOf = (p) => ({ x: p.dx, z: p.dz });
