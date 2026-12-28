// Free Cruise: the whole four-state map with no route, no score and no end. Says what lies ahead, notices when the car
// is parked at a stop, and finds the way back to the road. Pure logic; stands in for a Trip (see route.js).
import { stateAt, STATE_NAMES } from './network.js';
import { AISLE, CROSSOVER } from './stops.js';

const FEET = 3.28084;
const PARKED = 0.6; // s at rest
const STILL = 0.15; // m/s
const LOST = 170; // m from any road
const AHEAD = 1000; // m from which a stop is announced
const EXIT_AHEAD = 900; // and the exit into Atlanta
export const LOT_LIMIT = 15; // mph

/** from: a stop to start in, or { road, s, dir }: see QuickDrive.start(). Without it, the first welcome center. */
export const cruiseScenario = (from = null) => ({ id: 'CRUISE', name: 'Free Cruise', free: true, start: { road: 0, s: 0 }, from });

export class CruiseTrip {
  constructor(net, scenario) {
    Object.assign(this, { net, scenario, finished: false });
    this.stop = null; // the one the car is in, parked or not
    this.parked = false;
    this.rest = 0;
    this.lost = false;
    this.road = null;
    this.place = null;
  }

  /** In a stop's lane, pointing at the way out; or in the right lane of a road, clear of whatever closes it. */
  get startPose() {
    const { net, scenario: { from } } = this;
    if (!from?.road || from.stop) return inside(from?.stop ?? net.stops[0], -4);
    const at = net.lanePose(from.road, from.s, from.dir, from.road.lanes - 1);
    return this.resetPose(at.x, at.z, { x: at.dx, z: at.dz });
  }

  /** place: from RoadNetwork.locate(); car: { x, z, speed }. */
  update(place, { x, z, speed }, dt) {
    const { net } = this;
    this.stop = net.stops.find((stop) => stop.holds(x, z)) ?? null;
    this.rest = this.stop?.parks(x, z) && Math.abs(speed) < STILL ? this.rest + dt : 0;
    this.parked = this.rest > PARKED;
    this.at = { x, z };
    if (place) this.place = this.stop ? null : place;
    this.lost = !place && !this.stop && net.clearance(x, z) > LOST;
  }

  plan() { return null; }

  get instruction() { return this.instructionAt(0, 0); }

  /** dx, dz: where the car is drawn, relative to its place at the last update(). */
  instructionAt(dx, dz) {
    const { net, stop, place, at } = this;
    if (stop) return { move: 'park', text: stop.name, feet: null };
    const cruising = { move: 'straight', text: `Cruising in ${STATE_NAMES[at ? stateAt(at.x, at.z) : 'MS']}`, feet: null };
    if (place?.type !== 'road' || place.wrongWay) return cruising;
    const road = net.road[place.road];
    const { dir } = place;
    const s = place.s + (dx * place.heading.x + dz * place.heading.z) * dir;
    const ahead = (to) => (to - s) * dir;
    const next = net.stops.filter((o) => o.road === road && o.serves(dir) && ahead(o.entry(dir)) > -4)
      .sort((a, b) => ahead(a.entry(dir)) - ahead(b.entry(dir)))[0];
    if (next && ahead(next.entry(dir)) < AHEAD) {
      const right = dir === next.side;
      return { move: right ? 'right' : 'left', text: `${next.name} on the ${right ? 'right' : 'left'}`, feet: Math.max(0, ahead(next.entry(dir))) * FEET };
    }
    if (road.exit && dir > 0) { // the way into town
      const { s: from, apart } = road.exit;
      if (ahead(from + apart) > 0 && ahead(from) < EXIT_AHEAD) return { move: 'right', text: 'Exit Right \u2192 Downtown Atlanta', feet: Math.max(0, ahead(from)) * FEET };
    }
    if (road.beside) return { move: 'straight', text: 'Downtown Atlanta. Slow down for the lights', feet: Math.max(0, ahead(road.length)) * FEET };
    if (road.city && !road.stub) return { ...cruising, text: `Atlanta, ${road.name}` };
    const end = closedEnd(road, dir);
    if (end !== null) {
      const gap = road.id === CROSSOVER.road ? (CROSSOVER.from + CROSSOVER.to) / 2 : null;
      if (gap !== null && ahead(gap) > -4) { if (ahead(gap) < 500) return { move: 'left', text: 'Road closed ahead. Turn around at the gap in the median', feet: ahead(gap) * FEET }; }
      else if (road.id === CROSSOVER.road || ahead(end) < road.length) return { move: 'back', text: 'Road closed ahead. Turn around', feet: null };
    }
    return cruising;
  }

  /** The nearest lane, the way the car points; clear of work zones, trains and closed ends. heading: { x, z }. */
  resetPose(x, z, heading) {
    const { net } = this;
    const inStop = net.stops.find((stop) => stop.holds(x, z));
    if (inStop) return inside(inStop, inStop.local(x, z).a);
    let best = null;
    for (const road of net.roads) {
      if (road.city && road.stub) continue; // too short to stand in
      for (const p of road.points) {
        const d = (p.x - x) ** 2 + (p.z - z) ** 2;
        if (!best || d < best.d) best = { d, road, p };
      }
    }
    const { road, p } = best;
    let dir = road.oneWay || heading.x * p.dx + heading.z * p.dz >= 0 ? 1 : -1;
    const across = ((x - p.x) * -p.dz + (z - p.z) * p.dx) * dir;
    // On a divided road the way is given by the half the car is on; it may point anywhere after a crash.
    if (road.med && !road.oneWay && across < -road.med) dir = -dir;
    let lane = road.lanes - 1; // the right one
    let s = Math.min(road.length - (road.ends[1] ? 32 : 60), Math.max(road.ends[0] ? 32 : 60, p.s));
    const end = closedEnd(road, dir);
    if (end !== null && Math.abs(end - s) < 90) dir = -dir; // no use facing the barricade
    const { work, rail } = road;
    if (work && s > work.line - 8 && s < work.end + 10) {
      if (dir > 0) { s = work.line - 25; if (work.divided) lane = 0; }
      else if (!work.divided) s = work.back + 25;
    }
    if (rail && s > rail.line - 14 && s < rail.back + 14) s = dir > 0 ? rail.line - 25 : rail.back + 25;
    return net.lanePose(road, s, dir, lane);
  }
}

/** In a stop's aisle, pointing at the way out. */
function inside(stop, a) {
  const most = stop.half - stop.gate - 4;
  return { ...stop.at(Math.max(-most, Math.min(most, a)), AISLE), dx: stop.ax, dz: stop.az };
}

/** s of the barricade a driver in direction dir comes to, or null. */
function closedEnd(road, dir) {
  if (road.type === 'ramp' || road.ends[dir > 0 ? 1 : 0]) return null;
  return dir > 0 ? road.length : 0;
}
