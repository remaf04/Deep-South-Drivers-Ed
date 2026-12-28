// What a freight train is made of, how it is painted and when it sounds its horn. Pure logic, no rendering.
import { dice } from './songs.js';

/** m; color: hex. Sizes are those of real North American equipment, nose or front end towards +x. */
export const TRAIN_CONFIG = {
  speed: 24, // m/s, 54 mph
  gap: 1.1, // between one car's end and the next, over the couplers
  width: 3.1,
  lead: 18, // s from the first flash until the nose is on the road
  engines: 2,
  cars: 9, // behind the engines
  engine: { length: 22.4, high: 4.85, deck: 1.65, hood: 1.95, wheel: 0.53, axles: 3 }, // six axles, like an SD70
  cargo: { // share: how often each is drawn
    boxcar: { length: 17.2, high: 4.75, share: 0.28, tones: ['#7a3527', '#5f4a38', '#8b8478', '#3f5f47', '#a07a3a', '#33465c'] },
    hopper: { length: 17.9, high: 4.7, share: 0.28, tones: ['#9b978e', '#8a857b', '#b1aba0', '#7d6f62'] },
    tank: { length: 18.2, high: 4.6, share: 0.18, tones: ['#e6e6e1', '#26282b', '#26282b', '#cfcdc4'] },
    well: { length: 21.6, high: 6.15, share: 0.26, tones: ['#8a5a2c', '#6d3a2c', '#8c8a84'] }, // two containers, one on the other
  },
  containers: { long: [12.19, 16.15], high: 2.86, wide: 2.55, tones: ['#1f6a45', '#e4dfd2', '#a83327', '#2a5488', '#c96a24', '#8d9296'] },
  liveries: { // colors as measured in the videos' stills; no railroad's name or emblem
    black: { hood: '#26282c', cab: '#26282c', stripe: '#eceae4', sill: '#d9d7d0', frame: '#303133', steps: '#e0a51c', name: '#eceae4' },
    red: { hood: '#26282e', cab: '#d5311f', stripe: '#ece8dc', sill: '#e0a51c', frame: '#303133', steps: '#e8b01e', name: '#eceae4' },
  },
  lights: { head: '#fff1cf', ditch: '#ffe9b8', blink: 1.1 }, // blink: Hz, the ditch lights in turn while the horn sounds
};

/**
 * The horn for a public crossing: two long, a short and a long, the last one held until the nose is on the road.
 * [s before the nose gets there: from, to]
 */
export const HORN = [[15.5, 12.6], [11.4, 8.5], [7.4, 6.5], [5.3, -0.4]];
/** Hz of a five-chime horn: a major sixth chord. */
export const CHIME = [311, 370, 415, 494, 622];
/** Is it sounding, ahead s before the nose gets to the road? */
export const sounding = (ahead) => HORN.some(([from, to]) => ahead <= from && ahead > to);

/** pick: 0..1. The same number always makes the same train: [{ kind, livery, tone, length, boxes }] from the front. */
export function consist(pick) {
  const { engines, cars, engine, cargo, containers, liveries } = TRAIN_CONFIG;
  const roll = dice(1 + Math.floor(pick * 9973));
  const names = Object.keys(liveries);
  const livery = names[Math.floor(roll() * names.length)];
  const list = Array.from({ length: engines }, () => ({ kind: 'engine', livery, tone: '#ffffff', length: engine.length, boxes: [] }));
  const choose = (from) => from[Math.floor(roll() * from.length)];
  const kinds = Object.keys(cargo);
  const deck = [...kinds]; // every kind turns up once; the rest by its share
  while (deck.length < cars) {
    let left = roll();
    deck.push(kinds.find((k) => (left -= cargo[k].share) <= 0) ?? 'boxcar');
  }
  for (let i = deck.length - 1; i > 0; i--) { const j = Math.floor(roll() * (i + 1)); [deck[i], deck[j]] = [deck[j], deck[i]]; }
  for (const kind of deck.slice(0, cars)) {
    const { length, tones } = cargo[kind];
    const boxes = kind === 'well' ? [0, 1].map((k) => ({ long: k ? choose(containers.long) : containers.long[0], tone: choose(containers.tones) })) : [];
    list.push({ kind, livery, tone: choose(tones), length, boxes });
  }
  let at = 0;
  for (const car of list) { car.behind = at + car.length / 2; at += car.length + TRAIN_CONFIG.gap; } // from the nose to its middle
  return list;
}

/** m from the nose to the tail. */
export const lengthOf = (list) => (list.length ? list.at(-1).behind + list.at(-1).length / 2 : 0);
