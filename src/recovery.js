// After a crash, a slide into a ditch or a roll: what state the car is in, and when to offer a way back to the road. The car
// is never moved by itself; that is the driver's choice. Pure logic.

export const RECOVERY = {
  hard: 3.2, // m/s into something: from here on it is a crash, below it a bump
  stun: 0.9, // s after a hard hit in which the gas does nothing
  still: 0.6, // m/s that count as standing
  settle: 0.5, // s it has to stand, or lie, before help is offered
  flipped: 0.35, // how far up the roof still points: 1 upright, 0 on its side, -1 on its roof
  stuck: 2.2, // s off the road without getting anywhere
  grace: 1.5, // s after a reset in which other cars pass through
};

export class Recovery {
  constructor() { this.clear(); }

  /** Back on the road, or a new drive. */
  clear() {
    this.isOffRoad = this.isFlipped = this.postCrashStopped = false;
    this.crashed = false; // hit something hard since the last reset
    this.stun = this.rest = this.down = this.lost = 0; // s
    this.offer = null;
  }

  /** The car ran into something at speed m/s. Was it a crash? */
  hit(speed) {
    if (speed < RECOVERY.hard) return false;
    this.crashed = true;
    this.stun = RECOVERY.stun;
    return true;
  }

  /** speed: m/s over the ground, any way; up: see flipped; offRoad: no pavement and no parking lot under it; moved off again under its own power: driving. */
  update(dt, { speed, up, offRoad }) {
    const still = speed < RECOVERY.still;
    this.stun = Math.max(0, this.stun - dt);
    this.rest = still ? this.rest + dt : 0;
    this.isOffRoad = offRoad;
    this.isFlipped = up < RECOVERY.flipped;
    this.down = this.isFlipped && speed < 2.5 ? this.down + dt : 0;
    this.lost = offRoad && speed < 1.2 ? this.lost + dt : 0;
    if (this.crashed && !offRoad && !this.isFlipped && speed > 8) this.crashed = false; // drove on
    this.postCrashStopped = this.crashed && this.rest > RECOVERY.settle;
    const wanted = this.down > RECOVERY.settle ? 'flipped' : this.postCrashStopped ? 'crash' : this.lost > RECOVERY.stuck ? 'stuck' : null;
    // Once offered it stays until the car drives again, so that the button does not flicker
    if (wanted) this.offer = wanted;
    else if (this.offer && !this.isFlipped && speed > 3) this.offer = null;
    return this.offer;
  }
}
