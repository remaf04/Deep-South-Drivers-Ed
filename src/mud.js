// How soft the ground is far from the road: the world's outer edge, which slows a car down instead of stopping it.

export const EDGE = {
  trees: [18, 35], // m from the centerline: the belt of pines
  soft: 45, // m from the centerline: from here on the ground gives way
  deep: 62, // and here it is as soft as it gets
  mud: { drag: 0.95, most: 2.3 }, // 1/s: how fast the ground takes the speed away, at soft and far out
};

/** How soft the ground is, 0..1: nothing near roads, lots and houses, all of it far away from them. */
export function softness(net, x, z) {
  if (!net.terrain) return 0;
  const { minX, minZ, nx, nz, step, apart } = net.terrain;
  const [i, j] = [(x - minX) / step, (z - minZ) / step];
  const [a, b] = [Math.floor(i), Math.floor(j)];
  if (a < 0 || b < 0 || a >= nx - 1 || b >= nz - 1) return 1;
  const at = (u, v) => Math.min(200, apart[(b + v) * nx + a + u]);
  const [u, v] = [i - a, j - b];
  const out = (at(0, 0) * (1 - u) + at(1, 0) * u) * (1 - v) + (at(0, 1) * (1 - u) + at(1, 1) * u) * v; // from the edge of the pavement
  const t = Math.min(1, Math.max(0, (out + 4.8 - EDGE.soft) / (EDGE.deep - EDGE.soft)));
  if (!t || net.land?.yards.some((o) => o.deep === undefined && Math.hypot(x - o.x, z - o.z) < o.r + 4)) return 0;
  return t * t * (3 - 2 * t);
}
