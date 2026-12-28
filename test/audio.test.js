// What the ten vehicles sound like: gears and engine speed, the loops the game makes, real recordings, and who is heard.
import test from 'node:test';
import assert from 'node:assert/strict';
import { VEHICLES, vehicleOf, resolve } from '../src/garage.js';
import { Drivetrain } from '../src/audio/drivetrain.js';
import { engineLoop, engineLoops, gainOf, heard, seamless } from '../src/audio/loops.js';
import { Recordings, sortClips } from '../src/audio/recordings.js';
import { blend, strength } from '../src/audio/vehicleAudio.js';
import { doppler, nearest, RIG } from '../src/audio/passing.js';
import { Sound } from '../src/audio.js';

const DT = 1 / 60;
const PICKUPS = VEHICLES.filter((v) => v.class === 'pickup');
const CARS = VEHICLES.filter((v) => v.class !== 'pickup');

/** From a stop to 70 mph with the pedal held there. Calls see(train, speed) every frame. */
function run(vehicle, throttle, see = () => {}) {
  const train = new Drivetrain(vehicle.audio, vehicle.wheelRadius);
  for (let v = 0, i = 0; i < 60 * 60 && v < 31.3; i++) {
    v += (throttle * Math.min(vehicle.maxEngineForce, vehicle.enginePower / Math.max(1, v)) / vehicle.mass) * DT;
    see(train.step(DT, { speed: v, throttle }), v);
  }
  return train;
}

test('every vehicle has an engine, gears and a horn of its own', () => {
  for (const { slug, audio } of VEHICLES) {
    assert.ok(audio.idle >= 600 && audio.idle <= 850 && audio.redline >= 5500 && audio.redline <= 7000, slug);
    assert.equal(audio.horn.length, 2, slug);
    assert.ok(audio.horn[1] / audio.horn[0] > 1.1 && audio.horn[1] / audio.horn[0] < 1.4, `${slug}: two notes that go together`);
  }
  assert.equal(new Set(VEHICLES.map((v) => String(v.audio.horn))).size, 10, 'no two horns alike');
  assert.equal(new Set(VEHICLES.map((v) => JSON.stringify([v.audio.boom, v.audio.muffler, v.audio.idle]))).size, 10, 'no two exhausts alike');
  for (const { slug, audio } of PICKUPS) assert.ok(audio.cylinders === 8 && audio.idle <= 650 && Math.max(...audio.horn) < 400 && audio.boom < 90, slug);
  for (const { slug, audio } of CARS) assert.ok(audio.cylinders === 4 && audio.idle >= 720 && audio.boom > 90, slug);
  assert.ok(Math.max(...PICKUPS.map((v) => v.audio.horn[0])) < Math.min(...CARS.map((v) => v.audio.horn[0])), 'pickups have the lowest horns');
  assert.deepEqual(VEHICLES.filter((v) => v.audio.cvt).map((v) => v.slug).sort(), ['honda-civic', 'honda-cr-v', 'toyota-corolla']);
});

test('numbers that can not be right are refused, and an entry without audio takes that of its class', () => {
  const entry = { id: 'new-one', class: 'sedan' };
  assert.equal(resolve(entry).audio.cylinders, 4);
  assert.equal(resolve({ ...entry, audio: { idle: 900 } }).audio.recorded.idle, 900);
  for (const audio of [{ gears: [1, 2] }, { idle: 'low' }, { redline: 900 }, { cvt: [0.4, 2.6] }, { level: NaN }]) assert.throws(() => resolve({ ...entry, audio }), /audio of new-one/);
});

for (const v of VEHICLES) test(`${v.name}: from idle through the gears to 70 mph`, () => {
  const { audio } = v;
  const still = new Drivetrain(audio, v.wheelRadius);
  for (let i = 0; i < 120; i++) still.step(DT, { speed: 0 });
  assert.equal(Math.round(still.rpm), audio.idle);
  for (const throttle of [0.3, 1]) {
    let shifts = 0;
    let [gear, last, top] = [0, audio.idle, 0];
    run(v, throttle, (train) => {
      if (train.gear !== gear) { shifts++; assert.equal(train.gear, gear + 1, 'one gear at a time, and only up'); gear = train.gear; }
      assert.ok(train.rpm >= audio.idle - 1 && train.rpm <= audio.redline + 1);
      assert.ok(Math.abs(train.rpm - last) < 520, 'the engine never jumps'); // in one frame
      if (audio.cvt) assert.ok(train.rpm > last - 60, 'a belt has no steps');
      last = train.rpm;
      top = Math.max(top, last);
    });
    if (audio.cvt) assert.equal(shifts, 0); else assert.ok(shifts >= (throttle === 1 ? 2 : 4), `${shifts} shifts`);
    if (throttle === 1) assert.ok(top > audio.redline * 0.8, `only ${top} rpm`); else assert.ok(top < 3600, `${top} rpm with a light foot`);
  }
  // At a steady 70 mph the engine is calm
  const cruise = run(v, 1);
  for (let i = 0; i < 900; i++) cruise.step(DT, { speed: 31.3, throttle: 0.2 });
  assert.ok(cruise.rpm > 1400 && cruise.rpm < 2700, `${cruise.rpm} rpm at 70 mph`);
  // Braking to a stop ends at idle in first
  for (let s = 31.3; s > 0; s -= 4 * DT) cruise.step(DT, { speed: s });
  for (let i = 0; i < 200; i++) cruise.step(DT, { speed: 0 });
  assert.equal(cruise.gear, 0);
  assert.ok(Math.abs(cruise.rpm - audio.idle) < 5);
});

test('a shift takes the gas away for a moment, more in a pickup than in a car', () => {
  const dip = (slug) => {
    let least = 1;
    run(vehicleOf(slug), 1, (train) => { if (train.gear > 0) least = Math.min(least, train.load); });
    return least;
  };
  assert.ok(dip('ram-1500') < 0.55 && dip('ram-1500') < dip('toyota-camry') - 0.1);
  assert.ok(dip('honda-civic') === 1, 'nothing to shift');
});

test('put on the road at speed, or backing up, the engine is in the right gear', () => {
  for (const v of VEHICLES) {
    const train = new Drivetrain(v.audio, v.wheelRadius);
    train.step(DT, { speed: 30 });
    for (let i = 0; i < 60; i++) train.step(DT, { speed: 30 });
    assert.ok(train.rpm < v.audio.redline);
    for (let i = 0; i < 60; i++) train.step(DT, { speed: -4, throttle: 0.4, reversing: true });
    assert.ok(train.rpm > v.audio.idle && train.rpm < 4000, `${v.slug} ${train.rpm}`);
  }
});

/** How strong one frequency is in a loop. */
function tone(samples, rate, hz) {
  let [re, im] = [0, 0];
  for (let i = 0; i < samples.length; i++) { const a = (2 * Math.PI * hz * i) / rate; re += samples[i] * Math.cos(a); im += samples[i] * Math.sin(a); }
  return (2 * Math.hypot(re, im)) / samples.length;
}

test('an engine is heard at its firing rate, and a V8 burbles between', () => {
  const rate = 24000;
  const rpm = 2400;
  const pitch = (audio) => {
    const loop = engineLoop(audio, { rpm, cycles: 20 });
    const cycle = rpm / 120; // cycles per second
    return { fires: tone(loop, rate, cycle * audio.cylinders), half: tone(loop, rate, cycle * audio.cylinders / 2), third: tone(loop, rate, cycle * 3) };
  };
  for (const { slug, audio } of VEHICLES) {
    const { fires, half, third } = pitch(audio);
    assert.ok(fires > 0.08, `${slug} ${fires}`);
    if (audio.cylinders === 8) assert.ok(third > fires * 0.12, `${slug} burbles: ${third} beside ${fires}`);
    else assert.ok(half < fires * 0.12, `${slug} is even: ${half} beside ${fires}`);
  }
});

test('loops go round without a click, equally loud', () => {
  for (const { slug, audio } of [...VEHICLES, { slug: 'truck', audio: RIG }]) for (const [name, { samples }] of Object.entries(engineLoops(audio))) {
    let widest = 0;
    let sum = 0;
    for (let i = 1; i < samples.length; i++) { widest = Math.max(widest, Math.abs(samples[i] - samples[i - 1])); sum += samples[i] ** 2; }
    assert.ok(Math.abs(samples[0] - samples.at(-1)) <= widest, `${slug} ${name}`);
    assert.ok(Math.abs(Math.sqrt(sum / samples.length) - 0.2) < 0.005, `${slug} ${name}`);
    assert.ok(samples.every((s) => Math.abs(s) < 1.6), `${slug} ${name} peaks`);
  }
});

test('a recording loses the silence at its ends and goes round', () => {
  const rate = 8000;
  const clip = new Float32Array(rate * 2);
  for (let i = 400; i < clip.length - 700; i++) clip[i] = 0.05 * Math.sin((2 * Math.PI * 97.3 * i) / rate + 1);
  const [from, to] = heard([clip]);
  assert.ok(Math.abs(from - 400) < 4 && Math.abs(to - (clip.length - 700)) < 4);
  const { channels: [loop], gain } = seamless([clip], rate);
  assert.ok(Math.abs(loop[0] - loop.at(-1)) < 0.006, 'its end meets its beginning');
  assert.ok(Math.abs(gain * 0.05 * Math.SQRT1_2 - 0.2) < 0.02, 'as loud as the others');
  assert.equal(heard([new Float32Array(100)])[1], 100, 'silence stays as it is');
  assert.ok(gainOf([new Float32Array(100)]) <= 8);
});

test('idle, pulling and coasting fade into each other at an even strength', () => {
  for (let rpm = 600; rpm < 6500; rpm += 50) for (const load of [0, 0.1, 0.3, 1]) {
    const { idle, accel, coast } = blend(rpm, load, 700);
    assert.ok(Math.abs(idle ** 2 + accel ** 2 + coast ** 2 - 1) < 1e-9);
  }
  assert.deepEqual(blend(700, 0, 700), { idle: 1, accel: 0, coast: 0 });
  assert.equal(blend(3000, 1, 700).accel, 1);
  assert.equal(blend(3000, 0, 700).coast, 1);
  assert.ok(strength(0, 0) < strength(0.5, 0) && strength(0.5, 0) < strength(0.5, 1));
});

test('recordings are found by name, and only those of the chosen vehicle are fetched', async () => {
  const { there, strange } = sortClips(['ford-f150/horn.mp3', 'ford-f150/idle.mp3', 'ford-f150/Idle.wav', 'tesla/idle.mp3', 'readme.txt', 'honda-civic/engine_mid.mp3'], VEHICLES.map((v) => v.slug));
  assert.deepEqual(there, { 'ford-f150': ['idle', 'horn'], 'honda-civic': ['engine_mid'] });
  assert.deepEqual(strange, ['ford-f150/Idle.wav', 'tesla/idle.mp3', 'readme.txt']);
  const asked = [];
  const signals = [];
  const get = async (url, { signal }) => { asked.push(url); signals.push(signal); if (url.includes('horn')) return { ok: false }; return { ok: true, arrayBuffer: async () => new ArrayBuffer(4) }; };
  const recordings = new Recordings(there, get);
  assert.deepEqual(await recordings.of('toyota-camry'), {});
  assert.deepEqual(asked, [], 'nothing is asked for that is not there');
  const files = recordings.of('ford-f150');
  assert.equal(recordings.of('ford-f150'), files, 'once');
  assert.deepEqual(Object.keys(await files), ['idle'], 'a missing one is left out');
  assert.deepEqual(asked, ['./audio/ford-f150/idle.mp3', './audio/ford-f150/horn.mp3']);
  await recordings.of('honda-civic');
  assert.ok(signals[0].aborted, 'the last one is given up');
  assert.deepEqual(await new Recordings(there, async () => { throw new Error('offline'); }).of('ford-f150'), {});
});

test('the nearest two or three cars are heard, and keep their place', () => {
  const ear = { x: 0, z: 0 };
  const cars = [10, 30, 20, 200, 64, 31].map((x, id) => ({ id, x, z: 0 }));
  const ids = (list) => list.map(({ car }) => car.id);
  assert.deepEqual(ids(nearest(cars, ear, 3)), [0, 2, 1]);
  assert.deepEqual(ids(nearest(cars, ear, 3, (car) => car.id === 5)), [0, 2, 5], 'one that is heard is not dropped for a hair');
  assert.deepEqual(nearest([], ear, 3), []);
  assert.ok(doppler(20) > 1.04 && doppler(-20) < 0.96 && doppler(0) === 1 && doppler(400) <= 1.14);
});

test('sound goes from full to quiet to off and back, before there is any', () => {
  const sound = new Sound();
  sound.drive(vehicleOf('ford-f150'));
  sound.horn();
  sound.update({ dt: DT, car: { speed: 0, throttle: 0 }, running: true });
  const loud = sound.level;
  assert.equal(sound.next().name, 'quiet');
  assert.ok(sound.level > 0 && sound.level < loud * 0.5 && !sound.muted);
  assert.equal(sound.next().name, 'off');
  assert.ok(sound.muted && sound.level === 0);
  assert.equal(sound.next().name, 'full');
  assert.equal(sound.level, loud);
});
