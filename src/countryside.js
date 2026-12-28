// What lines the country roads, after drives through the real towns and back roads of the four states: walls of woods,
// fences, hay fields, driveways, a power line across the land, and strips milled into the shoulder. Where all of it is;
// no rendering (see countryview.js).
import { random } from './surfaces.js';

/**
 * Woods that stand close along a road and hide what lies behind: [road, side, from, to, kind]. hardwood: broad leaves
 * down to the ground, as along Mississippi's rivers. piney: tall loblollies over a thicket. rows: young pines, planted
 * for timber, as along US 331 in Alabama.
 */
export const WALLS = [
  ['us82', 1, 588, 700, 'hardwood'], ['us82', -1, 585, 645, 'hardwood'], ['us82', -1, 780, 868, 'piney'],
  ['us82', 1, 1176, 1284, 'hardwood'], ['us82', 1, 1482, 1735, 'piney'], ['us82', -1, 1445, 1705, 'rows'],
  ['delta-hwy', -1, 42, 145, 'hardwood'], ['delta-hwy', 1, 42, 92, 'hardwood'], ['delta-hwy', -1, 335, 488, 'piney'], ['delta-hwy', 1, 482, 588, 'piney'],
  ['pine-rd', 1, 42, 262, 'rows'], ['pine-rd', -1, 42, 462, 'piney'], ['pine-rd', 1, 330, 480, 'rows'],
  ['red-clay-rd', 1, 196, 492, 'rows'], ['red-clay-rd', -1, 166, 492, 'hardwood'],
  ['county-12', 1, 345, 480, 'rows'],
  ['interstate', -1, 280, 715, 'hardwood'], ['interstate', 1, 600, 930, 'hardwood'], ['interstate', -1, 890, 1035, 'hardwood'], ['interstate', -1, 1452, 1690, 'hardwood'],
  // What is seen down the side roads
  ...[['delta-S', 'piney', 'hardwood'], ['delta-W', 'hardwood', 'hardwood'], ['pines-N', 'rows', 'piney'], ['pines-W', 'piney', 'rows'], ['stateline-N', 'piney', 'hardwood'],
    ['stateline-S', 'rows', 'hardwood'], ['town-S', 'hardwood', 'rows'], ['interchange-E', 'rows', 'hardwood'], ['interchange-W', 'hardwood', 'piney'], ['parkway-E', 'hardwood', 'hardwood'], ['parkway-W', 'hardwood', 'piney']]
    .flatMap(([road, left, right]) => [[road, -1, 'mouth', 230, left], [road, 1, 'mouth', 230, right]]),
];
const MOUTH = 45; // m from an intersection that stay open, so that drivers see who comes
const RAILROAD = 46; // and from the railroad

/** Each kind's rows: [kind of tree, m between two, nearest, how much further at most, share of them that stand, smallest, largest]. */
const PLANTING = {
  hardwood: [['thicket', 6.4, 12.4, 1.6, 0.96, 0.85, 1.15], ['hickory', 11, 15.5, 3, 0.8, 1, 1.35], ['oak', 22, 18, 4, 0.7, 1.05, 1.4], ['thicket', 11, 21, 4, 0.8, 1.15, 1.45]],
  piney: [['thicket', 7.4, 13, 2.4, 0.85, 0.5, 0.75], ['pine', 8, 14, 4, 0.85, 0.85, 1.15], ['pine', 9, 20, 6, 0.8, 0.95, 1.3], ['thicket', 11, 21, 5, 0.8, 0.8, 1.1]],
  rows: [['sapling', 3.9, 11.2, 0.3, 0.95, 0.85, 1.1], ['sapling', 3.9, 14.6, 0.3, 0.95, 1, 1.2], ['sapling', 5.6, 18, 0.4, 0.92, 1.15, 1.4]],
};
const SETBACK = { interstate: 5 }; // m more on roads with wide verges

/** Fences: [road, side, from, to, kind, m from the pavement]. board: four dark boards, before a Georgia pasture. wire: strands on wooden posts. */
export const FENCES = [
  ['us82', 1, 246, 366, 'board', 9.4], ['us82', -1, 246, 366, 'board', 9.8], ['peach-pkwy', -1, 60, 205, 'board', 9.4], ['dogwood-dr', 1, 345, 415, 'board', 9.4],
  ['us82', -1, 2212, 2405, 'wire', 10], ['county-12', 1, 268, 335, 'wire', 9.6], ['interstate', 1, 1462, 1880, 'wire', 17], ['interstate', -1, 1140, 1325, 'wire', 17],
  ['interstate', 1, 1040, 1190, 'wire', 17], ['parkway-W', 1, 240, 390, 'board', 9.4],
];
export const POST_GAP = { board: 2.6, wire: 4.2 }; // m

/** Round bales left lying after the mowing: [road, side, from, to, nearest, farthest, how many]. */
const HAY = [['interstate', 1, 1500, 1870, 26, 75, 13], ['interstate', -1, 1150, 1320, 26, 80, 9], ['us82', -1, 2225, 2400, 17, 70, 9], ['us82', 1, 250, 360, 18, 60, 5]];

/** The power company's towers cross two roads: [road, s, [m left (-) and right of the road's middle]]. */
const POWER = [['interstate', 1240, [-330, -165, 0, 165].map((v) => v - 60)], ['us82', 1772, [-250, -88, 74, 236]]];
export const TOWER = { high: 30, arms: [[21, 5.4], [25.5, 4.2]], half: 2.6 }; // arms: [height, reach]
const CORRIDOR = 13; // m each side of the line without trees

/** Strips milled into the shoulder, which hum under a tire: on every road where people drive fast. half: their width; pitch: m from one groove to the next. */
export const STRIP = { half: 0.2, pitch: 0.3, beyond: 0.36 }; // beyond: m from the white line to their middle
const FAST = 55; // mph

/** Lateral distance of the strip's middle from the road's, where there is one at s, or null. side: 1 right, -1 left. */
export function stripAt(net, road, s, side = 1) {
  if (road.type !== 'rural' && road.type !== 'interstate') return null;
  if (s < 26 || s > road.length - 26) return null;
  if (road.type === 'rural' && net.limitAt(road, s) < FAST) return null; // nobody wants to live next to one
  const { accel, work, rail } = road;
  if (side > 0 && accel && s > accel.from - 60 && s < accel.end + 20) return null;
  if (work && s > work.from - 5 && s < work.end + 5) return null;
  if (rail && Math.abs(s - rail.s) < 24) return null;
  if (net.land?.spanAt(road, s) || net.land?.drives.some((d) => d.road === road && d.side === side && Math.abs(d.s - s) < 5)) return null;
  if (net.stops.some((o) => o.road === road && o.side === side && Math.abs(s - o.s) < o.half + 14)) return null;
  return road.paved - road.shoulder + STRIP.beyond;
}

/** Is a wheel on such a strip? 0 or 1. half: from the middle of the car to its wheels. */
export function onStrip(net, x, z, half = 0.8) {
  for (const { road, s, lat } of net.near(x, z, 1)) {
    const at = stripAt(net, road, s, Math.sign(lat));
    if (at !== null && [half, -half].some((w) => Math.abs(Math.abs(lat) + w - at) < STRIP.half + 0.1)) return 1;
  }
  return 0;
}

const beside = (net, road, s, side, out) => {
  const p = net.sample(road, s);
  const lat = side * ((side > 0 ? net.pavedRight(road, s) : road.paved) + out);
  return { x: p.x - p.dz * lat, z: p.z + p.dx * lat, dx: p.dx, dz: p.dz };
};
/** Is a place clear of buildings, sights, stops, water, fields and the railroad? r: m round it. */
const free = (net, x, z, r) => net.clearance(x, z) > 8 && !net.land.taken(x, z)
  && !net.land.yards.some((o) => o.deep === undefined && Math.hypot(x - o.x, z - o.z) < o.r + r)
  && !net.land.drives.some((d) => d.dots.some((o) => Math.hypot(x - o.x, z - o.z) < 2.6 + r)) && !net.stops.some((o) => o.distance(x, z) < 6 + r)
  && !(Math.abs(z - net.rail.z) < 9 + r && x > net.rail.west - 30 && x < net.rail.east + 30);

/** Each line of towers: [{ x, z, yaw }], yaw turning a tower's arms (along its z) across the line. */
export const powerLines = (net) => POWER.map(([id, s, lats]) => {
  const p = net.sample(net.road[id], s);
  return lats.map((lat) => ({ x: p.x - p.dz * lat, z: p.z + p.dx * lat, yaw: Math.atan2(p.dx, p.dz) }));
});
/** Does the power company keep this place free of trees? */
export function underWires(lines, x, z) {
  return lines.some((line) => {
    const [a, b] = [line[0], line.at(-1)];
    const [ux, uz] = [b.x - a.x, b.z - a.z];
    const long = Math.hypot(ux, uz);
    const along = ((x - a.x) * ux + (z - a.z) * uz) / long;
    return along > -20 && along < long + 20 && Math.abs((x - a.x) * uz - (z - a.z) * ux) / long < CORRIDOR;
  });
}

/** The trees of all walls, as buildTrees() plants them. hides(x, z): in front of a billboard. */
export function plantWalls(net, hides) {
  const rnd = random(331);
  const lines = powerLines(net);
  const trees = [];
  for (const [id, side, from, to, name] of WALLS) {
    const road = net.road[id];
    const joined = road.ends.map((end) => !!end); // a side road's open end is far away
    const [s0, s1] = [from === 'mouth' ? (joined[0] ? MOUTH : road.length - to) : from, from === 'mouth' && !joined[0] ? road.length - MOUTH : to];
    for (const [kind, gap, near, spread, share, least, most] of PLANTING[name]) {
      for (let s = s0 + rnd() * gap; s < s1; s += gap) {
        const [stands, off, along, size, turn, tint] = [rnd() < share, rnd() * spread, (rnd() - 0.5) * (kind === 'sapling' ? 0.6 : gap * 0.5), rnd(), rnd() * 6.3, 0.84 + rnd() * 0.3];
        if (!stands) continue;
        if (road.rail && Math.abs(s - road.rail.s) < RAILROAD) continue;
        const { x, z } = beside(net, road, s + along, side, near + off + (SETBACK[road.type] ?? 0));
        const scale = (least + (most - least) * size) * (0.7 + 0.3 * Math.min(1, Math.min(s - s0, s1 - s) / 14)); // lower towards both ends
        if (!free(net, x, z, 3) || net.clearance(x, z) < 9 || hides(x, z) || underWires(lines, x, z)) continue;
        trees.push({ kind, x, z, y: net.getTerrainHeight(x, z) - (kind === 'thicket' ? 0.3 : 0.1), scale, turn, tint });
      }
    }
  }
  return trees;
}

/** Runs of posts: [{ kind, posts: [{ x, y, z }] }], broken where a driveway, a sign's feet or a building is. */
export function fenceRuns(net, solids = []) {
  const runs = [];
  for (const [id, side, from, to, kind, out] of FENCES) {
    const road = net.road[id];
    let posts = [];
    const end = () => { if (posts.length > 2) runs.push({ kind, road, posts }); posts = []; };
    for (let s = from; s <= to; s += POST_GAP[kind]) {
      const { x, z } = beside(net, road, s, side, out);
      const crowded = !free(net, x, z, 0.5) || solids.some((o) => Math.hypot(o.x - x, o.z - z) < Math.max(o.hx, o.hz) + POST_GAP[kind] * 0.6);
      if (crowded) end(); else posts.push({ x, y: net.getTerrainHeight(x, z), z });
    }
    end();
  }
  return runs;
}

/** Where fences will stand, so that no tree grows into one: a function (x, z). */
export function fenceLine(net) {
  const taken = new Set();
  const key = (x, z) => `${Math.floor(x / 3)}|${Math.floor(z / 3)}`;
  for (const { posts } of fenceRuns(net)) for (const { x, z } of posts) for (const dx of [-3, 0, 3]) for (const dz of [-3, 0, 3]) taken.add(key(x + dx, z + dz));
  return (x, z) => taken.has(key(x, z));
}

/** [{ x, y, z, turn }] */
export function hayBales(net) {
  const rnd = random(64);
  const lines = powerLines(net);
  return HAY.flatMap(([id, side, from, to, near, far, count]) => {
    const found = [];
    for (let i = 0; i < count * 6 && found.length < count; i++) {
      const { x, z } = beside(net, net.road[id], from + rnd() * (to - from), side, near + rnd() * (far - near));
      const turn = rnd() * 6.3;
      if (net.clearance(x, z) < 14 || !free(net, x, z, 3) || lines.flat().some((t) => Math.hypot(t.x - x, t.z - z) < 8) || found.some((o) => Math.hypot(o.x - x, o.z - z) < 13)) continue;
      found.push({ x, y: net.getTerrainHeight(x, z), z, turn });
    }
    return found;
  });
}
