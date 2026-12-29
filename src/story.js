// Story Mode: six chapters in order, the scores kept for each, and the license at the end.
// Pure logic; storage is anything with getItem and setItem, such as localStorage.
import { cumulative } from './rules.js';

/** parts: the tests a chapter is made of, by scenario id, driven one after another on one score. */
export const CHAPTERS = [
  { name: 'Parking Lot Fundamentals', parts: ['LOT'] },
  { name: 'Safety Check & DMV Maneuvers', parts: ['DMV'] },
  { name: 'Mississippi Rural Corridor', parts: ['MS'] },
  { name: 'Alabama Small Towns & Rainstorms', parts: ['AL'] },
  { name: 'Tennessee Foothills & Interstate', parts: ['TN'] },
  { name: 'Georgia & Downtown Final Exam', parts: ['GA', 'CITY'] },
];
const KEY = 'story-progress';

const isRecord = (r) => !!r && Number.isFinite(r.score) && r.score >= 0 && r.score <= 100 && Number.isFinite(r.violations);
const isLicense = (l) => !!l && Array.isArray(l.records) && l.records.length === CHAPTERS.length && l.records.every(isRecord);

export class Story {
  constructor(storage = null) {
    this.storage = storage;
    this.active = null; // { chapter, part } while a chapter is played
    this.sessionRun = null; // records of a run from Chapter 1 without a break, a retry or a trip to the menu
    this.graduation = null; // the license just earned
    this.load();
  }

  load() {
    let saved = null;
    try { saved = JSON.parse(this.storage?.getItem(KEY) ?? 'null'); } catch { /* unreadable or switched off: start fresh */ }
    this.best = CHAPTERS.map((_, i) => (isRecord(saved?.best?.[i]) ? saved.best[i] : null));
    // Never further than the chapters that have a score
    const open = this.best.findIndex((r) => !r);
    const next = Number.isInteger(saved?.next) ? Math.max(0, saved.next) : 0;
    this.next = Math.min(next, open < 0 ? CHAPTERS.length : open);
    this.license = isLicense(saved?.license) ? saved.license : null;
  }

  save() {
    const { best, next, license } = this;
    try { this.storage?.setItem(KEY, JSON.stringify({ best, next, license })); } catch { /* kept until the page closes */ }
  }

  get finished() { return this.next >= CHAPTERS.length; }

  /** The scenario id to drive now. */
  get scenario() { return CHAPTERS[this.active.chapter].parts[this.active.part]; }

  /** The scenario id of the chapter's next part, or null after the last. */
  get upcoming() { return CHAPTERS[this.active.chapter].parts[this.active.part + 1] ?? null; }

  /** From the menu: on with the first chapter not passed yet. Only Chapter 1 starts a single-sitting run. */
  start() {
    this.active = { chapter: Math.min(this.next, CHAPTERS.length - 1), part: 0 };
    this.sessionRun = this.next === 0 ? [] : null;
    this.graduation = null;
  }

  /** Back to Chapter 1. The best scores and the license stay. */
  startOver() { this.next = 0; this.save(); }

  nextPart() { this.active.part++; }

  /** The same chapter again, which ends a single-sitting run. */
  retry() { this.active.part = 0; this.sessionRun = null; this.graduation = null; }

  nextChapter() { this.active = { chapter: this.active.chapter + 1, part: 0 }; }

  /** To the menu. */
  leave() { this.active = null; this.sessionRun = null; }

  /** Was the chapter being played passed, now or before? */
  get cleared() { return this.next > this.active.chapter; }

  /** The chapter is over. record: { score, violations, fixed, practice }; fixed: how many more were driven again and done right. */
  record(passed, record) {
    const { chapter } = this.active;
    if (!passed) { this.sessionRun = null; return; }
    const best = this.best[chapter];
    if (!best || record.score > best.score || (record.score === best.score && record.violations < best.violations)) this.best[chapter] = record;
    this.next = Math.max(this.next, chapter + 1);
    if (this.sessionRun) this.sessionRun[chapter] = record;
    if (chapter === CHAPTERS.length - 1) {
      const sitting = !!this.sessionRun;
      this.graduation = { records: [...(this.sessionRun ?? this.best)], sitting };
      // A license with the badge is never lost to one without it.
      if (sitting || !this.license?.sitting) this.license = this.graduation;
    }
    this.save();
  }
}

/** What the license says. */
export function summary({ records, sitting }) {
  const practice = records.filter((r) => r.practice).length;
  return {
    ...cumulative(records.map((r) => r.score)), sitting,
    violations: records.reduce((sum, r) => sum + r.violations, 0),
    fixed: records.reduce((sum, r) => sum + (r.fixed ?? 0), 0), // records from before December 29, 2026 have none
    mode: !practice ? 'Exam Mode' : practice === records.length ? 'Practice Mode' : `Practice Mode in ${practice} of ${records.length} chapters`,
  };
}
