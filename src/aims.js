// Reference points: what the driver of each vehicle can see over its hood, and so where to look to place the car.
// Pure geometry, no rendering. In m, from the middle of the car: ahead and to the right.
import { CAR } from './garage.js';

const HIDDEN = { sedan: 2.2, suv: 3.6, pickup: 5.4 };
const OWN = { 'ford-f150': 5, 'ram-1500': 5.8 }; // measured from the seat, as the others are
/** m of road just ahead of the bumper that the hood hides. */
export const hidden = ({ slug, class: kind } = CAR) => OWN[slug] ?? HIDDEN[kind];

export const TAIL = 0.95; // m from a car's rear tires to its bumper
export const BEHIND = 4; // m to leave behind a car that has stopped: room to pull out around it
const SIDE = 0.15; // m beside the car at which its side marks run: a hand's width of air
const FEET = 3.28084;

export const feet = (m) => Math.round(m * FEET);

/** m left between the bumper and a stop line that has just gone out of sight. */
export const lineGap = () => hidden() + 0.2;

/** m from the front bumper to something straight ahead at which a turn at full lock still clears it. */
export function turnRoom({ wheelbase, maxSteerAngle, front, half } = CAR) {
  const nose = front + wheelbase / 2; // from the rear axle, about which it turns
  return Math.hypot(nose, wheelbase / Math.tan(maxSteerAngle) + half) - nose;
}

/** The gap in front of a parked car that lets it out in one go, past a corner as far out as its own side. */
export function pullOutRoom({ wheelbase, maxSteerAngle, front, half } = CAR) {
  const nose = front + wheelbase / 2;
  const turn = wheelbase / Math.tan(maxSteerAngle);
  return Math.sqrt((nose ** 2) + (turn + half) ** 2 - (turn - half) ** 2) - nose;
}

/** m from the rear axle back to a corner, air m to the side, at which to start backing around it at full lock. */
export function cornerLead(air = 1, { wheelbase, maxSteerAngle, half } = CAR) {
  const inner = wheelbase / Math.tan(maxSteerAngle) - half;
  return Math.sqrt(2 * air * inner - air ** 2) + 0.2;
}

/**
 * The spots of the road that a mark on the windshield covers for this driver, as [from, to] of [ahead, right]:
 * tail: the rear tires of a car to stop behind; line: a stop line about to go out of sight;
 * left, right: the lines along which the car's own sides will pass.
 */
export function marks() {
  const { front, half } = CAR;
  const see = front + hidden();
  const across = (x) => [[x, -0.95 - half * 0.2], [x, 0.1]];
  const along = (z) => [[see + 1, z], [see + 4.5, z]];
  return { tail: across(front + Math.max(BEHIND + TAIL, hidden() + 0.4)), line: across(see + 0.3), left: along(-half - SIDE), right: along(half + SIDE) };
}
