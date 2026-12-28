// What grows and lies about between the pavement and the woods: grass, weeds and broom sedge, old sheds, stumps and
// limestone, as thick on the ground as biomes.js has it for each state. Where all of it is; no rendering (see vergeview.js).
import { BIOME_CONFIG, STATES, stateWeights } from './biomes.js';
import { beside, free } from './countryside.js';
import { random } from './surfaces.js';

export const STRETCH = 40; // m of road whose plants are worked out together
const CLUMP = 1.3; // m within which most plants have company
const wild = (road) => road.type === 'rural' || road.type === 'interstate' || road.type === 'freeway'; // elsewhere it is mown

/** All stretches of wild roadside: [{ net, road, seed, from, to, x, z }]. */
export const stretches = (net) => net.roads.flatMap((road, r) => (!wild(road) ? [] : Array.from({ length: Math.ceil(road.length / STRETCH) }, (_, i) => {
  const [from, to] = [i * STRETCH, Math.min(road.length, (i + 1) * STRETCH)];
  const { x, z } = net.sample(road, (from + to) / 2);
  return { net, road, seed: 1 + r * 997 + i * 7, from, to, x, z };
})));

/** Is there room for a plant? It would grow through anything but earth. */
const open = (net, road, s, side, x, z) => !net.land.spanAt(road, s) && !(net.land.tunnel?.road === road && s > net.land.tunnel.from - 4 && s < net.land.tunnel.to + 4)
  && !net.near(x, z, 1.4).length && !net.nodes.some((o) => Math.max(Math.abs(x - o.x), Math.abs(z - o.z)) < o.half + 5)
  && !net.stops.some((o) => o.distance(x, z) < 3) && !net.land.taken(x, z)
  && !net.land.drives.some((d) => d.road === road && d.side === side && Math.abs(d.s - s) < 4.5)
  && !(Math.abs(z - net.rail.z) < 7 && x > net.rail.west - 30 && x < net.rail.east + 30);

/** The plants of one stretch: [{ kind, x, y, z, tall, turn, color, shade }]. The same every time. */
export function plantsOf({ net, road, seed, from, to, x: mx, z: mz }) {
  const rnd = random(seed);
  const w = stateWeights(mx, mz);
  const plants = [];
  for (const side of [-1, 1]) for (const state of STATES) {
    if (!w[state]) continue;
    for (const [kind, on10, [near, far], [low, high], color] of BIOME_CONFIG[state].foreground) {
      const count = Math.floor((on10 * w[state] * (to - from)) / 10 + rnd());
      let [s, out] = [0, 0];
      for (let i = 0; i < count; i++) {
        if (i % 3) { s += (rnd() - 0.5) * 2 * CLUMP; out += (rnd() - 0.5) * 2 * CLUMP; } else { s = from + rnd() * (to - from); out = near + rnd() * (far - near); }
        const [tall, turn, shade] = [low + rnd() * (high - low), rnd() * 6.3, 0.82 + rnd() * 0.36];
        if (out < near || out > far || s < 0 || s > road.length) continue;
        const { x, z } = beside(net, road, s, side, out);
        if (open(net, road, s, side, x, z)) plants.push({ kind, x, y: net.getTerrainHeight(x, z), z, tall, turn, color, shade });
      }
    }
  }
  return plants;
}

/** How much room each needs, m from its middle to where nothing else may stand. */
export const PROPS = { shed: { room: 4.5, view: 70 }, stump: { room: 0.8, view: 0 }, rock: { room: 1, view: 0 } }; // view: m from intersections that stay open
const CELL = 50; // m
/** [{ kind, x, y, z, turn, scale }]. avoid(x, z, room): something else is there. */
export function scatterProps(net, avoid = () => false) {
  const rnd = random(77);
  const found = [];
  for (const road of net.roads.filter(wild)) for (const side of [-1, 1]) for (let from = 0; from < road.length; from += CELL) {
    const p = net.sample(road, Math.min(road.length, from + CELL / 2));
    const w = stateWeights(p.x, p.z);
    for (const state of STATES) for (const [kind, on1000, [near, far], [least, most]] of BIOME_CONFIG[state].props) {
      for (let left = Math.floor((on1000 * w[state] * CELL) / 1000 + rnd()); left > 0; left--) {
        const [s, out, turn, scale] = [from + rnd() * CELL, near + rnd() * (far - near), rnd() * 6.3, least + rnd() * (most - least)];
        if (s > road.length) continue;
        const { x, z } = beside(net, road, s, side, out);
        const { room, view } = PROPS[kind];
        if (net.clearance(x, z) < near - 6 || net.near(x, z, near - 1).length || !free(net, x, z, room) || avoid(x, z, room * scale)) continue;
        if (view && net.nodes.some((o) => Math.hypot(o.x - x, o.z - z) < view)) continue;
        if (found.some((o) => Math.hypot(o.x - x, o.z - z) < room + PROPS[o.kind].room)) continue;
        const corners = [-1, 0, 1].flatMap((a) => [-1, 0, 1].map((b) => net.getTerrainHeight(x + a * room * 0.5, z + b * room * 0.5)));
        const y = Math.min(...corners);
        if (Math.max(...corners) - y > room * 0.42) continue; // too steep to stand on
        found.push({ kind, x, y, z, turn, scale });
      }
    }
  }
  return found;
}
