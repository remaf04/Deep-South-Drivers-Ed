// Particles that are all made before the drive begins: whatever flies up takes the place of the oldest one, so that nothing
// is allocated, and nothing has to be cleaned up, on the way. Needs no graphics.

/** At most `most` puffs of dust. raise() puts one up; step() moves them and fills at (x, y, z) and look (size in m, how thick). */
export class Puffs {
  constructor(most) {
    this.most = most;
    this.next = 0;
    this.up = 0; // how many are in the air
    this.at = new Float32Array(most * 3);
    this.look = new Float32Array(most * 2);
    this.place = new Float32Array(most * 3);
    this.speed = new Float32Array(most * 3);
    this.age = new Float32Array(most).fill(1); // 0 to 1, over its life
    this.life = new Float32Array(most).fill(1); // s
    this.strength = new Float32Array(most);
  }

  /** At x, y, z off a wheel that moves at fx, fz (m/s). */
  raise(x, y, z, fx, fz, strength, any = Math.random) {
    const i = this.next;
    this.next = (i + 1) % this.most;
    const { place, speed } = this;
    place[i * 3] = x + (any() - 0.5) * 0.3;
    place[i * 3 + 1] = y + 0.08;
    place[i * 3 + 2] = z + (any() - 0.5) * 0.3;
    speed[i * 3] = fx * 0.4 + (any() - 0.5) * 0.9;
    speed[i * 3 + 1] = 0.45 + any() * 0.5;
    speed[i * 3 + 2] = fz * 0.4 + (any() - 0.5) * 0.9;
    this.age[i] = 0;
    this.life[i] = 0.7 + any() * 0.7;
    this.strength[i] = strength;
  }

  step(dt) {
    const { place, speed, age, at, look } = this;
    let n = 0;
    for (let i = 0; i < this.most; i++) {
      if (age[i] >= 1 || (age[i] += dt / this.life[i]) >= 1) continue;
      for (let k = 0; k < 3; k++) {
        place[i * 3 + k] += speed[i * 3 + k] * dt;
        speed[i * 3 + k] *= 1 - (k === 1 ? 1.4 : 2) * dt;
        at[n * 3 + k] = place[i * 3 + k];
      }
      look[n * 2] = 0.7 + 2.4 * age[i];
      look[n * 2 + 1] = this.strength[i] * (1 - age[i]) * Math.min(1, age[i] * 9);
      n++;
    }
    this.up = n;
    return n;
  }
}

/** The nearest few of many, in places that are used again and again: { x, y, z, fx, fz, v, back, half, away }. */
export class Nearest {
  constructor(most) {
    this.slots = Array.from({ length: most }, () => ({ x: 0, y: 0, z: 0, fx: 0, fz: 0, v: 0, back: 0, half: 0, away: Infinity }));
    this.count = 0;
  }

  /** The first place is for the student; it stays where it is. */
  begin() {
    this.count = 1;
    return this.slots[0];
  }

  /** A car of the traffic, if it is within reach m of the student and nearer than those that are in already. */
  offer(car, reach) {
    const { slots } = this;
    const [own] = slots;
    const away = Math.hypot(car.x - own.x, car.z - own.z);
    if (away >= reach || (this.count === slots.length && away >= slots[this.count - 1].away)) return;
    if (this.count < slots.length) this.count++;
    let i = this.count - 1;
    const slot = slots[i];
    for (; i > 1 && slots[i - 1].away > away; i--) slots[i] = slots[i - 1];
    slots[i] = slot;
    slot.x = car.x; slot.y = car.y; slot.z = car.z;
    slot.fx = Math.cos(car.heading); slot.fz = Math.sin(car.heading);
    slot.v = car.v; slot.back = car.length * 0.3; slot.half = car.width / 2; slot.away = away;
  }
}
