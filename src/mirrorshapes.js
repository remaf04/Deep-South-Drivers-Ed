// The mirrors of each vehicle, traced from photos, test drives on film and scale models of the real cars, and how the side ones are set.
// Pure data and geometry, no rendering.
//
// Outlines are in m round the middle of the glass, as the driver sees them: x to the right, y up. Those of the side
// mirrors are for the left one; the right one is its mirror image.
import { CAR } from './garage.js';

const wide = () => CAR.width / 1.8;
const even = (half) => [...half, ...half.filter(([x]) => x !== 0).map(([x, y]) => [-x, y]).reverse()]; // from the right half, clockwise from the top

/**
 * center: { glass, round, frame: m round the glass (0: frameless), y, pod: what it hangs from, as wide as this,
 *           tab: the day and night lever, buttons: a strip of them under the glass }
 * side:   { glass, shell, round, foot: on the 'door' or on an 'arm', lower: the lower part of the shell is black,
 *           dark: only the front of the shell is painted, spot: a second, rounder glass in the outer corner }
 */
export const MIRRORS = {
  'honda-accord': {
    center: { glass: even([[0, 0.036], [0.114, 0.032], [0.119, -0.031]]), round: 0.016, frame: 0.006, y: 1.29, pod: 0.17 },
    side: {
      glass: [[-0.091, 0.016], [-0.055, 0.045], [0.066, 0.061], [0.089, 0.045], [0.091, -0.051], [0.073, -0.061], [-0.039, -0.056], [-0.072, -0.038]],
      shell: [[-0.124, 0.013], [-0.076, 0.048], [0.026, 0.072], [0.073, 0.068], [0.095, 0.045], [0.097, -0.062], [0.073, -0.075], [-0.055, -0.067], [-0.105, -0.038]], round: 0.018, foot: 'door', lower: true,
    },
  },
  'honda-civic': {
    center: { glass: even([[0, 0.036], [0.106, 0.031], [0.121, -0.013], [0.11, -0.032]]), round: 0.014, frame: 0.007, y: 1.285, pod: 0.13, tab: true },
    side: {
      glass: [[-0.103, 0.017], [-0.079, 0.046], [-0.025, 0.063], [0.063, 0.065], [0.087, 0.045], [0.103, -0.05], [0.079, -0.065], [-0.039, -0.063], [-0.079, -0.044], [-0.103, -0.015]],
      shell: [[-0.124, 0.013], [-0.093, 0.049], [-0.032, 0.068], [0.066, 0.073], [0.095, 0.049], [0.112, -0.06], [0.076, -0.074], [-0.045, -0.07], [-0.099, -0.047], [-0.122, -0.015]], round: 0.016, foot: 'door', lower: true,
    },
  },
  'toyota-camry': {
    center: { glass: even([[0, 0.034], [0.1, 0.03], [0.119, -0.03]]), round: 0.009, frame: 0.007, y: 1.28, pod: 0.085 },
    side: {
      glass: [[-0.104, -0.003], [-0.073, 0.053], [0.085, 0.063], [0.104, 0], [0.084, -0.063], [-0.078, -0.052]],
      shell: [[-0.116, -0.003], [-0.081, 0.059], [0.091, 0.071], [0.116, 0], [0.092, -0.071], [-0.092, -0.058]], round: 0.018, foot: 'door', dark: true,
    },
  },
  'toyota-corolla': {
    center: { glass: even([[0.108, 0.032], [0.12, 0.004], [0.111, -0.028], [0, -0.033]]), round: 0.02, frame: 0.008, y: 1.285, pod: 0.075, tab: true },
    side: {
      glass: [[-0.106, 0.004], [-0.093, 0.035], [-0.045, 0.062], [0.09, 0.067], [0.105, 0.054], [0.106, -0.028], [0.072, -0.067], [-0.059, -0.054], [-0.099, -0.021]],
      shell: [[-0.118, 0.004], [-0.102, 0.044], [-0.049, 0.069], [0.101, 0.075], [0.116, 0.061], [0.118, -0.028], [0.078, -0.077], [-0.066, -0.064], [-0.11, -0.025]], round: 0.014, foot: 'door', lower: true, dark: true,
    },
  },
  'honda-cr-v': {
    center: { glass: even([[0.124, 0.031], [0.118, -0.012], [0.1, -0.029], [0, -0.032]]), round: 0.008, frame: 0, y: 1.29, pod: 0.15 },
    side: {
      glass: [[-0.097, 0.022], [-0.082, 0.05], [-0.057, 0.056], [0.048, 0.064], [0.084, 0.05], [0.097, 0.022], [0.095, -0.038], [0.068, -0.056], [-0.002, -0.064], [-0.062, -0.057], [-0.087, -0.018]],
      shell: [[-0.133, 0.011], [-0.122, 0.037], [-0.076, 0.061], [0.054, 0.075], [0.098, 0.057], [0.113, 0.015], [0.111, -0.044], [0.076, -0.066], [-0.002, -0.077], [-0.092, -0.074], [-0.116, -0.053], [-0.131, -0.021]], round: 0.01, foot: 'door', lower: true,
    },
  },
  'toyota-rav4': {
    center: { glass: even([[0, 0.033], [0.118, 0.029], [0.128, 0.015], [0.128, -0.015], [0.118, -0.029]]), round: 0.005, frame: 0.005, y: 1.285, pod: 0.14 },
    side: {
      glass: [[-0.11, -0.021], [-0.087, 0.057], [0.093, 0.079], [0.11, 0.045], [0.083, -0.063], [0.059, -0.079], [-0.083, -0.051]],
      shell: [[-0.127, -0.025], [-0.095, 0.068], [0.099, 0.088], [0.124, 0.06], [0.118, -0.006], [0.096, -0.073], [0.059, -0.09], [-0.093, -0.061]], round: 0.013, foot: 'door', lower: true,
    },
  },
  'chevrolet-equinox': {
    center: { glass: even([[0.1, 0.031], [0.118, -0.006], [0.103, -0.026], [0, -0.035]]), round: 0.018, frame: 0.005, y: 1.285, pod: 0.115 },
    side: {
      glass: [[-0.115, 0.016], [-0.103, 0.054], [0.096, 0.07], [0.115, 0.047], [0.108, -0.07], [-0.087, -0.049], [-0.111, -0.028]],
      shell: [[-0.147, 0.012], [-0.112, 0.058], [0.1, 0.078], [0.123, 0.05], [0.116, -0.079], [-0.088, -0.074], [-0.124, -0.046]], round: 0.012, foot: 'door', lower: true,
    },
  },
  'ford-f150': {
    center: { glass: even([[0.127, 0.032], [0.127, -0.012], [0.112, -0.028], [0, -0.033]]), round: 0.012, frame: 0.006, y: 1.285, pod: 0.05, tab: true },
    side: {
      glass: [[-0.093, 0.054], [-0.05, 0.101], [0.078, 0.102], [0.092, 0.087], [0.093, -0.09], [0.076, -0.102], [-0.091, -0.071]],
      shell: [[-0.116, 0.061], [-0.058, 0.116], [0.089, 0.116], [0.111, 0.095], [0.114, -0.102], [0.087, -0.119], [-0.112, -0.083]], round: 0.013, foot: 'arm', dark: true, spot: true,
    },
  },
  'ram-1500': {
    center: { glass: even([[0, 0.034], [0.122, 0.029], [0.112, -0.02], [0.099, -0.029], [0, -0.034]]), round: 0.007, frame: 0.005, y: 1.28, pod: 0.21 },
    side: {
      glass: [[-0.111, 0.013], [-0.107, 0.067], [-0.091, 0.08], [0.093, 0.08], [0.111, 0.063], [0.108, -0.068], [0.091, -0.08], [-0.085, -0.057], [-0.109, -0.038]],
      shell: [[-0.14, 0.013], [-0.13, 0.086], [-0.108, 0.096], [0.092, 0.099], [0.12, 0.076], [0.124, -0.081], [0.089, -0.097], [-0.128, -0.067], [-0.14, -0.038]], round: 0.014, foot: 'arm', dark: true, spot: true,
    },
  },
  'chevrolet-silverado-1500': {
    center: { glass: even([[0.12, 0.032], [0.122, -0.01], [0.112, -0.022], [0, -0.032]]), round: 0.009, frame: 0.007, y: 1.29, pod: 0.05, tab: true, buttons: true },
    side: {
      glass: [[-0.104, 0.053], [-0.08, 0.085], [0.085, 0.088], [0.101, 0.072], [0.104, -0.073], [0.088, -0.088], [-0.082, -0.078], [-0.101, -0.061]],
      shell: [[-0.13, 0.051], [-0.096, 0.1], [0.093, 0.105], [0.12, 0.083], [0.126, -0.088], [0.093, -0.106], [-0.096, -0.093], [-0.126, -0.068]], round: 0.02, foot: 'arm', dark: true, spot: true,
    },
  },
};

/** The student's own; a vehicle that has none here borrows a pair of its class. */
export const mirrorsOf = ({ slug, class: kind } = CAR) => MIRRORS[slug] ?? MIRRORS[{ sedan: 'toyota-camry', suv: 'toyota-rav4', pickup: 'ram-1500' }[kind]];

/** [width, height] of an outline. */
export function sizeOf(points) {
  const span = (i) => Math.max(...points.map((p) => p[i])) - Math.min(...points.map((p) => p[i]));
  return [span(0), span(1)];
}

const DEG = Math.PI / 180;
const OUT = 18; // degrees that a side mirror looks away from the car: only a sliver of its own flank shows
const ACROSS = 45; // degrees it shows from side to side, less where a tall glass would show mostly sky
/** m behind the rear bumper at which the ground slips out of the bottom of both side mirrors, beside the car's flank. */
export const LAST_SEEN = 0.45;
const DOOR = 0.885, SIDE = 0.862; // the top of the door and its outside, in the sedan that the cab is drawn for

/**
 * How the side mirrors stand: { x, y, z } of the glass from the middle of the car and the ground (z for the right one),
 * and what they show: { out, across, tall, down } in degrees.
 */
export function sideMirror() {
  const { glass, shell, foot } = mirrorsOf().side;
  const [w, h] = sizeOf(glass);
  const x = 0.7 + CAR.ahead;
  const y = DOOR - Math.min(...shell.map((p) => p[1])) + CAR.seatHeight;
  const z = (SIDE + (foot === 'arm' ? 0.05 : 0)) * wide() + Math.max(...shell.map((p) => p[0])) * 0.93;
  const back = (x + CAR.front + LAST_SEEN) * Math.cos(OUT * DEG);
  const drop = Math.atan(y / back);
  const half = Math.min(Math.atan((Math.tan((ACROSS / 2) * DEG) * h) / w), drop);
  return { x, y, z, out: OUT, across: (2 * Math.atan((Math.tan(half) * w) / h)) / DEG, tall: (2 * half) / DEG, down: (drop - half) / DEG };
}
