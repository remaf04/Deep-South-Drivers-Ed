// Procedural sound: turn-signal relay, engine, tires, wind and weather, deduction chime, coaching cue, railroad bell, radio.
import { mix, nightCrickets, roofRain } from './ambience.js';
import { Radio } from './radio.js';
import { OFF } from './songs.js';

export class Sound {
  constructor() {
    this.ctx = null;
    this.muted = false;
    this.volume = 1; // from the settings
    this.ducked = false; // the examiner is speaking
    this.station = OFF;
  }

  /** Must be called from a user gesture; safe to call repeatedly. */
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

    // Engine: two detuned oscillators through a throttle-controlled low-pass
    this.engineGain = new GainNode(ctx, { gain: 0 });
    this.engineFilter = new BiquadFilterNode(ctx, { type: 'lowpass', frequency: 300 });
    this.engineFilter.connect(this.engineGain).connect(this.master);
    this.engine = [['sawtooth', 1], ['triangle', 0.5]].map(([type, ratio]) => {
      const osc = new OscillatorNode(ctx, { type, frequency: 40 * ratio });
      osc.connect(this.engineFilter);
      osc.start();
      return { osc, ratio };
    });

    // Tires on asphalt, the wind, rain on the road and on the roof, and crickets: mix() sets them every frame
    const round = (buffer, filter, playbackRate = 1) => {
      const source = new AudioBufferSourceNode(ctx, { buffer, loop: true, playbackRate });
      const tone = new BiquadFilterNode(ctx, filter);
      const gain = new GainNode(ctx, { gain: 0 });
      source.connect(tone).connect(gain).connect(this.master);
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
    this.rain = round(this.noise, { type: 'highpass', frequency: 1400 }, 0.8);
    this.drops = round(record(roofRain(rate)), { type: 'lowpass', frequency: 2600 });
    this.crickets = round(record(...nightCrickets(rate)), { type: 'highpass', frequency: 2500 });

    // A passing train
    const roll = new AudioBufferSourceNode(ctx, { buffer: this.noise, loop: true, playbackRate: 0.35 });
    this.trainGain = new GainNode(ctx, { gain: 0 });
    roll.connect(new BiquadFilterNode(ctx, { type: 'lowpass', frequency: 260 })).connect(this.trainGain).connect(this.master);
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
      osc.connect(gain).connect(this.master);
      osc.start(t);
      osc.stop(t + 0.32);
    }
  }

  get level() { return this.muted ? 0 : 0.8 * this.volume * (this.ducked ? 0.35 : 1); }

  setMuted(muted) { this.muted = muted; this.fade(0.02); }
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

  /** The horn: two notes a third apart. */
  horn() {
    if (!this.ctx) return;
    const { ctx } = this;
    const t = ctx.currentTime;
    const gain = new GainNode(ctx, { gain: 0 });
    gain.gain.setValueAtTime(0, t);
    gain.gain.linearRampToValueAtTime(0.16, t + 0.02);
    gain.gain.setValueAtTime(0.16, t + 0.4);
    gain.gain.linearRampToValueAtTime(0, t + 0.48);
    gain.connect(this.master);
    const tone = new BiquadFilterNode(ctx, { type: 'lowpass', frequency: 1900 });
    tone.connect(gain);
    for (const frequency of [415, 523]) {
      const osc = new OscillatorNode(ctx, { type: 'sawtooth', frequency });
      osc.connect(tone);
      osc.start(t);
      osc.stop(t + 0.5);
    }
  }

  crash() {
    if (!this.ctx) return;
    const { ctx } = this;
    const t = ctx.currentTime;
    for (const [frequency, level, length] of [[140, 1.4, 0.5], [2400, 0.5, 0.25]]) {
      const hit = new AudioBufferSourceNode(ctx, { buffer: this.noise });
      const gain = new GainNode(ctx, { gain: 0 });
      gain.gain.setValueAtTime(level, t);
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

  /** crossing: { bell, rumble }, 0..1 by distance from the railroad crossing and the train. */
  update(speed, throttle, running, rain = 0, { bell = 0, rumble = 0 } = {}, night = false) {
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    const v = Math.abs(speed);
    // Five-speed automatic: rpm climbs through each gear, then drops
    const tops = [7, 12, 18, 26, 60];
    const gear = tops.findIndex((top) => v < top);
    const low = gear > 0 ? tops[gear - 1] * 0.62 : 0;
    const rev = Math.min(1, (v - low) / (tops[gear] - low));
    const frequency = 38 + rev * 62 + throttle * 8;
    for (const { osc, ratio } of this.engine) osc.frequency.setTargetAtTime(frequency * ratio, t, 0.08);
    this.engineFilter.frequency.setTargetAtTime(180 + throttle * 500 + rev * 200, t, 0.08);
    this.engineGain.gain.setTargetAtTime(running ? 0.05 + throttle * 0.07 : 0, t, 0.1);
    if (running && bell > 0.01 && t >= this.nextStrike) {
      this.nextStrike = t + 0.34;
      this.strike(bell);
    }
    this.trainGain.gain.setTargetAtTime(running ? rumble * 1.2 : 0, t, 0.15);
    const now = mix({ speed, rain, night, running });
    for (const name of ['hum', 'wind', 'rain', 'drops']) this[name].gain.gain.setTargetAtTime(now[name], t, running ? 0.15 : 0.05);
    this.crickets.gain.gain.setTargetAtTime(now.crickets, t, now.crickets ? 0.9 : 0.12); // they start up again slowly
    this.hum.tone.frequency.setTargetAtTime(now.humHz, t, 0.1);
    this.hum.source.playbackRate.setTargetAtTime(now.humRate, t, 0.1);
    this.wind.tone.frequency.setTargetAtTime(now.windHz, t, 0.1);
    this.gust.gain.setTargetAtTime(now.wind * 0.3, t, 0.15);
    this.radio.update(running);
  }
}
