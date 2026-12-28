// Downtown: a flat 4 by 4 grid of streets, and everything in it that tests a driver:
// people on crosswalks, delivery vans, a school zone and the parking space. No rendering, no grading.
import { RoadNetwork, LANE } from './network.js';
import { CAR, longer, vehicleOf, wider } from './garage.js';
import { inTheWay } from './traffic.js';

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

// ---------------------------------------------------------------- crosswalks

export const ARMS = { N: { x: 0, z: -1 }, E: { x: 1, z: 0 }, S: { x: 0, z: 1 }, W: { x: -1, z: 0 } };
const across = (arm) => ({ x: -ARMS[arm].z, z: ARMS[arm].x });
const BAND = HALF + 2.8; // centre of a crosswalk from the middle of the intersection
const BAND_HALF = 1.4;
const WAIT_AT = PAVED + 1.1; // where people stand on the sidewalk
const LOOKS = 1.1; // s that someone looks left and right at the curb before they cross
const CAUTIOUS = 15; // m: with a car moving this near, they stay on the curb
const PER_CORNER = 4; // people around each intersection
const WAITED = 12; // s a driver's courtesy is remembered

/** Point on a crosswalk: lat metres across the street, along its depth by off. */
export function crosswalkPoint(node, arm, lat, off = 0) {
  const a = ARMS[arm];
  const l = across(arm);
  return { x: node.x + a.x * (BAND + off) + l.x * lat, z: node.z + a.z * (BAND + off) + l.z * lat };
}

const PARK_TRIES = 3;
const ROOM_BEHIND = 18; // m kept free behind the space, for backing up
const PARK_HOLD = 1; // s at rest inside the lines

export class CityHazards {
  constructor(net, traffic, rng = Math.random) {
    this.net = net;
    this.traffic = traffic;
    this.rng = rng;
    this.weather = { cloud: 0, rain: 0, wet: 0, raining: false };
    this.grip = 1;
    this.vans = net.roads.flatMap((road) => (road.vans ?? []).map((v, i) => ({ ...v, id: `${road.id}:${i}`, road })));
    this.reset();
  }

  reset() {
    this.peds = [];
    this.time = 0;
    this.stood = 9;
    this.on = new Set(); // crosswalks the student's car is touching
    this.waited = new Map(); // crosswalk -> when the student last had to wait there
    this.event = null;
    this.warned = null;
    this.van = null;
    this.parking = null;
    this.park = { tries: 0, engaged: false, still: 0, inside: false, result: null, reported: false };
    this.traffic.closed = this.traffic.closedAt = null;
    let id = 0;
    for (const node of this.net.nodes) {
      for (let i = 0; i < PER_CORNER; i++) {
        const ped = {
          id: `ped-${id++}`, what: 'a pedestrian', length: 0.5, width: 0.5, node, arm: 'NESW'[(i + node.x / 130 | 0) % 4], side: i % 2 ? 1 : -1,
          state: 'wait', going: null, pace: 1.4 + this.rng() * 0.25, off: (this.rng() - 0.5) * 1.8, lat: 0, v: 0, y: LEVEL + CURB, inRoad: false, look: this.rng(),
        };
        ped.lat = ped.side * WAIT_AT;
        this.move(ped);
        ped.prev = { x: ped.x, y: ped.y, z: ped.z };
        this.peds.push(ped);
      }
    }
    this.traffic.peds = this.peds;
  }

  get movers() { return this.peds; }
  strike(id) { const ped = this.peds.find((p) => p.id === id); if (ped) ped.struck = true; }
  get done() { return this.park.result !== null; }

  update(dt, player) {
    this.time += dt;
    this.event = null;
    this.stood = player.speed < 0.5 ? this.stood + dt : 0; // s that the student's car has been standing
    for (const ped of this.peds) this.updatePed(ped, dt, player);
    this.watchCrosswalks(player);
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

  /** For practice: everyone at this intersection keeps to these two crosswalks, one on each side. */
  gather({ node, arms }) {
    this.peds.filter((p) => p.node === node).forEach((ped, i) => {
      Object.assign(ped, { arm: arms[i >> 1], side: i % 2 ? 1 : -1, state: 'wait', going: null, stays: true });
      ped.lat = ped.side * WAIT_AT;
      this.move(ped);
      ped.prev = { x: ped.x, y: ped.y, z: ped.z };
    });
  }

  // -------------------------------------------------------------- people

  move(ped) {
    const l = across(ped.arm);
    Object.assign(ped, crosswalkPoint(ped.node, ped.arm, ped.lat, ped.off));
    ped.ux = -ped.side * l.x; // the way they walk
    ped.uz = -ped.side * l.z;
    ped.heading = Math.atan2(ped.uz, ped.ux);
  }

  updatePed(ped, dt, player) {
    ped.prev = { x: ped.x, y: ped.y, z: ped.z };
    ped.v = 0;
    ped.checks = false;
    ped.watch = Math.hypot(player.x - ped.x, player.z - ped.z) < 32 ? player : null;
    if (ped.struck) return;
    if (ped.state === 'corner') { this.roundCorner(ped, dt); return; }
    if (ped.state === 'wait') {
      const sign = this.net.lights.walk(ped.node, ped.arm);
      if (sign !== 'walk') { ped.going = null; return; }
      if (ped.going === null) { // each person decides once per WALK; near the student most of them go
        const close = Math.hypot(player.x - ped.node.x, player.z - ped.node.z) < 80;
        ped.going = this.rng() < (close ? 0.95 : 0.6) ? LOOKS * 0.7 + this.rng() * 1.6 : Infinity;
      }
      ped.going -= dt;
      ped.checks = ped.going < LOOKS && ped.going > 0;
      if (ped.going > 0 || this.carComing(ped, player)) return;
      ped.state = 'cross';
    }
    if (this.blocked(ped, player)) return;
    ped.v = ped.pace;
    ped.lat -= ped.side * ped.pace * dt;
    ped.inRoad = Math.abs(ped.lat) < PAVED;
    ped.y = LEVEL + (ped.inRoad ? 0 : CURB);
    this.move(ped);
    if (ped.lat * ped.side > -WAIT_AT) return;
    ped.side = -ped.side;
    ped.state = 'wait';
    ped.going = Infinity;
    this.move(ped);
    if (!ped.stays && this.rng() < 0.4) this.startCorner(ped);
  }

  /** Go round the corner to the crosswalk of the other street. */
  startCorner(ped) {
    const a = ARMS[ped.arm];
    const l = across(ped.arm);
    const arm = Object.keys(ARMS).find((k) => ARMS[k].x === l.x * ped.side && ARMS[k].z === l.z * ped.side);
    const l2 = across(arm);
    const side = l2.x * a.x + l2.z * a.z;
    ped.goal = { arm, side, lat: side * WAIT_AT, ...crosswalkPoint(ped.node, arm, side * WAIT_AT, ped.off) };
    ped.state = 'corner';
  }

  roundCorner(ped, dt) {
    const { goal } = ped;
    const dx = goal.x - ped.x;
    const dz = goal.z - ped.z;
    const left = Math.hypot(dx, dz);
    if (left < 0.1) {
      Object.assign(ped, { arm: goal.arm, side: goal.side, lat: goal.lat, state: 'wait', going: Infinity });
      this.move(ped);
      return;
    }
    const step = Math.min(left, ped.pace * dt);
    ped.v = ped.pace;
    ped.x += (dx / left) * step;
    ped.z += (dz / left) * step;
    ped.heading = Math.atan2(dz, dx);
  }

  /** Nobody steps off the curb right in front of a moving car. */
  carComing(ped, { x, z, dx, dz, speed }) {
    if (speed < 1 && this.stood > 1) return false; // it waits for them
    const mid = crosswalkPoint(ped.node, ped.arm, 0);
    const ahead = (mid.x - x) * dx + (mid.z - z) * dz;
    if (ahead > -3 && Math.hypot(mid.x - x, mid.z - z) < CAUTIOUS) return true;
    return ahead > -3 && ahead < 5 + speed * 2.2 && Math.abs((mid.z - z) * dx - (mid.x - x) * dz) < PAVED + 2;
  }

  /** Stop rather than walk into the side of a car. */
  blocked(ped, player) {
    const x = ped.x + ped.ux * 0.8;
    const z = ped.z + ped.uz * 0.8;
    const inside = (c, dx, dz, length, width) => {
      const rx = x - c.x;
      const rz = z - c.z;
      return Math.abs(rx * dx + rz * dz) < length / 2 + 0.4 && Math.abs(rz * dx - rx * dz) < width / 2 + 0.4;
    };
    if (inside(player, player.dx, player.dz, CAR.length, CAR.width)) return true;
    return this.traffic.cars.some((c) => Math.abs(c.x - x) < 6 && Math.abs(c.z - z) < 6 && inside(c, Math.cos(c.heading), Math.sin(c.heading), c.length, c.width));
  }

  /** The student drives onto a crosswalk: was anybody on it? */
  watchCrosswalks({ x, z, dx, dz }) {
    this.warned = null;
    for (const node of this.net.nodes) {
      if (Math.abs(node.x - x) > 45 || Math.abs(node.z - z) > 45) continue;
      for (const arm of 'NESW') {
        const key = node.id + arm;
        const a = ARMS[arm];
        const l = across(arm);
        const along = (x - node.x) * a.x + (z - node.z) * a.z;
        const lat = (x - node.x) * l.x + (z - node.z) * l.z;
        const facing = dx * a.x + dz * a.z;
        const reach = Math.abs(facing) * CAR.front + Math.sqrt(Math.max(0, 1 - facing * facing)) * CAR.half;
        const touching = Math.abs(along - BAND) < BAND_HALF + reach && Math.abs(lat) < PAVED + 0.5;
        const conflict = this.peds.some((p) => p.node === node && p.arm === arm && inTheWay(p, x, z));
        const gap = (BAND - along) * Math.sign(facing) - reach - BAND_HALF;
        if (!touching && conflict && Math.abs(lat) < PAVED && Math.abs(facing) > 0.5 && gap > -0.5 && gap < 14) {
          this.waited.set(key, this.time);
          this.warned = key;
        }
        if (!touching) { this.on.delete(key); continue; }
        if (this.on.has(key)) continue;
        this.on.add(key);
        if (conflict) this.event = { yielded: false };
        else if (this.time - (this.waited.get(key) ?? -Infinity) < WAITED) this.event = { yielded: true };
        this.waited.delete(key);
      }
    }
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
