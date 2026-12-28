// People on foot in a town with signals: they wait for WALK, look, cross, go round corners, stroll round their block or stand
// about, and never step in front of a moving car. Notices when the student drives onto a crosswalk. No rendering, no grading.
import { CAR } from './garage.js';
import { inTheWay } from './traffic.js';

const CURB = 0.15;
export const ARMS = { N: { x: 0, z: -1 }, E: { x: 1, z: 0 }, S: { x: 0, z: 1 }, W: { x: -1, z: 0 } };
const across = (arm) => ({ x: -ARMS[arm].z, z: ARMS[arm].x });
const BAND = 2.8; // m from the edge of the intersection to the centre of a crosswalk
const BAND_HALF = 1.4;
const pavedOf = (node, arm) => node.arms[arm].road.paved; // centreline to curb
const waitAt = (node, arm) => pavedOf(node, arm) + 1.1; // where people stand on the sidewalk
const LOOKS = 1.1; // s that someone looks left and right at the curb before they cross
const CAUTIOUS = 15; // m: with a car moving this near, they stay on the curb
const PER_CORNER = 4; // people around each intersection
const WAITED = 12; // s a driver's courtesy is remembered

/** Point on a crosswalk: lat metres across the street, along its depth by off. */
export function crosswalkPoint(node, arm, lat, off = 0) {
  const a = ARMS[arm];
  const l = across(arm);
  return { x: node.x + a.x * (node.half + BAND + off) + l.x * lat, z: node.z + a.z * (node.half + BAND + off) + l.z * lat };
}

export class Walkers {
  /** nodes: intersections with people. more: { each: around every one, strollers: [{ x0, x1, z0, z1, y }] blocks, y a height or y(x, z), idlers: [{ x, z, heading, y }], reach: m from the student within which they move } */
  constructor(net, traffic, nodes, rng = Math.random, { each = PER_CORNER, strollers = [], idlers = [], reach = Infinity } = {}) {
    Object.assign(this, { net, traffic, nodes, rng, each, strollers, idlers, reach });
  }

  /** Everyone back to the curb. */
  settle() {
    this.peds = [];
    this.time = 0;
    this.stood = 9;
    this.on = new Set(); // crosswalks the student's car is touching
    this.waited = new Map(); // crosswalk -> when the student last had to wait there
    this.event = null;
    this.warned = null;
    let id = 0;
    const someone = (o) => {
      const ped = { id: `ped-${id++}`, what: 'a pedestrian', length: 0.5, width: 0.5, pace: 1.4 + this.rng() * 0.25, off: 0, v: 0, inRoad: false, ...o };
      if (ped.state === 'wait') ped.off = (this.rng() - 0.5) * 1.8;
      ped.look = this.rng();
      return this.peds[this.peds.push(ped) - 1];
    };
    for (const node of this.nodes) {
      for (let i = 0; i < this.each; i++) {
        const ped = someone({ node, arm: 'NESW'[(i + node.x / 130 | 0) % 4], side: i % 2 ? 1 : -1, state: 'wait', going: null, lat: 0, y: node.h + CURB });
        ped.lat = ped.side * waitAt(node, ped.arm);
        this.move(ped);
        ped.prev = { x: ped.x, y: ped.y, z: ped.z };
      }
    }
    for (const block of this.strollers) {
      const ped = someone({ state: 'stroll', block, s: this.rng() * 2 * (block.x1 - block.x0 + block.z1 - block.z0), way: this.rng() < 0.5 ? 1 : -1, y: block.y, node: null });
      ped.pace *= 0.82 + this.rng() * 0.2;
      this.stroll(ped, 0);
      ped.prev = { x: ped.x, y: ped.y, z: ped.z };
    }
    for (const spot of this.idlers) { const ped = someone({ state: 'idle', node: null, ...spot }); ped.prev = { x: ped.x, y: ped.y, z: ped.z }; }
  }

  walk(dt, player) {
    this.time += dt;
    this.event = null;
    this.stood = player.speed < 0.5 ? this.stood + dt : 0; // s that the student's car has been standing
    for (const ped of this.peds) if (Math.abs(ped.x - player.x) < this.reach && Math.abs(ped.z - player.z) < this.reach) this.updatePed(ped, dt, player);
    this.watchCrosswalks(player);
  }

  /** Round and round their block. */
  stroll(ped, step) {
    const { x0, x1, z0, z1 } = ped.block;
    const [w, d] = [x1 - x0, z1 - z0];
    const round = 2 * (w + d);
    ped.s = (ped.s + ped.way * step + round) % round;
    let s = ped.s;
    let at = [x0 + s, z0, 1, 0];
    if (s >= w) { s -= w; at = [x1, z0 + s, 0, 1]; if (s >= d) { s -= d; at = [x1 - s, z1, -1, 0]; if (s >= w) { s -= w; at = [x0, z1 - s, 0, -1]; } } }
    [ped.x, ped.z, ped.ux, ped.uz] = [at[0], at[1], at[2] * ped.way, at[3] * ped.way];
    if (typeof ped.block.y === 'function') ped.y = ped.block.y(ped.x, ped.z); // up and down a sloping street
    const to = Math.atan2(ped.uz, ped.ux);
    const off = Math.atan2(Math.sin(to - (ped.heading ?? to)), Math.cos(to - (ped.heading ?? to)));
    ped.heading = (ped.heading ?? to) + off * (step ? 0.12 : 1); // they turn round a corner, not at it
  }

  /** For practice: everyone at this intersection keeps to these two crosswalks, one on each side. */
  gather({ node, arms }) {
    this.peds.filter((p) => p.node === node).forEach((ped, i) => {
      Object.assign(ped, { arm: arms[i >> 1], side: i % 2 ? 1 : -1, state: 'wait', going: null, stays: true });
      ped.lat = ped.side * waitAt(node, ped.arm);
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
    if (ped.struck || ped.state === 'idle') return;
    if (ped.state === 'stroll') { ped.v = ped.pace; this.stroll(ped, ped.pace * dt); return; }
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
    ped.inRoad = Math.abs(ped.lat) < pavedOf(ped.node, ped.arm);
    ped.y = ped.node.h + (ped.inRoad ? 0 : CURB);
    this.move(ped);
    if (ped.lat * ped.side > -waitAt(ped.node, ped.arm)) return;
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
    ped.goal = { arm, side, lat: side * waitAt(ped.node, arm), ...crosswalkPoint(ped.node, arm, side * waitAt(ped.node, arm), ped.off) };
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
    return ahead > -3 && ahead < 5 + speed * 2.2 && Math.abs((mid.z - z) * dx - (mid.x - x) * dz) < pavedOf(ped.node, ped.arm) + 2;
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
    for (const node of this.nodes) {
      if (Math.abs(node.x - x) > 45 || Math.abs(node.z - z) > 45) continue;
      for (const arm of 'NESW') {
        const key = node.id + arm;
        const a = ARMS[arm];
        const l = across(arm);
        const along = (x - node.x) * a.x + (z - node.z) * a.z;
        const lat = (x - node.x) * l.x + (z - node.z) * l.z;
        const facing = dx * a.x + dz * a.z;
        const reach = Math.abs(facing) * CAR.front + Math.sqrt(Math.max(0, 1 - facing * facing)) * CAR.half;
        const touching = Math.abs(along - node.half - BAND) < BAND_HALF + reach && Math.abs(lat) < pavedOf(node, arm) + 0.5;
        const conflict = this.peds.some((p) => p.node === node && p.arm === arm && inTheWay(p, x, z));
        const gap = (node.half + BAND - along) * Math.sign(facing) - reach - BAND_HALF;
        if (!touching && conflict && Math.abs(lat) < pavedOf(node, arm) && Math.abs(facing) > 0.5 && gap > -0.5 && gap < 14) {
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
}
