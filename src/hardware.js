// What is mounted on each of the ten drawn vehicles, as plain data: what stands inside its lamps, the bars of its grilles, its
// fog lamps, skid plates and exhausts. lamps.js and coachwork.js make solid parts of it. No logos or badges.
// Metres, one half of the car: seen from the front or the back as [z, y], like the outlines in outlines.js that they go with.

const CHROME = '#c3c9cd', STEEL = '#8d9499', DARK = '#3d4449', BLACK = '#23272a';

/**
 * head: bowls [z, y, radius], cubes [z, y, width, height] and strips of light [line, width]; the last strip goes on round the corner,
 *   unless it ends in front (ends).
 * tail: bars of light: lines [line, width, closed], or along, each as a share of the lamp's height, all round the corner.
 * grille: one for each polygon in black of the front: bars across [how many, their share of the height, color] and posts [apart,
 *   color], or a fog lamp [z, y, radius], or a strip of light in it [line, width]; frame: the color of a rim round it, and so for deep.
 * lines: other bars on the front, [line, width, color]; skid: a plate of metal [half its width, from, to].
 * pipes: exhausts [z, y, width, height]; one: on the right alone; round ones have one measure.
 */
export const HARDWARE = {
  'ford-f150': {
    head: { bowls: [[0.795, 1.125, 0.034]], cubes: [[0.795, 0.955, 0.075, 0.05]], strips: [[[[0.6, 1.17], [0.86, 1.178], [0.86, 0.918], [0.75, 0.908]], 0.017]], ends: true },
    tail: { lines: [[[[0.83, 1.195], [0.915, 1.195], [0.915, 1.02]], 0.018]] },
    grille: [{ bars: [2, 0.3, STEEL], posts: [0.12, BLACK] }, { bars: [2, 0.3, STEEL], posts: [0.12, BLACK] }, {}, { bars: [3, 0.3, DARK] }, { fog: [0.708, 0.658, 0.034], frame: BLACK }],
    lines: [[[[0, 1.092], [0.56, 1.092]], 0.03, CHROME], [[[0, 0.98], [0.56, 0.98]], 0.03, CHROME]],
    skid: [0.36, 0.36, 0.422], pipes: { one: true, at: [[0.78, 0.4, 0.09]] },
  },
  'chevrolet-silverado-1500': {
    head: { bowls: [[0.8, 1.142, 0.032], [0.8, 0.948, 0.034]], cubes: [[0.7, 1.142, 0.075, 0.05], [0.7, 0.948, 0.075, 0.05]], strips: [[[[0.665, 1.048], [0.925, 1.048]], 0.026]] },
    tail: { lines: [[[[0.88, 1.285], [0.955, 1.285], [0.955, 1.2], [0.88, 1.2]], 0.014, true], [[[0.88, 1.06], [0.965, 1.06], [0.965, 0.985], [0.88, 0.985]], 0.014, true]] },
    grille: [{ bars: [3, 0.34, CHROME] }, { bars: [3, 0.34, CHROME] }, { bars: [3, 0.28, DARK] }, { frame: BLACK }],
    lines: [[[[0, 1.046], [0.62, 1.046]], 0.05, CHROME]],
    fog: [[[0.72, 0.712], [0.88, 0.712], [0.88, 0.6], [0.72, 0.6]], [0.8, 0.656, 0.036]],
    skid: [0.4, 0.31, 0.435], pipes: { one: true, at: [[0.76, 0.42, 0.09]] },
  },
  'ram-1500': {
    head: { bowls: [[0.77, 1.032, 0.03]], cubes: [[0.68, 1.042, 0.055, 0.042], [0.86, 1.022, 0.052, 0.046]], strips: [[[[0.63, 1.082], [0.94, 1.074]], 0.013]] },
    tail: { lines: [[[[0.868, 1.318], [0.955, 1.318], [0.982, 1.035], [0.872, 1.026]], 0.018]] },
    grille: [{ bars: [5, 0.36, STEEL], posts: [0.36, BLACK] }, { bars: [2, 0.32, DARK] }, { light: [[[0.8, 0.582], [0.93, 0.582]], 0.03], frame: BLACK }],
    skid: [0.34, 0.318, 0.4], pipes: { at: [[0.68, 0.45, 0.1]] },
  },
  'toyota-camry': {
    head: { bowls: [[0.76, 0.73, 0.03], [0.665, 0.7, 0.024]], cubes: [], strips: [[[[0.5, 0.612], [0.62, 0.647]], 0.01], [[[0.525, 0.64], [0.61, 0.665]], 0.009], [[[0.6, 0.74], [0.735, 0.773], [0.845, 0.777]], 0.011]] },
    tail: { along: [0.8, 0.2] },
    grille: [{ bars: [2, 0.24, DARK] }, { bars: [5, 0.34, DARK] }, { bars: [3, 0.2, DARK] }],
    lines: [[[[0, 0.578], [0.188, 0.6], [0.508, 0.706]], 0.012, CHROME], [[[0, 0.282], [0.49, 0.282]], 0.012, STEEL]],
    pipes: { at: [[0.55, 0.27, 0.075], [0.65, 0.275, 0.075]] },
  },
  'honda-civic': {
    head: { bowls: [], cubes: Array.from({ length: 6 }, (_, k) => [0.5 + k * 0.05, 0.658 + k * 0.004, 0.03, 0.044]), strips: [[[[0.42, 0.688], [0.49, 0.703], [0.832, 0.724]], 0.011]] },
    tail: { along: [0.76, 0.24] },
    grille: [{ bars: [4, 0.4, BLACK] }, { bars: [4, 0.34, DARK] }, { fog: [0.75, 0.385, 0.026], frame: BLACK }],
    pipes: { one: true, at: [[0.5, 0.265, 0.06]] },
  },
  'honda-accord': {
    head: { bowls: [], cubes: Array.from({ length: 6 }, (_, k) => [0.51 + k * 0.05, 0.622 + k * 0.011, 0.034, 0.034]), strips: [[[[0.47, 0.574], [0.59, 0.588], [0.845, 0.694]], 0.013]] },
    tail: { along: [0.76, 0.24] },
    grille: [{ bars: [6, 0.44, DARK] }, { light: [[[0.6, 0.345], [0.79, 0.352]], 0.014], frame: BLACK }],
    lines: [[[[0, 0.614], [0.43, 0.614]], 0.024, STEEL]],
    pipes: { at: [[0.62, 0.285, 0.14, 0.06]] },
  },
  'toyota-corolla': {
    head: { bowls: [[0.668, 0.694, 0.026]], cubes: [0, 1, 2].map((k) => [0.43 + k * 0.066, 0.67 + k * 0.007, 0.036, 0.03]), strips: [[[[0.664, 0.588], [0.748, 0.65], [0.755, 0.735]], 0.015]], ends: true },
    tail: { along: [0.76, 0.26] },
    grille: [{ bars: [6, 0.34, DARK] }, { light: [[[0.6, 0.392], [0.78, 0.398]], 0.018], frame: BLACK }],
    pipes: { one: true, at: [[0.48, 0.24, 0.06]] },
  },
  'toyota-rav4': {
    head: { bowls: [[0.735, 0.95, 0.03], [0.642, 0.938, 0.024]], cubes: [], strips: [[[[0.57, 0.904], [0.715, 0.872]], 0.01], [[[0.5, 0.936], [0.63, 0.97], [0.8, 1.028]], 0.012]] },
    tail: { along: [0.76, 0.24] },
    grille: [{ bars: [5, 0.38, DARK] }, {}, { light: [[[0.775, 0.725], [0.79, 0.62]], 0.018], frame: BLACK }],
    deep: { bars: [2, 0.3, DARK] },
    lines: [[[[0.37, 0.874], [0.522, 0.716], [0.51, 0.659], [0, 0.659]], 0.014, STEEL]],
    skid: [0.42, 0.235, 0.32], skidBack: [0.36, 0.37, 0.44], pipes: { at: [[0.55, 0.37, 0.085]] },
  },
  'honda-cr-v': {
    head: { bowls: [], cubes: Array.from({ length: 5 }, (_, k) => [0.545 + k * 0.05, 0.864 + k * 0.012, 0.036, 0.036]), strips: [[[[0.49, 0.868], [0.61, 0.908], [0.808, 0.967]], 0.013]] },
    tail: { lines: [[[[0.625, 1.4], [0.7, 1.21], [0.775, 1.125]], 0.016], [[[0.35, 1.075], [0.6, 1.072], [0.8, 1.068]], 0.015]] },
    grille: [{ bars: [6, 0.36, DARK] }],
    deep: { bars: [2, 0.3, DARK] },
    lines: [[[[0.5, 0.835], [0.434, 0.63], [0.4, 0.61], [0, 0.605]], 0.012, STEEL]],
    skidBack: [0.3, 0.345, 0.4], pipes: { at: [[0.6, 0.36, 0.13, 0.07]] },
  },
  'chevrolet-equinox': {
    head: { bowls: [[0.71, 0.872, 0.032], [0.612, 0.846, 0.028]], cubes: [], strips: [[[[0.49, 0.79], [0.565, 0.778], [0.775, 0.856]], 0.013]] },
    tail: { along: [0.74, 0.26] },
    grille: [{ bars: [4, 0.3, CHROME] }, { bars: [1, 0.4, DARK] }],
    deep: { bars: [2, 0.3, DARK], posts: [0.14, BLACK] },
    fog: [null, [0.768, 0.528, 0.03], CHROME],
    skid: [0.4, 0.235, 0.3], pipes: { at: [[0.665, 0.395, 0.1, 0.055]] },
  },
};
