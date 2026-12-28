// Where the drivable world ends, so that it looks like land and not like a wall: pines behind the ditch, pasture fences,
// soft ground farther out, and barriers across the ends of roads. Where all of it is; no rendering (see edgesview.js).
import { beside, free, FENCES, WALLS } from './countryside.js';
import { random } from './surfaces.js';

const BLOCK = 118; // m of road with the same edge
const GAP = 46; // m from an intersection that stay open
/** [kind, m between trees, from, to: m from the centerline, share that stands, smallest, largest] */
const BELT = [['thicket', 9.5, 18.5, 20.5, 0.62, 0.4, 0.62], ['pine', 7.2, 20, 24.5, 0.92, 0.85, 1.2], ['pine', 7.2, 26, 31, 0.92, 0.95, 1.35], ['cedar', 16, 24, 32, 0.6, 0.8, 1.2], ['pine', 9, 31.5, 35, 0.85, 1, 1.35]];

/** What lines each stretch of the country roads that nothing else lines: [{ road, side, from, to, kind: 'pines' | 'fence' }]. */
export function edgeRuns(net) {
  const rnd = random(1818);
  const runs = [];
  for (const road of net.roads) {
    if (road.type === 'ramp' || road.city) continue;
    for (const side of [1, -1]) {
      for (let s = road.ends[0] ? GAP : 4; s < road.length - (road.ends[1] ? GAP : 4); s += BLOCK) {
        const to = Math.min(s + BLOCK, road.length - (road.ends[1] ? GAP : 4));
        const covered = (list, a, b) => list.some(([id, on, from, end]) => id === road.id && on === side && (from === 'mouth' || (from < b && end > a)));
        const kind = rnd() < 0.34 && road.type === 'rural' && !road.stub ? 'fence' : 'pines';
        if (covered(FENCES, s, to)) continue;
        runs.push({ road, side, from: s, to, kind: kind === 'fence' && covered(WALLS, s, to) ? 'pines' : kind, woods: covered(WALLS, s, to) });
      }
    }
  }
  return runs;
}

/** The pines behind the ditch, as buildTrees() plants them. shut(x, z): something else needs the place. */
export function plantBelt(net, shut) {
  const rnd = random(1850);
  const trees = [];
  for (const { road, side, from, to, kind, woods } of edgeRuns(net)) {
    const belt = woods ? BELT.slice(2) : kind === 'fence' ? BELT.slice(2) : BELT; // behind a pasture only the far ones
    for (const [tree, gap, near, far, share, least, most] of belt) {
      for (let s = from + rnd() * gap; s < to; s += gap * (0.8 + rnd() * 0.4)) {
        const [stands, off, size, turn, tint] = [rnd() < share, rnd(), rnd(), rnd() * 6.3, 0.82 + rnd() * 0.34];
        if (!stands) continue;
        const { x, z } = beside(net, road, s, side, near + off * (far - near) - 4.8 + (road.type === 'interstate' || road.type === 'freeway' ? 4 : 0));
        if (net.clearance(x, z) < 11 || !free(net, x, z, 4) || shut(x, z)) continue;
        trees.push({ kind: tree, x, z, y: net.getTerrainHeight(x, z) - (tree === 'thicket' ? 0.3 : 0.1), scale: least + (most - least) * size, turn, tint });
      }
    }
  }
  // Behind the barriers at the ends of roads
  for (const { x, z, dx, dz, half } of roadEnds(net)) {
    for (let row = 0; row < 3; row++) for (let lat = -half - 14; lat <= half + 14; lat += 5.2) {
      const [a, b] = [16 + row * 6 + rnd() * 3, lat + (rnd() - 0.5) * 3];
      const [tx, tz] = [x + dx * a - dz * b, z + dz * a + dx * b];
      if (net.clearance(tx, tz) < 5 || shut(tx, tz) || net.land.taken(tx, tz)) continue;
      trees.push({ kind: row || rnd() < 0.4 ? 'pine' : 'thicket', x: tx, z: tz, y: net.getTerrainHeight(tx, tz) - 0.2, scale: 0.55 + rnd() * 0.5 + row * 0.15, turn: rnd() * 6.3, tint: 0.84 + rnd() * 0.3 });
    }
  }
  return trees;
}

/** Posts of the pasture fences: [[{ x, y, z }]] in runs. solids: what stands there already. */
export const PASTURE = { gap: 3, out: 9.8 };
export function pastureRuns(net, solids = []) {
  const squares = new Map();
  const key = (x, z) => `${Math.floor(x / 12)}|${Math.floor(z / 12)}`;
  for (const o of solids) { const k = key(o.x, o.z); if (!squares.has(k)) squares.set(k, []); squares.get(k).push(o); }
  const crowd = (x, z) => { for (let i = -1; i < 2; i++) for (let j = -1; j < 2; j++) if (squares.get(key(x + i * 12, z + j * 12))?.some((o) => Math.hypot(o.x - x, o.z - z) < Math.min(9, Math.max(o.hx, o.hz)) + 1.9)) return true; return false; };
  const runs = [];
  for (const { road, side, from, to, kind } of edgeRuns(net)) {
    if (kind !== 'fence') continue;
    let posts = [];
    const end = () => { if (posts.length > 4) runs.push(posts); posts = []; };
    for (let s = from; s <= to; s += PASTURE.gap) {
      const { x, z } = beside(net, road, s, side, PASTURE.out);
      if (!free(net, x, z, 0.6, 5) || crowd(x, z)) end(); else posts.push({ x, y: net.getTerrainHeight(x, z), z });
    }
    end();
  }
  return runs;
}

/** Where roads stop short: [{ road, x, y, z, dx, dz: out of the world, half: of the pavement's width }], x and z at the barrier. */
export function roadEnds(net) {
  return net.roads.flatMap((road) => (road.type === 'ramp' ? [] : [[0, -1], [1, 1]].flatMap(([end, dir]) => {
    if (road.ends[end] || road.open || road.city) return [];
    const p = net.sample(road, end ? road.length - 3.2 : 3.2);
    return [{ road, x: p.x, y: p.h, z: p.z, dx: p.dx * dir, dz: p.dz * dir, half: road.paved }];
  })));
}
