// The bodies that the game draws itself, built from the outlines in outlines.js: a skin of cross-sections from nose to
// tail, whose rows follow the edges of the windshield, the roof and the trunk. Up close, windows, lamps, grilles and bumpers
// are openings and panels cut into it (joinery.js), filled with solid parts (lamps.js, hardware.js); from afar they are plain
// shapes laid on it. One half is built and mirrored.
// All in metres: +x forward from the middle of the wheelbase, y up from the road, +z right.
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { bar, beveled, box, DARK, GLASS, paint, placed } from './bodies.js';
import { HARDWARE } from './hardware.js';
import { acrossOf, areaOf, between, carve, inset, panel, REACH, rim, spanOf, spot, sweep, towardOf, traced, turnedOut, VIEWS } from './joinery.js';
import { joined, lampsAfar, lampsOn, openings, placesOf, plannedOn, TONES } from './lamps.js';
import { drawnAs, footOf, keyOf, outlineOf } from './looks.js';

const BLACK = '#090a0b', CHROME = '#c3c9cd', CLADDING = '#26292c', STEEL = '#8d9499';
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
/** The same without corners: a curve through the points that never swings past them. */
function gliding(line, x) {
  const up = line[0][0] < line.at(-1)[0] ? line : [...line].reverse();
  if (x <= up[0][0]) return up[0][1];
  if (x >= up.at(-1)[0]) return up.at(-1)[1];
  const i = Math.max(1, up.findIndex(([a]) => a >= x));
  const rise = (k) => (k > 0 && k < up.length ? (up[k][1] - up[k - 1][1]) / Math.max(1e-6, up[k][0] - up[k - 1][0]) : null);
  const lean = (k) => { const [a, b] = [rise(k), rise(k + 1)]; return a === null || b === null ? a ?? b : a * b <= 0 ? 0 : (2 * a * b) / (a + b); };
  const [[x0, y0], [x1, y1]] = [up[i - 1], up[i]];
  const [w, t] = [x1 - x0, (x - x0) / (x1 - x0)];
  return y0 * (1 + 2 * t) * (1 - t) ** 2 + y1 * t * t * (3 - 2 * t) + w * (lean(i - 1) * t * (1 - t) ** 2 + lean(i) * t * t * (t - 1));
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
  if (!pickup) for (let i = 5, at = end + d1; i > 2 && sides[i] < at; i--, at += 0.02) sides[i] = at; // the tail begins where its bow ends, whatever is above it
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
    if (look !== 'spare') for (const e of [0.004, ...(look === 'fine' ? [0.07, 0.16] : [])]) { across(a - arch - e, true); across(a + arch + e, true); }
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
  const width = (x) => half * (x > 0 ? gliding(o.plan, tip - x) : gliding(o.planTail, x - end));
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
      const share = h > 0.72 ? lerp(0.996, foot, ((h - 0.72) / 0.28) ** 1.7) : gliding(FLANK, h);
      const d = Math.abs(Math.hypot(Math.abs(x) - A, y - r) - arch);
      return w * share * (1 - 0.009 * ease(A - arch + 0.02, A - arch - 0.22, Math.abs(x))) + (near2 < 0.2 ? 0.02 * Math.exp(-((d / 0.055) ** 2)) * (1 - h) : 0);
    };
    const heights = detail.rows.map((h, j) => lerp(h, (x > 0 ? atNose : atTail)[j], ease(0, 0.6, s)));
    const points = heights.map((h, j) => {
      const y = Math.max(low + 0.002 * j, base + (high - base) * h);
      return { y: near === undefined ? y : lerp(low, Math.max(high, low + 0.02), h), h };
    });
    const beside = look === 'fine' && near === undefined ? ease(0.3, 0, Math.abs(Math.abs(x) - A) - arch) : 0;
    if (beside) points.forEach((p, j) => { // the rows go on beside a wheel arch as they ran over it, and only then spread out
      if (j) p.y = lerp(p.y, j === 1 ? (base + r) / 2 : lerp(r, high, p.h), beside);
    });
    for (const p of points) p.z = zOf(p.y);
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
      if (bed) return q >= 0.8 ? { x: e, y: edge.y + (q > 0.95 ? 0.006 : 0.004), z: edge.z - (q > 0.95 ? 0.02 : 0.09) } : { x: e, y: r + arch + 0.01, z: Math.min((edge.z - 0.1) * (q / 0.74), edge.z - 0.1) };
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
  const g = creased(mergeGeometries([right, mirrored(right)]), 0.62);
  if (look !== 'spare') relax(g);
  g.userData.shaded = true;
  const half3 = positions.length;
  // One normal for each place, so that pieces on neighboring triangles are lifted alike and leave no gap
  const lift = new Map();
  const position = new THREE.BufferAttribute(g.attributes.position.array.subarray(0, half3), 3), normal = new THREE.BufferAttribute(g.attributes.normal.array.subarray(0, half3), 3);
  const places = Array.from({ length: position.count }, (_, i) => `${Math.round(position.getX(i) * 1e4)}|${Math.round(position.getY(i) * 1e4)}|${Math.round(position.getZ(i) * 1e4)}`);
  places.forEach((place, i) => { const n = lift.get(place) ?? lift.set(place, new THREE.Vector3()).get(place); n.add(new THREE.Vector3().fromBufferAttribute(normal, i)); });
  for (const n of lift.values()) n.normalize();
  const lifts = new Float32Array(places.flatMap((place) => lift.get(place).toArray()));
  return { lifts, g, o, arch, shoulder: S, sill: B, cabin: sides, middle, roof: Math.max(...o.top.map(([, y]) => y)), positions: position.array, normals: normal.array, detail, look, tip, end, drawn: drawnAs(v)[1] };
}
/** Normals that go round where panels bend by less than angle and break where they bend by more. Slivers have hardly a say. */
function creased(g, angle) {
  const { array: P } = g.attributes.position;
  const faces = [], around = new Map(), count = P.length / 3;
  const [a, b] = [new THREE.Vector3(), new THREE.Vector3()];
  const keys = Array.from({ length: count }, (_, i) => [0, 1, 2].map((k) => Math.round(P[i * 3 + k] * 1e4)).join());
  for (let i = 0; i < count; i += 3) {
    const o = i * 3;
    a.set(P[o + 3] - P[o], P[o + 4] - P[o + 1], P[o + 5] - P[o + 2]);
    b.set(P[o + 6] - P[o], P[o + 7] - P[o + 1], P[o + 8] - P[o + 2]);
    const n = a.clone().cross(b), size = n.length() || 1e-12;
    const long = Math.max(a.lengthSq(), b.lengthSq(), a.distanceToSquared(b));
    const face = { n: n.divideScalar(size), size, thin: size < long * 0.08 };
    faces.push(face);
    for (let k = 0; k < 3; k++) { if (!around.has(keys[i + k])) around.set(keys[i + k], []); around.get(keys[i + k]).push(face); }
  }
  const [N, least] = [new Float32Array(P.length), Math.cos(angle)];
  for (let i = 0; i < count; i++) {
    const { n: own, thin } = faces[Math.floor(i / 3)];
    const beside = around.get(keys[i]);
    const like = thin && beside.some((f) => !f.thin && f.n.dot(own) > 0.4) ? beside.filter((f) => !f.thin).reduce((x, y) => (y.n.dot(own) > x.n.dot(own) ? y : x)).n : own; // a sliver goes by what it lies next to
    a.set(0, 0, 0);
    for (const { n, size } of beside) if (n.dot(like) > least) a.addScaledVector(n, size);
    a.normalize().toArray(N, i * 3);
  }
  return g.setAttribute('normal', new THREE.BufferAttribute(N, 3));
}
/** Evens out how neighboring corners take the light, so that reflections run over the panels without a wobble. Folds stay sharp. */
function relax(g, rounds = 3) {
  const { position: { array: P }, normal: { array: N } } = g.attributes;
  const nodes = [], known = new Map(), count = P.length / 3;
  const of = new Uint32Array(count);
  for (let i = 0; i < count; i++) {
    const key = [P[i * 3], P[i * 3 + 1], P[i * 3 + 2]].map((c) => Math.round(c * 1e4)).join() + [N[i * 3], N[i * 3 + 1], N[i * 3 + 2]].map((c) => Math.round(c * 200)).join('|');
    let k = known.get(key);
    if (k === undefined) { known.set(key, k = nodes.length); nodes.push({ n: [N[i * 3], N[i * 3 + 1], N[i * 3 + 2]], next: new Set() }); }
    of[i] = k;
  }
  for (let i = 0; i < count; i += 3) for (const [a, b] of [[0, 1], [1, 2], [2, 0]]) { nodes[of[i + a]].next.add(of[i + b]); nodes[of[i + b]].next.add(of[i + a]); }
  for (let round = 0; round < rounds; round++) {
    const fresh = nodes.map(({ n, next }) => {
      const sum = n.map((c) => c * 2.5);
      for (const k of next) { const m = nodes[k].n; if (n[0] * m[0] + n[1] * m[1] + n[2] * m[2] > 0.9) for (let j = 0; j < 3; j++) sum[j] += m[j]; }
      const long = Math.hypot(...sum);
      return sum.map((c) => c / long);
    });
    nodes.forEach((node, k) => { node.n = fresh[k]; });
  }
  for (let i = 0; i < count; i++) N.set(nodes[of[i]].n, i * 3);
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
const DARKER = '#3d4449'; // slats that nobody sees up close as they do the bright ones
const SLANTED = 0.06; // enough for windshields and for lamps that reach round a corner
/**
 * Lays polygons on the skin of the right half. from: 'side' ([x, y]), 'top' ([x, z]), 'front' or 'back' ([z, y]) or another of VIEWS; layer: higher ones cover
 * lower ones; near, far: only between these x; flat: how evenly it shines, up to 1 for a pane without any curve; least: how squarely the
 * skin has to face it. Every piece lies on a triangle of the skin, so that nothing sinks into it.
 */
function lay(s, from, polygons, layer = 1, [near, far] = REACH[from](s), flat = 0, least = VIEWS[from].facing) {
  const { positions: P, normals: N, lifts, detail } = s;
  const out = detail.lift + detail.layer * layer;
  const look = VIEWS[from], { w } = look;
  const made = [], turned = [];
  const list = polygons.filter((p) => p.length > 2).map((p) => { const line = areaOf(p) < 0 ? [...p].reverse() : p; const [a, b] = [line.map((q) => q[0]), line.map((q) => q[1])]; return { line, box: [Math.min(...a), Math.max(...a), Math.min(...b), Math.max(...b)] }; });
  let [left, right, low, high] = [Infinity, -Infinity, Infinity, -Infinity]; // around all of them
  for (const { box } of list) { left = Math.min(left, box[0]); right = Math.max(right, box[1]); low = Math.min(low, box[2]); high = Math.max(high, box[3]); }
  for (let i = 0; i < P.length; i += 9) {
    // Does it face that way? (Sums of normals are enough to tell.)
    if (towardOf(look, N, i) + towardOf(look, N, i + 3) + towardOf(look, N, i + 6) < least * 3) continue;
    const u = [0, 3, 6].map((k) => acrossOf(look, P, i + k));
    const a0 = Math.min(...u), a1 = Math.max(...u);
    const b0 = Math.min(P[i + w], P[i + 3 + w], P[i + 6 + w]), b1 = Math.max(P[i + w], P[i + 3 + w], P[i + 6 + w]);
    if (a0 > right || a1 < left || b0 > high || b1 < low) continue;
    const x = (P[i] + P[i + 3] + P[i + 6]) / 3;
    if (x < near || x > far) continue;
    const at = u.map((a, k) => [a, P[i + 3 * k + w]]);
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
        const shares = [1 - w1 - w2, w1, w2];
        const mix = (A, k) => A[i + k] * shares[0] + A[i + 3 + k] * shares[1] + A[i + 6 + k] * shares[2];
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
  for (const { array: a, itemSize: n } of Object.values(flat.attributes)) for (let i = 0; i < a.length; i += 3 * n) for (let k = 0; k < n; k++) { const keep = a[i + n + k]; a[i + n + k] = a[i + 2 * n + k]; a[i + 2 * n + k] = keep; }
  for (const { array: a } of [flat.attributes.position, flat.attributes.normal]) for (let i = 2; i < a.length; i += 3) a[i] = -a[i];
  return flat;
}
const bare = (g) => { const flat = g.index ? g.toNonIndexed() : g; flat.deleteAttribute('uv'); return flat; };
/** A shape seen from the side, from z0 out to z1. */
function pressed(polygon, z0, z1) {
  const line = areaOf(polygon) < 0 ? [...polygon].reverse() : polygon;
  return bare(new THREE.ExtrudeGeometry(new THREE.Shape(line.map(([a, b]) => new THREE.Vector2(a, b))), { depth: z1 - z0, bevelEnabled: false }).translate(0, 0, z0));
}

// ---------------------------------------------------------------- lamps

const lookFor = (fine) => (fine === 'spare' ? 'spare' : fine ? 'fine' : 'plain');
/** Everything cut into the skin of a vehicle that is close by, and the lamps in it. */
function crafted(v) {
  const s = skin(v, 'fine');
  if (!s.made) {
    const parts = HARDWARE[drawnAs(v)[0]];
    const carved = carve(s, { ...openings(v, s), ...panelsOf(v, s, parts) });
    s.made = { s, parts, carved, lamps: lampsOn(v, s, parts, carved.of) };
  }
  return s.made;
}
const afar = (v, s) => (s.afar ??= lampsAfar(v, s, lay, s.look === 'spare'));
/** The middles of the lamps on the right, for their glow in the dark: { head, brake, turn }, each [x, y, z]; turn is the one at the back. */
export const lampSpots = (v) => { const { head, brake, right } = lampBoxes(v); return Object.fromEntries(Object.entries({ head: head[1], brake: brake[1], turn: right[0] }).map(([k, at]) => [k, at.slice(3)])); };

/** What lights up of a lamp, in the colors that it has while it doesn't: at is one of lampBoxes. */
export function lampShape(v, at, kind, fine = true) {
  const look = lookFor(fine);
  const { lit } = look === 'fine' ? crafted(v).lamps : afar(v, skin(v, look));
  const right = joined(lit[at.name] ?? []);
  if (!right) { const [deep, tall, wide, x, y, z] = at; return placed(paint(new THREE.BoxGeometry(deep, tall, wide).translate(x, y, z), TONES[at.name === 'head' ? 'lens' : at.name === 'headTurn' ? 'amber' : at.name === 'reverse' ? 'clear' : 'red'], 'lens'), [0, 0]); } // on an edge
  return at.side > 0 ? right : at.side < 0 ? mirrored(right) : mergeGeometries([right, mirrored(right)]);
}
/** Every lamp of a vehicle as boxes [depth, height, width, x, y, z] on the skin of the car, each with its name in lamps.js and its side. */
export function lampBoxes(v) {
  const s = skin(v, 'plain');
  const plan = plannedOn(v, s);
  const one = (name, side) => {
    const at = placesOf(s, plan[name]);
    if (!at.length) return Object.assign([0.06, 0.04, 0.2, reaches([...s.o.top].reverse(), plan[name][1][0][0][1]), plan[name][1][0][0][1], 0], { name, side });
    const [[y0, y1], [z0, z1]] = [spanOf([at], 1), spanOf([at], 2)];
    const x = (name.startsWith('head') ? Math.max : Math.min)(...at.map(([c]) => c));
    return Object.assign([0.06, y1 - y0, side ? z1 - z0 : 2 * z1, x, (y0 + y1) / 2, side * ((z0 + z1) / 2)], { name, side });
  };
  const both = (name) => [-1, 1].map((side) => one(name, side));
  const [behind, ahead] = [both('tailTurn'), both('headTurn')];
  return { head: both('head'), brake: both('tail'), high: one('high', 0), left: [behind[0], ahead[0]], right: [behind[1], ahead[1]], reverse: both('reverse') };
}

// ---------------------------------------------------------------- what is cut into the skin

/** What the glass says of the cabin behind it, as its uv: see cabinBehind() in surfaces.js. */
export const cabinCode = (door, roof, belt, pickup) => [10 + 10 * pickup + door, Math.round(roof * 100) + belt / 4];
/** Where along the car its windshield and back glass are: not on the hood, nor on the trunk. */
const cabinOf = (v, s) => [v.class === 'pickup' ? s.cabin[5] - 0.05 : v.class === 'sedan' ? s.middle[4] - 0.03 : -9, s.middle[1] + 0.03];
/** The lower edge of a window from its front to its back. */
function footLine(polygon) {
  const [low, high] = spanOf([polygon], 1);
  const line = polygon.filter(([, y]) => y < low + (high - low) * 0.34).sort((a, b) => b[0] - a[0]);
  const rises = ([a, b], [c, d]) => Math.abs(d - b) > Math.abs(c - a) * 0.4;
  while (line.length > 1 && rises(line[0], line[1])) line.shift(); // where it turns up at an end
  while (line.length > 1 && rises(line.at(-1), line.at(-2))) line.pop();
  return line.length > 1 ? line : [];
}
/** The outline of a shape without the edge along the middle of the car, where its other half goes on; closed: there is none. */
function edgeOf(polygon) {
  const i = polygon.findIndex(([z], k) => Math.abs(z) < 1e-3 && Math.abs(polygon[(k + 1) % polygon.length][0]) < 1e-3);
  return i < 0 ? { line: [...polygon, polygon[0]], closed: true } : { line: [...polygon.slice(i + 1), ...polygon.slice(0, i + 1)], closed: false };
}
const plateOf = (y, more = 0) => [[0, y - 0.078 - more], [0.158 + more, y - 0.078 - more], [0.158 + more, y + 0.078 + more], [0, y + 0.078 + more]];
const skidOf = ([wide, y0, y1]) => [[0, y0], [wide * 0.86, y0], [wide, y1], [0, y1]];
/** What of a chrome bumper goes round the corner: [polygon, from, to]. */
const wrapsOf = (v, { front, back }) => (v.class === 'pickup' ? [...(front.chrome ?? []).slice(-1).map((p) => [p, v.front + 0.1, v.front - 0.3]), ...(back.chrome ?? []).slice(-1).map((p) => [p, -v.front + 0.3, -v.front - 0.1])] : [])
  .map(([polygon, a, b]) => { const [low, high] = spanOf([polygon], 1); return [[a, low], [a, high], [b, high], [b, low]]; });
/** The recess to step into at the corners of a truck's back bumper. */
function stepOf(v, { back }) {
  if (v.class !== 'pickup') return [];
  const [low, high] = spanOf([back.chrome[0]], 1);
  const [a, b] = [lerp(low, high, 0.42), lerp(low, high, 0.8)];
  return [[[v.half * 0.7, a], [v.half * 0.87, a], [v.half * 0.88, b], [v.half * 0.69, b]]];
}
/** Of the edge round a pane only what is on this half of the car, and not on the hood or the trunk below it. */
const above = (glass, edge) => between(edge.map(([a, b]) => [Math.max(0, a), b]), 1, spanOf([glass], 1)[0], 9);
/** The regions of carve() besides the lamps, those on top first. */
function panelsOf(v, s, { fog, skid, skidBack, grille }) {
  const { o } = s;
  const { front, back, side } = o;
  const [z, y] = [v.width / s.drawn[1], v.height / s.drawn[2]];
  const own = (p) => p.map(([a, b]) => [a * z, b * y]);
  const cabin = { least: SLANTED, reach: cabinOf(v, s) };
  const [aheadWrap, behindWrap] = v.class === 'pickup' ? wrapsOf(v, o) : [null, null];
  const seen = (view, list, extra) => (list?.length ? [[view, list, extra]] : []);
  return {
    ...Object.fromEntries(grille.map((_, i) => [`open${i}`, seen('front', [front.black[i]], { least: 0.05 })])),
    fog: seen('front', front.fog ? front.fog.map((p) => inset(p, 0.02)) : fog?.[0] ? [own(fog[0])] : []),
    bezel: seen('front', front.fog),
    skid: seen('front', skid ? [own(skidOf(skid))] : [], { least: 0.05 }),
    deep: seen('front', front.deep),
    chromeAhead: [...seen('front', front.chrome, { least: 0.12, ...(aheadWrap ? { cut: [v.front - 0.3, 1] } : {}) }), ...seen('side', aheadWrap ? [aheadWrap] : [], { least: 0.12 })],
    darkAhead: seen('front', front.dark, { least: 0.1 }),
    plate: seen('back', [plateOf(back.plate, 0.014)]),
    step: seen('back', stepOf(v, o)),
    hollow: seen('back', back.black),
    reflectors: seen('back', back.red),
    skidBack: seen('back', skidBack ? [own(skidOf(skidBack))] : [], { least: 0.05 }),
    chromeBehind: [...seen('back', back.chrome, { least: 0.12, ...(behindWrap ? { cut: [0.3 - v.front, -1] } : {}) }), ...seen('side', behindWrap ? [behindWrap] : [], { least: 0.12 })],
    deepBehind: seen('back', back.deep),
    darkBehind: seen('back', back.dark, { least: 0.1 }),
    low: seen('side', side.low),
    shield: seen('front', [front.shield], cabin), shieldEdge: seen('front', [above(front.shield, inset(front.shield, -0.022))], cabin),
    glass: seen('back', [back.glass], cabin), glassEdge: seen('back', [back.frame ?? above(back.glass, inset(back.glass, -0.022))], cabin),
    panes: seen('side', side.panes), pillars: seen('side', side.frames),
  };
}

// ---------------------------------------------------------------- what is mounted on it

/** How far a level line at y runs through a polygon, from the middle of the car outward. */
function across(polygon, y) {
  const found = polygon.flatMap(([z0, y0], i) => { const [z1, y1] = polygon[(i + 1) % polygon.length]; return y0 <= y !== y1 <= y ? [lerp(z0, z1, (y - y0) / (y1 - y0))] : []; }).sort((a, b) => a - b);
  return found.length > 1 ? [Math.max(0, found[0]), found.at(-1)] : null;
}
/** The bars of a grille, and the posts behind them: solid, a little way into the opening. */
function barsIn(s, polygon, { bars: [count, share, color], posts }) {
  const [low, high] = spanOf([polygon], 1);
  const step = (high - low) / count;
  const out = [];
  for (let i = 0; i < count; i++) {
    const y = low + step * (i + 0.5);
    const run = across(polygon, y);
    if (run && run[1] - run[0] > 0.03) out.push(paint(sweep(traced(s, 'front', [[run[0] && run[0] + 0.004, y], [run[1] - 0.004, y]], -0.032, 0.16, undefined, true), step * share, 0.024, { ends: false, edge: color === DARKER ? 0 : Math.min(0.006, step * share * 0.3) }), color, 'satin'));
  }
  if (posts) for (let z = posts[0] / 2; z < spanOf([polygon], 0)[1] - 0.02; z += posts[0]) {
    const run = across(polygon.map(([a, b]) => [b, a]), z);
    if (run) out.push(paint(sweep(traced(s, 'front', [[z, run[0]], [z, run[1]]], -0.044, 0.3, undefined, true), 0.012, 0.016, { ends: false, edge: 0 }), posts[1], 'satin'));
  }
  return out;
}
/** A lamp in its pocket: a bowl with a lens. */
function fogLamp(s, [z, y, r]) {
  const x = Math.min(...[[0, 0], [r, 0], [-r, 0], [0, r], [0, -r]].map(([a, b]) => spot(s, 'front', z + a, y + b)?.p[0] ?? Infinity)) - 0.036;
  return Number.isFinite(x) ? [paint(turnedOut([[r * 1.25, -0.02], [r * 1.25, 0.012], [r * 1.02, 0.016], [r * 0.98, 0.006]], 12, [x, y, z]), CHROME), paint(turnedOut([[r, 0.008], [r * 0.8, 0.02], [0, 0.026]], 12, [x, y, z]), TONES.lens, 'lens')] : [];
}

/** Under the tail: exhausts, and what a truck tows with. */
function tailOf(v, s, fine) {
  const { half, class: kind } = v;
  const { pipes: { one, at } } = HARDWARE[drawnAs(v)[0]];
  const out = [];
  const wide = v.width / s.drawn[1];
  for (const [z, y, w, h = w] of at) {
    for (const way of one ? [1] : [-1, 1]) {
      const skin = touch(s, 'back', z * wide, y);
      const x = skin === null ? s.end + along(flip(s.o.planTail), (z * wide) / half) + (kind === 'pickup' ? 0.26 : 0.1) : skin + 0.05;
      const tube = (r, long, open, color) => paint(new THREE.CylinderGeometry(r, r, long, fine ? 14 : 6, 1, open).rotateZ(Math.PI / 2).scale(1, h / w, 1).translate(x, y, way * z * wide), color);
      out.push(tube(w / 2, 0.16, true, CHROME));
      if (fine) out.push(paint(new THREE.CylinderGeometry(w * 0.32, w * 0.32, 0.5, 6, 1, true).rotateZ(Math.PI / 2).translate(x + 0.3, y + 0.02, way * z * wide), DARK));
      const mouth = paint(new THREE.CircleGeometry((w / 2) * 0.99, fine ? 14 : 6).rotateY(-Math.PI / 2).scale(1, h / w, 1).translate(x - 0.076, y, way * z * wide), '#050506');
      out.push(mouth);
      if (fine) out.push(paint(new THREE.RingGeometry((w / 2) * 0.76, w / 2, 14).rotateY(-Math.PI / 2).scale(1, h / w, 1).translate(x - 0.08, y, way * z * wide), CHROME));
    }
  }
  if (kind !== 'pickup') { // the skirt under the bumper that they come out of
    const top = Math.max(...s.o.tail.slice(-2).map(([, y]) => y)) + 0.05, low = v.shape.sill - (kind === 'sedan' ? 0.06 : 0.04);
    out.push(box(0.4, top - low, v.width * 0.64, s.end + 0.36, (top + low) / 2, 0, DARK));
  }
  if (kind === 'pickup') { // the receiver of a hitch, with its dark hole and the plate for the chains
    const x = s.end + 0.04, y = v.shape.sill - 0.06;
    out.push(box(0.16, 0.085, 0.085, x, y, 0, DARK), box(0.004, 0.055, 0.055, x - 0.081, y, 0, '#000000'), box(0.06, 0.05, 0.9, x + 0.08, y + 0.02, 0, DARK));
    for (const way of [-1, 1]) out.push(box(0.95, 0.17, 0.07, x + 0.51, y + 0.08, way * 0.42, DARK)); // the frame it is bolted to
    if (fine) out.push(box(0.012, 0.11, 0.24, x - 0.03, y - 0.005, 0, DARK), box(0.006, 0.07, 0.075, x - 0.079, y, 0, '#3a3e41'));
  }
  return out;
}
/** A fin on the roof, for the radio. */
function finOf(s) {
  const { o: { top }, middle } = s;
  const x = middle[3] + (middle[2] - middle[3]) * 0.12 + 0.08;
  const y = Math.min(along(top, x) - 0.012, s.roof - 0.02);
  const g = pressed([[x + 0.11, y], [x - 0.02, y + 0.052], [x - 0.055, y + 0.054], [x - 0.07, y]], 0, 0.022);
  const p = g.attributes.position;
  for (let i = 0; i < p.count; i++) if (p.getY(i) > y + 0.01) p.setZ(i, p.getZ(i) * 0.25);
  g.computeVertexNormals();
  return paint(g, '#ffffff');
}
/** The wipers at rest, for cars that have none of their own that move: two arms, each with its blade. */
function wipersOf(v, s) {
  const { shield } = s.o.front;
  const [[low, high], wide] = [spanOf([shield], 1), spanOf([shield], 0)[1]];
  const reach = cabinOf(v, s);
  const on = (line, by, w, d) => sweep(traced(s, 'front', line.map(([z, up]) => [z * wide, lerp(low, high, up)]), by, 0.3, reach), w, d);
  const right = [on([[0.02, 0.09], [0.72, 0.2]], 0.002, 0.014, 0.014), on([[0.45, 0.02], [0.38, 0.145]], 0.014, 0.011, 0.008)];
  const left = [on([[0.12, 0.17], [0.82, 0.08]], 0.002, 0.014, 0.014), on([[0.1, 0.02], [0.45, 0.13]], 0.014, 0.011, 0.008)];
  return [...right, ...left.map(mirrored)].filter((g) => g.attributes.position.count).map((g) => paint(g, '#0d0f10'));
}
/** The outside mirrors: a shell on a stalk that rises from the door, with the glass behind. */
function mirrorOf(v, { o }, fine) {
  const size = { sedan: [0.09, 0.07, 0.112], suv: [0.095, 0.082, 0.117], pickup: [0.1, 0.12, 0.127] }[v.class];
  const { half } = v;
  const [x, y] = o.side.mirror;
  const z = half * 0.97 + size[2] * 0.6;
  const ball = new THREE.SphereGeometry(1, fine ? 12 : 6, fine ? 8 : 4);
  const p = ball.attributes.position;
  const full = (k) => Math.sign(k) * Math.abs(k) ** 0.45; // rather a box than a ball
  for (let i = 0; i < p.count; i++) p.setXYZ(i, Math.max(-0.42, full(p.getX(i))) * size[0], full(p.getY(i)) * size[1], full(p.getZ(i)) * size[2]);
  ball.computeVertexNormals();
  const trim = [paint(bare(beveled(0.012, size[1] * 1.66, size[2] * 1.7, 0.006, { segments: 1 }).translate(x - size[0] * 0.42, y, z)), GLASS)];
  if (fine) {
    trim.push(paint(bare(beveled(0.02, 0.012, size[2] * 1.1, 0.004, { segments: 1 }).translate(x + size[0] * 0.96, y - size[1] * 0.3, z + size[2] * 0.3)), TONES.amber, 'lens')); // its turn signal
    trim.push(paint(bare(bar([x + 0.015, y - size[1] * 1.25, half * 0.86], [x + 0.005, y - size[1] * 0.7, z], 0.07, 0.026)), DARK));
  }
  return { painted: paint(bare(ball.translate(x, y, z)), '#ffffff'), trim };
}
/** Black plastic over the wheels and along the foot of the doors, standing out from the paint. */
function claddingOf(v, s, fine) {
  const { arch, sill } = s;
  const { axle: A, wheelRadius: r } = v;
  const out = [];
  const [n, wide] = [fine ? 14 : 5, 0.055];
  for (const x of [-A, A]) {
    const ring = (d) => Array.from({ length: n + 1 }, (_, k) => { const a = (Math.PI * k) / n; return [x + d * Math.cos(a), r + d * Math.sin(a)]; });
    if (fine) out.push(sweep(ring(arch + wide / 2 - 0.004).map(([a, b]) => traced(s, 'side', [[a, Math.max(b, sill(a) + 0.01)]], -0.006)[0]).filter(Boolean), wide, 0.02, { edge: 0.008 }));
    else { const [a, b] = [ring(arch), ring(arch + wide)]; out.push(lay(s, 'side', a.slice(1).map((p, k) => [a[k], p, b[k + 1], b[k]]), 2)); }
  }
  const run = Array.from({ length: 4 }, (_, i) => lerp(A - arch - 0.004, -A + arch + 0.004, i / 3));
  if (fine) out.push(sweep(run.map((x) => traced(s, 'side', [[x, sill(x) + 0.07]], -0.012)[0]).filter(Boolean), 0.13, 0.03, { edge: 0.012 }));
  else out.push(lay(s, 'side', run.slice(1).map((x, i) => [[run[i], sill(run[i])], [x, sill(x)], [x, sill(x) + 0.13], [run[i], sill(run[i]) + 0.13]]), 2));
  return out.map((g) => paint(g, CLADDING));
}
/** Wheel wells: a dark lining behind the arch. */
function wellOf(v, s, x, turns) {
  const { arch, sill } = s;
  const { wheelRadius: r, half } = v;
  const inside = half - 0.38;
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
  const g = paint(new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute(well, 3)), BLACK);
  g.computeVertexNormals();
  return g;
}

/** What fills the openings of a vehicle close by, right half: { windows, trim }; single: what is in the middle, whole. */
function fitted(v, code) {
  const { s, parts, carved: { of } } = crafted(v);
  const { front, back, side } = s.o;
  const [kz, ky] = [v.width / s.drawn[1], v.height / s.drawn[2]];
  const own = (line) => line.map(([a, b]) => [a * kz, b * ky]);
  const pickup = v.class === 'pickup', dark = pickup || v.cladding;
  const trim = [], windows = [];
  const put = (list, g, color, finish) => { if (g.attributes.position.count) list.push(paint(g, color, finish)); return g; };
  /** Let in by m, with its walls; or standing proud of the skin. */
  const letIn = (name, by, color = BLACK, walls = BLACK) => { put(trim, panel(of(name), -by), color); put(trim, rim(of(name), 0, -by), walls); };
  const proud = (name, by, color, finish) => { put(trim, panel(of(name), by), color, finish); put(trim, rim(of(name), 0, by), color, finish); };

  // Glass, let in between black pillars
  for (const [glass, edge, flat] of [['shield', 'shieldEdge', 0.2], ['glass', 'glassEdge', 0.85], ['panes', 'pillars', 0.85]]) {
    const pane = panel(of(glass), -0.009, flat);
    if (pane.attributes.position.count) windows.push(placed(paint(pane, GLASS), code));
    put(windows, rim(of(glass), glass === 'panes' ? 0.003 : -0.002, -0.009), BLACK);
    if (glass === 'panes') { put(windows, panel(of(edge), 0.003, flat), '#0b0d0f', 'glass'); put(windows, rim(of(edge), 0, 0.003), BLACK); } else put(windows, panel(of(edge), -0.002), '#0b0d0f', 'glass');
  }
  for (const frame of side.frames) put(trim, sweep(traced(s, 'side', footLine(frame), 0.001, 0.2), 0.016, 0.009), dark ? BLACK : CHROME);

  // The front
  front.black.slice(0, parts.grille.length).forEach((polygon, i) => {
    const { bars, posts, frame, fog, light } = parts.grille[i];
    letIn(`open${i}`, fog || light ? 0.04 : 0.05);
    if (bars) trim.push(...barsIn(s, polygon, { bars, posts }));
    if (fog) trim.push(...fogLamp(s, [fog[0] * kz, fog[1] * ky, fog[2]]));
    if (light) put(trim, sweep(traced(s, 'front', own(light[0]), -0.022, 0.1), light[1], 0.012), TONES.strip, 'lens');
    if (frame) { const { line, closed } = edgeOf(polygon); const points = traced(s, 'front', line, -0.001, 0.09); put(trim, sweep(closed ? points.slice(0, -1) : points, 0.016, 0.01, { closed }), frame, 'satin'); }
  });
  if (parts.fog) {
    const [pocket, lamp, color = BLACK] = parts.fog;
    letIn('fog', 0.036);
    proud('bezel', 0.006, color);
    trim.push(...fogLamp(s, [lamp[0] * kz, lamp[1] * ky, lamp[2]]));
    if (pocket) put(trim, sweep(traced(s, 'front', own([...pocket, pocket[0]]), 0.005, 0.09).slice(0, -1), 0.014, 0.01, { closed: true }), color, 'satin');
  }
  if (front.deep) { letIn('deep', 0.04); if (parts.deep) for (const polygon of front.deep) trim.push(...barsIn(s, polygon, parts.deep)); }
  proud('chromeAhead', 0.007, CHROME);
  proud('darkAhead', 0.003, CLADDING);
  proud('skid', 0.01, STEEL, 'satin');
  put(trim, panel(of('skid').map(({ corners, edge }) => ({ corners: [...corners].reverse(), edge })), 0), BLACK); // it hangs lower than the rest, so its back shows from behind
  for (const [line, wide, color] of parts.lines ?? []) put(trim, sweep(traced(s, 'front', own(line), 0.004, 0.16), wide, 0.012), color);
  { // the lip under the chin
    const foot = Math.min(...(front.dark ?? [front.shield]).flat().map(([, y]) => y), ...s.o.nose.map(([, y]) => y)) + 0.03;
    put(trim, sweep([0, 0.25, 0.48, 0.64].map((k) => { const at = spot(s, 'front', v.half * k, foot + 0.02); return at && { p: [at.p[0] - 0.045 - 0.06 * k * k, foot - 0.006, at.p[2]], n: [1, 0, 0] }; }).filter(Boolean), 0.022, 0.045, { edge: 0.006 }), BLACK);
  }

  // The back
  letIn('plate', 0.016);
  const plate = new THREE.BoxGeometry(0.008, 0.14, 0.304);
  const [below, over] = [-0.07, 0.07].map((k) => spot(s, 'back', 0.01, back.plate + k)?.p[0] ?? s.end);
  const leans = Math.abs(below - over) < 0.05; // or there is a step in the tail
  const single = [paint(plate.rotateZ(leans ? Math.atan2(below - over, 0.14) : 0).translate(leans ? (below + over) / 2 + 0.008 : Math.min(below, over) + 0.006, back.plate, 0), '#e9e6d8')];
  letIn('hollow', 0.024);
  if (pickup) { // the handle of the tailgate
    const [low, high] = spanOf(back.black, 1);
    put(trim, sweep(traced(s, 'back', [[0, lerp(low, high, 0.62)], [spanOf(back.black, 0)[1] * 0.8, lerp(low, high, 0.62)]], -0.018, 0.2), 0.036, 0.02), v.id === 'chevrolet-silverado-1500' ? '#2b3034' : CHROME);
  }
  letIn('step', 0.045);
  letIn('deepBehind', 0.02);
  proud('reflectors', 0.005, TONES.red, 'lens');
  proud('chromeBehind', 0.007, CHROME);
  proud('darkBehind', pickup ? 0.012 : 0.003, CLADDING);
  proud('skidBack', 0.01, STEEL, 'satin');
  proud('low', 0.004, CLADDING);

  if (v.cladding) trim.push(...claddingOf(v, s, true));
  for (const [x, y] of side.handles) { // a bar on two feet
    const z = spot(s, 'side', x, y)?.p[2];
    if (!z) continue;
    const color = dark ? DARK : STEEL;
    trim.push(paint(bare(beveled(0.21, 0.038, 0.022, 0.01).translate(x, y, z + 0.032)), color));
    for (const way of [-1, 1]) trim.push(paint(bare(beveled(0.03, 0.022, 0.034, 0.006, { segments: 1 }).translate(x + way * 0.055, y, z + 0.012)), color));
  }
  return { windows, trim, single };
}
/** The same for one that is far off: plain shapes on its skin. */
function flat(v, s, code) {
  const { front, back, side } = s.o;
  const pickup = v.class === 'pickup', near = s.look === 'plain';
  const trim = [], windows = [];
  const on = (list, view, polygons, layer, color, finish, reach, even, least) => {
    const g = lay(s, view, polygons ?? [], layer, reach, even, least);
    if (g.attributes.position.count) list.push(paint(g, color, finish));
    return g;
  };
  const cabin = cabinOf(v, s);
  const seen = (...is) => { if (is.length) placed(windows.at(-1), code); };
  seen(on(windows, 'front', [front.shield], 2, GLASS, undefined, cabin, 0.2, SLANTED));
  seen(on(windows, 'back', [back.glass], 2, GLASS, undefined, cabin, 0.85, SLANTED));
  for (const frame of side.frames) on(windows, 'side', [frame], 1, near ? '#0b0d0f' : GLASS, 'glass', undefined, 0.85);
  if (near) seen(on(windows, 'side', side.panes, 2, GLASS, undefined, undefined, 0.85));
  for (const p of wrapsOf(v, s.o)) on(trim, 'side', [p], 1, CHROME);
  if (side.low) on(trim, 'side', side.low, 1, CLADDING);
  for (const [view, face] of [['front', front], ['back', back]]) {
    on(trim, view, face.dark, 1, CLADDING);
    on(trim, view, face.chrome, pickup && view === 'back' ? 1 : 2, CHROME);
    if (near && face.deep) on(trim, view, face.deep, 2, BLACK);
    if (face.fog) on(trim, view, face.fog, 2, CHROME);
    on(trim, view, face.black?.slice(0, !near ? 2 : view === 'front' ? HARDWARE[drawnAs(v)[0]].grille.length : 9), 3, BLACK);
  }
  if (near) on(trim, 'back', [plateOf(back.plate)], 4, '#e9e6d8');
  if (v.cladding && near) trim.push(...claddingOf(v, s, false));
  return { windows, trim, single: [] };
}

// ---------------------------------------------------------------- all together

/**
 * The body in parts. painted: panels in the car's color; windows and trim carry their own; covers: the clear plastic over the
 * headlights, for lenswork() in surfaces.js; stripe(y, tall): a band along both flanks. fine: false for a vehicle that is far
 * off; spare: for one so far that its small parts are left out.
 */
export function buildBody(v, fine = true, spare = false) {
  const look = spare ? 'spare' : fine ? 'fine' : 'plain';
  const s = skin(v, look);
  const { arch, shoulder, sill } = s;
  const { half, width: W, axle: A, wheelRadius: r, front: L } = v;
  const { side, front } = s.o;
  const pickup = v.class === 'pickup';
  const near = !spare;
  const [a, b] = side.panes; // the pillar between the doors
  const door = (Math.min(...a.map(([x]) => x)) + Math.max(...b.map(([x]) => x))) / 2;
  const code = cabinCode(door, s.roof, shoulder(0), pickup);
  const { windows, trim, single } = look === 'fine' ? fitted(v, code) : flat(v, s, code);
  trim.push(...(look === 'fine' ? crafted(v).lamps : afar(v, s)).trim);
  const painted = [], whole = [...single];

  for (const x of [-A, A]) trim.push(wellOf(v, s, x, look === 'fine' ? 12 : 4));
  if (side.step && near) trim.push(paint(pressed(side.step.map(([x, y]) => [x, y > side.step[0][1] - 0.03 ? y + 0.05 : y]), half - 0.2, half - 0.035), DARK)); // up behind the sill
  if (side.spoiler && near) painted.push(paint(pressed(side.spoiler, 0, front.roof * 0.88), '#ffffff'));
  if (v.cladding && look === 'fine') { // rails along the roof
    const run = Array.from({ length: 5 }, (_, i) => lerp(s.cabin[2] - 0.12, s.cabin[3] + 0.12, i / 4));
    const at = run.map((x) => [x, along(s.o.edge, x) + 0.045, front.roof * 0.9]);
    for (let i = 1; i < at.length; i++) trim.push(paint(bare(bar(at[i - 1], at[i], 0.028, 0.03)), DARK));
  }
  if (near) { const mirror = mirrorOf(v, s, look === 'fine'); painted.push(mirror.painted); trim.push(...mirror.trim); }

  whole.push(...[[1.6, 0.72], [0.9, 0.46]].map(([less, wide]) => box(2 * L - less, 0.24, W * wide, 0, sill(0) + 0.12, 0, BLACK))); // underbody, narrower where the corners round off
  if (near) whole.push(...tailOf(v, s, look === 'fine'));
  if (pickup) { const [from, to] = [s.cabin[5] - 0.02, s.end + 0.09]; whole.push(box(from - to, 0.02, W - 0.36, (from + to) / 2, r + arch + 0.025, 0, DARK)); }
  const pair = (list) => list.map((g) => (g.index ? g.toNonIndexed() : g)).flatMap((g) => [g, mirrored(g)]);
  const stripe = (y, tall) => {
    const run = Array.from({ length: 9 }, (_, i) => lerp(A - arch - 0.07, -A + arch + 0.07, i / 8));
    const g = lay(s, 'side', run.slice(1).map((x, i) => [[run[i], shoulder(run[i]) - y - tall], [x, shoulder(x) - y - tall], [x, shoulder(x) - y], [run[i], shoulder(run[i]) - y]]), 2);
    return mergeGeometries(pair([g]));
  };
  if (near) painted.push(finOf(s));
  let shell = s.g.clone();
  if (look === 'fine') {
    const { positions, normals } = crafted(v).carved.body;
    const right = new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute(positions, 3)).setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
    shell = mergeGeometries([right, mirrored(right)]);
  }
  shell.userData.shaded = true;
  return {
    painted: [paint(shell, '#ffffff'), ...pair(painted)], windows: pair(windows), trim: [...pair(trim), ...whole], covers: look === 'fine' ? pair(crafted(v).lamps.cover) : [],
    wipers: look === 'fine' ? wipersOf(v, s) : [], roof: s.roof, door, belt: shoulder(0), stripe,
  };
}
