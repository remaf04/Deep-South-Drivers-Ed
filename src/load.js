// How sharp the picture is on a phone that cannot keep up. No rendering here.

const SLOW = 52; // frames a second below which something has to give
const SMOOTH = 58; // and from which there may be room for more
const GAIN = 1.08; // times as many frames, or fewer pixels were not what it needed
const PATIENCE = 4; // smooth looks in a row before it tries a sharper picture
const WAIT = 20; // looks before it tries again what did not work, twice as many each time

export const isSlow = (fps) => fps < SLOW;

/**
 * Fewer pixels help only a phone whose graphics chip is what keeps it waiting. So each step is a trial: where the picture got
 * softer but not smoother, it is sharp again, and stays that way.
 */
export class Sharpness {
  constructor(most, least = 1, step = 0.25) {
    Object.assign(this, { most, least, step, ratio: most, trial: null, wait: 0, next: WAIT, good: 0 });
  }

  /** One look every few seconds: fps since the last one. Returns the pixel ratio to draw with. */
  look(fps) {
    const { trial } = this;
    this.trial = null;
    if (trial && (this.ratio < trial.ratio ? fps < trial.fps * GAIN : isSlow(fps))) {
      Object.assign(this, { ratio: trial.ratio, wait: this.next, next: this.next * 2, good: 0 });
      return this.ratio;
    }
    if (this.wait > 0) { this.wait--; return this.ratio; }
    this.good = fps >= SMOOTH ? this.good + 1 : 0;
    const to = isSlow(fps) ? Math.max(this.least, this.ratio - this.step) : this.good >= PATIENCE ? Math.min(this.most, this.ratio + this.step) : this.ratio;
    if (to !== this.ratio) {
      this.trial = { ratio: this.ratio, fps };
      Object.assign(this, { ratio: to, good: 0 });
    }
    return this.ratio;
  }
}
