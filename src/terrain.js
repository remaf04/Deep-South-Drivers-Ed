// The land around the country roads: its hills and the ditches beside the pavement, by the presets in biomes.js. Pure maths,
// no rendering (see world.js for how it is drawn), so tests can run it in Node.
//
// The ground has two layers. A grid of points, drawn in chunks, holds the hills. It is too coarse for a ditch, so a
// strip with finer points follows both sides of every road and is laid over it. getTerrainHeight() in network.js
// knows both and gives whatever is on top.
import { SimplexNoise } from 'three/addons/math/SimplexNoise.js';
import { blend, stateWeights } from './biomes.js';

export { stateAt, STATES, stateWeights } from './biomes.js';

export const GRID = 8; // m between the grid's points
const REACH = 170; // m from a road within which the land still knows its height

/** The ditch where the states have these shares: { from, to: m from the pavement, deep: m }. Level before it, rolling after it. */
export function ditchAt(w) {
  const from = blend(w, (b) => b.profile.verge);
  return { from, to: from + blend(w, (b) => b.profile.ditch.wide), deep: blend(w, (b) => b.profile.ditch.deep) };
}
export const STRIP = { end: 13, buried: 14.6 }; // where the strip follows the land, and where it has gone under the grid

const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
const lerp = (a, b, t) => a + (b - a) * t;
export const smoothstep = (a, b, v) => {
  const t = clamp((v - a) / (b - a), 0, 1);
  return t * t * (3 - 2 * t);
};

// ---------------------------------------------------------------- hills

/** Smooth waves in -1..1, a few hundred metres across. The roads go up and down with them. */
export const rolling = (x, z) =>
  0.55 * Math.sin(x * 0.0125 + 1.3 + 0.8 * Math.sin(z * 0.006)) * Math.cos(z * 0.0115 + 0.4)
  + 0.45 * Math.sin(x * 0.021 - z * 0.017 + 2);

let seed = 1927; // the same land every time
const simplex = new SimplexNoise({ random: () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; } });
const OCTAVES = [[190, 0.62], [84, 0.27], [41, 0.11]]; // [m from one rise to the next, share]
/** Layered Simplex noise in -1..1: broad swells with smaller ones on them. */
export const swells = (x, z) => OCTAVES.reduce((sum, [size, share], i) => sum + share * simplex.noise(x / size + i * 31.7, z / size - i * 17.3), 0);

/** 1 along the middle of narrow, winding valleys, 0 between them. */
const hollows = (x, z) => (1 - Math.abs(simplex.noise(x / 260 + 77, z / 260 - 41))) ** 6;

/** What a road is laid on. */
export const naturalHeight = (x, z) => 1.5 + blend(stateWeights(x, z), (b) => b.hills.road) * (0.5 + 0.5 * rolling(x, z));

/** The open land, o m from the nearest pavement. */
function openLand(net, x, z, o) {
  const w = stateWeights(x, z);
  const wild = 1 - 0.92 * (net.land?.settled(x, z) ?? 0);
  const cut = (1 - smoothstep(40, 90, o)) * clamp(rolling(x * 2.1, z * 2.1 + 90) + 0.35, 0, 1); // where the road was dug through a ridge
  return 1.5 + blend(w, (b) => b.hills.road) * (0.5 + 0.5 * rolling(x, z))
    + blend(w, (b) => b.hills.away) * smoothstep(45, 170, o) * (0.5 + 0.5 * rolling(x * 1.6 + 400, z * 1.6))
    + blend(w, (b) => b.hills.swell) * swells(x, z) * wild
    + cut * blend(w, ({ profile: { bank } }) => bank.high * smoothstep(bank.from, bank.to, o))
    - blend(w, (b) => b.hills.hollow) * hollows(x, z) * smoothstep(26, 85, o) * wild;
}

/** From the level of the road into the hills, beyond a ditch. */
const intoHills = (o, to) => smoothstep(to, 42, o);
/** The height of several roads at a place between them; the nearest counts most. sources: [{ out, h }] */
function level(sources) {
  let [sum, all] = [0, 0];
  for (const { out, h } of sources) { const w = Math.max(out, 0.5) ** -3; sum += w * h; all += w; }
  return sum / all;
}
const EDGE = 0.1; // m that the ground beside the pavement lies below it

// ---------------------------------------------------------------- beside the roads

/** How deep the ditch is, out m from the pavement: round at the bottom and at both brims. */
const ditch = (out, { from, to, deep }) => (out <= from || out >= to ? 0 : (deep - EDGE) * Math.sin((Math.PI * (out - from)) / (to - from)) ** 2);

/** Share of its depth the ditch has at s: none at a bridge, in the tunnel, at the railroad and at driveways, and less before houses. */
function ditchShare(net, road, s, side, x, z) {
  let share = 1;
  for (const o of [...(net.land?.spans ?? []), net.land?.tunnel]) if (o?.road === road) share *= smoothstep(2, 16, Math.max(o.from - s, s - o.to));
  for (const d of net.land?.drives ?? []) if (d.road === road && d.side === side) share *= smoothstep(3.6, 6.4, Math.abs(s - d.s)); // a pipe under the driveway
  if (net.rail) share *= smoothstep(6, 16, Math.abs(z - net.rail.z) + Math.max(0, net.rail.west - x, x - net.rail.east));
  return share && share * (1 - 0.6 * (net.land?.settled(x, z) ?? 0));
}

/**
 * The ground within STRIP.buried of a road, an intersection or a stop: { y, out: m from the nearest pavement, low: 0..1,
 * how far down in the ditch, paved }, or null further away.
 */
export function roadside(net, x, z) {
  const sources = [];
  let paved = -Infinity;
  const add = (source) => { if (source.out <= 0) paved = Math.max(paved, source.h); else sources.push(source); };
  for (const { road, s, lat, out, h } of net.near(x, z, STRIP.buried)) {
    if (!net.land?.spanAt(road, s)) add({ road, s, side: Math.sign(lat), out, h });
    else if (out < 0.6) paved = Math.max(paved, h); // nothing beside a bridge but air
  }
  for (const node of net.nodes) {
    const out = Math.max(Math.abs(x - node.x), Math.abs(z - node.z)) - node.half;
    if (out < STRIP.buried) add({ out, h: node.h, node });
  }
  for (const pad of net.pads) {
    const out = pad.distance(x, z);
    if (out > STRIP.buried) continue;
    const { a, o } = pad.local(x, z);
    if (!out && pad.kind === 'row' && o < 0.35) continue; // the gutter
    add({ out, h: pad.level(a, o), stop: pad });
  }
  if (paved > -Infinity) return { y: paved, out: 0, low: 0, paved: true };
  if (!sources.length) return null;

  const out = Math.min(...sources.map((o) => o.out));
  const shape = ditchAt(stateWeights(x, z));
  let deep = 0;
  for (const a of sources) {
    let d = a.road ? ditch(a.out, shape) : 0;
    if (!d) continue;
    for (const b of sources) if (b !== a) d *= smoothstep(1.5, b.node ? 14 : 9, b.out); // it ends before it meets another road
    if (d > 0.01) deep = Math.max(deep, d * ditchShare(net, a.road, a.s, a.side, x, z));
  }
  let y = level(sources) - EDGE * smoothstep(0, shape.from, out) - deep;
  const far = intoHills(out, shape.to);
  if (far) y = lerp(y, openLand(net, x, z, out), far);
  const { rail } = net;
  if (rail && x > rail.west && x < rail.east) y = Math.min(y, rail.h - 0.26 + 1.6 * smoothstep(3, 14, Math.abs(z - rail.z)));
  if (out > STRIP.end) y = lerp(y, net.chunkHeight(x, z) - 0.2, (out - STRIP.end) / (STRIP.buried - STRIP.end));
  return { y, out, low: deep / (shape.deep - EDGE), paved: false };
}

// ---------------------------------------------------------------- the grid

const levelOn = (pad, x, z) => { const { a, o } = pad.local(x, z); return pad.level(a, o); };

/** Highest that the grid may be, d m from what the strip covers, so that it never shows through. */
const under = (d, ditched) => (ditched ? Math.max(-2, -0.95 + 0.11 * (d - 3.2)) : -0.45 + 0.058 * d);

/** The grid of heights: { minX, minZ, nx, nz, step, height, out: m to the nearest pavement, apart: or stop }. */
export function layGrid(net) {
  const minX = -480, maxX = 5032, minZ = -2480, maxZ = 480;
  const nx = (maxX - minX) / GRID + 1;
  const nz = (maxZ - minZ) / GRID + 1;
  const size = nx * nz;
  const out = new Float32Array(size).fill(1e6);
  const [sum, weight] = [new Float32Array(size), new Float32Array(size)];
  const ceiling = new Float32Array(size).fill(1e6);
  const [nearest, itsHeight] = [new Float32Array(size).fill(1e6), new Float32Array(size)];
  /** One road, intersection or stop: calls visit(x, z, fn) for its parts; fn gives { d, h } at a point of the grid. */
  const lay = (ditched, parts) => {
    const touched = [];
    parts((x, z, fn) => {
      const i0 = Math.max(0, Math.ceil((x - REACH - minX) / GRID)), i1 = Math.min(nx - 1, Math.floor((x + REACH - minX) / GRID));
      const j0 = Math.max(0, Math.ceil((z - REACH - minZ) / GRID)), j1 = Math.min(nz - 1, Math.floor((z + REACH - minZ) / GRID));
      for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
        const at = fn(minX + i * GRID, minZ + j * GRID);
        const n = j * nx + i;
        if (at.d >= nearest[n]) continue;
        if (nearest[n] === 1e6) touched.push(n);
        nearest[n] = at.d;
        itsHeight[n] = at.h;
      }
    });
    for (const n of touched) {
      const [d, h] = [nearest[n], itsHeight[n]];
      nearest[n] = 1e6;
      const w = Math.max(d, 0.5) ** -3;
      sum[n] += w * h;
      weight[n] += w;
      out[n] = Math.min(out[n], d);
      if (d < (ditched ? 11 : 6)) ceiling[n] = Math.min(ceiling[n], h + under(d, ditched));
    }
  };
  for (const road of net.roads) lay(true, (visit) => {
    for (let k = 0; k < road.points.length; k += 4) {
      const p = road.points[k];
      const right = net.pavedRight(road, p.s);
      visit(p.x, p.z, (x, z) => {
        const along = (x - p.x) * p.dx + (z - p.z) * p.dz;
        const lat = -(x - p.x) * p.dz + (z - p.z) * p.dx;
        const beyond = Math.max(0, Math.abs(along) - 5);
        const side = Math.abs(lat) - (lat > 0 ? right : road.paved);
        return { d: beyond ? Math.hypot(beyond, Math.max(0, side)) : side, h: p.h };
      });
    }
  });
  for (const node of net.nodes) lay(false, (visit) => visit(node.x, node.z, (x, z) => (
    { d: Math.max(Math.abs(x - node.x), Math.abs(z - node.z)) - node.half, h: node.h })));
  const roadOut = net.pads.length ? out.slice() : out;
  for (const stop of net.pads) lay(false, (visit) => {
    const { x: cx, z: cz } = stop.at(0, stop.deep / 2);
    visit(cx, cz, (x, z) => ({ d: stop.distance(x, z), h: levelOn(stop, x, z) }));
  });

  const floor = new Float32Array(size).fill(-1e6);
  if (net.rail) { // a level bed for the track: hills are cut away before it and hollows filled up
    for (let i = 0; i < nx; i++) {
      const x = minX + i * GRID;
      if (x < net.rail.west - GRID || x > net.rail.east + GRID) continue;
      for (let j = 0; j < nz; j++) {
        const off = Math.abs(minZ + j * GRID - net.rail.z);
        if (off > 26) continue;
        const [n, bed] = [j * nx + i, net.rail.h - 0.55];
        if (off < 12) ceiling[n] = Math.min(ceiling[n], bed);
        floor[n] = bed - 0.36 * Math.max(0, off - 7.5);
      }
    }
  }

  const height = new Float32Array(size);
  for (let j = 0; j < nz; j++) {
    for (let i = 0; i < nx; i++) {
      const x = minX + i * GRID;
      const z = minZ + j * GRID;
      const n = j * nx + i;
      const edge = Math.min(x - minX, maxX - x, z - minZ, maxZ - z);
      let h = openLand(net, x, z, out[n]) * smoothstep(0, 200, edge);
      if (weight[n]) h = lerp(sum[n] / weight[n] - EDGE, h, intoHills(out[n], ditchAt(stateWeights(x, z)).to));
      const even = net.city?.leveled(x, z);
      if (even) h = lerp(h, net.city.level - net.city.pit(x, z), even);
      height[n] = Math.min(ceiling[n], Math.max(floor[n], h));
    }
  }
  return { minX, minZ, nx, nz, step: GRID, height, out: roadOut, apart: out };
}
