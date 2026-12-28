// The four states as presets: everything that makes the roadside of one look unlike the next, in one place. Pure
// data and the blending between neighbors; terrain.js, groundview.js, verge.js, countryside.js, world.js and sky.js
// build from it. How each number was found is in SPEC.md, "Biomes".

export const STATES = ['MS', 'AL', 'TN', 'GA'];

/**
 * Kinds of woods along a road, row by row from the road outward:
 * [tree, m between two, m from the pavement, how much further at most, share that stand, smallest, largest (1 = as in trees.js)].
 */
export const WOODS = {
  piney: [['thicket', 7.4, 13, 2.4, 0.85, 0.5, 0.75], ['pine', 8, 14, 4, 0.85, 0.85, 1.15], ['pine', 9, 20, 6, 0.8, 0.95, 1.3], ['thicket', 11, 21, 5, 0.8, 0.8, 1.1]],
  rows: [['sapling', 3.9, 11.2, 0.3, 0.95, 0.85, 1.1], ['sapling', 3.9, 14.6, 0.3, 0.95, 1, 1.2], ['sapling', 5.6, 18, 0.4, 0.92, 1.15, 1.4]],
  hardwood: [['thicket', 6.4, 12.4, 1.6, 0.96, 0.85, 1.15], ['hickory', 11, 15.5, 3, 0.8, 1, 1.35], ['oak', 22, 18, 4, 0.7, 1.05, 1.4], ['thicket', 11, 21, 4, 0.8, 1.15, 1.45]],
  corridor: [['bush', 6, 10.2, 1.6, 0.7, 0.8, 1.2], ['pine', 5.4, 11.4, 2, 0.92, 0.95, 1.2], ['pine', 6.6, 16, 3, 0.9, 1.05, 1.35], ['thicket', 9, 18.5, 3, 0.85, 0.6, 0.85]],
};

/**
 * profile: the cross-section, in m from the edge of the pavement, which on a two-lane road is 4.8 m from the centerline.
 *   verge: level gravel or dirt up to there; ditch: how wide after it, and how deep; bank: the embankment begins at from
 *   and has risen by up to high at to.
 * hills: m of relief. road: that the road itself follows; away: more of it far from the road; swell: of the Simplex
 *   noise, up and down; hollow: how deep narrow valleys are cut.
 * ground: sRGB. grass and dry: the two that take turns; soil: under both; clay: in ditches and on banks; edge: beside the
 *   pavement; straw: on rises; lush: in hollows; litter: under trees. bare: how much soil shows everywhere, 0..1;
 *   worn: how much of a ditch and its brims is bare clay; banks: how much of a steep bank.
 * asphalt: the stones of the pavement, without tire marks and paint.
 * foreground: [plant, how many on 10 m of one side, [nearest, farthest] m from the pavement, [lowest, highest] m, color], see verge.js.
 * midground: wall: the woods of this state, of WOODS; near: share of 8 m squares with a tree from `from` to 45 m; mix: of
 *   which kinds, adding up to 1; size: smallest and largest.
 * background: share: of squares with a tree from 45 to 150 m; ridges: how strongly blue ridges show on the horizon.
 * poles: gap: m between utility poles; out: m from the pavement; wood: their color.
 * props: [what, how many on 1 km of one side, [nearest, farthest] m from the pavement, [smallest, largest]].
 * air: tint: on the time of day's own haze; near and far: how much sooner or later it begins and closes than at that time of day.
 */
export const BIOME_CONFIG = {
  MS: { // flat to gently rolling, piney woods, wide ditches, tan chip seal
    name: 'Mississippi',
    profile: { verge: 1.2, ditch: { wide: 5, deep: 0.8 }, bank: { from: 13, to: 24, high: 0 } },
    hills: { road: 0.6, away: 0, swell: 3, hollow: 0 },
    ground: { grass: '#87905a', dry: '#b09d68', soil: '#a08761', clay: '#96664a', edge: '#a3937c', straw: '#b8a066', lush: '#6f7f49', litter: '#8b5f41', bare: 0.26, worn: 0.34, banks: 0.7 },
    asphalt: '#7a7268',
    foreground: [['grass', 22, [1.5, 10], [0.18, 0.4], '#8d9455'], ['weeds', 6, [2.4, 11.5], [0.6, 1.25], '#76813f'], ['sedge', 5, [7, 13], [0.55, 0.95], '#bfa06a']],
    midground: { wall: 'piney', from: 12, near: 0.42, mix: { pine: 0.86, oak: 0.08, bush: 0.06 }, size: [0.8, 1.35] },
    background: { share: 0.13, ridges: 0 },
    poles: { gap: 45, out: 7.5, wood: '#6b5644' },
    props: [['shed', 0.8, [34, 60], [0.9, 1.2]], ['stump', 5, [12, 34], [0.7, 1.3]]],
    air: { tint: '#fffdf6', near: 0.9, far: 0.95 },
  },
  AL: { // rolling hills cut through by the road, bare red clay banks, planted pines
    name: 'Alabama',
    profile: { verge: 1.2, ditch: { wide: 4, deep: 0.8 }, bank: { from: 13, to: 24, high: 6.5 } },
    hills: { road: 8, away: 6, swell: 5, hollow: 0 },
    ground: { grass: '#7c8851', dry: '#a1965a', soil: '#a35a3a', clay: '#9c4f31', edge: '#a68472', straw: '#b59a5f', lush: '#6d7d45', litter: '#8a5a3e', bare: 0.18, worn: 0.44, banks: 1 },
    asphalt: '#716d67',
    foreground: [['grass', 18, [1.5, 10], [0.16, 0.36], '#83904e'], ['sedge', 9, [5, 13], [0.55, 1], '#c49a62'], ['weeds', 2.5, [2.4, 9], [0.5, 0.9], '#738041']],
    midground: { wall: 'rows', from: 11, near: 0.24, mix: { pine: 0.5, oak: 0.22, cedar: 0.13, bush: 0.15 }, size: [0.75, 1.3] },
    background: { share: 0.13, ridges: 0.25 },
    poles: { gap: 48, out: 7.5, wood: '#705c4a' },
    props: [['shed', 0.8, [34, 60], [0.9, 1.2]], ['stump', 3, [12, 34], [0.7, 1.2]]],
    air: { tint: '#fffaf2', near: 1, far: 0.98 },
  },
  TN: { // greener, steeper hollows between pastures, limestone, red maples, red-brown pavement
    name: 'Tennessee',
    profile: { verge: 1.2, ditch: { wide: 3.6, deep: 0.65 }, bank: { from: 13, to: 26, high: 2.5 } },
    hills: { road: 12, away: 22, swell: 6.5, hollow: 7 },
    ground: { grass: '#74864d', dry: '#94955a', soil: '#83745a', clay: '#8a6a4c', edge: '#96918a', straw: '#b39c63', lush: '#61783f', litter: '#7a6547', bare: 0.12, worn: 0.18, banks: 0.35 },
    asphalt: '#74675c',
    foreground: [['grass', 26, [1.5, 12], [0.2, 0.45], '#7f924c'], ['weeds', 4, [2.6, 10], [0.5, 1], '#78873f'], ['sedge', 3, [6, 13], [0.5, 0.85], '#c2a871']],
    midground: { wall: 'hardwood', from: 14, near: 0.28, mix: { hickory: 0.42, oak: 0.26, maple: 0.14, cedar: 0.11, bush: 0.07 }, size: [0.8, 1.3] },
    background: { share: 0.17, ridges: 1 },
    poles: { gap: 52, out: 7.5, wood: '#8a7f72' },
    props: [['shed', 1.2, [36, 70], [1, 1.3]], ['rock', 26, [10, 60], [0.5, 1.7]]],
    air: { tint: '#eef6ff', near: 1.12, far: 1.03 },
  },
  GA: { // dense pine corridors, red-orange dirt right beside fresh blacktop, board fences
    name: 'Georgia',
    profile: { verge: 1.6, ditch: { wide: 3, deep: 0.5 }, bank: { from: 13, to: 23, high: 1.8 } },
    hills: { road: 2.5, away: 1, swell: 4.2, hollow: 0 },
    ground: { grass: '#7b8a4e', dry: '#a19a60', soil: '#b0623d', clay: '#b05a34', edge: '#b0704c', straw: '#b69b61', lush: '#6a7c43', litter: '#94603f', bare: 0.18, worn: 0.5, banks: 0.85 },
    asphalt: '#5d5d60',
    foreground: [['grass', 20, [1.8, 10], [0.16, 0.36], '#849150'], ['sedge', 6, [4.8, 12], [0.55, 0.95], '#c39c66'], ['weeds', 2.5, [3, 10], [0.5, 0.9], '#76833f']],
    midground: { wall: 'corridor', from: 10.5, near: 0.24, mix: { pine: 0.62, oak: 0.14, myrtle: 0.14, bush: 0.1 }, size: [0.9, 1.4] },
    background: { share: 0.14, ridges: 0.25 },
    poles: { gap: 42, out: 7.5, wood: '#665241' },
    props: [['shed', 0.5, [34, 60], [0.9, 1.1]], ['stump', 3, [12, 30], [0.7, 1.2]]],
    air: { tint: '#f7fbff', near: 0.95, far: 0.97 },
  },
};

// ---------------------------------------------------------------- where each state is

/** Which state a point belongs to. */
export function stateAt(x, z) {
  const n = -z;
  if (n < 500) return x > 1650 ? 'GA' : 'MS';
  if (x < 750) return 'MS';
  if (n > 1800) return 'TN';
  if (x < 2100) return 'AL';
  return n > 1285 && x < 3300 ? 'TN' : 'GA';
}

const BLEND = 120; // m each side of a border over which one state turns into the next
const past = (v, border) => { const t = Math.min(1, Math.max(0, (v - border + BLEND) / (2 * BLEND))); return t * t * (3 - 2 * t); };
/** Share of each state at a point, adding up to 1, without a step anywhere: the borders of stateAt(), softened. */
export function stateWeights(x, z) {
  const n = -z;
  const north = past(n, 500);
  const gulf = past(x, 1650);
  const inland = north * past(x, 750);
  const high = past(n, 1800);
  const hills = inland * (1 - high);
  const east = hills * past(x, 2100);
  const upper = past(n, 1285) * (1 - past(x, 3300)); // all of the way into Atlanta is Georgia
  return { MS: (1 - north) * (1 - gulf) + north - inland, AL: hills - east, TN: inland * high + east * upper, GA: (1 - north) * gulf + east * (1 - upper) };
}

/** A number of the presets where states meet. of(preset) picks it. */
export function blend(weights, of) {
  let sum = 0;
  for (const state of STATES) if (weights[state]) sum += weights[state] * of(BIOME_CONFIG[state]);
  return sum;
}

const tints = Object.fromEntries(STATES.map((s) => [s, [1, 3, 5].map((k) => parseInt(BIOME_CONFIG[s].air.tint.slice(k, k + 2), 16) / 255)]));
/** The air at a point: { tint: [r, g, b], near, far }, to multiply the time of day's haze with. */
export function airAt({ x, z }) {
  const w = stateWeights(x, z);
  return { tint: [0, 1, 2].map((k) => STATES.reduce((sum, s) => sum + w[s] * tints[s][k], 0)), near: blend(w, (b) => b.air.near), far: blend(w, (b) => b.air.far) };
}

/** One state for something that cannot be half and half: by the shares, dice in 0..1. */
export function pickState(weights, dice) {
  let left = dice;
  return STATES.find((s) => (left -= weights[s]) <= 0) ?? 'MS';
}
