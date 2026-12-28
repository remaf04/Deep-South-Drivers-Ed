// The vehicles of the garage, made ready from vehicles.config.js. Pure data, no rendering.
// CAR is the one the student drives; useVehicle() turns it into another.
import { CLASSES, VEHICLES as ENTRIES } from './vehicles.config.js';
import { lookOf } from './looks.js';

const G = 9.81;
export const HUB_HEIGHT = 0.05; // m above the chassis origin where the springs hang

/** How a vehicle sounds: its own numbers over those of its class. */
function voiceOf(id, kind, own = {}) {
  const usual = CLASSES[kind].audio;
  const audio = { ...usual, ...own };
  audio.recorded = { idle: audio.idle, ...usual.recorded, ...own.recorded };
  const falling = (list, least) => Array.isArray(list) && list.length >= least && list.every((r, i) => r > 0 && !(r >= list[i - 1]));
  const wrong = Object.keys(usual).find((key) => typeof usual[key] === 'number' && !(audio[key] >= 0 && audio[key] < Infinity))
    ?? (!falling(audio.gears, 1) ? 'gears' : null) ?? (audio.cvt && !(falling(audio.cvt, 2) && audio.cvt.length === 2) ? 'cvt' : null) ?? (!(audio.idle > 0 && audio.redline > audio.idle * 2) ? 'redline' : null);
  if (wrong) throw new Error(`vehicles.config.js: ${wrong} in the audio of ${id} can't be right`);
  return Object.freeze(audio);
}

/** An entry of vehicles.config.js with everything its class adds, and what follows from it. */
export function resolve(entry) {
  const { id, class: kind } = entry;
  if (!/^[a-z0-9]+(-[a-z0-9]+)*$/.test(id ?? '')) throw new Error(`vehicles.config.js: "${id}" can't be an id. Use small letters, digits and hyphens`);
  if (!Object.hasOwn(CLASSES, kind)) throw new Error(`vehicles.config.js: ${id} has no class out of ${Object.keys(CLASSES).join(', ')}`);
  const v = {
    name: id, blurb: '', filePath: `models/${id}.glb`, isTraffic: false, turn: 0, glass: 'clear', lacquer: false, castShadow: true, receiveShadow: true,
    ...CLASSES[kind], ...entry, audio: voiceOf(id, kind, entry.audio),
  };
  for (const key of Object.keys(CLASSES[kind])) if (key !== 'audio' && !(v[key] >= 0 && v[key] < Infinity)) throw new Error(`vehicles.config.js: ${key} of ${id} is ${v[key]}, not a number`);
  const { length, width, wheelbase, wheelRadius } = v;
  return Object.freeze({
    ...lookOf(v), ...v,
    slug: id, targetLength: v.targetLength ?? length,
    front: length / 2, half: width / 2, axle: wheelbase / 2,
    track: v.trackWidth ?? +({ sedan: 0.87, suv: 0.86, pickup: 0.85 }[kind] * width).toFixed(3),
    /** Chassis origin above the road at rest: the wheel, and the springs as far as the car's weight leaves them. */
    rideHeight: wheelRadius + v.suspensionRestLength - HUB_HEIGHT - G / (4 * v.suspensionStiffness),
    /** m that the driver sits further forward than in a sedan. */
    ahead: +(wheelbase / 2 - 1.38).toFixed(3),
  });
}

export const VEHICLES = ENTRIES.map(resolve);
for (const { slug } of VEHICLES) if (VEHICLES.filter((v) => v.slug === slug).length > 1) throw new Error(`vehicles.config.js: ${slug} is there twice`);

export const CLASS_NAMES = { pickup: 'Full-size pickups', sedan: 'Sedans', suv: 'Compact SUVs' };
/** Everyone starts in this one, and Story Mode always uses it. */
export const DEFAULT = 'toyota-camry';
export const vehicleOf = (slug) => VEHICLES.find((v) => v.slug === slug) ?? null;
/** As the player reads it: Toyota Camry (2021). */
export const titleOf = ({ name, year }) => (year ? `${name} (${year})` : name);

/** The student's vehicle. */
export const CAR = { ...vehicleOf(DEFAULT) };
/** Whatever is built or measured for the vehicle needs doing again afterwards: Vehicle.fit(), and fit() on a level's network. */
export function useVehicle(slug) { return Object.assign(CAR, vehicleOf(slug)); }

/** m that the vehicle is wider than an ordinary car: allowed over a parking space's street side. */
export const wider = () => Math.max(0, CAR.width - 1.9);
/** m added to a parallel parking space for the vehicle. */
export const longer = () => (CAR.class === 'pickup' ? 0.8 : 0);

// ---------------------------------------------------------------- everyone else's

/** What people drive in each state, by class. */
const SHARES = {
  MS: { pickup: 0.52, sedan: 0.25, suv: 0.23 },
  AL: { pickup: 0.46, sedan: 0.28, suv: 0.26 },
  TN: { pickup: 0.2, sedan: 0.42, suv: 0.38 },
  GA: { pickup: 0.17, sedan: 0.46, suv: 0.37 },
};
/** What other people drive: every vehicle there is. */
export const DRIVEN = [...VEHICLES];
/** One vehicle for a random number r in 0..1. */
export function pickVehicle(state, r) {
  let left = r;
  for (const [kind, share] of Object.entries(SHARES[state] ?? SHARES.GA)) {
    if (left < share) { const list = DRIVEN.filter((v) => v.class === kind); return list[Math.floor((left / share) * list.length)]; }
    left -= share;
  }
  return DRIVEN.at(-1);
}
/** What traffic needs to know about one. */
export const trafficKind = ({ slug, length, width }) => ({ kind: slug, length, width });
/** Factory colors, the common ones more often. */
export const PAINTS = ['#b9bdc1', '#f2f2ee', '#1b1e22', '#454b51', '#1f3c6b', '#971d22', '#f2f2ee', '#b9bdc1', '#454b51'];
