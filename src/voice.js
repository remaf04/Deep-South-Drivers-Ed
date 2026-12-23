// The examiner's voice. Narrator decides what to say and when (pure logic); Speaker says it with
// the voice built into the device.
const URGENT = 3, SOON = 2, EARLY = 1; // what goes first when several things wait
const AHEAD = [500, 1000]; // ft before a turn for the first announcement: in town, and at speed
const FAST = 45; // mph
const CLOSE_TIME = 4.5; // s before a turn for the second
const CLOSE_LEAST = 150; // ft
const APART = 100; // ft at least between the two
const REPEAT = 8; // s a warning must be gone before it is spoken again
const SETTLE = 0.3; // s a new direction must last; some flicker as the car crosses a line

const WORDS = { St: 'Street', Rd: 'Road', Ave: 'Avenue', Blvd: 'Boulevard', Dr: 'Drive', Pkwy: 'Parkway', Ln: 'Lane', Hwy: 'Highway' };

/** Text from the screen as it should be spoken: no key names, no short forms, no capitals to spell out. */
export function speakable(text) {
  return text
    .replace(/ or press [A-Z]\b/gi, '').replace(/\.? ?Press [A-Z]\b[^.]*/g, '').replace(/ \([A-Z]\)/g, '')
    .replace(/\bmph\b/gi, 'miles per hour').replace(/(\d) s\b/g, '$1 seconds').replace(/(\d) ft\b/g, '$1 feet')
    .replace(/&/g, 'and').replace(/\bUS[- ](\d)/g, 'U.S. $1')
    .replace(new RegExp(`\\b(${Object.keys(WORDS).join('|')})\\b\\.?`, 'g'), (_, w) => WORDS[w])
    .replace(/\b[A-Z]{3,}\b/g, (w) => w.toLowerCase())
    .replace(/(^|[.!?] )([a-z])/g, (_, gap, c) => gap + c.toUpperCase())
    .trim();
}

const spokenFeet = (feet) => {
  const step = feet > 300 ? 100 : 50;
  return (Math.round(feet / step) * step).toLocaleString('en-US');
};
const after = (lead, text) => `${lead}, ${text[0].toLowerCase()}${text.slice(1)}`;

/** What the examiner asks for in the safety check. */
function checkText({ step, asked, wrong }) {
  if (asked) return `${wrong ? 'Not that one. ' : ''}${step.ask} a ${asked.name.toLowerCase()}`;
  return `${step.ask}. ${step.items.map((i) => i.name).join(', ')}`;
}

export class Narrator {
  /** speaker: { say(text), stop(), busy }. onSpeaking(on) fires as speech starts and ends. */
  constructor(speaker, onSpeaking = () => {}) {
    this.speaker = speaker;
    this.onSpeaking = onSpeaking;
    this.on = true;
    this.now = null; // being spoken: { text, rank, still }
    this.reset();
  }

  /** A new drive, or the car put back: every direction may be spoken again. */
  reset() {
    this.stop();
    this.waiting = [];
    this.said = new Set();
    this.warned = new Map(); // warning -> when it was last on show
    this.time = 0;
    this.key = null;
    this.since = 0;
    this.tip = null;
    this.off = false; // away from the route
  }

  stop() {
    if (!this.now) return;
    this.now = null;
    this.speaker.stop();
    this.quiet();
  }

  /** The drive is paused: be quiet, and finish the sentence later if it still holds. */
  hush() {
    const { now } = this;
    this.stop();
    if (now) this.waiting.push(now);
  }

  setOn(on) {
    if (this.on === on) return;
    this.on = on;
    if (on) this.said.clear(); // what is asked for now has not been heard
    else { this.stop(); this.waiting = []; }
  }

  /** text may be a function, asked at the moment of speaking; still() says whether it still holds then. */
  add(text, rank, still) {
    if (!this.on) return;
    const line = { text, rank, still };
    if (rank === URGENT) {
      if (this.now?.rank === URGENT) this.stop(); else this.hush();
    }
    this.waiting.push(line);
  }

  /**
   * Call every frame of a drive. instruction: Trip.instruction; place: the leg or step it belongs to;
   * course: a drill course, where every direction is given once. advice and tip as on the screen.
   */
  update(dt, state) {
    this.time += dt;
    this.state = state;
    this.checks(state);
    if (!state.check) this.directions(dt, state);
    this.warnings(state);
    if (state.tip && state.tip !== this.tip) {
      const { tip } = state;
      this.add(tip.text, SOON, () => this.state.tip === tip);
    }
    this.tip = state.tip ?? null;
    this.talk();
  }

  once(key, text, rank, still) {
    if (this.said.has(key)) return;
    this.said.add(key);
    this.add(text, rank, still);
  }

  checks({ check }) {
    if (!check || check.complete) return;
    const key = `check:${check.index}:${check.asked?.id}:${check.mistakes}`;
    this.once(key, checkText(check), SOON, () => this.state.check?.index === check.index && !check.complete && key === `check:${check.index}:${check.asked?.id}:${check.mistakes}`);
  }

  directions(dt, { instruction, place, course, mph }) {
    if (!instruction) return;
    const { text, feet, move } = instruction;
    const key = `${place}:${text}`;
    this.since = key === this.key ? this.since + dt : 0;
    this.key = key;
    if (this.since < SETTLE) return;
    const holds = () => this.key === key;
    const turn = !course && feet !== null && /^(Turn|Go straight)/.test(text);
    if (!turn) {
      if (move === 'back') { // said again each time the student leaves the route
        if (!this.off) this.add(text, SOON, holds);
        this.off = true;
      } else { this.off = false; this.once(key, text, SOON, holds); }
      return;
    }
    this.off = false;
    const close = (speed) => Math.max(CLOSE_LEAST, speed * 1.467 * CLOSE_TIME);
    const early = AHEAD[mph >= FAST ? 1 : 0];
    if (feet <= close(mph)) {
      this.said.add(`${key}:early`);
      this.once(`${key}:close`, text, SOON, holds);
    } else if (feet <= early && feet > close(mph) + APART) {
      const far = () => this.state.instruction?.feet ?? 0;
      this.once(`${key}:early`, () => after(`In ${spokenFeet(far())} feet`, text), EARLY, () => holds() && far() > close(this.state.mph) + APART / 2);
    }
  }

  warnings({ advice }) {
    if (advice?.kind !== 'stop' && !advice?.urgent) return;
    const { text } = advice;
    const last = this.warned.get(text) ?? -Infinity;
    this.warned.set(text, this.time);
    if (this.time - last > REPEAT) this.add(text, URGENT, () => this.state.advice?.text === text);
  }

  /** Say the most pressing thing that still holds, once the last one is finished. */
  talk() {
    if (this.now) {
      if (this.speaker.busy) return;
      this.now = null;
    }
    this.waiting = this.waiting.filter((line) => line.still());
    const next = this.waiting.reduce((a, b) => (!a || b.rank > a.rank ? b : a), null);
    if (!next) { this.quiet(); return; }
    this.waiting.splice(this.waiting.indexOf(next), 1);
    this.now = next;
    this.speaker.say(speakable(typeof next.text === 'function' ? next.text() : next.text));
    if (!this.talking) this.onSpeaking(true);
    this.talking = true;
  }

  quiet() {
    if (this.talking) this.onSpeaking(false);
    this.talking = false;
  }
}

const VOICES_WAIT = 3000; // ms for the list of voices to load; some browsers fill it late

export class Speaker {
  /** onVoices() fires when a voice turns up, or when it is clear that there is none. */
  constructor(synth = globalThis.speechSynthesis ?? null, onVoices = () => {}) {
    this.synth = synth;
    this.onVoices = onVoices;
    this.volume = 1;
    this.voice = null;
    this.missing = !synth;
    this.until = 0;
    if (!synth) return;
    const look = () => this.findVoice();
    if (synth.addEventListener) synth.addEventListener('voiceschanged', look); else synth.onvoiceschanged = look;
    look();
    if (!this.voice) setTimeout(() => { this.waited = true; look(); }, VOICES_WAIT);
  }

  findVoice() {
    const all = this.synth.getVoices();
    const score = (v) => (/^en[-_]US/i.test(v.lang) ? 4 : 0) + (v.localService ? 2 : 0) + (v.default ? 1 : 0);
    const english = all.filter((v) => /^en\b|^en_/i.test(v.lang)).sort((a, b) => score(b) - score(a));
    this.voice = english[0] ?? null;
    this.missing = !this.voice && (all.length > 0 || !!this.waited);
    this.onVoices();
  }

  /** Phones only let a page speak once it has spoken from a tap. Call from one. */
  unlock() {
    if (!this.synth || this.unlocked || !this.voice) return;
    this.unlocked = true;
    const silent = new SpeechSynthesisUtterance(' ');
    silent.volume = 0;
    this.synth.speak(silent);
  }

  say(text) {
    if (!this.voice) return;
    const line = this.line = new SpeechSynthesisUtterance(text); // kept, or some browsers forget to end it
    Object.assign(line, { voice: this.voice, lang: this.voice.lang, volume: this.volume, rate: 1.05 });
    line.onend = line.onerror = () => { if (this.line === line) this.line = null; };
    // In case the end is never reported
    this.until = performance.now() + 3000 + text.length * 110;
    // Speaking in the same moment as a cancel is lost in some browsers.
    clearTimeout(this.timer);
    if (this.cancelled) this.timer = setTimeout(() => this.synth.speak(line), 60); else this.synth.speak(line);
    this.cancelled = false;
  }

  get busy() { return !!this.line && performance.now() < this.until; }

  stop() {
    clearTimeout(this.timer);
    if (this.line) { this.synth.cancel(); this.cancelled = true; }
    this.line = null;
  }
}
