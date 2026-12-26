// The radio's music: every station makes up its own songs, bar by bar, from a seed. Pure logic; src/radio.js plays them.
// A song is { bpm, beats, bars }, and a bar a list of notes: { at, hold, voice, midi, level, from }, with at and hold
// in beats. A note with `from` slides up or down to its pitch from that many semitones away.
export const OFF = 'off';
export const STATIONS = [
  { slug: 'delta-blues', name: 'Delta Blues FM', style: 'Slow shuffles and slide guitar' },
  { slug: 'southern-rock', name: 'Southern Rock 104', style: 'Loud guitars and organ' },
  { slug: 'nashville-country', name: 'Nashville Country', style: 'Twang, fiddle and pedal steel' },
  { slug: 'atlanta-hits', name: 'Atlanta Hits', style: 'Deep bass and slow beats' },
];
export const stationOf = (slug) => STATIONS.find((s) => s.slug === slug) ?? null;
/** The presets in order, ending with Off. */
export const DIAL = [...STATIONS.map((s) => s.slug), OFF];

/** A repeatable random number source (mulberry32). */
export function dice(seed) {
  let a = seed >>> 0;
  const roll = () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  roll.pick = (list) => list[Math.floor(roll() * list.length)];
  roll.within = (a, b) => a + roll() * (b - a);
  return roll;
}

const MAJOR = [0, 4, 7], MINOR = [0, 3, 7];
const BLUES = [0, 3, 5, 6, 7, 10];
const MINOR_FIVE = [0, 3, 5, 7, 10];
const MAJOR_FIVE = [0, 2, 4, 7, 9];
const mod = (n, m) => ((n % m) + m) % m;

/** Every pitch of a scale between two notes. */
const ladder = (key, scale, low, high) => {
  const steps = [];
  for (let midi = low; midi <= high; midi++) if (scale.includes(mod(midi - key, 12))) steps.push(midi);
  return steps;
};
const nearest = (list, to) => list.reduce((a, b) => (Math.abs(b - to) < Math.abs(a - to) ? b : a));

/** A tune's shape: where its notes fall, and how it climbs and drops. It can be sung again over other chords. */
function motif(roll, rhythms) {
  const rhythm = roll.pick(rhythms);
  let step = 0;
  return rhythm.map(([at, hold]) => {
    const note = { at, hold, step };
    step += roll.pick([-2, -1, -1, 1, 1, 2]);
    step = Math.max(-4, Math.min(4, step));
    return note;
  });
}

/**
 * Sing a motif from the middle of a ladder of pitches. chordAt(beat) gives the pitch classes that sound
 * under it; long notes and those on a strong beat come to rest on one of them.
 */
function sing(shape, { steps, middle, chordAt, voice, level, slide = 0, roll }) {
  const start = steps.indexOf(nearest(steps, middle));
  let last = null;
  return shape.map(({ at, hold, step }) => {
    let midi = steps[Math.max(0, Math.min(steps.length - 1, start + step))];
    if (hold >= 1 || at % 2 === 0) {
      const rests = steps.filter((m) => chordAt(at).includes(mod(m, 12)));
      if (rests.length) midi = nearest(rests, midi);
    }
    const from = slide && midi !== last && roll() < slide ? roll.pick([-1, -2]) : undefined;
    last = midi;
    return { at, hold, voice, midi, level: level * (at % 1 === 0 ? 1 : 0.86), from };
  });
}

/** Bars being filled: put() takes a beat counted from the start of a bar, and may run past its end. */
function sheet(count, beats) {
  const bars = Array.from({ length: count }, () => []);
  const put = (bar, { at, ...note }) => {
    const index = bar + Math.floor(at / beats + 1e-9);
    if (index < count) bars[index].push({ ...note, at: Math.max(0, at - (index - bar) * beats) });
  };
  return { bars, put, all: (bar, notes) => notes.forEach((note) => put(bar, note)) };
}
const hit = (voice, at, level) => ({ voice, at, level, hold: 0.25, midi: null });

// ---------------------------------------------------------------- the four stations

const THIRD = 1 / 3, LONG = 2 / 3; // a shuffled beat: long, short

/** A slow twelve-bar shuffle: boogie guitar, and a harmonica and a slide guitar that answer each other. */
function blues(roll) {
  const key = roll.pick([40, 43, 45]); // E, G or A
  const form = [0, roll.pick([0, 5]), 0, 0, 5, 5, 0, 0, 7, 5, 0, 7];
  const parts = ['groove', 'talk', 'talk', 'solo', 'talk', 'groove'];
  const { bars, put, all } = sheet(parts.length * 12 + 1, 4);
  const calls = [
    [[LONG, THIRD], [1, LONG], [1 + LONG, THIRD], [2, 1.6], [4, LONG], [4 + LONG, THIRD], [5, 2.4]],
    [[0, LONG], [LONG, THIRD], [1, 1.5], [3, LONG], [3 + LONG, THIRD], [4, LONG], [4 + LONG, 2.6]],
    [[1, THIRD], [1 + THIRD, THIRD], [1 + LONG, THIRD], [2, 1.8], [4 + LONG, THIRD], [5, LONG], [5 + LONG, 2]],
  ];
  const lead = { harp: [ladder(key, BLUES, 64, 84), 74], slide: [ladder(key, BLUES, 55, 79), 67] };
  parts.forEach((part, p) => {
    const main = motif(roll, calls), other = motif(roll, calls);
    const [first, second] = roll() < 0.5 ? ['harp', 'slide'] : ['slide', 'harp'];
    form.forEach((shift, b) => {
      const bar = p * 12 + b;
      const root = key + shift > 47 ? key + shift - 12 : key + shift;
      const turning = b === 11;
      for (let beat = 0; beat < 4; beat++) {
        const top = turning && beat < 2 ? 10 - beat : beat % 2 ? 9 : 7; // the turnaround walks down
        for (const [at, level] of [[beat, 0.5], [beat + LONG, 0.34]]) {
          put(bar, { voice: 'steel', at, hold: 0.6, midi: root, level });
          put(bar, { voice: 'steel', at, hold: 0.6, midi: root + top, level: level * 0.85 });
        }
        put(bar, { voice: 'bass', at: beat, hold: 0.9, midi: root - 12 + [0, 4, 7, roll.pick([9, 10])][beat], level: 0.75 });
        put(bar, hit('ride', beat, 0.3));
        put(bar, hit('ride', beat + LONG, 0.2));
        put(bar, hit(beat % 2 ? 'snare' : 'kick', beat, beat % 2 ? 0.34 : 0.6));
      }
      if (roll() < 0.3) put(bar, hit('brush', 3 + LONG, 0.25));
      if (part === 'groove' || b % 2 || (turning && part !== 'solo')) return;
      const chordAt = (at) => (at < 4 ? [0, 3, 7, 10].map((n) => mod(key + n, 12)) : [0, 7, 10].map((n) => mod(key + n, 12)));
      // Two bars called, two answered; the call comes back over the next chord
      const voice = part === 'solo' ? second : b % 4 ? second : first;
      const [steps, middle] = lead[voice];
      const shape = part === 'solo' ? motif(roll, calls) : b === 8 ? other : b % 4 ? other : main;
      if (b === 10) all(bar, [{ voice, at: 0, hold: 2.6, midi: nearest(steps.filter((m) => mod(m - key, 12) === 0), middle), level: 0.5, from: -2 }]);
      else all(bar, sing(shape, { steps, middle, chordAt, voice, level: 0.52, slide: 0.45, roll }));
    });
  });
  const end = parts.length * 12;
  for (const n of [-12, 0, 7, 10, 16]) put(end, { voice: n < 0 ? 'bass' : 'steel', at: 0, hold: 3, midi: key + n, level: 0.5 });
  return { bpm: roll.within(70, 84), beats: 4, bars };
}

/** Straight-ahead rock: crunchy chords, an organ under the chorus, and a guitar that takes a solo. */
function rock(roll) {
  const key = roll.pick([40, 42, 43, 45]);
  const verse = roll.pick([[0, 0, 5, 0], [0, 10, 5, 0], [0, 0, 7, 5], [0, 5, 0, 7]]);
  const chorus = roll.pick([[0, 7, 5, 5], [5, 0, 7, 7], [0, 3, 5, 0], [10, 5, 0, 0]]);
  const plan = [['intro', 4], ['verse', 8], ['chorus', 8], ['verse', 8], ['chorus', 8], ['solo', 8], ['chorus', 8], ['out', 4]];
  const { bars, put, all } = sheet(plan.reduce((n, [, length]) => n + length, 1), 4);
  const kicks = roll.pick([[0, 2.5], [0, 1.5, 2], [0, 0.5, 2.5]]);
  const ring = roll.pick([[0, 1.5, 2.5], [0, 1.5, 3], [0, 0.5, 1.5, 2.5, 3.5]]);
  const chug = roll.pick([[1, 0.5, 0.6, 1, 0.5, 0.6, 1, 0.6], [1, 0.5, 0.5, 0.9, 0.5, 0.9, 0.5, 0.6]]);
  const tunes = [[[0, 1.5], [1.5, 0.5], [2, 1.8], [4, 1], [5, 0.5], [5.5, 2.2]], [[0.5, 0.5], [1, 1], [2, 0.5], [2.5, 1.4], [4.5, 0.5], [5, 2.6]], [[0, 0.5], [0.5, 0.5], [1, 2.4], [4, 0.5], [4.5, 0.5], [5, 1], [6, 1.8]]];
  const runs = [[[0, 0.5], [0.5, 0.5], [1, 0.5], [1.5, 1], [2.5, 0.5], [3, 1], [4, 0.5], [4.5, 0.5], [5, 0.5], [5.5, 2.3]], [[0, 1.5], [1.5, 0.25], [1.75, 0.25], [2, 0.5], [2.5, 1.4], [4, 0.25], [4.25, 0.25], [4.5, 0.5], [5, 0.5], [5.5, 0.5], [6, 1.9]]];
  const steps = ladder(key, [...verse, ...chorus].some((n) => n === 3 || n === 10) || roll() < 0.4 ? MINOR_FIVE : MAJOR_FIVE, 57, 81);
  const [verseTune, chorusTune] = [motif(roll, tunes), motif(roll, tunes)];
  let bar = 0;
  for (const [part, length] of plan) {
    const chords = part === 'verse' || part === 'intro' ? verse : chorus;
    for (let b = 0; b < length; b++, bar++) {
      const shift = chords[b % 4];
      const root = key + shift > 47 ? key + shift - 12 : key + shift;
      const big = part === 'chorus' || part === 'solo' || part === 'out';
      const power = (at, hold, level) => { for (const n of [0, 7, 12]) put(bar, { voice: 'drive', at, hold, midi: root + n, level: level * (n ? 0.8 : 1) }); };
      if (big) ring.forEach((at, i) => power(at, ((ring[i + 1] ?? 4) - at) * 0.95, 0.5));
      else chug.forEach((level, i) => power(i / 2, level > 0.8 ? 0.45 : 0.2, 0.46 * level));
      for (let i = 0; i < 8; i++) {
        put(bar, { voice: 'bass', at: i / 2, hold: 0.45, midi: root - 12 + (i === 7 && roll() < 0.4 ? 7 : 0), level: i % 2 ? 0.6 : 0.78 });
        put(bar, hit(big ? 'ride' : 'hat', i / 2, i % 2 ? 0.2 : 0.34));
      }
      if (part !== 'intro' || b >= 2) {
        for (const at of kicks) put(bar, hit('kick', at, 0.85));
        const fill = b === length - 1;
        for (const at of [1, 3]) if (!fill || at < 2) put(bar, hit('snare', at, 0.62));
        if (fill) [2, 2.5, 2.75, 3, 3.25, 3.5, 3.75].forEach((at, i) => put(bar, { ...hit(i < 3 ? 'snare' : 'tom', at, 0.45 + i * 0.03), midi: i < 3 ? null : 50 - i * 2 }));
      }
      if (b === 0) put(bar, hit('crash', 0, 0.4));
      if (part === 'chorus' || part === 'out') for (const n of MAJOR) put(bar, { voice: 'organ', at: 0, hold: 3.95, midi: nearest([root + n + 12, root + n + 24], 62), level: 0.26 });
      const chordAt = (at) => { const s = chords[(b + (at >= 4 ? 1 : 0)) % 4]; return [0, 7].map((n) => mod(key + s + n, 12)); };
      if (b % 2 || part === 'intro' || part === 'out') continue;
      if (part === 'solo') all(bar, sing(motif(roll, runs), { steps, middle: 69 + b, chordAt, voice: 'solo', level: 0.5, slide: 0.35, roll }));
      else if (part === 'chorus') all(bar, sing(chorusTune, { steps, middle: 71, chordAt, voice: 'solo', level: 0.36, slide: 0.2, roll }));
      else if (b % 4 === 0) all(bar, sing(verseTune, { steps, middle: 66, chordAt, voice: 'twang', level: 0.5, slide: 0.2, roll }));
    }
  }
  for (const n of [-12, 0, 7, 12]) put(bar, { voice: n < 0 ? 'bass' : 'drive', at: 0, hold: 3.6, midi: key + n, level: 0.5 });
  put(bar, hit('crash', 0, 0.4));
  return { bpm: roll.within(102, 122), beats: 4, bars };
}

/** Boom-chick guitar in two or in a waltz, with a fiddle, a twangy guitar and a pedal steel taking turns. */
function country(roll) {
  const key = roll.pick([36, 38, 43, 45]);
  const beats = roll() < 0.3 ? 3 : 4;
  const verse = roll.pick([[0, 0, 5, 0, 0, 0, 7, 7], [0, 5, 0, 7, 0, 5, 7, 0], [0, 0, 5, 5, 7, 7, 0, 0]]);
  const chorus = roll.pick([[5, 5, 0, 0, 7, 7, 0, 7], [5, 0, 5, 0, 5, 0, 7, 0], [0, 5, 0, 7, 5, 5, 7, 0]]);
  const plan = [['intro', 4], ['verse', 8], ['verse', 8], ['chorus', 8], ['verse', 8], ['chorus', 8], ['chorus', 8]];
  const { bars, put, all } = sheet(plan.reduce((n, [, length]) => n + length, 1), beats);
  const tunes = beats === 3
    ? [[[0, 2], [2, 1], [3, 1], [4, 2]], [[0, 1], [1, 1], [2, 1], [3, 2.8]], [[0, 1.5], [1.5, 0.5], [2, 1], [3, 1], [4, 1.8]]]
    : [[[0, 1], [1, 0.5], [1.5, 0.5], [2, 1.5], [4, 1], [5, 1], [6, 1.8]], [[0.5, 0.5], [1, 0.5], [1.5, 0.5], [2, 2], [4, 0.5], [4.5, 0.5], [5, 2.6]], [[0, 1.5], [1.5, 0.5], [2, 1], [3, 1], [4, 3]]];
  const licks = [[[0, 0.5], [0.5, 0.5], [1, 0.5], [1.5, 0.5], [2, 0.5], [2.5, 1.2]], [[0, 0.25], [0.25, 0.25], [0.5, 0.5], [1, 0.5], [1.5, 1.4]]];
  const high = ladder(key, MAJOR_FIVE, 64, 86);
  const low = ladder(key, MAJOR_FIVE, 52, 74);
  const [one, two] = [motif(roll, tunes), motif(roll, tunes)];
  const voices = roll.pick([['fiddle', 'pedal'], ['twang', 'fiddle'], ['pedal', 'fiddle']]);
  let bar = 0;
  for (const [index, [part, length]] of plan.entries()) {
    const chords = part === 'chorus' ? chorus : verse;
    for (let b = 0; b < length; b++, bar++) {
      const shift = chords[b % 8];
      const root = key + shift > 47 ? key + shift - 12 : key + shift;
      const next = chords[(b + 1) % 8];
      const strum = (at, level) => [root + 12, root + 16, root + 19, root + 24].forEach((midi, i) => put(bar, { voice: 'steel', at: at + i * 0.02, hold: 0.8, midi, level: level * (0.6 + i * 0.1) }));
      put(bar, { voice: 'bass', at: 0, hold: 1.4, midi: root - (root > 40 ? 12 : 0), level: 0.8 });
      put(bar, { voice: 'steel', at: 0, hold: 1, midi: root, level: 0.5 });
      put(bar, hit('kick', 0, 0.45));
      if (beats === 3) {
        for (const at of [1, 2]) { strum(at, 0.36); put(bar, hit('brush', at, 0.4)); }
      } else {
        const walk = next !== shift && roll() < 0.6;
        put(bar, { voice: 'bass', at: 2, hold: walk ? 0.9 : 1.4, midi: root - 5, level: 0.72 });
        if (walk) put(bar, { voice: 'bass', at: 3, hold: 0.8, midi: root - 5 + (mod(next - shift, 12) === 5 ? 2 : -1), level: 0.6 });
        put(bar, { voice: 'steel', at: 2, hold: 1, midi: root + 7, level: 0.42 });
        put(bar, hit('kick', 2, 0.4));
        for (const at of [1, 3]) { strum(at, 0.4); if (roll() < 0.5) strum(at + 0.5, 0.2); }
        for (let i = 0; i < 8; i++) put(bar, hit('brush', i / 2, i % 4 === 2 ? 0.5 : i % 2 ? 0.2 : 0.26)); // the train beat
      }
      const chordAt = (at) => { const s = chords[(b + (at >= beats ? 1 : 0)) % 8]; return MAJOR.map((n) => mod(key + s + n, 12)); };
      if (part === 'chorus') for (const n of [4, 7]) put(bar, { voice: 'pedal', at: 0, hold: beats * 0.98, midi: nearest([root + n + 12, root + n + 24], 66), level: 0.17, from: b % 2 ? undefined : -2 });
      if (part === 'intro' ? b % 2 : b % 4 === 3) { // a lick between the lines
        all(bar, sing(motif(roll, licks), { steps: low, middle: 64, chordAt, voice: 'twang', level: 0.44, slide: 0.2, roll }).filter((n) => n.at + 0.25 < beats));
      } else if (part !== 'intro' && b % 4 !== 3 && b % 2 === 0) {
        const voice = part === 'chorus' ? voices[1] : voices[0];
        const shape = b % 8 < 4 ? one : two;
        all(bar, sing(b % 4 === 2 ? shape.filter((n) => n.at < beats) : shape, { steps: high, middle: part === 'chorus' ? 76 : 72 + (index % 2), chordAt, voice, level: voice === 'twang' ? 0.46 : 0.3, slide: voice === 'twang' ? 0.15 : 0.4, roll }));
      }
    }
  }
  for (const n of [0, 12, 16, 19, 24]) put(bar, { voice: 'steel', at: n * 0.004, hold: 2.5, midi: key + n, level: 0.45 });
  return { bpm: beats === 3 ? roll.within(94, 108) : roll.within(100, 118), beats, bars };
}

/** Half-time beats: a long sliding bass, quick hats, electric piano and a bell tune that keeps coming back. */
function hits(roll) {
  const key = roll.pick([36, 38, 39, 41, 43]);
  const chords = roll.pick([[0, 8, 3, 10], [0, 5, 8, 10], [8, 10, 0, 0], [0, 3, 10, 8], [5, 0, 8, 10]]);
  const plan = [['intro', 4], ['hook', 8], ['verse', 8], ['hook', 8], ['verse', 8], ['break', 4], ['hook', 8]];
  const { bars, put, all } = sheet(plan.reduce((n, [, length]) => n + length, 1), 4);
  const boom = [roll.pick([[0, 1.5, 2.75], [0, 0.75, 2.5], [0, 1.75, 2.5]]), roll.pick([[0, 2.25, 3.5], [0, 1.5, 3.25], [0, 0.75, 1.75, 3]])];
  const tunes = [[[0, 0.5], [0.5, 0.25], [0.75, 0.75], [1.5, 0.5], [2, 0.75], [2.75, 0.75]], [[0, 0.75], [0.75, 0.75], [1.5, 0.5], [2, 0.75], [2.75, 1]], [[0.5, 0.5], [1, 0.5], [1.5, 1], [2.5, 0.5], [3, 0.8]]];
  const steps = ladder(key, MINOR_FIVE, 67, 88);
  const [bell, verseTune] = [motif(roll, tunes), motif(roll, tunes)];
  const swayed = roll() < 0.5;
  let bar = 0;
  for (const [part, length] of plan) {
    for (let b = 0; b < length; b++, bar++) {
      const shift = chords[b % 4];
      const minor = [0, 5, 7].includes(shift);
      const root = key + shift > 45 ? key + shift - 12 : key + shift;
      const chord = [...(minor ? MINOR : MAJOR), minor || shift === 10 ? 10 : 11];
      const chordAt = () => chord.slice(0, 3).map((n) => mod(root + n, 12));
      const beat = part === 'hook' || part === 'verse';
      const stabs = swayed ? [[0, 1.4], [1.5, 2.4]] : [[0, 3.8]];
      for (const [at, hold] of stabs) for (const n of chord) put(bar, { voice: 'keys', at, hold, midi: nearest([root + n + 12, root + n + 24], 63), level: at ? 0.24 : 0.32 });
      if (part !== 'verse') for (const n of chord.slice(0, 3)) put(bar, { voice: 'pad', at: 0, hold: 4, midi: nearest([root + n + 24, root + n + 12], 60), level: 0.13 });
      if (beat) {
        boom[b % 2].forEach((at, i, list) => {
          put(bar, { voice: 'sub', at, hold: Math.min(1.4, ((list[i + 1] ?? 4) - at) * 0.95), midi: root - (i === list.length - 1 && roll() < 0.3 ? 5 : 0), level: 0.8, from: i && roll() < 0.35 ? roll.pick([-5, 7]) : undefined });
          put(bar, hit('kick', at, 0.7));
        });
        for (const at of [1, 3]) put(bar, hit('clap', at, 0.55));
        const rolls = roll() < 0.6 ? roll.pick([0.5, 1.5, 2.5, 3.5]) : -1;
        for (let at = 0; at < 4; at += 0.25) {
          if (at === rolls) for (let i = 0; i < 3; i++) put(bar, hit('hat', at + i / 6, 0.16 + i * 0.03));
          else if (at !== rolls + 0.25 && (at % 0.5 === 0 || roll() < 0.55)) put(bar, hit('hat', at, at % 1 ? 0.2 : 0.28));
        }
        if (b % 4 === 3) put(bar, hit('open', 3.5, 0.24));
      }
      if (part === 'hook' || part === 'intro' || part === 'break') all(bar, sing(bell, { steps, middle: 79, chordAt, voice: 'bell', level: part === 'hook' ? 0.3 : 0.24, roll }));
      else if (b % 2 === 0) all(bar, sing(verseTune, { steps, middle: 74, chordAt, voice: 'bell', level: 0.18, roll }));
      if (b === 0 && beat) put(bar, hit('crash', 0, 0.22));
    }
  }
  for (const n of [0, 12, 15, 19]) put(bar, { voice: n ? 'keys' : 'sub', at: 0, hold: 3.5, midi: key + n, level: 0.4 });
  return { bpm: roll.within(68, 78), beats: 4, bars };
}

const STYLES = { 'delta-blues': blues, 'southern-rock': rock, 'nashville-country': country, 'atlanta-hits': hits };

/** The same station and seed always give the same song. */
export function song(slug, seed) {
  const made = STYLES[slug](dice(seed * 7919 + DIAL.indexOf(slug) * 104729 + 17));
  for (const bar of made.bars) bar.sort((a, b) => a.at - b.at);
  return made;
}

/**
 * A station on the air: one song after another, for ever. due() hands out the notes that start before a
 * moment, each once and with its time in seconds. When the clock has run on without it, as in a pause,
 * the music goes on from where it was instead of rushing to catch up.
 */
export class Broadcast {
  constructor(slug, seed = 0) {
    this.slug = slug;
    this.seed = seed;
    this.start = null; // when the present bar began, in s
    this.load();
    this.bar = Math.floor(dice(seed)() * 6) * 4; // the radio was already playing before it was switched on
  }

  load() {
    this.song = song(this.slug, this.seed);
    this.bar = this.note = 0;
  }

  get beat() { return 60 / this.song.bpm; }

  due(now, until) {
    const out = [];
    this.start ??= now + 0.1;
    for (;;) {
      const notes = this.song.bars[this.bar];
      const note = notes[this.note];
      const when = this.start + (note ? note.at : this.song.beats) * this.beat;
      if (when < now - 0.02) { this.start += now + 0.05 - when; continue; }
      if (when >= until) return out;
      if (note) {
        out.push({ ...note, when, seconds: note.hold * this.beat });
        this.note++;
        continue;
      }
      this.start = when;
      this.note = 0;
      if (++this.bar < this.song.bars.length) continue;
      this.seed++;
      this.load();
      this.start = when + 1; // a breath between two songs
    }
  }
}
