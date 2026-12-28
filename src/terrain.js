// The land around the country roads: which state it is in, its hills, and the ditches beside the pavement. Pure maths,
// no rendering (see world.js for how it is drawn), so tests can run it in Node.
//
// The ground has two layers. A grid of points, drawn in chunks, holds the hills. It is too coarse for a ditch, so a
// strip with finer points follows both sides of every road and is laid over it. getTerrainHeight() in network.js
// knows both and gives whatever is on top.
import { SimplexNoise } from 'three/addons/math/SimplexNoise.js';

export const GRID = 8; // m between the grid's points
const REACH = 170; // m from a road within which the land still knows its height

/** Beside the pavement, in m from its edge. On a two-lane road, whose edge is 4.8 m from the centerline, that is 6 to 10 m. */
export const SHOULDER = 1.2; // level up to here
export const DITCH = { from: SHOULDER, to: 5.2, deep: 0.8 }; // and rolling from there on
export const STRIP = { end: 13, buried: 14.6 }; // where the strip follows the land, and where it has gone under the grid

const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
const lerp = (a, b, t) => a + (b - a) * t;
export const smoothstep = (a, b, v) => {
  const t = clamp((v - a) / (b - a), 0, 1);
  return t * t * (3 - 2 * t);
};

// ---------------------------------------------------------------- states

export const STATES = ['MS', 'AL', 'TN', 'GA'];

/** Which state a point belongs to. */
export function stateAt(x, z) {
  const n = -z;
  if (n < 500) return x > 1650 ? 'GA' : 'MS';
  if (x < 750) return 'MS';
  if (n > 1800) return 'TN';
  if (x < 2100) return 'AL';
  return n > 1285 ? 'TN' : 'GA';
}

/** Share of each state around a point, so colours and hills blend across borders. */
export function stateWeights(x, z) {
  const w = { MS: 0, AL: 0, TN: 0, GA: 0 };
  for (const dx of [-80, 0, 80]) for (const dz of [-80, 0, 80]) w[stateAt(x + dx, z + dz)] += 1 / 9;
  return w;
}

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

const HILLS = { MS: 0.6, AL: 8, TN: 12, GA: 2.5 }; // m of relief along the road
const FAR_HILLS = { MS: 0, AL: 6, TN: 22, GA: 1 }; // m added away from it
const SWELLS = { MS: 5.6, AL: 5, TN: 5.4, GA: 5.2 }; // m that the noise goes up, and down

const mix = (w, table) => STATES.reduce((sum, s) => sum + w[s] * table[s], 0);

/** What a road is laid on. */
export const naturalHeight = (x, z) => 1.5 + mix(stateWeights(x, z), HILLS) * (0.5 + 0.5 * rolling(x, z));

/** The open land, o m from the nearest pavement. */
function openLand(net, x, z, o) {
  const w = stateWeights(x, z);
  let h = 1.5 + mix(w, HILLS) * (0.5 + 0.5 * rolling(x, z))
    + mix(w, FAR_HILLS) * smoothstep(45, 170, o) * (0.5 + 0.5 * rolling(x * 1.6 + 400, z * 1.6))
    + mix(w, SWELLS) * swells(x, z) * (1 - 0.92 * (net.land?.settled(x, z) ?? 0));
  // Alabama: red-clay banks where the road was cut through the ridges
  h += w.AL * 5.5 * smoothstep(13, 26, o) * (1 - smoothstep(40, 90, o)) * clamp(rolling(x * 2.1, z * 2.1 + 90) + 0.35, 0, 1);
  return h;
}

/** From the level of the road into the hills. */
const intoHills = (o) => smoothstep(DITCH.to, 42, o);
/** The height of several roads at a place between them; the nearest counts most. sources: [{ out, h }] */
function level(sources) {
  let [sum, all] = [0, 0];
  for (const { out, h } of sources) { const w = Math.max(out, 0.5) ** -3; sum += w * h; all += w; }
  return sum / all;
}
const EDGE = 0.1; // m that the ground beside the pavement lies below it

// ---------------------------------------------------------------- beside the roads

/** How deep the ditch is, out m from the pavement: round at the bottom and at both brims. */
const ditch = (out) => (out <= DITCH.from || out >= DITCH.to ? 0 : (DITCH.deep - EDGE) * Math.sin((Math.PI * (out - DITCH.from)) / (DITCH.to - DITCH.from)) ** 2);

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
  for (const stop of net.stops) {
    const out = stop.distance(x, z);
    if (out < STRIP.buried) add({ out, h: stop.level(stop.local(x, z).a), stop });
  }
  if (paved > -Infinity) return { y: paved, out: 0, low: 0, paved: true };
  if (!sources.length) return null;

  const out = Math.min(...sources.map((o) => o.out));
  let deep = 0;
  for (const a of sources) {
    let d = a.road ? ditch(a.out) : 0;
    if (!d) continue;
    for (const b of sources) if (b !== a) d *= smoothstep(1.5, b.node ? 14 : 9, b.out); // it ends before it meets another road
    if (d > 0.01) deep = Math.max(deep, d * ditchShare(net, a.road, a.s, a.side, x, z));
  }
  let y = level(sources) - EDGE * smoothstep(0, SHOULDER, out) - deep;
  const far = intoHills(out);
  if (far) y = lerp(y, openLand(net, x, z, out), far);
  const { rail } = net;
  if (rail && x > rail.west && x < rail.east) y = Math.min(y, rail.h - 0.16 + 1.5 * smoothstep(3, 14, Math.abs(z - rail.z)));
  if (out > STRIP.end) y = lerp(y, net.chunkHeight(x, z) - 0.2, (out - STRIP.end) / (STRIP.buried - STRIP.end));
  return { y, out, low: deep / (DITCH.deep - EDGE), paved: false };
}

// ---------------------------------------------------------------- the grid

/** Highest that the grid may be, d m from what the strip covers, so that it never shows through. */
const under = (d, ditched) => (ditched ? Math.max(-2, -0.95 + 0.11 * (d - 3.2)) : -0.45 + 0.058 * d);

/** The grid of heights: { minX, minZ, nx, nz, step, height, out: m to the nearest pavement, apart: or stop }. */
export function layGrid(net) {
  const minX = -480, maxX = 3480, minZ = -2480, maxZ = 480;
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
  const roadOut = net.stops.length ? out.slice() : out;
  for (const stop of net.stops) lay(false, (visit) => {
    const { x: cx, z: cz } = stop.at(0, stop.deep / 2);
    visit(cx, cz, (x, z) => ({ d: stop.distance(x, z), h: stop.level(stop.local(x, z).a) }));
  });

  if (net.rail) { // a level bed for the track
    for (let i = 0; i < nx; i++) {
      const x = minX + i * GRID;
      if (x < net.rail.west - GRID || x > net.rail.east + GRID) continue;
      for (let j = 0; j < nz; j++) if (Math.abs(minZ + j * GRID - net.rail.z) < 12) ceiling[j * nx + i] = Math.min(ceiling[j * nx + i], net.rail.h - 0.5);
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
      if (weight[n]) h = lerp(sum[n] / weight[n] - EDGE, h, intoHills(out[n]));
      height[n] = Math.min(ceiling[n], h);
    }
  }
  return { minX, minZ, nx, nz, step: GRID, height, out: roadOut, apart: out };
}
