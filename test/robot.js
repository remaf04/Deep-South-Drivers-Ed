// A robot that drives the guided courses with the real car: it follows paths for its rear axle.
import { CAR, STEP, TurnSignals, Vehicle } from '../src/physics.js';
import { Exam } from '../src/rules.js';

export const AXLE = CAR.wheelbase / 2;
const PICKUP = CAR.class === 'pickup';
export const R = PICKUP ? 5.5 : 5.3; // m, how the rear axle turns when parking
const CORNER = PICKUP ? 6.2 : R;
/** Points every 10 cm: straight lines through the corners given, rounded with radius r. */
export function rounded(corners, r = CORNER) {
  const points = [];
  const line = (a, b) => { const l = Math.hypot(b[0] - a[0], b[1] - a[1]); for (let d = 0; d < l; d += 0.1) points.push([a[0] + ((b[0] - a[0]) * d) / l, a[1] + ((b[1] - a[1]) * d) / l]); };
  let from = corners[0];
  for (let i = 1; i < corners.length - 1; i++) {
    const [p, c, q] = [corners[i - 1], corners[i], corners[i + 1]];
    const unit = (a, b) => { const l = Math.hypot(b[0] - a[0], b[1] - a[1]); return [(b[0] - a[0]) / l, (b[1] - a[1]) / l]; };
    const [u, w] = [unit(c, p), unit(c, q)];
    const start = [c[0] + u[0] * r, c[1] + u[1] * r];
    line(from, start);
    for (let k = 0; k <= 50; k++) { // right angles only
      const a = (k / 50) * (Math.PI / 2);
      points.push([c[0] + u[0] * r * (1 - Math.sin(a)) + w[0] * r * (1 - Math.cos(a)), c[1] + u[1] * r * (1 - Math.sin(a)) + w[1] * r * (1 - Math.cos(a))]);
    }
    from = [c[0] + w[0] * r, c[1] + w[1] * r];
  }
  line(from, corners.at(-1));
  points.push(corners.at(-1));
  return points;
}
/** Rear axle position with the front bumper m short of a bar. */
export const before = ({ dir, at, mid }, gap = 0.5) => { const s = at - gap - CAR.front - AXLE; return dir[0] ? [dir[0] * s, mid] : [mid, dir[1] * s]; };

/**
 * level: { net, traffic, hazards, trip }. legs: [{ path, back, signal, signalAt, top, park, script }]; script(car) gives
 * the input itself and returns null when that leg is over; park sets the parking brake at the end of a leg.
 */
export function driveCourse({ net, traffic, hazards, trip }, { coach = false, look = true, relook = true, signal = true, stop = true, yields = true, legs, top = 3.4, until = null, hook = () => {} }) {
  const exam = new Exam();
  exam.coaching = coach;
  exam.restart();
  const signals = new TurnSignals();
  const car = new Vehicle(net.height);
  car.setSolids(net.solids());
  const hits = [];
  car.onCollision = ({ what }) => { if (!hits.includes(what)) { hits.push(what); exam.collision(what); } };
  traffic.populate();
  car.reset(trip.startPose.x, trip.startPose.z, trip.startPose.dx, trip.startPose.dz);
  const tips = [];
  exam.onTip = (t) => tips.push(t.text);
  let [leg, near, rest, looked, backing, parkBrake] = [0, 0, 0, 0, 0, false];
  const [warnings, hints] = [new Set(), new Set()];
  let time = 0;
  for (; time < 500 && !hazards.done && !exam.failed; time += STEP) {
    const f = car.forward;
    const { x, z } = car.body.position;
    const { path = [[0, 0], [1, 0]], back = false, signal: side = null, top: fastest = top, park = false, script = null, signalAt = fastest > 5 ? 35 : 12 } = legs[Math.min(leg, legs.length - 1)];
    const scripted = script?.(car);
    if (script && !scripted) { leg++; near = 0; looked = 0; rest = 0; continue; }
    const axle = [x - f.x * AXLE, -z + f.z * AXLE];
    // Nearest point ahead on the path, then aim a little further on
    const far = (i) => Math.hypot(path[i][0] - axle[0], path[i][1] - axle[1]);
    while (near < path.length - 1 && far(near + 1) <= far(near)) near++;
    const sign = back ? -1 : 1;
    const ahead = 1.6;
    let i = near;
    while (i < path.length - 1 && far(i) < ahead) i++;
    let goal = path[i];
    const left = (path.length - 1 - near) * 0.1; // roughly
    const h = [f.x * sign, -f.z * sign];
    if (i === path.length - 1) { const [a, b] = [path.at(-1), path.at(-2)]; const l = Math.hypot(a[0] - b[0], a[1] - b[1]); goal = [a[0] + ((a[0] - b[0]) / l) * 1.6, a[1] + ((a[1] - b[1]) / l) * 1.6]; }
    // A long pickup swings a little wide of its lane until the last few metres.
    const wide = PICKUP && !back && !park && leg ? 0.4 * Math.min(1, left / 6) : 0;
    const to = [goal[0] - h[1] * wide - axle[0], goal[1] + h[0] * wide - axle[1]];
    const d2 = to[0] ** 2 + to[1] ** 2;
    const cross = h[0] * to[1] - h[1] * to[0]; // positive: the goal is to the left of the way we go
    const steer = Math.max(-1, Math.min(1, (-Math.atan((2 * CAR.wheelbase * cross) / d2) / CAR.maxSteerAngle) * sign));
    const toGo = (path.at(-1)[0] - axle[0]) * h[0] + (path.at(-1)[1] - axle[1]) * h[1];
    const reach = left < 3 ? Math.max(0, toGo) : left;
    const wait = yields && (hazards.warned || (hazards.yielding && hazards.drills.toBar(hazards.drills.bars[hazards.drills.step.bar]).gap < 1.5));
    const rolling = !stop && leg >= 1 && leg <= 4;
    let want = wait ? 0 : Math.min(back ? 1.2 : Math.abs(steer) > 0.5 ? 2.2 : fastest, Math.sqrt(1.6 * reach));
    if (rolling && !wait) want = Math.max(want, 1.2);
    if (reach < 0.05 && !rolling) want = 0;
    const v = Math.abs(car.speed);
    if (back && look && looked < 0.4) { want = 0; if (v < 0.1) looked += STEP; }
    const lever = want > v + 0.02 ? Math.min(0.6, 0.12 + (want - v) * 0.6) : 0;
    const pedal = want < v - 0.05 || want === 0 ? Math.min(0.75, 0.25 + (v - want) * 0.5) : 0;
    const input = scripted ?? { gas: lever, brake: pedal, steer, gear: back ? 'R' : 'D' };
    if (rest === 0 && lever > 0) parkBrake = false;
    car.step({ lever: true, pedal: true, wheel: true, park: parkBrake, ...input });
    backing = car.speed < -0.2 ? backing + STEP : 0;
    const looking = look && (scripted ? scripted.look : (back && looked < 0.4 && v < 0.1) || (relook && backing % 4 > 3.5)) ? 'left' : null;
    if (signal && side && left < signalAt && signals.side !== side) signals.toggle(side);
    const g = car.forward;
    const player = { x: car.body.position.x, z: car.body.position.z, dx: g.x, dz: g.z, speed: car.speed, signal: signals.side, parkBrake };
    hazards.update(STEP, player);
    traffic.update(STEP, player);
    hints.add(hazards.advice(null, 25, Math.abs(car.speed) * 2.237)?.text); // on the screen all the way, so it must never fail
    car.syncTraffic([...traffic.cars, ...hazards.movers]);
    if (hazards.warned) warnings.add(hazards.warned);
    if (hazards.yielding) warnings.add('turn');
    exam.update(STEP, { mph: car.mph, speed: car.speed, gas: car.throttle, brake: car.brake, limit: net.locate().limit, signal: signals.side, look: looking, place: net.locate(player.x, player.z, g), alarm: !!(hazards.warned || hazards.yielding), ...hazards.report() });
    signals.update(STEP, Math.atan2(g.z, g.x), steer, 0.3);
    hook({ time, car, hazards, exam, traffic, leg, signals });
    rest = v < 0.05 && !wait ? rest + STEP : 0;
    if (park && rest > 0.6 && reach < 0.3) parkBrake = true;
    if (!scripted && ((rest > 1.1 && reach < 0.3) || (rolling && reach < 0.1))) { leg++; near = 0; looked = 0; rest = 0; }
    if (until !== null && leg >= until) break;
  }
  return { exam, hazards, trip, tips, warnings, hints, hits, time, leg, car, messages: exam.log.map((e) => `${e.points} ${e.message}`) };
}

