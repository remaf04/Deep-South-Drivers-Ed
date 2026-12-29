// The driver's arms: where each hand holds the wheel, and how shoulder, elbow and wrist follow. No drawing in here; see armsview.js.
// Everything stands in the room of cabin.js, with the driver's middle at z 0: x forward, y up, z right.
import * as THREE from 'three';

/** The steering wheel: its middle, how far it leans back, the radius of its rim, and of the tube that the rim is. */
export const RIM = { x: 0.32, y: 0.793, lean: 0.4, r: 0.186, tube: 0.0155 };
/** m: from shoulder to elbow, from elbow to wrist; and the wrist from the middle of the grip, towards the arm, out from the wheel, down along the rim. */
export const ARM = { upper: 0.29, fore: 0.25, palm: [0.088, 0.006, 0.026] };

const lerp = (a, b, t) => a + (b - a) * t;
const clamp = (v, low, high) => Math.max(low, Math.min(high, v));
const RAD = Math.PI / 180;

/**
 * How the hands go round, for a wheel turned to the right: [degrees of the wheel, degrees of the hand from the top of the
 * wheel, out to its own side]. Where both grow alike, the hand holds on. The right hand pulls down for a good ninety degrees.
 * Meanwhile the left one lets the rim run through before it would cover the dials, goes down a little, and takes over while
 * the right one goes back up for the next pull. That is how learners are taught to steer: the arms never cross.
 */
const PULLS = [[0, 75], [93, 168], [130, 86], [212, 168], [250, 110]];
const FOLLOWS = [[0, -75], [14, -61], [40, -61], [90, -101], [130, -61], [150, -61], [208, -100], [247, -61]];
export const TOP = 61; // degrees from the top of the wheel that no hand goes beyond

/** Where a hand is after so many degrees, and how loosely it holds, 0..1. */
function along(list, at) {
  let i = 0;
  while (i + 2 < list.length && at > list[i + 1][0]) i++;
  const [[a, p], [b, q]] = [list[i], list[i + 1]];
  const t = clamp((at - a) / (b - a), 0, 1);
  const holds = Math.abs(q - p - (b - a)) < 1e-6;
  return { at: lerp(p, q, t), loose: holds ? 0 : THREE.MathUtils.smoothstep(Math.min(at - a, b - at), 0, 6) };
}

/** wheel: rad it is turned to the right. For the left and the right hand: rad from its top, clockwise, and how loosely it holds. */
export function gripsAt(wheel) {
  const turned = Math.abs(wheel) / RAD;
  const [pulls, follows] = [along(PULLS, turned), along(FOLLOWS, turned)];
  const right = wheel >= 0;
  const hand = ({ at, loose }, way) => ({ at: at * way * RAD, loose });
  return right ? [hand(follows, 1), hand(pulls, 1)] : [hand(pulls, -1), hand(follows, -1)];
}

/**
 * How the driver sits, for a vehicle whose seats are this much higher than a sedan's, in m: leaning back in a low car, upright
 * in a pickup. The eyes stay where they are, and the shoulders under them; so the hips move.
 */
export function seated({ seatHeight = 0 } = {}) {
  const tall = clamp(seatHeight / 0.45, 0, 1);
  const lean = lerp(0.17, 0.07, tall);
  const shoulders = [lerp(-0.18, -0.172, tall), lerp(0.978, 0.99, tall)];
  return { lean, shoulders, hips: [shoulders[0] + 0.385 * Math.sin(lean), shoulders[1] - 0.1 - 0.385 * Math.cos(lean)] };
}

const V = () => new THREE.Vector3();
const [UP, NEAR, SIDE] = [new THREE.Vector3(Math.sin(RIM.lean), Math.cos(RIM.lean), 0), new THREE.Vector3(-Math.cos(RIM.lean), Math.sin(RIM.lean), 0), new THREE.Vector3(0, 0, 1)];
const MIDDLE = new THREE.Vector3(RIM.x, RIM.y, 0);
const [line, off, bend, away, up, over] = [V(), V(), V(), V(), V(), V()];

/**
 * The elbow between a shoulder and a wrist, by the law of cosines: bones as long as given, bent towards pole. from, to and pole
 * are vectors; the result goes into elbow. A wrist out of reach gets a straight arm that points at it.
 */
export function elbowOf(from, to, pole, [upper, fore], elbow = V()) {
  line.subVectors(to, from);
  const far = clamp(line.length(), Math.abs(upper - fore) + 1e-4, upper + fore);
  line.normalize();
  const on = (upper * upper - fore * fore + far * far) / (2 * far);
  off.copy(pole).addScaledVector(line, -pole.dot(line)).normalize();
  return elbow.copy(from).addScaledVector(line, on).addScaledVector(off, Math.sqrt(Math.max(0, upper * upper - on * on)));
}

/** One matrix that puts what lies along x at `at`, onto a place, along `x` and with its back to `y`. */
function put(matrix, at, place, x, y) {
  over.crossVectors(x, y);
  matrix.makeBasis(x, y, over);
  const e = matrix.elements;
  for (let i = 0; i < 3; i++) e[12 + i] = place.getComponent(i) - e[i] * at;
}

/** Both arms. For the picture: pieces (upper arm, forearm and hand, left and then right), how each forearm turns, and how loose each hand is. */
export class DriverArms {
  constructor(seat = seated()) {
    this.seat = seat;
    this.sides = [-1, 1].map((way) => ({
      way,
      pole: new THREE.Vector3(-0.12, -1, way * 0.5), // elbows down and out, away from the chest
      shoulder: V(), elbow: V(), wrist: V(), grip: V(),
      thumb: V(), back: V(), arm: V(), // the hand: along the rim to its thumb, out through its back, and to the wrist
    }));
    this.pieces = Array.from({ length: 6 }, () => new THREE.Matrix4());
    this.turns = [0, 0];
    this.loose = [0, 0];
    this.solve(0);
  }

  /** wheel: rad that it is turned to the right. */
  solve(wheel) {
    gripsAt(wheel).forEach(({ at, loose }, i) => { this.loose[i] = loose; this.reach(this.sides[i], at, i); });
    return this;
  }

  reach(side, at, i) {
    const { way, pole, shoulder, elbow, wrist, grip, thumb, back, arm } = side;
    const { shoulders } = this.seat;
    const [sin, cos] = [Math.sin(at), Math.cos(at)];
    away.copy(SIDE).multiplyScalar(sin).addScaledVector(UP, cos); // from the middle of the wheel
    grip.copy(MIDDLE).addScaledVector(away, RIM.r);
    shoulder.set(shoulders[0], shoulders[1], way * 0.19);
    elbow.set(shoulders[0] + 0.08, shoulders[1] - 0.25, way * 0.28);
    // The hand turns about the rim to where its forearm comes from, and that depends a little on the hand
    for (let step = 0; step < 4; step++) {
      thumb.copy(SIDE).multiplyScalar(-way * cos).addScaledVector(UP, way * sin);
      bend.subVectors(elbow, grip).normalize();
      const round = clamp(Math.atan2(bend.dot(away), bend.dot(NEAR)), -0.15, 0.95);
      arm.copy(NEAR).multiplyScalar(Math.cos(round)).addScaledVector(away, Math.sin(round));
      back.copy(away).multiplyScalar(Math.cos(round)).addScaledVector(NEAR, -Math.sin(round));
      const slant = clamp(Math.atan2(bend.dot(thumb), bend.dot(arm)) * 0.5, -0.18, 0.03); // as far as fingers can close askew
      bend.copy(thumb);
      thumb.multiplyScalar(Math.cos(slant)).addScaledVector(arm, -Math.sin(slant));
      arm.multiplyScalar(Math.cos(slant)).addScaledVector(bend, Math.sin(slant));
      const [far, out, down] = ARM.palm;
      wrist.copy(grip).addScaledVector(arm, far).addScaledVector(back, out).addScaledVector(thumb, -down);
      pole.z = way * (0.5 + 8 * Math.max(0, 0.17 - wrist.z * way)); // further out while the hand is before the belly
      elbowOf(shoulder, wrist, pole, [ARM.upper, ARM.fore], elbow);
    }
    const [one, two] = [away.subVectors(elbow, shoulder).normalize(), line.subVectors(wrist, elbow).normalize()];
    off.crossVectors(one, two).normalize(); // what the elbow turns about
    put(this.pieces[i * 3], 0, shoulder, one, up.crossVectors(off, one));
    put(this.pieces[i * 3 + 1], ARM.upper, elbow, two, up.crossVectors(off, two));
    // How far the forearm turns between elbow and wrist: a quarter when a thumb points up
    let turn = Math.atan2(back.dot(over), back.dot(up));
    if (turn * way < 0) turn += way * 2 * Math.PI;
    this.turns[i] = turn;
    put(this.pieces[i * 3 + 2], ARM.upper + ARM.fore, wrist, bend.copy(arm).negate(), back);
  }
}
