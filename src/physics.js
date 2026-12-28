// Vehicle dynamics: a cannon-es RaycastVehicle plus the driver-facing controls
// (pedal ramping, speed-sensitive steering, turn signals).
// Chassis axes: +x forward, +y up, +z right.
import * as CANNON from 'cannon-es';
import { EDGE } from './mud.js';
import { CAR, HUB_HEIGHT } from './garage.js';

const MUD = EDGE.mud;

export { CAR };

export const STEP = 1 / 60;
export const MPH = 2.236936; // m/s -> mph

const G = 9.81;
const LEVER_TOP = 40; // m/s (90 mph) where the engine runs out at full lever; less lever, less speed
const LEVER_FADE = 4; // m/s over which the pull fades as it gets there
const REVERSE_PULL = 2; // m/s²
const REVERSE_MAX = 5; // m/s
const REVERSE_FADE = 0.8; // m/s over which the pull fades near the lever's speed
export const BRAKE_CURVE = 1.6; // the first half of the pedal is for gentle braking
const KEY_BRAKE = 0.25; // where the pedal starts when the brake key goes down
const KEY_BRAKE_RAMP = 0.45; // s from there to the floor
const EASY = { gas: 0.5, brake: 0.6, hold: 1.8 }; // a held key's pedals in the parking lot, and s until it means more
const PEDAL_RATE = 8; // per second: a lever is followed almost at once, and any release too
const TOP_FADE = 1.5; // m/s over which the pull fades as the vehicle nears its top speed
const STOPPED = 0.15; // m/s
const SCRAPE = { stiff: 130, damp: 9, belly: 0.22, roof: 0.55 }; // of the body on the ground, per kg; friction under it and on its side or roof
const WRECK = { slide: 6, spin: 3 }; // m/s² and rad/s²: how fast a car that was hit comes to rest
const SOLID_CELL = 48; // m, lookup grid for scenery; wider than the largest building's reach

const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
const approach = (v, target, step) => v + clamp(target - v, -step, step);

const [CORNERING, CRUISING] = [30 / MPH, 55 / MPH]; // m/s
/** How far the front wheels turn at full lock, rad: all the way when parking, then what the tires hold in a corner, less on a highway. */
export function lockAt(speed, grip = 1) {
  const t = clamp((Math.abs(speed) - CORNERING) / (CRUISING - CORNERING), 0, 1);
  const lateral = CAR.cornerLateral + (CAR.maxLateral - CAR.cornerLateral) * t * t * (3 - 2 * t);
  return Math.min(CAR.maxSteerAngle, Math.atan((CAR.wheelbase * lateral * grip) / Math.max(speed * speed, 1)));
}

/** Steering, -1..1, for a touch wheel turned by that share of its lock: steady near the center, all of it at the lock. */
export const wheelSteer = (turn, curve = 1.25) => Math.sign(turn) * Math.abs(turn) ** curve;

export class Vehicle {
  /** height(x, z) gives the ground surface; flat by default. */
  constructor(height = () => 0) {
    this.height = height;
    this.keySteering = 1; // how fast a held key turns the wheels, from the settings
    this.world = new CANNON.World({ gravity: new CANNON.Vec3(0, -G, 0) });
    this.ground = new CANNON.Body({ mass: 0 });
    // Wheel rays meet the road surface directly instead of a huge collision mesh.
    this.world.rayTest = (from, to, result) => this.castWheel(from, to, result);


    this.obstacles = new Map(); // traffic car id -> kinematic body
    this.solids = new Map(); // grid cell -> scenery; only what is close has a body
    this.solidBodies = new Map();
    this.onCollision = () => {}; // ({ what, id }, m/s into it): id only for traffic cars
    this.softness = null; // (x, z) => 0..1, where the ground is mud
    this.mud = 0;
    this.grace = 0; // s in which other cars pass through

    this.grip = 1; // share of dry grip; rain lowers it
    this.prevPosition = new CANNON.Vec3();
    this.prevQuaternion = new CANNON.Quaternion();
    this.fit();
  }

  /** Build the chassis and wheels of the vehicle that CAR is now, at rest at the origin. */
  fit() {
    if (this.vehicle) this.vehicle.removeFromWorld(this.world);
    this.body = new CANNON.Body({ mass: CAR.mass, angularDamping: 0.25, linearDamping: 0 });
    // The box sits above the origin, which keeps the centre of mass low.
    this.body.addShape(new CANNON.Box(new CANNON.Vec3(CAR.front, 0.4, CAR.half)), new CANNON.Vec3(0, 0.2, 0));
    this.body.allowSleep = false;

    this.vehicle = new CANNON.RaycastVehicle({
      chassisBody: this.body, indexForwardAxis: 0, indexUpAxis: 1, indexRightAxis: 2,
    });
    // Order: front-left, front-right, rear-left, rear-right
    for (const x of [CAR.wheelbase / 2, -CAR.wheelbase / 2]) {
      for (const z of [-CAR.track / 2, CAR.track / 2]) {
        this.vehicle.addWheel({
          radius: CAR.wheelRadius,
          directionLocal: new CANNON.Vec3(0, -1, 0),
          axleLocal: new CANNON.Vec3(0, 0, 1),
          chassisConnectionPointLocal: new CANNON.Vec3(x, HUB_HEIGHT, z),
          suspensionStiffness: CAR.suspensionStiffness,
          suspensionRestLength: CAR.suspensionRestLength,
          maxSuspensionTravel: 0.25,
          maxSuspensionForce: 20 * CAR.mass,
          dampingRelaxation: CAR.suspensionDamping + 0.2,
          dampingCompression: CAR.suspensionDamping - 0.2,
          frictionSlip: CAR.frictionSlip * this.grip,
          rollInfluence: CAR.rollInfluence,
        });
      }
    }
    this.vehicle.addToWorld(this.world);
    this.body.addEventListener('collide', ({ body, contact }) => {
      if (!body.hit) return;
      if (body.car && this.grace <= 0) this.loosen(body);
      this.onCollision(body.hit, Math.abs(contact.getImpactVelocityAlongNormal()));
    });
    const [front, half] = [CAR.front * 0.96, CAR.half * 0.92];
    this.corners = [[-0.12, front, half, SCRAPE.belly], [0.5, front, half, SCRAPE.roof], [CAR.height - CAR.rideHeight - 0.05, front * 0.42, half * 0.8, SCRAPE.roof]]
      .flatMap(([y, x, z, rub]) => [[x, z], [x, -z], [-x, z], [-x, -z]].map(([a, b]) => ({ at: new CANNON.Vec3(a, y, b), rub })));
    this.reset(0, 0, 1, 0);
  }

  /** Scale tire friction, and with it what braking, launching and cornering can use. */
  setGrip(share) {
    if (share === this.grip) return;
    this.grip = share;
    for (const wheel of this.vehicle.wheelInfos) wheel.frictionSlip = CAR.frictionSlip * share;
  }

  /** Mirror nearby traffic (and deer) into the physics world as solid moving boxes. */
  syncTraffic(cars) {
    const { x, z } = this.body.position;
    const seen = new Set();
    for (const car of cars) {
      if (Math.hypot(car.x - x, car.z - z) > 40) continue;
      seen.add(car.id);
      let body = this.obstacles.get(car.id);
      if (!body) {
        body = new CANNON.Body({ mass: 0, type: CANNON.Body.KINEMATIC });
        body.addShape(new CANNON.Box(new CANNON.Vec3(car.length / 2, 0.6, car.width / 2)));
        body.hit = { what: car.what ?? 'another vehicle', id: car.id };
        if (car.path) body.car = car;
        this.obstacles.set(car.id, body);
        this.world.addBody(body);
      }
      body.collisionResponse = this.grace <= 0;
      if (body.type === CANNON.Body.DYNAMIC) continue; // it goes where it was knocked
      body.position.set(car.x, car.y + 0.8, car.z);
      body.quaternion.setFromEuler(0, -car.heading, 0);
      body.velocity.set(Math.cos(car.heading) * car.v, 0, Math.sin(car.heading) * car.v);
      body.aabbNeedsUpdate = true;
    }
    for (const [id, body] of this.obstacles) {
      if (seen.has(id)) continue;
      this.world.removeBody(body);
      this.obstacles.delete(id);
    }
  }

  /** A car that is hit is knocked away like the student's own. */
  loosen(body) {
    const { car } = body;
    if (body.type === CANNON.Body.DYNAMIC) return;
    body.type = CANNON.Body.DYNAMIC;
    body.mass = car.kind === 'truck' ? 16000 : 1650;
    body.linearFactor.set(1, 0, 1); // it stays on its wheels
    body.angularFactor.set(0, 1, 0);
    body.linearDamping = body.angularDamping = 0;
    body.updateMassProperties();
    body.updateSolveMassProperties();
    car.loose = true;
  }

  /** Cars that were hit slide to rest. */
  coast() {
    for (const body of this.obstacles.values()) {
      if (body.type !== CANNON.Body.DYNAMIC) continue;
      const { car, velocity, angularVelocity: spin } = body;
      const speed = Math.hypot(velocity.x, velocity.z);
      const keep = speed > 0 ? Math.max(0, 1 - (WRECK.slide * STEP) / speed) : 0;
      velocity.set(velocity.x * keep, 0, velocity.z * keep);
      spin.set(0, approach(spin.y, 0, WRECK.spin * STEP), 0);
      const f = body.quaternion.vmult(new CANNON.Vec3(1, 0, 0));
      car.prev = { x: car.x, y: car.y, z: car.z, heading: car.heading, pitch: car.pitch };
      Object.assign(car, { x: body.position.x, z: body.position.z, y: this.height(body.position.x, body.position.z), v: speed * keep });
      const turn = Math.atan2(f.z, f.x) - car.heading;
      car.heading += Math.atan2(Math.sin(turn), Math.cos(turn));
      body.position.y = car.y + 0.8;
    }
  }

  /** The body itself on the ground: in a ditch, on its side or on its roof. */
  scrape() {
    const { body } = this;
    const { mass } = body;
    for (const { at, rub } of this.corners) {
      const arm = body.quaternion.vmult(at);
      const [x, y, z] = [body.position.x + arm.x, body.position.y + arm.y, body.position.z + arm.z];
      const deep = this.height(x, z) - y;
      if (deep <= 0) continue;
      const v = body.angularVelocity.cross(arm).vadd(body.velocity);
      const push = Math.max(0, mass * Math.min(deep, 0.35) * SCRAPE.stiff * 0.5 - mass * SCRAPE.damp * 0.5 * v.y);
      const slide = Math.hypot(v.x, v.z);
      const hold = slide > 0.01 ? Math.min((rub * push) / slide, (mass * 0.25) / STEP / 4) : 0;
      body.applyForce(new CANNON.Vec3(-v.x * hold, push, -v.z * hold), arm);
    }
  }

  /** 1 on its wheels, 0 on its side, -1 on its roof. */
  get upright() { return this.body.quaternion.vmult(new CANNON.Vec3(0, 1, 0)).y; }

  /** Scenery the car can hit: [{ x, z, hx, hz, yaw, height, what }], hx and hz half-sizes. */
  setSolids(list) {
    this.solids.clear();
    for (const body of this.solidBodies.values()) this.world.removeBody(body);
    this.solidBodies.clear();
    for (const solid of list) {
      const key = `${Math.floor(solid.x / SOLID_CELL)},${Math.floor(solid.z / SOLID_CELL)}`;
      if (!this.solids.has(key)) this.solids.set(key, []);
      this.solids.get(key).push(solid);
    }
  }

  /** Give scenery around the car a body, and drop what is left behind or gone. */
  syncSolids() {
    if (!this.solids.size) return;
    const { x, z } = this.body.position;
    const near = (s) => !s.gone && Math.hypot(s.x - x, s.z - z) - Math.hypot(s.hx, s.hz) < 12;
    const cx = Math.floor(x / SOLID_CELL);
    const cz = Math.floor(z / SOLID_CELL);
    for (let i = cx - 1; i <= cx + 1; i++) {
      for (let j = cz - 1; j <= cz + 1; j++) {
        for (const solid of this.solids.get(`${i},${j}`) ?? []) {
          if (this.solidBodies.has(solid) || !near(solid)) continue;
          const body = new CANNON.Body({ mass: 0 });
          const height = solid.height ?? 4;
          body.addShape(new CANNON.Box(new CANNON.Vec3(solid.hx, height / 2 + 1, solid.hz)));
          body.position.set(solid.x, this.height(solid.x, solid.z) + height / 2 - 1, solid.z);
          body.quaternion.setFromEuler(0, solid.yaw ?? 0, 0);
          body.updateAABB();
          body.hit = { what: solid.what };
          this.solidBodies.set(solid, body);
          this.world.addBody(body);
        }
      }
    }
    for (const [solid, body] of this.solidBodies) {
      if (near(solid)) continue;
      this.world.removeBody(body);
      this.solidBodies.delete(solid);
    }
  }

  castWheel(from, to, result) {
    const { height } = this;
    // Fraction of the ray above ground at its start and end; the ray is near vertical.
    const above = from.y - height(from.x, from.z);
    const below = to.y - height(to.x, to.z);
    if (below > 0) return;
    const t = above <= 0 ? 0 : above / (above - below);
    const x = from.x + (to.x - from.x) * t;
    const z = from.z + (to.z - from.z) * t;
    result.hasHit = true;
    result.body = this.ground;
    result.hitPointWorld.set(x, from.y + (to.y - from.y) * t, z);
    result.hitNormalWorld.set(height(x - 0.4, z) - height(x + 0.4, z), 0.8, height(x, z - 0.4) - height(x, z + 0.4));
    result.hitNormalWorld.normalize();
    result.distance = from.distanceTo(to) * t;
  }

  /** Place the car at rest at (x, z), pointing along the unit vector (dx, dz). */
  reset(x, z, dx, dz) {
    const b = this.body;
    b.position.set(x, this.height(x, z) + CAR.rideHeight, z);
    const rise = this.height(x + dx, z + dz) - this.height(x - dx, z - dz);
    const yaw = new CANNON.Quaternion().setFromAxisAngle(new CANNON.Vec3(0, 1, 0), Math.atan2(-dz, dx));
    const pitch = new CANNON.Quaternion().setFromAxisAngle(new CANNON.Vec3(0, 0, 1), Math.atan2(rise, 2));
    yaw.mult(pitch, b.quaternion);
    b.velocity.setZero();
    b.angularVelocity.setZero();
    b.force.setZero();
    b.torque.setZero();
    this.prevPosition.copy(b.position);
    this.prevQuaternion.copy(b.quaternion);
    this.throttle = this.brake = this.steer = this.steerAngle = 0;
    this.partThrottle = false;
    this.gasHeld = this.brakeHeld = 0; // s
    this.speed = 0; // signed forward speed, m/s
    this.reversing = false;
    this.brakeWasDown = true; // a held key must be re-pressed to select reverse
    this.wheelSpin = 0;
  }

  get mph() { return Math.abs(this.speed) * MPH; }

  /** Unit forward vector on the ground plane. */
  get forward() {
    const f = this.body.quaternion.vmult(new CANNON.Vec3(1, 0, 0));
    const len = Math.hypot(f.x, f.z) || 1;
    return { x: f.x / len, z: f.z / len };
  }

  /**
   * Advance one fixed step. input: { gas, brake: 0..1, steer: -1 (left)..1 (right) }
   * brake is how far the pedal is down. A held key eases it down; with the flag pedal (it comes
   * from the brake lever) the car follows it directly.
   * The touch controls add two more flags: lever (gas comes from the throttle lever, so each
   * position settles at its own speed) and wheel (the front wheels follow the wheel at once),
   * and gear, 'D' or 'R': the lever then drives that way and the brake only ever brakes.
   * park: the parking brake is on, so the car holds still and the gas does nothing.
   * easy: keys press the pedals gently (a key has no half way), unless held for a while.
   */
  step(input) {
    this.prevPosition.copy(this.body.position);
    this.prevQuaternion.copy(this.body.quaternion);
    const f = this.forward;
    const v = this.speed = this.body.velocity.x * f.x + this.body.velocity.z * f.z;
    const speed = Math.abs(v);

    // The S key brakes; from a full stop, a fresh press selects reverse. Holding
    // the brake at a stop sign therefore never rolls the car backwards.
    const brakeDown = input.brake > 0;
    const backwards = input.gear === 'R';
    if (input.gear) this.reversing = backwards;
    else if (brakeDown && !this.brakeWasDown && speed < STOPPED && !input.gas) this.reversing = true;
    if (!backwards && (input.gas || !brakeDown)) {
      if (input.gas || speed < STOPPED) this.reversing = false;
    }
    this.brakeWasDown = brakeDown;
    this.gasHeld = input.gas ? this.gasHeld + STEP : 0;
    this.brakeHeld = brakeDown ? this.brakeHeld + STEP : 0;
    const easy = (held, most) => (input.easy ? Math.min(1, most + Math.max(0, held - EASY.hold) / 3) : 1);

    // Gas while rolling the other way is treated as braking until the car stops.
    const gasBrakes = input.gas > 0 && (backwards ? v > 0.5 : v < -0.5);
    const wantBrake = this.reversing && !backwards ? 0 : Math.max(input.pedal ? input.brake : Math.min(input.brake, easy(this.brakeHeld, EASY.brake)), gasBrakes ? easy(this.gasHeld, EASY.brake) : 0);
    const wantGas = gasBrakes || wantBrake || input.park ? 0 : input.lever ? input.gas : Math.min(input.gas, easy(this.gasHeld, EASY.gas));
    this.throttle = approach(this.throttle, wantGas, STEP * (wantGas > this.throttle ? 2.5 : 6));
    if (wantBrake <= this.brake || input.pedal) this.brake = approach(this.brake, wantBrake, STEP * PEDAL_RATE);
    else this.brake = Math.min(wantBrake, Math.max(KEY_BRAKE, this.brake + (STEP * (1 - KEY_BRAKE)) / KEY_BRAKE_RAMP));

    if (wantGas) this.partThrottle = !!input.lever;

    let force = 0;
    if (backwards) force = -REVERSE_PULL * CAR.mass * this.throttle * clamp((this.throttle * REVERSE_MAX + v) / REVERSE_FADE, 0, 1);
    else if (this.reversing) force = brakeDown && v > -REVERSE_MAX ? -REVERSE_PULL * CAR.mass : 0;
    else force = this.throttle * Math.min(CAR.maxEngineForce * this.grip, CAR.enginePower / Math.max(speed, 1)) * clamp((CAR.maxSpeedMph / MPH - v) / TOP_FADE, 0, 1);
    if (this.partThrottle && !this.reversing) force *= clamp((this.throttle * LEVER_TOP - v) / LEVER_FADE, 0, 1);
    // Front-wheel drive
    for (let i = 0; i < 4; i++) this.vehicle.applyEngineForce(i < 2 ? force / 2 : 0, i);

    // cannon-es takes a brake impulse per wheel per step. Capping it at the impulse
    // that stops the car this step gives a clean, jitter-free zero.
    let decel = this.brake ** BRAKE_CURVE * (CAR.maxBrakeForce / CAR.mass) * this.grip;
    if (input.park) { force = 0; decel = Math.max(decel, 4); }
    if (!force) decel += 0.25; // engine drag
    if (!force && speed < 0.3) decel = Math.max(decel, 2); // hold still once stopped
    // Gravity adds a little speed every step on a hill, so the cap allows for it.
    const grade = Math.abs(this.body.quaternion.vmult(new CANNON.Vec3(1, 0, 0)).y);
    const impulse = Math.min(decel * STEP, speed + grade * G * STEP) * CAR.mass;
    for (let i = 0; i < 4; i++) this.vehicle.setBrake(impulse * (i < 2 ? 0.3 : 0.2), i);

    // Air drag and rolling resistance
    const drag = speed > 0.05 ? 0.42 * v * speed + 160 * Math.sign(v) : 0;
    this.body.applyForce(new CANNON.Vec3(-f.x * drag, 0, -f.z * drag));

    // Mud and brush far from the road: it takes the speed away, but never holds the car
    this.mud = this.softness?.(this.body.position.x, this.body.position.z) ?? 0;
    if (this.mud > 0) {
      const { x, z } = this.body.velocity;
      const bog = CAR.mass * (MUD.drag * this.mud + (MUD.most - MUD.drag) * this.mud ** 3);
      this.body.applyForce(new CANNON.Vec3(-x * bog, 0, -z * bog));
    }

    // Steering eases in and self-centres faster; available lock shrinks with speed.
    const returning = input.steer === 0 || input.steer * this.steer < 0;
    this.steer = approach(this.steer, input.steer, STEP * (input.wheel ? 9 : returning ? 3.6 : 1.9 * this.keySteering * CAR.steeringRate));
    this.steerAngle = this.steer * lockAt(v, this.grip);
    this.vehicle.setSteeringValue(-this.steerAngle, 0);
    this.vehicle.setSteeringValue(-this.steerAngle, 1);

    this.grace = Math.max(0, this.grace - STEP);
    this.syncSolids();
    this.scrape();
    this.world.step(STEP);
    this.coast();
    this.wheelSpin += (v * STEP) / CAR.wheelRadius;

    // Never let the chassis sink into a bank it hit too hard.
    const floor = this.height(this.body.position.x, this.body.position.z) + 0.1;
    if (this.body.position.y < floor) {
      this.body.position.y = floor;
      this.body.velocity.y = Math.max(0, this.body.velocity.y);
    }
  }

  get braking() { return this.brake > 0.05; }
}

const DEG = Math.PI / 180;
const LOOK_WIDEST = 75 * DEG; // as far as a finger can turn the view
const LOOK_BEHIND = 150 * DEG; // and in reverse, out of the rear window
const LOOK_SWIPE = 3; // times the widest look for a drag across the whole screen: a third of it is enough
const LOOK_KEY = 45 * DEG;
const LOOK_KEY_BEHIND = 140 * DEG;
const LOOK_SEEN = 35 * DEG; // the blind spot is in view
const LOOK_CENTERED = 1 * DEG;
const LOOK_SPRING = 14; // 1/s: back to center in about 0.4 s

/**
 * Looking over a shoulder. A finger turns the view directly, a key holds it at 45 degrees,
 * and it springs back to the road when let go.
 * angle: radians to turn the view, positive to the left.
 * side: the shoulder checked, from 35 degrees out until the view is centered again.
 */
/**
 * The driver's head: follows the pitch and roll of the car on a soft, critically damped spring,
 * so bumps do not shake the horizon. Exact for any frame time.
 */
export class HeadSpring {
  constructor(rate = 7) { this.rate = rate; this.settle(0); }

  settle(value) { this.value = value; this.speed = 0; }

  follow(target, dt) {
    const off = this.value - target;
    if (Math.abs(off) > 0.35) { this.settle(target); return target; } // the car was put somewhere else
    const step = (this.speed + this.rate * off) * dt;
    const fade = Math.exp(-this.rate * dt);
    this.speed = (this.speed - this.rate * step) * fade;
    return this.value = target + (off + step) * fade;
  }
}

export class Glance {
  constructor() { this.widest = LOOK_WIDEST; this.reset(); }

  /** In reverse the driver can turn right round. */
  behind(on) {
    const widest = on ? LOOK_BEHIND : LOOK_WIDEST;
    if (widest === this.widest) return;
    this.widest = widest;
    this.regrip();
  }

  /** Eyes on the road at once. A finger still down carries on from here. */
  reset() {
    this.angle = this.speed = 0;
    this.side = null;
    this.held = []; // sides of the keys that are down, latest last
    this.tapped = null; // a key let go early still gets its look
    this.regrip();
  }

  press(side) {
    this.release(side);
    this.held.push(side);
    this.tapped = side;
  }

  release(side) { this.held = this.held.filter((s) => s !== side); }

  /** x: where the finger is, in screen widths. */
  drag(x) {
    if (this.locked) return;
    this.finger ??= { x, from: this.angle };
    this.angle = Math.min(this.widest, Math.max(-this.widest, this.finger.from - (x - this.finger.x) * LOOK_SWIPE * this.widest));
    this.speed = 0;
    this.touched = true;
    this.tapped = null;
    this.see();
  }

  /** The screen changed under the finger: its next position is a new start. */
  regrip() { this.finger = null; }

  letGo() {
    this.touched = false;
    this.regrip();
  }

  see() {
    if (Math.abs(this.angle) >= LOOK_SEEN) this.side = this.angle > 0 ? 'left' : 'right';
    else if (Math.abs(this.angle) < LOOK_CENTERED || (this.angle > 0) !== (this.side === 'left')) this.side = null;
  }

  /** locked: the view returns to the road whatever is held. */
  update(dt, locked = false) {
    this.locked = locked;
    if (this.touched && !locked) return;
    const side = locked ? null : this.held.at(-1) ?? this.tapped;
    const key = this.widest === LOOK_BEHIND ? LOOK_KEY_BEHIND : LOOK_KEY;
    const goal = side ? (side === 'left' ? key : -key) : 0;
    // A critically damped spring, solved exactly so that slow frames cannot make it swing.
    const off = this.angle - goal;
    const push = (this.speed + LOOK_SPRING * off) * dt;
    const fade = Math.exp(-LOOK_SPRING * dt);
    this.angle = goal + (off + push) * fade;
    this.speed = (this.speed - LOOK_SPRING * push) * fade;
    if (Math.abs(this.angle - goal) < 0.001 && Math.abs(this.speed) < 0.01) { this.angle = goal; this.speed = 0; }
    this.see();
    if (this.side === this.tapped) this.tapped = null;
  }
}

/** Turn-signal stalk with a relay clock and automatic cancelling. */
export class TurnSignals {
  constructor(onRelay = () => {}) {
    this.onRelay = onRelay; // called with true (tick) / false (tock)
    this.cancel();
  }

  cancel() {
    this.side = null; // 'left' | 'right' | null
    this.hazard = false; // both sides at once
    this.lit = false;
    this.clock = 0;
    this.turned = 0;
    this.lastHeading = null;
    this.cancelIn = Infinity;
  }

  /** A completed lane change springs the stalk back shortly afterwards. */
  laneChanged(side) {
    if (this.side === side) this.cancelIn = 0.8;
  }

  /** Is the lamp on this side alight right now? */
  glows(side) { return this.lit && (this.hazard || this.side === side); }

  /** Hazard lights on or off; they take the place of a blinker. */
  toggleHazard() {
    const on = !this.hazard;
    this.cancel();
    if (!on) return;
    this.hazard = this.lit = true;
    this.onRelay(true);
  }

  toggle(side) {
    const same = this.side === side;
    this.cancel();
    if (same) return;
    this.side = side;
    this.lit = true;
    this.onRelay(true);
  }

  /** heading: atan2(z, x) of travel, so it increases clockwise (to the right). center: steering that counts as centered. */
  update(dt, heading, steerInput, center = 0.08) {
    if (!this.side && !this.hazard) return;
    this.cancelIn -= dt;
    if (this.cancelIn <= 0) {
      this.cancel();
      return;
    }
    this.clock += dt;
    if (this.clock >= 0.35) { // about 86 flashes per minute
      this.clock -= 0.35;
      this.lit = !this.lit;
      this.onRelay(this.lit);
    }
    if (this.hazard) return; // they do not cancel themselves
    if (this.lastHeading !== null) {
      const d = heading - this.lastHeading;
      this.turned += Math.atan2(Math.sin(d), Math.cos(d));
    }
    this.lastHeading = heading;
    const progress = this.side === 'right' ? this.turned : -this.turned;
    if (progress > 1.05 && Math.abs(steerInput) < center) this.cancel(); // 60° and the wheel back near center
  }
}
