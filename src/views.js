// The camera views: where each one stands and what turns it. No rendering.
import { CAR } from './garage.js';
import { windshieldOf } from './looks.js';

/** Orbit is for Free Cruise: in a test the finger that turns it checks the blind spots. */
export const VIEWS = { chase: 'Chase', cockpit: 'Cockpit', wide: 'Wide', hood: 'Hood', bumper: 'Bumper', orbit: 'Orbit' };

/** The least that is seen from top to bottom, in degrees. */
export const FOV = { chase: 60, cockpit: 68, wide: 62, hood: 66, bumper: 70, orbit: 58 };

/** At highway speed a little more is seen, in degrees, which makes 70 mph feel like it. Less from the driver's seat, where the lane is judged. */
const WIDER = { chase: 3, wide: 3, hood: 3, bumper: 3, cockpit: 2, orbit: 0 };
export function rush(view, mph) {
  const t = Math.min(1, Math.max(0, (mph - 45) / 25));
  return WIDER[view] * t * t * (3 - 2 * t);
}

/** Behind the car, in m: how far back and up, how far ahead of it they look, and how far below its middle. */
export const BEHIND = { chase: { back: 7.5, up: 2.45, ahead: 5, below: 0.25 }, wide: { back: 12.5, up: 4.7, ahead: 7, below: 0.4 } };

/** The view to use: the chosen one, if this drive allows it. */
export const viewFor = (chosen, free) => (chosen === 'orbit' && !free ? 'chase' : chosen);

/** The next one round, for the camera button. */
export function nextView(view, free) {
  const all = Object.keys(VIEWS).filter((v) => free || v !== 'orbit');
  return all[(all.indexOf(viewFor(view, free)) + 1) % all.length];
}

/**
 * Where a camera on the car sits, from its middle and from the road: { x, y, z }, +x forward, +z right.
 * angle: how far the driver looks round, left positive; the camera moves out to that side, where the car is not in the way.
 */
export function mount(view, angle = 0) {
  const out = -Math.sign(angle) * Math.min(1, Math.abs(angle) / 0.9) * (CAR.half + 0.32);
  if (view === 'bumper') return { x: CAR.front + 0.06, y: 0.62, z: out };
  const { foot: [foot, height] } = windshieldOf(CAR);
  return { x: foot + 0.12, y: height + 0.24, z: out };
}

const TURN = 1.3 * Math.PI; // rad for a finger right across the screen
const LEAST = 0.04, MOST = 1.35; // rad above the horizon
const NEAR = 4.5, FAR = 22; // m

/** The view that a finger or the mouse turns round the car, and two fingers or the wheel bring closer. */
export class Orbit {
  constructor() {
    this.fingers = new Map(); // id -> { x, y } in px
    this.reset();
  }

  reset() { Object.assign(this, { yaw: Math.PI - 0.7, pitch: 0.24, away: 8 }); } // yaw 0: in front of the car

  press(id, x, y) { this.fingers.set(id, { x, y }); }
  release(id) { this.fingers.delete(id); }
  letGo() { this.fingers.clear(); }

  /** size: of the screen, in px. */
  drag(id, x, y, size) {
    const finger = this.fingers.get(id);
    if (!finger) return;
    const [dx, dy] = [x - finger.x, y - finger.y];
    const others = [...this.fingers].filter(([k]) => k !== id);
    if (others.length) {
      const [, o] = others[0];
      const was = Math.hypot(finger.x - o.x, finger.y - o.y);
      const now = Math.hypot(x - o.x, y - o.y);
      if (now > 10 && was > 10) this.zoom(was / now);
    } else {
      this.yaw = (this.yaw + (dx / size) * TURN) % (2 * Math.PI);
      this.pitch = Math.min(MOST, Math.max(LEAST, this.pitch + (dy / size) * TURN));
    }
    Object.assign(finger, { x, y });
  }

  zoom(by) { this.away = Math.min(FAR, Math.max(NEAR, this.away * by)); }

  /** From the middle of the car, whose heading is given in rad. */
  at(heading) {
    const flat = Math.cos(this.pitch) * this.away;
    return { x: Math.cos(heading + this.yaw) * flat, y: Math.sin(this.pitch) * this.away, z: Math.sin(heading + this.yaw) * flat };
  }
}
