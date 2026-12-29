// Downtown: a flat 4 by 4 grid of streets, and everything in it that tests a driver:
// people on crosswalks, delivery vans, a school zone and the parking space. No rendering, no grading.
import { RoadNetwork, LANE } from './network.js';
import { CAR, longer, vehicleOf, wider } from './garage.js';
import { Walkers } from './walkers.js';

export { ARMS, crosswalkPoint } from './walkers.js';

export const LEVEL = 2; // m, height of the streets
export const CURB = 0.15;
const HALF = 13; // half-size of an intersection
export const STUB = 45; // m of closed-off street outside the grid
export const PAVED = LANE + 2.5; // centreline to curb on every street

export const COLUMNS = { A: 2000, B: 2130, C: 2260, D: 2390 }; // metres east
export const ROWS = { 1: 0, 2: 120, 3: 240, 4: 360 }; // metres north
const NAMES = {
  A: 'Magnolia Ave', B: 'Church St', C: 'Depot St', D: 'Pecan Ave', 1: 'Main St', 2: 'Cotton St', 3: 'Court St', 4: 'School St',
};
/** Direction of travel on the one-way streets, as [east, north]. The rest run both ways. */
const ONE_WAY = { B: [0, 1], C: [0, -1], 2: [-1, 0], 3: [1, 0] };

const ROUTE = ['D1-C1', 'C1-B1', 'B1-B2', 'B2-B3', 'B3-C3', 'C3-D3', 'D3-D4', 'D4-C4', 'C4-B4', 'B4-A4', 'A4-A3', 'A3-A2', 'A2-A1', 'A1-B1'];
const OTHERS = ['D2-C2', 'C2-B2', 'B2-A2', 'A3-B3', 'B3-B4', 'C4-C3', 'C3-C2', 'C2-C1', 'D1-D2', 'D2-D3'];

const VANS = [{ road: 'B1-B2', s: 64 }, { road: 'B3-C3', s: 66 }];
export const VAN = { length: 6, width: 2.05 };
/** The marked space, in metres along Main St, longer for a pickup. Parked cars stand just outside each end. */
const BAY = { road: 'A1-B1', from: 55.6, to: 63.6 };
const NEIGHBOUR = vehicleOf('toyota-corolla');

function buildMap() {
  const nodes = {};
  for (const [c, x] of Object.entries(COLUMNS)) for (const [r, n] of Object.entries(ROWS)) nodes[c + r] = { at: [x, n], control: 'signal' };
  const street = (a, b) => (a[0] === b[0] ? a[0] : a[1]); // the column or row two corners share
  const towards = (a, b) => {
    const [ax, an] = nodes[a].at;
    const [bx, bn] = nodes[b].at;
    return ax === bx ? (bn > an ? 'N' : 'S') : bx > ax ? 'E' : 'W';
  };
  const block = (id) => {
    const [a, b] = id.split('-');
    const line = street(a, b);
    const type = ONE_WAY[line] ? 'oneway' : 'street';
    const vans = VANS.filter((v) => v.road === id).map((v) => ({ ...VAN, s: v.s, lane: 1 }));
    return {
      id, type, name: NAMES[line], from: `${a}.${towards(a, b)}`, to: `${b}.${towards(b, a)}`,
      limits: [[0, type === 'oneway' ? 25 : 30]], ...(vans.length && { vans }), ...(id === 'B2-B3' && { noTurnOnRed: true }),
      ...(id === 'C4-B4' && { limits: [[0, 30], [10, 20], [94, 30]], school: { from: 10, to: 94 } }),
    };
  };
  const used = new Set([...ROUTE, ...OTHERS].flatMap((id) => { const { from, to } = block(id); return [from, to]; }));
  const stubs = [];
  for (const [id, { at: [x, n] }] of Object.entries(nodes)) {
    for (const [arm, [e, u]] of Object.entries({ N: [0, 1], E: [1, 0], S: [0, -1], W: [-1, 0] })) {
      if (used.has(`${id}.${arm}`)) continue;
      const line = e ? id[1] : id[0];
      const flow = ONE_WAY[line];
      const inward = flow && flow[0] * e + flow[1] * u < 0;
      const far = [x + e * (HALF + STUB), n + u * (HALF + STUB)];
      stubs.push({
        id: `${id}-${arm}`, type: flow ? 'oneway' : 'street', name: NAMES[line], stub: true, limits: [[0, 25]],
        ...(inward ? { start: far, to: `${id}.${arm}` } : { from: `${id}.${arm}`, end: far }),
      });
    }
  }
  return {
    nodes, half: { signal: HALF }, level: LEVEL, route: ROUTE.map(block), others: [...OTHERS.map(block), ...stubs],
    sealed: true, // traffic keeps circulating inside the grid
    cars: 15, spawnMin: 150,
  };
}

export class CityNetwork extends RoadNetwork {
  constructor() {
    super(buildMap());
    this.bay = { ...BAY, road: this.road[BAY.road], left: LANE - 0.05, right: PAVED, lat: LANE + 1.35, neighbour: NEIGHBOUR };
    this.fit();
  }

  /** Make the parking space the right length for the student's vehicle. */
  fit() {
    const { bay } = this;
    bay.to = BAY.to + longer();
    bay.cars = [bay.from - 0.35 - NEIGHBOUR.front, bay.to + 0.35 + NEIGHBOUR.front]; // the parked neighbours
  }

  gradeRoads() { for (const road of this.roads) for (const p of road.points) p.h = LEVEL; }
  buildTerrain() {}

  onAsphalt(x, z) {
    const reach = HALF + STUB;
    const [x0, x1, n0, n1] = [COLUMNS.A - reach, COLUMNS.D + reach, ROWS[1] - reach, ROWS[4] + reach];
    if (x < x0 || x > x1 || -z < n0 || -z > n1) return false;
    if (Object.values(COLUMNS).some((c) => Math.abs(x - c) <= PAVED) || Object.values(ROWS).some((n) => Math.abs(-z - n) <= PAVED)) return true;
    return this.nodes.some((node) => Math.abs(x - node.x) < HALF && Math.abs(z - node.z) < HALF && this.pavedNode(node, x, z));
  }

  height = (x, z) => (this.onAsphalt(x, z) ? LEVEL : LEVEL + CURB);

  locate(x, z, fwd) {
    const place = super.locate(x, z, fwd);
    if (place) place.curb = true;
    return place;
  }
}

const PARK_TRIES = 3;
const ROOM_BEHIND = 18; // m kept free behind the space, for backing up
const PARK_HOLD = 1; // s at rest inside the lines

export class CityHazards extends Walkers {
  constructor(net, traffic, rng = Math.random) {
    super(net, traffic, net.nodes, rng);
    this.weather = { cloud: 0, rain: 0, wet: 0, raining: false };
    this.grip = 1;
    this.vans = net.roads.flatMap((road) => (road.vans ?? []).map((v, i) => ({ ...v, id: `${road.id}:${i}`, road })));
    this.reset();
  }

  reset() {
    this.settle();
    this.van = null;
    this.parking = null;
    this.park = { tries: 0, engaged: false, still: 0, inside: false, result: null, reported: false };
    this.traffic.closed = this.traffic.closedAt = null;
    this.traffic.peds = this.peds;
  }

  /** For Story Mode, as in Hazards: only the tries at parking are remembered. */
  keep() { const { tries, result, reported } = this.park; return { tries, result, reported }; }
  restore(kept) { Object.assign(this.park, kept); return null; }

  get movers() { return this.peds; }
  strike(id) { const ped = this.peds.find((p) => p.id === id); if (ped) ped.struck = true; }
  get done() { return this.park.result !== null; }

  update(dt, player) {
    this.walk(dt, player);
    const { place } = player;
    const near = place?.type === 'road' && place.dir > 0
      ? this.vans.find((v) => v.road.id === place.road && v.s - place.s < 50 && v.s - place.s > -v.length - 2) : null;
    this.van = near ?? null;
    this.updateParking(dt, player);
  }

  /** What the examiner needs to know this step. */
  noise() { return {}; } // no railroad downtown

  report() {
    return { crosswalk: this.event, van: this.van?.id ?? null, parking: this.parking };
  }

  // -------------------------------------------------------------- the parking test

  updateParking(dt, { x, z, dx, dz, speed, place }) {
    const { bay } = this.net;
    const { road } = bay;
    const onRoad = place?.type === 'road' && place.road === road.id;
    // Nobody follows the student onto the last block, so there is room to back up. It closes as the
    // student's front bumper crosses the line before the last turn.
    const lane = this.traffic.lane(road, 1, 0);
    const corner = road.ends[0];
    const before = this.net.route.at(-2);
    const turning = place?.type === 'node' ? place.node === corner.node.id : place?.road === before.id && place.dir > 0 && place.toStopLine < CAR.front;
    if (turning && !this.traffic.closed) this.traffic.close(lane, bay.from - ROOM_BEHIND);
    if (onRoad && place.dir > 0 && !this.traffic.closed) { // practice starts on the block itself
      this.traffic.close(lane, bay.from - ROOM_BEHIND);
      for (const c of [...this.traffic.cars]) if (c.path === lane && c.d < place.s) this.traffic.remove(c);
    }
    this.parking = null;
    if (this.park.reported || !onRoad) return;
    const o = net0(road);
    const s = (x - o.x) * o.dx + (z - o.z) * o.dz;
    if (s < bay.from - 25 || s > bay.to + 22) return;
    const at = (f, r) => ({ s: s + (dx * f - dz * r) * o.dx + (dz * f + dx * r) * o.dz, lat: (x - o.x + dx * f - dz * r) * -o.dz + (z - o.z + dz * f + dx * r) * o.dx });
    const body = [[CAR.front, CAR.half], [CAR.front, -CAR.half], [-CAR.front, CAR.half], [-CAR.front, -CAR.half]].map(([f, r]) => at(f, r));
    const [axle, tire] = [CAR.axle, CAR.track / 2 + 0.08];
    const wheels = [[axle, tire], [axle, -tire], [-axle, tire], [-axle, -tire]].map(([f, r]) => at(f, r));
    const within = (c, m) => c.s > bay.from + m && c.s < bay.to - m && c.lat > bay.left + m - wider() && c.lat < bay.right - m;
    const p = this.park;
    p.inside = body.every((c) => within(c, -0.05));
    if (body.some((c) => within(c, 0.35))) p.engaged = true;
    else if (p.engaged && !body.some((c) => within(c, 0))) { // drove right out again
      p.engaged = false;
      p.tries++;
    }
    p.still = p.inside && Math.abs(speed) < 0.15 ? p.still + dt : 0;
    p.result = p.still >= PARK_HOLD ? 'parked' : p.tries >= PARK_TRIES ? 'failed' : null;
    p.reported = p.result !== null;
    this.parking = { curb: wheels.some((c) => c.lat > bay.right), result: p.result };
  }

  // -------------------------------------------------------------- what to tell the driver

  advice(place) {
    if (this.warned) return { kind: 'stop', text: 'Pedestrian crossing. Stop and wait' };
    if (place?.type !== 'road') return null;
    if (place.wrongWay) return { kind: 'stop', text: 'ONE WAY street. Turn around or press R' };
    if (this.parking) {
      const { tries, inside } = this.park;
      if (inside) return { kind: 'warn', text: 'In the space. Stop and hold' };
      return { kind: 'warn', text: `Stop beside the front car, then back in. Try ${tries + 1} of ${PARK_TRIES}` };
    }
    if (place.school) return { kind: 'warn', text: 'School zone, 20 mph. Speeding costs double' };
    if (this.van && this.van.s > place.s && place.lane === this.van.lane) return { kind: 'warn', text: 'Van in your lane. Signal left and pass' };
    if (place.noTurnOnRed && place.toStopLine < 60 && place.light === 'red') return { kind: 'stop', text: 'NO TURN ON RED. Wait for green' };
    return null;
  }
}

const net0 = (road) => road.points[0]; // Main St is straight, so its first point gives the axes
