// Coaching tips for Practice Mode: one at a time, each with a few seconds to put things right.
// Pure logic, asked by the examiner in rules.js before it charges a fixable mistake.
const NOTICE = 0.25; // s a problem must last to be worth a tip

export class Coach {
  constructor(on = false, onTip = () => {}) {
    this.on = on;
    this.onTip = onTip; // a tip has just appeared
    this.tip = null; // on show: { id, text, keys, tone, seconds, left }
    this.waiting = new Map(); // id -> tips held back while another shows
    this.used = new Set(); // every zone or hazard gets one tip
    this.late = new Map(); // strict tips that ran out with the move itself still to come
    this.followed = 0;
    this.missed = 0;
  }

  /**
   * Call every step while the driver has something to put right. True: hold the charge for now.
   * tip: { text, keys, tone: 'slow' | 'do', seconds, strict }. A tip counts as followed when the
   * calls stop; a strict one only when met() says so.
   */
  need(id, tip) {
    if (this.late.has(id)) this.late.set(id, true);
    if (!this.on || this.used.has(id)) return false;
    if (this.tip?.id === id) Object.assign(this.tip, tip, { needed: true });
    else this.waiting.set(id, { ...tip, id, needed: true, age: this.waiting.get(id)?.age ?? 0 });
    return true;
  }

  met(id) {
    this.waiting.delete(id);
    this.late.delete(id); // after the bar ran out, but in time: neither followed nor missed
    if (this.tip?.id === id) this.close(true);
  }

  /** No longer to the point, whether or not it was followed. */
  drop(id) {
    this.waiting.delete(id);
    if (this.tip?.id === id) this.close(null);
  }

  /** Back to the lane: a fresh start, though a tip already shown stays used. */
  clear() {
    this.waiting.clear();
    this.late.clear();
    if (this.tip) this.close(null);
  }

  close(followed) {
    this.used.add(this.tip.id);
    if (followed !== null) this[followed ? 'followed' : 'missed']++;
    this.tip = null;
  }

  /** paused: something more urgent has the driver's attention, and the tip's place on the screen. */
  update(dt, { paused = false, stopped = false } = {}) {
    for (const [id, needed] of this.late) {
      if (needed) this.late.set(id, false);
      else { this.late.delete(id); this.missed++; }
    }
    if (this.tip && !this.tip.needed) this.close(!this.tip.strict);
    for (const [id, tip] of this.waiting) {
      if (!tip.needed) this.waiting.delete(id);
      else Object.assign(tip, { needed: false, age: tip.age + dt });
    }
    if (!this.tip && !paused) {
      const next = [...this.waiting.values()].find((tip) => tip.age >= NOTICE);
      if (next) {
        this.waiting.delete(next.id);
        this.tip = { ...next, left: next.seconds };
        this.onTip(this.tip);
      }
      return;
    }
    if (!this.tip) return;
    this.tip.needed = false;
    if (paused || (stopped && this.tip.strict)) return; // nothing to signal for while waiting in line
    this.tip.left -= dt;
    if (this.tip.left > 0) return;
    if (this.tip.strict) this.late.set(this.tip.id, true);
    this.close(this.tip.strict ? null : false);
  }
}
