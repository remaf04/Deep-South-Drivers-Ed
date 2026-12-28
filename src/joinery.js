// What the parts of a drawn car are made with: openings cut out of its skin, panels let into them or standing proud of them,
// each with real edges, and bars that follow the bodywork. The skin is one of coachwork.js, its right half.
// In metres: +x forward, +y up, +z right. Outlines are as in outlines.js: 'side' as [x, y], 'front' and 'back' as [z, y].
import * as THREE from 'three';

const lerp = (a, b, t) => a + (b - a) * t;
export const areaOf = (polygon) => polygon.reduce((sum, [u, v], i) => { const [a, b] = polygon[(i + 1) % polygon.length]; return sum + u * b - a * v; }, 0) / 2;
export const spanOf = (polygons, axis) => { const all = polygons.flatMap((p) => p.map((q) => q[axis])); return [Math.min(...all), Math.max(...all)]; };

/**
 * For each view: which measures of a point it sees, which way it looks (axis, sign), how squarely the skin has to face it.
 * 'ahead' and 'behind' look at a corner of the car, for what goes round it: [z - x, y] and [z + x, y].
 */
export const VIEWS = {
  ahead: { mix: -1, w: 1, facing: 0.3 }, behind: { mix: 1, w: 1, facing: 0.15 },
  side: { u: 0, w: 1, axis: 2, sign: 1, facing: 0.2 }, top: { u: 0, w: 2, axis: 1, sign: 1, facing: 0.5 },
  front: { u: 2, w: 1, axis: 0, sign: 1, facing: 0.24 }, back: { u: 2, w: 1, axis: 0, sign: -1, facing: 0.24 },
};
/** How far across a view the corner at i of an array of points is, and how far toward it; or how squarely, of an array of normals. */
export const acrossOf = ({ mix, u }, A, i) => (mix ? A[i + 2] + mix * A[i] : A[i + u]);
export const towardOf = ({ mix, axis, sign }, A, i) => (mix ? (A[i + 2] - mix * A[i]) * Math.SQRT1_2 : A[i + axis] * sign);
/** How far back along the car the pieces of a view may lie; what faces the same way elsewhere is behind something. */
export const REACH = { side: () => [-9, 9], top: () => [-9, 9], front: (s) => [s.tip - 0.8, 9], back: (s) => [-9, s.end + 0.8], ahead: (s) => [s.tip - 0.9, 9], behind: (s) => [-9, s.end + 0.9] };

/** Is [u, v] within a polygon? */
export const within = (polygon, u, v) => polygon.reduce((is, [x0, y0], i) => { const [x1, y1] = polygon[(i + 1) % polygon.length]; return (y0 > v) !== (y1 > v) && u < ((x1 - x0) * (v - y0)) / (y1 - y0) + x0 ? !is : is; }, false);

/** Only what lies between two values of u (axis 0) or v (axis 1). */
export function between(polygon, axis, from, to) {
  let out = polygon;
  for (const [limit, sign] of [[from, 1], [to, -1]]) {
    const next = [];
    for (let k = 0; k < out.length; k++) {
      const [p, q] = [out[k], out[(k + 1) % out.length]];
      const [a, b] = [(p[axis] - limit) * sign, (q[axis] - limit) * sign];
      if (a >= 0) next.push(p);
      if ((a > 0 && b < 0) || (a < 0 && b > 0)) next.push([lerp(p[0], q[0], a / (a - b)), lerp(p[1], q[1], a / (a - b))]);
    }
    out = next;
  }
  return out;
}

/** The same shape with its edge moved inward by d. */
export function inset(polygon, d) {
  const line = areaOf(polygon) < 0 ? [...polygon].reverse() : polygon;
  return line.map(([x, y], i) => {
    const [[a, b], [c, e]] = [line.at(i - 1), line[(i + 1) % line.length]];
    const [l0, l1] = [Math.hypot(x - a, y - b), Math.hypot(c - x, e - y)];
    const [n0, n1] = [[-(y - b) / l0, (x - a) / l0], [-(e - y) / l1, (c - x) / l1]];
    const k = d / Math.max(0.35, 1 + n0[0] * n1[0] + n0[1] * n1[1]); // no spikes at sharp corners
    return [x + (n0[0] + n1[0]) * k, y + (n0[1] + n1[1]) * k];
  });
}

/** A band along the inside of an outline, d wide, as one polygon for each of its edges. skip(a, b): edges without one. */
export function border(polygon, d, skip = () => false) {
  const line = areaOf(polygon) < 0 ? [...polygon].reverse() : polygon;
  const inner = line.map(([x, y], i) => {
    const [[a, b], [c, e]] = [line.at(i - 1), line[(i + 1) % line.length]];
    const [l0, l1] = [Math.hypot(x - a, y - b) || 1, Math.hypot(c - x, e - y) || 1];
    const [n0, n1] = [[-(y - b) / l0, (x - a) / l0], [-(e - y) / l1, (c - x) / l1]];
    const k = d / Math.max(0.35, 1 + n0[0] * n1[0] + n0[1] * n1[1]);
    return [x + (n0[0] + n1[0]) * k, y + (n0[1] + n1[1]) * k];
  });
  return line.flatMap((a, i) => { const j = (i + 1) % line.length; return skip(a, line[j]) ? [] : [[a, line[j], inner[j], inner[i]]]; });
}

// ---------------------------------------------------------------- cutting

/** A polygon as few convex pieces, each turning to the left. */
export function convex(polygon) {
  const line = areaOf(polygon) < 0 ? [...polygon].reverse() : polygon;
  const pieces = THREE.ShapeUtils.triangulateShape(line.map(([a, b]) => new THREE.Vector2(a, b)), []).filter((t) => Math.abs(areaOf(t.map((k) => line[k]))) > 1e-9);
  for (const t of pieces) if (areaOf(t.map((k) => line[k])) < 0) t.reverse();
  const bends = (p) => p.every((k, i) => { const [[ax, ay], [bx, by], [cx, cy]] = [line[k], line[p[(i + 1) % p.length]], line[p[(i + 2) % p.length]]]; return (bx - ax) * (cy - by) - (by - ay) * (cx - bx) >= -1e-9; });
  for (let found = true; found;) {
    found = false;
    search: for (let i = 0; i < pieces.length; i++) for (let j = i + 1; j < pieces.length; j++) {
      const [p, q] = [pieces[i], pieces[j]];
      for (let a = 0; a < p.length; a++) {
        const b = q.findIndex((k, n) => k === p[(a + 1) % p.length] && q[(n + 1) % q.length] === p[a]);
        if (b < 0) continue;
        const one = [...Array.from({ length: p.length }, (_, k) => p[(a + 1 + k) % p.length]), ...Array.from({ length: q.length - 2 }, (_, k) => q[(b + 2 + k) % q.length])];
        if (!bends(one)) continue;
        pieces.splice(j, 1);
        pieces[i] = one;
        found = true;
        break search;
      }
    }
  }
  return pieces.map((p) => p.map((k) => line[k]));
}

/** What of a convex polygon lies left of the line from a to b, and what lies right of it. */
function split(polygon, [ax, ay], [bx, by]) {
  const [left, right] = [[], []];
  const side = polygon.map(([u, v]) => { const d = (bx - ax) * (v - ay) - (by - ay) * (u - ax); return Math.abs(d) < 1e-9 ? 0 : d; });
  if (side.every((d) => d >= 0)) return [polygon, right];
  if (side.every((d) => d <= 0)) return [left, polygon];
  polygon.forEach((p, i) => {
    const k = (i + 1) % polygon.length;
    if (side[i] >= 0) left.push(p);
    if (side[i] <= 0) right.push(p);
    if (side[i] * side[k] < 0) { const t = side[i] / (side[i] - side[k]); const at = [lerp(p[0], polygon[k][0], t), lerp(p[1], polygon[k][1], t)]; left.push(at); right.push(at); }
  });
  return [left, right];
}

/**
 * Shares out the skin among regions, the first of them first, and leaves the rest to the body. regions: name -> [view, polygons,
 * { least, reach, cut }] or a list of those, for what reaches round a corner. cut: [x, way]: only what lies beyond x that way.
 * Returns { body: { positions, normals }, of(name) -> pieces for panel() and rim() }.
 */
export function carve(s, regions) {
  const { positions: P, normals: N, lifts } = s;
  const list = Object.entries(regions).map(([name, one]) => ({
    name, pieces: [],
    looks: (typeof one[0] === 'string' ? [one] : one).flatMap(([view, polygons, { least = VIEWS[view].facing, reach = REACH[view](s), cut = null } = {}]) => polygons.filter((p) => p.length > 2 && Math.abs(areaOf(p)) > 1e-7).map((polygon) => ({ ...VIEWS[view], polygon, parts: convex(polygon), box: [...spanOf([polygon], 0), ...spanOf([polygon], 1)], least, reach, cut }))),
  }));
  const [positions, normals] = [[], []];
  const TRI = [[0, 0], [1, 0], [0, 1]];
  for (let i = 0; i < P.length; i += 9) {
    const x = (P[i] + P[i + 3] + P[i + 6]) / 3;
    let rest = [TRI], touched = false;
    for (const region of list) {
      const seen = [];
      for (const look of region.looks) {
        const { w, least, reach, box: [u0, u1, v0, v1] } = look;
        if (x < reach[0] || x > reach[1]) continue;
        const [au, bu, cu, aw, bw, cw] = [acrossOf(look, P, i), acrossOf(look, P, i + 3), acrossOf(look, P, i + 6), P[i + w], P[i + 3 + w], P[i + 6 + w]];
        if (Math.min(au, bu, cu) > u1 || Math.max(au, bu, cu) < u0 || Math.min(aw, bw, cw) > v1 || Math.max(aw, bw, cw) < v0) continue;
        if (towardOf(look, N, i) + towardOf(look, N, i + 3) + towardOf(look, N, i + 6) < least * 3) continue;
        const area = (bu - au) * (cw - aw) - (cu - au) * (bw - aw);
        if (Math.abs(area) < 1e-8) continue;
        // The polygon in shares of the triangle's own corners, where every view speaks the same language
        const own = ([a, b]) => [((a - au) * (cw - aw) - (cu - au) * (b - aw)) / area, ((bu - au) * (b - aw) - (a - au) * (bw - aw)) / area];
        let parts = look.parts.map((p) => { const q = p.map(own); return area > 0 ? q : q.reverse(); }), outline = look.polygon.map(own);
        if (look.cut) {
          const [at, way] = look.cut, [c0, c1, c2] = [P[i] - at, P[i + 3] - P[i], P[i + 6] - P[i]].map((c) => c * way);
          const square = c1 * c1 + c2 * c2;
          if (square < 1e-10) { if (c0 < 0) continue; } else {
            const p = [(-c0 * c1) / square, (-c0 * c2) / square], q = [p[0] + c2 / Math.sqrt(square), p[1] - c1 / Math.sqrt(square)];
            parts = parts.map((part) => split(part, p, q)[0]).filter((part) => part.length > 2);
            outline = split(outline, p, q)[0];
          }
        }
        if (parts.length) seen.push({ parts, outline });
      }
      if (!seen.length || !rest.length) continue;
      const outlines = seen.map((o) => o.outline);
      let left = rest;
      for (const { parts } of seen) for (const part of parts) {
        const next = [];
        for (const piece of left) {
          let inside = piece;
          for (let k = 0; k < part.length && inside.length; k++) {
            const [is, not] = split(inside, part[k], part[(k + 1) % part.length]);
            if (not.length > 2 && areaOf(not) > 1e-7) next.push(not);
            inside = is.length > 2 && areaOf(is) > 1e-7 ? is : [];
          }
          if (inside.length) region.pieces.push({ i, piece: inside, outlines });
        }
        left = next;
      }
      if (left.length !== rest.length || left.some((p, k) => p !== rest[k])) { rest = left; touched = true; }
    }
    if (!touched) { for (let k = 0; k < 9; k++) { positions.push(P[i + k]); normals.push(N[i + k]); } continue; }
    for (const piece of rest) {
      const at = piece.map(([a, b]) => [P, N].map((A) => [0, 1, 2].map((k) => A[i + k] * (1 - a - b) + A[i + 3 + k] * a + A[i + 6 + k] * b)));
      for (let k = 2; k < at.length; k++) for (const [p, n] of [at[0], at[k - 1], at[k]]) { positions.push(...p); normals.push(...n); }
    }
  }
  const mixed = (A, i, a, b) => [0, 1, 2].map((k) => A[i + k] * (1 - a - b) + A[i + 3 + k] * a + A[i + 6 + k] * b);
  const worked = new Map();
  /**
   * Every piece with its corners in space: [{ p, n, lift }, ...], and whether the edge after each is the outline of the region.
   * beside: a region that it goes over into, without an outline between them.
   */
  const of = (name, beside = null) => {
    const as = `${name}|${beside}`;
    if (worked.has(as)) return worked.get(as);
    const { pieces } = list.find((r) => r.name === name);
    const next = new Map(); // triangle of the skin -> the outlines of the region beside in it
    if (beside) for (const { i, outlines } of list.find((r) => r.name === beside).pieces) next.set(i, outlines);
    const count = new Map();
    const key = (p) => p.map((c) => Math.round(c * 2e4)).join();
    const out = pieces.map(({ i, piece, outlines }) => {
      const corners = piece.map(([a, b]) => { const lift = new THREE.Vector3(...mixed(lifts, i, a, b)).normalize().toArray(); const p = mixed(P, i, a, b); return { p, n: new THREE.Vector3(...mixed(N, i, a, b)).normalize().toArray(), lift, key: key(p), at: [a, b] }; });
      corners.forEach((c, k) => { const e = `${c.key}|${corners[(k + 1) % corners.length].key}`; count.set(e, (count.get(e) ?? 0) + 1); });
      return { corners, outlines: [...outlines, ...next.get(i) ?? []] };
    });
    const result = out.map(({ corners, outlines }) => ({ corners, edge: corners.map((c, k) => {
      const d = corners[(k + 1) % corners.length];
      if (c.key === d.key || count.has(`${d.key}|${c.key}`)) return false;
      if (Math.abs(c.p[2]) < 1e-4 && Math.abs(d.p[2]) < 1e-4) return false; // the other half goes on there
      const middle = [(c.at[0] + d.at[0]) / 2, (c.at[1] + d.at[1]) / 2];
      return !outlines.some((o) => within(o, ...middle) && o.every((p, m) => apart(middle, p, o[(m + 1) % o.length]) > 1e-3)) // one that only a cut has made
        && !(beside && [1, -1].every((way) => { const [ex, ey] = [d.at[0] - c.at[0], d.at[1] - c.at[1]]; const by = 4e-3 * way / Math.hypot(ex, ey); return outlines.some((o) => within(o, middle[0] - ey * by, middle[1] + ex * by)); }));
    }) }));
    worked.set(as, result);
    return result;
  };
  return { body: { positions, normals }, of };
}
const apart = ([x, y], [ax, ay], [bx, by]) => { const [dx, dy] = [bx - ax, by - ay]; const t = Math.max(0, Math.min(1, ((x - ax) * dx + (y - ay) * dy) / (dx * dx + dy * dy || 1))); return Math.hypot(x - ax - dx * t, y - ay - dy * t); };

const shapeOf = (positions, normals = null) => {
  const g = new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  if (normals) g.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3)); else g.computeVertexNormals();
  g.userData.shaded = true; // see smooth() in vehicles.js
  return g;
};
const pushed = ({ p, lift }, by) => p.map((c, k) => c + lift[k] * by);
/** The pieces of a region as a panel, by m off the skin: below 0 it is let in. flat: how evenly it shines, 1 for a pane without a curve. */
export function panel(pieces, by, flat = 0) {
  const [positions, normals] = [[], []];
  const mean = new THREE.Vector3();
  if (flat) { for (const { corners } of pieces) for (const { n } of corners) mean.add(new THREE.Vector3(...n)); mean.normalize(); }
  for (const { corners } of pieces) {
    const at = corners.map((c) => [pushed(c, by), flat ? new THREE.Vector3(...c.n).lerp(mean, flat).normalize().toArray() : c.n]);
    for (let k = 2; k < at.length; k++) for (const [p, n] of [at[0], at[k - 1], at[k]]) { positions.push(...p); normals.push(...n); }
  }
  return shapeOf(positions, normals);
}
/** The edge all round a region, from a to b m off the skin. It is seen from outside where it goes up, from inside where it goes down. */
export function rim(pieces, a, b) {
  const positions = [];
  for (const { corners, edge } of pieces) corners.forEach((c, k) => {
    if (!edge[k]) return;
    const d = corners[(k + 1) % corners.length];
    const [p, q, r, t] = [pushed(c, a), pushed(d, a), pushed(d, b), pushed(c, b)];
    positions.push(...p, ...q, ...r, ...p, ...r, ...t);
  });
  return shapeOf(positions);
}

// ---------------------------------------------------------------- on the skin

/** The point of the skin at (a, b) of a view, the outermost one: { p, n }, or null beside it. */
export function spot(s, view, a, b, reach = REACH[view](s)) {
  const { positions: P, normals: N } = s;
  const look = VIEWS[view], { w } = look;
  let [best, far] = [null, -Infinity];
  for (let i = 0; i < P.length; i += 9) {
    const [au, bu, cu] = [acrossOf(look, P, i) - a, acrossOf(look, P, i + 3) - a, acrossOf(look, P, i + 6) - a];
    if ((au > 0 && bu > 0 && cu > 0) || (au < 0 && bu < 0 && cu < 0)) continue;
    const [aw, bw, cw] = [P[i + w] - b, P[i + 3 + w] - b, P[i + 6 + w] - b];
    if ((aw > 0 && bw > 0 && cw > 0) || (aw < 0 && bw < 0 && cw < 0)) continue;
    const area = (bu - au) * (cw - aw) - (cu - au) * (bw - aw);
    if (Math.abs(area) < 1e-9 || towardOf(look, N, i) + towardOf(look, N, i + 3) + towardOf(look, N, i + 6) < 0.05) continue;
    const k1 = (-au * (cw - aw) + (cu - au) * aw) / area, k2 = (-(bu - au) * aw + au * (bw - aw)) / area, k0 = 1 - k1 - k2;
    if (k0 < -1e-6 || k1 < -1e-6 || k2 < -1e-6) continue;
    const at = [0, 1, 2].map((k) => P[i + k] * k0 + P[i + 3 + k] * k1 + P[i + 6 + k] * k2);
    if (at[0] < reach[0] || at[0] > reach[1] || towardOf(look, at, 0) <= far) continue;
    far = towardOf(look, at, 0);
    best = { p: at, n: new THREE.Vector3(...[0, 1, 2].map((k) => N[i + k] * k0 + N[i + 3 + k] * k1 + N[i + 6 + k] * k2)).normalize().toArray() };
  }
  return best;
}
/**
 * The points of a line of a view, by m off the skin, with more between them so that it stays close to it; straight: off it the way
 * the view looks, by more where the skin turns away. */
export function traced(s, view, line, by = 0, step = 0.14, reach = undefined, straight = false) {
  const { axis, sign } = VIEWS[view];
  const out = [];
  line.forEach((q, i) => {
    const before = line[i - 1];
    const n = before ? Math.max(1, Math.round(Math.hypot(q[0] - before[0], q[1] - before[1]) / step)) : 1;
    for (let k = before ? 1 : n; k <= n; k++) {
      const [a, b] = before ? [lerp(before[0], q[0], k / n), lerp(before[1], q[1], k / n)] : q;
      const at = spot(s, view, a, b, reach);
      if (at) out.push({ p: at.p.map((c, m) => c + (straight ? ((m === axis) * sign) / Math.max(0.4, at.n[axis] * sign) : at.n[m]) * by), at: [a, b], n: straight ? [0, 1, 2].map((m) => (m === axis) * sign) : at.n });
    }
  });
  return out;
}
/**
 * A bar along points from traced(): wide across, standing deep on its foot, with its edges broken by edge. closed: it runs into
 * itself; ends: whether it is shut at its two ends.
 */
export function sweep(points, wide, deep, { edge = Math.min(wide * 0.3, deep * 0.5, 0.006), closed = false, ends = true } = {}) {
  const line = points.map(({ p, n }) => ({ p: new THREE.Vector3(...p), n: new THREE.Vector3(...n) }));
  const count = line.length;
  if (count < 2) return shapeOf([], []);
  const half = wide / 2;
  // From one foot over the face to the other
  const section = edge ? [[-half, 0], [-half, deep - edge], [-half + edge, deep], [half - edge, deep], [half, deep - edge], [half, 0]] : [[-half, 0], [-half, deep], [half, deep], [half, 0]];
  const rows = line.map(({ p, n }, i) => {
    const [before, after] = [line[i - 1] ?? (closed ? line[count - 1] : null), line[i + 1] ?? (closed ? line[0] : null)];
    const [t0, t1] = [before ? p.clone().sub(before.p).normalize() : null, after ? after.p.clone().sub(p).normalize() : null];
    const t = (t0 && t1 ? t0.clone().add(t1) : (t0 ?? t1).clone()).normalize();
    const side = n.clone().cross(t).normalize(), up = t.clone().cross(side).normalize();
    const wider = t0 && t1 ? Math.min(1.7, 1 / Math.max(0.3, t0.dot(t))) : 1; // round a corner it is as wide as on the way there
    return { side, up, t, at: section.map(([a, b]) => { const at = p.clone().addScaledVector(side, a * wider).addScaledVector(up, b); return Math.abs(p.z) < 1e-4 && Math.abs(side.z) < 0.5 ? at.setZ(0) : at; }) }; // the other half goes on there
  });
  const turned = section.slice(1).map(([a, b], j) => { const [c, d] = section[j]; const long = Math.hypot(a - c, b - d); return [-(b - d) / long, (a - c) / long]; });
  const [positions, normals] = [[], []];
  const put = (...corners) => { for (const [p, n] of corners) { positions.push(p.x, p.y, p.z); normals.push(n.x, n.y, n.z); } };
  for (let i = 0; i + (closed ? 0 : 1) < count; i++) {
    const [a, b] = [rows[i], rows[(i + 1) % count]];
    turned.forEach(([x, y], j) => {
      const [m, k] = [a, b].map((r) => r.side.clone().multiplyScalar(x).addScaledVector(r.up, y));
      put([a.at[j], m], [b.at[j + 1], k], [a.at[j + 1], m], [a.at[j], m], [b.at[j], k], [b.at[j + 1], k]);
    });
  }
  if (ends && !closed) for (const [row, way] of [[rows[0], -1], [rows.at(-1), 1]]) {
    const n = row.t.clone().multiplyScalar(way);
    const at = way > 0 ? [...row.at].reverse() : row.at;
    for (let k = 2; k < at.length; k++) put([at[0], n], [at[k - 1], n], [at[k], n]);
  }
  return shapeOf(positions, normals);
}
/** What turns round an axis that points along the car: profile as [radius, how far forward]. */
export const turnedOut = (profile, n, [x, y, z], way = 1) => {
  const g = new THREE.LatheGeometry(profile.map(([r, h]) => new THREE.Vector2(Math.max(r, 1e-4), h)), n).rotateZ(-Math.PI / 2 * way).translate(x, y, z).toNonIndexed();
  g.deleteAttribute('uv');
  g.userData.shaded = true;
  return g;
};
