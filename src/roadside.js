// What stands along the highways: guardrails, overhead interstate signs, mile markers and billboards.
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { inSquares } from './batching.js';
import { DEER_ZONES } from './hazards.js';
import { CROSSOVER } from './stops.js';
import { canvasTexture, edgeShade, lambert, random } from './surfaces.js';
import { reflective } from './nightview.js';
import { paint } from './vehicles.js';

const GAP = 3.81; // m from post to post
const ATLANTA_BARRIER = [2186, 2408]; // m of the interstate with concrete instead, see atlanta.js
const RAIL = 0.95; // m from the pavement to a guardrail's face
const PIECE = 52; // posts in one piece
const SECTION = 400; // m, squares of them drawn or skipped together

/** A canvas texture as part of something bigger: 0..1 of a plane onto cell [x, y] of a grid. */
function cell(g, [x, y], [cols, rows]) {
  const { uv } = g.attributes;
  for (let i = 0; i < uv.count; i++) uv.setXY(i, (x + uv.getX(i)) / cols, 1 - (y + 1 - uv.getY(i)) / rows);
  return g;
}
const still = (mesh, x, z, r) => { mesh.userData.still = { x, z, r }; return mesh; };
/** lat metres right of a road's middle at s, turned so that +z faces drivers who travel along dir. */
function pose(net, road, s, lat, dir = 1) {
  const p = net.sample(road, s);
  const [x, z] = [p.x - p.dz * lat, p.z + p.dx * lat];
  return { x, z, y: net.height(x, z), yaw: Math.atan2(-p.dx * dir, -p.dz * dir), along: -Math.atan2(p.dz, p.dx) };
}

// ---------------------------------------------------------------- guardrails

/** Where guardrails run: [{ road, side, from, to }]. side: 1 right, -1 left, 0 between the two halves of the interstate. */
export function railRuns(net) {
  const runs = [];
  const add = (road, side, from, to) => {
    let start = null;
    const end = (s) => { if (start !== null && s - start > GAP * 6) runs.push({ road, side, from: start, to: s }); start = null; };
    for (let s = from; s <= to; s += GAP) {
      const { work } = road;
      const shut = (work && side !== -1 && s > work.from - 10 && s < work.end + 30)
        || DEER_ZONES.some((zone) => zone.road === road.id && s > zone.from - 70 && s < zone.to + 90)
        || (!side && road.id === 'interstate' && s > ATLANTA_BARRIER[0] - 6 && s < ATLANTA_BARRIER[1] + 6)
        || (road.rail && Math.abs(s - road.rail.s) < 45)
        || (!side && road.id === CROSSOVER.road && s > CROSSOVER.from - 4 && s < CROSSOVER.to + 4)
        || [...net.land.spans, net.land.tunnel].some((o) => o.road === road && s > o.from - 5 && s < o.to + 5)
        || net.stops.some((o) => o.road === road && o.side === side && Math.abs(s - o.s) < o.half + 34);
      const { x, z } = pose(net, road, s, side && (side > 0 ? net.pavedRight(road, s) + 1.2 : -road.paved - 1.2));
      const crowded = side && net.near(x, z).some((hit) => hit.road !== road && hit.out < 5.5);
      if (shut || crowded) end(s); else start ??= s;
    }
    end(to);
  };
  const { interstate } = net.road;
  for (const side of [1, -1, 0]) add(interstate, side, 36, interstate.length - 42);
  // The outside of bends on the other roads
  for (const road of net.route) {
    if (road === interstate || road.med > 0) continue;
    let bend = null;
    const flush = () => { if (bend) add(road, bend.side, Math.max(30, bend.from - 18), Math.min(road.length - 30, bend.to + 18)); bend = null; };
    for (const { s, k } of road.points) {
      const side = Math.abs(k) > 1 / 230 ? -Math.sign(k) : 0;
      if (bend && side !== bend.side) flush();
      if (side) { bend ??= { side, from: s }; bend.to = s; }
    }
    flush();
    // And wherever the land falls away behind the ditch
    for (const side of [1, -1]) {
      let from = null;
      const done = (s) => { if (from !== null && s - from > 24 && !runs.some((r) => r.road === road && r.side === side && r.from < s + 12 && r.to > from - 12)) add(road, side, Math.max(30, from - 14), Math.min(road.length - 30, s + 14)); from = null; };
      for (let s = 34; s < road.length - 34; s += 6) {
        const p = net.sample(road, s);
        const lat = side * (road.paved + 15);
        if (net.getTerrainHeight(p.x - p.dz * lat, p.z + p.dx * lat) < p.h - 1.7 && net.clearance(p.x - p.dz * lat, p.z + p.dx * lat) > 6) from ??= s; else done(s);
      }
      done(road.length - 34);
    }
  }
  return runs;
}

/** One length of galvanized steel, bolt to bolt. rough: how rough it is instead of its color. */
const steel = (rough) => {
  const map = canvasTexture(512, 128, (ctx, w, h) => {
    const rnd = random(19);
    ctx.fillStyle = rough ? '#5c5c5c' : '#b9bfc2';
    ctx.fillRect(0, 0, w, h);
    for (let i = 0; i < 1500; i++) { // brushed along the beam
      const v = rough ? 70 + rnd() * 90 : 150 + rnd() * 70;
      ctx.fillStyle = `rgba(${v},${v},${v + (rough ? 0 : 5)},0.22)`;
      ctx.fillRect(rnd() * w - 40, rnd() * h, 30 + rnd() * 160, 1 + rnd() * 2);
    }
    for (let i = 0; i < 26; i++) { // weather runs down it
      const [x, y, long] = [rnd() * w, rnd() * h * 0.7, 10 + rnd() * 40];
      const g = ctx.createLinearGradient(0, y, 0, y + long);
      g.addColorStop(0, rough ? 'rgba(210,210,210,0.5)' : 'rgba(120,84,58,0.34)');
      g.addColorStop(1, 'rgba(120,84,58,0)');
      ctx.fillStyle = g;
      ctx.fillRect(x, y, 1.5 + rnd() * 3, long);
    }
    ctx.fillStyle = rough ? '#c0c0c0' : '#6b7073';
    ctx.fillRect(6, 0, 2, h); // where one beam laps over the next
    for (const [x, ys] of [[18, [18, 46, 82, 110]], [40, [18, 46, 82, 110]], [w / 2, [64]]]) {
      for (const y of ys) {
        for (const [r, color] of [[7.5, rough ? '#a0a0a0' : '#7f868a'], [5.5, rough ? '#606060' : '#c3c9cc']]) {
          ctx.fillStyle = color;
          ctx.beginPath();
          ctx.ellipse(x, y, r * 0.45, r, 0, 0, 7); // the picture is stretched along the beam
          ctx.fill();
        }
      }
    }
  });
  if (rough) map.colorSpace = THREE.NoColorSpace;
  map.wrapS = THREE.RepeatWrapping;
  return map;
};

// The beam's cross-section, top to bottom: [toward the road, height]
const BEAM = [[0, 0.79], [0.015, 0.765], [0.085, 0.72], [0.085, 0.69], [0, 0.64], [0, 0.61], [0.085, 0.56], [0.085, 0.53], [0.015, 0.485], [0, 0.46]];

export function buildRails(scene, net, solids) {
  const material = new THREE.MeshStandardMaterial({ map: steel(false), roughnessMap: steel(true), vertexColors: true, metalness: 0.78, side: THREE.DoubleSide });
  const tone = new THREE.Color();
  const [rails, darks] = [[], []];
  for (const { road, side, from, to } of railRuns(net)) {
    const posts = Math.floor((to - from) / GAP);
    const lat = (s) => (side > 0 ? net.pavedRight(road, s) + RAIL : side < 0 ? -road.paved - RAIL : 0);
    for (let first = 0; first < posts; first += PIECE) {
      const last = Math.min(posts, first + PIECE);
      const position = [], uv = [], color = [], index = [];
      const dark = { position: [], uv: [], index: [] }; // on the ground below it
      let previous = 0;
      const corner = (x, y, z, u, v, c = '#ffffff') => { position.push(x, y, z); uv.push(u, v); tone.set(c); color.push(tone.r, tone.g, tone.b); };
      /** A box on the line of the rail: along and out from its middle. Two flat colors only, no bolts. */
      const block = (p, y0, y1, out, long, deep, c) => {
        const at = position.length / 3;
        for (const y of [y0, y1]) for (const [a, b] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) {
          corner(p.x + p.dx * a * long - p.dz * (p.lat + out + b * deep), p.y + y, p.z + p.dz * a * long + p.dx * (p.lat + out + b * deep), 0.3 + a * 0.02, 0.5 + b * 0.1, c);
        }
        for (const [i, j] of [[0, 1], [1, 2], [2, 3], [3, 0]]) index.push(at + i, at + i + 4, at + j, at + j, at + i + 4, at + j + 4);
        index.push(at + 4, at + 7, at + 5, at + 5, at + 7, at + 6);
      };
      for (let n = first; n <= last; n++) {
        const s = from + n * GAP;
        const p = net.sample(road, s);
        const l = lat(s);
        const ground = side ? p.h - 0.08 : p.h + 0.05;
        const spot = { x: p.x, z: p.z, dx: p.dx, dz: p.dz, y: ground, lat: l };
        const faces = side ? [side] : [1, -1]; // the median's looks both ways
        for (const [u, off] of [[0, -0.62], [1, 0.62]]) {
          const [x, z] = [p.x - p.dz * (l + off), p.z + p.dx * (l + off)];
          dark.position.push(x, net.height(x, z) + 0.035, z);
          dark.uv.push(u, 0.5);
        }
        if (n > first) { const k = (n - first) * 2; dark.index.push(k - 2, k - 1, k, k - 1, k + 1, k); }
        const row = position.length / 3;
        faces.forEach((way) => { // each end bends away and down into the ground
          const buried = Math.max(0, 1 - Math.min(n, posts - n) / 2);
          for (const [i, [out, y]] of BEAM.entries()) {
            const off = l + (side ? way * (0.16 * buried - out) : way * (0.12 + out));
            corner(p.x - p.dz * off, ground + y - buried * 0.42, p.z + p.dx * off, n + 0.5, 1 - i / (BEAM.length - 1));
          }
        });
        if (n > first) {
          for (let f = 0; f < faces.length; f++) {
            for (let i = 0; i < BEAM.length - 1; i++) {
              const [a, b] = [previous + f * BEAM.length + i, row + f * BEAM.length + i];
              index.push(a, a + 1, b, b, a + 1, b + 1);
            }
          }
        }
        previous = row;
        if (n < posts) block(spot, -0.6, 0.76, side ? side * 0.14 : 0, 0.05, side ? 0.09 : 0.11, '#a49a8c');
        if ((n === 0 || n === posts - 1) && side) block(spot, 0.1, 0.62, -side * 0.02, 0.2, 0.025, '#e8b417');
      }
      const g = new THREE.BufferGeometry();
      for (const [name, data, size] of [['position', position, 3], ['uv', uv, 2], ['color', color, 3]]) g.setAttribute(name, new THREE.Float32BufferAttribute(data, size));
      g.setIndex(index);
      g.computeVertexNormals();
      rails.push(g);
      const under = new THREE.BufferGeometry();
      under.setAttribute('position', new THREE.Float32BufferAttribute(dark.position, 3));
      under.setAttribute('uv', new THREE.Float32BufferAttribute(dark.uv, 2));
      under.setIndex(dark.index);
      darks.push(under);
    }
    for (let n = 0; n < posts; n++) {
      const s = from + (n + 0.5) * GAP;
      const at = pose(net, road, s, lat(s) + side * 0.08);
      solids.push({ x: at.x, z: at.z, hx: GAP / 2, hz: 0.1, yaw: at.along, height: 0.8, what: 'a guardrail' });
    }
  }
  if (!rails.length) return;
  // All of them in a few big sections
  for (const [list, wear, solid] of [[rails, material, true], [darks, edgeShade(), false]]) {
    for (const g of inSquares(mergeGeometries(list), SECTION)) {
      const mesh = new THREE.Mesh(g, wear);
      mesh.castShadow = mesh.receiveShadow = solid;
      const { center, radius } = g.boundingSphere;
      scene.add(still(mesh, center.x, center.z, radius));
    }
  }
}

// ---------------------------------------------------------------- overhead signs

const FONT = '"Highway Gothic", "Overpass", "Arial Narrow", Arial, Helvetica, sans-serif';
const text = (ctx, words, x, y, size, max) => {
  ctx.font = `700 ${size}px ${FONT}`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(words, x, y, max);
};

const GREEN = '#0b5a3c';
/** Over the eastbound lanes: [distance along the interstate, how far to the exit]. The interstate runs out at Peach Parkway. */
const GANTRIES = [[880, '1 MILE'], [2032, '1/4 MILE']];

function buildGantries(scene, net, solids) {
  const road = net.road.interstate;
  const map = canvasTexture(1024, 1024, (ctx, w, h) => {
    ctx.clearRect(0, 0, w, h);
    GANTRIES.forEach(([, far], i) => {
      const last = i === GANTRIES.length - 1;
      const top = i * 512;
      const plate = (x, y, pw, ph, fill, line) => {
        ctx.fillStyle = line;
        ctx.beginPath(); ctx.roundRect(x, y, pw, ph, 26); ctx.fill();
        ctx.fillStyle = fill;
        ctx.beginPath(); ctx.roundRect(x + 9, y + 9, pw - 18, ph - 18, 18); ctx.fill();
      };
      plate(700, top + 4, 304, 96, GREEN, '#fff');
      ctx.fillStyle = '#fff';
      text(ctx, 'EXIT 14', 852, top + 55, 62, 270);
      plate(10, top + 92, 1004, 412, GREEN, '#fff');
      ctx.fillStyle = '#fff';
      text(ctx, 'Peach Pkwy', 512, top + 188, 128, 900);
      text(ctx, last ? 'Georgia' : 'Georgia Welcome', 512, top + 294, 78, 900);
      if (last) {
        ctx.fillStyle = '#ffc20e';
        ctx.fillRect(30, top + 356, 964, 128);
        ctx.fillStyle = '#111';
        text(ctx, 'EXIT', 400, top + 424, 84);
        text(ctx, 'ONLY', 624, top + 424, 84);
        for (const x of [150, 874]) {
          ctx.beginPath();
          for (const [a, b] of [[-14, -50], [14, -50], [14, 4], [42, 4], [0, 52], [-42, 4], [-14, 4]]) ctx.lineTo(x + a, top + 420 + b);
          ctx.fill();
        }
      } else text(ctx, far, 512, top + 416, 104, 900);
    });
  });
  const material = reflective(lambert('#ffffff', { map, alphaTest: 0.5, emissive: '#ffffff', emissiveMap: map, emissiveIntensity: 0.12 }));
  const faces = [];
  const frame = [];
  const middle = road.med + 3.7; // over the line between the two lanes
  const [wide, tall] = [6.6, 3.3];
  const steelwork = '#8f979b';
  for (const [i, [s]] of GANTRIES.entries()) {
    const edge = net.pavedRight(road, s) + 2.4;
    const at = pose(net, road, s, edge);
    const level = net.sample(road, s).h;
    const place = (g) => g.rotateY(at.yaw).translate(at.x, level, at.z);
    // Local x runs to the driver's right, so the lanes are at negative x.
    const x = middle - edge;
    faces.push(place(cell(new THREE.PlaneGeometry(wide, tall), [0, i], [1, 2]).translate(x, 7.35, 0.32)));
    const part = (g) => frame.push(place(paint(g, steelwork)));
    const reach = -x + wide / 2;
    part(new THREE.CylinderGeometry(0.2, 0.27, 9.2, 12).translate(0, 4, 0));
    part(new THREE.CylinderGeometry(0.42, 0.42, 0.5, 12).translate(0, 0.05, 0));
    for (const y of [6.35, 8.15]) part(new THREE.CylinderGeometry(0.09, 0.09, reach, 8).rotateZ(Math.PI / 2).translate(-reach / 2, y, 0));
    const bays = 7;
    for (let k = 0; k < bays; k++) {
      const long = Math.hypot(reach / bays, 1.8);
      part(new THREE.CylinderGeometry(0.045, 0.045, long, 6).rotateZ((k % 2 ? 1 : -1) * Math.atan2(reach / bays, 1.8)).translate(-((k + 0.5) * reach) / bays, 7.25, 0));
    }
    for (const dx of [-2.2, 0, 2.2]) part(new THREE.BoxGeometry(0.1, tall * 0.92, 0.16).translate(x + dx, 7.2, 0.2));
    solids.push({ x: at.x, z: at.z, hx: 0.3, hz: 0.3, height: 8, what: 'a sign' });
    const back = new THREE.PlaneGeometry(wide, tall * 0.8).rotateY(Math.PI).translate(x, 7.02, 0.3);
    frame.push(place(paint(back, '#9aa0a3')));
  }
  const sheet = new THREE.Mesh(mergeGeometries(faces), material);
  const structure = new THREE.Mesh(mergeGeometries(frame), lambert('#ffffff', { vertexColors: true }));
  sheet.castShadow = structure.castShadow = true;
  scene.add(sheet, structure);
}

// ---------------------------------------------------------------- mile markers

const TENTH = 321.87; // m: a marker every fifth of a mile
/** [road, the mile at its start] */
const MILES = [['interstate', 55], ['us82', 112]];

function buildMarkers(scene, net, solids) {
  const list = MILES.flatMap(([id, start]) => {
    const road = net.road[id];
    const found = [];
    for (let k = 1; k * TENTH < road.length - 60; k++) {
      const s = net.land.clearOf(road, k * TENTH, 1);
      const { work } = road;
      if (!(work && s > work.from && s < work.end + 60)) found.push({ road, s, mile: (start + k * 0.2).toFixed(1) });
    }
    return found;
  });
  const [cols, rows] = [8, 2];
  const map = canvasTexture(1024, 768, (ctx, W, H) => {
    list.forEach(({ mile }, i) => {
      const [w, h] = [W / cols, H / rows];
      ctx.save();
      ctx.translate((i % cols) * w, Math.floor(i / cols) * h);
      ctx.fillStyle = '#111';
      ctx.beginPath(); ctx.roundRect(2, 2, w - 4, h - 4, 12); ctx.fill();
      ctx.fillStyle = '#f7f7f2';
      ctx.beginPath(); ctx.roundRect(8, 8, w - 16, h - 16, 8); ctx.fill();
      ctx.fillStyle = '#111';
      const [whole, tenth] = mile.split('.');
      text(ctx, 'MILE', w / 2, 46, 38, w * 0.8);
      [...whole].forEach((digit, k) => text(ctx, digit, w / 2, (whole.length > 2 ? 116 : 138) + k * (whole.length > 2 ? 70 : 88), whole.length > 2 ? 76 : 96));
      ctx.fillRect(18, h - 68, w - 36, 4);
      text(ctx, `.${tenth}`, w / 2, h - 34, 50);
      ctx.restore();
    });
  });
  const faces = [];
  const posts = [];
  list.forEach(({ road, s }, i) => {
    const at = pose(net, road, s, net.pavedRight(road, s) + 1.9);
    const place = (g) => g.rotateY(at.yaw).translate(at.x, at.y, at.z);
    faces.push(place(cell(new THREE.PlaneGeometry(0.36, 1.08), [i % cols, Math.floor(i / cols)], [cols, rows]).translate(0, 1.72, 0.05)));
    posts.push(place(paint(new THREE.BoxGeometry(0.07, 3.2, 0.04).translate(0, 0.65, 0), '#6f7a72')), place(paint(new THREE.PlaneGeometry(0.36, 1.08).rotateY(Math.PI).translate(0, 1.72, 0.03), '#9aa0a3')));
    solids.push({ x: at.x, z: at.z, hx: 0.05, hz: 0.05, what: 'a sign' });
  });
  scene.add(new THREE.Mesh(mergeGeometries(faces), reflective(lambert('#ffffff', { map, alphaTest: 0.5, emissive: '#ffffff', emissiveMap: map, emissiveIntensity: 0.12 }))),
    new THREE.Mesh(mergeGeometries(posts), lambert('#ffffff', { vertexColors: true })));
}

// ---------------------------------------------------------------- billboards

const BOARD = { w: 11, h: 5.5, foot: 5.4 };
/** Each paints itself in 1024 by 512. All of them are made up. */
const ADS = [
  (ctx) => { // boiled peanuts
    ctx.fillStyle = '#f4d58a'; ctx.fillRect(0, 0, 1024, 512);
    ctx.fillStyle = '#7a2318'; ctx.fillRect(0, 380, 1024, 132);
    ctx.fillStyle = '#b57b3c'; ctx.strokeStyle = '#7d4d20'; ctx.lineWidth = 7;
    for (const [x, y, turn] of [[150, 150, -0.5], [232, 262, 0.35], [104, 282, 0.9]]) {
      ctx.save(); ctx.translate(x, y); ctx.rotate(turn);
      ctx.beginPath(); ctx.ellipse(-34, 0, 48, 38, 0, 0.5, 5.8); ctx.ellipse(38, 0, 54, 42, 0, 3.6, 8.9); ctx.closePath(); ctx.fill(); ctx.stroke();
      ctx.lineWidth = 3;
      for (const dx of [-50, -26, 28, 52]) { ctx.beginPath(); ctx.moveTo(dx, -24); ctx.lineTo(dx + 6, 24); ctx.stroke(); }
      ctx.restore();
    }
    ctx.fillStyle = '#7a2318'; text(ctx, 'BOILED', 650, 112, 168, 680); text(ctx, 'PEANUTS', 650, 270, 168, 680);
    ctx.fillStyle = '#fff3d0'; text(ctx, 'HOT · SALTY · CAJUN', 512, 448, 88, 960);
  },
  (ctx) => { // a peach stand
    ctx.fillStyle = '#2f7f6b'; ctx.fillRect(0, 0, 1024, 512);
    for (const [x, y, r] of [[170, 300, 118], [330, 350, 100], [215, 160, 88]]) {
      const g = ctx.createRadialGradient(x - r * 0.3, y - r * 0.3, r * 0.1, x, y, r);
      g.addColorStop(0, '#ffd08a'); g.addColorStop(1, '#ea6a3a');
      ctx.fillStyle = g; ctx.beginPath(); ctx.arc(x, y, r, 0, 7); ctx.fill();
      ctx.fillStyle = '#9ccf5b'; ctx.beginPath(); ctx.ellipse(x + r * 0.35, y - r * 0.95, r * 0.42, r * 0.17, -0.5, 0, 7); ctx.fill();
    }
    ctx.fillStyle = '#fff'; text(ctx, "MISS DOT'S", 710, 118, 112, 560);
    ctx.fillStyle = '#ffd98c'; text(ctx, 'PEACHES', 710, 262, 158, 580);
    ctx.fillStyle = '#fff'; text(ctx, 'Fresh off the tree', 710, 406, 72, 560);
  },
  (ctx) => { // barbecue
    ctx.fillStyle = '#1b1614'; ctx.fillRect(0, 0, 1024, 512);
    for (let i = 0; i < 15; i++) {
      const x = i * 73;
      for (const [k, color] of [[1, '#c33a16'], [0.62, '#f08a1c'], [0.3, '#ffd34d']]) {
        ctx.fillStyle = color; ctx.beginPath(); ctx.moveTo(x - 46, 512); ctx.quadraticCurveTo(x - 34, 512 - 80 * k, x + ((i * 37) % 24) - 12, 512 - (118 + (i * 53) % 60) * k); ctx.quadraticCurveTo(x + 40, 512 - 70 * k, x + 46, 512); ctx.fill();
      }
    }
    ctx.fillStyle = '#ffe9c4'; text(ctx, "UNCLE RAY'S", 512, 84, 104, 940);
    ctx.fillStyle = '#ff7b2e'; text(ctx, 'SMOKEHOUSE BBQ', 512, 212, 136, 980);
    ctx.fillStyle = '#ffe9c4'; text(ctx, 'Low and slow since 1961', 512, 320, 62, 900);
  },
  (ctx) => { // sweet tea
    ctx.fillStyle = '#f7efe0'; ctx.fillRect(0, 0, 1024, 512);
    ctx.fillStyle = '#b8632a'; ctx.beginPath(); ctx.moveTo(108, 110); ctx.lineTo(316, 110); ctx.lineTo(290, 462); ctx.lineTo(134, 462); ctx.fill();
    ctx.fillStyle = 'rgba(255,255,255,0.45)';
    for (const [x, y, t] of [[150, 150, 0.2], [222, 172, -0.3], [172, 236, 0.5]]) { ctx.save(); ctx.translate(x, y); ctx.rotate(t); ctx.fillRect(0, 0, 62, 58); ctx.restore(); }
    ctx.fillStyle = '#ffe14a'; ctx.beginPath(); ctx.arc(312, 108, 58, 0, 7); ctx.fill();
    ctx.fillStyle = '#fff7c4'; ctx.beginPath(); ctx.arc(312, 108, 46, 0, 7); ctx.fill();
    ctx.fillStyle = '#8c2f28'; text(ctx, 'SWEET TEA', 690, 160, 156, 620);
    ctx.fillStyle = '#2d5a43'; text(ctx, 'by the gallon', 690, 292, 88, 560);
    ctx.fillStyle = '#8c2f28'; ctx.fillRect(400, 366, 580, 92);
    ctx.fillStyle = '#fff'; text(ctx, 'NEXT RIGHT, HON', 690, 414, 66, 540);
  },
  (ctx) => { // bait and tackle
    const g = ctx.createLinearGradient(0, 0, 0, 512);
    g.addColorStop(0, '#f3b25c'); g.addColorStop(0.52, '#e27f4a'); g.addColorStop(0.53, '#23566b'); g.addColorStop(1, '#123746');
    ctx.fillStyle = g; ctx.fillRect(0, 0, 1024, 512);
    ctx.fillStyle = '#d7e3a8'; ctx.beginPath(); ctx.ellipse(210, 330, 138, 58, -0.3, 0, 7); ctx.fill();
    ctx.beginPath(); ctx.moveTo(92, 366); ctx.lineTo(24, 330); ctx.lineTo(44, 440); ctx.fill();
    ctx.fillStyle = '#23566b'; ctx.beginPath(); ctx.arc(286, 292, 11, 0, 7); ctx.fill();
    ctx.fillStyle = '#fff'; text(ctx, "BIG EARL'S", 660, 122, 134, 680);
    ctx.fillStyle = '#ffe28a'; text(ctx, 'BAIT & TACKLE', 660, 262, 112, 680);
    ctx.fillStyle = '#fff'; text(ctx, 'Crickets · Minnows · Ice', 660, 404, 66, 660);
  },
  (ctx) => { // work crews
    ctx.fillStyle = '#ff8a1c'; ctx.fillRect(0, 0, 1024, 512);
    ctx.fillStyle = '#111';
    for (let x = -80; x < 1100; x += 120) for (const y of [0, 452]) { ctx.beginPath(); ctx.moveTo(x, y + 60); ctx.lineTo(x + 60, y + 60); ctx.lineTo(x + 100, y); ctx.lineTo(x + 40, y); ctx.fill(); }
    text(ctx, "SLOW DOWN, Y'ALL", 512, 180, 150, 960);
    ctx.fillStyle = '#fff'; text(ctx, 'My daddy works here', 512, 338, 96, 900);
  },
];
/** [road, distance along it, which ad]. Always on the right, for drivers on the route. */
const BILLBOARDS = [['us82', 760, 3], ['us82', 1540, 1], ['delta-hwy', 468, 0], ['pine-rd', 560, 4], ['county-12', 330, 2], ['interstate', 420, 5], ['interstate', 1392, 2], ['interstate', 1762, 1]];

/** Returns blocked(x, z): is this in front of one, where trees would hide it? */
function buildBillboards(scene, net, solids) {
  const map = canvasTexture(2048, 1536, (ctx) => {
    const rnd = random(5);
    ADS.forEach((draw, i) => {
      ctx.save();
      ctx.translate((i % 2) * 1024, Math.floor(i / 2) * 512);
      ctx.beginPath(); ctx.rect(0, 0, 1024, 512); ctx.clip();
      draw(ctx);
      for (let k = 0; k < 90; k++) { ctx.fillStyle = `rgba(${rnd() < 0.5 ? '40,30,20' : '255,250,235'},0.05)`; ctx.fillRect(rnd() * 1024, rnd() * 300, 2 + rnd() * 9, 80 + rnd() * 240); } // faded by sun and rain
      ctx.strokeStyle = 'rgba(0,0,0,0.12)'; ctx.lineWidth = 2;
      for (let x = 128; x < 1024; x += 128) { ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x, 512); ctx.stroke(); } // the seams of its sheets
      ctx.restore();
    });
  });
  const faces = [];
  const frame = [];
  const clear = [];
  const { w, h, foot } = BOARD;
  for (const [id, s, ad] of BILLBOARDS) {
    const road = net.road[id];
    const out = net.pavedRight(road, s) + 15;
    const at = pose(net, road, s, out);
    const base = net.getTerrainHeight(at.x, at.z);
    const place = (g) => g.rotateY(at.yaw - 0.16).translate(at.x, base, at.z); // turned in to the road a little
    const mid = foot + h / 2;
    faces.push(place(cell(new THREE.PlaneGeometry(w, h), [ad % 2, Math.floor(ad / 2)], [2, 3]).translate(0, mid, 0.34)));
    const bar = (g, color) => frame.push(place(paint(g, color)));
    bar(new THREE.CylinderGeometry(0.42, 0.48, foot + 2.2, 14).translate(0, foot / 2 - 0.4, -0.1), '#6f777b');
    for (const y of [foot + 0.8, foot + h - 0.9]) bar(new THREE.BoxGeometry(w - 0.6, 0.28, 0.3).translate(0, y, -0.05), '#6f777b');
    bar(new THREE.BoxGeometry(w, h, 0.12).translate(0, mid, 0.24), '#8b7d6a');
    for (const [x, y, bw, bh] of [[0, foot - 0.08, w + 0.4, 0.22], [0, foot + h + 0.08, w + 0.4, 0.22], [-w / 2 - 0.1, mid, 0.22, h], [w / 2 + 0.1, mid, 0.22, h]]) bar(new THREE.BoxGeometry(bw, bh, 0.26).translate(x, y, 0.3), '#3d4245');
    bar(new THREE.BoxGeometry(w, 0.06, 0.8).translate(0, foot - 0.32, 0.8), '#565d60'); // the catwalk
    for (let x = -w / 2 + 1; x < w / 2; x += 1.6) bar(new THREE.BoxGeometry(0.05, 0.05, 0.9).rotateX(0.5).translate(x, foot - 0.55, 0.65), '#565d60');
    solids.push({ x: at.x, z: at.z, hx: 0.45, hz: 0.45, what: 'a billboard' });
    clear.push([at.x, at.z, 9]);
    for (const [back, inward] of [[14, 2], [28, 4], [44, 5.5], [62, 7], [82, 8]]) { const q = pose(net, road, Math.max(0, s - back), out - inward); clear.push([q.x, q.z, 10]); }
  }
  const sheet = new THREE.Mesh(mergeGeometries(faces), reflective(lambert('#ffffff', { map }), 0.3));
  const structure = new THREE.Mesh(mergeGeometries(frame), lambert('#ffffff', { vertexColors: true }));
  structure.castShadow = true;
  scene.add(sheet, structure);
  return (x, z) => clear.some(([a, b, r]) => Math.hypot(a - x, b - z) < r);
}

/** Signs, markers and billboards. Returns blocked(x, z), where no tree may grow. */
export function buildRoadside(scene, net, solids) {
  buildGantries(scene, net, solids);
  buildMarkers(scene, net, solids);
  return buildBillboards(scene, net, solids);
}
