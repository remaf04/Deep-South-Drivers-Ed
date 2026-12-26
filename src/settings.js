// What the player has set: voice, volumes, steering feel, text size, day or night, the car and the radio station, kept on the device.
// Pure logic; storage is anything with getItem, setItem and removeItem, such as localStorage.
import { DEFAULT, vehicleOf } from './garage.js';
import { DIAL, OFF } from './songs.js';

const KEY = 'settings';
const OLD_FPS = 'show-frame-rate'; // where the frame rate choice was kept before there were settings

export const DEFAULTS = Object.freeze({ voice: true, sounds: 1, speech: 1, steering: 'normal', text: 'normal', fps: false, night: false, vehicle: DEFAULT, radio: OFF });

/** keys: how fast the arrow keys turn the wheels; curve: how the on-screen wheel answers near its middle. Full lock is the same for all. */
export const STEERING = {
  gentle: { keys: 0.7, curve: 1.6 },
  normal: { keys: 1, curve: 1.25 },
  quick: { keys: 1.4, curve: 1 },
};

const share = (v) => typeof v === 'number' && v >= 0 && v <= 1;
const flag = (v) => typeof v === 'boolean';
const VALID = { voice: flag, sounds: share, speech: share, steering: (v) => Object.hasOwn(STEERING, v), text: (v) => v === 'normal' || v === 'large', fps: flag, night: flag, vehicle: (v) => typeof v === 'string' && !!vehicleOf(v), radio: (v) => DIAL.includes(v) };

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
  }

  get steering() { return STEERING[this.values.steering]; }

  set(name, value) {
    if (!VALID[name]?.(value) || this.values[name] === value) return;
    this.values[name] = value;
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
