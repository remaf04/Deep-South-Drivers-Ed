// The bodies that the game draws itself, for traffic, parked cars and vehicles without a model of their own.
// Lengths in metres; x runs forward from the middle of the wheelbase and y up from the road.

const CHROME = '#c3c9cd', BLACK = '#17191b', GREY = '#5a6066';

/**
 * shape: hood [front, back] and trunk or bed rail [front, back] heights, the four corners of the windows
 * from the back glass's foot round to the windshield's, and sill, the lower edge.
 * face: what is on the nose. grille and extra: [width, height, middle, color]; lamps: [width, height, middle, from the edge].
 * tail: the same for the lamps at the back; ridges on the hood: [width, across, height].
 */
const LOOKS = {
  'ford-f150': {
    shape: { sill: 0.5, hood: [1.13, 1.24], deck: [1.3, 1.3], cabin: [[-1.12, 1.27], [-1.0, 1.95], [0.72, 1.95], [1.42, 1.23]] },
    face: { grille: [1.3, 0.38, 0.93, BLACK], extra: [[1.36, 0.05, 1.01, CHROME], [1.36, 0.05, 0.86, CHROME], [1.94, 0.2, 0.62, CHROME], [1.2, 0.1, 0.5, BLACK]], lamps: [0.3, 0.34, 0.94, 0.2], hook: true },
    tail: [0.17, 0.44, 1.02, 0.1], ridges: [[0.16, 0.72, 0.045]],
  },
  'chevrolet-silverado-1500': {
    shape: { sill: 0.5, hood: [1.18, 1.26], deck: [1.33, 1.33], cabin: [[-1.1, 1.29], [-1.02, 1.92], [0.7, 1.92], [1.44, 1.25]] },
    face: { grille: [1.62, 0.5, 0.88, BLACK], extra: [[1.7, 0.09, 0.96, '#ffffff'], [1.94, 0.18, 0.58, CHROME], [1.3, 0.1, 0.47, BLACK]], lamps: [0.42, 0.09, 1.09, 0.25], second: [0.22, 0.24, 0.86, 0.13] },
    tail: [0.18, 0.4, 1.04, 0.11], ridges: [[0.34, 0.42, 0.05]],
  },
  'ram-1500': {
    shape: { sill: 0.5, hood: [1.08, 1.24], deck: [1.29, 1.31], cabin: [[-1.2, 1.27], [-1.0, 1.97], [0.68, 1.97], [1.42, 1.23]] },
    face: { grille: [1.22, 0.4, 0.88, CHROME], inner: [1.06, 0.27, 0.88, BLACK], extra: [[1.98, 0.22, 0.56, '#ffffff'], [1.4, 0.12, 0.52, BLACK]], lamps: [0.36, 0.17, 0.96, 0.21] },
    tail: [0.2, 0.36, 1.05, 0.12], ridges: [[0.95, 0, 0.07]],
  },
  'toyota-camry': {
    shape: { sill: 0.28, hood: [0.79, 0.95], deck: [0.99, 0.95], cabin: [[-1.88, 0.97], [-1.12, 1.42], [0.14, 1.42], [1.0, 0.94]] },
    face: { grille: [1.5, 0.2, 0.42, BLACK], extra: [[1.0, 0.035, 0.67, GREY]], lamps: [0.46, 0.075, 0.7, 0.27], hook: true },
    tail: [0.42, 0.11, 0.84, 0.24], hookTail: true, ridges: [[0.1, 0.55, 0.018]],
  },
  'honda-civic': {
    shape: { sill: 0.26, hood: [0.77, 0.92], deck: [1.0, 0.98], cabin: [[-1.86, 0.98], [-0.92, 1.39], [0.14, 1.39], [1.04, 0.91]] },
    face: { grille: [0.92, 0.09, 0.67, BLACK], extra: [[1.36, 0.17, 0.4, BLACK]], lamps: [0.42, 0.12, 0.68, 0.23] },
    tail: [0.36, 0.13, 0.86, 0.2], ridges: [],
  },
  'honda-accord': {
    shape: { sill: 0.27, hood: [0.8, 0.94], deck: [1.0, 0.96], cabin: [[-2.02, 0.98], [-1.05, 1.425], [0.08, 1.425], [0.96, 0.93]] },
    face: { grille: [1.14, 0.27, 0.56, BLACK], extra: [[1.5, 0.08, 0.36, BLACK]], lamps: [0.5, 0.07, 0.73, 0.27] },
    tail: [1.6, 0.07, 0.86, null], ridges: [[0.08, 0.6, 0.02]],
  },
  'toyota-corolla': {
    shape: { sill: 0.27, hood: [0.8, 0.94], deck: [1.0, 0.97], cabin: [[-1.7, 0.98], [-1.02, 1.41], [0.2, 1.41], [1.04, 0.93]] },
    face: { grille: [1.24, 0.29, 0.43, BLACK], extra: [[0.5, 0.05, 0.69, GREY]], lamps: [0.42, 0.11, 0.71, 0.24], hook: true },
    tail: [0.44, 0.12, 0.85, 0.24], ridges: [],
  },
  'toyota-rav4': {
    shape: { sill: 0.36, hood: [1.0, 1.1], deck: [1.1, 1.1], cabin: [[-2.2, 1.09], [-1.95, 1.68], [0.4, 1.68], [1.06, 1.09]] },
    face: { grille: [1.0, 0.23, 0.84, BLACK], extra: [[1.2, 0.2, 0.55, BLACK], [0.9, 0.07, 0.42, GREY]], lamps: [0.4, 0.12, 0.9, 0.22] },
    tail: [0.4, 0.13, 0.98, 0.22], ridges: [[0.5, 0, 0.025]], cladding: 0.2,
  },
  'honda-cr-v': {
    shape: { sill: 0.35, hood: [0.98, 1.07], deck: [1.08, 1.08], cabin: [[-2.26, 1.07], [-1.88, 1.67], [0.26, 1.67], [1.0, 1.06]] },
    face: { grille: [1.16, 0.34, 0.76, BLACK], extra: [[1.2, 0.03, 0.95, CHROME], [1.3, 0.1, 0.44, BLACK]], lamps: [0.42, 0.1, 0.92, 0.23] },
    tail: [0.14, 0.38, 0.92, 0.08], ridges: [], cladding: 0.12,
  },
  'chevrolet-equinox': {
    shape: { sill: 0.35, hood: [0.97, 1.07], deck: [1.08, 1.05], cabin: [[-2.2, 1.07], [-1.68, 1.65], [0.28, 1.65], [1.04, 1.06]] },
    face: { grille: [1.34, 0.36, 0.7, BLACK], extra: [[1.4, 0.06, 0.8, '#ffffff'], [0.8, 0.06, 0.42, GREY]], lamps: [0.5, 0.06, 0.95, 0.27], second: [0.14, 0.2, 0.68, 0.12] },
    tail: [0.46, 0.09, 1.0, 0.25], ridges: [[0.3, 0.45, 0.025]], cladding: 0.1,
  },
};

/** Which of them a vehicle without a look of its own takes, stretched to its size: [look, length, height, width]. */
const LIKE = { sedan: ['toyota-camry', 4.88, 1.445, 1.84], suv: ['toyota-rav4', 4.6, 1.7, 1.855], pickup: ['ford-f150', 5.8, 1.95, 2.03] };

/** { shape, face, tail, ridges, ... } for buildBody(). */
export function lookOf({ id, class: kind, length, height, width }) {
  if (LOOKS[id]) return LOOKS[id];
  const [like, l, h, w] = LIKE[kind];
  const look = LOOKS[like];
  const [x, y, z] = [length / l, height / h, width / w];
  const up = (list) => list.map((v) => v * y);
  const patch = ([wide, tall, middle, last]) => [wide * z, tall * y, middle * y, typeof last === 'number' ? last * z : last];
  const { sill, hood, deck, cabin } = look.shape;
  const face = Object.fromEntries(Object.entries(look.face).map(([k, v]) => [k, k === 'extra' ? v.map(patch) : Array.isArray(v) ? patch(v) : v]));
  return {
    ...look, face, tail: patch(look.tail), ridges: look.ridges.map(([a, b, c]) => [a * z, b * z, c]),
    shape: { sill: sill * y, hood: up(hood), deck: up(deck), cabin: cabin.map(([a, b]) => [a * x, b * y]) },
  };
}
