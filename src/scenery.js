// Everything the Deep South is known for, put into the country map: what is built into the roads, what stands beside
// them, vines over the trees, and the silhouettes on the horizon.
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { KUDZU, OVERHEAD, VALLEY } from './landmarks.js';
import { buildLandmarks, tide } from './landmarksview.js';
import { buildSights } from './sights.js';
import { createAtlantaSkyline } from './atlanta.js';
import { buildHorizon } from './horizon.js';
import { ASPHALT, drape } from './world.js';
import { lightPools } from './nightview.js';
import { random, roadway } from './surfaces.js';

const GLOWS = 520; // m

/** Kudzu climbs whatever stands at the edge of the woods and lies in heaps before it. */
function vines(net, trees) {
  const rnd = random(1876);
  for (const [id, side, from, to] of KUDZU) {
    const road = net.road[id];
    for (let s = from; s < to; s += 3.1) {
      for (const [kind, near, far, odds] of [['vines', 10.4, 13, 0.95], ['vines', 13, 18, 0.8], ['kudzu', 16, 21, 0.4], ['kudzu', 22, 31, 0.5]]) {
        if (rnd() > odds) continue;
        const p = net.sample(road, s + rnd() * 3);
        const lat = side * ((side > 0 ? net.pavedRight(road, s) : road.paved) + near + rnd() * (far - near));
        const [x, z] = [p.x - p.dz * lat, p.z + p.dx * lat];
        const scale = (0.75 + rnd() * 0.5) * Math.min(1, 0.45 + Math.min(s - from, to - s) / 22);
        if (net.clearance(x, z) < 9 || net.land.taken(x, z) || net.stops.some((o) => o.distance(x, z) < 5) || Math.abs(z - net.rail.z) < 12) continue;
        trees.push({ kind, x, z, y: net.getTerrainHeight(x, z) - 0.15, scale, turn: rnd() * 6.3, tint: 0.86 + rnd() * 0.26 });
      }
    }
  }
}

/** Woods on the slopes of the valley, low enough to look over from the overlook. */
function valleyWoods(net, trees) {
  const rnd = random(1934);
  for (let i = 0; i < 900; i++) {
    const [a, r] = [rnd() * 6.283, 40 + 150 * Math.sqrt(rnd())];
    const [x, z] = [VALLEY.x + Math.cos(a) * r, VALLEY.z + Math.sin(a) * r];
    const y = net.getTerrainHeight(x, z);
    if (y < VALLEY.lake + 0.4 || y > 3.5 - 7 * rnd() + 2 || net.clearance(x, z) < 45 || Math.sin(x * 0.05) * Math.cos(z * 0.043) < -0.25) continue;
    trees.push({ kind: ['hickory', 'cedar', 'oak', 'hickory', 'bush'][Math.floor(rnd() * 5)], x, z, y: y - 0.2, scale: 0.6 + rnd() * 0.4, turn: rnd() * 6.3, tint: 0.85 + rnd() * 0.3 });
  }
}

/** earth: the ground's material. Returns { trees, glow(glows, eye), update(eye, fog, storm) }. */
export function buildScenery(scene, net, solids, earth) {
  const trees = [];
  const built = buildLandmarks(scene, net, solids, earth, OVERHEAD, trees);
  const [sights, lots] = buildSights(scene, net, solids, trees);
  const horizon = buildHorizon(scene, net);
  const atlanta = createAtlantaSkyline(scene, net, solids);
  vines(net, trees);
  valleyWoods(net, trees);
  const all = [...built, ...sights];
  lightPools(scene, all.flatMap((b) => b.pools), '#ffe2b4', 0.2);
  const lot = new THREE.Mesh(mergeGeometries(lots.map(({ road, s0, s1, side, near, far }) => drape(net, road, s0, s1, side, near, far))), roadway({ color: ASPHALT }));
  lot.receiveShadow = true;
  scene.add(lot);
  const lamps = all.flatMap((b) => b.lamps);
  return {
    trees,
    glow(glows, eye) {
      horizon.glow(glows);
      atlanta.glow(glows, eye);
      for (const { x, y, z, color, size, power, f } of lamps) if (Math.hypot(x - eye.x, z - eye.z) < GLOWS) glows.add(x, y, z, color, size, power, f[0], f[1]);
    },
    update(eye, fog, storm) {
      tide.value = (performance.now() / 1000) % 1000;
      horizon.update(eye, fog, storm);
      atlanta.update(eye, fog, storm);
    },
  };
}
