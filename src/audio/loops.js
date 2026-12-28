// Engine sounds that the game makes itself, one exhaust pulse after another, and how any recording is made to go round
// without a click. Pure logic: plain arrays of samples; src/audio/vehicleAudio.js plays them.
import { dice } from '../songs.js';

/** Banks that fire in turn. A V8 with a cross-plane crank fires twice in a row on one side: that is its burble. */
const FIRING = {
  v8: [0, 1, 0, 1, 1, 0, 1, 0],
  v6: [0, 1, 0, 1, 0, 1],
};
const firing = ({ cylinders, layout }) => FIRING[`${layout}${cylinders}`] ?? Array(cylinders).fill(0);

const LOUDNESS = 0.2; // of every loop, so that made and recorded ones stand beside each other
export const RATE = 24000; // plenty for what an exhaust lets through

const rms = (samples) => Math.sqrt(samples.reduce((sum, s) => sum + s * s, 0) / samples.length);

/** Without its average, at the usual loudness. */
function level(samples) {
  const middle = samples.reduce((a, b) => a + b, 0) / samples.length;
  const gain = LOUDNESS / (rms(samples.map((s) => s - middle)) || 1);
  return samples.map((s) => (s - middle) * gain);
}

/**
 * An engine at a steady rpm, as a loop of whole cycles.
 * cylinders, layout ('inline' or 'v'); uneven: how much one bank stands out; rough: how much one firing differs from
 * the next; rasp: rushing gas; clatter: a diesel's knock. load: 1 pulling, 0 coasting; sharp: s, the longest a pulse may be.
 */
export function engineLoop({ cylinders, layout = 'inline', uneven = 0, rough = 0.05, rasp = 0.2, clatter = 0 }, { rpm, cycles = 14, load = 1, seed = 5, rate = RATE, sharp = 0.0045 }) {
  const roll = dice(seed);
  const banks = firing({ cylinders, layout });
  const length = Math.round((cycles * 120 * rate) / rpm); // two turns to a cycle
  const out = new Float32Array(length);
  const turn = (60 * rate) / rpm; // samples
  // A pulse lasts about 60 degrees, longer and softer without gas; at idle the valve opens as sharply as ever, which
  // small loudspeakers need: they have nothing below 250 Hz
  const width = Math.min(turn * (0.17 + 0.09 * (1 - load)), rate * sharp);
  const ring = Math.round(rate * 0.012);
  // No two cylinders are quite alike, and that stays so from one cycle to the next
  const own = banks.map((bank) => (bank ? 1 - uneven * 0.55 : 1) * (1 + roll.within(-0.35, 0.35) * rough));
  for (let cycle = 0; cycle < cycles; cycle++) {
    for (const [i, bank] of banks.entries()) {
      const late = roll.within(-0.05, 0.05) * rough + bank * uneven * 0.045; // the far pipe is longer
      const at = ((cycle + (i + late) / cylinders) / cycles) * length;
      const strong = own[i] * (1 + roll.within(-1, 1) * rough * (0.5 + 0.7 * (1 - load)));
      const from = Math.ceil(at);
      for (let s = from; s < at + width * 2.6; s++) {
        const u = (s - at) / width;
        const push = u < 1 ? Math.sqrt(u) * (1 - u) ** 1.5 * 2.6 : 0;
        const pull = -0.34 * Math.exp(-((u - 1.25) ** 2) * 5); // the pipe draws back
        const gas = (roll() * 2 - 1) * rasp * (0.35 + 0.65 * load) * push;
        out[((s % length) + length) % length] += strong * (push + pull + gas);
      }
      if (clatter) for (let s = 0; s < ring; s++) out[(from + s + length) % length] += strong * clatter * Math.exp(-s / (rate * 0.0016)) * Math.sin((2 * Math.PI * 1500 * s) / rate) * (0.6 + 0.8 * roll());
    }
  }
  return level(out);
}

/** The three loops of an engine with the rpm each was made at. */
export const DRIVE_RPM = 2400;
export function engineLoops(audio) {
  return {
    idle: { rpm: audio.idle, samples: engineLoop({ ...audio, rough: audio.rough * 1.8 }, { rpm: audio.idle, cycles: 12, load: 0.3, seed: 7, sharp: 0.0032 }) },
    accel: { rpm: DRIVE_RPM, samples: engineLoop(audio, { rpm: DRIVE_RPM, cycles: 20, load: 1, seed: 11 }) },
    coast: { rpm: DRIVE_RPM, samples: engineLoop({ ...audio, rasp: audio.rasp * 0.5 }, { rpm: DRIVE_RPM, cycles: 20, load: 0, seed: 13 }) },
  };
}

/**
 * A recording made to go round: the silence that .mp3 files carry at both ends is cut off, and the end is blended into
 * the beginning. channels: Float32Arrays; returns new ones with a gain to the usual loudness.
 */
export function seamless(channels, rate, blend = 0.12) {
  const [from, to] = heard(channels);
  const kept = to - from;
  const over = Math.min(Math.round(rate * blend), Math.floor(kept / 3));
  const length = kept - over;
  const out = channels.map((samples) => {
    const loop = samples.slice(from, from + length);
    for (let i = 0; i < over; i++) {
      const a = ((i + 0.5) / over) * (Math.PI / 2);
      loop[i] = loop[i] * Math.sin(a) + samples[from + length + i] * Math.cos(a);
    }
    return loop;
  });
  return { channels: out, gain: gainOf(out) };
}

/** Where a recording begins and ends to be heard. */
export function heard(channels, floor = 0.002) {
  const loud = (i) => channels.some((samples) => Math.abs(samples[i]) > floor);
  let from = 0;
  let to = channels[0].length;
  while (from < to && !loud(from)) from++;
  while (to > from && !loud(to - 1)) to--;
  return to - from > 32 ? [from, to] : [0, channels[0].length];
}

/** What brings a recording to the usual loudness; a very soft one is not blown up into hiss. */
export const gainOf = (channels) => Math.min(8, LOUDNESS / Math.max(1e-4, Math.max(...channels.map(rms))));
