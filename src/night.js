// Night driving: how far the headlights reach, and which cars the student's high beams would dazzle.
// Pure logic; rules.js does the grading and nightview.js the drawing.

export const REACH = { low: 61, high: 122 }; // m of lit road: 200 and 400 feet
export const DIM = { oncoming: 152.4, ahead: 91.4 }; // m: 500 and 300 feet
const WATCH = 200; // m from which an oncoming driver minds
export const GLARE_TIME = 2; // s of high beams in somebody's eyes before it costs points
const FLASH = [0.4, 0.9]; // s of glare after which an oncoming driver flashes, once
const LOOK_AGAIN = 0.25; // s between two checks of whether a car can be seen
const EYE = 1.2; // m above the road
const ROOM = 12; // m beside the pavement that the driver can see across in a bend
const EYES = 1.8; // eyes shine back from this many times as far as the beams light the road

/** How brightly an animal's eyes shine back, 0..1. dx, dz: from the car to it; f: the way the car points. */
export function eyeShine(dx, dz, f, reach) {
  const d = Math.hypot(dx, dz);
  if (!reach || d < 1 || (dx * f.x + dz * f.z) / d < 0.85) return 0;
  return Math.min(1, Math.max(0, (reach * EYES - d) / (reach * 0.3)));
}

export class NightWatch {
  constructor(net) {
    this.net = net;
    this.known = new Map(); // car id -> { seen, wait, glare }
  }

  /**
   * The cars the high beams could dazzle: [{ id, kind: 'oncoming' | 'ahead', gap, seen, glare }].
   * high: they are on. glare: s that this driver has had them in the eyes.
   */
  update(dt, { x, z, place }, cars, high) {
    const list = [];
    if (place?.type === 'road') {
      const road = this.net.road[place.road];
      for (const car of cars) {
        if (car.path.road !== road) continue; // cars on a cross street do not count
        const s = car.path.dir > 0 ? car.d : road.length - car.d;
        const gap = (s - place.s) * place.dir;
        const kind = car.path.dir === place.dir ? 'ahead' : 'oncoming';
        if (gap < 0 || gap > WATCH || (kind === 'oncoming' && road.type === 'interstate')) continue; // the median is wide
        const k = this.known.get(car.id) ?? { seen: false, wait: 0, glare: 0 };
        this.known.set(car.id, k);
        k.wait -= dt;
        if (k.wait <= 0) {
          k.wait = LOOK_AGAIN;
          k.seen = this.sees(road, place.s, s, x, z, car);
        }
        if (high && k.seen && (kind === 'oncoming' || gap < DIM.ahead)) k.glare += dt;
        list.push({ id: car.id, kind, gap, seen: k.seen, glare: k.glare });
      }
    }
    for (const id of this.known.keys()) if (!list.some((c) => c.id === id)) this.known.delete(id);
    return list;
  }

  /** Nothing in between: no hilltop, and no bend that takes the view off the road. */
  sees(road, from, to, x, z, car) {
    const { net } = this;
    const eye = net.height(x, z) + EYE;
    const lamp = net.height(car.x, car.z) + 0.8;
    const steps = Math.ceil(Math.abs(to - from) / 14);
    for (let i = 1; i < steps; i++) {
      const t = i / steps;
      const [px, pz] = [x + (car.x - x) * t, z + (car.z - z) * t];
      if (net.height(px, pz) > eye + (lamp - eye) * t) return false;
      const p = net.sample(road, from + (to - from) * t);
      if (Math.hypot(px - p.x, pz - p.z) > road.paved + ROOM) return false;
    }
    return true;
  }

  /** Is this driver flashing at the student? */
  flashes(id) {
    const { glare = 0 } = this.known.get(id) ?? {};
    return glare > FLASH[0] && glare < FLASH[1];
  }
}
