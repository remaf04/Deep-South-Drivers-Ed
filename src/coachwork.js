// The bodies that the game draws itself, built from the outlines in outlines.js: a skin of cross-sections from nose to
// tail, whose rows follow the edges of the windshield, the roof and the trunk, and on it the windows, lamps and grilles,
// cut to their outlines and laid on the metal piece by piece. One half is built and mirrored.
// All in metres: +x forward from the middle of the wheelbase, y up from the road, +z right.
import * as THREE from 'three';
import { mergeGeometries, toCreasedNormals } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { bar, beveled, box, DARK, GLASS, paint } from './bodies.js';
import { footOf, keyOf, outlineOf } from './looks.js';

const BLACK = '#090a0b', CHROME = '#c3c9cd', CLADDING = '#26292c', SEAM = '#2a2e31';
const clamp = (v, a = 0, b = 1) => Math.max(a, Math.min(b, v));
const lerp = (a, b, t) => a + (b - a) * t;
const ease = (a, b, v) => { const t = clamp((v - a) / (b - a)); return t * t * (3 - 2 * t); };
/** Along [[x, y], ...], from the smallest x to the largest or the other way round. */
function along(line, x) {
  const up = line[0][0] < line.at(-1)[0];
  let i = 1;
  while (i < line.length - 1 && (up ? line[i][0] < x : line[i][0] > x)) i++;
  const [[x0, y0], [x1, y1]] = [line[i - 1], line[i]];
  return x0 === x1 ? y1 : lerp(y0, y1, clamp((x - x0) / (x1 - x0)));
}
const flip = (line) => line.map(([a, b]) => [b, a]);

// ---------------------------------------------------------------- the skin

/** The outline of an end with most of its hollows filled: lamps and bumpers make them at the sides, not in the middle. */
function eased(line) {
  const out = Math.sign(line[0][0]);
  return line.map(([x, y], i) => {
    let full = x * out;
    for (let a = 0; a < i; a++) for (let b = i + 1; b < line.length; b++) full = Math.max(full, out * lerp(line[a][0], line[b][0], (y - line[a][1]) / (line[b][1] - line[a][1] || 1)));
    return [out * lerp(x * out, full, 0.75), y];
  });
}
/** Where a line first reaches height y on the way in from an end. */
function reaches(line, y) {
  for (let i = 1; i < line.length; i++) if (line[i][1] >= y) { const [a, b] = [line[i - 1], line[i]]; return a[1] >= y ? a[0] : lerp(a[0], b[0], (y - a[1]) / (b[1] - a[1])); }
  return line.reduce((a, b) => (b[1] > a[1] ? b : a))[0];
}

/** How finely each look is built. rows: up the flank and on to the edge of the roof; across: from there to the middle. */
const DETAIL = {
  fine: { rows: [0, 0.06, 0.16, 0.3, 0.45, 0.6, 0.76, 0.9, 1], upper: [0.3, 0.6, 0.85, 1], across: [0.97, 0.9, 0.74, 0.5, 0.25, 0], runs: [6, 5, 6, 4, 4], arch: 12, bed: 3, lift: 0.002, layer: 0.0015 },
  plain: { rows: [0, 0.3, 0.55, 0.8, 1], upper: [0.6, 1], across: [0.9, 0.5, 0], runs: [3, 2, 3, 2, 2], arch: 5, bed: 1, lift: 0.01, layer: 0.005 },
  spare: { rows: [0, 0.6, 1], upper: [1], across: [0.82, 0.5, 0], runs: [1, 1, 1, 1, 1], arch: 2, bed: 1, lift: 0.03, layer: 0.01 },
};
const FLANK = [[0, 0.945], [0.06, 0.965], [0.3, 0.99], [0.5, 1], [0.72, 0.996], [0.88, 0.98], [1, 0.96]]; // share of the width from the sill to the shoulder
const ROOF = [0, 0.08, 0.2, 0.5, 0.8, 0.955]; // rows over the roof, closer together where it bends
const CORNER = 0.8; // share of the width at which the ends turn into the flanks
const ARCH = { sedan: 0.06, suv: 0.07, pickup: 0.1 }; // m between tire and fender

/** The skin of one half as { positions, normals, ... }, and the lines that other parts go by. */
function skinOf(v, look) {
  const detail = DETAIL[look];
  const o = outlineOf(v);
  const { front: L, half, axle: A, wheelRadius: r } = v;
  const pickup = Boolean(o.bed);
  const arch = r + ARCH[v.class];
  const [tip, end] = [o.top[0][0], (o.bed ?? o.top).at(-1)[0]];
  const [nose, tail] = [o.nose, o.tail].map((line) => (pickup ? [...line] : eased(line)).reverse()); // from below upward
  const backward = [...o.top].reverse(), edgeBack = [...o.edge].reverse();
  const { shield } = o.front, { glass } = o.back;
  const corner = shield.reduce((a, b) => (b[0] > a[0] ? b : a));
  const upper = Math.max(...shield.filter(([z]) => z > 0.3).map(([, y]) => y));
  const upperBack = Math.max(...glass.filter(([z]) => z > 0.3).map(([, y]) => y));
  const lowerBack = Math.min(...glass.map(([, y]) => y));

  const [bow, stern] = [o.plan, o.planTail].map(flip); // m that the end lies back, by share of the width
  const [d0, d1] = [along(bow, CORNER), along(stern, Math.max(CORNER, o.planTail[0][1] + 0.12))];
  const p1 = Math.max(CORNER, o.planTail[0][1] + 0.12);

  // The lines across the car that the rows go along: nose, foot and top of the windshield, back glass, tail
  const sedan = v.class === 'sedan';
  const ordered = (list) => { for (let i = 1; i < list.length; i++) list[i] = Math.min(list[i], list[i - 1] - 0.02); return list; };
  const middle = ordered([tip, footOf(o.top), reaches(o.top, shield[0][1]), reaches(backward, glass[0][1]), reaches(backward, lowerBack), o.top.at(-1)[0]]);
  const sides = ordered([tip - d0, footOf(o.edge), reaches(o.edge, upper), reaches(edgeBack, upperBack), sedan ? footOf(edgeBack) : reaches(edgeBack, lowerBack), pickup ? o.edge.at(-1)[0] : end + d1]);
  const stations = [];
  const put = (k, t) => stations.push({ at: k + t, m: lerp(middle[k], middle[k + 1], t), e: lerp(sides[k], sides[k + 1], t) });
  detail.runs.forEach((n, k) => { for (let i = 0; i < n; i++) put(k, k === 2 && n > 2 ? ROOF[i] : i / n); });
  put(4, 1);
  const cabin = stations.at(-1).e;
  const across = (x, bed) => { // a row at x along the edge
    if (pickup && x < cabin) { stations.push({ at: 5 + (cabin - x), m: x, e: x, bed }); return; }
    const k = Math.max(0, sides.findIndex((s, i) => i < 5 && x <= s && x >= sides[i + 1]));
    put(k, clamp((x - sides[k]) / (sides[k + 1] - sides[k])));
  };
  for (const a of [-A, A]) {
    for (let i = 0; i <= detail.arch; i++) across(a - arch * Math.cos((Math.PI * i) / detail.arch), true);
    if (look !== 'spare') for (const e of [0.004, ...(look === 'fine' ? [0.07] : [])]) { across(a - arch - e, true); across(a + arch + e, true); }
  }
  if (look === 'fine') for (const s of [0.4, 0.7, 0.88]) across(tip - lerp(L - A - arch, d0, s), false);
  const gate = end + 0.07;
  if (pickup) {
    stations.push({ at: 5.0001, m: cabin - 0.001, e: cabin - 0.001, bed: true });
    for (let i = 1; i <= detail.bed; i++) across(lerp(cabin, gate, i / (detail.bed + 1)), true);
    across(gate, true);
    stations.push({ at: 5.0001 + cabin - gate, m: gate, e: gate, bed: false });
    stations.push({ at: 5 + cabin - end - d1, m: end, e: end + d1, bed: false });
  } else if (look === 'fine') for (const s of [0.4, 0.7, 0.88]) across(end + lerp(L - A - arch, d1, s), false);
  stations.sort((a, b) => a.at - b.at);
  const close = { fine: 0.012, plain: 0.04, spare: 0.08 }[look];
  const keep = (s) => Number.isInteger(s.at) || s.at > 5 || Math.abs(Math.abs(Math.abs(s.e) - A) - arch) < 0.001;
  for (let i = stations.length - 2; i > 0; i--) if (!keep(stations[i]) && Math.min(stations[i - 1].e - stations[i].e, stations[i].e - stations[i + 1].e) < close) stations.splice(i, 1);

  // Heights that the ends need rows at: the corners of their outline
  const soft = (line, x, by = 0.05) => along(line, x) * 0.5 + (along(line, x - by) + along(line, x + by)) * 0.25; // drawn freehand, so without its corners
  const S = (x) => soft(o.shoulder, x, 0.12);
  const E = (x) => (pickup && x < cabin ? along(o.bed, x) : soft(o.edge, x));
  const B = (x) => along(o.sill, x);
  const T = (x) => (pickup && x < cabin ? along(o.bed, x) : Math.abs(x - middle[1]) < 0.05 ? along(o.top, x) : soft(o.top, x));
  const fitted = (line, x, top) => {
    const [low, high, crest] = [B(x), S(x), E(x)];
    const rows = [...detail.rows];
    const wants = line.slice(1, -1).map((p, i) => {
      const [a, b] = [line[i], line[i + 2]];
      const bend = Math.abs(Math.atan2(p[0] - a[0], p[1] - a[1]) - Math.atan2(b[0] - p[0], b[1] - p[1]));
      return { h: (low + ((p[1] - low) / (top - low)) * (crest - low) - low) / (high - low), bend };
    }).filter(({ h }) => h > 0.03 && h < 0.97).sort((a, b) => b.bend - a.bend);
    const free = new Set(rows.map((_, i) => i).slice(1, -1));
    for (const { h } of wants) {
      if (!free.size) break;
      const near = [...free].reduce((a, b) => (Math.abs(rows[b] - h) < Math.abs(rows[a] - h) ? b : a));
      rows[near] = h;
      free.delete(near);
    }
    return rows.sort((a, b) => a - b);
  };
  const [lead, last] = [stations[0], stations.at(-1)];
  const atNose = fitted(nose, lead.e, T(lead.m)), atTail = fitted(tail, last.e, T(last.m));

  const roofEdge = Math.max(...o.edge.map(([, y]) => y));
  const [reach, reachBack] = [tip - A - arch, -A - arch - end];
  /** How far a row has turned from straight across to the bow of the end: 0 at the wheel arch, 1 at the very end. */
  const turned = (x) => (x > 0 ? clamp((x - A - arch) / (reach - d0)) : clamp((-A - arch - x) / (reachBack - d1)));
  const width = (x) => half * (x > 0 ? along(o.plan, tip - x) : along(o.planTail, x - end));
  /** The flank at a row: { y, z, x } for each height, up to the edge. */
  const flankAt = ({ e: x, m }) => {
    const s = turned(x);
    const near = [-A, A].find((a) => Math.abs(x - a) < arch - 0.001);
    const low = near === undefined ? B(x) : Math.max(B(x), r + Math.sqrt(arch * arch - (x - near) ** 2));
    const [base, high, crest] = [B(x), S(x), Math.max(E(x), S(x) + 0.012)];
    const w = width(x);
    const bed = pickup && x < cabin;
    // Narrower at the foot of the windows than on the hood and the trunk
    const inside = bed ? 0 : ease(sides[1] + 0.55, sides[1] - 0.05, x) * ease(sides[4] - (sedan ? 0.35 : 0.02), sides[4] + (sedan ? 0.35 : 0.3), x);
    const foot = lerp(bed ? 0.985 : 0.95, o.front.belt / half, inside);
    const near2 = near === undefined ? Math.min(Math.abs(Math.abs(x) - A) - arch, 1) : 0;
    const zOf = (y) => {
      const h = clamp((y - base) / (high - base));
      const share = h > 0.72 ? lerp(0.996, foot, ((h - 0.72) / 0.28) ** 1.7) : along(FLANK, h);
      const d = Math.abs(Math.hypot(Math.abs(x) - A, y - r) - arch);
      return w * share + (near2 < 0.2 ? 0.014 * Math.exp(-((d / 0.06) ** 2)) * (1 - h) : 0);
    };
    const heights = detail.rows.map((h, j) => lerp(h, (x > 0 ? atNose : atTail)[j], ease(0, 0.6, s)));
    const points = heights.map((h, j) => {
      const y = Math.max(low + 0.002 * j, base + (high - base) * h);
      return { y: near === undefined ? y : lerp(low, Math.max(high, low + 0.02), h), h };
    }).map(({ y, h }) => ({ y, z: zOf(y), h }));
    const zs = points.at(-1).z;
    const tall = ease(0.1, 0.26, crest - high) * (bed ? 0 : 1);
    const slope = (o.front.belt - o.front.roof) / Math.max(0.2, roofEdge - high);
    const ze = zs - (bed ? 0.012 : lerp(Math.max(0.02, (crest - high) * 0.75), (crest - high) * slope, tall));
    for (const t of detail.upper) points.push({ y: lerp(high, crest, t), z: lerp(zs, ze, lerp(t ** 1.8, t, tall)) + 0.018 * tall * Math.sin(Math.PI * t) });
    // The ends lean and jut out as the outline from the side has it
    const line = x > 0 ? nose : tail;
    const [top, from] = [T(m), points[0].y];
    for (const p of points) {
      p.middle = lerp(from, top, (p.y - from) / (crest - from));
      p.lean = s ? along(flip(line), p.middle) - (x > 0 ? tip : end) : 0;
      p.x = x + p.lean * s * s;
    }
    return points;
  };
  /** From the edge over to the middle. */
  const overAt = (row, edge) => {
    const { m, e, at, bed } = row;
    const s = turned(e);
    const top = T(m);
    const round = at >= 2 && at <= 3 ? 1 : at > 1 && at < 2 ? ease(1.7, 2, at) : at > 3 && at < 4 ? ease(3.3, 3, at) : 0; // the roof has rounder edges than the glass
    const [reachTo, share, d] = e > 0 ? [bow, CORNER, d0] : [stern, p1, d1];
    return detail.across.map((q) => {
      if (bed) return q >= 0.8 ? { x: e, y: edge.y + (q > 0.95 ? 0.006 : 0.004), z: edge.z - (q > 0.95 ? 0.02 : 0.09) } : { x: e, y: r + arch + 0.03 - 0.1, z: Math.min((edge.z - 0.1) * (q / 0.74), edge.z - 0.1) };
      const crown = lerp(1 - q ** 2.3, (1 - q ** 3) ** 0.6, round);
      const back = lerp(q * q, along(reachTo, q * share) / d, s);
      return { x: lerp(m, e, back), y: lerp(edge.y, top, crown), z: q * edge.z, crown, back };
    });
  };

  const positions = [];
  const tri = (a, b, c) => {
    const same = (p, q) => Math.abs(p.x - q.x) + Math.abs(p.y - q.y) + Math.abs(p.z - q.z) < 1e-5;
    if (!same(a, b) && !same(b, c) && !same(a, c)) positions.push(a.x, a.y, a.z, b.x, b.y, b.z, c.x, c.y, c.z);
  };
  const sheet = (rows) => { for (let i = 0; i + 1 < rows.length; i++) for (let j = 0; j + 1 < rows[i].length; j++) { const [a, b, c, d] = [rows[i][j], rows[i + 1][j], rows[i + 1][j + 1], rows[i][j + 1]]; tri(a, c, b); tri(a, d, c); } };
  const rows = stations.map((row) => { const flank = flankAt(row); return { flank, over: overAt(row, flank.at(-1)) }; });
  sheet(rows.map(({ flank, over }) => [...flank, ...over]));
  // The ends: from the middle to where the flank begins, at every height
  for (const [k, row, turn] of [[1, rows[0], false], [-1, rows.at(-1), true]]) {
    const cap = row.flank.map((p, j) => [p, ...row.over.map((q, i) => {
      if (j === row.flank.length - 1) return q;
      const share = detail.across[i];
      const [back, depth] = k > 0 ? [along(bow, share * CORNER), tip] : [along(stern, share * p1), end];
      return { x: depth + p.lean - k * back, y: lerp(p.y, p.middle, q.crown ?? 1 - share ** 2.3), z: share * p.z };
    })]);
    sheet(turn ? cap.map((line) => [...line].reverse()) : cap);
  }
  const right = new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  right.computeVertexNormals();
  const g = toCreasedNormals(mergeGeometries([right, mirrored(right)]), 0.62);
  g.userData.shaded = true;
  const half3 = positions.length;
  // One normal for each place, so that pieces on neighboring triangles are lifted alike and leave no gap
  const lift = new Map();
  const position = new THREE.BufferAttribute(g.attributes.position.array.subarray(0, half3), 3), normal = new THREE.BufferAttribute(g.attributes.normal.array.subarray(0, half3), 3);
  const places = Array.from({ length: position.count }, (_, i) => `${Math.round(position.getX(i) * 1e4)}|${Math.round(position.getY(i) * 1e4)}|${Math.round(position.getZ(i) * 1e4)}`);
  places.forEach((place, i) => { const n = lift.get(place) ?? lift.set(place, new THREE.Vector3()).get(place); n.add(new THREE.Vector3().fromBufferAttribute(normal, i)); });
  for (const n of lift.values()) n.normalize();
  const lifts = new Float32Array(places.flatMap((place) => lift.get(place).toArray()));
  return { lifts, g, o, arch, shoulder: S, sill: B, cabin: sides, middle, roof: Math.max(...o.top.map(([, y]) => y)), positions: position.array, normals: normal.array, detail, look, tip, end };
}
const skins = new Map();
/** Kept for the last few vehicles, as lamps, windows and grilles are all laid on the same one. */
function skin(v, look) {
  const key = `${keyOf(v)}|${look}`;
  if (!skins.has(key)) {
    if (skins.size > 5) skins.delete(skins.keys().next().value);
    skins.set(key, skinOf(v, look));
  }
  return skins.get(key);
}

// ---------------------------------------------------------------- pieces on the skin

/** The part of a polygon inside a triangle that turns to the left. Both as [[u, v], ...]. */
function cut(polygon, corners) {
  let out = polygon;
  for (let i = 0; i < 3 && out.length; i++) {
    const [[ax, ay], [bx, by]] = [corners[i], corners[(i + 1) % 3]];
    const side = ([u, v]) => (bx - ax) * (v - ay) - (by - ay) * (u - ax);
    const next = [];
    for (let k = 0; k < out.length; k++) {
      const [p, q] = [out[k], out[(k + 1) % out.length]];
      const [a, b] = [side(p), side(q)];
      if (a >= 0) next.push(p);
      if ((a > 0 && b < 0) || (a < 0 && b > 0)) next.push([lerp(p[0], q[0], a / (a - b)), lerp(p[1], q[1], a / (a - b))]);
    }
    out = next;
  }
  return out;
}
const areaOf = (polygon) => polygon.reduce((sum, [u, v], i) => { const [a, b] = polygon[(i + 1) % polygon.length]; return sum + u * b - a * v; }, 0) / 2;
/** Only what lies between two values of u (axis 0) or v (axis 1). */
function between(polygon, axis, from, to) {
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

/** How far back along the car the pieces of a view may lie; what faces the same way elsewhere is behind something. */
const REACH = { side: () => [-9, 9], front: (s) => [s.tip - 0.8, 9], back: (s) => [-9, s.end + 0.8] };
/** How squarely a triangle has to face a view, 1 at the most, to take its pieces. */
const FACING = { side: 0.2, front: 0.24, back: 0.24 };
const SLANTED = 0.06; // enough for windshields and for lamps that reach round a corner
/**
 * Lays polygons on the skin of the right half. from: 'side' ([x, y]), 'front' or 'back' ([z, y]); layer: higher ones cover
 * lower ones; near, far: only between these x; flat: how evenly it shines, up to 1 for a pane without any curve; least: see FACING. Every piece lies on a triangle of the skin, so that nothing sinks into it.
 */
function lay(s, from, polygons, layer = 1, [near, far] = REACH[from](s), flat = 0, least = FACING[from]) {
  const { positions: P, normals: N, lifts, detail } = s;
  const out = detail.lift + detail.layer * layer;
  const [u, axis, sign] = { side: [0, 2, 1], front: [2, 0, 1], back: [2, 0, -1] }[from];
  const made = [], turned = [];
  const list = polygons.filter((p) => p.length > 2).map((p) => { const line = areaOf(p) < 0 ? [...p].reverse() : p; const [a, b] = [line.map((q) => q[0]), line.map((q) => q[1])]; return { line, box: [Math.min(...a), Math.max(...a), Math.min(...b), Math.max(...b)] }; });
  let [left, right, low, high] = [Infinity, -Infinity, Infinity, -Infinity]; // around all of them
  for (const { box } of list) { left = Math.min(left, box[0]); right = Math.max(right, box[1]); low = Math.min(low, box[2]); high = Math.max(high, box[3]); }
  for (let i = 0; i < P.length; i += 9) {
    // Does it face that way? (Sums of normals are enough to tell.)
    if ((N[i + axis] + N[i + 3 + axis] + N[i + 6 + axis]) * sign < least * 3) continue;
    const a0 = Math.min(P[i + u], P[i + 3 + u], P[i + 6 + u]), a1 = Math.max(P[i + u], P[i + 3 + u], P[i + 6 + u]);
    const b0 = Math.min(P[i + 1], P[i + 4], P[i + 7]), b1 = Math.max(P[i + 1], P[i + 4], P[i + 7]);
    if (a0 > right || a1 < left || b0 > high || b1 < low) continue;
    const x = (P[i] + P[i + 3] + P[i + 6]) / 3;
    if (x < near || x > far) continue;
    const at = [[P[i + u], P[i + 1]], [P[i + 3 + u], P[i + 4]], [P[i + 6 + u], P[i + 7]]];
    const area = areaOf(at);
    if (Math.abs(area) < 1e-8) continue;
    const corners = area > 0 ? at : [...at].reverse();
    for (const { line, box: [u0, u1, v0, v1] } of list) {
      if (a0 > u1 || a1 < u0 || b0 > v1 || b1 < v0) continue;
      const piece = cut(line, corners).filter((p, k, all) => { const q = all[(k + 1) % all.length]; return Math.abs(p[0] - q[0]) + Math.abs(p[1] - q[1]) > 1e-6; });
      if (piece.length < 3 || areaOf(piece) < 1e-7) continue;
      const faces = piece.length === 3 ? [[0, 1, 2]] : THREE.ShapeUtils.triangulateShape(piece.map(([a, b]) => new THREE.Vector2(a, b)), []);
      const points = piece.map(([a, b]) => { // back onto the triangle, and off it a little
        const w1 = ((a - at[0][0]) * (at[2][1] - at[0][1]) - (at[2][0] - at[0][0]) * (b - at[0][1])) / (2 * area);
        const w2 = ((at[1][0] - at[0][0]) * (b - at[0][1]) - (a - at[0][0]) * (at[1][1] - at[0][1])) / (2 * area);
        const w = [1 - w1 - w2, w1, w2];
        const mix = (A, k) => A[i + k] * w[0] + A[i + 3 + k] * w[1] + A[i + 6 + k] * w[2];
        const n = [mix(lifts, 0), mix(lifts, 1), mix(lifts, 2)];
        const long = Math.hypot(...n) || 1;
        const own = new THREE.Vector3(mix(N, 0), mix(N, 1), mix(N, 2)).normalize();
        return [...[0, 1, 2].map((k) => mix(P, k) + (n[k] / long) * out), own.x, own.y, own.z];
      });
      for (const face of faces) {
        const [a, b, c] = face.map((k) => points[k]);
        const turn = areaOf(face.map((k) => piece[k])) > 0 === area > 0;
        for (const p of turn ? [a, b, c] : [a, c, b]) { made.push(p[0], p[1], p[2]); turned.push(p[3], p[4], p[5]); }
      }
    }
  }
  const g = new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute(made, 3)).setAttribute('normal', new THREE.Float32BufferAttribute(turned, 3));
  g.userData.shaded = true; // see smooth() in vehicles.js
  if (flat && made.length) {
    const { normal } = g.attributes;
    const [mean, n] = [new THREE.Vector3(), new THREE.Vector3()];
    for (let i = 0; i < normal.count; i++) mean.add(n.fromBufferAttribute(normal, i));
    mean.normalize();
    for (let i = 0; i < normal.count; i++) { n.fromBufferAttribute(normal, i).lerp(mean, flat).normalize(); normal.setXYZ(i, n.x, n.y, n.z); }
  }
  return g;
}
/** Where the skin of the flank is at (x, y), as z; or of an end at (z, y), as x. */
function touch(s, from, a, b) {
  const e = 0.004;
  const { position } = lay(s, from, [[[a - e, b - e], [a + e, b - e], [a + e, b + e], [a - e, b + e]]], 0).attributes;
  return position.count ? (from === 'side' ? position.getZ(0) : position.getX(0)) : null;
}
/** The other half of a piece. */
function mirrored(g) {
  const flat = g.index ? g.toNonIndexed() : g.clone();
  for (const { array: a } of [flat.attributes.position, flat.attributes.normal]) {
    for (let i = 0; i < a.length; i += 9) for (let k = 0; k < 3; k++) { const keep = a[i + 3 + k]; a[i + 3 + k] = a[i + 6 + k]; a[i + 6 + k] = keep; }
    for (let i = 2; i < a.length; i += 3) a[i] = -a[i];
  }
  flat.deleteAttribute('uv');
  return flat;
}
const bare = (g) => { const flat = g.index ? g.toNonIndexed() : g; flat.deleteAttribute('uv'); return flat; };
/** A line as narrow polygons, one for each stretch, wherever free(x, y). */
const ribbon = (line, wide, free = () => true) => line.slice(1).flatMap(([x1, y1], i) => {
  const [x0, y0] = line[i];
  let last = 0;
  if (!free(x0, y0)) return [];
  while (last < 1 && free(lerp(x0, x1, last + 0.05), lerp(y0, y1, last + 0.05))) last += 0.05;
  if (last < 0.05) return [];
  const [x, y] = [lerp(x0, x1, Math.min(1, last)), lerp(y0, y1, Math.min(1, last))];
  const long = Math.hypot(x1 - x0, y1 - y0);
  const [a, b] = [((y1 - y0) / long) * wide / 2, (-(x1 - x0) / long) * wide / 2];
  return [[[x0 + a, y0 + b], [x + a, y + b], [x - a, y - b], [x0 - a, y0 - b]]];
});
/** The same shape, smaller or larger around its middle. */
const sized = (polygon, k, up = k) => {
  const [u, v] = [0, 1].map((i) => (Math.min(...polygon.map((p) => p[i])) + Math.max(...polygon.map((p) => p[i]))) / 2);
  return polygon.map(([a, b]) => [u + (a - u) * k, v + (b - v) * up]);
};
/** A shape seen from the side, from z0 out to z1. */
function pressed(polygon, z0, z1) {
  const line = areaOf(polygon) < 0 ? [...polygon].reverse() : polygon;
  return bare(new THREE.ExtrudeGeometry(new THREE.Shape(line.map(([a, b]) => new THREE.Vector2(a, b))), { depth: z1 - z0, bevelEnabled: false }).translate(0, 0, z0));
}

// ---------------------------------------------------------------- lamps

const spanOf = (polygons, axis) => { const all = polygons.flatMap((p) => p.map((q) => q[axis])); return [Math.min(...all), Math.max(...all)]; };
/**
 * Divides a lamp into what is lit all the time and the turn signal, its outer end or the foot of an upright one, each as
 * [view, polygon]. across: from the front or the back; along: the same lamp on the flank; back: how far the skin lies
 * behind the end of the car at z.
 */
function divided(view, across, along, share, back, end, inner = false) {
  const [[z0, z1], [y0, y1]] = [spanOf(across, 0), spanOf(across, 1)];
  const tall = !inner && y1 - y0 > (z1 - z0) * 1.2;
  const [axis, at] = tall ? [1, lerp(y0, y1, share)] : [0, inner ? lerp(z0, z1, share) : lerp(z1, z0, share)];
  const x = end - Math.sign(end) * back(tall || inner ? z1 * 0.97 : at); // the flank's share begins where the end turns into it
  const beyond = between(along, 0, ...(end > 0 ? [-9, x] : [x, 9]));
  const parts = [-1, 1].map((way) => {
    const [low, high] = way < 0 ? [-9, at] : [at, 9];
    const flank = tall ? between(beyond, 1, low, high) : way > 0 ? beyond : [];
    return [...across.map((p) => [view, between(p, axis, low, high)]), ['side', flank]].filter(([, p]) => p.length > 2);
  });
  return tall || inner ? parts.reverse() : parts;
}
const lit = new Map();
/** The outlines of a vehicle's lamps, right half: { head, brake, high, turn: [back, front], reverse }, each a list of [view, polygon]. */
function lampsOf(v) {
  const key = keyOf(v);
  if (lit.has(key)) return lit.get(key);
  const { front, back, side, plan, planTail, top, bed } = outlineOf(v);
  const [ahead, behind] = [plan, planTail].map((line) => (z) => along(flip(line), z / v.half));
  const nose = top[0][0], stern = (bed ?? top).at(-1)[0];
  const head = divided('front', front.head, side.headside, 0.24, ahead, nose);
  const brake = divided('back', back.tail, side.tailside, 0.3, behind, stern, v.id === 'honda-cr-v');
  const high = back.glass[0][1];
  const as = (view, list) => list.map((p) => [view, p]);
  const made = {
    head: head[0], brake: brake[0],
    high: as('back', [[[0, high - 0.012], [0.17, high - 0.012], [0.17, high - 0.042], [0, high - 0.042]]]),
    turn: [brake[1], head[1]], reverse: as('back', back.white),
  };
  lit.set(key, made);
  return made;
}
/** The middles of the lamps on the right, for their glow in the dark: { head, brake, turn }, each [x, y, z]; turn is the one at the back. */
export const lampSpots = (v) => { const { head, brake, right } = lampBoxes(v); return Object.fromEntries(Object.entries({ head: head[1], brake: brake[1], turn: right[0] }).map(([k, at]) => [k, at.slice(3)])); };

const lookFor = (fine) => (fine === 'spare' ? 'spare' : fine ? 'fine' : 'plain');
/** What lights up of a lamp: at is one of lampBoxes. */
export function lampShape(v, at, kind, fine = true) {
  const s = skin(v, lookFor(fine));
  const layer = kind === 'turn' ? 5 : kind === 'reverse' ? 4 : 3;
  const reach = kind === 'high' ? [s.middle[3] - 9 * (v.class !== 'pickup') - 0.3, 9] : undefined;
  const parts = at.lamp.map(([view, polygon]) => lay(s, view, [kind === 'high' || kind === 'turn' || kind === 'reverse' ? polygon : sized(polygon, 0.93, 0.84)], layer, reach, 0, view === 'side' ? undefined : SLANTED * 2)).filter((g) => g.attributes.position.count);
  if (!parts.length) { const [deep, tall, wide, x, y, z] = at; return bare(new THREE.BoxGeometry(deep, tall, wide).translate(x, y, z)); } // on an edge
  const right = mergeGeometries(parts);
  return at.side > 0 ? right : at.side < 0 ? mirrored(right) : mergeGeometries([right, mirrored(right)]);
}
/** Every lamp of a vehicle as boxes [depth, height, width, x, y, z] on the skin of the car, each with its outline. */
export function lampBoxes(v) {
  const s = skin(v, 'plain');
  const { head, brake, high, turn, reverse } = lampsOf(v);
  const one = (lamp, side) => {
    const flat = lamp.filter(([view]) => view !== 'side');
    const [[z0, z1], [y0, y1]] = [0, 1].map((axis) => spanOf(flat.map(([, p]) => p), axis));
    const [y, z] = [(y0 + y1) / 2, side ? (z0 + z1) / 2 : 0];
    const x = touch(s, flat[0][0], Math.max(z, 0.006), y) ?? (flat[0][0] === 'front' ? s.tip : reaches([...s.o.top].reverse(), y));
    return Object.assign([0.06, y1 - y0, side ? z1 - z0 : 2 * z1, x, y, side * z], { lamp, side });
  };
  const both = (lamp) => [-1, 1].map((side) => one(lamp, side));
  const [behind, ahead] = turn.map(both);
  return { head: both(head), brake: both(brake), high: one(high, 0), left: [behind[0], ahead[0]], right: [behind[1], ahead[1]], reverse: both(reverse) };
}

// ---------------------------------------------------------------- all together

/**
 * The body in parts. painted: panels in the car's color; windows and trim carry their own; stripe(y, tall): a band
 * along both flanks. fine: false for a vehicle that is far off; spare: for one so far that its small parts are left out.
 */
export function buildBody(v, fine = true, spare = false) {
  const look = spare ? 'spare' : fine ? 'fine' : 'plain';
  const s = skin(v, look);
  const { o, arch, shoulder, sill } = s;
  const { half, width: W, axle: A, wheelRadius: r, front: L } = v;
  const { side, front, back } = o;
  const pickup = v.class === 'pickup';
  const near = !spare;
  const trim = [], windows = [], painted = [], whole = [];
  const on = (list, view, polygons, layer, color, finish, reach, flat, least) => {
    const g = lay(s, view, polygons, layer, reach, flat, least);
    if (g.attributes.position.count) list.push(paint(g, color, finish));
  };

  // Glass
  const cabin = [pickup ? s.cabin[5] - 0.05 : v.class === 'sedan' ? s.middle[4] - 0.03 : -9, s.middle[1] + 0.03]; // not on the hood, nor on the trunk
  for (const [view, polygon] of [['front', front.shield], ['back', back.frame ?? back.glass]]) if (fine) on(windows, view, [sized(polygon, 1.035, 1.09)], 1, '#0d0f10', 'glass', cabin, 0.3, SLANTED);
  on(windows, 'front', [front.shield], 2, GLASS, undefined, cabin, 0.2, SLANTED);
  on(windows, 'back', [back.glass], 2, GLASS, undefined, cabin, 0.85, SLANTED);
  for (const frame of side.frames) on(windows, 'side', [frame], 1, fine ? '#0d0f10' : GLASS, 'glass', undefined, 0.85);
  if (fine) for (const pane of side.panes) on(windows, 'side', [pane], 2, GLASS, undefined, undefined, 0.85);

  // Grilles, bumpers and what else is not painted
  const wraps = pickup ? [...(front.chrome ?? []).slice(-1).map((p) => [p, L - 0.02, L - 0.34]), ...(back.chrome ?? []).slice(-1).map((p) => [p, -L + 0.3, -L - 0.02])] : [];
  for (const [polygon, a, b] of wraps) { const [low, high] = spanOf([polygon], 1); on(trim, 'side', [[[a, low], [a, high], [b, high], [b, low]]], 1, CHROME); }
  if (side.low) on(trim, 'side', side.low, 1, CLADDING);
  for (const [view, face] of [['front', front], ['back', back]]) {
    for (const [name, layer, color] of [['dark', 1, DARK], ['chrome', 2, CHROME], ['black', 3, BLACK], ['deep', 3, BLACK], ['fog', 3, CHROME], ['red', 3, '#5a0d10']]) {
      if (!face[name] || (spare && !['black', 'chrome', 'dark'].includes(name)) || (!fine && name === 'red')) continue;
      on(trim, view, spare ? face[name].slice(0, 1) : face[name], layer, color);
    }
  }
  if (fine && front.slats) {
    const [y0, y1] = front.slats;
    const n = Math.max(2, Math.round(Math.abs(y0 - y1) / 0.055));
    const mouths = front.black.filter((p) => { const [a, b] = spanOf([p], 1); return a < Math.max(y0, y1) && b > Math.min(y0, y1) && p.some(([z]) => z === 0); });
    for (let i = 1; i < n; i++) on(trim, 'front', mouths.map((p) => between(sized(p, 0.97, 1), 1, lerp(Math.min(y0, y1), Math.max(y0, y1), i / n) - 0.006, lerp(Math.min(y0, y1), Math.max(y0, y1), i / n) + 0.006)), 4, '#3d4347');
  }
  if (near) on(trim, 'back', [[[0, back.plate - 0.072], [0.155, back.plate - 0.072], [0.155, back.plate + 0.072], [0, back.plate + 0.072]]], 4, '#e9e6d8');
  // Housings of the lamps: smoked glass around what lights up in them
  const lamps = lampsOf(v);
  if (near) {
    for (const [view, polygon] of [...lamps.head, ...lamps.turn[1]]) on(trim, view, [polygon], 2, '#39424a', 'glass', undefined, 0, view === 'side' ? undefined : SLANTED * 2);
    for (const [view, polygon] of [...lamps.brake, ...lamps.turn[0]]) on(trim, view, [polygon], 2, '#4a0a0e', 'glass', undefined, 0, view === 'side' ? undefined : SLANTED * 2);
  }

  // Wheel wells: a dark lining behind the arch
  for (const x of [-A, A]) {
    const [inside, turns] = [half - 0.38, fine ? 12 : 4];
    const [a0, a1] = [1, -1].map((way) => Math.asin(clamp((sill(x + way * arch) - r) / arch, -0.9, 0.9)) - 0.02);
    const curve = Array.from({ length: turns + 1 }, (_, k) => {
      const a = lerp(a0, Math.PI - a1, k / turns);
      const [c, h] = [Math.cos(a), Math.sin(a)];
      const z = touch(s, 'side', x + (arch + 0.02) * c, Math.max(r + (arch + 0.02) * h, sill(x + (arch + 0.02) * c) + 0.02));
      return [x + (arch + 0.002) * c, r + (arch + 0.002) * h, (z ?? half * 0.94) - 0.003];
    });
    const well = [];
    for (let k = 0; k < turns; k++) {
      const [[ax, ay, az], [bx, by, bz]] = [curve[k], curve[k + 1]];
      well.push(ax, ay, az, bx, by, bz, bx, by, inside, ax, ay, az, bx, by, inside, ax, ay, inside, ax, ay, inside, bx, by, inside, x, r, inside);
    }
    trim.push(paint(new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute(well, 3)), BLACK));
    trim.at(-1).computeVertexNormals();
    if (v.cladding && near) { // a dark rim on the metal around it
      const [n, wide] = [fine ? 14 : 5, 0.055];
      const ring = (d) => Array.from({ length: n + 1 }, (_, k) => { const a = (Math.PI * k) / n; return [x + d * Math.cos(a), r + d * Math.sin(a)]; });
      const [a, b] = [ring(arch), ring(arch + wide)];
      on(trim, 'side', a.slice(1).map((p, k) => [a[k], p, b[k + 1], b[k]]), 2, CLADDING);
    }
  }
  if (side.step && near) trim.push(paint(pressed(side.step.map(([x, y]) => [x, y > side.step[0][1] - 0.03 ? y + 0.05 : y]), half - 0.2, half - 0.035), DARK)); // up behind the sill
  if (side.spoiler && near) painted.push(paint(pressed(side.spoiler, 0, front.roof * 0.88), '#ffffff'));
  if (fine) {
    on(trim, 'side', side.seams.flatMap((line) => ribbon(line, 0.009, (px, py) => Math.hypot(Math.abs(px) - A, py - r) > arch + 0.03)), 1, SEAM);
    if (side.gap) on(trim, 'side', ribbon(side.gap, 0.026), 1, BLACK);
    for (const [x, y] of side.handles) {
      const z = touch(s, 'side', x, y);
      if (z) trim.push(paint(beveled(0.19, 0.03, 0.034, 0.012).translate(x, y, z + 0.012), pickup ? DARK : '#8d9499'));
    }
    if (v.cladding) { // rails along the roof
      const run = Array.from({ length: 5 }, (_, i) => lerp(s.cabin[2] - 0.12, s.cabin[3] + 0.12, i / 4));
      const at = run.map((x) => { const z = front.roof * 0.9; return [x, along(o.edge, x) + 0.045, z]; });
      for (let i = 1; i < at.length; i++) trim.push(paint(bare(bar(at[i - 1], at[i], 0.028, 0.03)), DARK));
    }
  }
  // Door mirrors: a rounded shell on a foot, with the glass behind
  if (near) {
    const size = { sedan: [0.085, 0.066, 0.105], suv: [0.09, 0.078, 0.11], pickup: [0.095, 0.115, 0.12] }[v.class];
    const [x, y] = side.mirror;
    const z = half * 0.97 + size[2] * 0.6;
    const ball = new THREE.SphereGeometry(1, fine ? 14 : 6, fine ? 10 : 4);
    const p = ball.attributes.position;
    const full = (k) => Math.sign(k) * Math.abs(k) ** 0.45; // rather a box than a ball
    for (let i = 0; i < p.count; i++) p.setXYZ(i, Math.max(-0.42, full(p.getX(i))) * size[0], full(p.getY(i)) * size[1], full(p.getZ(i)) * size[2]);
    ball.computeVertexNormals();
    painted.push(paint(bare(ball.translate(x, y, z)), '#ffffff'));
    trim.push(paint(bare(beveled(0.012, size[1] * 1.66, size[2] * 1.7, 0.006, { segments: 1 }).translate(x - size[0] * 0.42, y, z)), GLASS));
    if (fine) trim.push(paint(bare(beveled(0.07, 0.03, 0.2, 0.012, { segments: 1 }).translate(x + 0.01, y - size[1] * 0.72, half * 0.93)), DARK));
  }

  const [low, high] = [sill(0), shoulder(0)];
  whole.push(box(2 * L - 0.9, 0.24, W * 0.72, 0, low + 0.12, 0, BLACK)); // underbody
  if (pickup) { const [from, to] = [s.cabin[5] - 0.02, s.end + 0.09]; whole.push(box(from - to, 0.02, W - 0.36, (from + to) / 2, r + arch - 0.055, 0, DARK)); }
  const pair = (list) => list.flatMap((g) => { const other = mirrored(g); return [bare(g), other]; });
  const [a, b] = side.panes; // the pillar between the doors
  const door = (Math.min(...a.map(([x]) => x)) + Math.max(...b.map(([x]) => x))) / 2;
  const stripe = (y, tall) => {
    const run = Array.from({ length: 9 }, (_, i) => lerp(A - arch - 0.04, -A + arch + 0.04, i / 8));
    const g = lay(s, 'side', run.slice(1).map((x, i) => [[run[i], shoulder(run[i]) - y - tall], [x, shoulder(x) - y - tall], [x, shoulder(x) - y], [run[i], shoulder(run[i]) - y]]), 2);
    return mergeGeometries(pair([g]));
  };
  return { painted: [paint(s.g.clone(), '#ffffff'), ...pair(painted)], windows: pair(windows), trim: [...pair(trim), ...whole.map(bare)], roof: s.roof, door, belt: high, stripe };
}
