// How fast the engine turns and how hard it works, from the car's speed and the gas pedal. Only for the ear: the physics
// know nothing of gears. Pure logic; the numbers are the audio block of vehicles.config.js.

const clamp = (v, lo = 0, hi = 1) => Math.min(hi, Math.max(lo, v));
/** Share of the way to a goal that is covered in dt, for a time constant in s. */
const share = (dt, time) => 1 - Math.exp(-dt / time);

const DWELL = 0.65; // s between two shifts
const STALL = 1500; // rpm above idle that the torque converter lets the engine run up to with the pedal down
const REVERSE = 0.88; // of first gear

export class Drivetrain {
  /** audio: idle, redline, and gears with shiftTime and shiftDip, or cvt: [lowest, highest]; radius: of the wheels, m. */
  constructor(audio, radius) {
    this.audio = audio;
    this.perSpeed = (60 / (2 * Math.PI * radius)) * audio.finalDrive; // rpm for each m/s in a 1:1 gear
    this.rpm = audio.idle;
    this.gear = 0;
    this.load = 0; // 0 coasting .. 1 full gas, as the ear hears it
    this.intent = 0; // the pedal as the gearbox reads it: quick to go down, slow to come up
    this.shifting = 0; // s left of a shift
    this.since = DWELL;
  }

  /** 0 at idle, 1 at the redline. */
  get rev() { return clamp((this.rpm - this.audio.idle) / (this.audio.redline - this.audio.idle)); }

  /** Where the gearbox changes up. */
  upAt(pedal) {
    const { calmShift, redline } = this.audio;
    return calmShift + (redline * 0.94 - calmShift) * clamp(pedal) ** 1.4;
  }

  /** speed in m/s; throttle 0..1. */
  step(dt, { speed, throttle = 0, reversing = false }) {
    const { audio } = this;
    const v = Math.abs(speed);
    this.intent += (throttle - this.intent) * share(dt, throttle > this.intent ? 0.12 : 0.7);
    const goal = audio.cvt && !reversing ? this.belt(v) : this.geared(v, dt, reversing);
    // Below what the converter allows, the engine runs ahead of the wheels
    const stall = audio.idle + STALL * throttle;
    const wanted = clamp(goal < stall ? goal + (stall - goal) * 0.8 : goal, audio.idle, audio.redline);
    let time = audio.cvt ? 0.38 : 0.09;
    if (this.shifting > 0) time = audio.shiftTime / 3;
    else if (v < 2) time = wanted < this.rpm ? 0.3 : 0.18;
    this.rpm += (wanted - this.rpm) * share(dt, time);
    // The gas is taken away for a moment while the next gear comes in
    const cut = this.shifting > 0 ? audio.shiftDip * Math.sin(Math.PI * clamp(this.shifting / audio.shiftTime)) : 0;
    this.shifting = Math.max(0, this.shifting - dt);
    this.load += (throttle * (1 - cut) - this.load) * share(dt, 0.07);
    return this;
  }

  geared(v, dt, reversing) {
    const { gears, idle, redline } = this.audio;
    if (reversing) { this.gear = 0; return v * this.perSpeed * gears[0] * REVERSE; }
    const turning = (gear) => v * this.perSpeed * gears[gear];
    const up = this.upAt(this.intent);
    const last = gears.length - 1;
    const was = this.gear;
    this.since += dt;
    if (this.since > DWELL) {
      if (this.gear < last && turning(this.gear) > up && turning(this.gear + 1) > idle * 1.3) this.gear++;
      else if (this.gear > 0 && turning(this.gear) < up * 0.5 && turning(this.gear - 1) < up * 0.93) this.gear--;
    }
    while (this.gear < last && turning(this.gear) > redline) this.gear++; // put on the road at speed
    if (this.gear !== was) { this.since = 0; this.shifting = this.audio.shiftTime; }
    return turning(this.gear);
  }

  /** A belt and two pulleys: the engine stays where it is wanted, as far as they reach. */
  belt(v) {
    const { cvt: [low, high], idle, redline } = this.audio;
    const cruise = idle + 480 + v * 14;
    const full = redline * (0.62 + 0.32 * clamp(v / 28));
    const wanted = cruise + Math.max(0, full - cruise) * clamp(this.intent) ** 1.25;
    return clamp(wanted, v * this.perSpeed * high, v * this.perSpeed * low);
  }
}
