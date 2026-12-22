// Exam scenarios and trip progress: where to start, what comes next, when it ends.
import { STATE_NAMES } from './network.js';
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

  /** Next examiner instruction: { move: 'left'|'right'|'straight'|'merge'|'back', text, feet }. */
  get instruction() {
    if (this.offRoute) return { move: 'back', text: 'Off the test route. Press R to go back', feet: null };
    if (this.wrongWay) return { move: 'back', text: 'Wrong way. Turn around or press R', feet: null };
    const { road, nextRoad, s } = this;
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
    const at = node.control === 'signal' ? 'at the light' : 'at the stop sign';
    if (nextRoad.name) {
      const text = move === 'straight' ? `Go straight on ${nextRoad.name}` : `Turn ${move} onto ${nextRoad.name}`;
      return { move, text, feet: (toEnd - this.net.stopSetback(node)) * FEET };
    }
    const text = move === 'straight' ? `Go straight ${at}` : `Turn ${move} ${at}`;
    return { move, text, feet: (toEnd - this.net.stopSetback(node)) * FEET };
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
