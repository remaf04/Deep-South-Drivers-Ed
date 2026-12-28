// The radio's songs and instruments, the dashboard's tuner, and the sounds of the drive.
import test from 'node:test';
import assert from 'node:assert/strict';
import { Broadcast, dice, DIAL, OFF, song, STATIONS, stationOf } from '../src/songs.js';
import { drum, pluck } from '../src/radio.js';
import { hit, nextStation, Tuner } from '../src/tuner.js';
import { mix, nightCrickets, roofRain } from '../src/ambience.js';
import { Settings } from '../src/settings.js';

const SEEDS = [...Array(40).keys()];
const DRUMS = ['kick', 'snare', 'brush', 'hat', 'open', 'ride', 'crash', 'clap', 'tom'];

test('the presets are the four stations and Off', () => {
  assert.deepEqual(STATIONS.map((s) => s.name), ['Delta Blues FM', 'Southern Rock 104', 'Nashville Country', 'Atlanta Hits']);
  assert.equal(DIAL.length, 5);
  assert.equal(DIAL.at(-1), OFF);
  assert.equal(stationOf(OFF), null);
});

for (const { slug, name } of STATIONS) test(`${name}: every song is well formed, in its range and in tune`, () => {
  for (const seed of SEEDS) {
    const { bpm, beats, bars } = song(slug, seed);
    const length = (bars.length * beats * 60) / bpm;
    assert.ok(length > 80 && length < 300, `song ${seed} lasts ${length} s`);
    for (const [b, bar] of bars.entries()) {
      assert.ok(bar.length > 0 && bar.length <= 80, `song ${seed} bar ${b} has ${bar.length} notes`);
      let last = 0;
      for (const n of bar) {
        assert.ok(n.at >= last && n.at < beats, `a note at ${n.at}`);
        last = n.at;
        assert.ok(n.hold > 0 && n.hold <= 5 && n.level > 0 && n.level <= 1, JSON.stringify(n));
        if (DRUMS.includes(n.voice)) continue;
        assert.ok(Number.isInteger(n.midi) && n.midi >= 23 && n.midi <= 90, `${n.voice} plays ${n.midi}`);
      }
    }
    // Tunes keep to one scale of at most 7 notes
    const classes = new Set(bars.flat().filter((n) => ['harp', 'slide', 'solo', 'fiddle', 'bell', 'twang'].includes(n.voice)).map((n) => n.midi % 12));
    assert.ok(classes.size >= 3 && classes.size <= 7, `${classes.size} different notes`);
  }
});

test('a song is the same every time, and no two are alike', () => {
  for (const { slug } of STATIONS) {
    assert.deepEqual(song(slug, 3), song(slug, 3));
    assert.equal(new Set(SEEDS.map((seed) => JSON.stringify(song(slug, seed).bars.slice(0, 12)))).size, SEEDS.length);
  }
});

test('each station has its own instruments', () => {
  const band = (slug) => new Set(SEEDS.flatMap((seed) => song(slug, seed).bars.flat().map((n) => n.voice)));
  const own = { 'delta-blues': ['harp', 'slide'], 'southern-rock': ['drive', 'organ', 'solo'], 'nashville-country': ['fiddle', 'pedal'], 'atlanta-hits': ['sub', 'keys', 'bell', 'clap'] };
  for (const [slug, voices] of Object.entries(own)) for (const { slug: at } of STATIONS) {
    for (const voice of voices) assert.equal(band(at).has(voice), at === slug, `${voice} on ${at}`);
  }
});

test('notes are handed out once, in time, song after song', () => {
  for (const { slug } of STATIONS) {
    const air = new Broadcast(slug, 5);
    let last = 0, count = 0, longest = 0;
    for (let now = 0; now < 700; now += 1 / 60) for (const n of air.due(now, now + 1.2)) {
      assert.ok(n.when >= now && n.when < now + 1.2, `due at ${n.when} asked at ${now}`);
      assert.ok(n.when >= last - 1e-9);
      longest = Math.max(longest, n.when - last);
      last = n.when;
      count++;
    }
    assert.ok(air.seed >= 7, `${slug} only reached song ${air.seed}`);
    assert.ok(longest < 6, `${longest} s of silence`);
    assert.ok(count > 3000);
  }
});

test('after a pause the music goes on from where it was, without a rush of notes', () => {
  const air = new Broadcast('southern-rock', 1);
  const other = new Broadcast('southern-rock', 1);
  const first = [...air.due(0, 1.2), ...air.due(60, 61.2)];
  const second = [...other.due(0, 1.2), ...other.due(1.2, 2.4)];
  assert.ok(air.due(61, 61.2).length === 0);
  assert.ok(first.length <= second.length + 12, `${first.length} notes, against ${second.length}`);
  const same = Math.min(first.length, second.length);
  assert.deepEqual(first.slice(0, same).map((n) => [n.voice, n.midi]), second.slice(0, same).map((n) => [n.voice, n.midi]));
});

test('strings are in tune and drums are clean', () => {
  for (const midi of [28, 40, 52, 64, 76, 86]) {
    const hz = 440 * 2 ** ((midi - 69) / 12);
    const made = pluck(48000, hz, 1, 0.5, 2, dice(midi));
    assert.ok(Math.abs(made.hz / hz - 1) < 0.02, 'close enough to be played at almost its own speed');
    // It repeats itself after one period of the pitch it says it has
    const lag = Math.round(48000 / made.hz);
    const match = (by) => { let sum = 0; for (let i = 4800; i < 24000; i++) sum += made.samples[i] * made.samples[i + by]; return sum; };
    const off = Math.max(2, Math.round(lag * 0.06));
    assert.ok(match(lag) > 0.7 * match(0) && match(lag) > match(lag - off) && match(lag) > match(lag + off), `${midi}`);
    assert.ok(made.samples.every((v) => Math.abs(v) <= 0.91) && made.samples.at(-1) === 0);
  }
  for (const name of DRUMS) {
    const samples = drum(24000, name, dice(1));
    assert.ok(samples.every((v) => Number.isFinite(v) && Math.abs(v) <= 1.5), name);
    assert.ok(Math.abs(samples.at(-1)) < 0.02, `${name} ends in a click`);
  }
});

test('the dashboard has a page for directions and one for the radio', () => {
  const tuner = new Tuner();
  assert.equal(tuner.page, 'route');
  tuner.peek(); // a new station shows itself, then the directions come back
  assert.equal(tuner.page, 'radio');
  tuner.update(4.9);
  assert.equal(tuner.page, 'radio');
  tuner.update(0.2);
  assert.equal(tuner.page, 'route');
  tuner.choose('radio');
  tuner.update(60);
  assert.equal(tuner.page, 'radio', 'the page the student picked stays');
  tuner.peek();
  tuner.choose('route');
  assert.equal(tuner.page, 'route');
});

test('a finger finds the tabs and the presets', () => {
  assert.deepEqual(hit(0.2, 0.93, 'route'), { page: 'route' });
  assert.deepEqual(hit(0.8, 0.93, 'route'), { page: 'radio' });
  assert.equal(hit(0.5, 0.6, 'route'), null, 'the presets are only on the radio page');
  assert.deepEqual([0.1, 0.3, 0.5, 0.7, 0.9].map((u) => hit(u, 0.64, 'radio').station), DIAL);
  assert.equal(hit(0.5, 0.2, 'radio'), null);
  assert.equal(hit(1.2, 0.6, 'radio'), null);
});

test('one button goes through every station and Off, and the choice is kept', () => {
  let at = OFF;
  assert.deepEqual(DIAL.map(() => (at = nextStation(at))), DIAL);
  const kept = {};
  const storage = { getItem: (k) => kept[k] ?? null, setItem: (k, v) => { kept[k] = v; }, removeItem: (k) => { delete kept[k]; } };
  const settings = new Settings(storage);
  assert.equal(settings.values.radio, OFF, 'silent until it is asked for');
  settings.set('radio', 'atlanta-hits');
  settings.set('radio', 'talk-radio');
  assert.equal(new Settings(storage).values.radio, 'atlanta-hits');
});

test('tires and wind grow with speed; rain and crickets have their time', () => {
  let last = mix({ speed: 0 });
  assert.deepEqual([last.hum, last.wind, last.rain, last.drops, last.crickets], [0, 0, 0, 0, 0]);
  for (let speed = 1; speed <= 36; speed++) {
    const now = mix({ speed });
    assert.ok(now.hum >= last.hum && now.wind >= last.wind && now.humHz > last.humHz && now.windHz > last.windHz);
    last = now;
  }
  assert.equal(mix({ speed: 11 }).wind, 0, 'no wind in town');
  assert.ok(mix({ speed: 31 }).wind > 4 * mix({ speed: 18 }).wind, 'a rush on the interstate');
  assert.equal(mix({ speed: 10 }).hum, 0, 'up to 22 mph only the engine');
  assert.ok(mix({ speed: 13 }).hum > 0.02, 'heard from 25 mph on');
  assert.deepEqual(mix({ speed: -5 }), mix({ speed: 5 }));
  assert.ok(mix({ speed: 0, rain: 1 }).drops > 0 && mix({ speed: 0, rain: 1 }).rain > 0);
  assert.ok(mix({ speed: 0, night: true }).crickets > 0);
  assert.equal(mix({ speed: 2, night: true }).crickets, 0, 'only when stopped');
  assert.equal(mix({ speed: 0, night: true, rain: 1 }).crickets, 0, 'and not in the rain');
  const paused = mix({ speed: 30, rain: 1, night: true, running: false });
  assert.ok(['hum', 'wind', 'rain', 'drops', 'crickets'].every((k) => paused[k] === 0));
});

test('rain and crickets go round without a click', () => {
  for (const loop of [roofRain(24000), ...nightCrickets(24000)]) {
    assert.ok(loop.every((v) => Number.isFinite(v) && Math.abs(v) <= 1.6));
    assert.ok(Math.abs(loop.at(-1) - loop[0]) < 0.35);
    assert.ok(loop.some((v) => Math.abs(v) > 0.1));
  }
});
