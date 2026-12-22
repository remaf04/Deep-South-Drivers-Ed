// Regional hazards: log trucks, deer, rainstorms and flagger-controlled work zones.
// Decides what happens and when. No rendering, and no grading (see rules.js).
import { LANE } from './network.js';
import { CAR, MPH } from './physics.js';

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

/** Log trucks the student is sure to meet. */
const TRUCKS = [
  { road: 'us82', s: 925, speed: 16, onStart: true },
  { road: 'county-12', s: 42, speed: 3, after: 'red-clay-rd', node: 'town' }, // pulls away just out of sight
];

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
    this.cones = net.workZones.flatMap((zone) => coneLine(net, zone));
    this.reset();
  }

  /** Clear skies, cones upright, nobody crossing. Call before an exam; start is { road, s } or null. */
  reset(start = null) {
    this.weather = { cloud: 0, rain: 0, wet: 0, raining: false };
    this.deer = [];
    this.crossing = null;
    this.deerDone = new Set();
    this.met = new Set();
    this.lastRoad = null;
    this.progress = -Infinity;
    this.cone = false;
    this.truck = null;
    for (const cone of this.cones) Object.assign(cone, cone.home, { hit: false, vx: 0, vy: 0, vz: 0, tilt: 0 });
    for (const zone of this.net.workZones) Object.assign(zone, { go: 1, next: -1, time: 0, waited: 0, served: false });
    this.traffic.wet = false;
    this.traffic.deer = this.deer;
    const first = start && TRUCKS.find((t) => t.onStart && t.road === start.road && start.s < t.s && start.s > t.s - 400);
    if (first) this.sendTruck(first);
  }

  /** Moving things besides traffic that the car can hit. */
  get movers() { return this.deer; }

  /** Something moving was hit. */
  strike(id) { if (this.deer.some((d) => d.id === id) && this.crossing) this.crossing.struck = true; }

  get grip() { return 1 - (1 - RAIN_GRIP) * this.weather.wet; }

  /** player: { x, z, dx, dz, speed, place }, as for Traffic. */
  update(dt, player) {
    const { place } = player;
    this.updateWeather(dt, place);
    this.updateFlaggers(dt, player);
    this.updateDeer(dt, player);
    this.updateCones(dt, player);
    if (place?.type === 'node') {
      const next = TRUCKS.find((t) => t.node === place.node && t.after === this.lastRoad && !this.met.has(t));
      if (next) this.sendTruck(next);
    }
    if (place?.type === 'road') this.lastRoad = place.road;
    this.truck = this.nearestTruck(player);
  }

  /** What the examiner needs to know this step. */
  report() {
    return { rain: this.weather.raining, truck: this.truck, deer: this.crossing?.id ?? null, cone: this.cone };
  }

  // ---------------------------------------------------------------- log trucks

  sendTruck(encounter) {
    const { traffic, net } = this;
    this.met.add(encounter);
    const path = traffic.lane(net.road[encounter.road], 1, 0);
    for (const c of [...traffic.cars]) if (c.path === path && Math.abs(c.d - encounter.s) < 45) traffic.remove(c);
    traffic.addTruck(path, encounter.s, encounter.speed);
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
      if (gap > -120 && gap < 130 && (!best || Math.abs(gap) < Math.abs(best.gap))) best = { id: c.id, gap, length: c.length, d: c.d };
    }
    if (best) best.between = same.some((c) => c.kind !== 'truck' && c.d > d && c.d < best.d);
    return best;
  }

  // ---------------------------------------------------------------- weather

  updateWeather(dt, place) {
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
      id: `deer-${behind}`, what: 'a deer', length: 1.7 * size, width: 0.55, size, behind, offset, along: 0, v: 0, buck: size === 1,
    });
    this.deer.push(animal(0, 1, 0), animal(4.5, 0.75, 1.6));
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

  updateCones(dt, { x, z, dx, dz, speed }) {
    this.cone = false;
    for (const cone of this.cones) {
      if (cone.hit) {
        if (cone.vx === 0 && cone.vz === 0) continue;
        cone.vy -= 9.8 * dt;
        cone.x += cone.vx * dt; cone.y += cone.vy * dt; cone.z += cone.vz * dt;
        cone.tilt = Math.min(Math.PI / 2, cone.tilt + 9 * dt);
        const ground = this.net.height(cone.x, cone.z) + 0.16;
        if (cone.y < ground && cone.vy < 0) Object.assign(cone, { y: ground, vx: 0, vz: 0, tilt: Math.PI / 2 });
        continue;
      }
      const rx = cone.x - x;
      const rz = cone.z - z;
      if (Math.abs(rx) > 4 || Math.abs(rz) > 4) continue;
      if (Math.abs(rx * dx + rz * dz) > CAR.front + 0.15 || Math.abs(rz * dx - rx * dz) > 1.03) continue;
      const push = speed * 0.8 + Math.sign(speed || 1) * 1.5;
      Object.assign(cone, { hit: true, vx: dx * push - dz * (this.rng() - 0.5) * 4, vz: dz * push + dx * (this.rng() - 0.5) * 4, vy: 2 + Math.abs(speed) * 0.12 });
      this.cone = true;
    }
  }

  // ---------------------------------------------------------------- what to tell the driver

  /** One line for the HUD about the most pressing hazard: { kind, text } or null. */
  advice(place, limit, mph) {
    const road = place?.type === 'road' ? place : null;
    const line = road?.flagger;
    if (line && line.toLine > 0 && line.toLine < 130) {
      return line.paddle === 'stop' ? { kind: 'stop', text: 'Flagger: STOP at the line' } : { kind: 'work', text: 'Flagger: SLOW. Follow the cones' };
    }
    if (this.crossing) return { kind: 'warn', text: 'Deer! Brake, and stay in your lane' };
    if (this.truck && this.truck.gap > 0 && this.truck.gap < 90 && !this.truck.between && mph > 15) {
      if (road?.roadway?.line === 'passing') return { kind: 'warn', text: 'Passing zone. Signal and pass if clear' };
      return { kind: 'warn', text: `Log truck: ${Math.min(9.9, this.truck.gap / (mph / MPH)).toFixed(1)} s ahead. Keep 3 s` };
    }
    if (this.weather.raining) return { kind: 'rain', text: `Wet road. Stay at or below ${limit - 10} mph` };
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

