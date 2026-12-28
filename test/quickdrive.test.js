// Quick Drive: starts, weather, times of day, cameras, and what the device remembers of them.
import test from 'node:test';
import assert from 'node:assert/strict';
import './ten.js';
import { RoadNetwork } from '../src/network.js';
import { Traffic } from '../src/traffic.js';
import { Hazards } from '../src/hazards.js';
import { STEP } from '../src/physics.js';
import { CruiseTrip, cruiseScenario } from '../src/cruise.js';
import { CHANGING, QuickDrive, ROADS, SKIES, Sky, START, WEATHER } from '../src/quickdrive.js';
import { HOURS, nextHour, TIMES } from '../src/daylight.js';
import { BEHIND, FOV, mount, nextView, Orbit, viewFor, VIEWS } from '../src/views.js';
import { DEFAULTS, Settings } from '../src/settings.js';
import { CAR, useVehicle, VEHICLES } from '../src/garage.js';

const net = new RoadNetwork();
const quick = new QuickDrive(net);
const memory = (data = {}) => ({ data, getItem: (k) => data[k] ?? null, setItem(k, v) { data[k] = v; } });
/** The same numbers every time. */
const dice = (seed) => () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };

test('every road can be driven both ways, and says where it leads', () => {
  assert.deepEqual(Object.keys(ROADS).filter((id) => !net.road[id]), []);
  assert.equal(quick.ways.length, 22);
  for (const { road, side } of quick.ways) assert.notEqual(side, quick.way(road, -quick.ways.find((w) => w.road === road && w.side === side).heading).side, road);
  assert.equal(quick.way('us82', 1).name, 'US-82 West');
  assert.equal(quick.way('interstate', 1).name, 'Interstate East');
});

test('all nine stops can be chosen, and every place lies on its road in the order it comes', () => {
  assert.equal(quick.places.filter((p) => p.stop).length, 9);
  assert.equal(new Set(quick.places.map((p) => p.id)).size, quick.places.length);
  for (const { road, from, to, id } of quick.places) assert.ok(from <= to && from > 0 && to < net.road[road].length, id);
  for (const { road, heading } of quick.ways) {
    const list = quick.along(road, heading);
    assert.equal(list[0].id, START);
    for (let i = 1; i < list.length; i++) assert.ok(list[i].miles >= list[i - 1].miles, `${road} ${heading}`);
  }
});

test('the landmarks are where the map has them', () => {
  const at = (id) => quick.places.find((p) => p.id === id);
  for (const { kind, road, s } of net.land.sites) {
    const place = quick.places.find((p) => p.road === road && !p.stop && s >= p.from - 1 && s <= p.to + 1);
    if (['juke', 'silos', 'waffle', 'peanuts', 'barn', 'guitar'].includes(kind)) assert.ok(place, `${kind} on ${road}`);
  }
  assert.deepEqual([at('tunnel').from, at('tunnel').to], [net.land.tunnel.from, net.land.tunnel.to]);
});

test('every start puts the car in a lane of that road or in the stop, facing the right way', () => {
  for (const { road, heading, name } of quick.ways) {
    for (const { id } of quick.along(road, heading)) {
      const pose = new CruiseTrip(net, cruiseScenario(quick.start({ road, heading, place: id }))).startPose;
      const stop = net.stops.find((s) => s.id === id);
      if (stop) { assert.ok(stop.parks(pose.x, pose.z), id); continue; }
      const at = net.locate(pose.x, pose.z, { x: pose.dx, z: pose.dz });
      assert.deepEqual([at?.road, at?.dir], [road, heading], `${name}, ${id}`);
      const { work } = net.road[road];
      if (work && heading > 0) assert.ok(at.s < work.line || at.s > work.end, `${name}, ${id} is clear of the road work`);
    }
  }
  const usual = new CruiseTrip(net, cruiseScenario()).startPose;
  assert.deepEqual(new CruiseTrip(net, cruiseScenario(quick.start(DEFAULTS))).startPose, usual, 'it still begins at the Mississippi Welcome Center');
});

test('a landmark is still ahead when the drive starts', () => {
  for (const id of ['river-bridge', 'covered-bridge', 'tunnel', 'guitar', 'silos']) {
    const { road, from, to } = quick.places.find((p) => p.id === id);
    assert.ok(quick.start({ road, heading: 1, place: id }).s < from - 60, id);
    assert.ok(quick.start({ road, heading: -1, place: id }).s > to + 60, id);
  }
});

test('search looks through all roads, by name, road or kind', () => {
  const ids = (words) => quick.search(words, 'us82', 1).map((p) => p.id);
  assert.deepEqual(ids('  '), quick.along('us82', 1).map((p) => p.id));
  assert.deepEqual(ids('WAFFLE'), ['waffle-us82', 'waffle-county', 'waffle-dogwood']);
  assert.deepEqual(ids('gas'), ['delta-fuel', 'county-fuel', 'peach-fuel']);
  assert.deepEqual(ids('interstate tunnel'), ['tunnel']);
  assert.deepEqual(ids('zzz'), []);
  assert.equal(quick.search('rest area', 'us82', 1)[0].heading, -1, 'the rest area is on the westbound side');
  for (const p of quick.search('a', 'us82', 1)) assert.deepEqual(quick.settle({ road: p.road, heading: p.heading, place: p.id }).place, p.id);
});

test('another road or direction keeps the place only if it is there', () => {
  assert.equal(quick.settle({ road: 'us82', heading: -1, place: 'river-bridge' }).place, 'river-bridge');
  assert.equal(quick.settle({ road: 'pine-rd', heading: 1, place: 'river-bridge' }).place, START);
  assert.equal(quick.settle({ road: 'interstate', heading: -1, place: 'tn-welcome' }).place, START, 'not across the median');
});

// ---------------------------------------------------------------- weather

const blank = () => ({ cloud: 0, rain: 0, wet: 0, raining: false, flash: 0 });

test('chosen weather is there at once and stays', () => {
  for (const id of Object.keys(WEATHER)) {
    const sky = new Sky(id, dice(5));
    const weather = sky.settle(blank());
    for (let i = 0; i < 60 * 200; i++) sky.update(STEP, weather);
    const { cloud, rain, wet } = WEATHER[id];
    assert.deepEqual([weather.cloud, weather.rain, weather.wet, weather.raining], [cloud, rain, wet, rain > 0], id);
  }
});

test('lightning and thunder come with a thunderstorm only, the light before the sound', () => {
  for (const id of Object.keys(WEATHER)) {
    const sky = new Sky(id, dice(9));
    const weather = sky.settle(blank());
    let [flashes, claps, lit] = [0, 0, false];
    for (let i = 0; i < 60 * 120; i++) {
      const clap = sky.update(STEP, weather);
      if (weather.flash > 0.1 && !lit) flashes++;
      lit = weather.flash > 0.1;
      if (clap) { claps++; assert.ok(flashes >= claps && clap <= 1); }
      assert.ok(weather.flash >= 0 && weather.flash <= 1);
    }
    if (id === 'thunder') assert.ok(claps >= 4 && claps <= 14, `${claps} in two minutes`); else assert.equal(flashes + claps, 0, id);
  }
});

test('changing weather changes, smoothly, and has rain and sun within ten minutes', () => {
  assert.equal(Object.keys(SKIES)[0], CHANGING);
  for (const seed of [3, 77, 1234]) {
    const sky = new Sky(CHANGING, dice(seed));
    const weather = sky.settle(blank());
    assert.equal(sky.now, 'sunny');
    const seen = new Set();
    let last = { ...weather };
    for (let i = 0; i < 60 * 600; i++) {
      sky.update(STEP, weather);
      seen.add(sky.now);
      for (const k of ['cloud', 'rain', 'wet']) assert.ok(Math.abs(weather[k] - last[k]) < 0.01, k);
      last = { ...weather };
    }
    assert.ok(seen.has('sunny') && seen.has('light') && seen.size >= 4, [...seen].join());
  }
});

test('in a drive: rain makes the road slippery, and is news only at first', () => {
  const hazards = new Hazards(net, new Traffic(net));
  const p = net.lanePose(net.road.us82, 1700, 1, 0);
  const player = { x: p.x, z: p.z, dx: p.dx, dz: p.dz, speed: 0, signal: null, place: net.locate(p.x, p.z, { x: p.dx, z: p.dz }) };
  const go = (seconds) => { for (let i = 0; i < seconds * 60; i++) hazards.update(STEP, player); };
  hazards.sky = new Sky('heavy', dice(5));
  hazards.reset(null);
  assert.equal(hazards.weather.raining, true);
  const { grip } = hazards;
  go(1);
  assert.equal(hazards.advice(player.place, 55, 50)?.kind, 'rain');
  go(20);
  assert.notEqual(hazards.advice(player.place, 55, 50)?.kind, 'rain');
  hazards.sky = null;
  hazards.reset(null);
  assert.ok(hazards.grip > grip);
  go(1);
  assert.equal(hazards.weather.rain, 0, 'the tests keep their own weather');
});

// ---------------------------------------------------------------- light and cameras

test('four times of day, one after the other', () => {
  assert.deepEqual(HOURS, ['morning', 'noon', 'evening', 'night']);
  assert.deepEqual(HOURS.map(nextHour), ['noon', 'evening', 'night', 'morning']);
  assert.deepEqual(HOURS.filter((id) => TIMES[id].night), ['night']);
  const height = ({ way: [x, y, z] }) => y / Math.hypot(x, y, z);
  for (const id of ['morning', 'evening']) assert.ok(height(TIMES[id]) < 0.4 && height(TIMES.noon) > 0.6);
  assert.ok(TIMES.morning.way[0] > 0 && TIMES.evening.way[0] < 0, 'up in the east, down in the west');
});

test('the camera button goes round every view, and leaves Orbit out of a test', () => {
  const round = (free) => { const all = ['chase']; while (all.length < 9) { const next = nextView(all.at(-1), free); if (next === 'chase') break; all.push(next); } return all; };
  assert.deepEqual(round(true), Object.keys(VIEWS));
  assert.deepEqual(round(false), Object.keys(VIEWS).filter((v) => v !== 'orbit'));
  assert.equal(viewFor('orbit', false), 'chase');
  assert.equal(viewFor('orbit', true), 'orbit');
  assert.equal(nextView('orbit', false), 'cockpit');
  for (const v of Object.keys(VIEWS)) assert.ok(FOV[v] > 50);
  assert.ok(BEHIND.wide.back > BEHIND.chase.back);
});

test('hood and bumper cameras see out of every vehicle, and past it over each shoulder', () => {
  for (const { slug } of VEHICLES) {
    useVehicle(slug);
    const hood = mount('hood');
    assert.ok(hood.x < CAR.front && hood.y > CAR.shape.hood[0] + 0.2 && hood.y < CAR.height, slug);
    assert.ok(mount('bumper').x > CAR.front, slug);
    for (const view of ['hood', 'bumper']) {
      assert.ok(mount(view, 1.2).z < -CAR.half, 'to the left');
      assert.ok(mount(view, -1.2).z > CAR.half, 'to the right');
    }
  }
  useVehicle(DEFAULTS.vehicle);
});

test('Orbit turns with a drag, comes closer with a pinch and never goes underground', () => {
  const orbit = new Orbit();
  const { yaw, pitch, away } = orbit;
  orbit.drag(1, 50, 50, 1000);
  assert.equal(orbit.yaw, yaw, 'no finger down');
  orbit.press(1, 100, 100);
  orbit.drag(1, 200, 100, 1000);
  assert.ok(orbit.yaw !== yaw && orbit.pitch === pitch);
  orbit.drag(1, 200, -5000, 1000);
  assert.ok(orbit.at(0).y > 0);
  orbit.drag(1, 200, 9000, 1000);
  assert.ok(orbit.pitch < Math.PI / 2);
  orbit.press(2, 200, 8800);
  orbit.drag(2, 200, 8600, 1000);
  assert.ok(orbit.away < away);
  for (let i = 0; i < 50; i++) orbit.zoom(0.5);
  assert.ok(orbit.away > 4);
  orbit.release(1);
  orbit.letGo();
  assert.equal(orbit.fingers.size, 0);
});

// ---------------------------------------------------------------- remembered

test('the choices are kept on the device, and nonsense is not', () => {
  const store = memory();
  const s = new Settings(store);
  let told = 0;
  s.onChange = () => told++;
  s.setAll({ road: 'county-12', heading: -1, place: 'peanuts', time: 'evening', weather: 'thunder', view: 'wide' });
  s.setAll({ road: 'nowhere', heading: 0, time: 'teatime', weather: 'toString', view: 'constructor' });
  const { road, heading, place, time, weather, view } = new Settings(store).values;
  assert.deepEqual([road, heading, place, time, weather, view], ['county-12', -1, 'peanuts', 'evening', 'thunder', 'wide']);
  assert.ok(told <= 1);
});

test('someone who had chosen night before still gets it', () => {
  const store = memory({ settings: JSON.stringify({ night: true }) });
  assert.equal(new Settings(store).values.time, 'night');
  store.data.settings = JSON.stringify({ night: true, time: 'noon' });
  assert.equal(new Settings(store).values.time, 'noon');
  assert.equal(new Settings(memory()).values.time, 'noon');
});
