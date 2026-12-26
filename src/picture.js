// The scorecard's pictures: a small map of the moment points were lost, the student's car pointing up.
// Everything is drawn from the road data and the copy of the scene made by replay.js.
import { LANE, TrafficLights } from './network.js';
import { AISLES, BARS as LOT_BARS, BAY as LOT_BAY, ISLANDS, LINE, OUTLINE, ROWS as STALL_ROWS, STALL, STALLS } from './lot.js';
import { BARS as DMV_BARS, BAY as DMV_BAY, BLOCKS, NARROW, PULL, RADIUS, REVERSE, STREETS, TURN, WALKS, WIDE } from './dmv.js';
import { ARMS, CityNetwork, crosswalkPoint, PAVED } from './city.js';
import { DmvNetwork } from './dmv.js';
import { LotNetwork } from './lot.js';
import { CAR } from './physics.js';

const COLORS = { grass: '#8db36f', walk: '#c3c0b6', road: '#5b5e63', white: '#ffffff', yellow: '#ffc928', blue: '#37b4ff', red: '#e0202b', path: '#5cd2ff' };
const LIGHTS = { red: '#ff3b30', yellow: '#ffd21f', green: '#35d265', flash: '#ffd21f' };

export function drawShot(canvas, shot) {
  const { width: w, height: h } = canvas;
  const ctx = canvas.getContext('2d');
  const { net, x, z, dx, dz } = shot;
  // Far enough out to show most of the path behind the car
  const behind = Math.max(0, ...shot.trail.map(([px, pz]) => (x - px) * dx + (z - pz) * dz));
  const scale = h / Math.min(72, Math.max(net instanceof LotNetwork ? 38 : 48, behind / 0.36 + 8));
  const turn = -Math.atan2(dz, dx) - Math.PI / 2;
  const [cos, sin] = [Math.cos(turn), Math.sin(turn)];
  const at = (px, pz) => [w / 2 + ((px - x) * cos - (pz - z) * sin) * scale, h * 0.6 + ((px - x) * sin + (pz - z) * cos) * scale];
  const world = () => ctx.setTransform(cos * scale, sin * scale, -sin * scale, cos * scale, ...at(0, 0));
  const flat = () => ctx.setTransform(1, 0, 0, 1, 0, 0);
  const pen = { ctx, at, world, flat, shot, reach: Math.hypot(w, h) / scale };

  flat();
  ctx.fillStyle = net instanceof CityNetwork ? COLORS.walk : COLORS.grass;
  ctx.fillRect(0, 0, w, h);
  world();
  ctx.lineJoin = 'round';
  const signs = net instanceof DmvNetwork ? drawDmv(pen) : net instanceof LotNetwork ? drawLot(pen) : drawRoads(pen);
  drawScene(pen);
  drawSigns(pen, signs);
  drawStudent(pen);
}

// ---------------------------------------------------------------- shared strokes

function polygon(ctx, points, color) {
  ctx.beginPath();
  points.forEach(([px, pz]) => ctx.lineTo(px, pz));
  ctx.closePath();
  ctx.fillStyle = color;
  ctx.fill();
}

function stroke(ctx, points, width, color, dash = []) {
  ctx.beginPath();
  points.forEach(([px, pz]) => ctx.lineTo(px, pz));
  ctx.lineWidth = width;
  ctx.strokeStyle = color;
  ctx.setLineDash(dash);
  ctx.stroke();
  ctx.setLineDash([]);
}

/** A rectangle given as east and north, like the lot's own tables. */
const rect = (ctx, x0, x1, n0, n1, color) => { ctx.fillStyle = color; ctx.fillRect(x0, -n1, x1 - x0, n1 - n0); };
const outline = (ctx, { x0, x1, n0, n1 }, color, width = 0.25) => { ctx.strokeStyle = color; ctx.lineWidth = width; ctx.strokeRect(x0, -n1, x1 - x0, n1 - n0); };

/** The stop bars of a course, and a STOP sign to the right of each that needs a full stop. */
function drawBars(ctx, bars, aside) {
  const signs = [];
  for (const { dir: [e, n], at, mid, half, stop } of Object.values(bars)) {
    if (stop === false) continue;
    const edge = at + 0.2;
    stroke(ctx, e ? [[e * edge, -(mid - half)], [e * edge, -(mid + half)]] : [[mid - half, -n * edge], [mid + half, -n * edge]], 0.5, COLORS.white);
    const side = half + aside;
    signs.push({ type: 'stop', x: e ? e * edge : mid + n * side, z: e ? -(mid - e * side) : -n * edge });
  }
  return signs;
}

/** Stripes across a street, from a to b, each running along (dx, dz). */
function zebra(ctx, [ax, az], [bx, bz], dx, dz, depth) {
  const l = Math.hypot(bx - ax, bz - az);
  for (let d = 0.4; d < l; d += 1.2) {
    const [px, pz] = [ax + ((bx - ax) * d) / l, az + ((bz - az) * d) / l];
    stroke(ctx, [[px - dx * depth / 2, pz - dz * depth / 2], [px + dx * depth / 2, pz + dz * depth / 2]], 0.55, COLORS.white);
  }
}

// ---------------------------------------------------------------- the parking lot and the DMV

function drawLot({ ctx, shot }) {
  polygon(ctx, OUTLINE.map(([x, n]) => [x, -n]), COLORS.road);
  rect(ctx, -72, 64, 29.95, 36.2, COLORS.walk);
  for (const [x0, x1, n0, n1] of ISLANDS) {
    rect(ctx, x0, x1, n0, n1, COLORS.walk);
    if (Math.min(x1 - x0, n1 - n0) > 1.5) rect(ctx, x0 + 0.3, x1 - 0.3, n0 + 0.3, n1 - 0.3, COLORS.grass);
  }
  for (const { x0, x1, n0, n1 } of STALL_ROWS) for (let x = x0; x <= x1 + 0.01; x += STALL.width) stroke(ctx, [[x, -n0], [x, -n1]], 0.12, COLORS.yellow);
  for (const n of [AISLES.south, AISLES.north, AISLES.front]) stroke(ctx, [[-66, -n], [62, -n]], 0.12, COLORS.yellow, [2, 4]);
  for (const x of [AISLES.west, AISLES.middle, AISLES.east]) stroke(ctx, [[x, 8], [x, -6]], 0.12, COLORS.yellow, [2, 4]);
  for (const r of [...Object.values(STALLS), LOT_BAY]) outline(ctx, r, COLORS.blue);
  stroke(ctx, [[LINE.from, -LINE.n], [LINE.bar, -LINE.n]], 0.2, COLORS.yellow);
  stroke(ctx, [[LINE.bar + 0.2, -LINE.n - 3], [LINE.bar + 0.2, -LINE.n + 3]], 0.5, COLORS.white);
  for (const c of shot.net.parked) box(ctx, { x: c.x, z: -c.n, heading: Math.PI / 2, length: 4.6, width: 1.85, paint: '#a9b0b5' });
  return drawBars(ctx, LOT_BARS, 1.6);
}

function drawDmv({ ctx, shot }) {
  const { oak, maple } = STREETS;
  rect(ctx, -100, 230, -90, 130, COLORS.road);
  for (const { at: [x0, x1, n0, n1], round } of BLOCKS) {
    // The light edge is the curb and sidewalk
    for (const [inset, color] of [[0, '#e9e6dc'], [0.3, COLORS.walk], [3, COLORS.grass]]) {
      ctx.beginPath();
      const r = Math.max(0.1, RADIUS - inset);
      const corners = ['nw', 'ne', 'se', 'sw'].map((name) => (round.includes(name) ? r : 0));
      ctx.roundRect(x0 + inset, -n1 + inset, x1 - x0 - 2 * inset, n1 - n0 - 2 * inset, corners);
      ctx.fillStyle = color;
      ctx.fill();
    }
  }
  const middle = (a, b) => { for (const o of [-0.19, 0.19]) stroke(ctx, a[1] === b[1] ? [[a[0], -a[1] + o], [b[0], -b[1] + o]] : [[a[0] + o, -a[1]], [b[0] + o, -b[1]]], 0.13, COLORS.yellow); };
  middle([-85, 0], [117, 0]);
  middle([143, 0], [215, 0]);
  middle([-45, maple], [117, maple]);
  middle([143, maple], [215, maple]);
  middle([oak, 14], [oak, 97]);
  for (const n of [-3.7, 3.7]) stroke(ctx, [[-60, -n], [108, -n]], 0.12, COLORS.white);
  const over = (x, n, half, east) => (east ? zebra(ctx, [x - half, -n], [x + half, -n], 0, 1, 2.4) : zebra(ctx, [x, -n - half], [x, -n + half], 1, 0, 2.4));
  over(WALKS.market, 0, WIDE, false);
  over(WALKS.commerce, 0, WIDE, false);
  over(oak, WALKS.oakSouth, NARROW, true);
  over(oak, WALKS.oakNorth, NARROW, true);
  outline(ctx, { x0: REVERSE.x0, x1: REVERSE.x1, n0: maple + 0.6, n1: maple + NARROW }, COLORS.blue);
  for (const x of [TURN.x0, TURN.x1]) stroke(ctx, [[x, -maple - NARROW], [x, -maple + NARROW]], 0.25, COLORS.blue);
  outline(ctx, { x0: PULL.x0, x1: PULL.x1, n0: 3.7, n1: WIDE }, COLORS.blue);
  outline(ctx, DMV_BAY, COLORS.blue);
  for (const c of shot.net.curbside) box(ctx, { x: c.x, z: -c.n, heading: 0, length: 4.6, width: 1.85, paint: c.color });
  return drawBars(ctx, DMV_BARS, 1.4);
}

// ---------------------------------------------------------------- the four states and downtown

function drawRoads({ ctx, shot, reach }) {
  const { net, x, z } = shot;
  const signs = [];
  const far = (p) => Math.abs(p.x - x) > reach || Math.abs(p.z - z) > reach;
  const pieces = []; // [road, the points of it in view]
  for (const road of net.roads) {
    let run = [];
    for (const p of road.points) {
      if (!far(p)) { run.push(p); continue; }
      if (run.length > 1) pieces.push([road, run]);
      run = [];
    }
    if (run.length > 1) pieces.push([road, run]);
  }
  const nodes = net.nodes.filter((n) => Math.abs(n.x - x) < reach + n.half && Math.abs(n.z - z) < reach + n.half);
  const beside = (p, lat) => [p.x - p.dz * lat, p.z + p.dx * lat];
  const spot = (road, s, lat) => beside(net.sample(road, s), lat);

  const { rail } = net;
  if (rail) {
    stroke(ctx, [[rail.west, rail.z], [rail.east, rail.z]], 3, '#8d8880');
    stroke(ctx, [[rail.west, rail.z], [rail.east, rail.z]], 2.4, '#4b3a2d', [0.3, 0.5]);
  }
  for (const [road, run] of pieces) {
    polygon(ctx, [...run.map((p) => beside(p, -road.paved)), ...run.toReversed().map((p) => beside(p, net.pavedRight(road, p.s)))], COLORS.road);
  }
  for (const node of nodes) {
    const { half } = node;
    ctx.fillStyle = COLORS.road;
    ctx.fillRect(node.x - half, node.z - half, half * 2, half * 2);
    // The corners are cut round
    ctx.fillStyle = net instanceof CityNetwork ? COLORS.walk : COLORS.grass;
    for (const ex of [-1, 1]) for (const ez of [-1, 1]) {
      const across = node.arms[ez < 0 ? 'N' : 'S'].road.paved;
      const along = node.arms[ex < 0 ? 'W' : 'E'].road.paved;
      ctx.save();
      ctx.beginPath();
      ctx.rect(node.x - half - 0.3, node.z - half - 0.3, half * 2 + 0.6, half * 2 + 0.6);
      ctx.clip();
      ctx.beginPath();
      ctx.ellipse(node.x + ex * (half + 0.3), node.z + ez * (half + 0.3), half - across + 0.3, half - along + 0.3, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }
  }

  for (const [road, run] of pieces) {
    const line = (lat, color, dash, width = 0.15) => stroke(ctx, run.map((p) => beside(p, typeof lat === 'function' ? lat(p) : lat)), width, color, dash);
    const { med, lanes, oneWay, passing } = road;
    if (!road.curb) {
      line((p) => net.pavedRight(road, p.s) - road.shoulder, COLORS.white);
      line(oneWay ? med : -(med + lanes * LANE), COLORS.white);
    }
    for (let i = 1; i < lanes; i++) for (const dir of oneWay ? [1] : [1, -1]) line(dir * (med + i * LANE), COLORS.white, [3, 6]);
    if (road.accel) stroke(ctx, run.filter((p) => p.s > road.accel.from && p.s < road.accel.taper).map((p) => beside(p, med + lanes * LANE)), 0.15, COLORS.white, [1.5, 3]);
    if (!oneWay && med > 0) {
      if (road.type === 'interstate') line(0, COLORS.grass, [], med * 2 - 1.2);
      line(med, COLORS.yellow);
      line(-med, COLORS.yellow);
    } else if (!oneWay) {
      const dashed = (p) => !!passing && p.s > passing.from && p.s < passing.to;
      for (const o of [-0.19, 0.19]) for (const part of [run.filter((p) => p.s <= (passing?.from ?? Infinity)), run.filter((p) => p.s >= (passing?.to ?? Infinity))]) stroke(ctx, part.map((p) => beside(p, o)), 0.13, COLORS.yellow);
      stroke(ctx, run.filter(dashed).map((p) => beside(p, 0)), 0.18, COLORS.yellow, [3, 6]);
    }
    const seen = (s) => s >= run[0].s && s <= run.at(-1).s;
    // Stop lines, with the sign beside them
    road.ends.forEach((end, i) => {
      const dir = i ? 1 : -1;
      if (!end || (oneWay && dir < 0)) return;
      const back = net.stopSetback(end.node);
      const s = i ? road.length - back - 0.2 : back + 0.2;
      if (!seen(s)) return;
      stroke(ctx, [spot(road, s, dir * (road.bays ? -road.med + 0.3 : med)), spot(road, s, dir * (med + lanes * LANE))], 0.5, COLORS.white);
      const [sx, sz] = spot(road, s, dir * (road.paved + 2));
      if (end.node.control === 'stop') signs.push({ type: 'stop', x: sx, z: sz });
      const light = shot.lights.find((l) => l.node === end.node && l.arm === end.arm);
      if (light) signs.push({ type: 'light', x: sx, z: sz, color: light.through, left: TrafficLights.hasArrow(end.node, end.arm) ? light.left : null });
      if (dir > 0 && road.noTurnOnRed) { const [nx, nz] = spot(road, s - 6, road.paved + 2.4); signs.push({ type: 'plate', x: nx, z: nz, text: ['NO TURN', 'ON RED'] }); }
    });
    if (oneWay && road.curb) for (let s = 25; s < road.length; s += 32) if (seen(s)) arrow(ctx, ...spot(road, s, 0), net.sample(road, s), 5, COLORS.white, 0.3);
    for (const [s, mph] of road.limits) if (seen(s + 0.5)) { const [sx, sz] = spot(road, s + 0.5, road.paved + 2.4); signs.push({ type: 'limit', x: sx, z: sz, text: mph }); }
    for (const bend of road.curves ?? []) if (seen(bend.from)) { const [sx, sz] = spot(road, bend.from, road.paved + 2.4); signs.push({ type: 'bend', x: sx, z: sz, text: bend.mph }); }
    for (const v of road.vans ?? []) if (seen(v.s)) { const p = net.sample(road, v.s); const [vx, vz] = beside(p, net.laneOffset(road, v.lane)); box(ctx, { x: vx, z: vz, heading: Math.atan2(p.dz, p.dx), length: v.length, width: 2.05, paint: '#f4f1e6' }); }
    if (road.work && seen(road.work.line)) {
      stroke(ctx, [spot(road, road.work.line, med), spot(road, road.work.line, med + lanes * LANE)], 0.5, COLORS.white);
      const [sx, sz] = spot(road, road.work.line, road.paved + 1.5);
      const { stop } = shot.paddle.find((p) => p.id === road.work.id);
      signs.push(stop ? { type: 'stop', x: sx, z: sz } : { type: 'plate', x: sx, z: sz, text: ['SLOW'], color: '#ff8a1c' });
    }
    if (road.rail && seen(road.rail.line)) {
      stroke(ctx, [spot(road, road.rail.line, 0), spot(road, road.rail.line, LANE)], 0.5, COLORS.white);
      const [sx, sz] = spot(road, road.rail.line, road.paved + 1.6);
      signs.push({ type: 'rail', x: sx, z: sz, on: shot.train });
    }
  }

  if (net instanceof CityNetwork) {
    for (const node of nodes) for (const arm of Object.keys(ARMS)) {
      const [a, b] = [-PAVED, PAVED].map((lat) => { const p = crosswalkPoint(node, arm, lat); return [p.x, p.z]; });
      zebra(ctx, a, b, ARMS[arm].x, ARMS[arm].z, 2.8);
    }
    const { bay } = net;
    const p = net.sample(bay.road, bay.from);
    if (!far(p)) {
      stroke(ctx, [[bay.from, bay.left], [bay.to, bay.left], [bay.to, bay.right], [bay.from, bay.right], [bay.from, bay.left]].map(([s, lat]) => spot(bay.road, s, lat)), 0.25, COLORS.blue);
      for (const s of bay.cars) { const [cx, cz] = spot(bay.road, s, bay.lat); box(ctx, { x: cx, z: cz, heading: Math.atan2(p.dz, p.dx), length: 4.5, width: 1.85, paint: '#a9b0b5' }); }
    }
  }
  return signs;
}

// ---------------------------------------------------------------- cars, people and signs

/** A car from above, with its windows, so its front is plain to see. */
function box(ctx, { x, z, heading, length, width, paint }) {
  ctx.save();
  ctx.translate(x, z);
  ctx.rotate(heading);
  ctx.fillStyle = paint ?? '#d9d4c5';
  ctx.strokeStyle = '#14181a';
  ctx.lineWidth = 0.15;
  ctx.beginPath();
  ctx.roundRect(-length / 2, -width / 2, length, width, 0.4);
  ctx.fill();
  ctx.stroke();
  ctx.fillStyle = '#14181ab0';
  const front = length > 8 ? length / 2 - 1.4 : length * 0.12; // a truck's cab is at its front
  ctx.fillRect(front, -width * 0.4, length > 8 ? 0.8 : length * 0.13, width * 0.8);
  if (length <= 8) ctx.fillRect(-length * 0.33, -width * 0.38, length * 0.08, width * 0.76);
  ctx.restore();
}

function arrow(ctx, x, z, { dx, dz }, length, color, width) {
  const tip = [x + dx * length, z + dz * length];
  stroke(ctx, [[x, z], [tip[0] - dx * width * 2, tip[1] - dz * width * 2]], width, color);
  const wing = width * 2;
  polygon(ctx, [tip, [tip[0] - dx * wing * 1.6 - dz * wing, tip[1] - dz * wing * 1.6 + dx * wing], [tip[0] - dx * wing * 1.6 + dz * wing, tip[1] - dz * wing * 1.6 - dx * wing]], color);
}

/** Which way something was going, longer when it was faster. */
function motion(ctx, { x, z, heading, length, v }) {
  if (Math.abs(v) < 0.4) return;
  const d = { dx: Math.cos(heading) * Math.sign(v), dz: Math.sin(heading) * Math.sign(v) };
  const from = length / 2 + 0.4;
  arrow(ctx, x + d.dx * from, z + d.dz * from, d, 2 + Math.min(8, Math.abs(v) * 0.5), COLORS.white, 0.45);
}

function drawScene({ ctx, shot }) {
  for (const c of shot.cones) {
    ctx.beginPath();
    ctx.arc(c.x, c.z, 0.45, 0, Math.PI * 2);
    ctx.fillStyle = '#ff7a1a';
    ctx.fill();
    ctx.lineWidth = 0.15;
    ctx.strokeStyle = COLORS.white;
    ctx.stroke();
  }
  for (const c of shot.cars) { box(ctx, c); motion(ctx, c); }
  for (const m of shot.movers) { box(ctx, { ...m, paint: m.what === 'a train' ? '#c9781c' : '#8a5a33' }); motion(ctx, m); }
  for (const p of shot.people) {
    ctx.beginPath();
    ctx.arc(p.x, p.z, 0.6, 0, Math.PI * 2);
    ctx.fillStyle = '#ffe14d';
    ctx.fill();
    ctx.lineWidth = 0.2;
    ctx.strokeStyle = '#14181a';
    ctx.stroke();
    motion(ctx, { ...p, length: 1.2 });
  }
}

/** Signs stay upright and the same size at any scale. */
function drawSigns({ ctx, at, flat, world }, signs) {
  const u = ctx.canvas.width / 640;
  flat();
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  const write = (text, x, y, size, color) => { ctx.font = `700 ${size * u}px "Overpass", "Helvetica Neue", Arial, sans-serif`; ctx.fillStyle = color; ctx.fillText(text, x, y); };
  const plate = (x, y, w, h, fill, edge) => { ctx.beginPath(); ctx.roundRect(x - (w * u) / 2, y - (h * u) / 2, w * u, h * u, 4 * u); ctx.fillStyle = fill; ctx.fill(); ctx.lineWidth = 2 * u; ctx.strokeStyle = edge; ctx.stroke(); };
  for (const sign of signs) {
    const [x, y] = at(sign.x, sign.z);
    if (x < -20 || y < -20 || x > ctx.canvas.width + 20 || y > ctx.canvas.height + 20) continue;
    if (sign.type === 'stop') {
      polygon(ctx, Array.from({ length: 8 }, (_, i) => { const a = Math.PI / 8 + (i * Math.PI) / 4; return [x + Math.cos(a) * 25 * u, y + Math.sin(a) * 25 * u]; }), COLORS.white);
      polygon(ctx, Array.from({ length: 8 }, (_, i) => { const a = Math.PI / 8 + (i * Math.PI) / 4; return [x + Math.cos(a) * 22.5 * u, y + Math.sin(a) * 22.5 * u]; }), '#b5121b');
      write('STOP', x, y + u, 15, COLORS.white);
    } else if (sign.type === 'light') {
      const arms = sign.left ? [-13, 13] : [0];
      plate(x, y, sign.left ? 58 : 32, 32, '#14181a', COLORS.white);
      arms.forEach((o, i) => {
        const color = LIGHTS[sign.left && !i ? sign.left : sign.color];
        if (sign.left && !i) { write('←', x + o * u, y, 26, color); return; }
        ctx.beginPath();
        ctx.arc(x + o * u, y, 10 * u, 0, Math.PI * 2);
        ctx.fillStyle = color;
        ctx.fill();
      });
    } else if (sign.type === 'limit') {
      plate(x, y, 38, 44, COLORS.white, '#14181a');
      write('LIMIT', x, y - 12 * u, 10, '#14181a');
      write(sign.text, x, y + 7 * u, 24, '#14181a');
    } else if (sign.type === 'bend') {
      plate(x, y, 46, 40, '#ffc20e', '#14181a');
      write('CURVE', x, y - 10 * u, 11, '#14181a');
      write(sign.text, x, y + 7 * u, 21, '#14181a');
    } else if (sign.type === 'plate') {
      plate(x, y, 66, sign.text.length * 16 + 10, sign.color ?? COLORS.white, '#14181a');
      sign.text.forEach((t, i) => write(t, x, y + (i - (sign.text.length - 1) / 2) * 15 * u, 13, '#14181a'));
    } else if (sign.type === 'rail') {
      plate(x, y, 58, 32, '#14181a', COLORS.white);
      for (const o of [-13, 13]) { ctx.beginPath(); ctx.arc(x + o * u, y, 9 * u, 0, Math.PI * 2); ctx.fillStyle = sign.on ? '#ff3b30' : '#5a2320'; ctx.fill(); }
    }
  }
  world();
}

/** The path, the car, and a red ring where it happened. */
function drawStudent({ ctx, shot }) {
  const { x, z, dx, dz, trail } = shot;
  stroke(ctx, trail, 0.75, '#0b3a52');
  stroke(ctx, trail, 0.45, COLORS.path);
  box(ctx, { x, z, heading: Math.atan2(dz, dx), length: CAR.length, width: CAR.width, paint: COLORS.white });
  // The yellow roof sign of a driving school
  stroke(ctx, [[x - dz * 0.55, z + dx * 0.55], [x + dz * 0.55, z - dx * 0.55]], 0.5, '#ffc20e');
  ctx.beginPath();
  ctx.arc(x, z, 3.6, 0, Math.PI * 2);
  ctx.lineWidth = 0.5;
  ctx.strokeStyle = COLORS.red;
  ctx.stroke();
}
