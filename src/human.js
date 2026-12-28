// People: how they are built, what they wear, and how they move. Every character is a chain of joints (hips, spine, head,
// shoulders, elbows, knees, ankles) whose angles are worked out here; humanview.js draws them. No rendering in here.
import { random } from './surfaces.js';

/** m, for someone of 1.72 m: about seven and a half heads tall. */
export const BODY = {
  height: 1.72, head: 0.23, hip: 0.9, knee: 0.48, ankle: 0.09, legs: 0.092, // half the distance between the legs
  waist: 1, neck: 1.47, shoulder: 1.385, elbow: 1.115, wrist: 0.865, shoulders: 0.2, heel: -0.08, toe: 0.175,
};
const [THIGH, SHIN, UPPER, LOWER] = [BODY.hip - BODY.knee, BODY.knee - BODY.ankle, BODY.shoulder - BODY.elbow, BODY.elbow - BODY.wrist + 0.07];

/** Parts that not everyone has, by bit: see humanview.js. */
export const EXTRAS = ['short', 'long', 'curly', 'bun', 'cap', 'hardhat', 'backpack', 'briefcase', 'phone', 'vest', 'collar', 'sleeves', 'trousers', 'headless'];
export const bitsOf = (list) => list.reduce((sum, name) => sum + 2 ** EXTRAS.indexOf(name), 0);

const SKIN = ['#f3cdb0', '#e2b28d', '#cf9a70', '#b57f52', '#966341', '#7a4d31', '#653f2a'];
const HAIR = ['#17120f', '#2b1d14', '#4a3020', '#7a5230', '#b48a4e', '#8c8a86', '#6b2f1a'];
const JEANS = ['#3f5474', '#53708f', '#364863', '#6d8aa6'], KHAKI = ['#b39f79', '#8f7f5e', '#6d6a55'], DARK = ['#3a3d44', '#4d5058'];
const TEES = ['#e9e6df', '#b5433a', '#2f5d8a', '#4b7a52', '#d8a73f', '#33363c', '#7d5f8f', '#c9785c', '#7fa0b5'];
const SHIRTS = ['#dfe6ee', '#a9bfd6', '#c9d3c0', '#7e93ab', '#e4d3c4', '#8a4a45'];
const SHOES = ['#e8e6e1', '#2a2a2c', '#6b4a31', '#9a9ca0', '#7c3230'];

/** What each kind of person wears: [share of long trousers, of long sleeves, what they may carry]. */
export const ROLES = {
  pedestrian: { trousers: 0.72, sleeves: 0.25, carry: [['backpack', 0.24], ['briefcase', 0.12], ['phone', 0.22]], cap: 0.16 },
  country: { trousers: 0.85, sleeves: 0.35, carry: [], cap: 0.42 },
  worker: { trousers: 1, sleeves: 0.6, carry: [], wears: ['vest', 'hardhat'] },
  driver: { trousers: 1, sleeves: 0.45, carry: [], cap: 0.12 },
};

/** The gait of one leg over a stride that begins as its heel comes down: [mean, [cos, sin] of each harmonic], in rad. */
const GAIT = {
  hip: [0.215, [0.357, -0.071], [-0.044, -0.029], [0.006, 0.012]],
  knee: [0.405, [-0.039, -0.345], [-0.247, 0.129], [-0.019, 0.08]],
  ankle: [-0.002, [-0.012, 0.112], [0.006, -0.132], [-0.039, 0.018]],
};
const series = ([mean, ...list], phase) => list.reduce((sum, [c, s], k) => sum + c * Math.cos((k + 1) * phase) + s * Math.sin((k + 1) * phase), mean);

/** Heel and toe of a leg from the hip down: [[x, y]] with these angles. */
export function footOf(hip, knee, ankle) {
  const [a, b, c] = [hip, hip - knee, hip - knee + ankle];
  const [x, y] = [THIGH * Math.sin(a) + SHIN * Math.sin(b), -THIGH * Math.cos(a) - SHIN * Math.cos(b)];
  const [sin, cos] = [Math.sin(c), Math.cos(c)];
  return [BODY.heel, BODY.toe].map((toe) => [x + toe * cos + BODY.ankle * sin, y + toe * sin - BODY.ankle * cos]);
}
const legAt = (phase, long) => footOf(long * series(GAIT.hip, phase), Math.max(0, long * series(GAIT.knee, phase)), long * series(GAIT.ankle, phase));
/** m per rad that the foot on the ground goes back at this phase, in steps this long: the walk keeps time with it, so that no foot slides. */
export function footSpeed(phase, long) {
  const now = [legAt(phase, long), legAt(phase + Math.PI, long)];
  let [leg, end] = [0, 0];
  for (const i of [0, 1]) for (const j of [0, 1]) if (now[i][j][1] < now[leg][end][1]) [leg, end] = [i, j];
  return (now[leg][end][0] - legAt(phase + leg * Math.PI + 0.05, long)[end][0]) / 0.05;
}

/** Flex of shoulder and elbow, and how far the arm turns in, that bring a hand to [x, y, z] from the shoulder (z: out from the body). */
export function reach([x, y, z]) {
  const down = Math.hypot(y, z);
  const far = Math.min(Math.hypot(x, down), (UPPER + LOWER) * 0.995);
  const bend = Math.PI - Math.acos((UPPER * UPPER + LOWER * LOWER - far * far) / (2 * UPPER * LOWER));
  const lift = Math.acos((UPPER * UPPER + far * far - LOWER * LOWER) / (2 * UPPER * far));
  return { shoulder: Math.atan2(x, down) - lift, elbow: bend, out: Math.atan2(z, -y) };
}

let count = 0;

export class HumanCharacter {
  constructor(options = {}) {
    const { role = 'pedestrian', seed = count++, pose = 'stand', ...own } = options;
    const rnd = random(seed * 7919 + 13);
    const pick = (list) => list[Math.floor(rnd() * list.length)];
    const wear = ROLES[role] ?? ROLES.pedestrian;
    const extras = [...wear.wears ?? []];
    const figure = Math.floor(rnd() * 7); // 0 broad shoulders .. 6 broad hips
    if (!extras.includes('hardhat')) {
      const bare = rnd() < wear.cap;
      extras.push(...(bare ? ['cap', 'short'] : figure > 3 ? [pick(['long', 'bun', 'curly', 'long']), 'short'] : [pick(['short', 'short', 'curly'])]));
      if (rnd() < 0.05 && figure < 3) extras.splice(0, extras.length); // bald
    }
    const dressed = rnd() < 0.42;
    if (dressed) extras.push('collar');
    if (rnd() < wear.sleeves + (dressed ? 0.25 : 0)) extras.push('sleeves');
    if (rnd() < wear.trousers) extras.push('trousers');
    let left = rnd();
    if (pose === 'stand') for (const [thing, share] of wear.carry) { if (left < share) { extras.push(thing); break; } left -= share; }
    this.role = role;
    this.pose = pose;
    this.look = {
      height: 1 + (rnd() * 2 - 1) * 0.08, // of 1.72 m
      build: 0.94 + rnd() * 0.17,
      figure,
      skin: pick(SKIN), hair: pick(HAIR), shoes: pick(SHOES),
      top: pick(dressed ? SHIRTS : TEES),
      bottom: pick(rnd() < 0.55 ? JEANS : rnd() < 0.6 ? KHAKI : DARK),
      accent: role === 'worker' ? pick(['#ff6a13', '#d7f23a']) : pick(['#2b3a55', '#3a3a3d', '#8a2f2c', '#4c5a3a']),
      extras,
      ...own.look,
    };
    if (extras.includes('briefcase')) this.look.accent = pick(['#3b2a20', '#26262a']);
    this.phase = rnd() * Math.PI * 2;
    this.clock = rnd() * 60;
    this.walk = 0; // 0 standing .. 1 walking
    this.turned = 0; // of the head, rad to the right
    this.glance = { to: 0, left: rnd() * 3 };
    this.lag = 0;
    /** hip, knee and ankle, then shoulder, elbow and arm out, left before right; then the trunk. */
    this.a = { hipL: 0, hipR: 0, kneeL: 0, kneeR: 0, ankleL: 0, ankleR: 0, shoulderL: 0, shoulderR: 0, elbowL: 0, elbowR: 0, outL: 0, outR: 0, lean: 0, nod: 0, yaw: 0, sway: 0, breath: 0 };
    this.drop = 0; // m that the hips are below their height when standing straight
    this.rnd = rnd;
    this.update(0);
  }

  get extras() { return this.look.extras; }

  /**
   * speed: m/s over the ground; watch: rad to the right to turn the head to, or null to look around; checks: looks left
   * and right before it crosses. steer: rad the wheel is turned, for a driver.
   */
  update(dt, { wheel, speed = 0, watch = null, checks = false, steer = 0 } = {}) {
    const { a, clock } = this;
    this.clock += dt;
    if (this.pose === 'drive') { this.sit(steer, wheel); return this; }
    this.walk += (Math.min(1, speed / 0.5) - this.walk) * Math.min(1, dt * 7);
    if (speed < 0.02 && this.walk < 0.02) this.walk = 0;
    const size = this.look.height;
    // Slower walkers take shorter steps
    const long = this.walk * Math.min(1.14, 0.52 + speed * 0.44);
    if (speed > 0) this.phase = (this.phase + (speed * dt) / (size * Math.max(0.11 * Math.max(0.6, long), footSpeed(this.phase, long)))) % (Math.PI * 2);
    const still = 1 - this.walk;
    const shift = Math.sin(clock * 0.42) * still; // from one leg to the other
    const other = this.phase + Math.PI;
    for (const [side, phase, way] of [['L', this.phase, -1], ['R', other, 1]]) {
      const rest = Math.max(0, shift * way); // this leg takes no weight
      a[`hip${side}`] = long * series(GAIT.hip, phase) + rest * 0.13 + still * 0.01;
      a[`knee${side}`] = Math.max(0, long * series(GAIT.knee, phase)) + rest * 0.24 + still * 0.03;
      a[`ankle${side}`] = long * series(GAIT.ankle, phase) + rest * 0.11 + still * 0.02;
      a[`shoulder${side}`] = 0.03 - long * (0.36 * Math.cos(phase - 0.15) + 0.03 * Math.cos(2 * phase)) + still * 0.02 * Math.sin(clock * 0.8);
      a[`elbow${side}`] = 0.16 + long * (0.24 - 0.2 * Math.cos(phase - 0.35));
      a[`out${side}`] = 0.085;
    }
    a.lean = 0.02 + 0.035 * this.walk;
    a.breath = Math.sin(clock * 1.6) * (0.4 + 0.6 * still);
    a.sway = 0.022 * shift - 0.016 * this.walk * Math.cos(this.phase + 0.4 - Math.PI / 2) * 1;
    a.nod = 0.02;
    this.turnHead(dt, watch, checks, still);
    this.hold();
    // The lower foot stands on the ground
    this.drop = BODY.hip + Math.min(...[['hipL', 'kneeL', 'ankleL'], ['hipR', 'kneeR', 'ankleR']].flatMap((leg) => footOf(...leg.map((k) => a[k])).map(([, y]) => y)));
    return this;
  }

  turnHead(dt, watch, checks, still) {
    const { glance } = this;
    if (checks) glance.to = Math.sin(this.clock * 3.4) > 0 ? -1.15 : 1.15; // left, right, left
    else if (watch !== null) glance.to = Math.max(-1.25, Math.min(1.25, watch));
    else if ((glance.left -= dt) < 0) {
      glance.left = 1.5 + this.rnd() * 4;
      glance.to = this.rnd() < 0.45 ? 0 : (this.rnd() - 0.5) * (still > 0.5 ? 1.7 : 0.7);
    }
    this.turned += (glance.to - this.turned) * Math.min(1, dt * (checks ? 9 : 4.5));
    this.a.yaw = this.turned;
  }

  /** What the arms do besides swinging. */
  hold() {
    const { a, pose, extras } = this;
    if (pose === 'push') Object.assign(a, { shoulderL: 0.72, shoulderR: 0.72, elbowL: 0.62, elbowR: 0.62, outL: 0, outR: 0 });
    else if (pose === 'flag') Object.assign(a, { shoulderR: 0.5, elbowR: 0.95, outR: 0.1, elbowL: 0.35, shoulderL: 0.1, outL: 0.16 });
    else if (pose === 'work') { // with a shovel or a clipboard in both hands
      const t = Math.sin(this.clock * 1.5);
      Object.assign(a, { shoulderL: 0.62 + 0.12 * t, shoulderR: 0.42 - 0.1 * t, elbowL: 0.85, elbowR: 1.05, outL: -0.12, outR: -0.12, lean: 0.2 + 0.06 * t, nod: 0.3 });
    } else if (extras.includes('phone')) { Object.assign(a, { shoulderR: 0.5, elbowR: 1.62, outR: -0.18 }); if (Math.abs(this.turned) < 0.5) a.nod = 0.38; } else if (extras.includes('briefcase')) { a.shoulderR *= 0.45; a.elbowR = 0.06; }
  }

  /** At the wheel, hands at ten and two; they go along as it turns, as far as arms do. wheel: its middle from the hips, up its lean. */
  sit(steer = 0, wheel = { x: 0.45, y: 0.293, r: 0.18, lean: 0.4 }) {
    const { a } = this;
    const turn = Math.max(-0.75, Math.min(0.75, steer));
    Object.assign(a, { hipL: 1.33, hipR: 1.33, kneeL: 0.78, kneeR: 0.78, ankleL: 0.05, ankleR: 0.05, lean: -0.12, nod: -0.08, sway: 0, breath: Math.sin(this.clock * 1.6) * 0.5, yaw: this.turned });
    const shoulder = [(BODY.shoulder - BODY.waist) * Math.sin(a.lean), BODY.shoulder - BODY.hip - (1 - Math.cos(a.lean)) * 0.38];
    for (const [side, way] of [['L', -1], ['R', 1]]) {
      const at = (Math.PI / 3.2) * way + turn; // from the top of the wheel, clockwise
      const [up, across] = [Math.cos(at) * wheel.r, Math.sin(at) * wheel.r];
      const [x, y] = [wheel.x - up * -Math.sin(wheel.lean), wheel.y + up * Math.cos(wheel.lean)];
      const [dx, dy] = [x - shoulder[0], y - shoulder[1]];
      const [sin, cos] = [Math.sin(a.lean), Math.cos(a.lean)];
      const arm = reach([dx * cos - dy * sin, dx * sin + dy * cos, across * way - BODY.shoulders]);
      Object.assign(a, { [`shoulder${side}`]: arm.shoulder, [`elbow${side}`]: arm.elbow, [`out${side}`]: arm.out });
    }
    this.drop = 0;
  }
}

/** options: role ('pedestrian', 'country', 'worker', 'driver'), pose ('stand', 'push', 'flag', 'work', 'drive'), seed, look. */
export const createHumanCharacter = (options) => new HumanCharacter(options);
