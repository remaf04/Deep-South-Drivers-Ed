// What the player has set, kept on the device: voice, volumes, steering feel, text size, day or night, the car, the radio
// station, the camera, motion blur and light bloom, the driver's arms, driving tips, and where, when and in what weather a Free Cruise starts.
// Pure logic; storage is anything with getItem, setItem and removeItem, such as localStorage.
import { HOURS } from './daylight.js';
import { DEFAULT, vehicleOf } from './garage.js';
import { ROADS, SKIES } from './quickdrive.js';
import { VIEWS } from './views.js';
import { DIAL, OFF } from './songs.js';

const KEY = 'settings';
const OLD_FPS = 'show-frame-rate'; // where the frame rate choice was kept before there were settings

export const DEFAULTS = Object.freeze({ voice: true, sounds: 1, speech: 1, steering: 'normal', text: 'normal', fps: false, blur: false, bloom: false, night: false, tips: true, arms: true, vehicle: DEFAULT, radio: OFF, road: 'us82', heading: 1, place: 'ms-welcome', time: 'noon', weather: 'changing', view: 'chase' });

/** keys: how fast the arrow keys turn the wheels; curve: how the on-screen wheel answers near its middle. Full lock is the same for all. */
export const STEERING = {
  gentle: { keys: 0.7, curve: 1.6 },
  normal: { keys: 1, curve: 1.25 },
  quick: { keys: 1.4, curve: 1 },
};

const share = (v) => typeof v === 'number' && v >= 0 && v <= 1;
const flag = (v) => typeof v === 'boolean';
const VALID = { voice: flag, sounds: share, speech: share, steering: (v) => Object.hasOwn(STEERING, v), text: (v) => v === 'normal' || v === 'large', fps: flag, blur: flag, bloom: flag, night: flag, tips: flag, arms: flag, vehicle: (v) => typeof v === 'string' && !!vehicleOf(v), radio: (v) => DIAL.includes(v),
  road: (v) => Object.hasOwn(ROADS, v), heading: (v) => v === 1 || v === -1, place: (v) => typeof v === 'string', time: (v) => HOURS.includes(v), weather: (v) => Object.hasOwn(SKIES, v), view: (v) => Object.hasOwn(VIEWS, v) };

export class Settings {
  /** onChange(settings) fires after every change. */
  constructor(storage = null, onChange = () => {}) {
    this.storage = storage;
    this.onChange = onChange;
    let saved = null;
    let fps = false;
    try {
      saved = JSON.parse(storage?.getItem(KEY) ?? 'null');
      fps = !saved && !!storage?.getItem(OLD_FPS);
    } catch { /* unreadable or switched off: the defaults */ }
    this.values = { ...DEFAULTS, fps };
    for (const [name, ok] of Object.entries(VALID)) if (ok(saved?.[name])) this.values[name] = saved[name];
    if (saved?.night === true && saved.time === undefined) this.values.time = 'night'; // chosen before there were more times of day
  }

  get steering() { return STEERING[this.values.steering]; }

  set(name, value) { this.setAll({ [name]: value }); }

  /** Several at once, as one change. */
  setAll(values) {
    const changed = Object.entries(values).filter(([name, value]) => VALID[name]?.(value) && this.values[name] !== value);
    if (!changed.length) return;
    Object.assign(this.values, Object.fromEntries(changed));
    this.save();
  }

  reset() {
    this.values = { ...DEFAULTS };
    this.save();
  }

  save() {
    try {
      this.storage?.setItem(KEY, JSON.stringify(this.values));
      this.storage?.removeItem(OLD_FPS);
    } catch { /* kept until the page closes */ }
    this.onChange(this);
  }
}
