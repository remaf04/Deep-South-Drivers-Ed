// What the streets of every city here are put together from: sidewalk slabs, brick buildings with shops, WALK signs.
// Nothing here is made while the file loads, since world.js and downtown.js both build with it.
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { ARMS, crosswalkPoint, CURB, LEVEL } from './city.js';
import { glowing } from './nightview.js';
import { Blocks, SHOP_H, Storefronts, trimSheet } from './storefronts.js';
import { canvasTexture, edgeShade, lambert, random, WEAR } from './surfaces.js';
import { paint } from './vehicles.js';
import { addMesh, signText, yawTowards } from './world.js';

const matrix = new THREE.Matrix4();
const ZERO = new THREE.Matrix4().makeScale(0, 0, 0);

/** Instanced copies of one shape; poses: [{ x, y, z, yaw, scale, color }]. */
export function instances(scene, g, material, poses) {
  const mesh = new THREE.InstancedMesh(g, material, poses.length);
  const turn = new THREE.Quaternion();
  const up = new THREE.Vector3(0, 1, 0);
  poses.forEach(({ x, y = LEVEL, z, yaw = 0, scale = 1, color }, i) => {
    mesh.setMatrixAt(i, matrix.compose(new THREE.Vector3(x, y, z), turn.setFromAxisAngle(up, yaw), new THREE.Vector3(scale, scale, scale)));
    if (color) mesh.setColorAt(i, new THREE.Color(color));
  });
  mesh.castShadow = mesh.receiveShadow = true;
  mesh.computeBoundingSphere();
  scene.add(mesh);
  return mesh;
}

/** One slab of a sidewalk; its picture repeats. */
export function concrete() {
  const slab = canvasTexture(128, 128, (ctx, cw, ch) => {
    ctx.fillStyle = '#c3c0b6';
    ctx.fillRect(0, 0, cw, ch);
    ctx.strokeStyle = '#a19e94';
    ctx.lineWidth = 2;
    ctx.strokeRect(0, 0, cw, ch);
  });
  slab.wrapS = slab.wrapT = THREE.RepeatWrapping;
  return slab;
}

/**
 * Concrete sidewalks over whole blocks, with the dark along each curb. blocks: { x0, x1, z0, z1, r: [[across, along], ...]
 * how round the corners are: southeast, southwest, northwest, northeast }.
 */
export function pavements(scene, blocks, level) {
  const slabs = [];
  const gutters = [];
  for (const { x0, x1, z0, z1, r } of blocks) {
    const corners = [[x1, z1, -1, -1], [x0, z1, 1, -1], [x0, z0, 1, 1], [x1, z0, -1, 1]];
    const rim = [];
    const outline = [];
    corners.forEach(([x, z, sx, sz], n) => {
      const [rx, rz] = r[n];
      for (let k = 0; k <= 7; k++) {
        const angle = (n + k / 7) * (Math.PI / 2);
        const [c, s] = [Math.cos(angle), Math.sin(angle)];
        const [cx, cz] = [x + sx * rx, z + sz * rz];
        outline.push(new THREE.Vector2(cx + c * rx, -(cz + s * rz)));
        for (const [far, u] of [[0.5, 1], [-0.02, 0.5]]) rim.push([cx + c * (rx + far), cz + s * (rz + far), u, 0.5]);
      }
    });
    rim.push(rim[0], rim[1]);
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(rim.flatMap(([x, z]) => [x, level + 0.012, z]), 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(rim.flatMap(([, , u, v]) => [u, v]), 2));
    const index = [];
    for (let i = 2; i < rim.length; i += 2) index.push(i - 2, i - 1, i, i - 1, i + 1, i);
    gutters.push(g.setIndex(index));
    slabs.push(new THREE.ExtrudeGeometry(new THREE.Shape(outline.reverse()), { depth: CURB, bevelEnabled: false }).rotateX(-Math.PI / 2).translate(0, level, 0));
  }
  const slab = concrete();
  slab.repeat.set(1 / 1.6, 1 / 1.6);
  addMesh(scene, mergeGeometries(slabs), lambert('#ffffff', { map: slab }));
  addMesh(scene, mergeGeometries(gutters), edgeShade());
}
const BRICKS = ['#c47a5e', '#ddb189', '#e9dabd', '#b3604c', '#d6cab6', '#b7977a', '#d8916c', '#cdb99c']; // walls upstairs
const STONES = ['#e2d5bb', '#cfa585', '#d9c9a8', '#c98f73', '#e6dfd0', '#c8b496']; // and at street level
const FLOOR = 3.5;

/**
 * Brick buildings with shops at street level, all of a town in a few draws. names: of the shops, sixteen; level: height of the sidewalk.
 * Returns { building(x0, x1, z0, z1, floors, streets, name, base = level), finish(scene) }; streets: the arms (N, E, S, W) of the sides with shops.
 */
export function brickwork(names, level, rnd, solids) {
  // One tile is a 4 m bay of one floor. Two window styles; vertex colours give the brick.
  const windows = (ctx, style, W, H) => {
      const [w, h] = [128, 112];
      ctx.scale(W / w, H / h);
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(0, 0, w, h);
      ctx.fillStyle = 'rgba(0,0,0,0.12)';
      ctx.fillRect(0, h - 6, w, 6);
      for (const x of style ? [14, 72] : [30]) {
        const ww = style ? 42 : 68;
        ctx.fillStyle = '#d9d0be';
        ctx.fillRect(x - 4, 18, ww + 8, 72);
        ctx.fillStyle = '#a89f8e';
        ctx.fillRect(x - 6, 84, ww + 12, 6);
        ctx.fillStyle = '#5b7180';
        ctx.fillRect(x, 22, ww, 60);
        const sky = ctx.createLinearGradient(0, 22, 0, 60);
        sky.addColorStop(0, '#c3d6e0');
        sky.addColorStop(1, '#5b7180');
        ctx.fillStyle = sky;
        ctx.fillRect(x, 22, ww, 38);
        ctx.fillStyle = 'rgba(240,230,208,0.75)'; // curtains
        for (const s of [0, 1]) { ctx.beginPath(); ctx.moveTo(x + s * ww, 22); ctx.lineTo(x + ww * (s ? 0.66 : 0.34), 22); ctx.quadraticCurveTo(x + ww * (s ? 0.78 : 0.22), 50, x + ww * (s ? 0.88 : 0.12), 82); ctx.lineTo(x + s * ww, 82); ctx.fill(); }
        ctx.fillStyle = '#f2ede2';
        ctx.fillRect(x + ww / 2 - 2, 22, 4, 60);
        ctx.fillRect(x, 48, ww, 3);
        ctx.fillStyle = 'rgba(0,0,0,0.28)'; // the shadow of the wall over it
        ctx.fillRect(x, 22, ww, 5);
      }
  };
  // The light that comes out of them at night: some windows upstairs, most shops
  const upstairs = (ctx, style, W, H) => {
      const pick = random(40 + style);
      ctx.fillStyle = '#000';
      ctx.fillRect(0, 0, W, H);
      for (let i = 0; i < 64; i++) {
        for (const x of style ? [14, 72] : [30]) {
          if (pick() > 0.3) continue;
          const ww = style ? 42 : 68;
          ctx.fillStyle = ['#ffcf87', '#ffe0ae', '#e8b46a', '#bcd0e8'][Math.floor(pick() * 4)];
          ctx.fillRect((i % 8) * 128 + x, (i >> 3) * 112 + 22, ww, 60);
          ctx.fillStyle = '#000';
          ctx.fillRect((i % 8) * 128 + x + ww / 2 - 2, (i >> 3) * 112 + 22, 4, 60);
        }
      }
  };
  const blocks = new Blocks();
  const [plainA, plainB, flat, bricks] = ['tileA', 'tileB', 'stucco', 'brick'].map((wear) => blocks.as(WEAR[wear]));
  const fronts = new Storefronts(names.map((name) => ({ name })), (shops) => ({ blocks, sheet: trimSheet(shops, windows, upstairs) }));
  let shop = 0;
  const building = (x0, x1, z0, z1, floors, streets, name = null, base = level) => {
    const top = base + SHOP_H + floors * FLOOR;
    const tint = BRICKS[Math.floor(rnd() * BRICKS.length)];
    const b = rnd() < 0.5 ? plainA : plainB;
    const sides = { S: [x0, z1, x1, z1], N: [x1, z0, x0, z0], E: [x1, z1, x1, z0], W: [x0, z0, x0, z1] };
    for (const [arm, [ax, az, bx, bz]] of Object.entries(sides)) {
      const long = Math.hypot(bx - ax, bz - az);
      const n = [ARMS[arm].x, 0, ARMS[arm].z];
      const ring = (lo, hi) => [[ax, lo, az], [bx, lo, bz], [bx, hi, bz], [ax, hi, az]];
      b.face(ring(base + SHOP_H, top), n, [0, 0, Math.max(1, Math.round(long / 4)), floors], tint);
      if (streets.includes(arm)) {
        const units = Math.max(1, Math.round(long / 13));
        for (let u = 0; u < units; u++) {
          const i = name ? names.indexOf(name) : shop++ % (names.length - 1);
          const at = (t) => [ax + (bx - ax) * t, az + (bz - az) * t];
          fronts.add(i, at(u / units), at((u + 1) / units), [n[0], n[2]], base, { tint: STONES[(i * 3 + floors) % STONES.length], cover: name === names.at(-1) || names[i] === 'FIRST BANK' ? null : names[i] === 'THEATRE' ? 'canopy' : i % 3 === 1 ? 'plain' : 'striped' });
        }
      } else bricks.face(ring(base, base + SHOP_H), n, undefined, tint);
      // A ledge over the ground floor
      const ledge = 0.16;
      const [px, pz] = [n[0] * ledge, n[2] * ledge];
      const [y0, y1] = [base + SHOP_H - 0.1, base + SHOP_H + 0.12];
      flat.face([[ax + px, y0, az + pz], [bx + px, y0, bz + pz], [bx + px, y1, bz + pz], [ax + px, y1, az + pz]], n, undefined, '#efe5cf');
      flat.face([[ax + px, y1, az + pz], [bx + px, y1, bz + pz], [bx, y1, bz], [ax, y1, az]], [0, 1, 0], undefined, '#efe5cf');
      flat.face([[ax, y0, az], [bx, y0, bz], [bx + px, y0, bz + pz], [ax + px, y0, az + pz]], [0, -1, 0], undefined, '#c9bea6');
      // Parapet
      const [ox, oz] = [n[0] * 0.25, n[2] * 0.25];
      flat.face([[ax + ox, top - 0.3, az + oz], [bx + ox, top - 0.3, bz + oz], [bx + ox, top + 0.7, bz + oz], [ax + ox, top + 0.7, az + oz]], n, [0, 0, 1, 1], '#e4dcc9');
      flat.face([[ax + ox, top + 0.7, az + oz], [bx + ox, top + 0.7, bz + oz], [bx, top + 0.7, bz], [ax, top + 0.7, az]], [0, 1, 0], [0, 0, 1, 1], '#e4dcc9');
    }
    flat.face([[x0, top + 0.4, z1], [x1, top + 0.4, z1], [x1, top + 0.4, z0], [x0, top + 0.4, z0]], [0, 1, 0], [0, 0, 1, 1], '#6b6864');
    solids.push({ x: (x0 + x1) / 2, z: (z0 + z1) / 2, hx: (x1 - x0) / 2, hz: (z1 - z0) / 2, height: top - base, base, what: 'a building' });
  };
  return { building, finish(scene) { scene.add(...blocks.meshes(fronts.sheet.material)); fronts.finish(scene); } };
}
export const DARK = new THREE.Color('#171a1c');

/** WALK signs at both ends of each crosswalk, facing the people across the street. Returns show(flash), for whenever a light changes. */
export function walkSigns(scene, net, nodes, solids) {
  const steel = [];
  const signs = []; // { node, arm, matrix }
  const frame = new THREE.Object3D();
  const place = (g, color) => paint(g, color).applyMatrix4(frame.matrixWorld);
  for (const node of nodes) {
    for (const arm of 'NESW') {
      for (const side of [-1, 1]) {
        const at = crosswalkPoint(node, arm, side * (node.arms[arm].road.paved + 0.95), 1.9);
        const back = crosswalkPoint(node, arm, 0, 1.9);
        frame.position.set(at.x, node.h + CURB, at.z);
        frame.rotation.y = yawTowards(back.x - at.x, back.z - at.z);
        frame.updateMatrixWorld();
        steel.push(place(new THREE.CylinderGeometry(0.05, 0.06, 2.9, 6).translate(0, 1.45, 0), '#2b3a34'), place(new THREE.BoxGeometry(0.8, 0.56, 0.2).translate(0, 2.75, 0), '#1c1f21'));
        signs.push({ node, arm, matrix: frame.matrixWorld.clone().multiply(new THREE.Matrix4().makeTranslation(0, 2.75, 0.11)) });
        solids.push({ x: at.x, z: at.z, hx: 0.07, hz: 0.07, what: 'a walk signal' });
      }
    }
  }
  addMesh(scene, mergeGeometries(steel), lambert('#ffffff', { vertexColors: true })).castShadow = true;
  const walkSign = (lines, color) => {
    const map = canvasTexture(256, 176, (ctx, w, h) => {
      ctx.fillStyle = '#0c0d0e';
      ctx.fillRect(0, 0, w, h);
      ctx.fillStyle = color;
      lines.forEach((t, i) => signText(ctx, t, w / 2, (h * (i + 1)) / (lines.length + 1) + 4, 68, w * 0.92));
    });
    const mesh = new THREE.InstancedMesh(new THREE.PlaneGeometry(0.72, 0.5), glowing(new THREE.MeshBasicMaterial({ map, toneMapped: false })), signs.length);
    signs.forEach((s, i) => mesh.setMatrixAt(i, s.matrix));
    mesh.computeBoundingSphere();
    scene.add(mesh);
    return mesh;
  };
  const walk = walkSign(['WALK'], '#f4fbff');
  const stay = walkSign(["DON'T", 'WALK'], '#ff7a1c');
  return (flash) => {
    signs.forEach((s, i) => {
      const now = net.lights.walk(s.node, s.arm);
      walk.setMatrixAt(i, now === 'walk' ? s.matrix : ZERO);
      stay.setMatrixAt(i, now === 'stop' || (now === 'clear' && flash) ? s.matrix : ZERO);
    });
    walk.instanceMatrix.needsUpdate = stay.instanceMatrix.needsUpdate = true;
  };
}