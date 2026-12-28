// Draws downtown: streets, sidewalks, buildings, signals and the people on foot.
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import {
  addMesh, approaches, ASPHALT, freeze, limitSign, plaque, plate, rebuilt, ROAD_CLOSED, signKit, signText, WHITE, words, YELLOW, yawTowards,
} from './world.js';
import { buildSky } from './sky.js';
import { DECAL, FINISH, fleetwork, footShade, lambert, random, roadway, SPARE_FROM, wheelMarks } from './surfaces.js';
import { grove } from './impostors.js';
import { LANE } from './network.js';
import { ARMS, COLUMNS, crosswalkPoint, CURB, LEVEL, PAVED, ROWS, STUB, VAN } from './city.js';
import { box, Fleet, paint, wholeOf } from './vehicles.js';
import { PAINTS, trafficKind, VEHICLES, vehicleOf } from './garage.js';
import { Townsfolk } from './humanview.js';
import { brickwork, DARK, instances, pavements, walkSigns } from './streetkit.js';
import { glowing, lightPools, reflective } from './nightview.js';

const HALF = 13;
const EDGE = HALF + STUB; // where the closed-off streets end
const PATH = 4.2; // sidewalk width
const xs = Object.values(COLUMNS);
const zs = Object.values(ROWS).map((n) => -n).reverse(); // north to south


const NEAR = 32; // m within which a parked car is drawn with all its curves
const FAR = 260; // and beyond which it is not drawn
const PLOT = 100; // m

/**
 * Parked cars: { x, y, z, kind, yaw, color }. Returns sort(position), to call as the student moves. Those farther away
 * than SPARE_FROM never change, so they are one mesh for every PLOT, which folds away whoever is nearer.
 */
export function buildParked(scene, parked) {
  if (!parked.length) return () => {};
  const fleet = new Fleet(scene, { most: parked.length, standing: true });
  const [turn, one] = [new THREE.Quaternion(), new THREE.Vector3(1, 1, 1)];
  const up = new THREE.Vector3(0, 1, 0);
  const eye = { value: new THREE.Vector2() };
  const plots = new Map(); // `x|z` -> the shapes in it
  const spots = parked.map((c) => {
    const { length, width } = vehicleOf(c.kind);
    const spot = { kind: c.kind, x: c.x, z: c.z, color: new THREE.Color(c.color), matrix: new THREE.Matrix4().compose(new THREE.Vector3(c.x, c.y ?? LEVEL, c.z), turn.setFromAxisAngle(up, c.yaw ?? 0), one) };
    fleet.shadeUnder(spot.matrix, length, width);
    fleet.row(c.kind, 'fine');
    fleet.row(c.kind, 'plain');
    const g = wholeOf(c.kind, 'spare').clone().applyMatrix4(spot.matrix);
    g.deleteAttribute('hub'); // they stand
    const { color: tones, position: { count } } = g.attributes;
    for (let i = 0; i < count; i++) {
      const part = tones.getW(i);
      if (part < 1.5) continue;
      if (part < 2.5) tones.setXYZW(i, spot.color.r, spot.color.g, spot.color.b, part);
      else tones.setW(i, FINISH.lens); // its lamps are off
    }
    g.setAttribute('spot', new THREE.BufferAttribute(Float32Array.from({ length: count * 2 }, (_, i) => (i % 2 ? c.z : c.x)), 2));
    const key = `${Math.floor(c.x / PLOT)}|${Math.floor(c.z / PLOT)}`;
    plots.set(key, [...plots.get(key) ?? [], g]);
    return spot;
  });
  fleet.shades.computeBoundingSphere();
  fleet.shades.frustumCulled = true;
  const folding = fleetwork({ eye, far: FAR });
  const away = [...plots.values()].map((list) => {
    const mesh = addMesh(scene, mergeGeometries(list), folding);
    mesh.geometry.computeBoundingSphere();
    return mesh;
  });
  let last = null;
  return ({ x, z }) => {
    if (last && Math.hypot(x - last.x, z - last.z) < 3) return;
    last = { x, z };
    eye.value.set(x, z);
    const { count } = fleet.shades;
    fleet.begin();
    fleet.shades.count = count; // they stay where they are
    for (const { kind, matrix: at, color: coat, ...spot } of spots) {
      const gap = Math.hypot(spot.x - x, spot.z - z);
      if (gap < SPARE_FROM) fleet.add(kind, gap < NEAR ? 'fine' : 'plain', at, coat);
    }
    fleet.end();
    for (const mesh of away) {
      const { center, radius } = mesh.geometry.boundingSphere;
      const gap = Math.hypot(center.x - x, center.z - z);
      mesh.visible = gap - radius < FAR && gap + radius > SPARE_FROM;
    }
  };
}

// ---------------------------------------------------------------- streets

function buildStreets(scene, net) {
  const [w, d] = [xs.at(-1) - xs[0] + EDGE * 2, zs.at(-1) - zs[0] + EDGE * 2];
  const ground = addMesh(scene, new THREE.PlaneGeometry(w, d).rotateX(-Math.PI / 2), roadway({ color: ASPHALT }));
  ground.position.set((xs[0] + xs.at(-1)) / 2, LEVEL, (zs[0] + zs.at(-1)) / 2);
  const plain = addMesh(scene, new THREE.PlaneGeometry(3000, 3000).rotateX(-Math.PI / 2), lambert('#8b8f86'));
  plain.position.set(ground.position.x, LEVEL - 0.3, ground.position.z);

  // Paint: quads along a road between two distances and two lateral offsets
  const parts = [];
  const quad = (road, s0, s1, lat0, lat1, color = WHITE) => {
    const [a, b] = [Math.min(lat0, lat1), Math.max(lat0, lat1)];
    const p = net.sample(road, 0);
    const at = (s, lat) => [p.x + p.dx * s - p.dz * lat, LEVEL + 0.02, p.z + p.dz * s + p.dx * lat];
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute([...at(s0, a), ...at(s1, a), ...at(s1, b), ...at(s0, b)], 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute([0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0], 3));
    g.setIndex([0, 2, 1, 0, 3, 2]);
    parts.push(paint(g, color));
  };
  for (const road of net.roads) {
    const L = road.length;
    const from = road.ends[0] ? 6 : 0;
    const to = road.ends[1] ? L - 6 : L;
    for (const lat of [-LANE, LANE]) quad(road, from, to, lat - 0.05, lat + 0.05);
    if (road.oneWay) for (let s = from + 2; s < to - 2; s += 9) quad(road, s, s + 3, -0.06, 0.06);
    else for (const lat of [-0.13, 0.13]) quad(road, from, to, lat - 0.05, lat + 0.05, YELLOW);
    for (let s = 17; s < L - 15 && !road.stub; s += 7) for (const side of [-1, 1]) { // parking spaces
      if (road === net.bay.road && side > 0 && s > net.bay.from - 5 && s < net.bay.to + 6) continue;
      quad(road, s, s + 0.1, side * LANE, side * PAVED);
    }
    road.ends.forEach((end, i) => {
      if (!end) return;
      const at = (near) => (i ? L - near : near);
      for (let lat = -PAVED + 0.5; lat < PAVED - 0.4; lat += 1.05) quad(road, Math.min(at(1.4), at(4.2)), Math.max(at(1.4), at(4.2)), lat, lat + 0.55);
      const [left, right] = road.oneWay ? [-LANE, LANE] : i ? [0.2, LANE] : [-LANE, -0.2];
      if (!road.oneWay || i) quad(road, Math.min(at(5.4), at(6)), Math.max(at(5.4), at(6)), left, right);
    });
    if (road.oneWay) { // arrows on the pavement
      for (const s of road.stub ? [] : [26, L - 24]) {
        for (const lane of [0, 1]) {
          const lat = net.laneOffset(road, lane);
          quad(road, s, s + 2.4, lat - 0.09, lat + 0.09);
          for (let k = 0; k < 6; k++) quad(road, s + 2.4 + k * 0.22, s + 2.62 + k * 0.22, lat - 0.5 + k * 0.083, lat + 0.5 - k * 0.083);
        }
      }
    }
  }
  const white = reflective(lambert('#ffffff', { vertexColors: true, ...DECAL }), 0.35);
  addMesh(scene, mergeGeometries(parts), white);
  const fitBay = rebuilt(scene, (group) => {
    const { bay } = net;
    parts.length = 0;
    for (const [s0, s1, a, b] of [[bay.from, bay.from + 0.2, bay.left, bay.right], [bay.to - 0.2, bay.to, bay.left, bay.right], [bay.from, bay.to, bay.left, bay.left + 0.2], [bay.from, bay.to, bay.right - 0.2, bay.right]]) quad(bay.road, s0, s1, a, b, '#39c6ff');
    addMesh(group, mergeGeometries(parts), white);
  });

  // Rubber where the wheels run, right through the crossings
  const marks = [];
  const strip = (points, into) => { // pairs of [x, z, u, v], left and right
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(points.flatMap(([x, z]) => [x, LEVEL + 0.012, z]), 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(points.flatMap(([, , u, v]) => [u, v]), 2));
    const index = [];
    for (let i = 2; i < points.length; i += 2) index.push(i - 2, i - 1, i, i - 1, i + 1, i);
    g.setIndex(index);
    into.push(g);
  };
  for (const road of net.roads) {
    const lanes = road.oneWay ? [0, 1].map((lane) => net.laneOffset(road, lane)) : [-1, 1].map((side) => side * net.laneOffset(road, 0));
    const [a, b] = [net.sample(road, 0), net.sample(road, road.length)];
    for (const lane of lanes) for (const wheel of [-0.8, 0.8]) {
      strip([[a, 0], [b, 1]].flatMap(([p, v]) => [-0.58, 0.58].map((w, u) => [p.x - p.dz * (lane + wheel + w), p.z + p.dx * (lane + wheel + w), u, v])), marks);
    }
  }
  addMesh(scene, mergeGeometries(marks), wheelMarks());

  pavements(scene, quarters().map((o) => ({ ...o, r: Array(4).fill([HALF - PAVED, HALF - PAVED]) })), LEVEL);
  return fitBay;
}


/** Every block, curb to curb: nine inside the grid and a ring round it. */
function quarters() {
  const spans = (lines) => [-1, ...lines.keys()].map((i) => [i < 0 ? lines[0] - EDGE : lines[i] + PAVED, i === lines.length - 1 ? lines[i] + EDGE : lines[i + 1] - PAVED]);
  return spans(xs).flatMap(([x0, x1], i) => spans(zs).map(([z0, z1], j) => ({ x0, x1, z0, z1, i, j })));
}

// ---------------------------------------------------------------- buildings

const SHOPS = ['DINER', 'BOOKS', 'PHARMACY', 'HARDWARE', 'BARBER', 'RECORDS', 'BAKERY', 'FIRST BANK', 'FLORIST', 'PAWN', 'TAILOR', 'COFFEE', 'BBQ', 'SHOES', 'THEATRE', 'SCHOOL']; // the last is only for the school


function buildBuildings(scene, solids) {
  const rnd = random(77);
  const { building, finish } = brickwork(SHOPS, LEVEL + CURB, rnd, solids);
  const lots = (from, to) => {
    const count = Math.max(1, Math.round((to - from) / (17 + rnd() * 7)));
    return Array.from({ length: count }, (_, i) => [from + ((to - from) * i) / count, from + ((to - from) * (i + 1)) / count]);
  };
  const floors = () => 1 + Math.floor(rnd() ** 1.6 * 8);
  for (const { x0: a, x1: b, z0: c, z1: d, i, j } of quarters()) {
    const [x0, x1, z0, z1] = [a + PATH, b - PATH, c + PATH, d - PATH];
    const deep = 15;
    if (i === 2 && j === 0) building(x0, x1, z1 - 24, z1, 1, ['S'], 'SCHOOL'); // the school, across from its zone
    else for (const [p, q] of lots(x0, x1)) building(p, q, z1 - deep, z1, floors(), ['S', p === x0 && 'W', q === x1 && 'E']);
    for (const [p, q] of lots(x0, x1)) building(p, q, z0, z0 + deep, i === 2 && j === 0 ? 1 : floors(), ['N', p === x0 && 'W', q === x1 && 'E']);
    if (z1 - z0 > deep * 2 + 8) {
      for (const [p, q] of lots(z0 + deep, z1 - deep)) {
        building(x0, x0 + deep, p, q, floors(), ['W']);
        building(x1 - deep, x1, p, q, floors(), ['E']);
      }
    }
  }
  // Taller blocks close off the view at the end of every street.
  const [x0, x1, z0, z1] = [xs[0] - EDGE - 4, xs.at(-1) + EDGE + 4, zs[0] - EDGE - 4, zs.at(-1) + EDGE + 4];
  const tall = () => 3 + Math.floor(rnd() * 7);
  for (const [p, q] of lots(x0, x1)) { building(p, q, z0 - 20, z0, tall(), ['S']); building(p, q, z1, z1 + 20, tall(), ['N']); }
  for (const [p, q] of lots(z0, z1)) { building(x0 - 20, x0, p, q, tall(), ['E']); building(x1, x1 + 20, p, q, tall(), ['W']); }

  finish(scene);
}

// ---------------------------------------------------------------- along the curbs

function buildCurbside(scene, net, solids) {
  const rnd = random(9);
  const cars = [];
  const trees = [];
  const lamps = [];
  const { bay } = net;
  const at = (road, s, lat) => { const p = net.sample(road, s); return { x: p.x - p.dz * lat, z: p.z + p.dx * lat, yaw: -Math.atan2(p.dz, p.dx) }; };
  const park = (road, s, side, vehicle = VEHICLES[Math.floor(rnd() * VEHICLES.length)], lat = PAVED - 0.2 - vehicle.half) => {
    const kind = trafficKind(vehicle);
    const pose = at(road, s, side * lat);
    if (side < 0 && !road.oneWay) pose.yaw += Math.PI;
    cars.push({ ...pose, y: LEVEL, kind: vehicle.slug, color: PAINTS[Math.floor(rnd() * PAINTS.length)] });
    solids.push({ x: pose.x, z: pose.z, hx: kind.length / 2, hz: kind.width / 2, yaw: pose.yaw, height: 1.4, what: 'a parked car' });
  };
  for (const road of net.roads) {
    if (road.stub) continue;
    for (const side of [-1, 1]) {
      if (road !== bay.road || side < 0) for (let s = 20.5; s < road.length - 17; s += 7) if (rnd() < 0.42) park(road, s, side);
      for (const s of [24, road.length - 24]) lamps.push(at(road, s, side * (PAVED + 0.95)));
      for (const s of [34, 48, 62]) trees.push({ ...at(road, s, side * (PAVED + 1.5)), y: LEVEL + CURB - 0.1, scale: 0.75 + rnd() * 0.3, turn: rnd() * 6 });
    }
  }
  const sortParked = buildParked(scene, cars);
  let sortNeighbours = null;
  const fitNeighbours = rebuilt(scene, (group) => {
    for (const s of solids.filter((o) => o.beside)) solids.splice(solids.indexOf(s), 1);
    const { neighbour, lat } = bay;
    sortNeighbours = buildParked(group, bay.cars.map((s, i) => {
      const pose = at(bay.road, s, lat);
      solids.push({ x: pose.x, z: pose.z, hx: neighbour.front, hz: neighbour.half, yaw: pose.yaw, height: 1.4, what: 'a parked car', beside: true });
      return { ...pose, y: LEVEL, kind: neighbour.slug, color: ['#971d22', '#1f3c6b'][i] };
    }));
  });
  const sortTrees = grove(scene, 'myrtle', trees);
  for (const t of trees) solids.push({ x: t.x, z: t.z, hx: 0.16, hz: 0.16, what: 'a tree' });
  const lamp = mergeGeometries([
    paint(new THREE.CylinderGeometry(0.07, 0.11, 4.4, 8).translate(0, 2.2, 0), '#23302b'),
    paint(new THREE.SphereGeometry(0.26, 10, 8).translate(0, 4.6, 0), '#fff3d2'),
  ]);
  instances(scene, lamp, lambert('#ffffff', { vertexColors: true }), lamps.map((p) => ({ ...p, y: LEVEL + CURB })));
  const feet = [...trees.map((p) => ({ ...p, y: LEVEL + CURB + 0.02, scale: 0.95 })), ...lamps.map((p) => ({ ...p, y: LEVEL + CURB + 0.02, scale: 0.45 }))];
  instances(scene, new THREE.PlaneGeometry(2, 2).rotateX(-Math.PI / 2), footShade(), feet).castShadow = false;
  for (const p of lamps) solids.push({ x: p.x, z: p.z, hx: 0.11, hz: 0.11, what: 'a street light' });
  return { lamps, fitNeighbours, sort(position) { sortParked(position); sortNeighbours(position); sortTrees(position); } };
}

// ---------------------------------------------------------------- signs

const arrowSign = (right) => ({
  w: 1.5, h: 0.52, y: 2.55,
  draw(ctx, w, h) {
    plate(ctx, w, h, '#111', '#fff');
    ctx.fillStyle = '#fff';
    ctx.beginPath();
    const p = [[0.05, 0.36], [0.72, 0.36], [0.72, 0.14], [0.95, 0.5], [0.72, 0.86], [0.72, 0.64], [0.05, 0.64]];
    for (const [x, y] of p) ctx.lineTo((right ? x : 1 - x) * w, y * h);
    ctx.fill();
    ctx.fillStyle = '#111';
    signText(ctx, 'ONE WAY', w * (right ? 0.4 : 0.6), h * 0.51, h * 0.27, w * 0.6);
  },
});
const CITY_SIGNS = {
  right: arrowSign(true), left: arrowSign(false),
  noEntry: {
    w: 0.95, h: 0.95, y: 2.4,
    draw(ctx, w, h) {
      ctx.fillStyle = '#fff';
      ctx.fillRect(0, 0, w, h);
      ctx.fillStyle = '#b5121b';
      ctx.beginPath();
      ctx.arc(w / 2, h / 2, w * 0.47, 0, 7);
      ctx.fill();
      ctx.fillStyle = '#fff';
      ctx.fillRect(w * 0.18, h * 0.43, w * 0.64, h * 0.14);
      signText(ctx, 'DO NOT', w / 2, h * 0.3, h * 0.15);
      signText(ctx, 'ENTER', w / 2, h * 0.72, h * 0.15);
    },
  },
  noTurn: { w: 0.95, h: 1.2, y: 2.5, draw(ctx, w, h) { plate(ctx, w, h, '#fff', '#111'); ['NO', 'TURN', 'ON', 'RED'].forEach((t, i) => { ctx.fillStyle = i === 3 ? '#b5121b' : '#111'; signText(ctx, t, w / 2, h * (0.17 + i * 0.22), h * 0.21, w * 0.8); }); } },
  school: { ...plaque('SCHOOL', '#c8f02c'), w: 0.95, y: 3.18 },
  flashing: { ...plaque('WHEN FLASHING', '#fff'), w: 0.95, h: 0.3, y: 1.66 },
  children: words(['SCHOOL', 'CROSSING', 'AHEAD'], '#c8f02c', 0.12),
  park: { w: 0.8, h: 1.0, y: 2.4, draw(ctx, w, h) { plate(ctx, w, h, '#1c5fa8', '#fff'); signText(ctx, 'P', w / 2, h * 0.4, h * 0.56); signText(ctx, 'TEST SPACE', w / 2, h * 0.83, h * 0.13, w * 0.8); } },
};

/** Returns where the school beacons hang. */
function buildSigns(scene, net, solids) {
  const { add, beside, finish } = signKit(scene, net, solids);
  const limits = { 20: limitSign(20), 25: limitSign(25), 30: limitSign(30) };
  const beacons = [];
  for (const road of net.roads) {
    const L = road.length;
    if (road.stub) {
      const s = road.ends[0] ? L - 6 : 6;
      const p = net.sample(road, s);
      const dir = road.ends[0] ? 1 : -1;
      for (const lat of [-3.2, 0, 3.2]) add([ROAD_CLOSED], { x: p.x - p.dz * lat, z: p.z + p.dx * lat, dx: p.dx * dir, dz: p.dz * dir });
    } else {
      add([limits[net.limitAt(road, 0)]], beside(road, 17, 1, 1));
      if (!road.oneWay) add([limits[net.limitAt(road, L)]], beside(road, L - 17, -1, 1));
    }
    if (road.oneWay && road.ends[1]) { // facing anyone about to turn in against the traffic
      const p = net.sample(road, L - 5);
      for (const side of [-1, 1]) add([CITY_SIGNS.noEntry], { x: p.x - p.dz * side * (PAVED + 1), z: p.z + p.dx * side * (PAVED + 1), dx: -p.dx, dz: -p.dz });
    }
    if (road.noTurnOnRed) {
      add([CITY_SIGNS.noTurn], beside(road, L - 8, 1, 1));
    }
    if (road.school) {
      for (const [s, dir] of [[road.school.from, 1], [road.school.to, -1]]) {
        const pose = beside(road, s, dir, 1);
        add([limits[20], CITY_SIGNS.school, CITY_SIGNS.flashing], pose);
        const yaw = yawTowards(-pose.dx, -pose.dz);
        for (const side of [-1, 1]) beacons.push({ x: pose.x + Math.cos(yaw) * side * 0.72 - pose.dx * 0.1, y: LEVEL + CURB + 3.2, z: pose.z - Math.sin(yaw) * side * 0.72 - pose.dz * 0.1, yaw, side });
      }
      add([CITY_SIGNS.children], beside(net.road['D4-C4'], 55, 1, 1.2));
    }
  }
  add([CITY_SIGNS.park], beside(net.bay.road, net.bay.to + 0.4, 1, 0.95));
  // ONE WAY arrows on the far corners, for every approach that meets a one-way street
  for (const { road, dir, node } of approaches(net)) {
    if (road.stub) continue;
    const p = net.sample(road, dir > 0 ? road.length : 0);
    const f = { x: p.dx * dir, z: p.dz * dir };
    const r = { x: -f.z, z: f.x };
    const [rightArm] = Object.entries(ARMS).find(([, a]) => a.x === r.x && a.z === r.z);
    const { road: side, end } = node.arms[rightArm];
    if (!side.oneWay) continue;
    const lat = (end === 0 ? 1 : -1) * 9.4;
    add([end === 0 ? CITY_SIGNS.right : CITY_SIGNS.left], { x: node.x + f.x * 9.4 + r.x * lat, z: node.z + f.z * 9.4 + r.z * lat, dx: f.x, dz: f.z });
  }
  finish();
  return beacons;
}

// ---------------------------------------------------------------- signals

const LAMPS = { red: '#ff2a1c', yellow: '#ffc21a', green: '#22e06a' };


function buildSignals(scene, net, solids) {
  const steel = [];
  const lamps = []; // { node, arm, color, matrix }
  const posts = []; // lamps on top of the poles, over the crosswalks
  const frame = new THREE.Object3D();
  const place = (g, color) => paint(g, color).applyMatrix4(frame.matrixWorld);
  for (const { road, dir, node, arm } of approaches(net)) {
    if (road.stub) continue;
    const p = net.sample(road, dir > 0 ? road.length : 0);
    const f = { x: p.dx * dir, z: p.dz * dir };
    // Origin across the intersection, +z facing the driver, +x to their right
    frame.position.set(node.x + f.x * 12, LEVEL, node.z + f.z * 12);
    frame.rotation.y = yawTowards(-f.x, -f.z);
    frame.updateMatrixWorld();
    const pole = 7.6;
    const xsHere = road.oneWay ? [-LANE / 2, LANE / 2] : [LANE / 2, pole - 0.75];
    steel.push(place(new THREE.CylinderGeometry(0.1, 0.15, 6.4, 8).translate(pole, 3.2, 0), '#2b3a34'));
    steel.push(place(new THREE.CylinderGeometry(0.06, 0.08, pole - xsHere[0] + 0.5, 6).rotateZ(Math.PI / 2).translate((pole + xsHere[0] - 0.5) / 2, 6.1, 0), '#2b3a34'));
    const foot = new THREE.Vector3(pole, 0, 0).applyMatrix4(frame.matrixWorld);
    solids.push({ x: foot.x, z: foot.z, hx: 0.15, hz: 0.15, what: 'a traffic light pole' });
    steel.push(place(new THREE.BoxGeometry(0.9, 0.12, 0.34).translate(pole - 0.4, 6.5, 0), '#2b3a34'));
    posts.push({ x: foot.x, y: LEVEL + 6.4, z: foot.z });
    for (const x of xsHere) {
      steel.push(place(new THREE.BoxGeometry(0.62, 1.7, 0.22).translate(x, 5.4, 0.12), '#1c1f21'));
      ['red', 'yellow', 'green'].forEach((color, i) => lamps.push({
        node, arm, color, matrix: frame.matrixWorld.clone().multiply(new THREE.Matrix4().makeTranslation(x, 5.92 - i * 0.52, 0.24)),
      }));
    }
  }
  const walkers = walkSigns(scene, net, net.nodes, solids);
  addMesh(scene, mergeGeometries(steel), lambert('#ffffff', { vertexColors: true })).castShadow = true;

  const discs = new THREE.InstancedMesh(new THREE.CircleGeometry(0.21, 16), glowing(new THREE.MeshBasicMaterial({ toneMapped: false })), lamps.length);
  lamps.forEach((l, i) => { discs.setMatrixAt(i, l.matrix); discs.setColorAt(i, DARK); });
  discs.computeBoundingSphere();
  scene.add(discs);
  const colors = Object.fromEntries(Object.entries(LAMPS).map(([k, c]) => [k, new THREE.Color(c)]));
  let shown = '';
  let clock = 0;
  for (const l of lamps) {
    const e = l.matrix.elements;
    Object.assign(l, { x: e[12], y: e[13], z: e[14], fx: e[8], fz: e[10] });
  }
  const glow = (glows, { x, z }) => {
    for (const l of lamps) if (Math.hypot(l.x - x, l.z - z) < 260 && net.lights.color(l.node, l.arm, 'through') === l.color) glows.add(l.x, l.y, l.z, LAMPS[l.color], 1.7, 0.8, l.fx, l.fz);
  };
  const refresh = (dt) => {
    clock += dt;
    const flash = clock % 1 < 0.5;
    const key = net.nodes.map((n) => ['N', 'E'].map((arm) => net.lights.color(n, arm, 'through') + net.lights.walk(n, arm)).join()).join() + flash;
    if (key === shown) return; // only touch the instances when a light changes
    shown = key;
    lamps.forEach((l, i) => discs.setColorAt(i, net.lights.color(l.node, l.arm, 'through') === l.color ? colors[l.color] : DARK));
    discs.instanceColor.needsUpdate = true;
    walkers(flash);
  };
  return { refresh, glow, posts };
}

/** Same shape as buildWorld(): solids for the physics and an update for each frame. */
export function buildDowntown(scene, net) {
  const { update: updateSky, stars } = buildSky(scene, { lit: true });
  const solids = [];
  const fitBay = buildStreets(scene, net);
  buildBuildings(scene, solids);
  const { lamps: posts, fitNeighbours, sort } = buildCurbside(scene, net, solids);
  const lamps = posts.map(({ x, z }) => ({ x, y: LEVEL + CURB + 4.6, z }));
  const beacons = buildSigns(scene, net, solids);
  const signals = buildSignals(scene, net, solids);
  // Light under every lamp, and over every crosswalk
  const crossings = net.nodes.flatMap((node) => [...'NESW'].map((arm) => crosswalkPoint(node, arm, 0, 2.8)));
  lightPools(scene, [...lamps.map(({ x, z }) => ({ x, y: LEVEL + CURB + 0.03, z, r: 8 })), ...crossings.map(({ x, z }) => ({ x, y: LEVEL + 0.03, z, r: 9 }))]);
  const lights = [...lamps, ...signals.posts];
  for (const road of net.roads) {
    for (const v of road.vans ?? []) {
      const p = net.lanePose(road, v.s, 1, v.lane);
      solids.push({ x: p.x, z: p.z, hx: VAN.length / 2, hz: VAN.width / 2, yaw: -Math.atan2(p.dz, p.dx), height: 2.6, what: 'a delivery van' });
    }
  }
  freeze(scene);
  let last = null;
  return {
    solids, stars,
    fit() { fitBay(); fitNeighbours(); },
    beacons,
    glow(glows, eye) {
      for (const { x, y, z } of lights) {
        const away = Math.hypot(x - eye.x, z - eye.z);
        if (away < 240) glows.add(x, y, z, '#ffd79a', 2.6, 0.7);
        if (away < 120) glows.halo(x, y, z, '#ffd79a', 2.6, 0.7);
      }
      signals.glow(glows, eye);
    },
    update(position, weather) {
      sort(position);
      const now = performance.now() / 1000;
      updateSky(position, weather);
      signals.refresh(last === null ? 0 : Math.min(0.1, now - last));
      last = now;
    },
  };
}

// ---------------------------------------------------------------- people, vans and beacons

function buildVan() {
  const { length: L, width: W } = VAN;
  const wheel = (x, z) => [paint(new THREE.CylinderGeometry(0.38, 0.38, 0.25, 14).rotateX(Math.PI / 2).translate(x, 0.38, z), '#17191b'), paint(new THREE.CylinderGeometry(0.2, 0.2, 0.27, 10).rotateX(Math.PI / 2).translate(x, 0.38, z), '#a9aeb2')];
  return mergeGeometries([
    box(4.3, 2.1, W, -0.85, 1.65, 0, '#f0eee6'), box(1.6, 1.0, W, 2.1, 0.95, 0, '#f0eee6'), box(1.1, 0.85, W - 0.1, 1.8, 1.85, 0, '#1f2a31'), box(1.15, 0.08, W, 1.8, 2.32, 0, '#f0eee6'),
    box(5.8, 0.2, W - 0.2, 0, 0.5, 0, '#17191b'), box(4.32, 0.35, W + 0.02, -0.85, 1.2, 0, '#2f6b4a'),
    box(0.03, 1.8, 0.04, -L / 2 - 0.01, 1.6, 0, '#8d8a80'), box(0.05, 0.13, 0.34, -L / 2 - 0.01, 0.75, 0, '#e9e6d8'),
    ...[-1.9, 1.95].flatMap((x) => [-1, 1].flatMap((z) => wheel(x, z * (W / 2 - 0.1)))),
  ]);
}

export class DowntownEffects {
  constructor(scene, net, hazards, beacons) {
    this.hazards = hazards;
    this.clock = 0;
    this.people = new Townsfolk(scene, Math.max(4, hazards.peds.length));

    this.amber = { off: lambert('#7c4a12'), on: glowing(new THREE.MeshBasicMaterial({ color: '#ffb020', toneMapped: false })) };
    const van = buildVan();
    const flash = mergeGeometries([-1, 1].flatMap((z) => [new THREE.BoxGeometry(0.06, 0.28, 0.18).translate(-VAN.length / 2 - 0.02, 0.95, z * 0.9), new THREE.BoxGeometry(0.06, 0.16, 0.2).translate(VAN.length / 2 - 0.08, 0.95, z * 0.88)]));
    this.hazard = hazards.vans.map((v) => {
      const p = net.lanePose(v.road, v.s, 1, v.lane);
      const group = new THREE.Group();
      group.position.set(p.x, LEVEL, p.z);
      group.rotation.y = -Math.atan2(p.dz, p.dx);
      const body = new THREE.Mesh(van, lambert('#ffffff', { vertexColors: true }));
      body.castShadow = body.receiveShadow = true;
      const lights = new THREE.Mesh(flash, this.amber.off);
      group.add(body, lights);
      scene.add(group);
      return lights;
    });
    const disc = new THREE.CircleGeometry(0.17, 16);
    this.beacons = beacons.map(({ x, y, z, yaw, side }) => {
      const mesh = new THREE.Mesh(disc, this.amber.off);
      mesh.position.set(x, y, z);
      mesh.rotation.y = yaw;
      scene.add(mesh);
      return { mesh, side };
    });
  }

  glow(glows) {
    const lamp = (x, y, z, size) => glows.add(x, y, z, '#ffa412', size, 0.8);
    for (const lights of this.hazard) {
      if (lights.material !== this.amber.on) continue;
      const { position: p, rotation: { y } } = lights.parent;
      for (const [along, side] of [[-VAN.length / 2, -0.9], [-VAN.length / 2, 0.9], [VAN.length / 2, -0.9], [VAN.length / 2, 0.9]]) lamp(p.x + Math.cos(y) * along + Math.sin(y) * side, p.y + 0.95, p.z - Math.sin(y) * along + Math.cos(y) * side, 1.4);
    }
    for (const { mesh } of this.beacons) if (mesh.material === this.amber.on) lamp(mesh.position.x, mesh.position.y, mesh.position.z, 1.6);
  }

  update(alpha, dt, velocity, root, eye) {
    this.clock += dt;
    const lit = this.clock % 0.8 < 0.4;
    for (const lights of this.hazard) lights.material = lit ? this.amber.on : this.amber.off;
    for (const { mesh, side } of this.beacons) mesh.material = lit === side > 0 ? this.amber.on : this.amber.off;

    this.people.draw(this.hazards.peds, alpha, dt, eye);
  }
}
