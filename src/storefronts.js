// Shops at street level: windows set back in the wall with goods behind the glass, awnings and canopies over the
// sidewalk, and a sign that stands out. All shops of a scene share two pictures and a handful of meshes.
import * as THREE from 'three';
import { measureWindows, shopRooms } from './interiors.js';
import { glowing, litAtNight, whenNight } from './nightview.js';
import { signText } from './world.js';
import { canvasTexture, lambert, random, streetwork, walls, WEAR } from './surfaces.js';

const DEEP = 0.42; // m that the glass lies behind the wall
const CLOTH = ['#9c3a2e', '#2f6b4d', '#2f5585', '#b9812f', '#7a3f55', '#3d6f73'];
const WOOD = ['#6b4230', '#2f5141', '#33496b', '#7b5a36', '#5a2f35', '#4a4f55'];
const GOODS = ['#c8553d', '#e0a33e', '#5c8d6a', '#4f7aa8', '#d9c7a3', '#a35c7a', '#f0e6d2', '#6d5a49'];
/** What stands in the window. */
const KINDS = { DINER: 'tables', COFFEE: 'tables', BBQ: 'tables', BAKERY: 'shelves', BOOKS: 'shelves', PHARMACY: 'shelves', HARDWARE: 'shelves', RECORDS: 'shelves', PAWN: 'shelves', BARBER: 'tables', TAILOR: 'figures', SHOES: 'shelves', THEATRE: 'posters', FLORIST: 'plants', SCHOOL: 'posters', PIZZA: 'tables', 'DMV OFFICE': 'posters', 'FIRST BANK': 'posters', BURGERS: 'tables', WINGS: 'tables', DONUTS: 'tables', 'PEACH CAFE': 'tables', "MAE'S DINER": 'tables', SALON: 'posters', NAILS: 'posters', 'TAX HELP': 'posters', 'HOME & GARDEN': 'plants' };
/** Where a shop's pictures are in its tile of 512 x 256 px: [x, y, w, h]. */
const TILE = { sign: [0, 0, 512, 62], left: [0, 66, 214, 190], door: [218, 66, 76, 190], right: [298, 66, 214, 190] };

/** The inside of a shop as it shows through one window. bare: for a back wall, without frame and glass. */
function display(ctx, [x, y, w, h], kind, pick, dark, bare = false) {
  ctx.save();
  ctx.beginPath();
  ctx.rect(x, y, w, h);
  ctx.clip();
  const room = ctx.createLinearGradient(0, y, 0, y + h);
  const tones = dark ? ['#ffdf9f', '#e2a85c', '#8a5a2c'] : ['#a99a86', '#7d7062', '#4d443b'];
  tones.forEach((c, i) => room.addColorStop(i / 2, c));
  ctx.fillStyle = room;
  ctx.fillRect(x, y, w, h);
  ctx.fillStyle = dark ? '#fff3cf' : '#efe3c6'; // lamps on the ceiling
  for (let k = 0; k < 4; k++) ctx.fillRect(x + w * (0.08 + k * 0.24), y + h * 0.1, w * 0.12, 4);
  const shade = (c) => { ctx.fillStyle = c; if (dark) ctx.globalAlpha = 0.45; };
  const floor = y + h * 0.95;
  if (kind === 'shelves') {
    for (let row = 0; row < 3; row++) {
      const top = y + h * (0.42 + row * 0.2);
      for (let a = x + 8; a < x + w - 12;) {
        const [across, tall] = [5 + pick() * 11, h * (0.07 + pick() * 0.09)];
        shade(GOODS[Math.floor(pick() * GOODS.length)]);
        ctx.fillRect(a, top - tall, across, tall);
        a += across + 1 + (pick() < 0.15 ? 12 : 0);
      }
      shade('#3c2f25');
      ctx.fillRect(x + 5, top, w - 10, 3);
    }
  } else if (kind === 'figures') {
    for (const at of [0.2, 0.5, 0.8]) { // tailor's dummies
      const m = x + w * at;
      shade(GOODS[Math.floor(pick() * GOODS.length)]);
      ctx.beginPath(); ctx.moveTo(m - 17, y + h * 0.38); ctx.quadraticCurveTo(m, y + h * 0.3, m + 17, y + h * 0.38); ctx.lineTo(m + 11, y + h * 0.6); ctx.lineTo(m + 20, y + h * 0.84); ctx.lineTo(m - 20, y + h * 0.84); ctx.lineTo(m - 11, y + h * 0.6); ctx.fill();
      shade('#d8c7ae');
      ctx.beginPath(); ctx.ellipse(m, y + h * 0.26, 7, 10, 0, 0, 7); ctx.fill();
      shade('#2c241e');
      ctx.fillRect(m - 1.5, y + h * 0.84, 3, h * 0.12);
    }
  } else if (kind === 'plants') {
    for (let k = 0; k < 26; k++) {
      const [a, b] = [x + pick() * w, y + h * (0.45 + pick() * 0.42)];
      shade(pick() < 0.55 ? '#4f7f43' : ['#d9637f', '#e6b13d', '#efe6ee', '#9a5fb0'][Math.floor(pick() * 4)]);
      ctx.beginPath(); ctx.arc(a, b, 6 + pick() * 9, 0, 7); ctx.fill();
    }
    shade('#7c4b31');
    for (let k = 0; k < 5; k++) ctx.fillRect(x + w * (0.05 + k * 0.2), floor - 22, w * 0.12, 22);
  } else if (kind === 'posters') {
    for (let k = 0; k < 4; k++) {
      shade(GOODS[Math.floor(pick() * GOODS.length)]);
      ctx.fillRect(x + w * (0.05 + k * 0.24), y + h * 0.3, w * 0.18, h * 0.42);
      shade('#f3ead7');
      ctx.fillRect(x + w * (0.075 + k * 0.24), y + h * 0.6, w * 0.13, 5);
    }
  } else {
    for (const at of [0.22, 0.72]) { // tables, and people at some of them
      const m = x + w * at;
      shade('#3a2c22');
      ctx.fillRect(m - 26, y + h * 0.7, 52, 5); ctx.fillRect(m - 2, y + h * 0.7, 4, h * 0.25);
      for (const s of [-1, 1]) {
        shade(pick() < 0.6 ? GOODS[Math.floor(pick() * GOODS.length)] : '#5b4a3c');
        ctx.beginPath(); ctx.roundRect(m + s * 32 - 9, y + h * 0.52, 18, h * 0.3, 7); ctx.fill();
        shade('#6d4c38');
        ctx.beginPath(); ctx.arc(m + s * 32, y + h * 0.46, 8, 0, 7); ctx.fill();
      }
    }
  }
  ctx.globalAlpha = 1;
  if (!dark && !bare) { // the bright street in the glass
    ctx.fillStyle = 'rgba(226,240,250,0.13)';
    for (const [a, b] of [[0.05, 0.22], [0.3, 0.07], [0.62, 0.16]]) { ctx.beginPath(); ctx.moveTo(x + w * (a + 0.2), y); ctx.lineTo(x + w * (a + b + 0.2), y); ctx.lineTo(x + w * (a + b - 0.12), y + h); ctx.lineTo(x + w * (a - 0.12), y + h); ctx.fill(); }
  }
  ctx.restore();
  if (bare) return;
  // Frame and glazing bars
  ctx.strokeStyle = dark ? '#000' : '#e6dcc8';
  ctx.lineWidth = 5;
  ctx.strokeRect(x + 2.5, y + 2.5, w - 5, h - 5);
  ctx.lineWidth = 3;
  ctx.beginPath();
  if (w > 100) { ctx.moveTo(x + w / 2, y); ctx.lineTo(x + w / 2, y + h); }
  ctx.moveTo(x, y + h * 0.22); ctx.lineTo(x + w, y + h * 0.22);
  ctx.stroke();
}

/** The pictures of up to sixteen shops on 2048 x 1024 px. rooms: their windows are back walls, see interiors.js. */
function drawShops(shops, dark, ctx, W, H, rooms = false) {
    ctx.fillStyle = dark ? '#000' : '#6b5a4a';
    ctx.fillRect(0, 0, W, H);
    shops.forEach(({ name, cloth, wide = 11 }, i) => {
      const pick = random(300 + i * 7);
      ctx.save();
      ctx.translate((i % 4) * 512, Math.floor(i / 4) * 256);
      const [, , w, h] = TILE.sign;
      if (!dark) { ctx.fillStyle = cloth; ctx.fillRect(0, 0, w, h); ctx.strokeStyle = '#f3e6c4'; ctx.lineWidth = 2; ctx.strokeRect(5, 5, w - 10, h - 10); }
      ctx.save();
      const squeeze = (w / wide) / h; // px per metre across over px per metre up, for letters of the right width
      ctx.scale(squeeze, 1);
      ctx.fillStyle = dark ? '#ffe9c0' : '#fff6e0';
      signText(ctx, name, w / 2 / squeeze, h * 0.53, h * 0.72, (w * 0.92) / squeeze);
      ctx.restore();
      const closed = dark && i % 5 === 3;
      if (closed) ctx.globalAlpha = 0.25;
      for (const part of ['left', 'right', 'door']) display(ctx, TILE[part], part === 'door' ? 'none' : KINDS[name] ?? 'shelves', pick, dark, rooms && part !== 'door');
      if (!dark) { // the door's own frame, panel and handle
        const [x, y, a, b] = TILE.door;
        ctx.fillStyle = WOOD[i % WOOD.length];
        ctx.fillRect(x, y, 9, b); ctx.fillRect(x + a - 9, y, 9, b); ctx.fillRect(x, y, a, 8); ctx.fillRect(x, y + b * 0.24, a, 7); ctx.fillRect(x, y + b * 0.8, a, b * 0.2);
        ctx.fillStyle = '#d8c48c';
        ctx.fillRect(x + a - 18, y + b * 0.52, 4, 22);
      }
      ctx.restore();
    });
}
const sheetOf = (shops, dark) => canvasTexture(2048, 1024, (ctx, W, H) => drawShops(shops, dark, ctx, W, H));

// The trim sheet of a whole street: the shops on its upper half, and under them the two styles of windows upstairs
const SIDE = 2048;
const [TILE_W, TILE_H] = [512, 448]; // px of one bay of windows by day
const share = ([x, y, w, h]) => [x / SIDE, 1 - (y + h) / SIDE, w / SIDE, h / SIDE];
const TILES = [0, 1].map((k) => [share([k * 1024 + 256, 1024 + 224, TILE_W, TILE_H]), share([k * 1024, 1024, 1024, 896]), 8]);

/**
 * One picture for everything on a street but the glass. windows: draws one bay by day (ctx, style, w, h); lights: eight by
 * eight of them at night. Returns { material, glass(mesh) }: glass() gives the shop windows theirs from the same picture.
 */
export function trimSheet(shops, windows, lights) {
  const shared = { value: null };
  const draw = (dark) => canvasTexture(SIDE, SIDE, (ctx) => {
    drawShops(shops, dark, ctx, SIDE, SIDE / 2, true);
    for (const k of [0, 1]) {
      ctx.save();
      ctx.beginPath();
      ctx.rect(k * 1024, 1024, 1024, 896);
      ctx.clip();
      ctx.translate(k * 1024, 1024);
      if (dark) lights(ctx, k, 1024, 896);
      else for (const x of [-1, 0, 1]) for (const y of [-1, 0, 1]) { // its neighbors all round, so that it can repeat
        ctx.save();
        ctx.translate(256 + x * TILE_W, 224 + y * TILE_H);
        windows(ctx, k, TILE_W, TILE_H);
        ctx.restore();
      }
      ctx.restore();
    }
  });
  const day = draw(false);
  shared.value = day;
  const [dark, darkness] = [{ value: day }, { value: 0 }];
  const lit = () => { if (dark.value === day) dark.value = draw(true); return dark.value; };
  whenNight((on) => { darkness.value = on ? 1 : 0; if (on) lit(); });
  return {
    material: streetwork({ day: shared, dark, darkness }, TILES), day, lit,
    /** From a place on the shops' own picture to one on this. */
    uv: ([u0, v0, u1, v1]) => [u0, 0.5 + v0 / 2, u1, 0.5 + v1 / 2],
  };
}

/** Glass by day: the goods behind it, and the sky in it. */
function pane(map) {
  const material = new THREE.MeshStandardMaterial({ map, roughness: 0.08, metalness: 0 });
  material.onBeforeCompile = (shader) => {
    shader.fragmentShader = shader.fragmentShader.replace('#include <lights_physical_fragment>', '#include <lights_physical_fragment>\nmaterial.specularColorBlended = vec3(0.13);');
  };
  return material;
}

/** Collects quads. corners: bottom left, bottom right, top right, top left as seen from outside. */
export class Batch {
  constructor() { Object.assign(this, { position: [], normal: [], uv: [], color: [], index: [] }); }

  face(corners, n, [u0, v0, u1, v1] = [0, 0, 1, 1], tint = '#ffffff') {
    const k = this.position.length / 3;
    this.position.push(...corners.flat());
    const { r, g, b } = tones.get(tint) ?? tones.set(tint, new THREE.Color(tint)).get(tint);
    for (let i = 0; i < 4; i++) { this.normal.push(...n); this.color.push(r, g, b); }
    this.uv.push(u0, v0, u1, v0, u1, v1, u0, v1);
    this.index.push(k, k + 1, k + 2, k, k + 2, k + 3);
  }

  /** The mesh of it all, casting shadows. */
  mesh(material) {
    const g = new THREE.BufferGeometry();
    for (const [name, size] of [['position', 3], ['normal', 3], ['uv', 2], ['color', 3]]) g.setAttribute(name, new THREE.Float32BufferAttribute(this[name], size));
    g.setIndex(this.index);
    const mesh = new THREE.Mesh(g, material);
    mesh.castShadow = mesh.receiveShadow = true;
    return mesh;
  }
}
const tones = new Map();

const PLOT = 180; // m
/** Quads for streetwork() in squares of a town, so that only those in view are drawn. */
export class Blocks {
  constructor() { this.plots = new Map(); }

  /** Something to give to Storefronts or to call face() on. wear: of WEAR; place: moves its uv. */
  as(wear, place = (uv) => uv) {
    return { face: (corners, n, uv = [0, 0, 1, 1], tint = '#ffffff') => {
      const [x, z] = [0, 2].map((k) => Math.floor((corners[0][k] + corners[2][k]) / 2 / PLOT));
      const key = `${x}|${z}`;
      if (!this.plots.has(key)) this.plots.set(key, Object.assign(new Batch(), { wear: [] }));
      const plot = this.plots.get(key);
      plot.face(corners, n, place(uv), tint);
      plot.wear.push(wear, wear, wear, wear);
    } };
  }

  meshes(material) {
    return [...this.plots.values()].map((plot) => {
      const mesh = plot.mesh(material);
      mesh.geometry.setAttribute('sheetUv', mesh.geometry.attributes.uv);
      mesh.geometry.setAttribute('wear', new THREE.Float32BufferAttribute(plot.wear, 1));
      return mesh;
    });
  }
}

/**
 * A wall to build on: from a to b [x, z] at height base, n facing out [x, z]. Its helpers take u (m along the wall, to
 * the right as seen from the street), y (m up) and o (m out from the wall).
 */
class Wall {
  constructor(batch, [ax, az], [bx, bz], n, base) {
    Object.assign(this, { batch, n, long: Math.hypot(bx - ax, bz - az) });
    const [ux, uz] = [(bx - ax) / this.long, (bz - az) / this.long];
    this.at = (u, y, o) => [ax + ux * u + n[0] * o, base + y, az + uz * u + n[1] * o];
    this.out = [n[0], 0, n[1]];
    this.along = [ux, 0, uz];
    this.back = [-ux, 0, -uz];
  }

  flat(u0, u1, y0, y1, o, tint, batch = this.batch, uv = undefined) {
    const { at } = this;
    if (u1 - u0 > 0.001 && y1 - y0 > 0.001) batch.face([at(u0, y0, o), at(u1, y0, o), at(u1, y1, o), at(u0, y1, o)], this.out, uv, tint);
  }

  /** The four sides of a hole, from the wall's face back to o. */
  hole(u0, u1, y0, y1, o, tint) {
    const { at, batch } = this;
    batch.face([at(u0, y0, 0), at(u0, y0, o), at(u0, y1, o), at(u0, y1, 0)], this.along, undefined, tint);
    batch.face([at(u1, y0, o), at(u1, y0, 0), at(u1, y1, 0), at(u1, y1, o)], this.back, undefined, tint);
    batch.face([at(u0, y0, 0), at(u1, y0, 0), at(u1, y0, o), at(u0, y0, o)], [0, 1, 0], undefined, tint);
    batch.face([at(u0, y1, o), at(u1, y1, o), at(u1, y1, 0), at(u0, y1, 0)], [0, -1, 0], undefined, tint);
  }

  /** A block on the wall that stands out by o. front: false to leave its face for something else. */
  block(u0, u1, y0, y1, o, tint, front = true) {
    const { at, batch } = this;
    if (front) this.flat(u0, u1, y0, y1, o, tint);
    batch.face([at(u0, y1, o), at(u1, y1, o), at(u1, y1, 0), at(u0, y1, 0)], [0, 1, 0], undefined, tint);
    batch.face([at(u0, y0, 0), at(u1, y0, 0), at(u1, y0, o), at(u0, y0, o)], [0, -1, 0], undefined, tint);
    batch.face([at(u1, y0, o), at(u1, y0, 0), at(u1, y1, 0), at(u1, y1, o)], this.along, undefined, tint);
    batch.face([at(u0, y0, 0), at(u0, y0, o), at(u0, y1, o), at(u0, y1, 0)], this.back, undefined, tint);
  }

  /** Cloth on a frame: a slope with a scalloped edge hanging off it. */
  awning(u0, u1, y, out, tint, striped) {
    const { at, batch } = this;
    const [drop, edge] = [0.62, 0.24];
    const count = striped ? 2 * Math.round((u1 - u0) / 1.1) + 1 : 1;
    const slant = Math.hypot(out, drop);
    const up = [this.out[0] * (drop / slant), out / slant, this.out[2] * (drop / slant)];
    for (let k = 0; k < count; k++) {
      const [a, b] = [u0 + ((u1 - u0) * k) / count, u0 + ((u1 - u0) * (k + 1)) / count];
      const c = k % 2 ? '#f1e8d4' : tint;
      batch.face([at(a, y - drop, out), at(b, y - drop, out), at(b, y, 0.02), at(a, y, 0.02)], up, undefined, c);
      batch.face([at(a, y - drop - edge, out), at(b, y - drop - edge, out), at(b, y - drop, out), at(a, y - drop, out)], this.out, undefined, c);
    }
    batch.face([at(u0, y, 0.01), at(u1, y, 0.01), at(u1, y - drop - 0.01, out - 0.01), at(u0, y - drop - 0.01, out - 0.01)], up.map((v) => -v), undefined, '#6b6055'); // from below
    for (const [u, n, order] of [[u0, this.back, [0, 1, 2, 2]], [u1, this.along, [1, 0, 2, 2]]]) {
      const corners = [at(u, y - drop, 0.02), at(u, y - drop, out), at(u, y, 0.02)];
      batch.face(order.map((i) => corners[i]), n, undefined, tint);
    }
  }
}

const HEAD = 2.75; // m to the top of the windows
export const SHOP_H = 4.2;

/**
 * Every shop of a scene. shops: { name, wide }, sixteen at most; wide: m across the sign. On a street with a trim sheet of
 * its own, street(shops): { blocks, sheet }, everything but the glass goes there.
 */
export class Storefronts {
  constructor(shops, street = null) {
    this.shops = shops.map((s, i) => ({ cloth: CLOTH[(i * 5 + 1) % CLOTH.length], ...s }));
    const { blocks, sheet } = street?.(this.shops) ?? {};
    this.sheet = sheet;
    this.walls = blocks?.as(WEAR.stucco) ?? new Batch();
    this.glass = new Batch();
    this.signs = blocks?.as(WEAR.sheet) ?? new Batch();
  }

  uv(i, part) {
    const [x, y, w, h] = TILE[part];
    const [a, b] = [(i % 4) * 512, Math.floor(i / 4) * 256];
    const own = [(a + x) / 2048, 1 - (b + y + h) / 1024, (a + x + w) / 2048, 1 - (b + y) / 1024];
    return this.sheet?.uv(own) ?? own;
  }

  /**
   * The street side of shop i, from a to b. tint: of the wall; tall: m that the wall goes up; sign: [bottom, top];
   * or null; cover: 'striped', 'plain' (awnings), 'canopy' or null.
   */
  add(i, a, b, n, base, { tint = '#d9cdb6', tall = SHOP_H, sign = [3.08, 4.02], cover = 'striped' } = {}) {
    const wall = new Wall(this.walls, a, b, n, base);
    const w = wall.long;
    const { cloth, wide } = this.shops[i];
    const frame = WOOD[i % WOOD.length];
    const [door, pier, low] = [0.95, Math.min(0.5, w * 0.04), 0.52]; // half the door; piers; height of the sill
    const side = w / 2 - door - pier * 2;
    const bays = Math.max(1, Math.round(side / 5));
    const holes = [[w / 2 - door, w / 2 + door, 0.06, 'door']];
    for (const [from, part] of [[pier, 'left'], [w / 2 + door + pier, 'right']]) {
      const bay = (side + pier * 0.4) / bays;
      for (let k = 0; k < bays; k++) holes.push([from + k * bay, from + (k + 1) * bay - pier * 0.4, low, part]);
    }
    holes.sort((p, q) => p[0] - q[0]);
    let u = 0;
    for (const [u0, u1, y0, part] of holes) {
      wall.flat(u, u0, 0, HEAD, 0, tint);
      if (part === 'door') wall.flat(u0, u1, 0, y0, 0, '#b9b2a4'); // the step
      else { wall.flat(u0, u1, 0, y0 - 0.08, 0, frame); wall.block(u0 - 0.05, u1 + 0.05, y0 - 0.08, y0, 0.08, '#e6dcc8'); }
      wall.hole(u0, u1, y0, HEAD, -DEEP, part === 'door' ? frame : '#d9cdb6');
      wall.flat(u0, u1, y0, HEAD, -DEEP, '#ffffff', this.glass, this.uv(i, part));
      u = u1;
    }
    wall.flat(u, w, 0, HEAD, 0, tint);
    wall.flat(0, w, HEAD, tall, 0, tint);
    const across = Math.min(w - 0.5, wide ?? 11);
    if (sign) wall.block((w - across) / 2, (w + across) / 2, ...sign, 0.14, cloth, false);
    if (sign) wall.flat((w - across) / 2, (w + across) / 2, ...sign, 0.14, '#ffffff', this.signs, this.uv(i, 'sign'));
    if (cover === 'canopy') wall.block(0.1, w - 0.1, sign[0] - 0.24, sign[0] - 0.08, 1.5, cloth);
    else if (cover) wall.awning(0.25, w - 0.25, sign[0] - 0.02, 1.25, cloth, cover === 'striped');
  }

  finish(scene) {
    const { sheet } = this;
    const day = sheet?.day ?? sheetOf(this.shops, false);
    let dark = null;
    const lit = () => (dark ??= lambert('#ffffff', { map: day, emissive: '#ffffff', emissiveMap: sheet?.lit() ?? sheetOf(this.shops, true), emissiveIntensity: 0.8 }));
    const glass = this.glass.mesh(pane(day));
    if (sheet) {
      const door = (TILE.door[2] + 1) / SIDE;
      measureWindows(glass.geometry, ([u0, , u1]) => u1 - u0 > door);
      shopRooms(glass.material, 'map');
      litAtNight(glass, () => shopRooms(lit(), 'emissiveMap'));
      scene.add(glass);
      return;
    }
    const signs = this.signs.mesh(lambert('#ffffff', { map: day }));
    litAtNight(glass, lit);
    litAtNight(signs, () => glowing(lit().clone()));
    scene.add(this.walls.mesh(walls('stucco', '#ffffff', { vertexColors: true })), glass, signs);
  }
}
