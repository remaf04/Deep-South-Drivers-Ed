// Quick Drive: which road, which way and from where a Free Cruise starts, and the weather chosen for it. Pure logic.
import { layStops } from './stops.js';

const MILE = 1609.34;

/** The roads to choose from: [name, what is at its start, what is at its end]; s runs from the one to the other. */
export const ROADS = {
  us82: ['US-82', 'Dogwood Drive, Georgia', 'the Mississippi Delta'],
  'delta-hwy': ['Delta Highway', 'US-82', 'Pine Road'],
  'pine-rd': ['Pine Road', 'Delta Highway', 'Red Clay Road'],
  'red-clay-rd': ['Red Clay Road', 'Pine Road', 'County Road 12'],
  'county-12': ['County Road 12', 'Red Clay Road', 'the interstate'],
  interstate: ['Interstate', 'the Tennessee foothills', 'Peach Parkway, Georgia'],
  'peach-pkwy': ['Peach Parkway', 'the interstate', 'Mall Boulevard'],
  'mall-blvd': ['Mall Boulevard', 'Peach Parkway', 'Dogwood Drive'],
  'dogwood-dr': ['Dogwood Drive', 'Mall Boulevard', 'US-82'],
  'atl-connector': ['Interstate 20', 'Peach Parkway, Georgia', 'Downtown Atlanta'],
  'atl-c2-c3': ['Peachtree Street', '5th Street, Atlanta', 'Ponce de Leon Avenue'],
};
/** The shortcut into town: the place 'atlanta' on this road. */
export const DOWNTOWN = { road: 'atl-c2-c3', heading: 1, place: 'atlanta' };

/** Landmarks worth starting at: [id, name, road, from, to, only this way]. */
const LANDMARKS = [
  ['courthouse', 'Courthouse Square', 'us82', 110, 160],
  ['river-bridge', 'Mississippi River Bridge', 'us82', 1010, 1140],
  ['waffle-us82', 'Waffle Diner, US-82', 'us82', 1230, 1250],
  ['cotton', 'Delta Cotton Fields', 'us82', 1800, 2190],
  ['silos', 'Grain Silos', 'us82', 2220, 2244],
  ['juke', 'Miss Pearl\'s Juke Joint', 'delta-hwy', 510, 530],
  ['railroad', 'Railroad Crossing', 'delta-hwy', 632, 648],
  ['covered-bridge', 'Covered Bridge', 'red-clay-rd', 498, 526],
  ['main-street', 'Strip Mall and Main Street', 'red-clay-rd', 650, 850],
  ['peanuts', 'Boiled Peanuts Stand', 'county-12', 180, 192],
  ['clay-cuts', 'Red-Clay Cuts', 'county-12', 392, 588],
  ['rocket', 'Moon Rocket View', 'county-12', 600, 600, 1],
  ['waffle-county', 'Waffle Diner, County Road 12', 'county-12', 626, 646],
  ['rock-cuts', 'Foothill Rock Cuts', 'interstate', 1338, 1440],
  ['guitar', 'Neon Guitar', 'interstate', 1780, 1796],
  ['barn', 'Rock City Barn', 'interstate', 1910, 1934],
  ['tunnel', 'Smoky Gap Tunnel', 'interstate', 2070, 2165],
  ['peach', 'Peach Water Tower', 'peach-pkwy', 50, 74, -1],
  ['peach-plaza', 'Peach Plaza', 'peach-pkwy', 84, 172],
  ['dogwood-mall', 'Dogwood Mall', 'mall-blvd', 118, 222],
  ['skyline', 'Atlanta Skyline View', 'atl-connector', 860, 860, 1],
  ['downtown-exit', 'Exit to Downtown Atlanta', 'atl-connector', 790, 790, 1],
  ['atlanta', 'Start in Atlanta', 'atl-c2-c3', 40, 40],
  ['waffle-dogwood', 'Waffle Diner, Dogwood Drive', 'dogwood-dr', 212, 232],
];
const LEAD = 110; // m before a landmark, so that it comes into view
const EDGE = 34; // m clear of the junction at each end of a road

export const START = 'start'; // the place at which a road begins

const compass = (dx, dz) => (Math.abs(dx) > Math.abs(dz) ? (dx > 0 ? 'East' : 'West') : dz > 0 ? 'South' : 'North');

export class QuickDrive {
  constructor(net) {
    this.net = net;
    const stops = net.stops ?? layStops(net);
    /** Every road in both directions: { road, heading, side: 'East', name, from, to, miles }. */
    this.ways = Object.entries(ROADS).flatMap(([road, [name, start, end]]) => [1, -1].map((heading) => {
      const { points, length } = net.road[road];
      const [a, b] = [points[0], points.at(-1)];
      const side = compass((b.x - a.x) * heading, (b.z - a.z) * heading);
      return { road, heading, side, name: `${name} ${side}`, from: heading > 0 ? start : end, to: heading > 0 ? end : start, miles: length / MILE };
    }));
    this.places = [
      ...stops.map((stop) => ({ id: stop.id, name: stop.name, road: stop.road.id, from: stop.s, to: stop.s, stop, ways: [1, -1].filter((dir) => stop.serves(dir)) })),
      ...LANDMARKS.map(([id, name, road, from, to, only]) => ({ id, name, road, from, to, stop: null, ways: only ? [only] : [1, -1] })),
    ];
  }

  way(road, heading) { return this.ways.find((w) => w.road === road && w.heading === heading) ?? this.ways[0]; }

  /** Where to start on a road, in the order they come: { id, name, stop, miles }. The first is the start of the road. */
  along(road, heading) {
    const { length } = this.net.road[road];
    const far = (p) => (heading > 0 ? p.from : length - p.to) / MILE;
    return [
      { id: START, name: 'Start of the road', stop: null, road, heading, miles: 0 },
      ...this.places.filter((p) => p.road === road && p.ways.includes(heading)).map((p) => ({ id: p.id, name: p.name, stop: p.stop, road, heading, miles: far(p) })).sort((a, b) => a.miles - b.miles),
    ];
  }

  /** The places of the chosen road; or, for some words, all that match them, wherever they are. */
  search(words, road, heading) {
    const wanted = words.trim().toLowerCase().split(/\s+/).filter(Boolean);
    if (!wanted.length) return this.along(road, heading);
    const found = [];
    for (const place of this.places) {
      const kind = place.stop ? { gas: 'gas station fuel', welcome: 'welcome center', rest: 'rest area', overlook: 'scenic overlook' }[place.stop.kind] : 'landmark';
      const text = `${place.name} ${ROADS[place.road][0]} ${kind}`.toLowerCase();
      if (!wanted.every((w) => text.includes(w))) continue;
      const way = place.road === road && place.ways.includes(heading) ? heading : place.ways[0];
      found.push(this.along(place.road, way).find((p) => p.id === place.id));
    }
    return found;
  }

  /** What was chosen, put right where it no longer fits together: { road, heading, place }. */
  settle({ road, heading, place }) {
    const list = this.along(road, heading);
    return { road, heading, place: list.some((p) => p.id === place) ? place : START };
  }

  /** Where the car starts: { stop } or { road, s, dir }. */
  start(choice) {
    const { road, heading, place } = this.settle(choice);
    const p = this.places.find((o) => o.id === place);
    if (p?.stop) return { stop: p.stop };
    const { length } = this.net.road[road];
    const s = !p ? (heading > 0 ? 0 : length) : p.from === p.to ? p.from : heading > 0 ? p.from - LEAD : p.to + LEAD;
    return { road: this.net.road[road], s: Math.min(length - EDGE, Math.max(EDGE, s)), dir: heading };
  }
}

// ---------------------------------------------------------------- weather

/** cloud, rain and wet are 0..1; storm: with lightning. */
export const WEATHER = {
  sunny: { name: 'Sunny', cloud: 0, rain: 0, wet: 0 },
  cloudy: { name: 'Cloudy', cloud: 0.7, rain: 0, wet: 0 },
  after: { name: 'After rain', cloud: 0.22, rain: 0, wet: 0.8 },
  light: { name: 'Light rain', cloud: 0.8, rain: 0.35, wet: 0.6 },
  heavy: { name: 'Heavy rain', cloud: 0.92, rain: 0.85, wet: 1 },
  thunder: { name: 'Thunderstorm', cloud: 1, rain: 1, wet: 1, storm: true },
};
export const CHANGING = 'changing';
export const SKIES = { [CHANGING]: 'Changing', ...Object.fromEntries(Object.entries(WEATHER).map(([id, w]) => [id, w.name])) };

/** After each kind, what may come next; and how long each lasts, in s. */
const NEXT = { sunny: ['cloudy'], cloudy: ['sunny', 'light', 'light'], light: ['heavy', 'thunder', 'after'], heavy: ['light', 'after'], thunder: ['after'], after: ['sunny', 'cloudy'] };
const LASTS = { sunny: [90, 150], cloudy: [40, 70], light: [40, 70], heavy: [40, 60], thunder: [40, 60], after: [50, 80] };
const TOLD = 12; // s for which a driver is told about a wet road that stays wet
const STRIKES = [9, 24]; // s from one flash to the next
const FLASH = 0.9; // s for one to fade

const approach = (v, target, step) => v + Math.min(step, Math.max(-step, target - v));

export class Sky {
  constructor(choice, rng = Math.random) {
    this.rng = rng;
    this.choose(choice);
  }

  /** From now on; the sky takes a few seconds to follow. */
  choose(choice) {
    this.choice = choice;
    this.turn(choice === CHANGING ? this.now ?? 'sunny' : choice);
  }

  turn(id) {
    if (id !== this.now) this.told = 0;
    this.now = id;
    this.left = this.between(LASTS[id]);
    this.strike = this.between(STRIKES) / 2;
    this.lit = 0;
    this.thunder = [];
  }

  between([from, to]) { return from + (to - from) * this.rng(); }

  /** weather: { cloud, rain, wet, raining, flash }, as the hazards keep it; at once where the drive starts. */
  settle(weather) {
    const { cloud, rain, wet } = WEATHER[this.now];
    Object.assign(weather, { cloud, rain, wet, raining: rain > 0, flash: 0 });
    return weather;
  }

  /** Returns how loud a clap of thunder begins now, 0..1. */
  update(dt, weather) {
    if (this.choice === CHANGING && (this.left -= dt) <= 0) {
      const after = NEXT[this.now];
      this.turn(after[Math.min(after.length - 1, Math.floor(this.rng() * after.length))]);
    }
    const { cloud, rain, wet, storm } = WEATHER[this.now];
    weather.cloud = approach(weather.cloud, cloud, dt / 9);
    weather.rain = approach(weather.rain, rain, dt / 6);
    weather.wet = approach(weather.wet, wet, dt / (wet > weather.wet ? 6 : 25));
    weather.raining = weather.rain > 0.12;
    this.told = weather.raining ? this.told + dt : 0;
    let clap = 0;
    if (storm && (this.strike -= dt) <= 0) {
      this.strike = this.between(STRIKES);
      const far = this.rng();
      this.lit = 0.45 + 0.55 * (1 - far);
      this.thunder.push({ wait: 0.5 + far * 3, level: 1 - 0.6 * far });
    }
    this.lit = Math.max(0, this.lit - dt / FLASH);
    weather.flash = this.lit ** 2;
    for (const t of this.thunder) if ((t.wait -= dt) <= 0) clap = Math.max(clap, t.level);
    this.thunder = this.thunder.filter((t) => t.wait > 0);
    return clap;
  }

  /** Is a word about the wet road still news? */
  get news() { return this.told < TOLD; }
}
