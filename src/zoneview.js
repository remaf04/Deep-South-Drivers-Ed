// Draws the parcels of zones.js: lots and their paint, strip malls, Main Street, and the clutter that makes them look lived in.
// Whatever there is many of is one InstancedMesh for all parcels, of which only what is near is drawn.
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { within } from './batching.js';
import { buildParked } from './parked.js';
import { PAINTS, vehicleOf } from './garage.js';
import { grove } from './impostors.js';
import { glowing, lightPools, litAtNight, reflective } from './nightview.js';
import { Batch, SHOP_H, Storefronts } from './storefronts.js';
import { brickwork, concrete } from './streetkit.js';
import { canvasTexture, DECAL, lambert, random, roadway } from './surfaces.js';
import { paint } from './vehicles.js';
import { geometry, plate, signText, WHITE } from './world.js';
import { GATE, LOT, MAIN_SHOPS, STREET, STRIP_SHOPS } from './zones.js';

const SEEN = 480; // m
const LIT = 340; // m from which a lamp glows
const KINDS = ['toyota-camry', 'ford-f150', 'toyota-rav4', 'honda-accord', 'honda-civic', 'toyota-corolla'];
const WALLS = ['#d9c4a0', '#c9a27e', '#e3d8c0', '#b98a6c', '#d2b899', '#c7b9a2'];
const CLOTH = ['#8f2f2a', '#2f5f4a', '#2f4f7a', '#b0762a', '#6d3a55', '#35666a', '#7a4a2a', '#4a5560', '#9a3f5a'];

const box = (la, h, lo, a, y, o, color) => paint(new THREE.BoxGeometry(la, h, lo).translate(a, y, o), color);
const pole = (r0, r1, h, a, y, o, color, sides = 8) => paint(new THREE.CylinderGeometry(r0, r1, h, sides).translate(a, y, o), color);
const merge = (parts) => mergeGeometries(parts.map((g) => (g.index ? g.toNonIndexed() : g)));

/** Shapes there are many of; x points along the parcel, z away from the road, y up from the ground. */
const SHAPES = {
  stop: () => merge([box(1.8, 0.13, 0.18, 0, 0.065, 0, '#cfcbc0'), ...[-0.55, 0.55].map((a) => box(0.16, 0.135, 0.185, a, 0.065, 0, '#e0b63c'))]),
  lotLamp: () => merge([box(0.62, 0.8, 0.62, 0, 0.3, 0, '#bdb8ab'), pole(0.07, 0.1, 7.2, 0, 4.2, 0, '#4a4f52'), box(0.1, 0.1, 1.7, 0, 7.7, 0.8, '#4a4f52'), box(0.36, 0.12, 0.72, 0, 7.68, 1.7, '#33383b')]),
  roadLamp: () => merge([pole(0.08, 0.13, 8.6, 0, 4.1, 0, '#8d9599'), pole(0.05, 0.05, 2.6, 0, 0, 0, '#8d9599', 6).rotateX(Math.PI / 2 + 0.12).translate(0, 8.4, -1.25), box(0.26, 0.13, 0.7, 0, 8.56, -2.6, '#5d6468')]),
  oldLamp: () => merge([pole(0.16, 0.22, 0.6, 0, 0.3, 0, '#1f2a26', 10), pole(0.055, 0.085, 3.5, 0, 2.1, 0, '#1f2a26'), pole(0.2, 0.08, 0.2, 0, 3.92, 0, '#1f2a26', 10), pole(0.05, 0.24, 0.24, 0, 4.62, 0, '#1f2a26', 10), box(0.9, 0.05, 0.05, 0, 3.35, 0, '#1f2a26'), box(0.36, 0.7, 0.03, 0.27, 2.95, 0, '#7a2f2a')]),
  globe: () => new THREE.CylinderGeometry(0.21, 0.15, 0.52, 10).translate(0, 4.26, 0),
  dumpster: () => merge([box(1.9, 1.1, 1.3, 0, 0.68, 0, '#2f5b43'), box(1.96, 0.08, 1.36, 0, 1.27, 0, '#22282a'), box(1.98, 0.1, 1.38, 0, 0.95, 0, '#274c38'), ...[-0.7, 0.7].map((a) => box(0.14, 0.18, 1.1, a, 0.08, 0, '#22282a'))]),
  machine: () => merge([box(1.7, 1, 1.3, 0, 0.62, 0, '#b9bcb9'), box(1.72, 0.5, 1.32, 0, 0.55, 0, '#8d9292'), box(1.9, 0.14, 1.5, 0, 0.07, 0, '#6d7070'), pole(0.42, 0.42, 0.1, 0.3, 1.16, 0, '#4d5254', 12), box(0.5, 0.4, 1.7, -0.75, 0.3, 1.2, '#a7abaa')]),
  bench: () => merge([...[-0.12, 0.06, 0.24].map((o) => box(1.7, 0.05, 0.14, 0, 0.46, o - 0.06, '#7a5236')), ...[0.62, 0.8].map((y) => box(1.7, 0.13, 0.04, 0, y, 0.27, '#7a5236')), ...[-0.7, 0.7].flatMap((a) => [box(0.06, 0.46, 0.4, a, 0.23, 0, '#1f2a26'), box(0.06, 0.5, 0.05, a, 0.66, 0.29, '#1f2a26')])]),
  planter: () => merge([box(1.7, 0.5, 0.7, 0, 0.25, 0, '#a89f90'), box(1.5, 0.06, 0.5, 0, 0.5, 0, '#4a382a'), ...[-0.55, -0.18, 0.2, 0.58].map((a, k) => paint(new THREE.IcosahedronGeometry(0.31, 0).translate(a, 0.65, (k % 2) * 0.12 - 0.06), k % 2 ? '#5d8a45' : '#4c7a3c')), ...[-0.6, -0.3, 0.05, 0.4, 0.68].map((a, k) => paint(new THREE.IcosahedronGeometry(0.1, 0).translate(a, 0.92, (k % 2) * 0.2 - 0.1), ['#d9637f', '#f0e6ee', '#e6b13d'][k % 3]))]),
  bin: () => merge([pole(0.26, 0.22, 0.85, 0, 0.43, 0, '#24332d', 10), pole(0.28, 0.28, 0.08, 0, 0.88, 0, '#1a2420', 10)]),
};
/** m from which each is drawn. */
const REACH = { stop: 120, lotLamp: 420, roadLamp: 460, oldLamp: 340, globe: 340, dumpster: 200, machine: 260, bench: 150, planter: 170, bin: 130 };

/** Ground of a parcel between two edges along o: rows of [[o0, a0, a1], [o1, b0, b1]]. y(a, o): its height; scale: m per tile of its picture. */
function sheet(pad, rows, lift, { y = (a, o) => pad.level(a, o), scale = 8 } = {}) {
  return rows.flatMap(([[o0, a0, a1], [o1, b0, b1]]) => {
    const n = Math.max(1, Math.ceil(Math.max(a1 - a0, b1 - b0) / 4));
    const bent = o0 < LOT.from + 1.5 && pad.kind === 'strip' && o1 - o0 > 2; // where the lot comes up to the road
    const steps = bent ? 6 : 1;
    const [position, uv, index] = [[], [], []];
    for (let i = 0; i <= n; i++) for (let k = 0; k <= steps; k++) {
      const t = k / steps;
      const [from, to, o] = [a0 + (b0 - a0) * t, a1 + (b1 - a1) * t, o0 + (o1 - o0) * t];
      const a = from + ((to - from) * i) / n;
      const { x, z } = pad.at(a, o);
      position.push(x, y(a, o) + lift, z);
      uv.push(a / scale, o / scale);
      if (i && k) { const c = i * (steps + 1) + k; const b = c - steps - 1; index.push(b - 1, c - 1, b, c - 1, c, b); }
    }
    return geometry(position, index, { uv: [uv, 2] });
  });
}

/** An upright face, rise m high, along a (o0 === o1) or along o, such as the front of a curb. */
function riser(pad, a0, o0, a1, o1, rise, scale = 1.6) {
  const n = Math.max(1, Math.ceil(Math.hypot(a1 - a0, o1 - o0) / 4));
  const [position, uv, index] = [[], [], []];
  for (let i = 0; i <= n; i++) {
    const [a, o] = [a0 + ((a1 - a0) * i) / n, o0 + ((o1 - o0) * i) / n];
    const { x, z } = pad.at(a, o);
    const y = pad.level(a, pad.kind === 'row' ? 9 : o);
    position.push(x, y - 0.35 + (pad.kind === 'row' ? 0 : 0.012), z, x, y + rise, z);
    uv.push((a + o) / scale, 0, (a + o) / scale, 0.2);
    if (i) index.push(i * 2 - 2, i * 2, i * 2 - 1, i * 2, i * 2 + 1, i * 2 - 1);
  }
  return geometry(position, index, { uv: [uv, 2] });
}

const WALK = 0.15; // m that the walk along the shops of a strip mall is raised

function strip(p, lay) {
  const { half: H, right, wing, bar } = p;
  const low = wing ? H - 15 : right; // where the walk ends
  for (const g of p.gates) {
    const [near, far] = [GATE.wide / 2 + GATE.flare, GATE.wide / 2];
    lay.apron(sheet(p, [[[-0.35, g - near, g + near], [1.7, g - far - 1.2, g + far + 1.2]]], 0.02, { scale: 1.6 }));
    lay.asphalt(sheet(p, [[[1.7, g - far - 1.2, g + far + 1.2], [LOT.from, g - far, g + far]]], 0.014));
  }
  lay.asphalt(sheet(p, [
    [[LOT.from, -H + 1, right], [LOT.walk, -H + 1, right]],
    [[LOT.walk, -H + 1, bar[0]], [LOT.end, -H + 1, bar[0]]],
    [[LOT.end, -H + 1, H - 2], [LOT.alley, -H + 1, H - 2]],
  ], 0.014));
  // The walk along the shops, and along the short arm
  const walks = [[bar[0], low, LOT.walk, LOT.shops], ...(wing ? [[right, low, LOT.front + 1.5, LOT.walk]] : [])];
  for (const [a0, a1, o0, o1] of walks) lay.walk(sheet(p, [[[o0, a0, a1], [o1, a0, a1]]], WALK, { scale: 1.6 }));
  lay.walk([riser(p, bar[0], LOT.walk, wing ? right : low, LOT.walk, WALK), riser(p, bar[0], LOT.walk, bar[0], LOT.shops, WALK)]);
  if (wing) lay.walk([riser(p, right, LOT.front + 1.5, right, LOT.walk, WALK), riser(p, right, LOT.front + 1.5, low, LOT.front + 1.5, WALK)]);
  // Curbs round the green verge
  const [g0, g1] = p.gates.map((g, i) => g + (i ? -1 : 1) * GATE.wide / 2);
  lay.walk([...sheet(p, [[[LOT.from - 0.16, g0, g1], [LOT.from, g0, g1]]], 0.13, { scale: 1.6 }), riser(p, g0, LOT.from, g1, LOT.from, 0.13)]);
  // Paint
  const line = (a0, a1, o0, o1) => lay.stripes(sheet(p, [[[o0, a0, a1], [o1, a0, a1]]], 0.026));
  for (const nose of [1, -1]) {
    const row = p.stalls.filter((o) => o.nose === nose);
    const [o0, o1] = nose > 0 ? [LOT.back, LOT.walk - 0.1] : [LOT.from + 0.1, LOT.front];
    row.forEach(({ a }, i) => { if (!i) line(a - 1.43, a - 1.32, o0, o1); line(a + 1.32, a + 1.43, o0, o1); });
  }
  const arrow = (a, o, dir) => { // along a, on the way through
    line(a - 1.3, a + 1.3, o - 0.09, o + 0.09);
    const tip = a + dir * 2.2;
    const back = a + dir * 1.2;
    lay.stripes(sheet(p, [[[o - 0.5, back - 0.02, back + 0.02], [o, Math.min(back, tip), Math.max(back, tip)]], [[o, Math.min(back, tip), Math.max(back, tip)], [o + 0.5, back - 0.02, back + 0.02]]], 0.026));
  };
  arrow(-H * 0.35, 13.3, -1);
  arrow(H * 0.1, 16.7, 1);
  for (const g of p.gates) { line(g - 0.06, g + 0.06, 1.9, 5.8); line(g + 0.5, g + 3.4, 1.9, 2.3); }
}

/** The buildings of a strip mall, in the parcel's own axes: x along, z out, y up from the lot's middle. */
function mall(p, i, fronts, machines) {
  const parts = [];
  const y0 = p.level(0);
  for (const [k, u] of p.units.entries()) {
    const [ca, co, wide, deep] = [(u.a0 + u.a1) / 2, (u.o0 + u.o1) / 2, u.a1 - u.a0, u.o1 - u.o0];
    const [floor, tone] = [u.floor - y0, WALLS[(k * 2 + i) % WALLS.length]];
    const inset = 0.45; // the glass lies behind the front
    const body = u.faces === 'o' ? box(wide, u.tall, deep - inset, ca, floor + u.tall / 2, co + inset / 2, tone) : box(wide - inset, u.tall, deep, ca + inset / 2, floor + u.tall / 2, co, tone);
    if (u.faces === 'a') parts.push(box(0.06, 1.05, deep, u.a1 + 0.01, floor + 0.52, co, '#8d6a50'), box(0.08, 0.35, deep, u.a1 + 0.01, floor + u.tall - 1, co, '#8c4a34')); // the wall that drivers see first
    parts.push(body, box(wide, 1.3, deep, ca, floor - 0.66, co, '#a9a295')); // on its footing
    // A parapet all round, higher over the front
    const cap = '#ece3d0';
    const [f0, f1] = [u.tall, u.tall + 0.9];
    parts.push(u.faces === 'o' ? box(wide, 0.9, 0.35, ca, floor + (f0 + f1) / 2, u.o0 + 0.17, tone) : box(0.35, 0.9, deep, u.a0 + 0.17, floor + (f0 + f1) / 2, co, tone));
    parts.push(u.faces === 'o' ? box(wide + 0.12, 0.16, 0.55, ca, floor + f1, u.o0 + 0.17, cap) : box(0.55, 0.16, deep + 0.12, u.a0 + 0.17, floor + f1, co, cap));
    parts.push(box(wide, 0.35, 0.25, ca, floor + f0 + 0.1, u.o1 - 0.12, tone), box(wide, 0.95, 0.05, ca, floor + 0.47, u.o1 + 0.01, '#8d6a50'), box(wide - 0.3, 0.06, deep - 0.5, ca, floor + f0 + 0.02, co, '#77736c'));
    // A door and a lamp at the back
    parts.push(box(1.1, 2.2, 0.06, ca - 1.5, floor + 1.1, u.o1 + 0.02, '#5d6468'), box(0.3, 0.2, 0.25, ca - 1.5, floor + 2.6, u.o1 + 0.1, '#3a4043'));
    machines.push([p, ca + 1.2, co + 1.5, u.floor + u.tall + 0.05], ...(k % 2 ? [] : [[p, ca - 2.4, co - 1, u.floor + u.tall + 0.05]]));
    const [from, to, n] = u.faces === 'o' ? [p.at(u.a1, u.o0), p.at(u.a0, u.o0), [-p.ox, -p.oz]] : [p.at(u.a0, u.o0), p.at(u.a0, u.o1), [-p.ax, -p.az]];
    fronts.add(STRIP_SHOPS.indexOf(u.shop), [from.x, from.z], [to.x, to.z], n, u.floor, { tint: tone, tall: u.tall, cover: ['striped', 'plain', 'canopy'][(k + i) % 3] });
  }
  // The tall sign by the road
  const { a, o } = p.pylon;
  const ground = p.level(a, o) - y0;
  parts.push(...[-1.15, 1.15].map((k) => box(0.26, 7.4, 0.26, a, ground + 3.2, o + k, '#6d5a4a')), box(0.34, 4.1, 2.9, a, ground + 4.9, o, '#4a4038'), box(0.42, 0.2, 3.1, a, ground + 7, o, '#8c4a34'), box(0.9, 0.6, 3, a, ground + 0.15, o, '#a89f90'));
  return parts;
}

/** One picture of the tall signs: name on top, the shops below. */
const boards = (malls) => canvasTexture(1536, 1152, (ctx) => malls.forEach((p, i) => { // 4 by 3 of them
  ctx.save();
  ctx.translate((i % 4) * 384, Math.floor(i / 4) * 384);
  ctx.scale(0.75, 0.75);
  plate(ctx, 512, 512, '#f1ead8', '#8c4a34', 0.02);
  ctx.fillStyle = '#8c4a34';
  ctx.fillRect(14, 14, 484, 130);
  ctx.fillStyle = '#fff';
  signText(ctx, p.name, 256, 82, 74, 450);
  p.shops.forEach((shop, k) => {
    const y = 152 + (k * 348) / p.shops.length;
    ctx.fillStyle = CLOTH[(k * 2 + i) % CLOTH.length];
    ctx.fillRect(22, y + 4, 468, 348 / p.shops.length - 8);
    ctx.fillStyle = '#fff';
    signText(ctx, shop, 256, y + 174 / p.shops.length + 3, 52, 430);
  });
  ctx.restore();
}));

function row(p, lay) {
  const { half: H } = p;
  const inner = STREET.park - 0.02;
  lay.asphalt(sheet(p, [[[-0.35, -H - 3, H + 3], [inner, -H, H]]], 0.014, { y: (a) => p.beside(a) }));
  lay.walk(sheet(p, [[[STREET.park, -H, H], [STREET.front, -H, H]]], 0.01, { scale: 1.6, y: (a) => p.level(a, 9) }));
  lay.walk([riser(p, -H, STREET.park, H, STREET.park, 0.01), riser(p, H, STREET.park, H, STREET.front, 0.01), riser(p, -H, STREET.front, -H, STREET.park, 0.01)]);
  for (const [a0, a1] of p.alleys) lay.asphalt(sheet(p, [[[STREET.front, a0, a1], [STREET.front + STREET.deep + 3, a0, a1]]], 0.016, { y: (a) => p.level(a, 9) }));
  const flat = { y: (a) => p.beside(a) };
  const line = (a0, a1, o0, o1) => lay.stripes(sheet(p, [[[o0, a0, a1], [o1, a0, a1]]], 0.026, flat));
  for (const { a } of p.stalls) for (const k of [-1, 1]) line(a + (k * STREET.bay) / 2 - 0.05, a + (k * STREET.bay) / 2 + 0.05, 0.15, STREET.park - 0.1);
}

/** Everything on the parcels, and the street lights of the zones. Returns { update(position), glow(glows, eye) }. */
export function buildZones(scene, net, solids) {
  const { parcels, streets } = net.zones;
  const rnd = random(77);
  const surfaces = { asphalt: [], walk: [], stripes: [], apron: [] };
  const lay = Object.fromEntries(Object.entries(surfaces).map(([key, list]) => [key, (parts) => list.push(...parts)]));
  const spots = Object.fromEntries(Object.keys(SHAPES).map((key) => [key, []]));
  const [shrubs, trees, parked, pools, lamps, machines] = [[], [], [], [], [], []];
  const up = new THREE.Vector3(0, 1, 0);
  /** Its x points along the road, its z away from it. */
  const put = (kind, x, y, z, yaw, color) => spots[kind].push({ x, z, color, matrix: new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), new THREE.Quaternion().setFromAxisAngle(up, yaw), new THREE.Vector3(1, 1, 1)) });
  const lamp = (x, y, z, ground, r, size, color, rise) => { lamps.push({ x, y, z, size, color }); pools.push({ x, y: ground + 0.03, z, r, rise }); };

  const wood = lambert('#ffffff', { vertexColors: true });
  const malls = parcels.filter((p) => p.kind === 'strip');
  const fronts = new Storefronts(STRIP_SHOPS.map((name) => ({ name, wide: 8 })));
  const board = new Batch();
  const town = brickwork(MAIN_SHOPS, 0, rnd, solids);

  for (const p of parcels) {
    const yaw = Math.atan2(-p.az, p.ax);
    const rise = (a) => { const g = (p.level(a + 2) - p.level(a - 2)) / 4; return [g * p.ax, g * p.az]; }; // so that a pool of light lies on the slope
    const on = (kind, { a, o }, turn = 0) => { const { x, z } = p.at(a, o); put(kind, x, p.level(a, o), z, yaw + turn); };
    if (p.kind === 'strip') {
      const i = malls.indexOf(p);
      strip(p, lay);
      const mesh = new THREE.Mesh(merge(mall(p, i, fronts, machines)), wood);
      const middle = p.at(0, 0);
      mesh.position.set(middle.x, p.level(0), middle.z);
      mesh.rotation.y = yaw;
      mesh.castShadow = mesh.receiveShadow = true;
      mesh.userData.still = { ...p.at(0, 25), r: p.half + 12, to: SEEN };
      scene.add(mesh);
      for (const side of [-1, 1]) {
        const { a, o } = p.pylon;
        const at = (out, y) => { const c = p.at(a + side * 0.18, out); return [c.x, p.level(a, o) + y, c.z]; };
        const [l, r] = side < 0 ? [o - 1.35, o + 1.35] : [o + 1.35, o - 1.35];
        const [u, v] = [(i % 4) / 4, 1 - (Math.floor(i / 4) + 1) / 3];
        board.face([at(l, 2.95), at(r, 2.95), at(r, 6.85), at(l, 6.85)], [p.ax * side, 0, p.az * side], [u, v, u + 1 / 4, v + 1 / 3]);
      }
      for (const { a, o, nose } of p.stalls) on('stop', { a, o: nose > 0 ? LOT.walk - 0.55 : LOT.from + 0.4 });
      for (const l of p.lamps) {
        on('lotLamp', l);
        const { x, z } = p.at(l.a, l.o + 1.7);
        lamp(x, p.level(l.a, l.o) + 7.55, z, p.level(l.a, l.o + 4), 13, 1.7, '#fff0d0', rise(l.a));
      }
      for (const u of p.units) { const q = u.faces === 'o' ? p.at((u.a0 + u.a1) / 2, LOT.walk) : p.at(p.right, (u.o0 + LOT.walk) / 2); pools.push({ x: q.x, y: p.level(p.local(q.x, q.z).a) + 0.03, z: q.z, r: 7, rise: rise(0) }, { ...(u.faces === 'o' ? p.at((u.a0 + u.a1) / 2, LOT.walk + 1.5) : p.at(p.right + 1.5, (u.o0 + LOT.walk) / 2)), y: p.level(p.local(q.x, q.z).a) + WALK + 0.03, r: 2.6, rise: rise(0) }); }
      for (const d of p.dumpsters) on('dumpster', d);
      for (const s of p.shrubs) { const { x, z } = p.at(s.a, s.o); shrubs.push({ x, y: p.level(s.a, s.o) - 0.12, z, scale: 0.42 + rnd() * 0.2, turn: rnd() * 6 }); }
      for (const [a, o] of [[-p.half + 1.5, 4], [p.half - 1.5, 4], [p.right - 0.5, 4.2]]) { const { x, z } = p.at(a, o); trees.push({ x, y: p.level(a, o) - 0.1, z, scale: 0.8 + rnd() * 0.25, turn: rnd() * 6 }); solids.push({ x, z, hx: 0.12, hz: 0.12, what: 'a tree' }); }
      for (const c of p.parked) {
        const { x, z } = p.at(c.a + (rnd() - 0.5) * 0.3, c.o - c.nose * 0.25);
        parked.push({ x, z, y: p.level(c.a, c.o), yaw: Math.atan2(-p.oz, p.ox) + (c.turn < 0 ? Math.PI : 0) + (rnd() - 0.5) * 0.05 });
      }
    } else {
      row(p, lay);
      for (const u of p.units) {
        const [q, r] = [p.at(u.a0, u.o0), p.at(u.a1, u.o1)];
        const arm = Math.abs(p.ox) > 0.5 ? (p.ox > 0 ? 'W' : 'E') : p.oz > 0 ? 'N' : 'S'; // looks at the road
        town.building(Math.min(q.x, r.x), Math.max(q.x, r.x), Math.min(q.z, r.z), Math.max(q.z, r.z), u.floors, arm, u.shop, u.floor);
        // It stands on a footing, which shows where the street falls away from its door
        const middle = p.at((u.a0 + u.a1) / 2, (u.o0 + u.o1) / 2);
        const foot = new THREE.BoxGeometry(u.a1 - u.a0 + 0.04, 1.6, STREET.deep + 0.04).rotateY(yaw).translate(middle.x, u.floor - 0.81, middle.z);
        lay.walk([geometry([...foot.attributes.position.array], [...foot.index.array], { uv: [[...foot.attributes.uv.array], 2] })]);
        machines.push([p, (u.a0 + u.a1) / 2 + 1, u.o0 + 8.5, u.floor + SHOP_H + u.floors * 3.5 + 0.4]);
        pools.push({ ...p.at((u.a0 + u.a1) / 2, STREET.front - 0.6), y: p.level((u.a0 + u.a1) / 2, 9) + 0.04, r: 3.5, rise: rise((u.a0 + u.a1) / 2) });
      }
      for (const l of p.lamps) { on('oldLamp', l); on('globe', l); const { x, z } = p.at(l.a, l.o); lamps.push({ x, y: p.level(l.a, 9) + 4.3, z, size: 1.15, color: '#ffe0a8' }); pools.push({ ...p.at(l.a, 0.6), y: p.beside(l.a) + 0.03, r: 8, rise: rise(l.a) }); } // on the street, below the parked cars
      for (const b of p.benches) on('bench', b); // they look at the street
      for (const b of p.planters) on('planter', b);
      for (const b of p.bins) on('bin', b);
      for (const [a0, a1] of p.alleys) { on('dumpster', { a: (a0 + a1) / 2 + 1.2, o: STREET.front + 11 }, Math.PI / 2); const { x, z } = p.at((a0 + a1) / 2 + 1.2, STREET.front + 11); solids.push({ x, z, hx: 0.75, hz: 1, yaw, height: 1.4, what: 'a dumpster' }); }
      for (const t of p.trees) { const { x, z } = p.at(t.a, t.o); trees.push({ x, y: p.level(t.a, 9) - 0.1, z, scale: 0.62 + rnd() * 0.12, turn: rnd() * 6 }); }
      for (const c of p.parked) {
        const { x, z } = p.at(c.a, c.o + 0.05);
        parked.push({ x, z, y: p.beside(c.a), yaw });
      }
    }
    for (const t of p.things) solids.push({ ...p.at(t.a, t.o), hx: t.ha, hz: t.ho, yaw, height: t.height, what: t.what });
  }
  for (const [p, a, o, y] of machines) { const { x, z } = p.at(a, o); put('machine', x, y, z, Math.atan2(-p.az, p.ax) + (rnd() < 0.5 ? Math.PI : 0)); }
  for (const c of parked) {
    c.kind = KINDS[Math.floor(rnd() * KINDS.length)];
    c.color = PAINTS[Math.floor(rnd() * PAINTS.length)];
    const { length, width } = vehicleOf(c.kind);
    solids.push({ x: c.x, z: c.z, hx: length / 2, hz: width / 2, yaw: c.yaw, height: 1.4, what: 'a parked car' });
  }

  // Street lights over the road, only where a zone has them: now on one side, now on the other
  for (const { road, from, to, zone, lamps: gap } of streets) {
    if (zone === 'MAIN_STREET') continue; // it has its own
    let side = 1;
    for (let s = from + 6; s < to - 8; s += gap / 2, side = -side) {
      const p = net.sample(road, s);
      const climb = (net.sample(road, s + 3).h - net.sample(road, s - 3).h) / 6;
      const out = 1.7;
      const lat = side * ((side > 0 ? net.pavedRight(road, s) : road.paved) + out);
      const [x, z] = [p.x - p.dz * lat, p.z + p.dx * lat];
      const pad = parcels.find((o) => o.road === road && o.side === side && Math.abs(s - o.s) < o.half + 2);
      const stop = net.stops.find((o) => o.road === road && o.side === side && Math.abs(s - o.s) < o.half + 10);
      if (stop || (pad && !pad.clearAt(side * (s - pad.s))) || net.land.spanAt(road, s) || solids.some((o) => Math.hypot(o.x - x, o.z - z) < 2)) continue;
      put('roadLamp', x, net.height(x, z), z, Math.atan2(-p.dz * side, p.dx * side));
      solids.push({ x, z, hx: 0.14, hz: 0.14, what: 'a lamp post' });
      const over = lat - side * 2.6;
      lamp(p.x - p.dz * over, p.h + 8.4, p.z + p.dx * over, p.h, road.med ? 8 : 13, 1.9, '#ffdca0', [p.dx * climb, p.dz * climb]);
    }
  }

  const upward = (g) => { if (g.attributes.normal.getY(0) < -0.5) { g.index.array.reverse(); g.computeVertexNormals(); } return g; };
  const show = (list, material) => { const mesh = new THREE.Mesh(mergeGeometries(list.map(upward)), material); mesh.receiveShadow = true; scene.add(mesh); };
  show(surfaces.asphalt, roadway({ color: '#77746f' }));
  show(surfaces.stripes, roadway({ color: WHITE, ...DECAL }));
  const slab = concrete();
  show(surfaces.walk, lambert('#ffffff', { map: slab, side: THREE.DoubleSide }));
  show(surfaces.apron, lambert('#d6d2c8', { map: slab }));
  fronts.finish(scene);
  town.finish(scene);
  const map = boards(malls);
  const face = board.mesh(reflective(lambert('#ffffff', { map, emissive: '#ffffff', emissiveMap: map, emissiveIntensity: 0.1 })));
  litAtNight(face, () => glowing(lambert('#ffffff', { map, emissive: '#ffffff', emissiveMap: map, emissiveIntensity: 0.75 })));
  scene.add(face);

  const sorts = [grove(scene, 'bush', shrubs, { close: 30, reach: 220 }), grove(scene, 'myrtle', trees, { close: 34, reach: 420 }), buildParked(scene, parked, { near: 13, far: 170, plot: 45 })];
  for (const [kind, list] of Object.entries(spots)) {
    if (!list.length) continue;
    const material = kind === 'globe' ? lambert('#f4efe0', { emissive: '#fff1cf', emissiveIntensity: 0.12 }) : wood;
    const [mesh, sort] = within(SHAPES[kind](), material, list, REACH[kind]);
    mesh.castShadow = !['stop', 'globe'].includes(kind);
    mesh.receiveShadow = true;
    if (kind === 'globe') litAtNight(mesh, () => glowing(new THREE.MeshBasicMaterial({ color: '#ffe9bd' })));
    scene.add(mesh);
    sorts.push(sort);
  }
  lightPools(scene, pools, '#ffe6bd', 0.2);

  return {
    update(position) { for (const sort of sorts) sort(position); },
    glow(glows, eye) { for (const { x, y, z, size, color } of lamps) if (Math.hypot(x - eye.x, z - eye.z) < LIT) glows.add(x, y, z, color, size, 0.8); },
  };
}
