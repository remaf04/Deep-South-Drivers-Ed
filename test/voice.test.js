// The examiner's voice (what is said, when, and what is dropped) and the settings.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { Narrator, speakable, Speaker } from '../src/voice.js';
import { DEFAULTS, Settings, STEERING } from '../src/settings.js';
import { PreDrive } from '../src/predrive.js';
import { STEP, Vehicle, wheelSteer } from '../src/physics.js';
import { SteeringWheel } from '../src/ui.js';
import { RoadNetwork } from '../src/network.js';
import { CityNetwork } from '../src/city.js';
import { buildScenarios, cityScenario, Trip } from '../src/route.js';

/** A narrator with a clock and a voice that takes a second for every 15 letters. */
function booth() {
  const lines = [];
  const cuts = [];
  const speaker = { left: 0, get busy() { return this.left > 0; }, say(text) { lines.push([Number(clock.toFixed(1)), text]); this.left = text.length / 15; }, stop() { if (this.left > 0) cuts.push(lines.at(-1)[1]); this.left = 0; } };
  let clock = 0;
  const duck = [];
  const narrator = new Narrator(speaker, (on) => duck.push(on));
  const run = (seconds, state) => { for (let t = 0; t < seconds; t += STEP) { clock += STEP; speaker.left -= STEP; narrator.update(STEP, { instruction: null, place: 0, course: false, mph: 30, advice: null, tip: null, check: null, ...(typeof state === 'function' ? state(t) : state) }); } };
  return { narrator, run, lines, cuts, duck, said: () => lines.map(([, text]) => text) };
}
const turn = (feet, text = 'Turn left at the stop sign') => ({ move: 'left', text, feet });

test('spoken text has no keys, short forms or capitals', () => {
  assert.equal(speakable('Off the test route. Press R to go back'), 'Off the test route');
  assert.equal(speakable('Wrong way. Turn around or press R'), 'Wrong way. Turn around');
  assert.equal(speakable('ONE WAY street. Turn around or press R'), 'One way street. Turn around');
  assert.equal(speakable('Release the parking brake (P)'), 'Release the parking brake');
  assert.equal(speakable('Slow down to 45 MPH in the rain'), 'Slow down to 45 miles per hour in the rain');
  assert.equal(speakable('Turn on headlights & wipers'), 'Turn on headlights and wipers');
  assert.equal(speakable('Flagger: STOP at the line'), 'Flagger: stop at the line');
  assert.equal(speakable('Turn right onto Court St'), 'Turn right onto Court Street');
  // Every line the game can put on the screen
  const source = ['route', 'lot', 'dmv', 'hazards', 'city', 'rules'].map((f) => readFileSync(new URL(`../src/${f}.js`, import.meta.url), 'utf8')).join('\n');
  const all = [...source.matchAll(/text: (?:'([^']+)'|`([^`]+)`)/g)].map((m) => speakable((m[1] ?? m[2]).replace('${why}', '').replace(/\$\{[^}]*\}/g, '30')));
  assert.ok(all.length > 35, `${all.length}`);
  for (const text of all) assert.doesNotMatch(text, /[Pp]ress [A-Z]\b|mph|MPH|&|\([A-Z]\)|\b[A-Z]{3,}\b/, text);
});

test('a turn is spoken early with the distance and again up close', () => {
  for (const [mph, early, late] of [[25, [450, 500], [100, 170]], [55, [900, 1000], [250, 370]]]) {
    const { run, lines } = booth();
    const at = (t) => Math.max(0, 2000 - t * mph * 1.467);
    run(2000 / (mph * 1.467) + 5, (t) => ({ mph, instruction: turn(at(t)) }));
    assert.equal(lines.length, 2, JSON.stringify(lines));
    const feet = lines.map(([t]) => at(t));
    const n = Number(/^In ([\d,]+) feet, turn left at the stop sign$/.exec(lines[0][1])[1].replace(',', ''));
    assert.ok(n >= early[0] && n <= early[1] && Math.abs(n - feet[0]) <= 60, `${lines[0]} at ${feet[0]}`);
    assert.equal(lines[1][1], 'Turn left at the stop sign');
    assert.ok(feet[1] > late[0] && feet[1] < late[1], `${feet[1]}`);
  }
});

test('waiting at the line is not nagging, and the same turn on the next street is new', () => {
  const { run, said } = booth();
  run(60, { mph: 0, instruction: turn(4) });
  assert.equal(said().length, 1);
  run(4, { place: 1, instruction: turn(100) });
  assert.equal(said().length, 2);
});

test('a warning cuts in, the sentence it cut comes back if it still holds, and a stale one is dropped', () => {
  const deer = { kind: 'warn', text: 'Deer! Brake, and stay in your lane', urgent: true };
  const a = booth();
  a.run(1, { instruction: turn(480) });
  a.run(4, { instruction: turn(400), advice: deer });
  a.run(4, { instruction: turn(390) });
  assert.deepEqual(a.said(), ['In 500 feet, turn left at the stop sign', deer.text, 'In 400 feet, turn left at the stop sign']);
  assert.equal(a.cuts.length, 1);
  const b = booth();
  b.run(1, { instruction: turn(480) });
  b.run(1, { instruction: turn(400), advice: deer });
  b.run(9, { place: 1, instruction: { move: 'straight', text: 'Drive to the finish', feet: 3000 } });
  assert.deepEqual(b.said().slice(1), [deer.text, 'Drive to the finish']);
  // Flickering does not repeat it; meeting deer again later does
  b.run(3, (t) => ({ advice: t % 1 < 0.5 ? deer : null }));
  const before = b.said().filter((t) => t === deer.text).length;
  b.run(20, {});
  b.run(1, { advice: deer });
  assert.equal(b.said().filter((t) => t === deer.text).length, before + 1);
  assert.equal(b.duck.at(-1), true);
  b.run(5, {});
  assert.equal(b.duck.at(-1), false);
});

test('ordinary advice is not spoken; a tip is, unless it is gone before its turn', () => {
  const { run, said } = booth();
  run(4, { advice: { kind: 'warn', text: 'School zone, 20 mph. Speeding costs double' } });
  assert.deepEqual(said(), []);
  const tip = { text: 'Slow down to 35 MPH' };
  run(3, { tip });
  assert.deepEqual(said(), ['Slow down to 35 miles per hour']);
  run(0.5, { instruction: turn(120) });
  run(0.5, { instruction: turn(110), tip: { text: 'Center in lane' } });
  run(4, { instruction: turn(100) });
  assert.equal(said().at(-1), 'Turn left at the stop sign');
});

test('drills and the safety check: each step once', () => {
  const { run, said, narrator } = booth();
  run(20, (t) => ({ course: true, instruction: turn(Math.max(0, 300 - t * 15), 'Stop at the bar, then turn left') }));
  assert.deepEqual(said(), ['Stop at the bar, then turn left']);
  narrator.reset();
  const check = new PreDrive(() => 0.5);
  while (check.active) {
    run(6, { check, course: true, instruction: turn(300, 'Follow the street') });
    if (check.step.id === 'hands') {
      const other = check.step.items.find((i) => i !== check.asked && !check.shown.has(i.id));
      if (other) check.show(other.id);
      run(4, { check });
      check.show(check.asked.id);
      if (check.complete) check.advance();
    } else check.advance();
  }
  const spoken = said().slice(1);
  assert.equal(spoken[0], 'Get yourself ready to drive. Fasten seatbelt, Adjust seat height, Confirm mirrors');
  assert.equal(spoken.filter((t) => /^Show me the arm signal for a/.test(t)).length, 3);
  assert.equal(spoken.filter((t) => /^Not that one/.test(t)).length, 2);
  assert.ok(!spoken.includes('Follow the street'));
});

test('off the route is said each time, and pausing keeps the rest of a sentence for later', () => {
  const { run, said, narrator } = booth();
  const off = { move: 'back', text: 'Off the test route. Press R to go back', feet: null };
  run(3, { instruction: off });
  run(3, { instruction: turn(700) });
  run(3, { instruction: off });
  assert.equal(said().filter((t) => t === 'Off the test route').length, 2);
  run(1, { instruction: turn(480) });
  narrator.hush();
  assert.equal(narrator.speaker.busy, false);
  run(1, { instruction: turn(470) });
  assert.deepEqual(said().slice(-2), ['In 500 feet, turn left at the stop sign', 'In 500 feet, turn left at the stop sign']);
  narrator.setOn(false);
  const { length } = said();
  run(9, { instruction: turn(100) });
  assert.equal(said().length, length);
  narrator.setOn(true);
  run(1, { instruction: turn(90) });
  assert.equal(said().at(-1), 'Turn left at the stop sign');
});

test('on the real routes every turn is called in time, and nothing is said twice in a row', () => {
  const country = new RoadNetwork();
  const city = new CityNetwork();
  for (const [net, scenario] of [...buildScenarios(country).slice(1).map((s) => [country, s]), [city, cityScenario(city)]]) {
    const trip = new Trip(net, scenario);
    const { run, said } = booth();
    const wanted = [];
    for (let leg = scenario.start.road; leg <= scenario.end.road; leg++) {
      const road = net.route[leg % net.route.length];
      trip.leg = leg;
      trip.s = leg === scenario.start.road ? scenario.start.s : road.accel?.from ?? 0;
      const to = leg === scenario.end.road ? scenario.end.s : road.length;
      const last = trip.instructionAt(road.length - trip.s, 0).text;
      if (leg < scenario.end.road && /^(Turn|Go)/.test(trip.instruction.text)) wanted.push(speakable(trip.instruction.text));
      while (trip.s < to) {
        const mph = net.limitAt(road, trip.s) - 2;
        run(STEP / 2, { instruction: trip.instruction, place: leg, mph });
        trip.s += (mph / 2.236936) * STEP;
      }
      assert.ok(last);
    }
    const close = said().filter((t) => /^(Turn|Go)/.test(t));
    assert.deepEqual(close, wanted, scenario.id);
    for (let i = 1; i < said().length; i++) if (!/^(Turn|Go)/.test(said()[i])) assert.notEqual(said()[i], said()[i - 1]);
  }
});

test('the speaker picks an English voice on the device, or says there is none', () => {
  globalThis.SpeechSynthesisUtterance = class { constructor(text) { this.text = text; } };
  const synth = (voices) => ({ spoken: [], getVoices: () => voices, speak(u) { this.spoken.push(u); }, cancel() {}, addEventListener() {} });
  const v = (lang, localService = false) => ({ lang, localService });
  const best = v('en-US', true);
  const s = new Speaker(synth([v('fr-FR', true), v('en-GB', true), v('en-US'), best]));
  assert.equal(s.voice, best);
  s.volume = 0.4;
  s.say('Hello');
  assert.equal(s.synth.spoken[0].volume, 0.4);
  assert.equal(s.busy, true);
  s.synth.spoken[0].onend();
  assert.equal(s.busy, false);
  assert.equal(new Speaker(synth([v('fr-FR', true)])).missing, true);
  assert.equal(new Speaker(null).missing, true);
  new Speaker(null).say('nothing happens');
});

test('settings are kept, checked and reset without touching anything else', () => {
  const data = new Map([['story-progress', 'mine'], ['show-frame-rate', '1']]);
  const storage = { getItem: (k) => data.get(k) ?? null, setItem: (k, x) => data.set(k, x), removeItem: (k) => data.delete(k) };
  let changes = 0;
  const s = new Settings(storage, () => changes++);
  assert.deepEqual(s.values, { ...DEFAULTS, fps: true }); // carried over from before
  s.set('steering', 'quick');
  s.set('steering', 'wild');
  s.set('sounds', 0.3);
  s.set('sounds', 0.3);
  assert.equal(changes, 2);
  assert.equal(new Settings(storage).values.steering, 'quick');
  assert.equal(new Settings(storage).values.fps, true);
  s.reset();
  assert.deepEqual(new Settings(storage).values, { ...DEFAULTS });
  assert.equal(data.get('story-progress'), 'mine');
  data.set('settings', '{broken');
  assert.deepEqual(new Settings(storage).values, { ...DEFAULTS });
  new Settings(null).set('voice', false);
});

test('steering: normal is the old feel, and every feel reaches full lock', () => {
  assert.equal(STEERING.normal.curve, 1.25);
  assert.equal(STEERING.normal.keys, 1);
  const held = (keys, seconds) => { const car = new Vehicle(); car.reset(0, 0, 1, 0); car.keySteering = keys; for (let t = 0; t < seconds; t += STEP) car.step({ gas: 0, brake: 0, steer: 1 }); return car.steer; };
  const after = Object.values(STEERING).map(({ keys }) => held(keys, 0.3));
  assert.ok(after[0] < after[1] && after[1] < after[2], `${after}`);
  const wheel = new SteeringWheel();
  const at = Object.values(STEERING).map(({ curve }) => { wheel.curve = curve; wheel.angle = 45; const half = wheel.steer; wheel.angle = 135; assert.equal(wheel.steer, 1); return half; });
  assert.ok(at[0] < at[1] && at[1] < at[2], `${at}`);
  assert.equal(at[1], wheelSteer(45 / 135));
  for (const { keys } of Object.values(STEERING)) assert.ok(held(keys, 1.2) > 0.98);
});
