// The examiner's safety check before the car may move: four steps, each a few items to show.
// Pure logic; the exam charges what is skipped.
export const CHECKS = [
  { id: 'cabin', name: 'Cabin prep', ask: 'Get yourself ready to drive', items: [
    { id: 'belt', name: 'Fasten seatbelt', short: 'seatbelt', key: 'B' },
    { id: 'seat', name: 'Adjust seat height', short: 'seat', key: 'B' },
    { id: 'mirrors', name: 'Confirm mirrors', short: 'mirrors', key: 'B' },
  ] },
  { id: 'lights', name: 'Lights and signals', ask: 'Show me your lights', items: [
    { id: 'left', name: 'Left turn signal', short: 'left signal', key: 'Q' },
    { id: 'right', name: 'Right turn signal', short: 'right signal', key: 'E' },
    { id: 'brake', name: 'Press the brake', short: 'brake lights', key: 'S' },
    { id: 'lights', name: 'Headlights, wipers', short: 'headlights', key: 'H' },
    { id: 'hazards', name: 'Hazard lights', short: 'hazards', key: 'X' },
  ] },
  { id: 'controls', name: 'Vehicle controls', ask: 'Show me the controls', items: [
    { id: 'horn', name: 'Sound the horn', short: 'horn', key: 'G' },
    { id: 'defrost', name: 'Switch defroster', short: 'defroster', key: 'V' },
    { id: 'park', name: 'Release parking brake', short: 'parking brake', key: 'P' },
  ] },
  { id: 'hands', name: 'Hand signals', ask: 'Show me the arm signal for', items: [
    { id: 'hand-left', name: 'Left turn', short: 'left turn' },
    { id: 'hand-right', name: 'Right turn', short: 'right turn' },
    { id: 'hand-stop', name: 'Stop', short: 'stop' },
  ] },
];
const PAUSE = 0.7; // s to see the last tick before the next step

export class PreDrive {
  constructor(rng = Math.random) { this.rng = rng; this.reset(); }

  reset() {
    this.index = 0;
    this.shown = new Set(); // items the student has shown
    this.skipped = new Set(); // steps passed over
    this.wrong = null; // the arm signal picked by mistake
    this.mistakes = 0;
    this.pause = 0;
    this.order = [0, 1, 2]; // the examiner asks for the arm signals in any order
    for (let i = 2; i > 0; i--) { const j = Math.floor(this.rng() * (i + 1)); [this.order[i], this.order[j]] = [this.order[j], this.order[i]]; }
  }

  get step() { return CHECKS[this.index] ?? null; }
  get active() { return this.index < CHECKS.length; }
  get clean() { return !this.active && !this.skipped.size && !this.mistakes; }
  get complete() { return !!this.step && this.step.items.every((i) => this.shown.has(i.id)); }

  /** The arm signal being asked for. */
  get asked() {
    if (this.step?.id !== 'hands') return null;
    return this.order.map((i) => this.step.items[i]).find((i) => !this.shown.has(i.id)) ?? null;
  }

  /** The student showed something. True if it is what this step asks for. */
  show(id) {
    if (!this.step || this.complete) return false;
    if (id === 'cabin') id = this.step.items.find((i) => !this.shown.has(i.id)).id; // the B key: one after another
    if (!this.step.items.some((i) => i.id === id) || this.shown.has(id)) return false;
    if (this.step.id === 'hands' && id !== this.asked.id) {
      this.wrong = id;
      this.mistakes++;
      return false;
    }
    this.wrong = null;
    this.shown.add(id);
    return true;
  }

  /** Pass over the rest of this step. Returns its name. */
  skip() {
    const { step } = this;
    if (!step || this.complete) return null;
    this.skipped.add(step.id);
    this.advance();
    return step.name;
  }

  /** In kept, a copy of a check: the skipped step that a message names has been shown after all. That earns no bonus. */
  mend(kept, message) {
    const step = CHECKS.find((s) => kept.skipped.has(s.id) && message.endsWith(s.name.toLowerCase()));
    if (!step) return;
    kept.skipped.delete(step.id);
    for (const item of step.items) kept.shown.add(item.id);
    kept.mistakes++;
  }

  advance() { this.index++; this.pause = 0; this.wrong = null; }

  /** True in the moment a step ends. */
  update(dt) {
    if (!this.complete) return false;
    this.pause += dt;
    if (this.pause < PAUSE) return false;
    this.advance();
    return true;
  }

  /** One row for each step on the scorecard. */
  get results() {
    return CHECKS.map((step, i) => {
      const list = (items) => { const t = items.map((x) => x.short).join(', '); return t && t[0].toUpperCase() + t.slice(1); };
      const [shown, missed] = [step.items.filter((x) => this.shown.has(x.id)), step.items.filter((x) => !this.shown.has(x.id))];
      if (i >= this.index) return { name: step.name, note: 'Not reached', state: null };
      if (!missed.length) return { name: step.name, note: list(shown), state: 'Done' };
      return { name: step.name, note: `Skipped: ${list(missed).toLowerCase()}`, state: 'Skipped' };
    });
  }
}
