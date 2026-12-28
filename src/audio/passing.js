// Other cars as they go by: an engine and tires for the two or three nearest, placed around the listener. The rest of the
// traffic is silent, so this costs next to nothing.
import { Drivetrain } from './drivetrain.js';
import { glide, madeLoops } from './vehicleAudio.js';

const REACH = 65; // m
const SOUND = 343; // m/s
const clamp = (v, lo = 0, hi = 1) => Math.min(hi, Math.max(lo, v));

/** A log truck's diesel. */
export const RIG = { cylinders: 6, layout: 'inline', idle: 600, redline: 2100, gears: [10, 7.3, 5.4, 4, 2.9, 2.1, 1.55, 1.2, 1, 0.85], finalDrive: 3.7, calmShift: 1300, shiftTime: 0.5, shiftDip: 0.7, uneven: 0, rough: 0.1, rasp: 0.25, clatter: 0.5, muffler: 700, level: 1.6 };

/** The nearest cars, at most n of them. One that is being heard keeps its place until another is clearly nearer. Pure. */
export function nearest(cars, ear, n, heard = () => false) {
  return cars.map((car) => ({ car, far: Math.hypot(car.x - ear.x, car.z - ear.z) }))
    .filter(({ far }) => far < REACH)
    .sort((a, b) => a.far * (heard(a.car) ? 0.8 : 1) - b.far * (heard(b.car) ? 0.8 : 1))
    .slice(0, n);
}

/** What a tone is heard as when its source comes nearer at this speed, m/s. Pure. */
export const doppler = (closing) => clamp(SOUND / (SOUND - closing), 0.88, 1.14);

export class Passing {
  /** profileOf(car) → { audio, wheelRadius }; voices: how many cars at once. */
  constructor(ctx, out, noise, profileOf, voices = 3) {
    Object.assign(this, { ctx, noise, profileOf });
    this.voices = Array.from({ length: voices }, () => {
      const place = new PannerNode(ctx, { panningModel: 'equalpower', distanceModel: 'inverse', refDistance: 5, rolloffFactor: 1.3 });
      place.connect(out);
      const engine = new GainNode(ctx, { gain: 0 });
      const muffler = new BiquadFilterNode(ctx, { type: 'lowpass', frequency: 900 });
      muffler.connect(engine).connect(place);
      const tires = new GainNode(ctx, { gain: 0 });
      const hiss = new AudioBufferSourceNode(ctx, { buffer: noise, loop: true, playbackRate: 0.9 });
      hiss.connect(new BiquadFilterNode(ctx, { type: 'bandpass', frequency: 750, Q: 0.6 })).connect(tires).connect(place);
      hiss.start(0, Math.random());
      return { place, engine, muffler, tires, id: null, source: null, free: 0 };
    });
  }

  /** ear: where the listener is; toEar(car) → { x: right, y: up, z: back }, m, as the camera sees it. */
  update(dt, cars, ear, toEar, running) {
    const now = this.ctx.currentTime;
    const near = running ? nearest(cars, ear, this.voices.length, (car) => this.voices.some((v) => v.id === car.id)) : [];
    for (const voice of this.voices) {
      if (voice.id !== null && !near.some(({ car }) => car.id === voice.id)) this.hush(voice, now);
    }
    for (const { car, far } of near) {
      let voice = this.voices.find((v) => v.id === car.id);
      if (!voice) {
        voice = this.voices.find((v) => v.id === null && v.free <= now); // one that has faded out
        if (!voice) continue;
        this.give(voice, car, far, now);
      }
      this.follow(voice, car, far, toEar(car), dt, now);
    }
  }

  give(voice, car, far, now) {
    const profile = this.profileOf(car);
    const { buffer, rpm } = madeLoops(this.ctx, profile.audio).accel;
    voice.source = new AudioBufferSourceNode(this.ctx, { buffer, loop: true });
    voice.source.connect(voice.muffler);
    voice.source.start(now, Math.random() * buffer.duration);
    Object.assign(voice, { id: car.id, rpm, profile, train: new Drivetrain(profile.audio, profile.wheelRadius), far, v: car.v, closing: 0, fresh: true });
  }

  hush(voice, now) {
    glide(voice.engine.gain, 0, now, 0.08);
    glide(voice.tires.gain, 0, now, 0.08);
    voice.source.stop(now + 0.5);
    Object.assign(voice, { id: null, free: now + 0.5 });
  }

  follow(voice, car, far, { x, y, z }, dt, now) {
    if (dt <= 0) return;
    const { audio } = voice.profile;
    const { train } = voice;
    const pull = clamp(0.18 + (car.v - voice.v) / dt / 3); // on the gas while it gains speed
    voice.v = car.v;
    const steps = voice.fresh ? 30 : 1; // into the right gear before it is heard
    for (let i = 0; i < steps; i++) train.step(voice.fresh ? 0.7 : dt, { speed: car.v, throttle: pull });
    voice.closing += ((voice.far - far) / dt - voice.closing) * (1 - Math.exp(-dt / 0.12));
    voice.far = far;
    const { positionX, positionY, positionZ } = voice.place;
    for (const [param, value] of [[positionX, x], [positionY, y], [positionZ, z]]) {
      if (voice.fresh) { param.cancelScheduledValues(now); param.setValueAtTime(value, now); param.goal = value; } else glide(param, value, now, 0.04);
    }
    voice.fresh = false;
    const edge = clamp((REACH - far) / 18); // in and out of hearing softly
    glide(voice.source.playbackRate, clamp(train.rpm / voice.rpm, 0.2, 3) * doppler(voice.closing), now, 0.06);
    glide(voice.muffler.frequency, audio.muffler * (1 + train.load + train.rev), now, 0.1);
    glide(voice.engine.gain, edge * audio.level * (0.25 + 0.4 * train.load + 0.2 * train.rev), now, 0.1);
    glide(voice.tires.gain, edge * 0.55 * clamp(Math.abs(car.v) / 30) ** 1.4, now, 0.1);
  }
}
