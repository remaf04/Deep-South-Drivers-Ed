// What was going on when points were lost: a short memory of the drive, and a copy of the scene
// for the scorecard's pictures. No rendering (see picture.js) and no grading.
const EVERY = 0.25; // s between two points of the path
const TRAIL = 5; // s of path to keep
const LATELY = 10; // s of driving to look back for practice
const RANGE = 75; // m around the student that a picture can show

export class Recorder {
  constructor() { this.reset(); }

  /** Forget the path: a new drive, or the car was put somewhere else. */
  reset() {
    this.trail = [];
    this.paces = []; // m driven in each second or so of driving
    this.wait = 0;
    this.pace = { time: 0, metres: 0 };
    this.step = null; // the drill step under way before this moment's grading
  }

  update(dt, { x, z, speed }) {
    this.wait -= dt;
    if (this.wait <= 0) {
      this.wait += EVERY;
      this.trail.push([x, z]);
      if (this.trail.length > TRAIL / EVERY) this.trail.shift();
    }
    if (Math.abs(speed) < 1) return; // waiting is not driving
    this.pace.time += dt;
    this.pace.metres += Math.abs(speed) * dt;
    if (this.pace.time < 1) return;
    this.paces.push(this.pace.metres);
    if (this.paces.length > LATELY) this.paces.shift();
    this.pace = { time: 0, metres: 0 };
  }

  /** m covered in the last ten seconds of driving. */
  get lately() { return this.paces.reduce((sum, m) => sum + m, this.pace.metres); }

  /** A copy of the scene now: nothing in it changes as the drive goes on. */
  shoot({ net, traffic, hazards, trip }, { x, z, dx, dz, speed }) {
    const near = (o) => Math.abs(o.x - x) < RANGE && Math.abs(o.z - z) < RANGE;
    const copy = ({ x: ox, z: oz, heading, length, width, v, paint = null }) => ({ x: ox, z: oz, heading, length, width, v, paint });
    const movers = hazards.movers.filter((m) => near(m) && m.state !== 'gone');
    const lights = (net.lights.nodes ?? []).filter(near).flatMap((node) => Object.keys(node.arms).map((arm) => (
      { node, arm, through: net.lights.color(node, arm, 'through'), left: net.lights.color(node, arm, 'left') })));
    return {
      net, x, z, dx, dz, speed,
      trail: [...this.trail, [x, z]],
      cars: traffic.cars.filter(near).map(copy),
      movers: movers.filter((m) => m.length > 1).map((m) => ({ ...copy(m), what: m.what })), // deer and trains
      people: movers.filter((m) => m.length <= 1).map(copy),
      cones: (hazards.cones ?? []).filter(near).map((c) => ({ x: c.x, z: c.z, hit: c.hit })),
      lights,
      paddle: (net.workZones ?? []).map((w) => ({ id: w.id, stop: w.go !== 1 })),
      train: !!net.rail?.active,
      leg: trip.leg ?? null, s: trip.s, step: this.step, lately: this.lately,
    };
  }
}
