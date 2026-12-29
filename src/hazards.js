// Regional hazards: log trucks, deer, rainstorms, flagger-controlled work zones, the railroad
// crossing and oncoming cars at flashing yellow arrows.
// Decides what happens and when. No rendering, and no grading (see rules.js).
import { LANE, wetMargin } from './network.js';
import { CAR, MPH } from './physics.js';
import { trafficKind, vehicleOf } from './garage.js';
import { OPPOSITE } from './traffic.js';
import { random } from './surfaces.js';
import { Walkers } from './walkers.js';
import { consist, lengthOf, sounding, TRAIN_CONFIG } from './trains.js';

/** Storms cover a stretch of the route: [road, m] to [road, m]. */
const STORMS = [
  { from: ['red-clay-rd', 480], to: ['county-12', 90] },
  { from: ['mall-blvd', 60], to: ['dogwood-dr', 250] },
];
const CLOUD_LEAD = 140; // m of darkening sky before the rain
const RAIN_GRIP = 0.65; // 35% less than dry

/** Deer step out when the driver is between from and to; signs stand at sign. */
export const DEER_ZONES = [
  { road: 'delta-hwy', sign: 95, from: 150, to: 330 },
  { road: 'interstate', sign: 960, from: 1045, to: 1160 },
];
const DEER_WARNING = 4.2; // s from stepping out to where the driver would hit it
const DEER_PACE = 5.5; // m/s
const DEER_BOLT = 7.5;
const DEER_FREEZE = 5.4; // s after stepping out that it stops staring and runs

const CREEP = 5; // m/s: a truck this slow is stopping or has just started
/** Log trucks the student is sure to meet. */
const TRUCKS = [
  { road: 'us82', s: 925, speed: 16, onStart: true },
  { road: 'county-12', s: 28, speed: 2, after: 'red-clay-rd', node: 'town' }, // pulls away just out of sight
];

/** Left turns on the route with a flashing yellow arrow, and the arm that oncoming cars use. */
const ARROWS = [{ road: 'red-clay-rd', from: 'town-E' }, { road: 'mall-blvd', from: 'arrow-W' }];
const ARROW_LEAD = 130; // m from the line at which those cars set out

const TRAIN_NOTICE = 230; // m before the white line
export const GATE_DOWN = [4, 9]; // s after the first flash: the arms start down, and are down
const GATE_UP = 4; // s to rise again
const BELL_RANGE = 260; // m
const HORN_RANGE = 620;

const FLAG_GREEN = 14; // s each way when nobody special is waiting
const FLAG_CLEAR = 1.5;
const FLAG_NOTICE = 65; // m a driver needs to stop for a paddle that has just turned

const approach = (v, target, step) => v + Math.min(step, Math.max(-step, target - v));

export class Hazards {
  constructor(net, traffic, rng = Math.random) {
    this.net = net;
    this.traffic = traffic;
    this.rng = rng;
    this.base = new Map(); // distance along the whole route at which each road starts
    net.route.reduce((sum, road) => { this.base.set(road.id, sum); return sum + road.length; }, 0);
    this.sky = null; // the weather chosen for a Free Cruise; otherwise it storms where the route says
    this.clap = 0; // thunder that begins in this step, 0..1
    this.dim = false; // dawn, dusk or night, when more deer are about
    this.endless = false; // Free Cruise: what happened once can happen again on the next visit
    this.cones = net.workZones.flatMap((zone) => coneLine(net, zone));
    this.walkers = net.city ? new Walkers(net, traffic, net.city.nodes, rng, { each: 2, reach: 230, ...net.city.people }) : null; // in Atlanta
    this.locals = net.zones ? new Walkers(net, traffic, [], random(12), { reach: 170, ...net.zones.people }) : null; // on Main Street
    this.crowd = null; // whichever of the two the student is near
    this.reset();
  }

  /** Clear skies, cones upright, nobody crossing. Call before an exam; start is { road, s } or null. */
  /** What has already happened on this drive, to come back to it after going back to a mistake. */
  keep() {
    const { met, deerDone, trainDone, lastRoad, progress, weather } = this;
    return { met: new Set(met), deerDone: new Set(deerDone), trainDone, lastRoad, progress, weather: { ...weather } };
  }

  /** After reset(). Returns where the car goes, if not on the route. */
  restore(kept) { Object.assign(this, kept); return null; }

  reset(start = null) {
    this.weather = { cloud: 0, rain: 0, wet: 0, raining: false, flash: 0 };
    this.sky?.settle(this.weather);
    this.clap = 0;
    this.deer = [];
    this.crossing = null;
    this.deerDone = new Set();
    this.met = new Set();
    this.lastRoad = null;
    this.progress = -Infinity;
    this.cone = false;
    this.truck = null;
    this.train = null; // { x: front, dir, time }
    this.trainCars = [];
    this.trainDone = false;
    this.gate = 0; // 0 up .. 1 down
    if (this.net.rail) this.net.rail.active = false;
    this.lines = new Set(); // left turns whose oncoming cars have been sent
    for (const cone of this.cones) Object.assign(cone, cone.home, { hit: false, vx: 0, vy: 0, vz: 0, tilt: 0 });
    for (const zone of this.net.workZones) Object.assign(zone, { go: 1, next: -1, time: 0, waited: 0, served: false });
    this.walkers?.settle();
    this.locals?.settle();
    this.crowd = null;
    this.traffic.peds = [];
    this.traffic.wet = false;
    this.traffic.deer = this.deer;
    const first = start && TRUCKS.find((t) => t.onStart && t.road === start.road && start.s < t.s && start.s > t.s - 400);
    if (first) this.sendTruck(first);
  }

  /** Moving things besides traffic that the car can hit. */
  get movers() { return this.crowd ? this.crowd.peds : this.trainCars.length ? [...this.deer, ...this.trainCars] : this.deer; }

  /** Something moving was hit. */
  strike(id) {
    const ped = this.crowd?.peds.find((p) => p.id === id);
    if (ped) ped.struck = true;
    if (this.deer.some((d) => d.id === id) && this.crossing) this.crossing.struck = true;
  }

  get grip() { return 1 - (1 - RAIN_GRIP) * this.weather.wet; }

  /** player: { x, z, dx, dz, speed, place }, as for Traffic. */
  update(dt, player) {
    const { place } = player;
    this.place = place;
    this.updateWeather(dt, place);
    this.updateFlaggers(dt, player);
    this.updateDeer(dt, player);
    this.updateCones(dt, player);
    this.updateTrain(dt, player);
    this.sendOncoming(place);
    if (place?.type === 'node') {
      const next = TRUCKS.find((t) => t.node === place.node && t.after === this.lastRoad && !this.met.has(t));
      if (next) this.sendTruck(next);
    }
    if (place?.type === 'road') {
      if (this.endless && place.road !== this.lastRoad) this.rearm(place.road);
      this.lastRoad = place.road;
    }
    this.truck = this.nearestTruck(player);
    this.updateTown(dt, player);
  }

  /** People on the sidewalks and crosswalks of Atlanta, and on Main Street. */
  updateTown(dt, player) {
    const { walkers, locals } = this;
    if (!walkers) return;
    this.crowd = this.net.city.away(player.x, player.z) < 200 ? walkers : this.net.zones.away(player.x, player.z) < 150 ? locals : null;
    this.traffic.peds = this.crowd?.peds ?? [];
    this.crowd?.walk(dt, player);
  }

  /** Everything on the other roads is ready to happen again. */
  rearm(road) {
    for (const done of [this.deerDone, this.lines, this.met]) for (const event of done) if (event.road !== road) done.delete(event);
    if (!this.train && this.net.rail?.road !== this.net.road[road]) this.trainDone = false;
    for (const cone of this.cones) if (cone.zone !== road) Object.assign(cone, cone.home, { hit: false, vx: 0, vy: 0, vz: 0, tilt: 0 });
  }

  /** After a crash that did not end the drive: whatever was hit is gone. */
  clearWreck() {
    for (const car of this.traffic.cars.filter((c) => c.crashed)) this.traffic.remove(car);
    for (const ped of this.crowd?.peds ?? []) ped.struck = false;
    if (this.crossing?.struck) { this.deer.length = 0; this.crossing = null; }
  }

  /** What the examiner needs to know this step. */
  report() {
    return { rain: this.weather.raining, truck: this.truck, deer: this.crossing?.id ?? null, cone: this.cone, cutOff: this.traffic.cutOff, waiting: !!this.turnOf(this.place), ...(this.crowd?.nodes.length && { crosswalk: this.crowd.event }) };
  }

  /** At a 4-way stop where the driver has stopped: the car whose turn comes first, if any. */
  turnOf(place) {
    if (place?.type !== 'road' || !place.inbound || place.control !== 'stop') return null;
    const { node } = this.net.road[place.road].ends[place.dir > 0 ? 1 : 0];
    return this.traffic.stops.get(node).player?.arrived ? this.traffic.ahead(node) : null;
  }

  // ---------------------------------------------------------------- oncoming cars

  /** Two cars come the other way, so that a flashing yellow arrow means something. */
  sendOncoming(place) {
    const turn = place?.type === 'road' && place.dir > 0 && place.toStopLine < ARROW_LEAD
      && ARROWS.find((a) => a.road === place.road && !this.lines.has(a));
    if (!turn) return;
    this.lines.add(turn);
    const { traffic, net } = this;
    const road = net.road[turn.from];
    [150, 185].forEach((toNode, i) => {
      const path = traffic.lane(road, -1, Math.min(i, road.lanes - 1));
      const d = path.length - toNode;
      if (traffic.cars.some((c) => c.path === path && Math.abs(c.d - d) < 25)) return; // somebody is coming anyway
      const car = traffic.add(path, d);
      car.plan = path.links.find((l) => l.move === 'straight');
    });
  }

  // ---------------------------------------------------------------- the railroad

  updateTrain(dt, { place, speed }) {
    const { rail } = this.net;
    if (!rail) return;
    const sign = place?.type === 'road' && place.dir > 0 ? place.rail : null;
    // Once per drive, with room to stop and nothing else going on.
    if (!this.trainDone && !this.crossing && sign && sign.toLine < TRAIN_NOTICE && sign.toLine > speed * 1.5 + (speed * speed) / 5 + CAR.front) {
      this.trainDone = true;
      const pick = this.rng();
      const dir = pick < 0.5 ? 1 : -1;
      const { speed: pace, lead, width } = TRAIN_CONFIG;
      const list = consist(pick);
      this.train = { dir, x: -dir * pace * lead, time: 0, long: lengthOf(list) };
      rail.active = true;
      this.trainCars = list.map((car, i) => ({ ...car, id: `train-${i}`, what: 'a train', index: i, width, v: pace, heading: dir > 0 ? 0 : Math.PI, x: 0, y: rail.h, z: rail.z }));
      this.placeTrain();
    }
    const t = this.train;
    if (t) {
      t.time += dt;
      t.x += t.dir * TRAIN_CONFIG.speed * dt;
      this.placeTrain();
      const tail = t.x * t.dir - t.long;
      if (tail > 10) rail.active = false;
      if (tail > -rail.west) { this.train = null; this.trainCars = []; }
    }
    this.gate = rail.active ? Math.min(1, Math.max(0, (t.time - GATE_DOWN[0]) / (GATE_DOWN[1] - GATE_DOWN[0])))
      : Math.max(0, this.gate - dt / GATE_UP);
  }

  placeTrain() {
    const { dir, x } = this.train;
    for (const c of this.trainCars) {
      const at = x - dir * c.behind;
      c.prev = { x: this.train.time ? c.x : at, y: c.y, z: c.z };
      c.x = at;
    }
  }

  /**
   * How loud the crossing is where the driver sits: { bell, rumble, horn }, each 0..1. pitch: how much higher the horn
   * sounds while the train comes closer, and lower once it is past.
   */
  noise(x, z) {
    const { rail } = this.net;
    if (!rail) return { bell: 0, rumble: 0, horn: 0, pitch: 1 };
    const near = (d, range = BELL_RANGE) => Math.max(0, 1 - d / range) ** 2;
    const train = Math.min(...this.trainCars.map((c) => Math.max(0, Math.hypot(c.x - x, c.z - z) - c.length / 2 + 6)), Infinity);
    const out = { bell: rail.active ? near(Math.hypot(x, z - rail.z)) : 0, rumble: near(train), horn: 0, pitch: 1 };
    const t = this.train;
    if (t) {
      const [dx, dz] = [t.x - x, rail.z - z];
      const away = Math.hypot(dx, dz) || 1;
      out.pitch = 343 / (343 + (dx / away) * t.dir * TRAIN_CONFIG.speed);
      if (this.horn) out.horn = near(away, HORN_RANGE);
    }
    return out;
  }

  /** The engineer is sounding the horn. */
  get horn() { return !!this.train && sounding((-this.train.x * this.train.dir) / TRAIN_CONFIG.speed); }

  // ---------------------------------------------------------------- log trucks

  sendTruck(encounter) {
    const { traffic, net } = this;
    this.met.add(encounter);
    const path = traffic.lane(net.road[encounter.road], 1, 0);
    for (const c of [...traffic.cars]) if (c.path === path && Math.abs(c.d - encounter.s) < 45) traffic.remove(c);
    traffic.addTruck(path, encounter.s, encounter.speed);
  }

  /** For practice at night: one car to dim for, coming or going. */
  sendCar({ road, s, dir, speed }) {
    const { traffic, net } = this;
    const path = traffic.lane(net.road[road], dir, 0);
    const d = dir > 0 ? s : path.length - s;
    for (const c of [...traffic.cars]) if (c.path === path && Math.abs(c.d - d) < 40) traffic.remove(c);
    traffic.add(path, d, speed, { ...trafficKind(vehicleOf('toyota-corolla')), cap: speed });
  }

  /** For practice: a line of cars comes to the 4-way stop at this end of a road from the side. */
  sendCrossing({ node, arm }) {
    const { traffic } = this;
    const side = Object.keys(node.arms).find((a) => a !== arm && a !== OPPOSITE[arm]);
    const { road, end } = node.arms[side];
    const path = traffic.lane(road, end ? 1 : -1, 0);
    for (const c of [...traffic.cars]) if (c.path === path) traffic.remove(c);
    for (let i = 0; i < 8; i++) traffic.add(path, path.length - 50 - i * 24, 8);
  }

  /** gap runs from our front bumper to the truck's tail, negative once alongside. */
  nearestTruck({ place }) {
    if (place?.type !== 'road') return null;
    const same = this.traffic.cars.filter((c) => c.path.road?.id === place.road && c.path.dir === place.dir);
    if (!same.some((c) => c.kind === 'truck')) return null;
    const d = place.dir > 0 ? place.s : this.net.road[place.road].length - place.s;
    let best = null;
    for (const c of same) {
      if (c.kind !== 'truck') continue;
      const gap = c.d - d - CAR.front - c.length / 2;
      if (gap > -120 && gap < 130 && (!best || Math.abs(gap) < Math.abs(best.gap))) best = { id: c.id, gap, length: c.length, d: c.d, slowing: c.braking || c.v < CREEP };
    }
    if (best) best.between = same.some((c) => c.kind !== 'truck' && c.d > d && c.d < best.d);
    return best;
  }

  // ---------------------------------------------------------------- weather

  updateWeather(dt, place) {
    if (this.sky) {
      this.clap = Math.max(this.clap, this.sky.update(dt, this.weather));
      this.traffic.wet = this.weather.raining;
      return;
    }
    if (place?.type === 'road' && this.base.has(place.road)) this.progress = this.base.get(place.road) + place.s;
    const at = ([road, s]) => this.base.get(road) + s;
    const within = (lead) => STORMS.some(({ from, to }) => this.progress > at(from) - lead && this.progress < at(to));
    const w = this.weather;
    w.raining = within(0);
    w.cloud = approach(w.cloud, within(CLOUD_LEAD) ? 1 : 0, dt / 5);
    w.rain = approach(w.rain, w.raining ? 1 : 0, dt / 3);
    w.wet = approach(w.wet, w.raining ? 1 : 0, dt / (w.raining ? 3 : 10));
    this.traffic.wet = w.raining;
  }

  // ---------------------------------------------------------------- deer

  updateDeer(dt, player) {
    const { place, speed } = player;
    if (!this.crossing && place?.type === 'road' && place.dir > 0 && speed > 6) {
      const zone = DEER_ZONES.find((z) => z.road === place.road && place.s > z.from && place.s < z.to && !this.deerDone.has(z));
      const s = zone && this.clearSpot(place, speed);
      if (s) {
        this.deerDone.add(zone);
        this.stepOut(zone, s, place);
      }
    }
    const c = this.crossing;
    if (!c) return;
    c.time += dt;
    const frozen = c.along >= c.stare && c.time < DEER_FREEZE;
    const pace = c.struck || frozen ? 0 : c.along < c.stare ? DEER_PACE : DEER_BOLT;
    c.along += pace * dt;
    for (const deer of this.deer) {
      deer.v = c.along - deer.behind > 0 ? pace : 0;
      deer.along = Math.max(0, c.along - deer.behind);
      this.placeDeer(deer, c);
    }
    if (this.deer.at(-1).along > c.width) {
      this.deer.length = 0;
      this.crossing = null;
    }
  }

  /** Somewhere ahead that gives the driver time to stop, and every AI driver too. */
  clearSpot(place, speed) {
    const road = this.net.road[place.road];
    const near = place.s + Math.max(50, speed * DEER_WARNING);
    for (let s = near; s < near + 45 && s < road.length - 60; s += 5) {
      const caught = this.traffic.cars.some((c) => {
        if (c.path.road !== road) return false;
        const to = c.path.dir > 0 ? s - c.d : road.length - s - c.d;
        return to > c.v * 0.8 - 6 && to < (c.v * c.v) / 9 + c.length;
      });
      if (!caught) return s;
    }
    return null;
  }

  stepOut(zone, s, place) {
    const road = this.net.road[zone.road];
    const side = road.med || this.rng() < 0.6 ? 1 : -1; // from the right, or either side of a two-lane
    const edge = road.paved + 9;
    const lane = place.lateral > road.med && place.lateral < road.paved ? place.lateral : road.med + LANE / 2;
    this.crossing = {
      id: zone.road, road, s, side, edge, time: 0, along: 0, struck: false,
      stare: edge - side * lane, // freezes in the driver's lane
      width: edge * 2,
    };
    const animal = (behind, size, offset) => ({
      id: `deer-${behind}`, what: 'a deer', length: 1.5 * size, width: 0.45, size, behind, offset, along: 0, v: 0, buck: size === 1,
    });
    this.deer.push(animal(0, 1, 0), animal(4.5, 0.8, 1.6));
    if (this.dim) this.deer.push(animal(8, 0.88, -1.4)); // where there is one there are more
    for (const deer of this.deer) {
      this.placeDeer(deer, this.crossing);
      deer.prev = { x: deer.x, y: deer.y, z: deer.z };
    }
  }

  placeDeer(deer, { road, s, side, edge }) {
    deer.prev = { x: deer.x, y: deer.y, z: deer.z };
    const p = this.net.sample(road, s + deer.offset);
    deer.lat = side * (edge - deer.along);
    deer.road = road;
    deer.s = s + deer.offset;
    deer.x = p.x - p.dz * deer.lat;
    deer.z = p.z + p.dx * deer.lat;
    deer.y = this.net.height(deer.x, deer.z);
    deer.heading = Math.atan2(-side * p.dx, side * p.dz);
  }

  // ---------------------------------------------------------------- work zones

  updateFlaggers(dt, player) {
    const { place, speed } = player;
    for (const zone of this.net.workZones) {
      zone.time += dt;
      const on = place?.type === 'road' && place.road === zone.id && place.dir > 0;
      const toLine = on ? zone.line - place.s - CAR.front : null;
      const coming = on && toLine > -1 && toLine < 130;
      const inside = on && toLine <= -1 && place.s < zone.end + CAR.front;
      if (!on) Object.assign(zone, { served: false, waited: 0 });
      const show = (go) => Object.assign(zone, { go, time: 0 });

      // The student always gets the STOP paddle, with room to brake for it.
      if (coming && !zone.served) {
        if (zone.go === 1) {
          if (toLine > FLAG_NOTICE) { zone.next = -1; show(0); } else zone.served = true;
        }
        if (speed < 0.25 && toLine < 100) zone.waited += dt;
        if (zone.waited > 3) zone.served = true;
      }
      const mayGo = !coming || zone.served;
      if (zone.go === 1) {
        if (!zone.divided && !coming && !inside && zone.time > FLAG_GREEN) { zone.next = -1; show(0); }
      } else if (zone.go === -1) {
        if (zone.time > FLAG_GREEN || (coming && zone.served && zone.time > 5)) { zone.next = 1; show(0); }
      } else if (zone.time > FLAG_CLEAR && (zone.divided || !this.occupied(zone, place))) {
        if (zone.divided) { if (mayGo) show(1); } else if (zone.next === 1 && mayGo) show(1);
        else show(-1);
      }
    }
  }

  /** Anyone in the shared lane, or too close to its line to stop. */
  occupied({ road, id, line, back }, place) {
    if (place?.type === 'road' && place.road === id && place.s > line - 1 && place.s < back) return true;
    return this.traffic.cars.some((c) => {
      if (c.path.road !== road) return false;
      const committed = c.v > 1 ? (c.v * c.v) / 6.4 : 0;
      const half = c.length / 2;
      const s = c.path.dir > 0 ? c.d : road.length - c.d;
      return c.path.dir > 0 ? s + half > line + 0.5 - committed && s - half < back : s - half < back - 0.5 + committed && s + half > line;
    });
  }

  updateCones(dt, player) { this.cone = pushCones(this.cones, dt, player, this.net.height, this.rng) > 0; }

  // ---------------------------------------------------------------- what to tell the driver

  /** One line for the HUD about the most pressing hazard: { kind, text } or null. */
  advice(place, limit, mph) {
    if (this.crowd?.warned) return { kind: 'stop', text: 'Pedestrian crossing. Stop and wait' };
    const road = place?.type === 'road' ? place : null;
    const line = road?.flagger;
    if (line && line.toLine > 0 && line.toLine < 130) {
      return line.paddle === 'stop' ? { kind: 'stop', text: 'Flagger: STOP at the line' } : { kind: 'work', text: 'Flagger: SLOW. Follow the cones' };
    }
    const rail = road?.rail;
    if (rail && rail.toLine > -1 && rail.toLine < TRAIN_NOTICE) {
      return rail.active ? { kind: 'stop', text: 'Train! Stop before the white line' } : { kind: 'warn', text: 'Railroad crossing. Be ready to stop' };
    }
    if (this.crossing) return { kind: 'warn', text: 'Deer! Brake, and stay in your lane', urgent: true };
    if (this.truck && this.truck.gap > 0 && this.truck.gap < 90 && !this.truck.between && mph > 15) {
      if (road?.roadway?.line === 'passing') return { kind: 'warn', text: 'Passing zone. Signal and pass if clear' };
      return { kind: 'warn', text: `Log truck: ${Math.min(9.9, this.truck.gap / (mph / MPH)).toFixed(1)} s ahead. Keep 3 s` };
    }
    if (road?.leftLight === 'flash' && road.dir > 0 && road.toStopLine < 45 && ARROWS.some((a) => a.road === road.road)) {
      return { kind: 'warn', text: 'Flashing yellow arrow. Let oncoming cars go first' };
    }
    const first = this.turnOf(place);
    if (first) return { kind: 'warn', text: 'The other car goes first', urgent: true };
    if (road) {
      const bend = this.net.road[road.road].curves?.find((c) => road.dir > 0 && road.s > c.from - 90 && road.s < c.to);
      if (bend) return { kind: 'warn', text: `Sharp curve. ${bend.mph} mph is safe` };
    }
    if (this.weather.raining && (this.sky?.news ?? true)) return { kind: 'rain', text: `Wet road. Stay at or below ${limit - wetMargin(limit)} mph` };
    if (road?.dir > 0) {
      const { work } = this.net.road[road.road];
      if (work && road.s > work.line - 230 && road.s < work.to) {
        const early = road.s < work.line;
        return { kind: 'work', text: early && work.divided ? 'Right lane closed. Merge left' : early ? 'Road work ahead. Be ready to stop' : 'Work zone. Speeding costs double' };
      }
      const zone = DEER_ZONES.find((z) => z.road === road.road && road.s > z.sign - 40 && road.s < z.to + 60);
      if (zone && !this.deerDone.has(zone)) return { kind: 'warn', text: 'Deer crossing. Be ready to brake' };
    }
    return null;
  }
}

/** Cones across the closed lane, along it, and back out again. */
function coneLine(net, zone) {
  const { road, taper, shut, end, divided, id } = zone;
  const outer = road.paved - 0.3;
  const inner = divided ? road.med + LANE - 0.05 : 0.1;
  const at = (s) => outer + (inner - outer) * (s < shut[0] ? (s - taper) / (shut[0] - taper) : s > shut[1] ? (end - s) / (end - shut[1]) : 1);
  const cones = [];
  for (let s = taper; s <= end; s += s < shut[0] ? 5 : 7) {
    const p = net.sample(road, s);
    const lat = at(s);
    const x = p.x - p.dz * lat;
    const z = p.z + p.dx * lat;
    cones.push({ zone: id, home: { x, y: net.height(x, z), z } });
  }
  return cones;
}

/** Knock over cones the car touches and let them roll. Returns how many it hit this step. */
export function pushCones(cones, dt, { x, z, dx, dz, speed }, height, rng) {
  let hits = 0;
  for (const cone of cones) {
    if (cone.hit) {
      if (cone.vx === 0 && cone.vz === 0) continue;
      cone.vy -= 9.8 * dt;
      cone.x += cone.vx * dt; cone.y += cone.vy * dt; cone.z += cone.vz * dt;
      cone.tilt = Math.min(Math.PI / 2, cone.tilt + 9 * dt);
      const ground = height(cone.x, cone.z) + 0.16;
      if (cone.y < ground && cone.vy < 0) Object.assign(cone, { y: ground, vx: 0, vz: 0, tilt: Math.PI / 2 });
      continue;
    }
    const rx = cone.x - x;
    const rz = cone.z - z;
    if (Math.abs(rx) > 4 || Math.abs(rz) > 4) continue;
    if (Math.abs(rx * dx + rz * dz) > CAR.front + 0.15 || Math.abs(rz * dx - rx * dz) > CAR.half + 0.13) continue;
    const push = speed * 0.8 + Math.sign(speed || 1) * 1.5;
    Object.assign(cone, { hit: true, vx: dx * push - dz * (rng() - 0.5) * 4, vz: dz * push + dx * (rng() - 0.5) * 4, vy: 2 + Math.abs(speed) * 0.12 });
    hits++;
  }
  return hits;
}
