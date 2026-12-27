// What the inside of each vehicle looks like: colors, dashboard, screen, console, gear selector, wheel and seats.
// src/dashboards.js draws them. A vehicle that isn't here gets the plain interior of its class (src/cabin.js).
// Sizes in metres. Of the dashboard: [across the car from its middle, up from the ground of a sedan].
// Of the screen and what is around it: from the middle of the screen. Of the climate panel: from the middle of the panel.

const BLACK = { cloth: '#34373b', edge: '#2a2d30', upper: '#2b2e31', lower: '#2b2e31', soft: '#25282b', lining: '#b9b7b0', pillar: '#a9a79f', door: '#2e3134', panel: '#383b3f' };

/** Two knobs on a standing screen, one to each side. */
const KNOBS = [[-0.152, -0.03, 0.012], [0.152, -0.03, 0.012]];
/** Buttons down both sides of a standing screen. */
const KEYS = [-0.153, 0.153].flatMap((x) => [0.052, 0.026, 0, -0.026].map((y) => [x, y, 0.022, 0.009]));
const row = (from, to, y, n, w = 0.02, h = 0.01) => Array.from({ length: n }, (_, i) => [from + ((to - from) * i) / (n - 1), y, w, h]);

export const COCKPITS = {
  'honda-accord': {
    trim: { ...BLACK, cloth: '#98948a', edge: '#87837a', lower: '#96928a', panel: '#96928a' },
    dash: {
      strip: 'wood', y: [0.79, 0.735, 0.605], line: 'under',
      vents: [{ x: -0.695, y: 0.764, w: 0.13, h: 0.048 }, { x: 0.7, y: 0.764, w: 0.13, h: 0.048 }],
    },
    screen: { look: 'accord', stand: true, side: 0.045, keys: KEYS, knobs: [[-0.153, -0.055, 0.012], [0.153, -0.055, 0.012]] },
    climate: { vents: [{ x: -0.066, y: 0.062, w: 0.118, h: 0.036 }, { x: 0.066, y: 0.062, w: 0.118, h: 0.036 }], knobs: [[-0.09, 0.008, 0.017], [0, 0.008, 0.017], [0.09, 0.008, 0.017]], keys: [...row(-0.06, -0.03, 0.008, 2), ...row(0.03, 0.06, 0.008, 2)], bright: true },
    start: '#c4161c',
    console: { width: 0.23, rails: true, lid: '#96928a' },
    gear: 'lever',
    wheel: { hub: [0.135, 0.1, 0.105], low: 'legs' },
    seat: { pleats: 5, along: true },
  },
  'honda-civic': {
    trim: { ...BLACK, cloth: '#2b2d30', edge: '#232528' },
    dash: { strip: 'mesh', y: [0.782, 0.732, 0.61], line: 'under' },
    screen: { look: 'civic', stand: true, side: 0.038, knobs: KNOBS, keys: row(-0.09, 0.09, -0.083, 6, 0.014, 0.004) },
    climate: { knobs: [[-0.085, 0.045, 0.019], [0, 0.045, 0.019], [0.085, 0.045, 0.019]], keys: [...row(-0.055, -0.03, 0.045, 2, 0.014), ...row(0.03, 0.055, 0.045, 2, 0.014)], tray: true, bright: true },
    console: { width: 0.23, cups: true, gloss: true },
    gear: 'lever',
    wheel: { hub: [0.125, 0.11, 0.105], low: 'single' },
    seat: { stripes: '#7e8184', pleats: 0 },
  },
  'honda-cr-v': {
    trim: { ...BLACK, lining: '#35383b', pillar: '#3a3d40', cloth: '#2c2e31', edge: '#26282b' },
    dash: { strip: 'mesh', y: [0.785, 0.738, 0.6], line: 'both', vents: [{ x: -0.735, y: 0.762, w: 0.06, h: 0.04 }, { x: 0.735, y: 0.762, w: 0.06, h: 0.04 }] },
    screen: { look: 'crv', stand: true, side: 0.034, knobs: [[-0.149, -0.02, 0.012]], keys: [[-0.149, 0.04, 0.014, 0.01], [-0.149, 0.016, 0.014, 0.01], ...row(-0.09, 0.09, -0.083, 6, 0.014, 0.004)] },
    climate: { knobs: [[-0.085, 0.045, 0.018], [0, 0.045, 0.018], [0.085, 0.045, 0.018]], keys: [...row(-0.055, -0.03, 0.045, 2, 0.014), ...row(0.03, 0.055, 0.045, 2, 0.014)], tray: true, gloss: true, bright: true },
    start: '#c4161c',
    console: { width: 0.26, high: true, rails: true, gloss: true, lid: '#5d5c58' },
    gear: 'lever',
    wheel: { hub: [0.125, 0.11, 0.105], low: 'single', bright: true },
    seat: { stitch: '#b3261e', pleats: 3 },
  },
  'toyota-rav4': {
    trim: { ...BLACK, cloth: '#5c5e60', edge: '#8f8d87', lower: '#969389', door: '#6f6e69', panel: '#8a8882' },
    dash: { strip: 'pad', y: [0.79, 0.665, 0.6], line: 'over', vents: [{ x: -0.7, y: 0.795, w: 0.1, h: 0.04 }, { x: 0.7, y: 0.795, w: 0.1, h: 0.04 }] },
    screen: { look: 'rav4', stand: true, side: 0.045, keys: KEYS, knobs: [[-0.153, -0.055, 0.011], [0.153, -0.055, 0.011]], bright: true },
    climate: { vents: [{ x: -0.09, y: 0.075, w: 0.1, h: 0.028 }, { x: 0.09, y: 0.075, w: 0.1, h: 0.028 }], knobs: [[-0.105, 0.018, 0.027], [0.105, 0.018, 0.027]], show: [0, 0.024, 0.14, 0.02], keys: [...row(-0.06, 0.06, 0.002, 6, 0.014, 0.008), ...row(-0.05, 0.05, -0.03, 4)], tray: true },
    start: '#2b66b8',
    console: { width: 0.29, rails: true, dial: true, wide: true },
    gear: 'lever',
    wheel: { hub: [0.15, 0.1, 0.12], low: 'shield' },
    seat: { pleats: 3, bolster: true },
  },
  'toyota-camry': {
    trim: { ...BLACK, cloth: '#918d85', edge: '#7f7b73', lower: '#2b2e31', panel: '#948f87' },
    dash: { strip: 'plain', y: [0.782, 0.735, 0.6], line: 'none', sweep: '#948f87', vents: [{ x: -0.7, y: 0.768, w: 0.12, h: 0.044 }, { x: 0.71, y: 0.768, w: 0.11, h: 0.044 }] },
    screen: { look: 'camry', stand: true, side: 0.045, keys: KEYS, knobs: [[-0.153, -0.055, 0.011], [0.153, -0.055, 0.011]], gloss: true },
    climate: { vents: [{ x: -0.07, y: 0.068, w: 0.1, h: 0.026, slant: 0.02 }, { x: 0.07, y: 0.068, w: 0.1, h: 0.026, slant: -0.02 }], knobs: [[-0.1, 0.018, 0.012], [0.1, 0.018, 0.012]], keys: [...row(-0.06, 0.06, 0.026, 5, 0.018, 0.009), ...row(-0.06, 0.06, 0.004, 5, 0.018, 0.009)], gloss: true, tray: true },
    console: { width: 0.25, cups: true, gloss: true, lid: '#918d85' },
    gear: 'lever',
    wheel: { hub: [0.145, 0.1, 0.115], low: 'shield' },
    seat: { pleats: 4 },
  },
  'toyota-corolla': {
    trim: { ...BLACK, cloth: '#2f3134', edge: '#292b2e' },
    dash: { strip: 'pad', y: [0.79, 0.7, 0.6], line: 'over', vents: [{ x: -0.7, y: 0.768, w: 0.1, h: 0.04 }, { x: 0.71, y: 0.768, w: 0.1, h: 0.04 }] },
    screen: { look: 'corolla', stand: true, side: 0.045, keys: KEYS, knobs: [[-0.153, -0.055, 0.011], [0.153, -0.055, 0.011]], gloss: true },
    climate: { vents: [{ x: -0.075, y: 0.075, w: 0.09, h: 0.026 }, { x: 0.075, y: 0.075, w: 0.09, h: 0.026 }], knobs: [[-0.105, 0.032, 0.013], [0.105, 0.032, 0.013]], show: [0, 0.036, 0.16, 0.018], keys: row(-0.07, 0.07, 0.016, 7, 0.012, 0.006), gloss: true, tray: true, slim: true },
    start: '#2b66b8',
    console: { width: 0.22, cups: true, rails: true },
    gear: 'lever',
    wheel: { hub: [0.14, 0.1, 0.11], low: 'legs', plain: true },
    seat: { pleats: 2 },
  },
  'chevrolet-equinox': {
    trim: { ...BLACK, cloth: '#303236', edge: '#25272a', pillar: '#c0c0bc', lining: '#c6c5c0' },
    dash: { strip: 'plain', y: [0.79, 0.74, 0.6], line: 'none', glove: true, vents: [{ x: -0.7, y: 0.762, w: 0.09, h: 0.056 }, { x: 0.69, y: 0.755, w: 0.14, h: 0.052, slant: 0.012 }] },
    screen: { look: 'equinox', side: 0.02, vents: [{ x: -0.182, y: -0.005, w: 0.036, h: 0.15, slant: -0.022, up: true }, { x: 0.182, y: -0.005, w: 0.036, h: 0.15, slant: 0.022, up: true }], keys: row(-0.075, 0.075, -0.1, 7, 0.014, 0.008), knobs: [[0, -0.103, 0.009]], low: 0.035 },
    climate: { knobs: [[-0.095, 0.016, 0.019], [0.095, 0.016, 0.019]], keys: [...row(-0.045, 0.045, 0.026, 4), ...row(-0.045, 0.045, 0.006, 4)], tray: true, bright: true },
    console: { width: 0.24, cups: true, rails: true },
    gear: 'lever',
    wheel: { hub: [0.14, 0.09, 0.11], low: 'shield' },
    seat: { quilt: '#1e2023' },
  },
  'ford-f150': {
    trim: { ...BLACK, cloth: '#a58a68', edge: '#917858', lower: '#9d8260', lining: '#b9a484', pillar: '#b09a79', door: '#33302d', panel: '#9d8260', bright: '#9a9891' },
    dash: { strip: 'wood', y: [0.735, 0.7, 0.575], line: 'none', glove: true, vents: [{ x: -0.72, y: 0.752, w: 0.056, h: 0.115, frame: 0.014 }, { x: 0.72, y: 0.752, w: 0.056, h: 0.115, frame: 0.014 }] },
    screen: { look: 'f150',
      stack: '#24272a', width: 0.42, side: 0.004, low: 0.165, vents: [{ x: -0.177, y: -0.005, w: 0.042, h: 0.135, frame: 0.013 }, { x: 0.177, y: -0.005, w: 0.042, h: 0.135, frame: 0.013 }],
      knobs: [[-0.105, -0.115, 0.017], [0.105, -0.115, 0.017], [-0.105, -0.185, 0.017], [0.105, -0.185, 0.017]], keys: [...row(-0.06, 0.06, -0.106, 5), ...row(-0.06, 0.06, -0.126, 5), ...row(-0.06, 0.06, -0.176, 5), ...row(-0.06, 0.06, -0.196, 5)], cheeks: true,
    },
    console: { bench: '#9d8260', cups: true },
    gear: 'column',
    wheel: { hub: [0.15, 0.12, 0.115], low: 'plate', bright: true },
    seat: { pleats: 1, stitch: '#cdb68f' },
  },
  'chevrolet-silverado-1500': {
    trim: { ...BLACK, cloth: '#2f3235', edge: '#292b2e', pillar: '#bdbdb9', lining: '#c4c3be', bright: '#8c9092' },
    dash: { strip: 'plain', y: [0.745, 0.735, 0.575], line: 'none', glove: 'two', vents: [{ x: -0.72, y: 0.75, w: 0.044, h: 0.1 }, { x: 0.735, y: 0.75, w: 0.044, h: 0.1 }] },
    screen: { look: 'silverado',
      stack: '#1d2022', width: 0.42, side: 0.006, low: 0.17, vents: [{ x: -0.176, y: -0.01, w: 0.034, h: 0.13, up: true }, { x: 0.176, y: -0.01, w: 0.034, h: 0.13, up: true }],
      knobs: [[-0.115, -0.105, 0.012], [0.115, -0.105, 0.012], [-0.11, -0.16, 0.019], [0, -0.16, 0.016], [0.11, -0.16, 0.019]], keys: [...row(-0.08, 0.08, -0.105, 6), ...row(-0.07, -0.045, -0.16, 2), ...row(0.045, 0.07, -0.16, 2), ...row(-0.08, 0.08, -0.21, 6)], rim: true,
    },
    console: { bench: '#2f3235', cups: true, tray: true },
    gear: 'column',
    wheel: { hub: [0.14, 0.12, 0.11], low: 'legs', wide: true },
    seat: { pleats: 2, weave: true },
  },
  'ram-1500': {
    trim: { ...BLACK, cloth: '#85878a', edge: '#2d3033', panel: '#3b3e42', pillar: '#4a4d50', lining: '#5a5d60' },
    dash: { strip: 'plain', y: [0.76, 0.715, 0.585], line: 'under', glove: true, vents: [{ x: -0.725, y: 0.752, w: 0.056, h: 0.1 }, { x: 0.725, y: 0.752, w: 0.056, h: 0.1 }] },
    screen: { look: 'ram',
      stack: '#222528', width: 0.43, side: 0.006, low: 0.155, round: 0.045, vents: [{ x: -0.178, y: -0.005, w: 0.046, h: 0.125, thin: true }, { x: 0.178, y: -0.005, w: 0.046, h: 0.125, thin: true }],
      knobs: [[-0.115, -0.1, 0.0115], [0.125, -0.1, 0.0115], [-0.065, -0.157, 0.018], [0.015, -0.157, 0.018], [0.095, -0.157, 0.018]], keys: [...row(-0.08, 0.09, -0.102, 6), ...row(-0.055, 0.085, -0.198, 5)], rim: true, dial: true,
    },
    start: '#c9ced1',
    console: { bench: '#85878a', lid: '#2d3033', cups: true },
    gear: 'dial',
    wheel: { hub: [0.13, 0.12, 0.12], low: 'legs' },
    seat: { pleats: 2, bolster: true },
  },
};
