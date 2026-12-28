// AI traffic: lane-following cars that keep their distance, take turns at 4-way
// stops, obey the lights and make room for merging. Pure logic, no rendering.
import { BAY, LANE, stateAt, stateWeights, wetMargin } from './network.js';
import { CITY } from './cityplan.js';
import { turnDirection } from './rules.js';
import { CAR, PAINTS, pickVehicle, trafficKind } from './garage.js';

/** How many cars live around the player in each state. */
const DENSITY = { MS: 8, AL: 10, TN: 20, GA: 26 };
const SPAWN_MIN = 330; // m from the player, beyond easy sight
const SPAWN_MAX = 560;
const DESPAWN = 640;

/** Traffic Frenzy: how many there are then, how near they start, and what some of them are like. */
const RUSH = { cars: { MS: 38, AL: 40, TN: 50, GA: 50 }, near: 280, behind: 170, far: 460, gone: 520, apart: 18, sameRoad: 0.85, sameWay: 0.7 };
const MOODS = [['cutter', 0.16], ['braker', 0.1], ['tailer', 0.14], ['weaver', 0.14]]; // share of the drivers
const SCARE = [11, 24]; // s from one bad surprise to the next
const WARNED = 4; // s that the student is told about it

const ACCEL = 1.7; // m/s²
const COMFORT = 2.2; // m/s², everyday braking
const HARDEST = 7.5; // m/s², emergency braking
const HEADWAY = 1.4; // s behind the car in front
const STANDSTILL = 2.2; // m left between stopped cars
const LANE_CHANGE_TIME = 2.8; // s
const PLAYER_PATIENCE = 7; // s that a car waits for a hesitant player at a 4-way
const TIE = 0.5; // s: two cars that stop this close together arrived at the same time
const TURN_GAP = 8.5; // s of clear road an AI driver wants before a left turn across it
const APPROACH = 260; // m from an intersection at which an oncoming car starts to matter
const CUT_OFF = 2; // s: an oncoming car this close has to brake for whoever is in its way
const CUT_OFF_GAP = 8; // m, the same for a car already inside a 4-way
export const OPPOSITE = { N: 'S', S: 'N', E: 'W', W: 'E' };
const RIGHT = { S: 'E', E: 'N', N: 'W', W: 'S' }; // arm on the right of a driver who comes in from the key

/** 4-way stop: does a go before b? Each is { arrived, arm }. */
function precedes(a, b) {
  if (Math.abs(a.arrived - b.arrived) > TIE) return a.arrived < b.arrived;
  if (RIGHT[b.arm] === a.arm) return true;
  if (RIGHT[a.arm] === b.arm) return false;
  return a.arrived < b.arrived;
}

/** A short log truck: slow to pull away and long to get past. */
export const TRUCK = { kind: 'truck', length: 12, width: 2.45, accel: 0.75 };
const TRUCK_SHARE = 0.25; // of oncoming spawns on the 55 mph two-lanes

/** Is a walker in, or about to reach, the line of a car at (x, z)? */
export function inTheWay(ped, x, z) {
  if (!ped.inRoad) return false;
  const ahead = (x - ped.x) * ped.ux + (z - ped.z) * ped.uz; // m the walker still has to go
  return ahead > -1.7 && ahead < 4.6;
}

const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
const smooth = (t) => t * t * (3 - 2 * t);
const MPH = 2.236936;

export class Traffic {
  constructor(net, rng = Math.random) {
    this.net = net;
    this.rng = rng;
    this.cars = [];
    this.time = 0;
    this.nextId = 1;
    this.rush = false; // Traffic Frenzy
    this.most = Infinity; // cars that this device can take
    this.scare = null; // what somebody has just done: { kind, until }
    this.nextScare = this.nextTail = 0;
    this.wet = false; // rain: everyone drives slower
    this.deer = []; // animals on or near the road
    this.peds = []; // people on foot (see city.js)
    this.closed = null; // a lane nobody may turn into for now
    this.closedAt = null; // m along it where anyone already turning in waits, behind the player
    this.cutOff = null; // 'oncoming' or 'fourWay' in the step the player takes someone's turn
    this.entry = null; // how the player came into the intersection they are in
    this.buildPaths();
    this.stops = new Map(net.nodes.filter((n) => n.control === 'stop').map((n) => [n, { queue: [], granted: null, player: null }]));
  }

  // ---------------------------------------------------------------- paths

  /**
   * Lane paths run along a road in one direction; links cross an intersection.
   * Both have { length } and are followed by distance d.
   */
  buildPaths() {
    const { net } = this;
    this.paths = [];
    const byKey = new Map();
    const key = (road, dir, lane) => `${road.id}:${dir}:${lane}`;
    for (const road of net.roads) {
      for (const dir of road.oneWay ? [1] : [1, -1]) {
        const end = road.ends[dir > 0 ? 1 : 0];
        const lanes = Array.from({ length: road.lanes }, (_, i) => i);
        if (road.bays && end) lanes.unshift(-1);
        if (road.accel && dir > 0) lanes.push(road.lanes);
        for (const lane of lanes) {
          const path = { road, dir, lane, end, length: road.length, offset: net.laneOffset(road, lane), links: [] };
          this.paths.push(path);
          byKey.set(key(road, dir, lane), path);
        }
      }
    }
    this.lane = (road, dir, lane) => byKey.get(key(road, dir, lane));

    for (const from of this.paths) {
      const { road, end, lane } = from;
      if (!end || lane >= road.lanes) continue;
      const signal = end.node.control === 'signal';
      const a = this.pose(from, from.length);
      for (const [arm, { road: out, end: outEnd }] of Object.entries(end.node.arms)) {
        const dir = outEnd === 0 ? 1 : -1;
        if (arm === end.arm || (out.oneWay && dir < 0) || (out.stub && (net.map.sealed || out.city))) continue;
        const probe = this.pose(this.lane(out, dir, 0), 0);
        const move = turnDirection({ x: a.dx, z: a.dz }, { x: probe.dx, z: probe.dz });
        const rightmost = lane === road.lanes - 1;
        let target = null;
        if (move === 'right' && rightmost) target = out.lanes - 1;
        // Without a turn bay, AI drivers only turn left where nobody can come the other way.
        const opposite = end.node.arms[OPPOSITE[end.arm]].road;
        const freeLeft = lane === 0 && !road.bays && (net.map.sealed || road.city) && (road.oneWay || opposite.stub);
        if (move === 'left' && (signal ? lane === -1 || freeLeft : lane === 0)) target = 0;
        if (move === 'straight' && lane >= 0) {
          if (road.lanes === out.lanes) target = lane;
          else if (road.type === 'freeway' || out.type === 'freeway') target = lane < out.lanes ? lane : null; // a third lane only turns right
          else if (rightmost) target = out.lanes - 1;
        }
        if (target !== null) from.links.push(this.buildLink(from, this.lane(out, dir, target), move, end.node));
      }
      if (road.city && !from.links.length) { // at the edge of town both lanes turn the same way
        for (const [arm, { road: out, end: outEnd }] of Object.entries(end.node.arms)) {
          if (arm === end.arm || out.stub || (out.oneWay && outEnd !== 0) || arm === OPPOSITE[end.arm]) continue;
          const to = this.lane(out, outEnd === 0 ? 1 : -1, Math.min(lane, out.lanes - 1));
          const probe = this.pose(to, 0);
          from.links.push(this.buildLink(from, to, turnDirection({ x: a.dx, z: a.dz }, { x: probe.dx, z: probe.dz }), end.node));
        }
      }
    }
    // The ramp flows straight into the acceleration lane.
    const { interstate } = net.road;
    if (interstate) {
      this.accelLane = this.lane(interstate, 1, interstate.lanes);
      const ramp = this.lane(net.road['on-ramp'], 1, 0);
      ramp.links.push({ to: this.accelLane, entry: interstate.accel.from, length: 0, move: 'merge', node: null, from: ramp });
    }

    this.spawnPoints = [];
    for (const path of this.paths) {
      if (path.lane < 0 || path === this.accelLane) continue;
      const share = path.road.type === 'interstate' && path.dir > 0 ? 2 : 1; // keep the merge busy
      const { work } = path.road;
      for (let d = 30; d < path.length - 60; d += 40) {
        const s = path.dir > 0 ? d : path.length - d;
        if (work && (!work.divided || path.dir > 0) && s > work.line - (work.divided ? 260 : 150) && s < (work.back ?? work.end) + 150) continue; // room to stop for the flagger
        const p = this.pose(path, d);
        for (let k = 0; k < share; k++) this.spawnPoints.push({ path, d, x: p.x, z: p.z });
      }
    }
  }

  buildLink(from, to, move, node) {
    const a = this.pose(from, from.length);
    const b = this.pose(to, 0);
    const reach = (Math.abs(b.x - a.x) + Math.abs(b.z - a.z)) * (move === 'straight' ? 0.33 : 0.29);
    const points = [];
    let length = 0;
    for (let i = 0; i <= 24; i++) {
      const u = i / 24;
      const w = [(1 - u) ** 3, 3 * u * (1 - u) ** 2, 3 * u * u * (1 - u), u ** 3];
      const mix = (k) => w[0] * a[k] + w[1] * (a[k] + a[`d${k}`] * reach) + w[2] * (b[k] - b[`d${k}`] * reach) + w[3] * b[k];
      const p = { x: mix('x'), z: mix('z'), y: a.y + (b.y - a.y) * u };
      if (i) length += Math.hypot(p.x - points[i - 1].x, p.z - points[i - 1].z);
      points.push({ ...p, d: length });
    }
    return { from, to, move, node, points, length, entry: 0, link: true, cap: move === 'right' ? 5.5 : move === 'left' ? 7.5 : 99 };
  }

  /** Position and heading at distance d along a path. */
  pose(path, d) {
    if (path.link) {
      const { points } = path;
      let i = 1;
      while (i < points.length - 1 && points[i].d < d) i++;
      const a = points[i - 1];
      const b = points[i];
      const span = b.d - a.d || 1;
      const t = clamp((d - a.d) / span, 0, 1);
      return { x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t, z: a.z + (b.z - a.z) * t, dx: (b.x - a.x) / span, dz: (b.z - a.z) / span, k: 0 };
    }
    const { road, dir, offset } = path;
    const p = this.net.sample(road, dir > 0 ? d : road.length - d);
    let o = offset * dir;
    let { dx, dz } = p;
    if (road.work && dir > 0) { // round the cones
      o += this.net.workShift(road, d);
      const slope = (this.net.workShift(road, d + 1) - this.net.workShift(road, d - 1)) / 2;
      const len = Math.hypot(1, slope);
      [dx, dz] = [(p.dx - p.dz * slope) / len, (p.dz + p.dx * slope) / len];
    }
    return { x: p.x - p.dz * o, y: p.h, z: p.z + p.dx * o, dx: dx * dir, dz: dz * dir, k: p.k };
  }

  limit(path, d) {
    const limit = this.net.limitAt(path.road, path.dir > 0 ? d : path.road.length - d);
    return (limit - (this.wet ? wetMargin(limit) + 1 : 0)) / MPH;
  }

  // ---------------------------------------------------------------- population

  /** Fill the area round the player at the start of an exam. */
  populate(player) {
    this.cars = [];
    this.entry = this.scare = null;
    this.nextScare = this.time + 12;
    this.nextTail = this.time + 25;
    for (const stop of this.stops.values()) Object.assign(stop, { queue: [], granted: null, player: null });
    const [tries, near] = this.rush ? [260, 40] : [80, 60];
    for (let i = 0; i < tries && this.cars.length < this.target(player); i++) this.spawn(player, near, this.rush ? RUSH.far : SPAWN_MAX);
  }

  target({ x, z }) {
    if (this.net.map.cars) return this.net.map.cars;
    if (this.net.city && !this.rush && this.net.city.away(x, z) < 60) return Math.min(this.most, CITY.cars);
    const w = stateWeights(x, z);
    return Math.min(this.most, Math.round(Object.entries(this.rush ? RUSH.cars : DENSITY).reduce((sum, [s, n]) => sum + w[s] * n, 0)));
  }

  spawn(player, min = this.rush ? RUSH.near : this.net.map.spawnMin ?? (this.net.city?.covers(player.x, player.z) ? 170 : SPAWN_MIN), max = this.rush ? RUSH.far : SPAWN_MAX) {
    const { rng } = this;
    let options = this.spawnPoints.filter((p) => {
      const d = Math.hypot(p.x - player.x, p.z - player.z);
      return d > min && d < max && p.path !== this.closed;
    });
    if (this.rush && rng() < RUSH.sameRoad) { // most of them where the student is
      const road = player.place?.road ?? this.spawnPoints.reduce((best, p) => { const away = Math.hypot(p.x - player.x, p.z - player.z); return away < best.away ? { away, id: p.path.road.id } : best; }, { away: Infinity }).id;
      let here = options.filter((p) => p.path.road.id === road);
      if (player.place?.dir && rng() < RUSH.sameWay) here = this.spawnPoints.filter((p) => p.path.road.id === road && p.path.dir === player.place.dir && this.mayJoin(p, player, min, max));
      if (here.length) options = here;
    }
    if (!this.rush && this.net.city?.covers(player.x, player.z) && rng() < CITY.local) { // in town, most of them on its streets
      const here = options.filter((p) => p.path.road.city);
      if (here.length) options = here;
    }
    if (!options.length) return null;
    const { path, d, x, z } = options[Math.floor(rng() * options.length)];
    if (this.cars.some((c) => Math.hypot(c.x - x, c.z - z) < (this.rush ? RUSH.apart : 30))) return null;
    const { road } = path;
    const rural = road.type === 'rural' && !road.stub && path.dir < 0 && this.net.limitAt(road, road.length - d) === 55;
    if (rural && ['MS', 'AL'].includes(stateAt(x, z)) && rng() < TRUCK_SHARE && !this.cars.some((c) => c.kind === 'truck')) return this.addTruck(path, d);
    return this.add(path, d, this.rush ? this.joining(path, d) : null);
  }

  /** The student's own side of the road fills up from closer by behind them, where it is only seen in a mirror. */
  mayJoin(p, player, min, max) {
    const [rx, rz] = [p.x - player.x, p.z - player.z];
    const away = Math.hypot(rx, rz);
    return away < max && away > (min >= RUSH.near && rx * player.dx + rz * player.dz < 0 ? RUSH.behind : min) && p.path !== this.closed;
  }

  /** A speed that leaves room to stop behind whoever is ahead in this lane, or in line at its end. */
  joining(path, d) {
    const own = this.limit(path, d) * 0.88;
    const next = this.cars.filter((c) => c.path === path && c.d > d).reduce((best, c) => (!best || c.d < best.d ? c : best), null);
    return next ? Math.min(own, Math.sqrt(next.v ** 2 + 3.6 * Math.max(0, next.d - d - 9))) : own;
  }

  /** 35 to 40 mph, whatever the limit. */
  addTruck(path, d, speed = null) {
    const cap = (35.5 + this.rng() * 3) / MPH;
    return this.add(path, d, speed ?? cap, { ...TRUCK, cap });
  }

  add(path, d, speed = null, truck = null) {
    const { rng } = this;
    const at = this.pose(path, d);
    const type = truck ?? trafficKind(pickVehicle(this.net.bay ? 'GA' : stateAt(at.x, at.z), rng()));
    const factor = 0.9 + rng() * 0.12;
    const car = {
      id: this.nextId++, ...type, paint: PAINTS[Math.floor(rng() * PAINTS.length)],
      path, d, v: speed ?? this.limit(path, d) * factor * 0.9, factor,
      shift: 0, shiftFrom: 0, shiftTime: LANE_CHANGE_TIME, oldPath: null,
      plan: null, released: null, arrived: null, idle: 0, signal: null, braking: false, crashed: false,
    };
    if (this.rush && !truck) this.giveMood(car);
    this.choosePlan(car);
    this.place(car);
    car.prev = { x: car.x, y: car.y, z: car.z, heading: car.heading, pitch: car.pitch };
    this.cars.push(car);
    return car;
  }

  /** Rush hour: everyone follows closer, and some drivers are worth watching. */
  giveMood(car) {
    let pick = this.rng();
    car.mood = MOODS.find(([, share]) => (pick -= share) < 0)?.[0] ?? null;
    car.headway = 0.85 + this.rng() * 0.45;
    if (car.mood && car.mood !== 'braker') car.factor = 1.06 + this.rng() * 0.08;
  }

  remove(car) {
    this.cars.splice(this.cars.indexOf(car), 1);
    for (const stop of this.stops.values()) {
      stop.queue = stop.queue.filter((c) => c !== car);
      if (stop.granted === car) stop.granted = null;
    }
  }

  /** Keep others off a lane, and at a distance if they are turning into it already. */
  close(lane, at) {
    this.closed = lane;
    this.closedAt = at;
    for (const car of this.cars) if (!car.path.link && car.plan?.to === lane) this.choosePlan(car);
  }

  /** Free the space where the player is about to be placed. */
  clearAround(x, z, radius = 28) {
    for (const car of [...this.cars]) if (Math.hypot(car.x - x, car.z - z) < radius) this.remove(car);
  }

  /** Decide what to do at the end of the current road. */
  choosePlan(car) {
    const { path } = car;
    car.plan = null;
    if (path.link) return;
    const open = path.links.filter((l) => !this.closed || l.to !== this.closed);
    const options = open.length ? open : [...path.links];
    if (car.kind === 'truck') { // too long for tight turns, too slow for the interstate
      const roads = options.filter((l) => l.link && l.to.road.type !== 'ramp');
      car.plan = roads.find((l) => l.move === 'straight') ?? roads.find((l) => l.move === 'left') ?? options[0] ?? null;
      return;
    }
    if (path.lane === 0 && path.road.bays && path.end) {
      const bay = this.lane(path.road, path.dir, -1);
      if (bay && car.d < path.length - BAY) options.push(...bay.links); // reached by moving into the bay
    }
    // Mostly go straight; turn now and then.
    const weight = (l) => (l.move === 'straight' ? 3 : 1);
    let pick = this.rng() * options.reduce((sum, l) => sum + weight(l), 0);
    car.plan = options.find((l) => (pick -= weight(l)) <= 0) ?? options.at(-1) ?? null;
  }

  // ---------------------------------------------------------------- driving

  /**
   * player: { x, z, dx, dz, speed, place, signal } or null for none.
   * Lights must already be updated for this step.
   */
  update(dt, player) {
    this.time += dt;
    this.indexCars();
    this.trackPlayerAtStops(player);
    this.judgePlayer(player);
    for (const car of [...this.cars]) {
      if (car.loose) { car.braking = true; car.signal = null; car.idle += dt; continue; } // knocked off its path, see Vehicle.coast()
      car.prev = { x: car.x, y: car.y, z: car.z, heading: car.heading, pitch: car.pitch };
      const a = car.crashed ? -HARDEST : this.think(car, player);
      car.braking = a < -0.6 || (car.v < 0.1 && a <= 0);
      car.v = Math.max(0, car.v + clamp(a, -HARDEST, car.accel ?? ACCEL) * dt);
      car.d += car.v * dt;
      if (car.shiftTime < LANE_CHANGE_TIME) {
        car.shiftTime = Math.min(LANE_CHANGE_TIME, car.shiftTime + dt * clamp(car.v / 4, 0, 1));
        if (Math.abs(car.shift) < 1.2) car.oldPath = null;
      }
      this.advance(car);
      this.place(car, dt);
      car.idle = car.v < 0.1 ? car.idle + dt : 0;
    }
    if (player) this.recycle(player);
  }

  indexCars() {
    this.onPath = new Map();
    const put = (path, car) => {
      if (!this.onPath.has(path)) this.onPath.set(path, []);
      this.onPath.get(path).push(car);
    };
    for (const car of this.cars) {
      put(car.path, car);
      if (car.oldPath) put(car.oldPath, car);
    }
  }

  recycle(player) {
    for (const car of [...this.cars]) {
      const away = Math.hypot(car.x - player.x, car.z - player.z);
      if (away > (this.rush ? RUSH.gone : this.net.city?.covers(player.x, player.z) && car.path.road && !car.path.road.city ? CITY.gone : DESPAWN) || (car.idle > 75 && away > 150)) this.remove(car);
    }
    if (this.cars.length < this.target(player)) this.spawn(player);
  }

  /** Acceleration for this step. */
  think(car, player) {
    const { path } = car;
    let a = ACCEL * (1 - (car.v / Math.max(0.5, this.targetSpeed(car) * (this.time < car.chase ? 1.22 : 1))) ** 4);

    let lead = this.leader(car);
    if (lead) a = Math.min(a, this.follow(car, lead.gap, lead.v));
    if (player) {
      const gap = this.playerGap(car, player);
      if (gap) a = Math.min(a, this.follow(car, gap.gap, gap.v, car.mood === 'tailer' ? 0.6 : car.headway));
      if (gap && this.rush && (!lead || gap.gap < lead.gap)) lead = { ...gap, student: true };
      if (gap && car.mood === 'tailer' && gap.gap < 6 + car.v * 0.8 && car.v > 7) this.startle('tail', 0);
    }
    if (this.deer.length && path.road) a = Math.min(a, this.spareDeer(car));
    if (path.link) {
      if (this.peds.length) a = Math.min(a, this.sparePeople(car));
      // Give way if the player pulls out at the same moment.
      const { node } = path;
      if (player && node.control === 'stop' && car.d < 7 && this.playerCrossing(car, node, player)) return -HARDEST;
      return a;
    }

    car.signal = null;
    const toEnd = path.length - car.d;
    if (car.plan && (car.plan.move === 'left' || car.plan.move === 'right') && toEnd < 70) car.signal = car.plan.move;

    // A left turn at the lights starts from the turn bay.
    if (car.plan?.from.lane === -1 && path.lane === 0 && toEnd < BAY + 25) {
      car.signal = 'left';
      if (toEnd < BAY - 4 && toEnd > 30 && this.gapFor(car, car.plan.from, player)) this.changeLane(car, car.plan.from);
      else if (toEnd <= 30) this.choosePlan(car); // missed it; carry on
    }
    if (path === this.closed) a = Math.min(a, this.holdAt(car, this.closedAt, path, player?.place?.road === path.road.id && player.place.s > car.d));
    if (this.rush) a = Math.min(a, this.hurry(car, player, lead));
    if (path.road.vans) a = Math.min(a, this.passVan(car, player));
    if (path.road.work) a = Math.min(a, this.obeyFlagger(car), this.leaveClosedLane(car, player));
    if (path.road.rail) a = Math.min(a, this.obeyCrossing(car));
    if (path.road.accel && path.dir > 0) a = Math.min(a, this.merge(car, player));
    if (path.road.exit && path.dir > 0) this.leave(car);
    if (path.end) a = Math.min(a, this.obeyIntersection(car, player));
    return a;
  }

  /** Speed this driver wants, slowing in time for lower limits, bends and turns. */
  targetSpeed(car) {
    const { path } = car;
    if (path.link) return path.cap === 99 ? this.limit(path.to, 0) * car.factor : path.cap;
    let want = car.cap ?? 99;
    for (const ahead of [0, 15, 30, 50, 75, 105]) {
      const d = car.d + ahead;
      let v;
      if (d <= path.length) {
        const { k } = this.pose(path, d);
        v = Math.min(this.limit(path, d) * car.factor, k ? Math.sqrt(2.6 / Math.abs(k)) : 99);
        const bend = path.dir > 0 && path.road.curves?.find((c) => d > c.from && d < c.to);
        if (bend) v = Math.min(v, (bend.mph * car.factor) / MPH);
      } else if (car.plan?.link) v = car.plan.cap;
      else continue;
      const dist = Math.min(ahead, Math.max(0, path.length - car.d));
      want = Math.min(want, Math.sqrt(v * v + 2 * COMFORT * 0.7 * (d <= path.length ? ahead : dist)));
    }
    return want;
  }

  spareDeer(car) {
    const { path } = car;
    let a = Infinity;
    for (const deer of this.deer) {
      if (deer.road !== path.road || Math.abs(deer.lat) > path.road.paved + 3) continue;
      const ahead = (path.dir > 0 ? deer.s : path.length - deer.s) - car.d - car.length / 2;
      if (ahead > 0 && ahead < 90) a = Math.min(a, this.follow(car, ahead - 2, 0));
    }
    return a;
  }

  /** Turning cars wait for people on the crosswalk they are about to drive over. */
  sparePeople(car) {
    const { path } = car;
    const { node, arm } = path.to.road.ends[path.to.dir > 0 ? 0 : 1];
    const at = this.pose(path.to, 2.8);
    if (!this.peds.some((p) => p.node === node && p.arm === arm && inTheWay(p, at.x, at.z))) return Infinity;
    const gap = path.length + 0.6 - car.d - car.length / 2;
    if (gap < -0.8) return Infinity; // already on it
    if (car.v < 0.5 && gap < 1.5) return -HARDEST;
    return this.follow(car, gap + STANDSTILL - 0.6, 0);
  }

  /** Move over for a van that is parked in the lane, or wait behind it. */
  passVan(car, player) {
    const { path } = car;
    const van = path.dir > 0 && path.road.vans.find((v) => v.lane === path.lane && v.s > car.d);
    if (!van) return Infinity;
    const gap = van.s - van.length / 2 - car.d - car.length / 2;
    if (gap < 75) {
      car.signal = 'left';
      const open = this.lane(path.road, 1, path.lane - 1);
      if (gap > 12 && car.shiftTime >= LANE_CHANGE_TIME && this.gapFor(car, open, player)) { this.changeLane(car, open); return Infinity; }
    }
    return this.follow(car, gap - 12, 0);
  }

  /** Wait behind the line while the paddle for this direction shows STOP. */
  obeyFlagger(car) {
    const { path } = car;
    const { work } = path.road;
    const at = path.dir > 0 ? work.line : work.back === null ? null : path.length - work.back;
    return this.holdAt(car, at, work, at !== null && work.go !== path.dir);
  }

  /** Wait behind the white line while the railroad lights flash. */
  obeyCrossing(car) {
    const { path } = car;
    const { rail } = path.road;
    return this.holdAt(car, path.dir > 0 ? rail.line : path.length - rail.back, rail, rail.active);
  }

  /** Stop at distance at along the lane while something is closed. */
  holdAt(car, at, what, closed) {
    if (!closed) { if (car.held === what) car.held = null; return Infinity; }
    const line = at - car.d - car.length / 2;
    // Decide once: anyone who has started to stop must not change their mind.
    if (line < -0.5 || line > 130 || (car.held !== what && line < (car.v * car.v) / 6.4 - 0.5)) return Infinity;
    car.held = what;
    if (car.v < 0.5 && line < 2.5) return -HARDEST;
    return this.follow(car, line + STANDSTILL - 0.9, 0);
  }

  /** Divided roads: get out of the coned-off lane, and let others out of it. */
  leaveClosedLane(car, player) {
    const { path } = car;
    const { work } = path.road;
    const last = path.road.lanes - 1;
    if (!work.divided || path.dir < 0 || car.d > work.line || car.d < work.line - 260) return Infinity;
    const wait = work.line - 12;
    if (path.lane === last) {
      car.signal = 'left';
      const open = this.lane(path.road, 1, last - 1);
      if (car.shiftTime >= LANE_CHANGE_TIME && this.gapFor(car, open, player)) { this.changeLane(car, open); return Infinity; }
      return this.follow(car, wait - car.d - car.length / 2 + STANDSTILL, 0);
    }
    if (path.lane !== last - 1) return Infinity;
    // Zip merge: make a space for whoever is first in the closed lane.
    const first = (this.onPath.get(this.lane(path.road, 1, last)) ?? []).filter((o) => o.path.lane === last && o.d < work.line).sort((a, b) => b.d - a.d)[0];
    const along = first ? first.d - car.d : -1;
    if (along < 2 || along > 45) return Infinity;
    return Math.max(-3, this.follow(car, Math.max(2, along - (car.length + first.length) / 2), first.v));
  }

  /** Intelligent Driver Model: ease off to hold a time gap behind something. */
  follow(car, gap, v, headway = car.headway ?? HEADWAY) {
    const g = Math.max(0.1, gap);
    const desired = STANDSTILL + Math.max(0, car.v * headway + (car.v * (car.v - v)) / (2 * Math.sqrt(ACCEL * COMFORT)));
    return ACCEL * (1 - (desired / g) ** 2);
  }

  /** Nearest AI car ahead along the planned way: { gap, v }. */
  leader(car) {
    let best = null;
    const consider = (other, along) => {
      if (other === car || along <= 0) return;
      const gap = along - (car.length + other.length) / 2;
      if (!best || gap < best.gap) best = { gap, v: other.v };
    };
    let base = -car.d; // distance from the car to the start of the path being checked
    let path = car.path;
    for (let hops = 0; path && base < 110 && hops < 4; hops++) {
      for (const o of this.onPath.get(path) ?? []) consider(o, base + o.d);
      if (path.link) { base += path.length; path = path.to; continue; }
      // Cars that just left the same lane for another direction
      for (const link of path.links) if (link !== car.plan) for (const o of this.onPath.get(link) ?? []) if (o.d < 9) consider(o, base + path.length + o.d);
      const next = path === car.path && car.plan?.from === path ? car.plan : null;
      if (!next) break;
      base += path.length;
      if (next.link) path = next;
      else { base -= next.entry; path = next.to; }
    }
    return best;
  }

  /** The player as an obstacle: { gap, v } if their car is on this car's way. */
  playerGap(car, player) {
    if (Math.hypot(player.x - car.x, player.z - car.z) > 95) return null;
    const look = 10 + car.v * 3.2 + (car.v * car.v) / 9;
    let { path, d } = car;
    for (let along = 0; along < look; along += 1.5) {
      let q = d + along;
      let p = path;
      while (q > p.length && p) {
        const next = p.link ? { path: p.to, d: q - p.length } : p === car.path && car.plan?.from === p
          ? (car.plan.link ? { path: car.plan, d: q - p.length } : { path: car.plan.to, d: car.plan.entry + q - p.length }) : null;
        if (!next) return null;
        p = next.path;
        q = next.d;
      }
      const at = this.pose(p, q);
      const s = p === car.path ? car.shift : 0;
      const rx = player.x - (at.x - at.dz * s);
      const rz = player.z - (at.z + at.dx * s);
      // Is this point of the lane within the player's footprint, padded by our half-width?
      const fore = rx * player.dx + rz * player.dz;
      const side = -rx * player.dz + rz * player.dx;
      if (Math.abs(fore) > CAR.front + 0.9 || Math.abs(side) > CAR.half + car.width / 2 + 0.25) continue;
      const cos = player.dx * at.dx + player.dz * at.dz;
      const extent = Math.abs(cos) * CAR.front + Math.sqrt(1 - Math.min(1, cos * cos)) * CAR.half;
      const centre = along + rx * at.dx + rz * at.dz;
      if (centre < 0.5) continue; // beside or behind us
      return { gap: centre - extent - car.length / 2, v: Math.max(0, player.speed * cos) };
    }
    return null;
  }

  // ---------------------------------------------------------------- intersections

  obeyIntersection(car, player) {
    const { path } = car;
    const { node, arm } = path.end;
    const line = path.length - this.net.stopSetback(node) - car.d - car.length / 2; // bumper to line
    if (car.released === node && node.control === 'stop' && car.v < 6 && player && this.playerCrossing(car, node, player)) return -HARDEST;
    if (car.released === node || line < -1.5 || line > 130) return Infinity;
    const halt = () => {
      if (car.v < 0.5 && line < 2.5) return -HARDEST; // settle into a real stop
      return this.follow(car, line + STANDSTILL - 0.9, 0);
    };

    if (node.control === 'signal') {
      const color = this.net.lights.color(node, arm, path.lane === -1 ? 'left' : 'through');
      if (color === 'red') return halt();
      if (color === 'yellow' && line > -0.5 && this.closed && car.plan?.to === this.closed) return halt();
      if (color === 'yellow' && line > (car.v * car.v) / (2 * 3.2)) return halt();
      const mustYield = path.lane === -1 && (color === 'flash' || color === 'yellow');
      if (mustYield && line > -0.5 && (this.oncoming(node, arm, player) < TURN_GAP || this.crossTraffic(path, player))) return halt();
      if (color === 'green' && line < 12 && this.crossTraffic(path, player)) return halt();
      if (color === 'green' && line > -0.5 && ((this.closed && car.plan?.to === this.closed)
        || this.peds.some((p) => p.node === node && p.arm === arm && p.inRoad))) return halt();
      return Infinity;
    }

    const stop = this.stops.get(node);
    if (car.v < 0.05 && line < 2.5 && car.arrived === null) {
      car.arrived = this.time;
      stop.queue.push(car);
    }
    if (car.arrived !== null && this.mayGo(car, node, stop, player)) {
      stop.queue = stop.queue.filter((c) => c !== car);
      stop.granted = car;
      car.released = node;
      car.arrived = null;
      return Infinity;
    }
    return halt();
  }

  /** Is the player entering or inside this box, on a course that crosses ours? */
  playerCrossing(car, node, player) {
    const { place } = player;
    const facing = Math.cos(car.heading) * player.dx + Math.sin(car.heading) * player.dz;
    if (facing > 0.8 || player.speed < 0.5) return false;
    if (place?.type === 'node') return place.node === node.id;
    return !!this.stops.get(node).player && place.toStopLine - CAR.front < 0.5;
  }

  /** Someone still inside the box from another direction when our light turns green. */
  crossTraffic(path, player) {
    const { node } = path.end;
    const me = this.pose(path, path.length);
    const crosses = (dx, dz) => Math.abs(me.dx * dx + me.dz * dz) < 0.7;
    if (player && player.place?.type === 'node' && player.place.node === node.id && crosses(player.dx, player.dz)) return true;
    return this.cars.some((c) => c.path.link && c.path.node === node && c.path.from.road !== path.road
      && crosses(Math.cos(c.heading), Math.sin(c.heading)) && c.d < c.path.length - 4);
  }

  mayGo(car, node, stop, player) {
    if (this.firstInLine(stop) !== car || this.time - car.arrived < 1) return false;
    if (stop.granted || this.cars.some((c) => c.path.link && c.path.node === node)) return false;
    if (!player) return true;
    if (player.place?.type === 'node' && player.place.node === node.id) return false;
    const p = stop.player;
    if (!p) return true;
    if (p.arrived === null) return p.eta > 2.2; // the player is not stopping
    if (player.speed > 0.4) return false; // already pulling out
    // The player's turn comes in order too, unless they keep everyone waiting.
    return !precedes(p, { arrived: car.arrived, arm: car.path.end.arm }) || this.time - Math.max(p.arrived, stop.clearSince ?? 0) > PLAYER_PATIENCE;
  }

  /** Whose turn it is among the AI cars that have stopped. */
  firstInLine(stop) {
    const turn = (c) => ({ arrived: c.arrived, arm: c.path.end.arm });
    return stop.queue.reduce((best, c) => (best && !precedes(turn(c), turn(best)) ? best : c), null);
  }

  /** The car that goes before the player at a 4-way stop, or null when it is the player's turn. */
  ahead(node) {
    const stop = this.stops.get(node);
    if (!stop) return null;
    if (stop.granted) return stop.granted;
    const first = this.firstInLine(stop);
    const p = stop.player;
    return first && (!p || p.arrived === null || precedes({ arrived: first.arrived, arm: first.path.end.arm }, p)) ? first : null;
  }

  /**
   * Seconds until somebody with the right of way comes through from the arm opposite, where a
   * left turn from arm would cross them. Infinity when nobody is coming.
   */
  oncoming(node, arm, player = null) {
    const from = OPPOSITE[arm];
    const color = this.net.lights.color(node, from, 'through');
    const near = node.half - 10; // m from the edge of the box to where the paths meet
    const eta = (dist, v) => (dist <= 0 ? 0 : v > 12 ? dist / v : (Math.sqrt(v * v + 2 * ACCEL * dist) - v) / ACCEL);
    const held = (line, v) => color === 'red' || (color === 'yellow' && line > (v * v) / (2 * 3.2));
    let soonest = Infinity;
    for (const c of this.cars) {
      const { path } = c;
      if (path.link) {
        if (path.node !== node || path.from.end?.arm !== from || path.move === 'left' || c.d - c.length / 2 > node.half + 6) continue;
        soonest = Math.min(soonest, eta(near - c.d - c.length / 2, c.v));
        continue;
      }
      if (path.end?.node !== node || path.end.arm !== from || path.lane < 0) continue;
      const toEdge = path.length - c.d - c.length / 2;
      if (toEdge > APPROACH || held(toEdge - this.net.stopSetback(node), c.v)) continue;
      soonest = Math.min(soonest, eta(toEdge + near, c.v));
    }
    const p = player?.place;
    if (p?.type === 'node' && p.node === node.id && this.entry?.arm === from) return 0;
    if (p?.type === 'road' && p.inbound && p.lane !== -1) {
      const end = this.net.road[p.road].ends[p.dir > 0 ? 1 : 0];
      const toEdge = p.toStopLine + this.net.stopSetback(node) - CAR.front;
      if (end.node === node && end.arm === from && toEdge < APPROACH && !held(p.toStopLine - CAR.front, player.speed)) soonest = Math.min(soonest, eta(toEdge + near, player.speed));
    }
    return soonest;
  }

  /** Has the player just taken the turn of someone who had to give way? Sets cutOff for one step. */
  judgePlayer(player) {
    this.cutOff = null;
    const place = player?.place;
    if (place?.type === 'road') {
      this.entry = null;
      if (!place.inbound || !place.control) return;
      const { node, arm } = this.net.road[place.road].ends[place.dir > 0 ? 1 : 0];
      const over = place.toStopLine - CAR.front < -0.4;
      this.entry = { node, arm, heading: place.heading, road: this.net.road[place.road], first: over ? this.entryFirst ?? null : this.ahead(node), charged: false };
      if (!over) this.entryFirst = this.entry.first;
      return;
    }
    const e = this.entry;
    if (place?.type !== 'node' || !e || e.charged || place.node !== e.node.id || player.speed < 0.5) return;
    const lateral = (reach) => (place.dz + player.dz * reach) * e.heading.x - (place.dx + player.dx * reach) * e.heading.z;
    if (e.node.control === 'signal') {
      const { med, paved } = e.road;
      const across = lateral(CAR.front) < -med - 0.4 && lateral(0) > -paved - 1;
      if (across && this.oncoming(e.node, e.arm) < CUT_OFF) this.cutOff = 'oncoming';
    } else if (e.first && this.cars.includes(e.first)) {
      const { path } = e.first;
      const waiting = !path.link && path.end?.node === e.node; // lost its turn altogether
      const sideways = path.end?.arm !== OPPOSITE[e.arm];
      const gap = path.link && path.node === e.node ? this.playerGap(e.first, player) : null;
      if ((waiting && sideways) || (gap && gap.gap < CUT_OFF_GAP)) this.cutOff = 'fourWay';
    }
    if (this.cutOff) e.charged = true;
  }

  trackPlayerAtStops(player) {
    for (const [node, stop] of this.stops) {
      if (stop.granted && stop.granted.path.link === undefined && stop.granted.released !== node) stop.granted = null;
      const busy = stop.granted || this.cars.some((c) => c.path.link && c.path.node === node);
      if (busy) stop.clearSince = this.time;
      const place = player?.place;
      const end = place?.type === 'road' && place.inbound ? this.net.road[place.road].ends[place.dir > 0 ? 1 : 0] : null;
      if (end?.node !== node) { stop.player = null; continue; }
      const bumper = place.toStopLine - CAR.front;
      const before = stop.player?.arrived ?? null;
      const second = this.cars.some((c) => c.path.end === end && c.path.length - c.d < place.toStopLine);
      const stopped = player.speed < 0.25 && bumper < 12 && !second; // not while queuing behind someone
      const speed = Math.max(player.speed, 0.1);
      stop.player = { arm: end.arm, arrived: before ?? (stopped ? this.time : null), eta: speed > 4 ? Math.max(0, bumper) / speed : 99 };
    }
  }

  /** Left-turn bays with a car in them, for the signals' loop detectors. */
  get occupiedBays() {
    const bays = [];
    for (const c of this.cars) if (c.path.lane === -1 && c.v < 8) bays.push({ node: c.path.end.node, arm: c.path.end.arm });
    return bays;
  }

  // ---------------------------------------------------------------- lane changes and merging

  /** Is there room beside us in another lane of the same road? */
  gapFor(car, path, player) {
    const clear = (along, length, v) => { // along: how far ahead of us the other car is
      const gap = Math.abs(along) - (car.length + length) / 2;
      const closing = along > 0 ? car.v - v : v - car.v;
      return gap > 3 + Math.max(0, closing) * 2.2 + (along > 0 ? car.v : v) * 0.25;
    };
    for (const o of this.onPath.get(path) ?? []) if (o !== car && !clear(o.d - car.d, o.length, o.v)) return false;
    if (player?.place?.type === 'road' && player.place.road === path.road.id && player.place.dir === path.dir) {
      if (Math.abs(player.place.lateral - path.offset) < LANE * 0.8) {
        const d = path.dir > 0 ? player.place.s : path.length - player.place.s;
        if (!clear(d - car.d, CAR.front * 2, player.speed)) return false;
      }
    }
    return true;
  }

  // ---------------------------------------------------------------- Traffic Frenzy

  /** Somebody gives the student a start. again: s until the next one may; 0 leaves that as it is. */
  startle(kind, again = SCARE[0] + this.rng() * (SCARE[1] - SCARE[0])) {
    if (kind === 'tail' && this.scare) return;
    this.scare = { kind, until: this.time + WARNED };
    if (again) this.nextScare = this.time + again;
  }

  /** What to tell the student about the drivers around, or null. */
  wary() {
    if (this.scare && this.time > this.scare.until + (this.scare.kind === 'tail' ? 25 : 0)) this.scare = null;
    if (!this.scare || this.time > this.scare.until) return null;
    return {
      cut: { kind: 'warn', text: 'Cutting in! Ease off and make room', urgent: true },
      brake: { kind: 'warn', text: 'Hard braking ahead! Slow down now', urgent: true },
      tail: { kind: 'warn', text: 'Tailgater behind. Leave extra room ahead, and brake gently' },
    }[this.scare.kind];
  }

  /** Lane changes to get ahead, cutting in, and braking for nothing. Returns an acceleration cap. */
  hurry(car, player, lead) {
    const { path } = car;
    const { road } = path;
    if (car.stomp > this.time) return -4.2;
    const place = player?.place;
    const beside = place?.type === 'road' && place.road === road.id && place.dir === path.dir && place.lane !== null;
    const ahead = beside ? (car.d - (path.dir > 0 ? place.s : path.length - place.s)) - CAR.front - car.length / 2 : -Infinity; // m between the student's bumper and this car
    const ready = this.time > this.nextScare && player?.speed > 6.5 && car.v > 6.5;
    const overdue = ready && beside && this.time > this.nextScare + 8; // then whoever is there will do
    if (overdue && !car.mood && ahead > -70 && ahead < 60) {
      if (place.lane !== path.lane && place.lane >= 0) car.mood = 'cutter';
      else if (ahead > 10 + player.speed * 1.1) car.mood = 'braker';
    }
    if (!car.mood && beside && place.lane === path.lane && ahead < -CAR.front * 2 && ahead > -60 && !this.scare && this.time > this.nextTail) { car.mood = 'tailer'; car.factor = 1.12; this.nextTail = this.time + 45; }
    if (ready && beside && car.mood === 'cutter' && ahead > -70 && ahead < 15) car.chase = this.time + 1; // comes up from behind first
    if (ready && beside && car.mood === 'braker' && place.lane === path.lane && ahead > 10 + player.speed * 1.1 && ahead < 75) {
      car.stomp = this.time + 1.7;
      this.startle('brake');
      return -4.2;
    }
    if (road.lanes < 2 || car.shiftTime < LANE_CHANGE_TIME || path.lane < 0 || path.lane >= road.lanes) return Infinity;
    // Not among the cones, nor just before an intersection
    const { work } = road;
    if ((path.end && path.length - car.d < 95) || car.d < 25) return Infinity;
    if (work && path.dir > 0 && car.d > work.line - 60 && car.d < work.end + 40) return Infinity;
    const shut = work && path.dir > 0 && car.d > work.line - 420 && car.d < work.line ? road.lanes - 1 : null;

    if (ready && beside && car.mood === 'cutter' && place.lane !== shut && Math.abs(place.lane - path.lane) === 1 && ahead > 4 + player.speed * 0.15 && ahead < 24 && car.v > player.speed - 0.5) {
      const theirs = this.lane(road, path.dir, place.lane);
      if (this.gapFor(car, theirs, null)) {
        car.signal = this.rng() < 0.5 ? (place.lane < path.lane ? 'left' : 'right') : null; // half of them never do
        this.changeLane(car, theirs);
        this.startle('cut');
        return Infinity;
      }
    }
    if (car.wish) {
      car.signal = car.wish.lane < path.lane ? 'left' : 'right';
      if (this.time > car.wish.at && this.gapFor(car, car.wish.path, player)) { this.changeLane(car, car.wish.path); car.next = this.time + 7; car.wish = null; } else if (this.time > car.wish.at + 3) car.wish = null;
      return Infinity;
    }
    if (this.time < (car.next ?? 0) || !lead || lead.gap > (car.mood === 'weaver' ? 45 : 24) || lead.v > this.targetSpeed(car) * 0.86) return Infinity;
    const open = [path.lane - 1, path.lane + 1].filter((l) => l >= 0 && l < road.lanes && l !== shut).map((l) => this.lane(road, path.dir, l)).find((p) => p !== this.closed && this.gapFor(car, p, player));
    if (open) car.wish = { path: open, lane: open.lane, at: this.time + 1.1 };
    else car.next = this.time + 1.5;
    return Infinity;
  }

  changeLane(car, path) {
    car.shiftFrom = car.path.offset + car.shift - path.offset;
    car.shift = car.shiftFrom;
    car.shiftTime = 0;
    car.oldPath = car.path;
    car.path = path;
    if (car.plan?.from !== path) this.choosePlan(car);
  }

  /** Some of those in the right lane take the exit, once its own lane has begun beside them. */
  leave(car) {
    const { path } = car;
    const { ramp, s, apart } = path.road.exit;
    if (path.lane !== path.road.lanes - 1 || car.d < s - 170 || car.d > s + apart - 20) return;
    car.exits ??= this.rng() < 0.4;
    if (!car.exits) return;
    car.signal = 'right';
    if (car.d < s + 8 || car.shiftTime < LANE_CHANGE_TIME) return;
    const lane = this.lane(ramp, 1, 0);
    if ((this.onPath.get(lane) ?? []).some((o) => Math.abs(o.d - (car.d - s)) < 12)) return;
    Object.assign(car, { path: lane, d: car.d - s, oldPath: path, shiftFrom: -LANE, shift: -LANE, shiftTime: 0 });
    this.choosePlan(car);
  }

  /** Both sides of the interstate merge. Returns an acceleration cap. */
  merge(car, player) {
    const { path } = car;
    const { accel } = path.road;
    if (path === this.accelLane) {
      car.signal = 'left';
      const through = this.lane(path.road, 1, path.road.lanes - 1);
      if (car.d > accel.from + 35 && this.gapFor(car, through, player)) {
        this.changeLane(car, through);
        return Infinity;
      }
      // Yield: match the lane, then wait at the end of the ramp if nobody lets us in.
      const slot = (this.onPath.get(through) ?? []).filter((o) => o.d > car.d - 6 && o.d < car.d + 30).sort((a, b) => a.d - b.d)[0];
      const wait = this.follow(car, accel.taper + 15 - car.d - car.length / 2, 0);
      return slot ? Math.min(wait, Math.max(-2, this.follow(car, Math.max(4, slot.d - car.d - 2), slot.v))) : wait;
    }
    if (path.lane !== path.road.lanes - 1 || car.d < accel.from - 160 || car.d > accel.taper + 40) return Infinity;

    // Through traffic: make room for anyone joining just ahead, by moving over or easing off.
    let cap = Infinity;
    for (const m of this.merging(player)) {
      const along = m.d - car.d;
      if (along < -2 || along > 70) continue;
      const left = this.lane(path.road, 1, path.lane - 1);
      if (car.shiftTime >= LANE_CHANGE_TIME && this.gapFor(car, left, player)) {
        this.changeLane(car, left);
        car.signal = 'left';
        car.yielded = this.time;
        return Infinity;
      }
      const gap = Math.max(3, along - (car.length + m.length) / 2);
      cap = Math.min(cap, Math.max(-3, this.follow(car, gap, m.v)));
      car.yielded = this.time;
    }
    return cap;
  }

  /** Everyone on the acceleration lane or the end of the ramp, as interstate distances. */
  merging(player) {
    const { road } = this.accelLane;
    const { accel } = road;
    const list = [];
    for (const o of this.onPath.get(this.accelLane) ?? []) if (o.path === this.accelLane) list.push({ d: o.d, v: o.v, length: o.length });
    const ramp = this.net.road['on-ramp'];
    for (const o of this.onPath.get(this.lane(ramp, 1, 0)) ?? []) if (ramp.length - o.d < 60) list.push({ d: accel.from - (ramp.length - o.d), v: o.v, length: o.length });
    const p = player?.place;
    if (p?.type === 'road' && p.dir > 0) {
      const length = CAR.front * 2;
      if (p.road === road.id && p.lane === road.lanes) list.push({ d: p.s, v: player.speed, length });
      if (p.road === ramp.id && ramp.length - p.s < 60) list.push({ d: accel.from - (ramp.length - p.s), v: player.speed, length });
    }
    return list;
  }

  // ---------------------------------------------------------------- movement

  advance(car) {
    const { path } = car;
    // Leave by a side road before its barricade.
    if (!path.link && !path.end && !path.links.length && path !== this.accelLane && car.d > path.length - 16) { this.remove(car); return; }
    if (car.d <= path.length) return;
    const extra = car.d - path.length;
    if (path.link) {
      if (this.stops.get(path.node)?.granted === car) this.stops.get(path.node).granted = null;
      car.path = path.to;
      car.d = extra;
      car.released = null;
      car.signal = null;
      this.choosePlan(car);
      return;
    }
    if (!car.plan || car.plan.from !== path) { this.remove(car); return; } // end of a side road
    car.oldPath = null;
    if (car.plan.link) { car.path = car.plan; car.d = extra; } else {
      car.path = car.plan.to;
      car.d = car.plan.entry + extra;
      this.choosePlan(car);
    }
  }

  place(car, dt = 0) {
    const before = car.shift;
    car.shift = car.shiftFrom * (1 - smooth(car.shiftTime / LANE_CHANGE_TIME));
    const p = this.pose(car.path, car.d);
    car.x = p.x - p.dz * car.shift;
    car.z = p.z + p.dx * car.shift;
    car.y = p.y;
    const drift = dt && car.v > 1 && Math.abs(car.shift - before) < 0.2 ? (car.shift - before) / dt : 0;
    car.heading = Math.atan2(p.dz, p.dx) + Math.atan2(drift, Math.max(car.v, 6));
    const ahead = this.pose(car.path, Math.min(car.path.length, car.d + 1.5)).y;
    const behind = this.pose(car.path, Math.max(0, car.d - 1.5)).y;
    car.pitch = Math.atan2(ahead - behind, 3);
  }
}
