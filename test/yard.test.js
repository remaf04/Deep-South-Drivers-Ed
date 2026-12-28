import assert from 'node:assert/strict';
import test from 'node:test';
import { BEHIND, cornerLead, hidden, lineGap, marks, pullOutRoom, turnRoom } from '../src/aims.js';
import { CAR, useVehicle, VEHICLES } from '../src/garage.js';
import { LAST_SEEN } from '../src/mirrorshapes.js';
import { STEP, Vehicle } from '../src/physics.js';
import { BAR, KERB, LANE_WIDTH, SIDE_LANE, SkillLog, SKILLS, skillScenario, STALL, STRIP, WALL, YardHazards, YardNetwork, YardTraffic, YardTrip } from '../src/yard.js';

/** Put a student at the start of a situation; pilot(state) answers with the controls and { look, signal } until it is over. */
function go(id, pilot, most = 90) {
  const net = new YardNetwork();
  const traffic = new YardTraffic();
  const hazards = new YardHazards(net, traffic, () => 0.5);
  const trip = new YardTrip(hazards, skillScenario(id));
  const car = new Vehicle(net.height);
  car.setSolids(net.solids());
  traffic.populate();
  const p = trip.startPose;
  car.reset(p.x, p.z, p.dx, p.dz);
  hazards.reset();
  let hit = null;
  car.onCollision = ({ what }) => { hit ??= what; hazards.hit(what); };
  let t = 0;
  const notes = {};
  for (; t < most && !hazards.done; t += STEP) {
    const f = car.forward;
    const { x, z } = car.body.position;
    const s = { t, x, n: -z, dx: f.x, dn: -f.z, v: car.speed, traffic, hazards, notes, drills: hazards.drills };
    const { want = 0, steer = 0, back = false, look = null, signal = null } = pilot(s);
    const v = back ? -car.speed : car.speed;
    const pull = want - v;
    car.step({ wheel: true, lever: true, pedal: true, gear: back ? 'R' : 'D', steer: Math.max(-1, Math.min(1, steer)), gas: want > 0 && pull > 0 ? Math.min(1, 0.25 + pull) : 0, brake: pull < -0.1 || want === 0 ? Math.min(1, want === 0 && v < 1.5 ? 0.6 : 0.15 - pull * 0.4) : 0 });
    const g = car.forward;
    const at = car.body.position;
    const player = { x: at.x, z: at.z, dx: g.x, dz: g.z, speed: car.speed, signal, look, place: net.locate() };
    hazards.update(STEP, player);
    traffic.update(STEP, player);
    car.syncTraffic([...traffic.cars, ...hazards.movers]);
  }
  return { ...hazards.drills.outcome, hit, t, hazards, traffic };
}
/** Steers along a line of constant n, eastward. */
const along = (n, { n: at, dx, dn, v }) => -(Math.max(-0.35, Math.min(0.35, (n - at) * 0.16)) - Math.atan2(dn, dx)) * (3.4 / Math.max(1, v / 5));
/** m/s from which it can still stop in m. */
const stopIn = (m, top = 6) => (m < 0.05 ? 0 : Math.min(top, 0.25 + Math.sqrt(2 * 1.2 * m)));

const TRIED = ['toyota-camry', 'honda-civic', 'honda-cr-v', 'toyota-rav4', 'ford-f150', 'ram-1500', 'chevrolet-silverado-1500'];

/** Each follows its tip and nothing else. */
const DRIVERS = {
  behind: (s) => ({ want: stopIn(48 - BEHIND - s.x - CAR.front), steer: along(30, s) }),
  line: (s) => ({ want: stopIn(BAR - lineGap() - s.x - CAR.front), steer: along(30, s) }),
  around: (s) => {
    const { notes, x } = s;
    const gap = 162 - BEHIND - x - CAR.front;
    if (!notes.off) {
      notes.off = s.drills.stopped && (notes.wait = (notes.wait ?? 0) + STEP) > 1.5;
      return { want: stopIn(gap), steer: notes.wait > 0.6 ? -1 : along(28.2, s), signal: 'left', look: 'left' };
    }
    if (CAR.front * 0.35 + x < 162 && !notes.over) return { want: 1.6, steer: s.dn > 0.5 ? 0 : -1, signal: 'left' };
    notes.over = true;
    return { want: 1.8, steer: along(32, s) };
  },
  gap: (s) => ({ want: s.x < 212 ? 2.5 : 1.4, steer: along(30, s) }),
  curb: (s) => ({ want: stopIn(38 - s.x, 2.2), steer: along(KERB.n + CAR.track / 2 + 0.1 + 0.16, s) }),
  pullout: (s) => {
    const { notes, traffic } = s;
    if (traffic.cars[2].x < s.x + 9) return { want: 0, steer: 0, signal: 'left', look: 'left' };
    notes.wait = (notes.wait ?? 0) + STEP;
    if (notes.wait < 1) return { want: 0, steer: -1, signal: 'left' };
    const front = traffic.cars[0].x - traffic.cars[0].length / 2;
    if (s.x + CAR.front * 0.35 < front) return { want: 1.5, steer: s.dn > 0.5 ? 0 : -1, signal: 'left' };
    return { want: 1.8, steer: along(-29.6, s) };
  },
  lanes: (s) => {
    const { traffic, x } = s;
    const clear = traffic.cars[0].x > x + 9 && traffic.cars[1].x > x + 9;
    const room = STRIP.shut - 8 - x - CAR.front;
    return { want: clear ? 11 : Math.min(11, stopIn(room, 11)), steer: along(clear ? STRIP.n + LANE_WIDTH / 2 : STRIP.n - LANE_WIDTH / 2, s), signal: 'left', look: 'left' };
  },
  backout: (s) => {
    const pillar = s.n - CAR.front * 0.35; // behind the hood; the car faces south
    return { back: true, want: 1.2, steer: pillar > STALL.n1 - 0.2 ? 1 : 0 };
  },
  backwall: (s) => ({ back: true, want: stopIn(s.n - CAR.front - WALL.n - LAST_SEEN, 1.5), steer: 0 }),
  corner: (s) => {
    const axle = s.x - CAR.wheelbase / 2;
    if (s.dn < 0.05 && axle > SIDE_LANE.x1 + cornerLead()) return { back: true, want: 1.2 };
    const mid = (SIDE_LANE.x0 - Math.max(0, CAR.width - 1.9) / 2 + SIDE_LANE.x1) / 2;
    if (s.dn > 0.97) return { back: true, want: s.n < SIDE_LANE.n1 - CAR.front - 0.8 ? 0 : 1.2, steer: Math.max(-1, Math.min(1, (s.x - mid) * 0.8 + s.dx * 5)) };
    return { back: true, want: 1.1, steer: 1 };
  },
};

for (const slug of TRIED) {
  test(`${slug}: whoever follows the tip gets every situation right`, () => {
    useVehicle(slug);
    for (const { id } of SKILLS) {
      const r = go(id, DRIVERS[id]);
      assert.ok(r.right, `${id}: ${r.note} ${r.hit ? `hit ${r.hit}` : ''} after ${r.t.toFixed(0)} s`);
    }
  });
}

test('what goes wrong is told apart', () => {
  useVehicle('toyota-camry');
  const wrong = (id, pilot, words) => { const r = go(id, pilot); assert.ok(r.right === false && words.test(r.note), `${id}: ${r.right} ${r.note}`); };
  wrong('behind', (s) => ({ want: stopIn(48 - 1.2 - s.x - CAR.front), steer: along(30, s) }), /too close/);
  wrong('line', (s) => ({ want: 4, steer: along(30, s) }), /over the line|at someone/);
  wrong('around', (s) => ({ want: 3, steer: along(32, s) }), /Stop behind it first/);
  wrong('gap', (s) => ({ want: 2, steer: along(30.9, s) }), /You touched a parked car/);
  wrong('curb', (s) => ({ want: stopIn(38 - s.x, 2.2), steer: along(KERB.n + 2, s) }), /from the curb. Most/);
  wrong('curb', (s) => ({ want: 2, steer: along(KERB.n + 0.6, s) }), /touched the curb/);
  wrong('pullout', (s) => ({ want: s.t > 2 ? 1.5 : 0, steer: -1 }), /had to brake|without|touched/);
  wrong('lanes', (s) => ({ want: 11, steer: along(s.t > 5 ? STRIP.n + 1.8 : STRIP.n - 1.8, s), signal: 'left', look: 'left' }), /right beside|only|touched/);
  wrong('lanes', (s) => ({ want: 11, steer: along(STRIP.n - 1.8, s) }), /ran out/);
  wrong('backout', () => ({ back: true, want: 1.2, steer: 1 }), /touched a parked car/);
  wrong('backwall', () => ({ back: true, want: 1.2 }), /touched the wall/);
  wrong('corner', () => ({ back: true, want: 1.2, steer: 1 }), /cone|beside the corner/);
});

test('the marks are where the driver can see the road', () => {
  for (const v of VEHICLES) {
    useVehicle(v.slug);
    const { tail, line, left, right } = marks();
    for (const [x] of [...tail, ...line, ...left, ...right]) assert.ok(x > CAR.front + hidden(), v.slug);
    assert.ok(right[0][1] > CAR.half && left[0][1] < -CAR.half);
    assert.ok(turnRoom() < BEHIND, `${v.slug} needs ${turnRoom()} m to steer out`);
    assert.ok(pullOutRoom() > 1 && pullOutRoom() < 2.6);
  }
});

test('every situation has a scene, a tip for each view, and nothing that asks for more than walking up to it', () => {
  useVehicle('toyota-camry');
  assert.equal(SKILLS.length, 10);
  for (const skill of SKILLS) {
    const { inside, outside } = skill.tip();
    assert.ok(skill.scene.length > 30 && inside.length > 40 && outside.length > 40, skill.id);
    assert.ok(!/mark/.test(outside), `${skill.id}: marks are only there from the seat`);
    assert.equal(/yellow mark/.test(inside), skill.marks.length > 0, skill.id);
  }
});

test('what was got right is kept', () => {
  const kept = {};
  const storage = { getItem: (k) => kept[k] ?? null, setItem: (k, v) => { kept[k] = v; } };
  new SkillLog(storage).add('curb');
  assert.deepEqual([...new SkillLog(storage).got], ['curb']);
  kept.skills = '{broken';
  assert.equal(new SkillLog(storage).got.size, 0);
});
