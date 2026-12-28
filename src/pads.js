// Graded ground beside a road, for pull-offs and building parcels. It has its own axes: a, m along the road in the direction of
// whoever turns in from the near lane, 0 in the middle; and o, m out from the edge of the pavement. No rendering.

export const smoothstep = (a, b, v) => { const t = Math.min(1, Math.max(0, (v - a) / (b - a))); return t * t * (3 - 2 * t); };

/** Those that extend it give half (half its length), deep (how far out it goes), level(a, o) and surfaced(a, o). */
export class Pad {
  /** s: of its middle; side: 1 is right of the route. margin: graded ground beyond both ends; taper: m in which it falls back to the usual verge. */
  constructor(net, road, s, side, { margin = 3, taper = 14 } = {}) {
    Object.assign(this, { net, road: net.road[road], s, side, margin, taper });
    const p = net.sample(this.road, s);
    const edge = side * (side > 0 ? net.pavedRight(this.road, s) : this.road.paved);
    [this.x, this.z] = [p.x - p.dz * edge, p.z + p.dx * edge];
    [this.ax, this.az] = [p.dx * side, p.dz * side];
    [this.ox, this.oz] = [-this.az, this.ax]; // out is always to the right of a
  }

  at(a, o) { return { x: this.x + this.ax * a + this.ox * o, z: this.z + this.az * a + this.oz * o }; }

  local(x, z) {
    const [dx, dz] = [x - this.x, z - this.z];
    return { a: dx * this.ax + dz * this.az, o: dx * this.ox + dz * this.oz };
  }

  /** Height of the road beside a. */
  beside(a) { return this.net.sample(this.road, this.s + this.side * a).h; }

  /** How far out the ground is level at a. */
  reach(a) { return this.deep * (1 - smoothstep(this.half + this.margin, this.half + this.margin + this.taper, Math.abs(a))); }

  /** m from the level ground; 0 on it. */
  distance(x, z) {
    const { a, o } = this.local(x, z);
    return Math.hypot(Math.max(0, Math.abs(a) - this.half - this.margin), Math.max(0, o - this.deep, -o));
  }
}
