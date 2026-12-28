// All sound of the game: turn-signal relay, tires, wind and weather, deduction chime, coaching cue, railroad bell, radio, and
// the vehicles, which src/audio looks after.
import { mix, nightCrickets, roofRain, rattle } from './ambience.js';
import { Passing, RIG } from './audio/passing.js';
import { Recordings } from './audio/recordings.js';
import { glide, VehicleAudio } from './audio/vehicleAudio.js';
import { DEFAULT, vehicleOf } from './garage.js';
import { Radio } from './radio.js';
import { OFF } from './songs.js';
import { CHIME } from './trains.js';

const OPEN = 18000; // Hz: nothing in between
const INSIDE = 0.82; // of the loudness outside
/** What the button and the M key go through. */
export const STEPS = [{ name: 'full', share: 1 }, { name: 'quiet', share: 0.35 }, { name: 'off', share: 0 }];

/** What another car on the road has under its hood. */
function engineIn(car) {
  if (car.kind === 'truck') return { audio: RIG, wheelRadius: 0.5 };
  return vehicleOf(car.kind) ?? vehicleOf(DEFAULT);
}

export class Sound {
  /** recordings: which real ones there are, see recordings.js; voices: how many other cars are heard at once. */
  constructor({ recordings = {}, voices = 3 } = {}) {
    this.ctx = null;
    this.recordings = new Recordings(recordings);
    this.voices = voices;
    this.driven = null;
    this.step = STEPS[0];
    this.volume = 1; // from the settings
    this.ducked = false; // the examiner is speaking
    this.station = OFF;
  }

  /** The student's vehicle. Its recordings are fetched right away, before there may be any sound; no others are. */
  drive(vehicle) {
    if (this.driven?.slug === vehicle.slug) return;
    this.driven = vehicle;
    this.recordings.of(vehicle.slug);
    this.vehicle?.use(this.driven);
  }

  /** Must be called from a tap or a key press, or browsers keep it silent; safe to call repeatedly. */
  start() {
    if (this.ctx) {
      this.wake();
      return;
    }
    const ctx = this.ctx = new AudioContext();
    this.master = new GainNode(ctx, { gain: this.level });
    this.master.connect(ctx.destination);

    this.noise = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
    const data = this.noise.getChannelData(0);
    for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;

    // What is outside the car goes through this, which closes around the driver in the view from the seat
    this.outside = new BiquadFilterNode(ctx, { type: 'lowpass', frequency: OPEN, Q: 0.4 });
    this.shell = new GainNode(ctx, { gain: 1 });
    this.outside.connect(this.shell).connect(this.master);
    this.vehicle = new VehicleAudio(ctx, this.outside, this.recordings, this.noise);
    if (this.driven) this.vehicle.use(this.driven);
    this.passing = new Passing(ctx, this.outside, this.noise, engineIn, this.voices);

    // Tires on asphalt, the wind, rain on the road and on the roof, and crickets: mix() sets them every frame
    const round = (buffer, filter, playbackRate = 1, into = this.outside) => {
      const source = new AudioBufferSourceNode(ctx, { buffer, loop: true, playbackRate });
      const tone = new BiquadFilterNode(ctx, filter);
      const gain = new GainNode(ctx, { gain: 0 });
      source.connect(tone).connect(gain).connect(into);
      source.start();
      return { source, tone, gain };
    };
    const rate = 24000; // plenty for rain and crickets
    const record = (...channels) => {
      const buffer = ctx.createBuffer(channels.length, channels[0].length, rate);
      channels.forEach((samples, i) => buffer.copyToChannel(samples, i));
      return buffer;
    };
    this.hum = round(this.noise, { type: 'bandpass', frequency: 200, Q: 0.9 });
    this.wind = round(this.noise, { type: 'bandpass', frequency: 800, Q: 0.4 }, 0.83);
    // Gusts, so that the rush is never quite steady
    const gust = new OscillatorNode(ctx, { frequency: 0.23 });
    this.gust = new GainNode(ctx, { gain: 0 });
    gust.connect(this.gust).connect(this.wind.gain.gain);
    gust.start();
    this.rain = round(this.noise, { type: 'highpass', frequency: 1400 }, 0.8, this.master);
    this.drops = round(record(roofRain(rate)), { type: 'lowpass', frequency: 2600 }, 1, this.master); // on the roof: loudest inside
    this.crickets = round(record(...nightCrickets(rate)), { type: 'highpass', frequency: 2500 });

    // The strips milled into the shoulder: heard through the car's own frame, so just as loud inside
    this.strip = new OscillatorNode(ctx, { type: 'sawtooth', frequency: 60 });
    this.stripGain = new GainNode(ctx, { gain: 0 });
    this.strip.connect(new BiquadFilterNode(ctx, { type: 'lowpass', frequency: 420, Q: 1.4 })).connect(this.stripGain).connect(this.master);
    this.strip.start();

    // A passing train
    const roll = new AudioBufferSourceNode(ctx, { buffer: this.noise, loop: true, playbackRate: 0.35 });
    this.trainGain = new GainNode(ctx, { gain: 0 });
    roll.connect(new BiquadFilterNode(ctx, { type: 'lowpass', frequency: 260 })).connect(this.trainGain).connect(this.outside);
    roll.start();
    this.nextStrike = 0;

    this.radio = new Radio(ctx, this.master);
    this.radio.tune(this.station);
  }

  /** Sound again after the page was hidden; phones may want a tap first. */
  wake() { if (this.ctx && this.ctx.state !== 'running') this.ctx.resume().catch(() => {}); }
  sleep() { this.ctx?.suspend(); }

  /** A radio station's slug, or 'off'. Between two of them there is a moment of static. */
  tune(slug) {
    if (slug === this.station) return;
    this.station = slug;
    if (!this.radio) return;
    this.radio.tune(slug);
    if (slug === OFF) return;
    const { ctx } = this;
    const t = ctx.currentTime;
    const hiss = new AudioBufferSourceNode(ctx, { buffer: this.noise });
    const gain = new GainNode(ctx, { gain: 0.06 });
    gain.gain.setValueAtTime(0.06, t);
    gain.gain.linearRampToValueAtTime(0, t + 0.22);
    hiss.connect(new BiquadFilterNode(ctx, { type: 'bandpass', frequency: 1800, Q: 0.6 })).connect(gain).connect(this.master);
    hiss.start(t, Math.random() * 0.7, 0.24);
  }

  /** One stroke of the crossing bell: a few uneven partials that ring down. */
  strike(level) {
    const { ctx } = this;
    const t = ctx.currentTime;
    for (const [frequency, share] of [[1180, 0.5], [1890, 0.35], [2960, 0.2]]) {
      const osc = new OscillatorNode(ctx, { type: 'sine', frequency });
      const gain = new GainNode(ctx, { gain: 0 });
      gain.gain.setValueAtTime(Math.max(0.001, level * share * 0.5), t);
      gain.gain.exponentialRampToValueAtTime(0.0005, t + 0.3);
      osc.connect(gain).connect(this.outside);
      osc.start(t);
      osc.stop(t + 0.32);
    }
  }

  /** The train's air horn: five chimes at once, held for as long as level is above 0. pitch: 1 as it is on the engine. */
  blow(level, pitch) {
    const { ctx } = this;
    const t = ctx.currentTime;
    if (level > 0.004 && !this.air) {
      const gain = new GainNode(ctx, { gain: 0 });
      const tone = new BiquadFilterNode(ctx, { type: 'lowpass', frequency: 1500, Q: 0.7 });
      const bells = CHIME.map((hz, i) => {
        const osc = new OscillatorNode(ctx, { type: 'sawtooth', frequency: hz, detune: [-5, 4, -2, 6, 0][i] });
        const share = new GainNode(ctx, { gain: [0.24, 0.2, 0.2, 0.17, 0.12][i] });
        osc.connect(share).connect(tone);
        osc.start(t + i * 0.012); // the air reaches them one after another
        return osc;
      });
      const breath = new AudioBufferSourceNode(ctx, { buffer: this.noise, loop: true });
      const hiss = new GainNode(ctx, { gain: 0.05 });
      breath.connect(new BiquadFilterNode(ctx, { type: 'bandpass', frequency: 900, Q: 0.6 })).connect(hiss).connect(tone);
      breath.start(t);
      tone.connect(gain).connect(this.outside);
      this.air = { gain, bells, sources: [...bells, breath] };
    }
    if (!this.air) return;
    const { gain, bells, sources } = this.air;
    if (level > 0.004) {
      glide(gain.gain, level * 0.5, t, 0.07);
      bells.forEach((osc, i) => glide(osc.frequency, CHIME[i] * pitch, t, 0.05));
      return;
    }
    glide(gain.gain, 0, t, 0.09); // and it dies away between the trees
    for (const source of sources) source.stop(t + 0.7);
    this.air = null;
  }

  get level() { return 0.8 * this.volume * this.step.share * (this.ducked ? 0.35 : 1); }
  get muted() { return this.step.share === 0; }

  /** Full, quiet, off, and full again. */
  next() {
    this.step = STEPS[(STEPS.indexOf(this.step) + 1) % STEPS.length];
    this.fade(0.02);
    return this.step;
  }

  setVolume(volume) { this.volume = volume; this.fade(0.02); }
  duck(on) { this.ducked = on; this.fade(on ? 0.06 : 0.25); }
  fade(time) { this.master?.gain.setTargetAtTime(this.level, this.ctx.currentTime, time); }

  /** Thunder, 0..1 loud: a crack if it is near, then a long roll. */
  thunder(level) {
    if (!this.ctx) return;
    const { ctx } = this;
    const t = ctx.currentTime;
    const part = (hz, gain, rise, fade, rate) => {
      const roll = new AudioBufferSourceNode(ctx, { buffer: this.noise, loop: true, playbackRate: rate });
      const swell = new GainNode(ctx, { gain: 0 });
      swell.gain.setValueAtTime(0, t);
      swell.gain.linearRampToValueAtTime(gain, t + rise);
      for (let k = 1; k < 5; k++) swell.gain.linearRampToValueAtTime(gain * (1 - k / 5) * (0.55 + 0.45 * Math.random()), t + rise + (fade * k) / 5);
      swell.gain.linearRampToValueAtTime(0, t + rise + fade);
      roll.connect(new BiquadFilterNode(ctx, { type: 'lowpass', frequency: hz })).connect(swell).connect(this.master);
      roll.start(t, Math.random() * 0.8);
      roll.stop(t + rise + fade);
    };
    part(110, 0.9 * level, 0.15, 4.5, 0.4);
    if (level > 0.6) part(900, 0.16 * level, 0.02, 0.7, 0.9);
  }

  /** Relay click: a sharp noise burst; the "tock" is lower and softer. */
  relay(tick) {
    if (!this.ctx) return;
    const { ctx } = this;
    const t = ctx.currentTime;
    const click = new AudioBufferSourceNode(ctx, { buffer: this.noise });
    const gain = new GainNode(ctx, { gain: 0 });
    gain.gain.setValueAtTime(tick ? 0.9 : 0.6, t);
    gain.gain.exponentialRampToValueAtTime(0.001, t + 0.03);
    click.connect(new BiquadFilterNode(ctx, { type: 'bandpass', frequency: tick ? 2600 : 1700, Q: 3 }))
      .connect(gain).connect(this.master);
    click.start(t, Math.random() * 0.9, 0.04);
  }

  /** The horn of the student's vehicle. */
  horn() { this.vehicle?.horn(); }

  /** hard: 1 for a crash, less for a bump. */
  crash(hard = 1) {
    if (!this.ctx) return;
    const { ctx } = this;
    const t = ctx.currentTime;
    for (const [frequency, level, length] of [[140, 1.4, 0.5], [2400, 0.5, 0.25]]) {
      const hit = new AudioBufferSourceNode(ctx, { buffer: this.noise });
      const gain = new GainNode(ctx, { gain: 0 });
      gain.gain.setValueAtTime(level * hard, t);
      gain.gain.exponentialRampToValueAtTime(0.001, t + length);
      hit.connect(new BiquadFilterNode(ctx, { type: 'lowpass', frequency })).connect(gain).connect(this.master);
      hit.start(t, 0, length);
    }
  }

  chime() {
    if (!this.ctx) return;
    const { ctx } = this;
    [440, 330].forEach((frequency, i) => {
      const t = ctx.currentTime + i * 0.14;
      const osc = new OscillatorNode(ctx, { type: 'sine', frequency });
      const gain = new GainNode(ctx, { gain: 0 });
      gain.gain.setValueAtTime(0, t);
      gain.gain.linearRampToValueAtTime(0.22, t + 0.01);
      gain.gain.exponentialRampToValueAtTime(0.001, t + 0.35);
      osc.connect(gain).connect(this.master);
      osc.start(t);
      osc.stop(t + 0.4);
    });
  }

  /** A coaching tip: two soft rising notes, unlike the falling chime of a deduction. */
  nudge() {
    if (!this.ctx) return;
    const { ctx } = this;
    [587, 784].forEach((frequency, i) => {
      const t = ctx.currentTime + i * 0.1;
      const osc = new OscillatorNode(ctx, { type: 'triangle', frequency });
      const gain = new GainNode(ctx, { gain: 0 });
      gain.gain.setValueAtTime(0, t);
      gain.gain.linearRampToValueAtTime(0.1, t + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.001, t + 0.28);
      osc.connect(gain).connect(this.master);
      osc.start(t);
      osc.stop(t + 0.3);
    });
  }

  /**
   * Every frame. dt: s; car: { speed, throttle, reversing }; inside: the view from the seat; crossing: { bell, rumble, horn, pitch },
   * from Hazards.noise(); strip: 0..1, tires on the strips in the shoulder; traffic: { cars, ear, toEar }, see passing.js.
   */
  update({ dt, car, running, inside = false, rain = 0, strip = 0, crossing: { bell = 0, rumble = 0, horn = 0, pitch = 1 } = {}, night = false, traffic = null }) {
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    const { speed } = car;
    this.vehicle.update(dt, car, running);
    this.passing.update(dt, traffic?.cars ?? [], traffic?.ear ?? { x: 0, z: 0 }, traffic?.toEar, running && !!traffic);
    glide(this.outside.frequency, inside ? this.driven?.audio.cabin ?? 1000 : OPEN, t, 0.09);
    glide(this.shell.gain, inside ? INSIDE : 1, t, 0.09);
    if (running && bell > 0.01 && t >= this.nextStrike) {
      this.nextStrike = t + 0.34;
      this.strike(bell);
    }
    this.blow(running ? horn : 0, pitch);
    const buzz = rattle(running ? strip : 0, speed);
    glide(this.stripGain.gain, buzz.level, t, 0.03);
    glide(this.strip.frequency, buzz.hz, t, 0.05);
    glide(this.trainGain.gain, running ? rumble * 1.2 : 0, t, 0.15);
    const now = mix({ speed, rain, night, running });
    for (const name of ['hum', 'wind', 'rain', 'drops']) glide(this[name].gain.gain, now[name], t, running ? 0.15 : 0.05);
    glide(this.crickets.gain.gain, now.crickets, t, now.crickets ? 0.9 : 0.12); // they start up again slowly
    glide(this.hum.tone.frequency, now.humHz, t, 0.1);
    glide(this.hum.source.playbackRate, now.humRate, t, 0.1);
    glide(this.wind.tone.frequency, now.windHz, t, 0.1);
    glide(this.gust.gain, now.wind * 0.3, t, 0.15);
    this.radio.update(running);
  }
}
