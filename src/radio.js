// The dashboard radio: the instruments, made with Web Audio, that play the songs of src/songs.js.
import { Broadcast, dice, OFF } from './songs.js';

const AHEAD = 1.2; // s of notes handed to the browser early, so that a slow frame is never heard
const RATE = 24000; // for drums, which the car's speakers need no more of
const pitch = (midi) => 440 * 2 ** ((midi - 69) / 12);

// ---------------------------------------------------------------- recordings made once, note by note

/** A plucked string (Karplus-Strong). tone: 0 dull .. 1 bright; ring: s until it has faded. Returns the samples and their true pitch. */
export function pluck(rate, hz, seconds, tone, ring, roll) {
  const length = Math.max(2, Math.round(rate / hz - 0.5));
  const out = new Float32Array(Math.round(rate * seconds));
  const keep = 0.001 ** (1 / (ring * hz));
  let soft = 0;
  let sum = 0;
  for (let i = 0; i < length; i++) { soft += tone * (roll() * 2 - 1 - soft); out[i] = soft; sum += soft; }
  let peak = 0;
  for (let i = 0; i < length; i++) peak = Math.max(peak, Math.abs(out[i] -= sum / length));
  for (let i = 0; i < length; i++) out[i] *= 0.9 / peak; // it only gets quieter from here
  const half = keep * 0.5;
  let before = 0;
  for (let i = length, from = 0; i < out.length; i++, from++) {
    const here = out[from];
    out[i] = half * (here + before);
    before = here;
  }
  const end = Math.round(rate * 0.03);
  for (let i = 1; i <= end; i++) out[out.length - i] *= (i - 1) / end;
  return { samples: out, hz: rate / (length + 0.5) };
}

/** Drums and cymbals, each from a formula of time and noise. */
const DRUMS = {
  kick: [0.34, (t) => Math.sin(2 * Math.PI * (48 * t + 5.5 * (1 - Math.exp(-t * 32)))) * Math.exp(-t * 11)],
  snare: [0.26, (t, n) => 0.75 * n * Math.exp(-t * 20) + 0.45 * Math.sin(2 * Math.PI * (185 * t + 1.2 * (1 - Math.exp(-t * 60)))) * Math.exp(-t * 24)],
  brush: [0.2, (t, n, hiss) => 0.7 * hiss * Math.min(1, t * 90) * Math.exp(-t * 22)],
  hat: [0.09, (t, n, hiss) => hiss * Math.exp(-t * 62)],
  open: [0.4, (t, n, hiss) => 0.9 * hiss * Math.exp(-t * 10)],
  ride: [0.5, (t, n, hiss) => 0.45 * hiss * Math.exp(-t * 16) + 0.12 * (Math.sin(t * 21400) + Math.sin(t * 29300) + Math.sin(t * 35900)) * Math.exp(-t * 9)],
  crash: [1.4, (t, n, hiss) => 0.8 * hiss * Math.exp(-t * 3.2)],
  clap: [0.24, (t, n, hiss) => 0.8 * (hiss * 0.6 + n * 0.5) * ((t < 0.03 ? 1 - (t % 0.01) * 80 : 0) + Math.exp(-Math.max(0, t - 0.03) * 24) * (t >= 0.03 ? 1 : 0))],
  tom: [0.4, (t, n) => Math.sin(2 * Math.PI * (110 * t + 1.6 * (1 - Math.exp(-t * 30)))) * Math.exp(-t * 9) + 0.08 * n * Math.exp(-t * 40)],
};
export function drum(rate, name, roll) {
  const [seconds, sample] = DRUMS[name];
  let last = 0;
  return Float32Array.from({ length: Math.round(rate * seconds) }, (_, i, t = i / rate) => {
    const n = roll() * 2 - 1;
    const hiss = (n - last) * 0.7; // noise without its lows
    last = n;
    return sample(t, n, hiss) * Math.min(1, (seconds - t) * 60);
  });
}

/** Plucked instruments: how bright, how long it rings, how loud, and what it goes through. */
const STRINGS = {
  steel: { tone: 0.55, ring: 1.6, gain: 0.85 },
  twang: { tone: 0.95, ring: 2, gain: 0.85, to: 'echo' },
  slide: { tone: 0.5, ring: 3.2, gain: 0.85, to: 'warm', shake: 5.2 },
  drive: { tone: 0.6, ring: 3.5, gain: 0.75, to: 'crunch' },
  solo: { tone: 0.5, ring: 4.5, gain: 0.9, to: 'scream', shake: 5.6 },
  bass: { tone: 0.12, ring: 1.6, gain: 0.7 },
};
/** How loud each drum is beside the others. */
const DRUM_GAIN = { kick: 0.8, snare: 1.7, brush: 1.7, hat: 2, open: 1.5, ride: 1.5, crash: 1, clap: 1.8, tom: 0.9 };
const PAN = { steel: -0.25, twang: 0.3, slide: 0.2, solo: 0.15, harp: -0.15, fiddle: 0.25, pedal: -0.3, organ: -0.2, keys: -0.1, bell: 0.2, hat: 0.2, ride: 0.2, brush: 0.1 };

/** Every instrument, playing into one output for as long as its station is on. */
class Band {
  constructor(ctx, out, shelf) {
    Object.assign(this, { ctx, shelf });
    this.live = new Set();
    this.bus = new GainNode(ctx, { gain: 1 });
    this.bus.connect(out);
    this.ways = { dry: this.bus };
  }

  /** What a guitar is played through; made when it is first needed. */
  way(name) {
    return this.ways[name] ??= {
      echo: () => {
        const input = new GainNode(this.ctx, { gain: 1 });
        const delay = new DelayNode(this.ctx, { delayTime: 0.13 });
        const back = new GainNode(this.ctx, { gain: 0.24 });
        input.connect(this.bus);
        input.connect(delay).connect(back).connect(delay);
        back.connect(this.bus);
        return input;
      },
      warm: () => this.amp(2.2, 2600, 0.5),
      crunch: () => this.amp(9, 3000, 0.23),
      scream: () => this.amp(7, 3400, 0.38, true),
    }[name]();
  }

  amp(gain, top, level, echo = false) {
    const { ctx } = this;
    const input = new GainNode(ctx, { gain });
    const curve = Float32Array.from({ length: 1025 }, (_, i) => Math.tanh((i / 512 - 1) * 3));
    input.connect(new BiquadFilterNode(ctx, { type: 'highpass', frequency: 90 }))
      .connect(new GainNode(ctx, { gain: 0.33 }))
      .connect(new WaveShaperNode(ctx, { curve, oversample: '2x' }))
      .connect(new BiquadFilterNode(ctx, { type: 'lowpass', frequency: top, Q: 0.8 }))
      .connect(new GainNode(ctx, { gain: level }))
      .connect(echo ? this.way('echo') : this.bus);
    return input;
  }

  /** A gain that opens and closes for one note, panned to where the player stands. */
  gate(note, attack, release, to = 'dry') {
    const { ctx } = this;
    const { when, seconds, level } = note;
    const gain = new GainNode(ctx, { gain: 0 });
    gain.gain.setValueAtTime(0, when);
    gain.gain.linearRampToValueAtTime(level, when + attack);
    const end = when + Math.max(attack, seconds);
    gain.gain.setValueAtTime(level, end);
    gain.gain.linearRampToValueAtTime(0, end + release);
    const pan = PAN[note.voice];
    if (pan && to === 'dry') gain.connect(new StereoPannerNode(ctx, { pan })).connect(this.way(to)); else gain.connect(this.way(to));
    return { gain, end: end + release };
  }

  run(source, from, to) {
    source.start(from);
    source.stop(to);
    this.live.add(source);
    source.onended = () => this.live.delete(source);
  }

  /** Slide into the note, then shake it. param is a pitch: a frequency, or a playback rate. */
  bend(param, value, { when, seconds, from }, shake, end) {
    param.setValueAtTime(from ? value * 2 ** (from / 12) : value, when);
    if (from) param.exponentialRampToValueAtTime(value, when + Math.min(0.14, seconds * 0.4));
    if (!shake || seconds < 0.45) return;
    const wobble = new OscillatorNode(this.ctx, { frequency: shake });
    const depth = new GainNode(this.ctx, { gain: 0 });
    depth.gain.setValueAtTime(0, when + 0.25);
    depth.gain.linearRampToValueAtTime(value * 0.009, when + 0.6);
    wobble.connect(depth).connect(param);
    this.run(wobble, when, end);
  }

  play(note) {
    const { voice, midi } = note;
    if (STRINGS[voice]) this.string(note, STRINGS[voice]);
    else if (midi === null || voice === 'tom') this.drum(note);
    else this[voice](note);
  }

  string(note, { tone, ring, gain, to, shake }) {
    const { ctx } = this;
    const { buffer, hz } = this.shelf.string(note.voice, note.midi, tone, ring);
    const { gain: gate, end } = this.gate({ ...note, level: note.level * gain }, 0.002, 0.07, to);
    const source = new AudioBufferSourceNode(ctx, { buffer });
    this.bend(source.playbackRate, pitch(note.midi) / hz, note, shake, end);
    source.connect(gate);
    this.run(source, note.when, end);
  }

  drum({ voice, midi, when, level }) {
    const { ctx } = this;
    const source = new AudioBufferSourceNode(ctx, { buffer: this.shelf.drum(voice), playbackRate: midi ? pitch(midi) / pitch(45) : 1 });
    source.connect(new GainNode(ctx, { gain: level * DRUM_GAIN[voice] })).connect(new StereoPannerNode(ctx, { pan: PAN[voice] ?? 0 })).connect(this.bus);
    this.run(source, when, when + source.buffer.duration * 1.5);
  }

  /** Oscillators under one filter: the held instruments. */
  reeds(note, { waves, top, Q = 0.7, attack, release, shake, gain, to }) {
    const { ctx } = this;
    const { gain: gate, end } = this.gate({ ...note, level: note.level * gain }, attack, release, to);
    const filter = new BiquadFilterNode(ctx, { type: 'lowpass', frequency: top, Q });
    filter.connect(gate);
    for (const [type, ratio, share] of waves) {
      const osc = new OscillatorNode(ctx, { type });
      this.bend(osc.frequency, pitch(note.midi) * ratio, note, shake, end);
      osc.connect(new GainNode(ctx, { gain: share })).connect(filter);
      this.run(osc, note.when, end);
    }
  }

  harp(note) { this.reeds(note, { waves: [['sawtooth', 1.003, 0.4], ['square', 0.998, 0.3]], top: 2100, Q: 2.5, attack: 0.04, release: 0.07, shake: 5.8, gain: 0.4, to: 'warm' }); }
  fiddle(note) { this.reeds(note, { waves: [['sawtooth', 1, 0.55], ['sawtooth', 1.004, 0.25]], top: 3000, Q: 1.2, attack: 0.06, release: 0.09, shake: 5.6, gain: 0.68, to: 'echo' }); }
  pedal(note) { this.reeds(note, { waves: [['triangle', 1, 0.6], ['sawtooth', 1.002, 0.22]], top: 2400, attack: 0.13, release: 0.25, shake: 4.6, gain: 0.58, to: 'echo' }); }
  organ(note) { this.reeds(note, { waves: [['sine', 1, 0.5], ['sine', 2, 0.35], ['sine', 3, 0.2]], top: 5000, attack: 0.02, release: 0.08, gain: 0.4 }); }
  pad(note) { this.reeds(note, { waves: [['sawtooth', 0.996, 0.4], ['sawtooth', 1.004, 0.4]], top: 900, attack: 0.35, release: 0.5, gain: 0.7 }); }

  sub(note) {
    this.reeds({ ...note, seconds: note.seconds * 0.8 }, { waves: [['sine', 1, 0.95], ['triangle', 1, 0.3], ['sine', 2, 0.12]], top: 700, attack: 0.008, release: 0.12, gain: 0.45 });
  }

  /** Struck tones: a sine whose own overtone bends it, and dies away faster. */
  struck(note, { ratio, bite, fade, gain }) {
    const { ctx } = this;
    const { when, midi } = note;
    const hz = pitch(midi);
    const { gain: gate, end } = this.gate({ ...note, level: note.level * gain }, 0.004, 0.18);
    const ring = new GainNode(ctx, { gain: 1 });
    ring.gain.setValueAtTime(1, when);
    ring.gain.setTargetAtTime(0.0001, when, fade);
    const carrier = new OscillatorNode(ctx, { frequency: hz });
    const over = new OscillatorNode(ctx, { frequency: hz * ratio });
    const depth = new GainNode(ctx, { gain: 0 });
    depth.gain.setValueAtTime(hz * bite, when);
    depth.gain.setTargetAtTime(0, when, fade * 0.3);
    over.connect(depth).connect(carrier.frequency);
    carrier.connect(ring).connect(gate);
    this.run(carrier, when, end);
    this.run(over, when, end);
  }

  keys(note) { this.struck(note, { ratio: 1, bite: 1.1, fade: 1.1, gain: 0.55 }); }
  bell(note) { this.struck(note, { ratio: 3, bite: 0.9, fade: 0.5, gain: 0.6 }); }

  /** Switched off: a quick fade, and nothing of it is left to run. */
  stop() {
    const now = this.ctx.currentTime;
    this.bus.gain.setTargetAtTime(0, now, 0.015);
    for (const source of this.live) source.stop(now + 0.1);
    setTimeout(() => this.bus.disconnect(), 200);
  }
}

/** Finished notes, kept for the next time they are played. */
class Shelf {
  constructor(ctx) { this.ctx = ctx; this.kept = new Map(); }

  keep(key, make) {
    if (!this.kept.has(key)) this.kept.set(key, make());
    return this.kept.get(key);
  }

  buffer(samples, rate) {
    const buffer = this.ctx.createBuffer(1, samples.length, rate);
    buffer.copyToChannel(samples, 0);
    return buffer;
  }

  string(voice, midi, tone, ring) {
    return this.keep(`${voice}${midi}`, () => {
      const { samples, hz } = pluck(this.ctx.sampleRate, pitch(midi), Math.min(2.6, ring), tone, ring, dice(midi * 31 + voice.length));
      return { buffer: this.buffer(samples, this.ctx.sampleRate), hz };
    });
  }

  drum(name) { return this.keep(name, () => this.buffer(drum(RATE, name, dice(name.length * 97)), RATE)); }
}

/** So that no station is louder than another. */
const LEVELS = { 'delta-blues': 0.55, 'southern-rock': 0.42, 'nashville-country': 0.52, 'atlanta-hits': 0.38 };

export class Radio {
  constructor(ctx, out, seed = Math.floor(Math.random() * 1e6)) {
    Object.assign(this, { ctx, seed, station: OFF, band: null, air: null });
    this.shelf = new Shelf(ctx);
    // A car's speakers: little at the very bottom and top, and an even level
    this.input = new GainNode(ctx, { gain: 1 });
    this.volume = new GainNode(ctx, { gain: 0 });
    this.input.connect(new BiquadFilterNode(ctx, { type: 'highpass', frequency: 48 }))
      .connect(new BiquadFilterNode(ctx, { type: 'lowpass', frequency: 9000 }))
      .connect(new DynamicsCompressorNode(ctx, { threshold: -20, knee: 12, ratio: 4, attack: 0.008, release: 0.2 }))
      .connect(this.volume).connect(out);
  }

  /** A station's slug, or 'off'. */
  tune(slug) {
    if (slug === this.station) return;
    this.station = slug;
    this.band?.stop();
    this.band = this.air = null;
    if (slug === OFF) return;
    this.band = new Band(this.ctx, this.input, this.shelf);
    this.air = new Broadcast(slug, this.seed++);
  }

  /** Every frame. on: the drive is going on; otherwise the music waits. */
  update(on) {
    const now = this.ctx.currentTime;
    this.volume.gain.setTargetAtTime(on && this.air ? LEVELS[this.station] : 0, now, 0.05);
    if (on && this.air) for (const note of this.air.due(now, now + AHEAD)) this.band.play(note);
  }
}
