// Driving tips: what to look at, said just before the maneuver that needs it. They never cost or earn a point.
// Pure logic. The coach (see coach.js) goes first: it speaks when something is about to be charged.
import { BEHIND, feet, lineGap } from './aims.js';
import { CAR } from './garage.js';

const SECONDS = 7; // on show
const QUIET = 14; // s between any two
const AGAIN = 100; // s before the same one comes back
const MOST = 3; // times each, in one drive
const NOTICE = 0.3; // s that the reason must last

const ft = (m) => `${feet(m)} ft`;

/** inside: from the driver's seat, where the marks are. */
export const TIPS = {
  behind: { marks: ['tail'], inside: () => 'Stop when its rear tires sit on the yellow mark. You should still see them touch the road', outside: () => `Stop about ${ft(BEHIND)} behind it: far enough to see its tires touch the road` },
  line: { marks: ['line'], inside: () => `Stop as the line reaches the yellow mark. It is then about ${ft(lineGap())} ahead of your bumper`, outside: () => 'Stop with your front bumper just before the line. From the seat, it is hidden by then' },
  lane: { marks: [], inside: () => 'A small car near the inner edge of the mirror is well back. Look over your shoulder before you move', outside: () => 'Mirror first, then over your shoulder. Go only if the next car is several car lengths back' },
  around: { marks: ['tail'], inside: () => 'Signal and move over early. If you must wait, stop with its tires on the yellow mark', outside: () => `Signal and move over early. If you must wait, stay ${ft(BEHIND)} back so you can steer out` },
  narrow: { marks: ['left', 'right'], inside: () => 'Your sides pass where the yellow marks are. Look far ahead, not at the cones', outside: () => 'Look far ahead through the gap, not at the cones, and your hands follow' },
  parallel: { marks: ['right'], inside: () => 'Look behind you. Close to the curb, it runs through the right yellow mark', outside: () => 'Back up slowly, looking behind you. Straighten once your front is past the car ahead' },
  curb: { marks: ['right'], inside: () => 'Ease over until the curb runs through the right yellow mark, then straighten', outside: () => 'Ease over at a shallow angle, then straighten beside the curb' },
  backing: { marks: [], inside: () => 'Look behind you, not only at the camera. Turn once your windshield is past the car beside you', outside: () => 'Look behind you. Turn once your windshield is past the car beside you' },
  stall: { marks: ['left', 'right'], inside: () => 'Swing wide, and keep the lines outside both yellow marks', outside: () => 'Swing wide, and turn once your mirrors reach the first line' },
};

/** Steps of the parking lot and the DMV course, and the tip for each. */
const STEPS = { line: 'line', corner: 'line', forward: 'stall', reverse: 'backing', bay: 'parallel', parallel: 'parallel', pullover: 'curb' };

/** Is there a car that has stopped in the student's way? */
function stoppedAhead({ player: { x, z, dx, dz }, cars }) {
  return cars.some((c) => {
    const [rx, rz] = [c.x - x, c.z - z];
    const ahead = rx * dx + rz * dz - CAR.front - c.length / 2;
    return ahead > 4 && ahead < 45 && Math.abs(rz * dx - rx * dz) < 1.7 && c.v < 2 && Math.cos(c.heading) * dx + Math.sin(c.heading) * dz > 0.85;
  });
}

/** The maneuver that is coming up, or null. s: see Guide.update(). */
export function upcoming(s) {
  const { player, place, net, hazards, trip, drills } = s;
  const v = player.speed;
  if (v < -0.2) return drills ? STEPS[drills.step?.id] === 'parallel' ? 'parallel' : 'backing' : hazards.parking ? 'parallel' : 'backing';
  if (drills) {
    const { step } = drills;
    if (!step) return null;
    if (step.id === 'reverse') return 'backing'; // before the shifter is touched
    const [x, n] = step.target ?? [];
    const near = Math.hypot(x - player.x, n + player.z);
    if (near > 32 || (STEPS[step.id] === 'line' && (v < 1.5 || drills.bars[step.bar]?.stop === false))) return null;
    return STEPS[step.id] ?? null;
  }
  if (hazards.parking) return 'parallel';
  if (place?.type !== 'road' || v < 2) return null;
  if (stoppedAhead(s)) return 'behind';
  const road = net.road[place.road];
  const { control, toStopLine } = place;
  const end = road.ends[place.dir > 0 ? 1 : 0];
  if (place.inbound && control && toStopLine > 8 && toStopLine < 45) {
    if (control === 'stop' || net.lights.color(end.node, end.arm, place.lane === -1 ? 'left' : 'through') === 'red') return 'line';
  }
  const van = place.dir > 0 && road.vans?.find((o) => o.lane === place.lane && o.s - place.s > 15 && o.s - place.s < 90);
  if (van) return 'around';
  if (road.work && place.dir > 0 && place.s > road.work.line - 25 && place.s < road.work.line + 40) return 'narrow';
  const turning = toStopLine < 130 || ['left', 'right'].includes(trip?.instruction?.move) && (trip.instruction.feet ?? 0) < 500;
  if (player.signal && road.lanes > 1 && !turning && place.lane !== -1 && v > 8) return 'lane';
  return null;
}

export class Guide {
  constructor() { this.reset(); }

  reset() {
    this.tip = null;
    this.time = 0;
    this.quiet = 2;
    this.last = null;
    this.age = 0;
    this.shown = new Map(); // id -> { count, at }
  }

  /**
   * state: { player: { x, z, dx, dz, speed, signal }, place, cars, net, hazards, trip, drills }; busy: something more
   * important is on the screen. inside: seen from the driver's seat. Returns the tip to show, or null.
   */
  update(dt, state, { on = true, busy = false, inside = false } = {}) {
    this.time += dt;
    this.quiet -= dt;
    if (!on) { this.tip = null; return null; }
    if (this.tip) {
      if (!busy) this.tip.left -= dt;
      if (this.tip.left <= 0) { this.tip = null; this.quiet = QUIET; }
      return busy ? null : this.tip;
    }
    if (busy || this.quiet > 0) { this.age = 0; return null; }
    const id = upcoming(state);
    this.age = id && id === this.last ? this.age + dt : 0;
    this.last = id;
    if (!id || this.age < NOTICE) return null;
    const before = this.shown.get(id);
    if (before && (before.count >= MOST || this.time - before.at < AGAIN)) return null;
    this.shown.set(id, { count: (before?.count ?? 0) + 1, at: this.time });
    const { marks, inside: seat, outside } = TIPS[id];
    this.tip = { id, text: (inside ? seat : outside)(), marks: inside ? marks : [], keys: [], tone: 'aim', seconds: SECONDS, left: SECONDS };
    return this.tip;
  }
}
