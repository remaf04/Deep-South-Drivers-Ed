// The ten vehicles of the garage: sizes, handling and the shape of each body. Pure data, no rendering.
// CAR is the one the student drives; useVehicle() turns it into another.
// Lengths in metres. In a shape, x runs forward from the middle of the wheelbase and y up from the road.

const G = 9.81;
/** Chassis origin above the road at rest: the wheel, and the springs as far as the car's weight leaves them. */
const rideHeight = (radius, springs) => radius + 0.3 - G / (4 * springs);

/**
 * class: 'pickup', 'sedan' or 'suv'.
 * lock: rad at the front wheels; pull: m/s² away from a stop; power: W per kg; brakes: g on dry asphalt;
 * lateral: m/s² that full lock may ask for; steering: how fast a held key turns the wheels.
 * lift, ahead: m that the driver sits higher and further forward than in a sedan.
 */
const CLASSES = {
  sedan: { track: 0.87, wheelRadius: 0.33, springs: 30, damping: 3, roll: 0.35, pull: 3.45, power: 65, brakes: 0.75, lateral: 5.5, steering: 1, lift: 0 },
  suv: { track: 0.86, wheelRadius: 0.36, springs: 25, damping: 3.3, roll: 0.3, pull: 3.3, power: 62, brakes: 0.73, lateral: 5.2, steering: 0.95, lift: 0.23 },
  pickup: { track: 0.85, wheelRadius: 0.41, springs: 27, damping: 2.9, roll: 0.24, pull: 3.1, power: 60, brakes: 0.68, lateral: 4.8, steering: 0.85, lift: 0.45 },
};

const CHROME = '#c3c9cd', BLACK = '#17191b', GREY = '#5a6066';

/**
 * shape: hood [front, back] and trunk or bed rail [front, back] heights, the four corners of the windows
 * from the back glass's foot round to the windshield's, and sill, the lower edge.
 * face: what is on the nose. grille and extra: [width, height, middle, color]; lamps: [width, height, middle, from the edge].
 * tail: the same for the lamps at the back; ridges on the hood: [width, across, height].
 */
const vehicle = (slug, name, kind, size, rest) => {
  const [length, width, height, wheelbase, mass] = size;
  const base = { ...CLASSES[kind], ...rest };
  return Object.freeze({
    slug, name, class: kind, length, width, height, wheelbase, mass, ...base,
    front: length / 2, half: width / 2, track: +(base.track * width).toFixed(3), axle: wheelbase / 2,
    rideHeight: rideHeight(base.wheelRadius, base.springs),
    ahead: base.ahead ?? +(wheelbase / 2 - 1.38).toFixed(3),
  });
};

export const VEHICLES = [
  vehicle('ford-f150', 'Ford F-150', 'pickup', [5.8, 2.03, 1.95, 3.69, 2150], {
    lock: 0.63, blurb: 'Tall and wide, with a long bed to mind in tight turns',
    shape: { sill: 0.5, hood: [1.13, 1.24], deck: [1.3, 1.3], cabin: [[-1.12, 1.27], [-1.0, 1.95], [0.72, 1.95], [1.42, 1.23]] },
    face: { grille: [1.3, 0.38, 0.93, BLACK], extra: [[1.36, 0.05, 1.01, CHROME], [1.36, 0.05, 0.86, CHROME], [1.94, 0.2, 0.62, CHROME], [1.2, 0.1, 0.5, BLACK]], lamps: [0.3, 0.34, 0.94, 0.2], hook: true },
    tail: [0.17, 0.44, 1.02, 0.1], ridges: [[0.16, 0.72, 0.045]],
  }),
  vehicle('chevrolet-silverado-1500', 'Chevrolet Silverado 1500', 'pickup', [5.84, 2.06, 1.92, 3.74, 2200], {
    lock: 0.64, blurb: 'The heaviest hood, a broad grille and a long way to stop',
    shape: { sill: 0.5, hood: [1.18, 1.26], deck: [1.33, 1.33], cabin: [[-1.1, 1.29], [-1.02, 1.92], [0.7, 1.92], [1.44, 1.25]] },
    face: { grille: [1.62, 0.5, 0.88, BLACK], extra: [[1.7, 0.09, 0.96, '#ffffff'], [1.94, 0.18, 0.58, CHROME], [1.3, 0.1, 0.47, BLACK]], lamps: [0.42, 0.09, 1.09, 0.25], second: [0.22, 0.24, 0.86, 0.13] },
    tail: [0.18, 0.4, 1.04, 0.11], ridges: [[0.34, 0.42, 0.05]],
  }),
  vehicle('ram-1500', 'Ram 1500', 'pickup', [5.82, 2.08, 1.97, 3.67, 2300], {
    lock: 0.62, blurb: 'A raised hood you look over, and the most weight to stop',
    shape: { sill: 0.5, hood: [1.08, 1.24], deck: [1.29, 1.31], cabin: [[-1.2, 1.27], [-1.0, 1.97], [0.68, 1.97], [1.42, 1.23]] },
    face: { grille: [1.22, 0.4, 0.88, CHROME], inner: [1.06, 0.27, 0.88, BLACK], extra: [[1.98, 0.22, 0.56, '#ffffff'], [1.4, 0.12, 0.52, BLACK]], lamps: [0.36, 0.17, 0.96, 0.21] },
    tail: [0.2, 0.36, 1.05, 0.12], ridges: [[0.95, 0, 0.07]],
  }),
  vehicle('toyota-camry', 'Toyota Camry', 'sedan', [4.88, 1.84, 1.445, 2.825, 1580], {
    lock: 0.53, blurb: 'The driving school\'s own car: steady and easy to see out of',
    shape: { sill: 0.28, hood: [0.79, 0.95], deck: [0.99, 0.95], cabin: [[-1.88, 0.97], [-1.12, 1.42], [0.14, 1.42], [1.0, 0.94]] },
    face: { grille: [1.5, 0.2, 0.42, BLACK], extra: [[1.0, 0.035, 0.67, GREY]], lamps: [0.46, 0.075, 0.7, 0.27], hook: true },
    tail: [0.42, 0.11, 0.84, 0.24], hookTail: true, ridges: [[0.1, 0.55, 0.018]],
  }),
  vehicle('honda-civic', 'Honda Civic', 'sedan', [4.6, 1.8, 1.415, 2.735, 1330], {
    lock: 0.57, steering: 1.12, brakes: 0.77, pull: 3.5, blurb: 'Small and nimble: the easiest to park and turn around',
    shape: { sill: 0.26, hood: [0.77, 0.92], deck: [1.0, 0.98], cabin: [[-1.86, 0.98], [-0.92, 1.39], [0.14, 1.39], [1.04, 0.91]] },
    face: { grille: [0.92, 0.09, 0.67, BLACK], extra: [[1.36, 0.17, 0.4, BLACK]], lamps: [0.42, 0.12, 0.68, 0.23] },
    tail: [0.36, 0.13, 0.86, 0.2], ridges: [],
  }),
  vehicle('honda-accord', 'Honda Accord', 'sedan', [4.97, 1.86, 1.45, 2.83, 1530], {
    lock: 0.53, springs: 28, damping: 3.3, blurb: 'Long and settled at highway speed',
    shape: { sill: 0.27, hood: [0.8, 0.94], deck: [1.0, 0.96], cabin: [[-2.02, 0.98], [-1.05, 1.425], [0.08, 1.425], [0.96, 0.93]] },
    face: { grille: [1.14, 0.27, 0.56, BLACK], extra: [[1.5, 0.08, 0.36, BLACK]], lamps: [0.5, 0.07, 0.73, 0.27] },
    tail: [1.6, 0.07, 0.86, null], ridges: [[0.08, 0.6, 0.02]],
  }),
  vehicle('toyota-corolla', 'Toyota Corolla', 'sedan', [4.63, 1.78, 1.435, 2.7, 1360], {
    lock: 0.55, steering: 1.2, power: 58, pull: 3.25, blurb: 'Compact, with light steering',
    shape: { sill: 0.27, hood: [0.8, 0.94], deck: [1.0, 0.97], cabin: [[-1.7, 0.98], [-1.02, 1.41], [0.2, 1.41], [1.04, 0.93]] },
    face: { grille: [1.24, 0.29, 0.43, BLACK], extra: [[0.5, 0.05, 0.69, GREY]], lamps: [0.42, 0.11, 0.71, 0.24], hook: true },
    tail: [0.44, 0.12, 0.85, 0.24], ridges: [],
  }),
  vehicle('toyota-rav4', 'Toyota RAV4', 'suv', [4.6, 1.855, 1.7, 2.69, 1650], {
    lock: 0.54, blurb: 'A higher seat and square corners you can judge',
    shape: { sill: 0.36, hood: [1.0, 1.1], deck: [1.1, 1.1], cabin: [[-2.2, 1.09], [-1.95, 1.68], [0.4, 1.68], [1.06, 1.09]] },
    face: { grille: [1.0, 0.23, 0.84, BLACK], extra: [[1.2, 0.2, 0.55, BLACK], [0.9, 0.07, 0.42, GREY]], lamps: [0.4, 0.12, 0.9, 0.22] },
    tail: [0.4, 0.13, 0.98, 0.22], ridges: [[0.5, 0, 0.025]], cladding: 0.2,
  }),
  vehicle('honda-cr-v', 'Honda CR-V', 'suv', [4.69, 1.865, 1.69, 2.7, 1620], {
    lock: 0.54, springs: 24, blurb: 'A smooth ride with a long view ahead',
    shape: { sill: 0.35, hood: [0.98, 1.07], deck: [1.08, 1.08], cabin: [[-2.26, 1.07], [-1.88, 1.67], [0.26, 1.67], [1.0, 1.06]] },
    face: { grille: [1.16, 0.34, 0.76, BLACK], extra: [[1.2, 0.03, 0.95, CHROME], [1.3, 0.1, 0.44, BLACK]], lamps: [0.42, 0.1, 0.92, 0.23] },
    tail: [0.14, 0.38, 0.92, 0.08], ridges: [], cladding: 0.12,
  }),
  vehicle('chevrolet-equinox', 'Chevrolet Equinox', 'suv', [4.65, 1.9, 1.67, 2.73, 1640], {
    lock: 0.53, blurb: 'Wide and rounded, with a smooth ride',
    shape: { sill: 0.35, hood: [0.97, 1.07], deck: [1.08, 1.05], cabin: [[-2.2, 1.07], [-1.68, 1.65], [0.28, 1.65], [1.04, 1.06]] },
    face: { grille: [1.34, 0.36, 0.7, BLACK], extra: [[1.4, 0.06, 0.8, '#ffffff'], [0.8, 0.06, 0.42, GREY]], lamps: [0.5, 0.06, 0.95, 0.27], second: [0.14, 0.2, 0.68, 0.12] },
    tail: [0.46, 0.09, 1.0, 0.25], ridges: [[0.3, 0.45, 0.025]], cladding: 0.1,
  }),
];

export const CLASS_NAMES = { pickup: 'Full-size pickups', sedan: 'Sedans', suv: 'Compact SUVs' };
/** Everyone starts in this one, and Story Mode always uses it. */
export const DEFAULT = 'toyota-camry';
export const vehicleOf = (slug) => VEHICLES.find((v) => v.slug === slug) ?? null;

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
/** One vehicle for a random number r in 0..1. */
export function pickVehicle(state, r) {
  let left = r;
  for (const [kind, share] of Object.entries(SHARES[state] ?? SHARES.GA)) {
    if (left < share) { const list = VEHICLES.filter((v) => v.class === kind); return list[Math.floor((left / share) * list.length)]; }
    left -= share;
  }
  return VEHICLES.at(-1);
}
/** What traffic needs to know about one. */
export const trafficKind = ({ slug, length, width }) => ({ kind: slug, length, width });
/** Factory colors, the common ones more often. */
export const PAINTS = ['#b9bdc1', '#f2f2ee', '#1b1e22', '#454b51', '#1f3c6b', '#971d22', '#f2f2ee', '#b9bdc1', '#454b51'];
