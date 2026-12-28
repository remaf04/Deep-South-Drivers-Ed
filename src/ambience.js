// The sounds around a moving car: tires, wind, rain on the roof and crickets. Pure logic: how loud each
// one is, and the recordings that src/audio.js plays round and round.
import { STRIP } from './countryside.js';
import { dice } from './songs.js';

const clamp = (v) => Math.min(1, Math.max(0, v));

/**
 * speed in m/s; rain 0..1; night: it is dark; running: the drive goes on. Levels are gains.
 * hum: tires on asphalt, from about 25 mph, higher and louder with speed; wind: a little later, a rush at 70.
 */
export function mix({ speed, rain = 0, night = false, running = true }) {
  if (!running) return { hum: 0, humHz: 120, humRate: 0.6, wind: 0, windHz: 500, rain: 0, drops: 0, crickets: 0 };
  const v = Math.abs(speed);
  return {
    hum: 0.2 * clamp((v - 10) / 18) ** 1.1 * (1 - 0.3 * rain),
    humHz: 110 + v * 9,
    humRate: 0.55 + v * 0.018,
    wind: 0.16 * clamp((v - 12) / 20) ** 1.7,
    windHz: 480 + v * 24,
    rain: rain * 0.06,
    drops: rain * 0.3,
    // They are heard once the car has come to rest, and hush in the rain
    crickets: night ? 0.075 * clamp(1 - v / 1.5) * clamp(1 - rain * 2.5) : 0,
  };
}

/** The strips milled into a shoulder, under one side's tires: { level, hz: of the grooves going by }. on: 0..1. */
export function rattle(on, speed) {
  const v = Math.abs(speed);
  return { level: 0.17 * on * clamp((v - 2) / 12), hz: Math.max(12, v / STRIP.pitch) };
}

/** Write one short sound into a loop, running on from its end into its beginning. */
const add = (out, at, length, sample) => { for (let i = 0; i < length; i++) out[(at + i) % out.length] += sample(i); };

/** Rain on a car's roof: hundreds of taps on sheet metal, no two the same. */
export function roofRain(rate, seconds = 4) {
  const roll = dice(11);
  const out = new Float32Array(Math.round(rate * seconds));
  for (let n = 0; n < seconds * 75; n++) {
    const hz = roll.within(320, 1500);
    const [loud, fade] = [roll() ** 3 * 0.5 + 0.04, roll.within(90, 260)];
    const phase = roll() * 6;
    add(out, Math.floor(roll() * out.length), Math.round(rate * 0.05), (i, t = i / rate) => loud * Math.exp(-t * fade) * (0.7 * Math.sin(2 * Math.PI * hz * t + phase) + 0.5 * (roll() * 2 - 1)) * Math.min(1, t * 3000));
  }
  return out;
}

/** Crickets on both sides of the road, each with its own pitch and beat. Returns left and right. */
export function nightCrickets(rate, seconds = 6) {
  const roll = dice(29);
  const sides = [0, 1].map(() => new Float32Array(Math.round(rate * seconds)));
  for (const [hz, chirps, loud, pan] of [[4350, 13, 0.5, 0.2], [4720, 11, 0.36, 0.85], [3980, 16, 0.22, 0.6], [5150, 9, 0.16, 0.05]]) {
    const off = roll();
    for (let c = 0; c < chirps; c++) {
      const from = ((c + off) / chirps) * seconds + roll.within(-0.02, 0.02);
      for (let pulse = 0; pulse < 3; pulse++) {
        const length = Math.round(rate * 0.022);
        const at = Math.floor(((from + pulse * 0.036 + seconds) % seconds) * rate);
        const chirp = (i) => loud * Math.sin(Math.PI * (i / length)) ** 2 * Math.sin((2 * Math.PI * hz * i) / rate);
        add(sides[0], at, length, (i) => chirp(i) * (1 - pan));
        add(sides[1], at, length, (i) => chirp(i) * pan);
      }
    }
  }
  return sides;
}
