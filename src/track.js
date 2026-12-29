// Railroad track along any curve: a gravel bed, timber ties, steel rails and what stands beside them. The curve runs along
// the middle of the track at the height of the road it crosses; the rails are RAIL.over above that.
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { sidesOf } from './batching.js';
import { canvasTexture, lambert, random } from './surfaces.js';

/** m, and colors in hex. */
export const TRACK = {
  bed: { top: 3.8, bottom: 5.4, high: 0.4, fringe: 0.75, stone: '#6f6a63', rust: '#8a5a3e' }, // fringe: where gravel thins out into the grass
  tie: { long: 2.6, wide: 0.22, high: 0.15, pitch: 0.55, tones: ['#3b322b', '#2b241f'], proud: 0.027 }, // proud: above the gravel
  rail: { gauge: 1.435, over: 0.03, high: 0.168, base: 0.14, head: 0.072, rust: '#5a3b2a', steel: '#9ea4ab', metalness: 0.85, roughness: 0.25 },
  plate: { long: 0.34, wide: 0.19, tone: '#2a211c' },
  near: 180, // m within which every tie and plate is there; farther off a picture of them is
  clips: 45, // m within which the clips on the plates are
  weeds: 90,
  panel: { long: 2.44, tone: '#34322f' }, // m of road to each crossing panel
};
const TIE_TOP = TRACK.rail.over - TRACK.rail.high; // all heights are from the curve
export const BED_TOP = TIE_TOP - TRACK.tie.proud;
export const BED_FOOT = BED_TOP - TRACK.bed.high;

/** Crushed stone: gray, brown and nearly white pieces with dark gaps. The alpha says how ragged the edge is. */
function gravel() {
  const map = canvasTexture(512, 512, (ctx, w, h) => {
    const rnd = random(1862);
    ctx.fillStyle = '#4b463f'; ctx.fillRect(0, 0, w, h);
    for (let i = 0; i < 5200; i++) {
      const [x, y, r] = [rnd() * w, rnd() * h, 3 + rnd() * 5.5];
      const v = 0.62 + rnd() * 0.75;
      const [a, b, c] = rnd() < 0.14 ? [138, 106, 84] : rnd() < 0.2 ? [150, 147, 141] : [111, 106, 99];
      const turn = rnd() * 3;
      const outline = Array.from({ length: 5 }, (_, k) => [Math.cos(turn + k * 1.257) * r * (0.7 + rnd() * 0.5), Math.sin(turn + k * 1.257) * r * (0.55 + rnd() * 0.5)]);
      for (const dx of [0, x < 10 ? w : x > w - 10 ? -w : 0]) for (const dy of [0, y < 10 ? h : y > h - 10 ? -h : 0]) {
        for (const [off, k] of [[1.6, 0.4], [0, 1]]) {
          ctx.fillStyle = `rgb(${a * v * k},${b * v * k},${c * v * k})`;
          ctx.beginPath(); for (const [px, py] of outline) ctx.lineTo(x + dx + px + off, y + dy + py + off); ctx.fill();
        }
        if (!dx && !dy) continue;
      }
    }
  });
  map.wrapS = map.wrapT = THREE.RepeatWrapping;
  return map;
}

/** Ties from a distance, one to a repeat, with gravel between them, and the bumps they make. */
function tiePicture(bumps) {
  const { long, wide, pitch, tones } = TRACK.tie;
  const map = canvasTexture(256, 64, (ctx, w, h) => { // across the track, along it
    const rnd = random(12);
    ctx.fillStyle = bumps ? '#8080ff' : '#665f56'; ctx.fillRect(0, 0, w, h);
    if (!bumps) for (let i = 0; i < 500; i++) { const v = 70 + rnd() * 70; ctx.fillStyle = `rgb(${v},${v * 0.95},${v * 0.88})`; ctx.fillRect(rnd() * w, rnd() * h, 3, 2); }
    const deep = (h * wide) / pitch;
    const [y0, y1] = [(h - deep) / 2, (h + deep) / 2];
    if (bumps) { ctx.fillStyle = '#80d0c0'; ctx.fillRect(0, y0 - 3, w, 5); ctx.fillStyle = '#8030c0'; ctx.fillRect(0, y1 - 2, w, 5); return; }
    ctx.fillStyle = tones[1]; ctx.fillRect(0, y0, w, deep);
    for (let i = 0; i < 60; i++) { ctx.fillStyle = `rgba(140,122,104,${rnd() * 0.18})`; ctx.fillRect(rnd() * w, y0 + rnd() * deep, 20 + rnd() * 60, 1); }
    ctx.fillStyle = TRACK.plate.tone;
    for (const side of [-1, 1]) ctx.fillRect(w * (0.5 + (side * TRACK.rail.gauge) / 2 / long) - 16, y0 + 3, 32, deep - 6);
  });
  if (bumps) map.colorSpace = THREE.NoColorSpace;
  map.wrapT = THREE.RepeatWrapping;
  return map;
}

/** Timber with a grain, split at the ends. White: each tie brings its own color. */
const timber = () => canvasTexture(256, 32, (ctx, w, h) => {
  const rnd = random(33);
  ctx.fillStyle = '#e6e6e6'; ctx.fillRect(0, 0, w, h);
  for (let i = 0; i < 90; i++) { ctx.fillStyle = rnd() < 0.5 ? `rgba(0,0,0,${rnd() * 0.4})` : `rgba(255,240,220,${rnd() * 0.5})`; ctx.fillRect(rnd() * w - 30, rnd() * h, 20 + rnd() * 110, 1 + rnd()); }
  for (const x of [0, w - 26]) for (let i = 0; i < 5; i++) { ctx.fillStyle = 'rgba(0,0,0,0.6)'; ctx.fillRect(x + rnd() * 6, 3 + rnd() * (h - 6), 20, 1.4); }
});

/** Rubber with a tread, laid in timber: seams, bolts and the dust of tires. */
const rubber = () => {
  const map = canvasTexture(256, 256, (ctx, w, h) => {
    const rnd = random(8);
    ctx.fillStyle = '#ffffff'; ctx.fillRect(0, 0, w, h);
    ctx.fillStyle = 'rgba(0,0,0,0.3)';
    for (let y = 6; y < h; y += 12) for (let x = (y % 24 ? 6 : 12); x < w; x += 24) ctx.fillRect(x, y, 13, 4);
    for (let i = 0; i < 500; i++) { ctx.fillStyle = `rgba(${rnd() < 0.5 ? '0,0,0' : '210,190,160'},${rnd() * 0.3})`; ctx.fillRect(rnd() * w, rnd() * h, 2 + rnd() * 18, 1 + rnd() * 3); }
    ctx.fillStyle = '#000'; ctx.fillRect(0, 0, 5, h); ctx.fillRect(w - 5, 0, 5, h);
    ctx.fillStyle = '#555'; for (const x of [22, w - 22]) for (const y of [30, h - 30]) { ctx.beginPath(); ctx.arc(x, y, 6, 0, 7); ctx.fill(); }
  });
  return map;
};

/** A cross-section [[lateral, height]] drawn along the curve. frames: [{ x, y, z, rx, rz, s }]. */
function sweep(frames, outline, closed = false) {
  const [position, uv, index] = [[], [], []];
  const n = outline.length;
  for (const f of frames) for (const [k, [lat, up]] of outline.entries()) { position.push(f.x + f.rx * lat, f.y + up, f.z + f.rz * lat); uv.push(k / n, f.s); }
  for (let i = 0; i + 1 < frames.length; i++) for (let k = 0; k < (closed ? n : n - 1); k++) {
    const [a, b, c, d] = [i * n + k, i * n + ((k + 1) % n), (i + 1) * n + k, (i + 1) * n + ((k + 1) % n)];
    index.push(a, b, c, b, d, c);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(position, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(index);
  const flat = g.toNonIndexed(); // every face as flat as rolled steel
  flat.computeVertexNormals();
  return flat;
}

/**
 * curve: a THREE.Curve. options: { groundAt(x, z): height of the ground; crossings: [{ s, half }] where a road goes over it,
 * m along the curve and to each side; bare(x, z): no weeds here; mile: the milepost at its start }.
 * Adds it to the scene. Returns { update(position), length, at(s): { x, y, z, rx, rz }, posts: [{ x, z }] }.
 */
export function createRailroadTrack(scene, curve, { groundAt, crossings = [], bare = () => false, mile = 70.4, seed = 1862 } = {}) {
  const { bed, tie, rail, plate, near, panel } = TRACK;
  const length = curve.getLength();
  const [p, t, tone] = [new THREE.Vector3(), new THREE.Vector3(), new THREE.Color()];
  const at = (s) => {
    const u = Math.min(1, Math.max(0, s / length));
    curve.getPointAt(u, p);
    curve.getTangentAt(u, t);
    const flat = Math.hypot(t.x, t.z);
    return { x: p.x, y: p.y, z: p.z, rx: -t.z / flat, rz: t.x / flat, yaw: Math.atan2(-t.z, t.x), s }; // rx, rz: to the right
  };
  const along = (step) => Array.from({ length: Math.ceil(length / step) + 1 }, (_, i) => at(Math.min(length, i * step)));
  const rnd = random(seed);
  const crossed = (s, more = 0) => crossings.some((c) => Math.abs(s - c.s) < c.half + more);
  const middle = at(length / 2);
  const whole = (g, material, reach) => { // one piece, drawn while any of it is within reach
    const mesh = new THREE.Mesh(g, material);
    mesh.receiveShadow = true;
    mesh.userData.still = { x: middle.x, z: middle.z, r: length / 2, to: reach };
    scene.add(mesh);
    return mesh;
  };

  // ---- the bed: vertex colors carry rust under the rails, darker slopes and, in their alpha, how thickly the gravel lies
  const half = rail.gauge / 2;
  const foot = bed.bottom / 2;
  const columns = [ // [from the middle, height or null for the ground, brightness, rust, thickness]
    [foot + bed.fringe, null, 0.72, 0, 0], [foot, null, 0.62, 0, 1], [(foot + bed.top / 2) / 2, 0.5, 0.7, 0, 1], [bed.top / 2, 0, 0.95, 0, 1],
    [half + 0.42, 0, 1, 0.1, 1], [half, 0, 0.9, 0.75, 1], [half - 0.36, 0, 0.94, 0.3, 1], [0, 0, 0.86, 0.45, 1],
  ];
  const across = [...columns.map(([lat, ...o]) => [-lat, ...o]), ...columns.slice(0, -1).reverse()];
  const [position, color, uv, index] = [[], [], [], []];
  const frames = along(4);
  const [stone, rust] = [new THREE.Color('#ffffff'), new THREE.Color(bed.rust).multiplyScalar(2.6)];
  for (const f of frames) for (const [lat, fall, bright, stain, thick] of across) {
    const [x, z] = [f.x + f.rx * lat, f.z + f.rz * lat];
    const ground = groundAt(x, z);
    const slope = Math.max(f.y + BED_FOOT, Math.min(f.y + BED_TOP, ground)); // lower down than its foot the ground is hidden by it
    const y = fall === null ? ground + (crossed(f.s, 2.5) ? -0.2 : thick ? 0.02 : 0.03) : fall ? (f.y + BED_TOP + slope) / 2 : f.y + BED_TOP;
    position.push(x, y, z);
    const patch = 0.9 + 0.2 * rnd();
    tone.copy(stone).lerp(rust, stain * (0.5 + 0.5 * rnd())).multiplyScalar(bright * patch);
    color.push(tone.r, tone.g, tone.b, thick);
    uv.push(lat / 2.4, f.s / 2.4);
  }
  const n = across.length;
  for (let i = 0; i + 1 < frames.length; i++) for (let k = 0; k + 1 < n; k++) {
    const [a, b, c, d] = [i * n + k, i * n + k + 1, (i + 1) * n + k, (i + 1) * n + k + 1];
    index.push(a, c, b, b, c, d);
  }
  const mound = new THREE.BufferGeometry();
  for (const [name, data, size] of [['position', position, 3], ['color', color, 4], ['uv', uv, 2]]) mound.setAttribute(name, new THREE.Float32BufferAttribute(data, size));
  mound.setIndex(index);
  mound.computeVertexNormals();
  if (mound.attributes.normal.getY(n * 2 + 7) < 0) { mound.setIndex(index.flatMap((_, i) => (i % 3 ? [] : [index[i], index[i + 2], index[i + 1]]))); mound.computeVertexNormals(); }
  const stones = lambert('#ffffff', { map: gravel(), vertexColors: true, transparent: true, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1 });
  stones.onBeforeCompile = (shader) => { // the last stones lie one by one in the grass
    shader.fragmentShader = shader.fragmentShader.replace('#include <color_fragment>', `#include <color_fragment>
      diffuseColor.a = vColor.a > 0.99 ? 1.0 : smoothstep(0.32, 0.5, vColor.a * 0.95 + (texture2D(map, vMapUv * 0.37).g - 0.15) * 0.9 - 0.12);`);
  };
  whole(mound, stones, 900).renderOrder = -1;

  // ---- rails: an I-beam, rusty but for the top, which the wheels keep bright
  const { high, base, head, over } = rail;
  const [b, h, w] = [base / 2, head / 2, 0.009];
  const beam = [[-b, 0], [-b, 0.014], [-w, 0.034], [-w, high - 0.04], [-h, high - 0.032], [-h, high - 0.004], [h, high - 0.004], [h, high - 0.032], [w, high - 0.04], [w, 0.034], [b, 0.014], [b, 0]];
  const crown = [[-h, high - 0.01], [-h * 0.7, high], [h * 0.7, high], [h, high - 0.01]];
  const steps = along(8);
  const both = (outline) => mergeGeometries([-1, 1].map((side) => sweep(steps, outline.map(([lat, up]) => [side * (half + h) + lat, over - high + up]))));
  const casts = whole(both(beam), lambert(rail.rust), 700);
  casts.castShadow = true;
  whole(both(crown), new THREE.MeshStandardMaterial({ color: rail.steel, metalness: rail.metalness, roughness: rail.roughness }), 900);

  // ---- ties, plates and clips near by, one instance to a tie
  const spots = [];
  for (let s = tie.pitch / 2; s < length; s += tie.pitch) {
    const [yaw, shift, lift, dark] = [(rnd() - 0.5) * 0.06, (rnd() - 0.5) * 0.1, (rnd() - 0.5) * 0.014, rnd()];
    if (!crossed(s, -0.3)) spots.push({ ...at(s), turn: yaw, shift, lift, dark });
  }
  const [matrix, turn, spot, one] = [new THREE.Matrix4(), new THREE.Quaternion(), new THREE.Vector3(), new THREE.Vector3(1, 1, 1)];
  const up = new THREE.Vector3(0, 1, 0);
  const tones = tie.tones.map((c) => new THREE.Color(c));
  const refreshers = [];
  /** Copies near the camera only. place(o, i): puts o's matrix in matrix and its color in tone; false to skip it. */
  const nearby = (g, material, list, reach, place, casting = false) => {
    const most = Math.min(list.length, Math.ceil((list.length * 2 * (reach + 12)) / length) + 8);
    const mesh = new THREE.InstancedMesh(g, material, Math.max(1, most));
    mesh.setColorAt(0, tone.set('#ffffff'));
    mesh.count = 0;
    mesh.castShadow = casting;
    mesh.receiveShadow = true;
    mesh.boundingSphere = new THREE.Sphere(new THREE.Vector3(), reach + 12);
    mesh.userData.moves = mesh.userData.stays = true;
    scene.add(mesh);
    refreshers.push((from) => {
      mesh.count = 0;
      for (const o of list) {
        if (mesh.count === most) break;
        if (Math.hypot(o.x - from.x, o.z - from.z) > reach + 8) continue;
        place(o);
        mesh.setMatrixAt(mesh.count, matrix);
        mesh.setColorAt(mesh.count++, tone);
      }
      mesh.visible = mesh.count > 0;
      mesh.boundingSphere.center.set(from.x, middle.y, from.z);
      mesh.instanceMatrix.needsUpdate = mesh.instanceColor.needsUpdate = true;
    });
  };
  const box = (l, hi, d, x = 0, y = 0, z = 0) => sidesOf(new THREE.BoxGeometry(l, hi, d), [0, 1, 2, 4, 5]).translate(x, y, z); // nobody sees it from below
  const lay = (jitter) => (o) => {
    turn.setFromAxisAngle(up, o.yaw + (jitter ? o.turn : 0));
    spot.set(o.x + (jitter ? o.rx * o.shift : 0), o.y + TIE_TOP + (jitter ? o.lift : 0), o.z + (jitter ? o.rz * o.shift : 0));
    matrix.compose(spot, turn, one);
    if (jitter) tone.copy(tones[0]).lerp(tones[1], o.dark).multiplyScalar(1.25); else tone.set('#ffffff');
  };
  // Local x runs along the track, z across it
  const log = box(tie.wide, tie.high, tie.long, 0, -tie.high / 2);
  const { uv: grain, position: where } = log.attributes;
  for (let i = 0; i < grain.count; i++) grain.setXY(i, where.getZ(i) / tie.long + 0.5, where.getX(i) / tie.wide + 0.5 + where.getY(i) * 2);
  nearby(log, lambert('#ffffff', { map: timber() }), spots, near, lay(true));
  const sides = [-1, 1].map((side) => side * (half + h));
  nearby(mergeGeometries(sides.map((z) => box(plate.wide, 0.018, plate.long, 0, 0.009, z))), lambert(plate.tone), spots, near, lay(false));
  nearby(mergeGeometries(sides.flatMap((z) => [-1, 1].flatMap((k) => [
    box(0.07, 0.035, 0.07, 0, 0.034, z + k * (b + 0.012)), box(0.026, 0.05, 0.026, 0.06 * k, 0.04, z + k * (b + 0.045)),
  ]))), lambert('#1f1915'), spots, TRACK.clips, lay(false));

  // ---- the same from farther off: a flat strip with a picture of them
  const pictures = new THREE.MeshLambertMaterial({ map: tiePicture(false), normalMap: tiePicture(true), polygonOffset: true, polygonOffsetFactor: -1 });
  const piece = 40;
  for (let from = 0; from < length - 1; from += piece) {
    const ends = [from, Math.min(length, from + piece)].map(at);
    const g = sweep(ends, [[-tie.long / 2, TIE_TOP - 0.004], [tie.long / 2, TIE_TOP - 0.004]]);
    const { uv: strip } = g.attributes;
    for (let i = 0; i < strip.count; i++) strip.setXY(i, strip.getX(i) * 2, strip.getY(i) / tie.pitch);
    const mid = at(Math.min(length, from + piece / 2));
    const mesh = new THREE.Mesh(g, pictures);
    mesh.receiveShadow = true;
    mesh.userData.still = { x: mid.x, z: mid.z, r: piece / 2, from: near - 12, to: 560 };
    scene.add(mesh);
  }

  // ---- weeds where the gravel ends
  const weeds = [];
  for (let s = 1; s < length; s += 0.55 + rnd() * 1.5) for (const side of [-1, 1]) {
    if (rnd() < 0.35 || crossed(s, 2.5)) continue;
    const f = at(s + rnd());
    const lat = side * (foot - 0.35 + rnd() ** 2 * 1.1);
    const [x, z] = [f.x + f.rx * lat, f.z + f.rz * lat];
    if (!bare(x, z)) weeds.push({ x, z, y: Math.max(groundAt(x, z), f.y + BED_FOOT + (Math.abs(lat) < foot ? 0.1 : 0)) - 0.02, turn: rnd() * 6.3, size: 0.55 + rnd() * 0.9, dry: rnd() });
  }
  const blades = [];
  for (let k = 0; k < 9; k++) { // a tuft: blades that lean out from one spot
    const [a, tall, lean] = [k * 0.7 + rnd() * 0.5, 0.22 + rnd() * 0.24, 0.06 + rnd() * 0.16];
    const [c, d] = [Math.cos(a), Math.sin(a)];
    blades.push(-d * 0.018, 0, c * 0.018, d * 0.018, 0, -c * 0.018, c * lean, tall, d * lean);
  }
  const tuft = new THREE.BufferGeometry();
  tuft.setAttribute('position', new THREE.Float32BufferAttribute(blades, 3));
  tuft.setAttribute('normal', new THREE.Float32BufferAttribute(Array.from({ length: blades.length }, (_, i) => (i % 3 === 1 ? 1 : 0)), 3)); // lit like the ground
  const [green, straw] = [new THREE.Color('#6f7f3c'), new THREE.Color('#b19a5c')];
  nearby(tuft, lambert('#ffffff', { side: THREE.DoubleSide }), weeds, TRACK.weeds, (o) => {
    matrix.compose(spot.set(o.x, o.y, o.z), turn.setFromAxisAngle(up, o.turn), new THREE.Vector3(o.size, o.size, o.size));
    tone.copy(green).lerp(straw, o.dry ** 2);
  });

  // ---- panels where a road goes over, level with it, with a gap beside each rail for the wheels' flanges
  const slabs = [];
  const flange = 0.065;
  const inner = half - flange;
  const outer = half + head + 0.02;
  for (const c of crossings) {
    const many = Math.max(1, Math.ceil((c.half * 2) / panel.long));
    const long = (c.half * 2) / many;
    for (let k = 0; k < many; k++) {
      const f = at(c.s - c.half + (k + 0.5) * long);
      for (const [from, to] of [[-inner, inner], [outer, outer + 0.62], [-outer - 0.62, -outer]]) {
        slabs.push(box(long - 0.012, 0.2, to - from, 0, 0.018 - 0.1, (from + to) / 2).rotateY(f.yaw).translate(f.x, f.y, f.z));
      }
      for (const z of sides) slabs.push(box(long, 0.02, head + 0.17, 0, -0.012, z).rotateY(f.yaw).translate(f.x, f.y, f.z)); // the dark gaps
    }
  }
  if (slabs.length) whole(mergeGeometries(slabs), new THREE.MeshStandardMaterial({ color: panel.tone, map: rubber(), roughness: 0.88 }), 260);

  // ---- mileposts, a tenth of a mile apart
  const posts = [];
  for (let s = 70; s < length - 20; s += 160.9) if (!crossed(s, 14)) posts.push({ ...at(s), mile: (mile + s / 1609.34).toFixed(1) });
  const words = canvasTexture(512, 128, (ctx, W, H) => posts.slice(0, 8).forEach((o, i) => {
    ctx.fillStyle = '#e8b81c'; ctx.fillRect((i * W) / 8, 0, W / 8, H);
    ctx.fillStyle = '#111'; ctx.font = '700 34px Arial, Helvetica, sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    const [whole, tenth] = o.mile.split('.');
    ctx.fillText(whole, ((i + 0.5) * W) / 8, H * 0.32); ctx.fillText(`.${tenth}`, ((i + 0.5) * W) / 8, H * 0.7);
  }));
  const [plates, stakes] = [[], []];
  posts.forEach((o, i) => {
    const lat = foot + 0.9;
    [o.x, o.z] = [o.x + o.rx * lat, o.z + o.rz * lat];
    const y = groundAt(o.x, o.z);
    stakes.push(new THREE.BoxGeometry(0.07, 1.7, 0.07).translate(0, 0.85, 0).rotateY(o.yaw).translate(o.x, y - 0.1, o.z));
    for (const face of [-1, 1]) {
      const g = new THREE.PlaneGeometry(0.26, 0.5).translate(0, 1.32, 0.045).rotateY((face * Math.PI) / 2 + o.yaw).translate(o.x, y, o.z);
      for (let k = 0; k < 4; k++) g.attributes.uv.setX(k, ((i % 8) + g.attributes.uv.getX(k)) / 8);
      plates.push(g);
    }
  });
  if (posts.length) {
    whole(mergeGeometries(stakes), lambert('#d9c25a'), 260);
    whole(mergeGeometries(plates), lambert('#ffffff', { map: words }), 200);
  }

  let last = null;
  return {
    length, at, posts,
    /** Every few metres of driving: which ties, plates and weeds are near. */
    update(from) {
      if (last && Math.hypot(from.x - last.x, from.z - last.z) < 6) return;
      last = { x: from.x, z: from.z };
      for (const refresh of refreshers) refresh(from);
    },
  };
}
