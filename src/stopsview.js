// Draws the pull-offs: pavement and paint, shops, canopies with pumps, picnic tables, signs, parked cars and lamps.
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { geometry, plate, signKit, signText, WHITE, YELLOW } from './world.js';
import { canvasTexture, DECAL, lambert, random, roadway } from './surfaces.js';
import { glowing, lightPools, litAtNight, reflective } from './nightview.js';
import { Batch, Storefronts } from './storefronts.js';
import { foliage, TREES } from './trees.js';
import { buildParked } from './downtown.js';
import { paint } from './vehicles.js';
import { PAINTS, vehicleOf } from './garage.js';
import { CROSSOVER, LOT, PUMPS, SHOP, STALL, WALL } from './stops.js';

const SEEN = 420; // m
const GROVE = 230; // m from which its trees are drawn
const LAMP = '#ffe2b0';
const BLUE = '#0e4d8f';
const LOOK = {
  welcome: { wall: '#d8b894', roof: '#5b4a42', cloth: '#1f5a43', trim: '#efe5cf' },
  rest: { wall: '#cdbfa5', roof: '#4d5a52', cloth: '#5a4636', trim: '#efe5cf' },
  overlook: { wall: '#a59a86', roof: '#5b4a42', cloth: '#5a4636', trim: '#efe5cf' },
  gas: { wall: '#e4dac4', roof: '#8d8a83', cloth: '#a3302a', trim: '#f4f1e8' },
};
const BRAND = { 'delta-fuel': '#1f5f8a', 'county-fuel': '#a3302a', 'peach-fuel': '#d0692c' };
const PLATE = { 'ms-welcome': ['MISSISSIPPI', '#0b5a3c'], 'al-welcome': ['ALABAMA', '#8c1f24'], 'tn-welcome': ['TENNESSEE', '#1c4f8a'], 'ga-welcome': ['GEORGIA', '#b5562c'], 'rest-area': ['REST AREA', BLUE], overlook: ['FOOTHILLS', '#6b4527'] };
const PRICES = { 'delta-fuel': '2.89', 'county-fuel': '2.95', 'peach-fuel': '3.05' };

const box = (la, h, lo, a, y, o, color) => paint(new THREE.BoxGeometry(la, h, lo).translate(a, y, o), color);

/** Pavement of one stop: strips between two edges along o, following the road's ups and downs. */
function sheet(stop, rows, lift) {
  const parts = [];
  for (const [[o0, a0, a1], [o1, b0, b1]] of rows) {
    const n = Math.ceil(Math.max(a1 - a0, b1 - b0) / 4);
    const [position, uv, index] = [[], [], []];
    for (let i = 0; i <= n; i++) {
      for (const [o, from, to] of [[o0, a0, a1], [o1, b0, b1]]) {
        const a = from + ((to - from) * i) / n;
        const { x, z } = stop.at(a, o);
        position.push(x, stop.level(a) + lift, z);
        uv.push(a / 8, o / 8);
      }
      if (i) { const k = i * 2; index.push(k - 2, k, k - 1, k, k + 1, k - 1); }
    }
    parts.push(geometry(position, index, { uv: [uv, 2] }));
  }
  return parts;
}

function pavement(stop) {
  const { half: H, gate, flare } = stop;
  return sheet(stop, [
    [[-0.35, -H - flare, -H + gate + flare], [LOT.from, -H, -H + gate]],
    [[-0.35, H - gate - flare, H + flare], [LOT.from, H - gate, H]],
    [[LOT.from, -H, H], [LOT.to, -H, H]],
  ], 0.012);
}

/** Lines between the stalls, and arrows for the way in and out. */
function lines(stop) {
  const line = (a0, a1, o0, o1) => sheet(stop, [[[o0, a0, a1], [o1, a0, a1]]], 0.02);
  const across = (STALL.count * STALL.width) / 2;
  const parts = Array.from({ length: STALL.count + 1 }, (_, i) => line(i * STALL.width - across - 0.06, i * STALL.width - across + 0.06, STALL.from, LOT.to)).flat();
  const arrow = (a, o, dir) => { // along o: dir 1 in, -1 out
    parts.push(...line(a - 0.12, a + 0.12, o - 1.2, o + 1.2));
    parts.push(...sheet(stop, [[[o + (dir > 0 ? 1.2 : -2.2), a - (dir > 0 ? 0.55 : 0.02), a + (dir > 0 ? 0.55 : 0.02)], [o + (dir > 0 ? 2.2 : -1.2), a - (dir > 0 ? 0.02 : 0.55), a + (dir > 0 ? 0.02 : 0.55)]]], 0.02));
  };
  arrow(-stop.half + stop.gate / 2, 2.6, 1);
  arrow(stop.half - stop.gate / 2, 2.6, -1);
  return parts;
}

/** Underside of a gas station's canopy, over the ground in the middle. */
const canopyTop = (stop) => Math.max(...PUMPS.canopy.slice(0, 2).map((a) => stop.level(a)), stop.level(0)) - stop.level(0) + 4.9;

/** A stone wall along the brink, two spyglasses and a board that names the ridges. */
function overlook(stop, add, slope) {
  for (let i = 0; i < 15; i++) {
    const a = (i - 7) * 4;
    const y = slope(a);
    add(box(4.02, 1.7, 0.5, a, y + 0.02, WALL, i % 2 ? '#8f8674' : '#978d7a'), box(4.04, 0.14, 0.66, a, y + 0.92, WALL, '#b8ae9a'));
    for (let k = 0; k < 6; k++) add(box(0.5 + (k % 3) * 0.12, 0.26, 0.03, a - 1.6 + k * 0.62, y + 0.18 + ((k * 2 + i) % 3) * 0.24, WALL - 0.26, ['#7b7261', '#a89e8a', '#867d6b'][(k + i) % 3]));
  }
  for (const a of [-11, 11]) { // for a quarter
    const y = slope(a);
    add(paint(new THREE.CylinderGeometry(0.09, 0.14, 1.2, 10).translate(a, y + 0.55, 24.9), '#6f777b'), paint(new THREE.CylinderGeometry(0.17, 0.2, 0.62, 12).rotateX(Math.PI / 2 - 0.1).translate(a, y + 1.36, 24.95), '#9aa3a6'), box(0.34, 0.3, 0.3, a, y + 1.3, 24.85, '#7d8689'));
  }
  const y = slope(0);
  add(box(2.6, 0.08, 0.9, 0, y + 1.02, 24.7, '#6b4527'), box(2.4, 0.02, 0.76, 0, y + 1.07, 24.7, '#d9ceb0'), box(0.12, 1, 0.12, -1, y + 0.5, 24.8, '#5a4636'), box(0.12, 1, 0.12, 1, y + 0.5, 24.8, '#5a4636'));
  for (const { a, o } of stop.lamps) add(paint(new THREE.CylinderGeometry(0.08, 0.13, 7.2, 8).translate(a, slope(a) + 3.4, o), '#5d4a38'), box(0.12, 0.1, 2.2, a, slope(a) + 6.95, o - 1, '#5d4a38'), box(0.42, 0.12, 0.8, a, slope(a) + 6.88, o - 2, '#3a4043'));
  for (const { a } of stop.stalls) add(box(1.7, 0.13, 0.2, a, slope(a) + 0.06, LOT.to - 0.55, '#cfcbc0'));
}

/** Parts in the stop's own axes: x along, z out, y up from the ground in the middle. */
function furniture(stop) {
  const { kind, wide } = stop;
  const look = LOOK[kind];
  const parts = [];
  const add = (...g) => parts.push(...g);
  const [near, far] = [SHOP.from, SHOP.to];
  const deep = far - near;
  const mid = (near + far) / 2;
  const tall = kind === 'gas' ? 4.6 : 4;
  const slope = (a) => stop.level(a) - stop.level(0);
  if (kind === 'overlook') { overlook(stop, add, slope); return { parts, tall }; }
  const low = Math.min(slope(-wide / 2), slope(wide / 2), 0) - 0.6;
  const floor = stop.floor - stop.level(0);
  const up = (...g) => add(...g.map((o) => o.translate(0, floor - 0.1, 0))); // whatever stands on the building's floor
  up(box(wide, tall, deep - 0.55, 0, tall / 2 + 0.1, mid + 0.27, look.wall));
  add(box(wide + 0.6, floor - low, deep + 4.2, 0, (low + floor) / 2, mid - 1, '#b9b2a4')); // on a slab that is also the sidewalk
  if (kind === 'gas') {
    up(box(wide + 0.3, 0.5, deep + 0.3, 0, tall + 0.2, mid, look.trim), box(wide + 0.36, 0.22, deep + 0.36, 0, tall + 0.1, mid, BRAND[stop.id]));
    const [a0, a1, o0, o1] = PUMPS.canopy;
    const [ca, co] = [(a0 + a1) / 2, (o0 + o1) / 2];
    const top = canopyTop(stop);
    add(box(a1 - a0, 0.85, o1 - o0, ca, top + 0.42, co, '#f6f4ec'), box(a1 - a0 + 0.06, 0.34, o1 - o0 + 0.06, ca, top + 0.36, co, BRAND[stop.id]));
    for (const a of PUMPS.posts) add(box(0.36, top + 1.2 - slope(a), 0.36, a, (top + slope(a)) / 2 - 0.2, PUMPS.o, '#e9e6dc'), box(0.4, 1, 0.4, a, slope(a) + 0.5, PUMPS.o, BRAND[stop.id]));
    for (const a of PUMPS.a) {
      const y = slope(a);
      add(box(4.2, 0.5, 1.1, a, y - 0.08, PUMPS.o, '#c9c5b9'));
      for (const k of [-0.95, 0.95]) {
        const at = a + k;
        add(box(0.82, 1.5, 0.52, at, y + 0.92, PUMPS.o, '#eceae2'), box(0.86, 0.4, 0.56, at, y + 1.78, PUMPS.o, BRAND[stop.id]), box(0.86, 0.22, 0.56, at, y + 0.28, PUMPS.o, '#3a3f42'));
        for (const s of [-1, 1]) add(box(0.5, 0.3, 0.02, at, y + 1.35, PUMPS.o + s * 0.27, '#22303a'), box(0.09, 0.42, 0.09, at + 0.32, y + 0.95, PUMPS.o + s * 0.32, '#1c1f21'));
      }
      for (const k of [-1.95, 1.95]) add(paint(new THREE.CylinderGeometry(0.09, 0.09, 1.2, 10).translate(a + k, y + 0.5, PUMPS.o), YELLOW));
    }
    up(box(1.5, 1.6, 0.8, wide / 2 - 1.6, 0.9, near - 0.55, '#dfe8ec'), box(1.52, 0.42, 0.82, wide / 2 - 1.6, 1.5, near - 0.55, '#2a6fb0')); // ice
  } else {
    // A hipped roof that reaches out over a porch on posts
    const [w, d, porch] = [wide / 2 + 0.9, deep / 2 + 1.9, 3];
    const y = tall + 0.05;
    const g = geometry([-w, y, mid - d - 1, w, y, mid - d - 1, w, y, mid + d - 1, -w, y, mid + d - 1, -w + d, y + 3.1, mid - 1, w - d, y + 3.1, mid - 1],
      [0, 5, 1, 0, 4, 5, 1, 5, 2, 2, 5, 4, 2, 4, 3, 3, 4, 0]).toNonIndexed();
    g.computeVertexNormals();
    g.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array(g.attributes.position.count * 2), 2));
    up(paint(g, look.roof), box(w * 2, 0.24, d * 2, 0, y - 0.1, mid - 1, look.trim), box(10.2, 1.4, 0.12, 0, 4.75, 24.1, look.cloth));
    for (const a of [-1, -0.62, -0.24, 0.24, 0.62, 1]) up(box(0.24, y, 0.24, a * (wide / 2 - 0.2), y / 2, near - porch + 0.9, look.trim));
    if (kind === 'welcome') for (const a of [-7.2, -5.6, 5.6, 7.2]) up(box(0.62, 0.08, 0.6, a, 0.55, near - 0.9, '#f4f1e8'), box(0.62, 0.75, 0.08, a, 0.95, near - 0.62, '#f4f1e8'), box(0.07, 0.08, 1, a - 0.3, 0.16, near - 0.9, '#f4f1e8'), box(0.07, 0.08, 1, a + 0.3, 0.16, near - 0.9, '#f4f1e8'), box(0.6, 0.42, 0.07, a, 0.34, near - 1.16, '#f4f1e8')); // rocking chairs
    else for (const [a, c] of [[-8.6, '#b02a2a'], [-7.5, '#1f5f9a']]) up(box(0.95, 1.85, 0.75, a, 1.05, near - 0.45, c), box(0.55, 1.1, 0.02, a - 0.12, 1.3, near - 0.84, '#dcecf2')); // vending machines
    for (const [a, o] of [[-stop.half + 8, 30.5], [stop.half - 8, 30.5], [stop.half - 8, 36]]) { // picnic tables
      const y0 = slope(a);
      add(box(1.9, 0.07, 0.8, a, y0 + 0.76, o, '#9a7550'), box(0.12, 0.8, 0.7, a - 0.65, y0 + 0.36, o, '#7d5e40'), box(0.12, 0.8, 0.7, a + 0.65, y0 + 0.36, o, '#7d5e40'));
      for (const s of [-1, 1]) add(box(1.9, 0.06, 0.28, a, y0 + 0.45, o + s * 0.72, '#9a7550'), box(1.2, 0.08, 0.1, a, y0 + 0.38, o + s * 0.4, '#7d5e40'));
    }
    if (kind === 'welcome') { // two flags
      for (const [a, colors] of [[-13.6, ['#b5232d', '#f4f1e8', '#28407a']], [-15.4, [PLATE[stop.id][1], '#f4f1e8', PLATE[stop.id][1]]]]) {
        const y0 = slope(a);
        add(paint(new THREE.CylinderGeometry(0.05, 0.08, 9, 8).translate(a, y0 + 4.2, 26.2), '#cfd4d6'));
        colors.forEach((c, i) => add(box(1.7, 0.36, 0.03, a + 0.9, y0 + 8.3 - i * 0.36, 26.2, c)));
      }
    }
  }
  for (const { a, o } of stop.lamps) {
    const y = slope(a);
    add(paint(new THREE.CylinderGeometry(0.08, 0.13, 7.2, 8).translate(a, y + 3.4, o), '#5d6468'), box(0.12, 0.1, 2.2, a, y + 6.95, o - 1, '#5d6468'), box(0.42, 0.12, 0.8, a, y + 6.88, o - 2, '#3a4043'));
  }
  // Bumps at the head of the stalls
  for (const { a } of stop.stalls) add(box(1.7, 0.13, 0.2, a, slope(a) + 0.06, LOT.to - 0.55, '#cfcbc0'));
  return { parts, tall };
}

/** One picture of all the big signs by the road: 4 by 3 tiles. */
function boards(stops) {
  return canvasTexture(1024, 768, (ctx) => {
    stops.forEach((stop, i) => {
      ctx.save();
      ctx.translate((i % 4) * 256, Math.floor(i / 4) * 256);
      if (stop.kind === 'gas') {
        plate(ctx, 256, 256, BRAND[stop.id], '#fff', 0.05);
        ctx.fillStyle = '#fff';
        signText(ctx, stop.name.replace(/ Fuel$/, '').toUpperCase(), 128, 52, 46, 220);
        signText(ctx, 'FUEL', 128, 104, 52, 200);
        ctx.fillStyle = '#14181a'; ctx.fillRect(22, 140, 212, 92);
        ctx.fillStyle = '#ffd34d'; signText(ctx, PRICES[stop.id], 112, 190, 76, 160);
        signText(ctx, '9', 212, 166, 34, 30);
      } else {
        const [name, fill] = PLATE[stop.id];
        plate(ctx, 256, 256, fill, '#fff', 0.05);
        ctx.fillStyle = '#fff';
        signText(ctx, name, 128, 76, 48, 222);
        ctx.fillRect(40, 112, 176, 4);
        if (stop.kind === 'overlook') { signText(ctx, 'OVERLOOK', 128, 154, 44, 210); signText(ctx, 'SCENIC VIEW', 128, 206, 30, 210); }
        else if (stop.kind === 'rest') { signText(ctx, 'RESTROOMS', 128, 152, 34, 210); signText(ctx, 'PICNIC TABLES', 128, 202, 30, 210); }
        else { signText(ctx, 'WELCOME', 128, 154, 44, 210); signText(ctx, 'CENTER', 128, 206, 44, 210); }
      }
      ctx.restore();
    });
  });
}

const advance = (what, where, fill = BLUE) => ({
  w: 2, h: 1.5, y: 2.6, posts: 2,
  draw(ctx, w, h) { plate(ctx, w, h, fill, '#fff'); ctx.fillStyle = '#fff'; [...what, where].forEach((t, i, all) => signText(ctx, t, w / 2, (h * (i + 0.72)) / (all.length + 0.44), h * 0.25, w * 0.86)); },
});
const KIND_WORDS = { welcome: ['WELCOME', 'CENTER'], gas: ['GAS · FOOD'], rest: ['REST AREA'], overlook: ['SCENIC', 'OVERLOOK'] };
const TURN_BACK = { w: 2, h: 1.2, y: 2.5, posts: 2, draw(ctx, w, h) { plate(ctx, w, h, '#ffc20e', '#111'); ctx.fillStyle = '#111'; ['ROAD CLOSED', 'TURN AROUND', 'AT THE GAP'].forEach((t, i) => signText(ctx, t, w / 2, (h * (i + 0.75)) / 3.5, h * 0.23, w * 0.86)); } };

/** One of each sign, however many stand along the roads. */
const made = new Map();
function advanceFor(kind, right) {
  const key = `${kind}${right}`;
  if (!made.has(key)) made.set(key, advance(KIND_WORDS[kind], right ? 'NEXT RIGHT' : 'ON THE LEFT', kind === 'overlook' ? '#6b4527' : BLUE));
  return made.get(key);
}

/** All of them. Returns { sort(position), glow(glows, eye) }. */
export function buildStops(scene, net, solids) {
  const { stops } = net;
  const kit = signKit(scene, net, solids);
  const [asphalt, stripes] = [[], []];
  const board = new Batch();
  const soffits = new Batch();
  const fronts = new Storefronts(stops.map(({ kind, id, name }) => ({
    name: kind === 'gas' ? 'FOOD MART' : kind === 'rest' ? 'REST AREA' : name.replace(' Center', '').replace(/(.*) Welcome/, 'WELCOME CENTER').toUpperCase(),
    cloth: kind === 'gas' ? BRAND[id] : LOOK[kind].cloth, wide: kind === 'gas' ? 9 : 10,
  })));
  const wood = lambert('#ffffff', { vertexColors: true });
  const rnd = random(28);
  const parked = [];
  const pools = [];
  const lamps = [];
  const seen = [];
  const oaks = [];

  stops.forEach((stop, i) => {
    asphalt.push(...pavement(stop));
    stripes.push(...lines(stop));
    const yaw = Math.atan2(-stop.az, stop.ax); // turns x onto a, and z onto o
    const { parts, tall } = furniture(stop);
    const mesh = new THREE.Mesh(mergeGeometries(parts.map((g) => (g.index ? g.toNonIndexed() : g))), wood);
    const middle = stop.at(0, 0);
    mesh.position.set(middle.x, stop.level(0), middle.z);
    mesh.rotation.y = yaw;
    mesh.castShadow = mesh.receiveShadow = true;
    scene.add(mesh);
    seen.push({ mesh, x: middle.x, z: middle.z });

    if (stop.kind !== 'overlook') {
    // The front looks at the road: its left end is at the far a.
    const [p, q] = [stop.at(stop.wide / 2, SHOP.from), stop.at(-stop.wide / 2, SHOP.from)];
    fronts.add(i, [p.x, p.z], [q.x, q.z], [-stop.ox, -stop.oz], stop.floor, { tint: LOOK[stop.kind].wall, tall, ...(stop.kind === 'gas' ? { cover: 'plain' } : { cover: null, sign: null }) });
    if (stop.kind !== 'gas') { // the sign stands on the edge of the porch roof
      const edge = (a, y) => { const c = stop.at(a, 24.02); return [c.x, stop.floor + y, c.z]; };
      fronts.signs.face([edge(5, 4.15), edge(-5, 4.15), edge(-5, 5.36), edge(5, 5.36)], [-stop.ox, 0, -stop.oz], fronts.uv(i, 'sign'));
    } else {
      const [a0, a1, o0, o1] = PUMPS.canopy;
      const y = stop.level(0) + canopyTop(stop) - 0.05;
      const under = (a, o, h = 0) => { const c = stop.at(a, o); return [c.x, y - h, c.z]; };
      const panel = (b0, b1, p0, p1, h, tint) => soffits.face([under(b0, p0, h), under(b1, p0, h), under(b1, p1, h), under(b0, p1, h)], [0, -1, 0], undefined, tint);
      panel(a0 + 0.2, a1 - 0.2, o0 + 0.2, o1 - 0.2, 0, '#a9a79f');
      for (const a of [-6.4, -2.2, 2.2, 6.4]) for (const o of [9, 14]) panel(a - 0.7, a + 0.7, o - 0.35, o + 0.35, 0.02, '#ffffff');
    }
    }

    // The big sign stands between the way in and the lot, square to the road
    const s = { a: -stop.half + stop.gate + 4, o: 2.9 };
    const ground = stop.level(s.a);
    for (const side of [-1, 1]) {
      const at = (o, y) => { const c = stop.at(s.a + side * 0.13, o); return [c.x, ground + y, c.z]; };
      const [l, r] = side < 0 ? [s.o - 1.35, s.o + 1.35] : [s.o + 1.35, s.o - 1.35];
      const [cx, cy] = [i % 4, Math.floor(i / 4)];
      board.face([at(l, 3), at(r, 3), at(r, 5.7), at(l, 5.7)], [stop.ax * side, 0, stop.az * side], [cx / 4, 1 - (cy + 1) / 3, (cx + 1) / 4, 1 - cy / 3]);
    }
    const frame = mergeGeometries([box(0.24, 2.8, 2.8, s.a, 4.35, s.o, '#4a5054'), ...[-0.8, 0.8].map((k) => box(0.16, 3.4, 0.16, s.a, 1.5, s.o + k, '#5d6468'))]);
    const posts = new THREE.Mesh(frame, wood);
    posts.position.set(middle.x, ground, middle.z);
    posts.rotation.y = yaw;
    posts.castShadow = true;
    scene.add(posts);
    seen.push({ mesh: posts, x: middle.x, z: middle.z });

    for (const t of stop.things) solids.push({ ...stop.at(t.a, t.o), hx: t.ha, hz: t.ho, yaw, height: t.height, base: stop.level(t.a), what: t.what });

    for (const l of stop.lamps) {
      const { x, z } = stop.at(l.a, l.o - 2);
      lamps.push({ x, y: stop.level(l.a) + 6.8, z, size: 1.9 });
      pools.push({ x, y: stop.level(l.a) + 0.06, z, r: 12 });
    }
    if (stop.kind === 'gas') {
      for (const a of PUMPS.a) for (const k of [-2.6, 2.6]) { const { x, z } = stop.at(a, PUMPS.o + k); lamps.push({ x, y: stop.level(0) + canopyTop(stop) - 0.35, z, size: 1 }); }
      const { x, z } = stop.at(0, PUMPS.o);
      pools.push({ x, y: stop.level(0) + 0.07, z, r: 15 });
    } else if (stop.kind !== 'overlook') {
      const { x, z } = stop.at(0, SHOP.from - 2);
      pools.push({ x, y: stop.level(0) + 0.12, z, r: 10 });
      for (const [a, o] of [[-stop.half + 3, 34], [stop.half - 3, 33], [stop.half - 14, 39], [-stop.half + 13, 40]]) oaks.push({ ...stop.at(a, o), y: stop.level(a) - 0.1, scale: 0.8 + rnd() * 0.3, turn: rnd() * 6 });
    }

    // Somebody else has stopped too, but never next to the middle of the lot
    const kinds = ['toyota-camry', 'ford-f150', 'toyota-rav4', 'honda-accord'];
    stop.stalls.forEach(({ a, o }, k) => {
      if (![1, 2, 4, 9, 10].includes(k) || rnd() < 0.42) return;
      const { x, z } = stop.at(a, o - 0.3);
      parked.push({ x, y: stop.level(a), z, kind: kinds[Math.floor(rnd() * kinds.length)], yaw: Math.atan2(-stop.oz, stop.ox), color: PAINTS[Math.floor(rnd() * PAINTS.length)] });
    });

    // Blue signs on the way: for the near lanes, and for the others where they can turn across
    for (const dir of [stop.side, -stop.side]) {
      if (!stop.serves(dir)) continue;
      const s0 = stop.entry(dir) - dir * (stop.road.type === 'interstate' ? 220 : 150);
      if (s0 < 25 || s0 > stop.road.length - 25) continue;
      kit.add([advanceFor(stop.kind, dir === stop.side)], kit.beside(stop.road, s0, dir, 2.2));
    }
  });
  kit.add([TURN_BACK], kit.beside(net.road[CROSSOVER.road], CROSSOVER.to + 190, -1, 2.2));
  kit.finish();

  // Across the interstate's median
  const { road: id, from, to } = CROSSOVER;
  const gap = [];
  const position = [];
  for (const s of [from + 2, to - 2]) for (const lat of [-3.2, 3.2]) { const p = net.sample(net.road[id], s); position.push(p.x - p.dz * lat, p.h + 0.02, p.z + p.dx * lat); }
  const across = geometry(position, [0, 1, 2, 1, 3, 2], { uv: [[0, 0, 1, 0, 0, 4, 1, 4], 2] });
  if (across.attributes.normal.getY(0) < 0) { across.index.array.reverse(); across.computeVertexNormals(); }
  gap.push(across);

  const upward = (g) => { if (g.attributes.normal.getY(0) < 0) { g.index.array.reverse(); g.computeVertexNormals(); } return g; };
  const lay = (list, material) => { const mesh = new THREE.Mesh(mergeGeometries(list.map(upward)), material); mesh.receiveShadow = true; scene.add(mesh); };
  lay([...asphalt, ...gap], roadway({ color: '#77746f' }));
  lay(stripes, roadway({ color: WHITE, ...DECAL }));
  const under = soffits.mesh(lambert('#ffffff', { vertexColors: true, emissive: '#ffffff', emissiveIntensity: 0.25, side: THREE.DoubleSide }));
  under.castShadow = false;
  litAtNight(under, () => new THREE.MeshBasicMaterial({ color: '#fff1d2', vertexColors: true, side: THREE.DoubleSide }));
  scene.add(under);
  fronts.finish(scene);
  const map = boards(stops);
  const face = board.mesh(reflective(lambert('#ffffff', { map, emissive: '#ffffff', emissiveMap: map, emissiveIntensity: 0.12 })));
  litAtNight(face, () => glowing(lambert('#ffffff', { map, emissive: '#ffffff', emissiveMap: map, emissiveIntensity: 0.75 })));
  scene.add(face);

  const trees = new THREE.InstancedMesh(TREES.oak(), foliage(), oaks.length);
  trees.frustumCulled = false;
  const matrices = oaks.map(({ x, y, z, scale, turn }) => {
    solids.push({ x, z, hx: 0.4 * scale, hz: 0.4 * scale, what: 'a tree' });
    return new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), turn), new THREE.Vector3(scale, scale, scale));
  });
  trees.castShadow = true;
  scene.add(trees);
  let last = null;
  const plant = ({ x, z }) => {
    if (last && Math.hypot(x - last.x, z - last.z) < 20) return;
    last = { x, z };
    const close = matrices.filter((_, i) => Math.hypot(oaks[i].x - x, oaks[i].z - z) < GROVE);
    close.forEach((matrix, i) => trees.setMatrixAt(i, matrix));
    trees.count = close.length;
    trees.visible = close.length > 0;
    trees.instanceMatrix.needsUpdate = true;
  };

  lightPools(scene, pools, '#ffe6bd', 0.2);
  const sortParked = buildParked(scene, parked);
  for (const { x, z, yaw, kind } of parked) { const v = vehicleOf(kind); solids.push({ x, z, hx: v.length / 2, hz: v.width / 2, yaw, height: 1.4, what: 'a parked car' }); }

  return {
    sort(position) {
      sortParked(position);
      for (const { mesh, x, z } of seen) mesh.visible = Math.hypot(x - position.x, z - position.z) < SEEN;
      plant(position);
    },
    glow(glows, eye) {
      for (const { x, y, z, size } of lamps) if (Math.hypot(x - eye.x, z - eye.z) < SEEN) glows.add(x, y, z, LAMP, size, 0.8);
    },
  };
}
