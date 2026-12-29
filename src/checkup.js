// The performance check: draws the same view over and over, as fast as the device can, and leaves out one thing after the
// other. What a picture costs less without it is what it costs. No drawing here.

export const SLOT = 2600; // ms for each round
const SETTLE = 400; // ms at its start that do not count: a new picture size, memory that comes and goes
const BATCH = 60; // ms that the pictures drawn in one go should take, so that a clock with coarse ticks will do
const SURE = 0.4; // ms a picture: less than this says nothing

/** All on, then two things left out one after the other, all on again, and so on: a phone that warms up slows all of them alike. */
export function roundsOf(parts) {
  const rounds = [null];
  parts.forEach((part, i) => { rounds.push(part); if (i % 2 || i === parts.length - 1) rounds.push(null); });
  return rounds;
}

const middle = (list) => { const s = [...list].sort((a, b) => a - b); const h = s.length >> 1; return s.length % 2 ? s[h] : (s[h - 1] + s[h]) / 2; };

/** rounds: [{ part, ms, own }], ms a picture and how much of it the program itself needed. */
export function resultOf(rounds) {
  const all = rounds.filter((r) => !r.part);
  const ms = middle(all.map((r) => r.ms));
  const spread = Math.max(...all.map((r) => r.ms)) - Math.min(...all.map((r) => r.ms));
  const parts = rounds.flatMap((r, i) => {
    if (!r.part) return [];
    // Against the full pictures just before and just after it
    const before = rounds.slice(0, i).findLast((o) => !o.part), after = rounds.slice(i + 1).find((o) => !o.part) ?? before;
    const saves = (before.ms + after.ms) / 2 - r.ms;
    const sure = saves > Math.max(SURE, Math.abs(before.ms - after.ms) / 2);
    return [{ id: r.part.id, name: r.part.name, saves: sure ? saves : 0, share: sure ? saves / ms : 0 }];
  });
  return { ms, own: middle(all.map((r) => r.own)), fps: 1000 / ms, steady: spread < ms * 0.25, parts: parts.sort((a, b) => b.saves - a.saves) };
}

const tenth = (ms) => `${ms.toFixed(1)} ms`;
/** The result in plain words: { title, text, rows: [[name, what, share]], note }. */
export function wordsOf({ ms, own, fps, steady, parts }) {
  const spare = 1000 / 60 - ms;
  return {
    title: `${tenth(ms)} a picture`,
    text: spare > 0
      ? `That is enough for 60 a second here, with ${tenth(spare)} to spare.`
      : `60 a second leave 16.7 ms for each, so about ${Math.floor(fps)} a second is the most here.`,
    rows: [
      ...parts.map((p) => [p.name, p.saves ? tenth(p.saves) : 'hardly anything', p.share]),
      ['Working out what to draw', tenth(own), Math.min(1, own / ms)],
    ],
    note: steady ? 'Each line is how much time a picture would save without it; the last is the program itself.' : 'The device was busy with something else, so take these as rough. Try again in a minute.',
  };
}

export class Checkup {
  /** parts: [{ id, name, on(), off() }]; draw(): one picture; sync(): waits until the graphics chip is done with all of them. */
  constructor(parts, { draw, sync, now = () => performance.now() }) {
    Object.assign(this, { draw, sync, now, rounds: roundsOf(parts), at: -1, results: [], times: 2, began: 0, done: false });
    this.next();
  }

  get progress() { return Math.min(1, (this.at + Math.min(1, (this.now() - this.began) / SLOT)) / this.rounds.length); }
  /** What is left out now, or null. */
  get part() { return this.rounds[this.at] ?? null; }

  next() {
    if (this.at >= 0) {
      const { part, seen, owns } = this;
      this.results.push({ part, ms: middle(seen), own: middle(owns) });
    }
    this.part?.on();
    this.at++;
    Object.assign(this, { began: this.now(), seen: [], owns: [], done: this.at >= this.rounds.length });
    this.part?.off();
  }

  /** Once for every frame of the browser. */
  step() {
    if (this.done) return;
    const { now, times } = this;
    const from = now();
    for (let i = 0; i < times; i++) this.draw();
    const drawn = now();
    this.sync();
    const all = now() - from;
    if (from - this.began <= SETTLE) this.seen.length = this.owns.length = 0; // unless there is no other
    this.seen.push(all / times);
    this.owns.push((drawn - from) / times);
    this.times = Math.max(1, Math.min(12, Math.round((times * BATCH) / Math.max(1, all))));
    if (now() - this.began > SLOT) this.next();
  }

  /** Ends it early, with everything as it was. */
  stop() {
    if (!this.done) this.part?.on();
    this.done = true;
  }
}
