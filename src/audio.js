// Procedural sound: turn-signal relay, engine and road noise, deduction chime, coaching cue, railroad bell.
export class Sound {
  constructor() {
    this.ctx = null;
    this.muted = false;
    this.volume = 1; // from the settings
    this.ducked = false; // the examiner is speaking
  }

  /** Must be called from a user gesture; safe to call repeatedly. */
  start() {
    if (this.ctx) {
      if (this.ctx.state === 'suspended') this.ctx.resume();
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

    // Tires and wind
    const loop = new AudioBufferSourceNode(ctx, { buffer: this.noise, loop: true });
    this.roadGain = new GainNode(ctx, { gain: 0 });
    loop.connect(new BiquadFilterNode(ctx, { type: 'bandpass', frequency: 420, Q: 0.5 }))
      .connect(this.roadGain).connect(this.master);
    loop.start();

    // Rain on the roof
    const patter = new AudioBufferSourceNode(ctx, { buffer: this.noise, loop: true, playbackRate: 0.8 });
    this.rainGain = new GainNode(ctx, { gain: 0 });
    patter.connect(new BiquadFilterNode(ctx, { type: 'highpass', frequency: 1400 })).connect(this.rainGain).connect(this.master);
    patter.start();

    // A passing train
    const roll = new AudioBufferSourceNode(ctx, { buffer: this.noise, loop: true, playbackRate: 0.35 });
    this.trainGain = new GainNode(ctx, { gain: 0 });
    roll.connect(new BiquadFilterNode(ctx, { type: 'lowpass', frequency: 260 })).connect(this.trainGain).connect(this.master);
    roll.start();
    this.nextStrike = 0;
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
  update(speed, throttle, running, rain = 0, { bell = 0, rumble = 0 } = {}) {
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
    this.rainGain.gain.setTargetAtTime(running ? rain * 0.09 : 0, t, 0.2);
    this.roadGain.gain.setTargetAtTime(running ? Math.min(0.16, v * v * 0.0003) : 0, t, 0.1);
  }
}
