// White-tailed deer beside the roads: how they look, where they graze and when they run. Pure logic, no rendering. The
// ones that step into the road are in hazards.js; these only ever run away from it.
import { beside, free } from './countryside.js';
import { dice } from './songs.js';

/** Sizes in m, colors in hex. Deer of the Deep South are a good deal smaller and leaner than those up north. */
export const DEER_CONFIG = {
  shoulder: { buck: 0.9, doe: 0.8, yearling: 0.68 },
  long: 1.5, // nose to rump
  weight: { buck: 64, doe: 43 }, // kg, for whoever wonders
  coats: {
    summer: { back: '#8f4f2b', side: '#a8623a', leg: '#a4673f', face: '#8a5232' }, // reddish-brown, about April to September
    winter: { back: '#6a5847', side: '#8c7560', leg: '#8a6f55', face: '#77634f' }, // gray-brown
  },
  white: '#f0e9dc', // belly, throat, inside of the ears, rump and the underside of the tail
  nose: '#17130f', hoof: '#1d1815', antler: '#c3ac85',
  pace: { walk: 1.1, bolt: 11.5 }, // m/s
  hop: 0.55, // m, at the top of a bound
};
export const coatOf = (month) => (month >= 3 && month <= 8 ? 'summer' : 'winter'); // month: 0..11

/** How many of the herds are out: most at dawn and dusk, few in the heat of the day. */
export const OUT = { noon: 0.35, dim: 1, night: 0.75 };
const EVERY = 95; // m of road from one place to look at to the next
const TOWNS = [['us82', 0, 420], ['red-clay-rd', 560, 900], ['county-12', 0, 200]];
const EDGE = [15, 27]; // m beyond the pavement
const THICKET = { reach: 30, trees: 5 }; // a herd keeps this near to this many trees
export const NOTICE = { look: 85, bolt: 42, slow: 20 }; // m: heads come up, they run from a moving car, and from a slow one
const RUN = 75; // m, by then they are among the trees
const BACK = 340; // m: once the car is this far away they are out again

/** trees: [{ x, z }]. Returns [{ x, z, road, bold, deer: [{ x, z, size, buck, turn }] }]; bold: 0..1, see OUT. */
export function herds(net, trees) {
  const roll = dice(1903);
  const squares = new Map();
  const key = (x, z) => `${Math.floor(x / 30)}|${Math.floor(z / 30)}`;
  for (const t of trees) { const k = key(t.x, t.z); if (!squares.has(k)) squares.set(k, []); squares.get(k).push(t); }
  const near = (x, z, r) => {
    const found = [];
    for (let i = -1; i < 2; i++) for (let j = -1; j < 2; j++) for (const t of squares.get(key(x + i * 30, z + j * 30)) ?? []) if (Math.hypot(t.x - x, t.z - z) < r) found.push(t);
    return found;
  };
  const list = [];
  for (const road of net.route) {
    if (road.type === 'ramp' || road.med === 2) continue; // not between the malls
    let last = -Infinity;
    for (let s = 70 + roll() * 60; s < road.length - 70; s += EVERY * (0.7 + 0.6 * roll())) {
      if (TOWNS.some(([id, from, to]) => id === road.id && s > from && s < to)) continue;
      const [side, out, bold, count] = [roll() < 0.5 ? 1 : -1, EDGE[0] + roll() * (EDGE[1] - EDGE[0]), roll(), 2 + Math.floor(roll() * 2.4)];
      const at = beside(net, road, s, side, out);
      if (s - last < 180 || !free(net, at.x, at.z, 9) || net.clearance(at.x, at.z) < EDGE[0] - 1 || near(at.x, at.z, THICKET.reach).length < THICKET.trees) continue;
      const deer = [];
      for (let k = 0; k < count; k++) {
        for (let tries = 0; tries < 6; tries++) {
          const [a, r] = [roll() * 6.283, 1.5 + roll() * 5.5];
          const [x, z] = [at.x + Math.cos(a) * r, at.z + Math.sin(a) * r];
          if (net.clearance(x, z) < 12 || near(x, z, 1.8).length || deer.some((d) => Math.hypot(d.x - x, d.z - z) < 2.2)) continue;
          deer.push({ x, z, turn: roll() * 6.283, buck: !k && roll() < 0.35, size: k === 2 ? 'yearling' : null, phase: roll() * 100 });
          break;
        }
      }
      if (deer.length < 2) continue;
      for (const d of deer) d.size = DEER_CONFIG.shoulder[d.buck ? 'buck' : d.size ?? 'doe'] / DEER_CONFIG.shoulder.buck;
      list.push({ ...at, road: road.id, s, bold, deer });
      last = s;
    }
  }
  return list;
}

const ease = (v, target, step) => v + Math.min(step, Math.max(-step, target - v));

/** Grazing herds. update() moves them; seen holds those near enough to draw. */
export class Herds {
  constructor(net, trees) {
    this.net = net;
    this.herds = herds(net, trees);
    this.seen = [];
    this.time = 0;
    for (const herd of this.herds) this.rest(herd);
  }

  /** Back to where they graze. */
  rest(herd) {
    Object.assign(herd, { state: 'graze', ran: 0 });
    herd.deer.forEach((d) => Object.assign(d, { px: d.x, pz: d.z, heading: d.turn, graze: 1, run: 0, flag: 0, glance: 0, v: 0, wait: 0 }));
  }

  /** car: { x, z, dx, dz, speed }; out: the share of the herds that is out, see OUT; reach: m within which they are drawn. */
  update(dt, car, out, reach = 260) {
    this.time += dt;
    this.seen.length = 0;
    for (const herd of this.herds) {
      const away = Math.hypot(herd.x - car.x, herd.z - car.z);
      if (herd.state === 'gone') { if (away > BACK) this.rest(herd); continue; }
      if (herd.bold > out || (away > reach && herd.state !== 'bolt')) { if (herd.state !== 'graze') this.rest(herd); continue; }
      const moving = Math.abs(car.speed) > 1.5;
      if (herd.state !== 'bolt') {
        const [near, far] = [Math.abs(car.speed) > 6 ? NOTICE.bolt : NOTICE.slow, NOTICE.look];
        if (moving && away < near) this.bolt(herd, car); else herd.state = moving && away < far ? 'look' : 'graze';
      }
      let left = 0;
      for (const d of herd.deer) {
        const toCar = Math.atan2(car.z - d.pz, car.x - d.px);
        if (herd.state === 'bolt') {
          d.wait -= dt; // one goes, the others follow
          const go = d.wait <= 0;
          d.v = ease(d.v, go ? DEER_CONFIG.pace.bolt : 0, 16 * dt);
          d.heading = turnTo(d.heading, d.away, go ? 7 * dt : 0);
          d.px += Math.cos(d.heading) * d.v * dt;
          d.pz += Math.sin(d.heading) * d.v * dt;
          d.graze = ease(d.graze, 0, 5 * dt); d.run = ease(d.run, go ? 1 : 0, 5 * dt); d.flag = ease(d.flag, 1, 6 * dt); d.glance = ease(d.glance, 0, 4 * dt);
          d.ran = (d.ran ?? 0) + d.v * dt;
          if (d.ran < RUN) left++;
        } else {
          const up = herd.state === 'look' || Math.sin(this.time * 0.35 + d.phase) > 0.72; // now and then one looks up by itself
          d.graze = ease(d.graze, up ? 0 : 1, (up ? 2.6 : 0.9) * dt);
          d.flag = ease(d.flag, herd.state === 'look' ? 0.35 : 0, 2 * dt);
          const side = Math.atan2(Math.sin(toCar - d.heading), Math.cos(toCar - d.heading));
          d.glance = ease(d.glance, herd.state === 'look' ? Math.max(-1.35, Math.min(1.35, side)) : 0, 3 * dt);
          left++;
        }
      }
      if (!left) { herd.state = 'gone'; for (const d of herd.deer) d.ran = 0; continue; }
      for (const d of herd.deer) if (!(d.ran >= RUN)) this.seen.push(d);
    }
    return this.seen;
  }

  /** Off into the trees: the way that leads farthest from every road and from the car. */
  bolt(herd, car) {
    herd.state = 'bolt';
    const from = Math.atan2(herd.z - car.z, herd.x - car.x);
    let [best, most] = [from, -Infinity];
    for (let k = 0; k < 16; k++) {
      const a = (k / 16) * 2 * Math.PI;
      const [first, second, third] = [18, 42, RUN].map((r) => this.net.clearance(herd.x + Math.cos(a) * r, herd.z + Math.sin(a) * r));
      if (Math.min(first, second, third) < 14) continue; // never over a road
      const worth = Math.min(third, 90) + Math.min(first, 40) + 16 * Math.cos(a - from);
      if (worth > most) [best, most] = [a, worth];
    }
    if (most === -Infinity) { herd.state = 'look'; return; }
    herd.deer.forEach((d, i) => { d.away = best + (i - 1) * 0.12; d.wait = i * 0.22; d.ran = 0; });
  }
}

function turnTo(a, target, step) {
  const d = Math.atan2(Math.sin(target - a), Math.cos(target - a));
  return a + Math.min(step, Math.max(-step, d));
}
