// The lamps of the drawn vehicles as solid parts. Up close a headlight is a dark hollow cut into the corner of the car, with
// chrome bowls, lenses, strips of light and a block of amber in it and a clear cover over it; a tail lamp is red glass with
// brighter bars, let in with a dark gap all round. From farther off they are plain shapes on the skin.
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { level, paint } from './bodies.js';
import { between, border, inset, panel, rim, spanOf, spot, sweep, traced, turnedOut, VIEWS, within } from './joinery.js';

const lerp = (a, b, t) => a + (b - a) * t;
const ease = (a, b, v) => { const t = Math.max(0, Math.min(1, (v - a) / (b - a))); return t * t * (3 - 2 * t); };
/** What lights up, by its color while it doesn't: white strips and lenses, amber, deep red glass and the brighter bars in it. */
export const TONES = { strip: '#eef3f6', lens: '#c9d6de', amber: '#c96d14', smoke: '#0b0d0f', red: '#8f0f15', bar: '#e02a2c', clear: '#cdd4d7' };
const HOLLOW = '#08090b', CHROME = '#c3c9cd';
const DEEP = { head: 0.045, tail: 0.022 }; // m from the skin to the back of a lamp

/** The lowest and highest point of some polygons where the first measure is u. */
function boundsOf(polygons, u) {
  const found = [];
  const [from, to] = spanOf(polygons, 0);
  const at = Math.max(from + 1e-4, Math.min(to - 1e-4, u));
  for (const p of polygons) p.forEach(([x0, y0], i) => { const [x1, y1] = p[(i + 1) % p.length]; if (x0 <= at !== x1 <= at) found.push(lerp(y0, y1, (at - x0) / (x1 - x0))); });
  return found.length ? [Math.min(...found), Math.max(...found)] : [0, 0];
}

/** A line of a view with more points on it. */
const denser = (line, step = 0.05) => line.flatMap((q, i) => { const p = line[i - 1]; const n = p ? Math.max(1, Math.round(Math.hypot(q[0] - p[0], q[1] - p[1]) / step)) : 1; return Array.from({ length: n }, (_, k) => (p ? [lerp(p[0], q[0], (k + 1) / n), lerp(p[1], q[1], (k + 1) / n)] : q)); });
/** Points of a view as another one sees them. */
const seenFrom = (s, to, from, line) => line.map(([a, b]) => spot(s, from, a, b)).filter(Boolean).map(({ p }) => [p[2] + VIEWS[to].mix * p[0], p[1]]);
/** The outline of a polygon on one side of a line across it, from its lower to its upper crossing. way: 1 to keep what lies beyond at. */
function opened(polygon, at, way) {
  const ends = [];
  polygon.forEach((p, i) => { const q = polygon[(i + 1) % polygon.length]; if ((p[0] - at) * way > 0 !== (q[0] - at) * way > 0) ends.push({ i, y: lerp(p[1], q[1], (at - p[0]) / (q[0] - p[0])) }); });
  if (ends.length < 2) return null;
  const [low, high] = [ends.reduce((a, b) => (b.y < a.y ? b : a)), ends.reduce((a, b) => (b.y > a.y ? b : a))];
  const walk = (from, to) => { const out = []; for (let i = (from.i + 1) % polygon.length; ; i = (i + 1) % polygon.length) { out.push(polygon[i]); if (i === to.i) return out; } };
  const inside = (list) => list.every(([u]) => (u - at) * way > -1e-6);
  const up = walk(low, high);
  const line = inside(up) ? up : walk(high, low).reverse();
  return inside(line) ? [[at, low.y], ...line, [at, high.y]] : null;
}

/**
 * A lamp that begins at the front or the back and goes on along the flank, in one outline as its corner of the car is seen:
 * { view, outline, corner }. across: how it looks from that end; flank: how from the side; there it is at first as high as it
 * is at the end, and soon as high as it has to be. corner: how far across the view that is.
 */
function wrapped(s, end, view, across, flank) {
  const way = VIEWS[end].sign;
  if (across.length > 1) { // lamps above one another share a housing
    const stops = [...new Set(across.flat().map(([z]) => z))].sort((a, b) => a - b);
    const line = stops.map((z) => [z, ...boundsOf(across, z)]);
    across = [[...line.map(([z, , high]) => [z, high]), ...line.reverse().map(([z, low]) => [z, low])]];
  }
  const [z0, z1] = spanOf(across, 0);
  // It goes over into the flank where both agree best about how high it is
  let [at, best] = [z1 - Math.min(0.035, (z1 - z0) * 0.2), Infinity];
  const tall = spanOf(across, 1);
  if (tall[1] - tall[0] > (z1 - z0) * 1.2) at = Math.min(at, Math.max(...across[0].filter(([, y]) => y > tall[1] - 0.02).map(([z]) => z)) - 0.004); // an upright one: where its top ends
  else if (tall[1] - tall[0] < (z1 - z0) * 0.6) for (let k = 0.5; k < 0.97; k += 0.03) {
    const z = lerp(z0, z1, k), [low, high] = boundsOf(across, z);
    const x = spot(s, end, z, (low + high) / 2)?.p[0], [a, b] = spanOf([flank], 0);
    if (x === undefined || x < a + 0.02 || x > b - 0.02) continue;
    const [l, h] = boundsOf([flank], x), off = Math.abs(low - l) + Math.abs(high - h) - k * 0.03;
    if (off < best) [at, best] = [z, off];
  }
  const first = opened(across[0], at, -1);
  const [low, high] = first ? [first[0][1], first.at(-1)[1]] : [0, 0];
  const x = spot(s, end, at, (low + high) / 2)?.p[0];
  const far = (way > 0 ? Math.min : Math.max)(...flank.map(([a]) => a));
  const long = way * (x - far) - 0.02;
  const second = first && long > 0.05 ? opened(flank, x - way * 0.02, -way) : null;
  const corner = seenFrom(s, view, end, [[at, (low + high) / 2]])[0]?.[0];
  if (!second) return { view, outline: seenFrom(s, view, end, denser([...across[0], across[0][0]]).slice(1)), corner };
  const [l0, h0] = [second[0][1], second.at(-1)[1]];
  const fitted = denser(second).map(([a, y]) => {
    const [l, h] = boundsOf([flank], a);
    const share = h - l > 0.004 ? (y - l) / (h - l) : 0.5;
    return [a, lerp(y + lerp(low - l0, high - h0, Math.max(0, Math.min(1, share))), y, ease(0, Math.min(0.2, long * 0.8), way * (x - a)))];
  });
  const [there, on] = [seenFrom(s, view, end, denser(first)), seenFrom(s, view, 'side', fitted.reverse())];
  const [[u0, y0], [u1, y1]] = [there[0], there.at(-1)];
  const outline = [...there, ...on.filter(([u, y]) => u > lerp(u0, u1, Math.max(0, Math.min(1, (y - y0) / (y1 - y0)))) + 0.004)];
  // What lies on a straight line, or nearly in the same place as the one before it, is not needed
  const apart = outline.filter((p, i) => { const q = outline.at(i - 1); return Math.hypot(p[0] - q[0], p[1] - q[1]) > 0.006; });
  return { view, corner, outline: apart.filter((p, i) => { const [a, b] = [apart.at(i - 1), apart[(i + 1) % apart.length]]; return Math.abs((b[0] - a[0]) * (p[1] - a[1]) - (b[1] - a[1]) * (p[0] - a[0])) > 8e-5; }) };
}

/** Divides a lamp into what is lit all the time and the turn signal: its outer end, its foot if it is upright, or its inner end. */
function divided({ outline }, share, inner) {
  const [[u0, u1], [y0, y1]] = [spanOf([outline], 0), spanOf([outline], 1)];
  const tall = !inner && y1 - y0 > (u1 - u0) * 0.8;
  const [axis, at] = tall ? [1, lerp(y0, y1, share)] : [0, inner ? lerp(u0, u1, share) : lerp(u1, u0, share)];
  const parts = [between(outline, axis, -99, at), between(outline, axis, at, 99)];
  return tall || inner ? parts.reverse() : parts;
}

/** The lamps of a skin, right half: { head, headTurn, tail, tailTurn, frame, reverse, high }, each as [view, polygons], and their outlines. */
export function plannedOn(v, s) {
  if (s.lamps) return s.lamps;
  const { front, back, side } = s.o;
  const [ahead, behind] = [wrapped(s, 'front', 'ahead', front.head, side.headside), wrapped(s, 'back', 'behind', back.tail, side.tailside)];
  const [head, headTurn] = divided(ahead, 0.32, false), [tail, tailTurn] = divided(behind, 0.32, v.id === 'honda-cr-v');
  const middle = ([a], [b]) => Math.max(a, b) < spanOf([behind.outline], 0)[0] + 0.025 && Math.min(...back.tail.flat().map(([z]) => z)) < 0.01; // its other half goes on there
  const top = back.glass[0][1];
  s.lamps = {
    ahead, behind, head: ['ahead', [head]], headTurn: ['ahead', [headTurn]], tail: ['behind', [tail]], tailTurn: ['behind', [tailTurn]],
    frame: ['behind', border(behind.outline, 0.011, middle)], reverse: ['back', back.white], // frame: the dark trim round a tail lamp
    high: ['back', [[[0, top - 0.012], [0.17, top - 0.012], [0.17, top - 0.042], [0, top - 0.042]]]],
  };
  return s.lamps;
}
/** The regions that carve() has to clear for them, before anything else. */
export function openings(v, s) {
  const { head, headTurn, tail, tailTurn, frame, reverse } = plannedOn(v, s);
  return { reverse, frame, tailTurn, tail, headTurn, head };
}
/** The points of the skin at the outline of a lamp, a little inside it. */
export const placesOf = (s, [view, polygons]) => polygons.flatMap((polygon) => {
  const middle = [0, 1].map((axis) => polygon.reduce((sum, p) => sum + p[axis], 0) / polygon.length);
  return polygon.map((p) => spot(s, view, ...p.map((c, k) => lerp(c, middle[k], 0.04)))?.p).filter(Boolean);
});

const seenAs = (g, color, finish = 'lens') => paint(g, color, finish);
/** The parts of the lamps of one side, up close: { trim, cover, lit: { head, headTurn, tail, tailTurn, reverse, high } }. */
export function lampsOn(v, s, { head: inside, tail: bars }, of) {
  const plan = plannedOn(v, s);
  const { ahead, behind } = plan;
  const scale = [v.width / s.drawn[1], v.height / s.drawn[2]];
  const own = ([z, y]) => [z * scale[0], y * scale[1]];
  const trim = [], cover = [];
  const lit = { head: [], headTurn: [], tail: [], tailTurn: [], reverse: [], high: [] };

  // Headlights: the hollow, and over it the clear cover
  const { head: deep, tail: shallow } = DEEP;
  const [main, turn] = [of('head', 'headTurn'), of('headTurn', 'head')];
  trim.push(seenAs(panel(main, -deep), HOLLOW), paint(panel([...main, ...turn].map(({ corners, edge }) => ({ corners: [...corners].reverse(), edge })), -deep), HOLLOW), paint(rim(main, 0, -deep), HOLLOW), paint(rim(turn, 0, -deep), HOLLOW));
  lit.headTurn.push(seenAs(panel(turn, -deep), TONES.smoke));
  cover.push(panel(main, -0.003), panel(turn, -0.003));
  const back = (z, y, w, h) => Math.min(...[[0, 0], [w, 0], [-w, 0], [0, h], [0, -h]].map(([a, b]) => spot(s, 'front', z + a, y + b)?.p[0] ?? Infinity)) - 0.05; // clear of the cover all round
  for (const [a, b, r] of inside.bowls) {
    const [z, y] = own([a, b]);
    const x = back(z, y, r * 1.2, r * 1.2);
    if (!Number.isFinite(x)) continue;
    trim.push(paint(turnedOut([[r * 1.38, -0.02], [r * 1.38, 0.03], [r * 1.24, 0.034], [r * 0.8, 0.004]], 12, [x, y, z]), CHROME));
    lit.head.push(seenAs(turnedOut([[r * 0.98, 0.008], [r * 0.82, 0.028], [0, 0.041]], 12, [x, y, z]), TONES.lens));
  }
  for (const [a, b, w, h] of inside.cubes) {
    const [z, y] = own([a, b]);
    const x = back(z, y, w / 2, h / 2);
    if (!Number.isFinite(x)) continue;
    const block = (deep, wide, tall, at) => { const g = new THREE.BoxGeometry(deep, tall, wide).toNonIndexed(); return g.translate(at, y, z); };
    trim.push(paint(block(0.04, w + 0.014, h + 0.014, x), CHROME));
    lit.head.push(seenAs(block(0.02, w, h, x + 0.018), TONES.strip));
  }
  const isIn = ([, polygons]) => ({ at }) => polygons.some((p) => within(p, ...at));
  /** A bar of light, shared out between the lamp and the turn signal that it runs through. */
  const bar = (all, wide, high, tone, [one, other], signal, rest, closed = false) => {
    const [test, inside] = [isIn(signal), isIn(rest)];
    const points = all.filter((q) => test(q) || inside(q));
    let run = [];
    const close = (list) => { if (run.length > 1) list.push(seenAs(sweep(run, wide, high, { closed: closed && run.length === points.length }), tone)); };
    let now = null;
    for (const point of points) {
      const is = test(point);
      if (now !== null && is !== now) { run.push(point); close(now ? other : one); run = []; }
      run.push(point);
      now = is;
    }
    close(now ? other : one);
  };
  const sunk = -0.026;
  /** Along a lamp from u on outward, always at the same share of its height. */
  const onward = ({ outline }, shares, from, to) => { const [u0, u1] = spanOf([outline], 0); return shares.map((k) => lerp(from ?? u0, u1, k * to)); };
  inside.strips.forEach(([line, wide], i) => {
    const drawn = seenFrom(s, 'ahead', 'front', denser(line.map(own), 0.08));
    if (i === inside.strips.length - 1 && !inside.ends) { // and on round the corner
      const [u, y] = drawn.at(-1), [low, high] = boundsOf([ahead.outline], u);
      const share = Math.max(0.2, Math.min(0.8, (y - low) / Math.max(0.01, high - low)));
      const tall = high - low > 0.15; // then it stays level
      for (const next of onward(ahead, [0.25, 0.5, 0.75, 1], u, 0.86)) drawn.push([next, tall ? y : lerp(...boundsOf([ahead.outline], next), share)]);
    }
    bar(traced(s, 'ahead', drawn, sunk, 0.09), wide, 0.012, TONES.strip, [lit.head, lit.headTurn], plan.headTurn, plan.head);
  });
  { // the amber block at its outer end
    const [u] = onward(ahead, [1], undefined, 0.88), [low, high] = boundsOf([ahead.outline], u);
    const points = traced(s, 'ahead', [-1, 1].map((k) => [u, (low + high) / 2 + k * Math.min(0.04, (high - low) * 0.26)]), -0.03, 0.08);
    if (points.length > 1) lit.headTurn.push(seenAs(sweep(points, 0.026, 0.02), TONES.amber));
  }

  // Tail lamps: a dark gap, red glass, bars that stand out of it, and a clear pane for the reversing light
  const gap = of('frame');
  trim.push(paint(panel(gap, -shallow), HOLLOW), paint(rim(gap, 0, -shallow), HOLLOW));
  for (const [name, list] of [['tail', lit.tail], ['tailTurn', lit.tailTurn]]) list.push(seenAs(panel(of(name), -0.003), TONES.red), seenAs(rim(of(name, name === 'tail' ? 'tailTurn' : 'tail'), -shallow, -0.003), TONES.red));
  lit.reverse.push(seenAs(panel(of('reverse'), 0.001), TONES.clear), seenAs(rim(of('reverse'), -0.003, 0.001), TONES.clear));
  const shine = (points, wide, closed) => bar(points, wide, 0.012, TONES.bar, [lit.tail, lit.tailTurn], plan.tailTurn, plan.tail, closed);
  for (const [line, wide, closed] of bars.lines ?? []) shine(traced(s, 'behind', seenFrom(s, 'behind', 'back', denser((closed ? [...line, line[0]] : line).map(own), 0.08)), -0.004, 0.08).slice(0, closed ? -1 : undefined), wide, closed);
  const starts = Math.min(...plan.tail[1][0].map(([u]) => u)) < s.end + 0.12 ? 0.004 : 0.04; // from the start: it goes on from one side of the car to the other
  for (const share of bars.along ?? []) shine(traced(s, 'behind', onward(behind, [starts, 0.12, 0.22, 0.34, 0.46, 0.58, 0.7, 0.82, 0.93], undefined, 1).map((u) => [u, lerp(...boundsOf([behind.outline], u), share)]), -0.004, 0.06), 0.014);
  const y = plan.high[1][0][0][1] - 0.015;
  lit.high.push(seenAs(sweep(traced(s, 'back', [[0, y], [0.17, y]], -0.004, 0.2, highReach(v, s)), 0.026, 0.014), TONES.red));
  return { trim, cover, lit };
}
/** Where along the car its third brake light may lie. */
export const highReach = (v, s) => [s.middle[3] - 9 * (v.class !== 'pickup') - 0.3, 9];

/** The same from afar, laid on the skin by lay(): { trim, lit }. spare: without the housing. */
export function lampsAfar(v, s, lay, spare) {
  const plan = plannedOn(v, s);
  const flat = ([view, polygons], layer, shape = (p) => p) => [lay(s, view, polygons.map(shape), layer)];
  const slim = (p) => { const [low, high] = spanOf([p], 1); return inset(p, Math.min(0.03, (high - low) * 0.24)); };
  const all = (list, color) => list.filter((g) => g.attributes.position.count).map((g) => seenAs(g, color));
  return {
    trim: spare ? [] : all(flat(['ahead', [plan.ahead.outline]], 3), HOLLOW),
    lit: {
      head: all(flat(plan.head, 4, spare ? undefined : slim), spare ? '#8f9aa1' : TONES.lens), headTurn: all(flat(plan.headTurn, 4, spare ? undefined : slim), spare ? '#565d62' : '#2b2724'),
      tail: all(flat(plan.tail, 3), TONES.red), tailTurn: all(flat(plan.tailTurn, 3), TONES.red), reverse: all(flat(plan.reverse, 4), TONES.clear),
      high: all([lay(s, 'back', plan.high[1], 3, highReach(v, s), 0, 0.12)], TONES.red),
    },
  };
}
/** Several parts as one, or null for none. */
export const joined = (list) => { const some = list.filter((g) => g.attributes.position.count); return some.length ? mergeGeometries(some.map((g) => level(g))) : null; };
