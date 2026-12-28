// What the student's vehicle sounds like: engine, turbo and horn. The numbers are the audio block of vehicles.config.js.
// Three loops go round all the time, idle, pulling and coasting, each played faster or slower to match the engine and
// louder or softer against the others, so nothing ever starts over at a shift. A loop is a real recording if there is
// one (see recordings.js), or else made by loops.js and sent through the muffler here.
import { Drivetrain } from './drivetrain.js';
import { engineLoops, gainOf, heard, RATE, seamless } from './loops.js';

const clamp = (v, lo = 0, hi = 1) => Math.min(hi, Math.max(lo, v));
const smooth = (v, a, b) => { const x = clamp((v - a) / (b - a)); return x * x * (3 - 2 * x); };

/** Move a value there without a click; asked every frame, so what hardly changes is left alone. */
export function glide(param, value, now, time) {
  if (param.goal !== undefined && Math.abs(value - param.goal) <= Math.abs(param.goal) * 0.004 + 1e-6) return;
  param.goal = value;
  param.setTargetAtTime(value, now, time);
}

/** How loud each loop is, by engine speed and gas: powers that add up to 1, so that crossfades do not dip. Pure. */
export function blend(rpm, load, idle) {
  const driving = smooth(rpm, idle * 1.12, idle * 2);
  const pulling = smooth(load, 0.02, 0.45);
  return { idle: Math.sqrt(1 - driving), accel: Math.sqrt(driving * pulling), coast: Math.sqrt(driving * (1 - pulling)) };
}

/** The engine as a whole: pulling is louder than rolling along, and so are high revs. Pure. */
export const strength = (rev, load) => 0.2 + 0.2 * load + 0.15 * rev * (0.4 + 0.6 * load);

const made = new Map(); // the game's own loops, kept: traffic has the same engines
export function madeLoops(ctx, audio) {
  const key = JSON.stringify([audio.cylinders, audio.layout, audio.idle, audio.uneven, audio.rough, audio.rasp, audio.clatter]);
  if (!made.has(key)) {
    made.set(key, Object.fromEntries(Object.entries(engineLoops(audio)).map(([name, { rpm, samples }]) => {
      const buffer = new AudioBuffer({ length: samples.length, numberOfChannels: 1, sampleRate: RATE });
      buffer.copyToChannel(samples, 0);
      return [name, { rpm, buffer }];
    })));
  }
  return made.get(key);
}

/** One engine, from its loops to its own volume. */
class Engine {
  constructor(ctx, out, vehicle, noise) {
    const { audio } = vehicle;
    this.ctx = ctx;
    this.audio = audio;
    this.train = new Drivetrain(audio, vehicle.wheelRadius);
    this.out = new GainNode(ctx, { gain: 0 });
    this.out.connect(out);
    // The exhaust: a boom of its own, and a muffler that lets more through the harder the engine works
    this.boom = new BiquadFilterNode(ctx, { type: 'peaking', frequency: audio.boom, Q: 1.1, gain: audio.boomGain });
    this.muffler = new BiquadFilterNode(ctx, { type: 'lowpass', frequency: audio.muffler, Q: 0.5 });
    this.boom.connect(this.muffler).connect(this.out);
    this.loops = {};
    for (const [name, loop] of Object.entries(madeLoops(ctx, audio))) this.play(name, loop, this.boom);
    if (audio.turbo) {
      this.spool = 0;
      this.whistle = new BiquadFilterNode(ctx, { type: 'bandpass', frequency: 2000, Q: 9 });
      this.air = new GainNode(ctx, { gain: 0 });
      this.rush = new AudioBufferSourceNode(ctx, { buffer: noise, loop: true });
      this.rush.connect(this.whistle).connect(this.air).connect(this.out);
      this.rush.start();
    }
  }

  /** Start a loop; one of that name that already goes round gives way to it over 0.3 s. */
  play(name, { rpm, buffer, gain = 1 }, into) {
    const { ctx } = this;
    const now = ctx.currentTime;
    const old = this.loops[name];
    if (old) { old.gain.gain.setTargetAtTime(0, now, 0.1); old.source.stop(now + 0.8); }
    const source = new AudioBufferSourceNode(ctx, { buffer, loop: true });
    const volume = new GainNode(ctx, { gain: 0 });
    source.connect(volume).connect(into);
    source.start(now, Math.random() * buffer.duration);
    this.loops[name] = { source, gain: volume, rpm, level: gain };
  }

  /** Real recordings, decoded: they come with the exhaust in them, so the muffler here is not for them. */
  record({ idle, accel, engine_mid: mid }) {
    const { ctx, audio: { recorded } } = this;
    const loop = (clip, name) => {
      const channels = Array.from({ length: clip.numberOfChannels }, (_, i) => clip.getChannelData(i));
      const round = seamless(channels, clip.sampleRate);
      const buffer = new AudioBuffer({ length: round.channels[0].length, numberOfChannels: channels.length, sampleRate: clip.sampleRate });
      round.channels.forEach((samples, i) => buffer.copyToChannel(samples, i));
      return { buffer, rpm: recorded[name], gain: round.gain };
    };
    if (idle) this.play('idle', loop(idle, 'idle'), this.out);
    if (!accel && !mid) return;
    const pulling = accel ? loop(accel, 'accel') : loop(mid, 'engine_mid');
    this.play('accel', pulling, this.out);
    // Off the gas: the other recording if there are two, or else the same one, softer and duller
    if (accel && mid) { this.play('coast', loop(mid, 'engine_mid'), this.out); return; }
    const dull = new BiquadFilterNode(ctx, { type: 'lowpass', frequency: 900 });
    dull.connect(this.out);
    this.play('coast', { ...pulling, gain: pulling.gain * 0.7 }, dull);
  }

  update(dt, state, running) {
    const { audio, train } = this;
    const now = this.ctx.currentTime;
    if (running) train.step(dt, state);
    const { rpm, rev, load } = train;
    const mix = blend(rpm, load, audio.idle);
    for (const [name, loop] of Object.entries(this.loops)) {
      glide(loop.source.playbackRate, clamp(rpm / loop.rpm, 0.25, 4), now, 0.035);
      glide(loop.gain.gain, mix[name] * loop.level, now, 0.05);
    }
    glide(this.muffler.frequency, audio.muffler * (1 + 1.5 * load + 1.1 * rev), now, 0.06);
    glide(this.out.gain, running ? audio.level * strength(rev, load) : 0, now, running ? 0.06 : 0.1);
    if (!audio.turbo) return;
    this.spool += (load * (0.25 + 0.75 * rev) - this.spool) * (1 - Math.exp(-dt / 0.35)); // it takes a moment to spin up
    glide(this.whistle.frequency, 1700 + 3600 * this.spool, now, 0.08);
    glide(this.air.gain, audio.turbo * this.spool ** 1.5, now, 0.08);
  }

  stop() {
    const { ctx } = this;
    const now = ctx.currentTime;
    this.out.gain.setTargetAtTime(0, now, 0.05);
    for (const { source } of Object.values(this.loops)) source.stop(now + 0.4);
    this.rush?.stop(now + 0.4);
    setTimeout(() => this.out.disconnect(), 700);
  }
}

export class VehicleAudio {
  /** recordings: see recordings.js; noise: an AudioBuffer of hiss, for the turbo. */
  constructor(ctx, out, recordings, noise) {
    Object.assign(this, { ctx, out, recordings, noise, engine: null, vehicle: null, klaxon: null, blowing: null });
  }

  /** The student takes this vehicle. It can be heard at once; its recordings take over when they have arrived. */
  async use(vehicle) {
    if (this.vehicle?.slug === vehicle.slug) return;
    this.vehicle = vehicle;
    this.klaxon = null;
    this.engine?.stop();
    const engine = this.engine = new Engine(this.ctx, this.out, vehicle, this.noise);
    const files = await this.recordings.of(vehicle.slug);
    const clips = {};
    await Promise.all(Object.entries(files).map(async ([name, bytes]) => {
      try { clips[name] = await this.ctx.decodeAudioData(bytes.slice(0)); } catch { console.warn(`audio/${vehicle.slug}/${name}.mp3 can't be played; the game's own sound stands in`); }
    }));
    if (this.engine !== engine) return; // already another one
    engine.record(clips);
    this.klaxon = clips.horn ?? null;
  }

  /** state: { speed, throttle, reversing }. */
  update(dt, state, running) { this.engine?.update(dt, state, running); }

  /** One press of the horn: the recording, or the two notes of vehicles.config.js. */
  horn() {
    const { ctx, klaxon } = this;
    if (!this.vehicle) return;
    const t = ctx.currentTime;
    if (this.blowing && t < this.blowing.until) this.blowing.gain.gain.setTargetAtTime(0, t, 0.01); // pressed again: from the start
    const gain = new GainNode(ctx, { gain: 0 });
    gain.connect(this.out);
    if (klaxon) {
      const channels = Array.from({ length: klaxon.numberOfChannels }, (_, i) => klaxon.getChannelData(i));
      const [from, to] = heard(channels);
      const length = Math.min(2.5, (to - from) / klaxon.sampleRate);
      const loud = 1.3 * gainOf(channels);
      gain.gain.setValueAtTime(loud, t);
      gain.gain.setValueAtTime(loud, t + Math.max(0, length - 0.05));
      gain.gain.linearRampToValueAtTime(0, t + length);
      const source = new AudioBufferSourceNode(ctx, { buffer: klaxon });
      source.connect(gain);
      source.start(t, from / klaxon.sampleRate, length);
      this.blowing = { gain, until: t + length };
      return;
    }
    // Two steel discs, each with a note, its overtones, and a bright edge
    const { horn } = this.vehicle.audio;
    const big = horn[0] < 380;
    const length = big ? 0.6 : 0.48;
    gain.gain.setValueAtTime(0, t);
    gain.gain.linearRampToValueAtTime(big ? 0.21 : 0.17, t + 0.025);
    gain.gain.setValueAtTime(big ? 0.21 : 0.17, t + length - 0.08);
    gain.gain.linearRampToValueAtTime(0, t + length);
    const edge = new BiquadFilterNode(ctx, { type: 'peaking', frequency: big ? 1500 : 2300, Q: 0.9, gain: 7 });
    edge.connect(new BiquadFilterNode(ctx, { type: 'lowpass', frequency: big ? 2600 : 3800 })).connect(gain);
    for (const frequency of horn) for (const detune of [-3, 4]) {
      const note = new OscillatorNode(ctx, { type: 'sawtooth', frequency, detune });
      note.connect(new GainNode(ctx, { gain: 0.5 })).connect(edge);
      note.start(t);
      note.stop(t + length + 0.02);
    }
    this.blowing = { gain, until: t + length };
  }
}
