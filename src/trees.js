// Trees and bushes: crowns built up from many tufts of leaves, dark underneath and ragged at the edges, on dark bark.
import * as THREE from 'three';
import { sharing } from './corners.js';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { sunlight } from './nightview.js';
import { leafMap, random } from './surfaces.js';

const color = new THREE.Color();
const v = new THREE.Vector3();

/** Color, texture coordinates from the side each face looks to, and in the color's alpha whether it is leaves (1), bark (0) or a spray (2 to 3, see below). */
function finish(g, tone, leaves, shade = () => 1) {
  const flat = g.index ? g.toNonIndexed() : g;
  const { position, normal } = flat.attributes;
  color.set(tone);
  const colors = [];
  const uv = [];
  for (let i = 0; i < position.count; i++) {
    const k = shade(v.fromBufferAttribute(position, i));
    colors.push(color.r * k, color.g * k, color.b * k, leaves ? 1 : 0);
  }
  for (let i = 0; i < position.count; i += 3) {
    v.set(0, 0, 0);
    for (let c = 0; c < 3; c++) v.add(new THREE.Vector3().fromBufferAttribute(normal, i + c));
    const [x, y, z] = [Math.abs(v.x), Math.abs(v.y), Math.abs(v.z)];
    for (let c = i; c < i + 3; c++) {
      const [px, py, pz] = [position.getX(c), position.getY(c), position.getZ(c)];
      const [a, b] = y > x && y > z ? [px, pz] : x > z ? [pz, py] : [px, py];
      if (leaves) uv.push(a * 0.36, b * 0.36); else uv.push(a * 0.9, b * 0.12);
    }
  }
  flat.setAttribute('color', new THREE.Float32BufferAttribute(colors, 4));
  flat.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  return flat;
}

/** One tuft: a lumpy ball. fine: how round. */
function tuft([x, y, z, r, squash], tone, seed, fine, light) {
  const ball = new THREE.IcosahedronGeometry(r, fine);
  const { position, normal } = ball.attributes;
  const lump = (p) => 1 + 0.13 * Math.sin(p.x * 3.1 / r + seed) * Math.sin(p.y * 2.7 / r + seed * 1.7) + 0.09 * Math.sin(p.z * 4.3 / r + seed * 2.3);
  for (let i = 0; i < position.count; i++) {
    v.fromBufferAttribute(position, i);
    const n = v.clone().normalize();
    v.multiplyScalar(lump(v));
    position.setXYZ(i, v.x + x, v.y * squash + y, v.z + z);
    normal.setXYZ(i, n.x, n.y, n.z); // round, whatever the corners
  }
  return finish(ball, tone, true, light);
}

const SPRAY = 5; // corners of one
/** Loose leaves round a tuft: little fans at all angles, thinning out from their middle (alpha 2) to their edge (3). */
function sprays([x, y, z, r, squash], tone, rnd, count, light) {
  const [position, normal, colors, uv] = [[], [], [], []];
  color.set(tone);
  for (let k = 0; k < count; k++) {
    const out = new THREE.Vector3().setFromSphericalCoords(1, Math.acos(1 - 2 * ((k + 0.5) / count)), k * 2.4 + rnd() * 0.8);
    const middle = new THREE.Vector3(out.x * r * 0.86, out.y * r * 0.86 * squash, out.z * r * 0.86);
    const across = new THREE.Vector3(rnd() - 0.5, rnd() - 0.5, rnd() - 0.5).cross(out).normalize();
    const along = out.clone().multiplyScalar(0.8).add(new THREE.Vector3(rnd() - 0.5, rnd() * 0.4, rnd() - 0.5)).normalize();
    const size = r * (0.52 + rnd() * 0.2);
    const [du, dv] = [rnd(), rnd()];
    const rim = Array.from({ length: SPRAY }, (_, i) => {
      const a = (i / SPRAY) * 2 * Math.PI;
      const p = middle.clone().addScaledVector(across, Math.cos(a) * size).addScaledVector(along, Math.sin(a) * size * 0.8);
      return { p, u: du + Math.cos(a) * size * 0.36, w: dv + Math.sin(a) * size * 0.36, alpha: 3 };
    });
    const hub = { p: middle, u: du, w: dv, alpha: 2 };
    for (let i = 0; i < SPRAY; i++) {
      for (const c of [hub, rim[i], rim[(i + 1) % SPRAY]]) {
        const at = v.set(c.p.x + x, c.p.y + y, c.p.z + z);
        const l = light(at) * 1.04;
        position.push(at.x, at.y, at.z);
        normal.push(out.x, out.y, out.z);
        colors.push(color.r * l, color.g * l, color.b * l, c.alpha);
        uv.push(c.u, c.w);
      }
    }
  }
  const g = new THREE.BufferGeometry();
  for (const [name, data, n] of [['position', position, 3], ['normal', normal, 3], ['color', colors, 4], ['uv', uv, 2]]) g.setAttribute(name, new THREE.Float32BufferAttribute(data, n));
  return g;
}

/** A trunk: spread at the roots, tapering, and not quite straight. */
function bark(bottom, top, h, tone, sides = 8) {
  const levels = [[0, 1.75], [0.03, 1.25], [0.1, 1], [0.5, 0.5], [1, 0]]; // height, and how much of the bottom's girth
  const g = new THREE.CylinderGeometry(1, 1, 1, sides, levels.length - 1, true);
  const p = g.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const [t, share] = levels[Math.round((p.getY(i) + 0.5) * (levels.length - 1))];
    const r = top + (bottom - top) * share;
    const ridge = t < 0.05 ? 1 + 0.16 * Math.sin(Math.atan2(p.getZ(i), p.getX(i)) * 4) : 1;
    p.setXYZ(i, p.getX(i) * r * ridge + Math.sin(t * 3) * h * 0.008, t * (h + 0.5) - 0.5, p.getZ(i) * r * ridge + Math.sin(t * 4.4) * h * 0.006);
  }
  g.computeVertexNormals();
  return finish(g, tone, false, (at) => 0.72 + 0.28 * Math.min(1, at.y / h));
}
/** A limb from one point to another. */
function limb(a, b, r, tone) {
  const [from, to] = [new THREE.Vector3(...a), new THREE.Vector3(...b)];
  const line = to.clone().sub(from);
  const g = new THREE.CylinderGeometry(r * 0.55, r, line.length(), 5, 1, true)
    .applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), line.normalize())).translate(...from.add(to).multiplyScalar(0.5).toArray());
  return finish(g, tone, false, () => 0.8);
}

/**
 * wood: the trunk and limbs. tufts: [x, y, z, radius, squash, color]. from and to: the crown's lowest and highest
 * leaves, between which it goes from dark to light. afar: fewer tufts, for trees that stand by the hundred.
 */
const KINDS = {
  // Loblolly: a tall bare trunk with flat tufts up high
  pine: {
    wood: () => [bark(0.38, 0.17, 15.4, '#6d5444'), limb([0, 10, 0], [1.6, 11.2, 0.3], 0.08, '#634d41'), limb([0, 11, 0], [-1.7, 12.2, 0.6], 0.08, '#634d41')],
    from: 9.6, to: 16.6,
    tufts: [[0.1, 15.5, 0, 1.45, 0.8, '#58784a'], [0.95, 14.3, 0.7, 1.5, 0.62, '#527044'], [-1.05, 14.1, -0.5, 1.55, 0.6, '#557448'], [0.2, 13.2, -1.35, 1.5, 0.55, '#4d6a40'],
      [-1.5, 12.4, 0.8, 1.45, 0.52, '#4b673f'], [1.55, 12.2, -0.5, 1.4, 0.52, '#48633c'], [0.9, 11.3, 1.3, 1.25, 0.5, '#445e39'], [-0.7, 10.7, -1.0, 1.15, 0.5, '#435c37'],
      [-0.5, 14.7, 0.9, 1.3, 0.62, '#567648'], [0.4, 12.6, 0.2, 1.7, 0.5, '#4a663e'], [1.7, 13.3, 0.9, 1.05, 0.52, '#4e6c41'], [-1.6, 13.2, -0.9, 1.1, 0.52, '#50704a'], [-0.3, 11.5, 0.6, 1.3, 0.48, '#425a36']],
  },
  oak: {
    wood: () => [bark(0.6, 0.36, 5.4, '#5e4d41'), limb([0, 3.4, 0], [2.0, 5.8, 0.6], 0.2, '#57473c'), limb([0, 3.2, 0], [-1.9, 5.6, -0.8], 0.2, '#57473c'), limb([0, 3.8, 0], [0.2, 6.2, -1.8], 0.17, '#57473c')],
    from: 4, to: 9.6,
    tufts: [[0, 8.2, 0, 2.15, 0.72, '#718f53'], [1.9, 7.1, 0.9, 2.05, 0.7, '#67864c'], [-1.9, 7.0, 0.7, 2.1, 0.7, '#6c894f'], [0.4, 7.0, -2.0, 2.0, 0.7, '#648149'], [-0.6, 6.7, 2.2, 1.9, 0.68, '#69874d'],
      [3.1, 5.8, -0.5, 1.6, 0.66, '#5e7a45'], [-3.2, 5.7, -0.8, 1.65, 0.66, '#607c46'], [2.0, 5.5, 2.3, 1.4, 0.66, '#5a7642'], [-1.7, 5.5, -2.5, 1.45, 0.66, '#5b7742'], [2.0, 5.7, -2.3, 1.4, 0.66, '#5c7844'],
      [0.2, 6.1, 0.3, 2.3, 0.6, '#567141'], [1.0, 8.0, -1.0, 1.5, 0.72, '#6d8b50'], [-1.1, 7.9, 1.0, 1.5, 0.72, '#6f8d52'], [0.2, 5.2, 3.0, 1.2, 0.62, '#577340'], [-3.0, 6.3, 0.9, 1.2, 0.66, '#637f48']],
  },
  hickory: {
    wood: () => [bark(0.46, 0.24, 8.4, '#5d5045'), limb([0, 5, 0], [1.4, 7.2, 0.8], 0.13, '#564a40'), limb([0, 5.4, 0], [-1.3, 7.6, -0.7], 0.13, '#564a40')],
    from: 5, to: 12.4,
    tufts: [[0.1, 11.2, 0, 1.6, 0.9, '#6c9956'], [1.05, 9.8, 0.6, 1.7, 0.85, '#659150'], [-1.1, 9.7, -0.4, 1.75, 0.85, '#689352'], [0.2, 9.4, -1.4, 1.6, 0.85, '#608b4c'], [-0.3, 9.0, 1.6, 1.6, 0.8, '#638e4e'],
      [1.7, 7.8, -0.6, 1.5, 0.8, '#5a8246'], [-1.75, 7.6, 0.8, 1.5, 0.8, '#5c8447'], [0.7, 7.1, 1.6, 1.35, 0.75, '#547c41'], [-0.6, 6.9, -1.6, 1.35, 0.75, '#567d42'],
      [0, 8.2, 0.1, 1.9, 0.75, '#547a42'], [0.6, 10.7, -0.7, 1.15, 0.85, '#6a9654'], [-0.6, 10.6, 0.7, 1.15, 0.85, '#6b9755'], [1.5, 8.9, 1.0, 1.1, 0.8, '#5f894b']],
  },
  cedar: {
    wood: () => [bark(0.27, 0.16, 2.4, '#655040')],
    from: 0.8, to: 8,
    tufts: [[0, 1.9, 0, 1.6, 0.7, '#4c6944'], [0.35, 3.0, 0.2, 1.4, 0.8, '#506e48'], [-0.25, 4.1, -0.2, 1.18, 0.9, '#53724b'], [0.15, 5.2, 0.1, 0.92, 1.0, '#57774e'], [0, 6.3, 0, 0.62, 1.3, '#5c7c52'], [-0.9, 2.3, 0.7, 0.9, 0.8, '#496643'], [0.9, 2.2, -0.7, 0.9, 0.8, '#4a6743']],
  },
  myrtle: {
    wood: () => [limb([0, -0.5, 0], [0.5, 2.8, 0.2], 0.11, '#9c806e'), limb([0, -0.5, 0], [-0.5, 2.7, 0.2], 0.11, '#9c806e'), limb([0, -0.5, 0], [0, 2.9, -0.5], 0.11, '#9c806e')],
    from: 2, to: 5.1,
    tufts: [[0, 3.6, 0, 1.15, 0.85, '#79995a'], [0.85, 3.2, 0.4, 0.85, 0.85, '#719154'], [-0.85, 3.3, 0.2, 0.9, 0.85, '#759556'], [0.1, 3.2, -0.9, 0.85, 0.85, '#6d8c51'],
      [0.1, 4.5, 0.1, 0.72, 0.8, '#d5648d'], [0.95, 3.95, 0.35, 0.5, 0.9, '#d15c87'], [-0.85, 4.1, 0.3, 0.55, 0.9, '#db6d95'], [0.1, 4.0, -0.9, 0.5, 0.9, '#cd5882']],
  },
  bush: {
    wood: () => [],
    from: -0.3, to: 1.5,
    tufts: [[0, 0.5, 0, 0.95, 0.75, '#7e8f58'], [0.8, 0.35, 0.4, 0.72, 0.72, '#74884f'], [-0.7, 0.32, 0.35, 0.68, 0.72, '#7a8e52'], [0.1, 0.3, -0.75, 0.68, 0.72, '#6f844c']],
  },
  // Kudzu: a tree that has gone under it, and heaps of it on the ground
  kudzu: {
    wood: () => [bark(0.4, 0.3, 4, '#5a4a3c')],
    from: 0, to: 12.5,
    tufts: [[0, 10.8, 0, 1.7, 1.05, '#6f9a48'], [0.9, 9.0, 0.5, 2.0, 0.95, '#68934a'], [-1.0, 8.6, -0.5, 2.0, 0.95, '#6a9545'], [0.3, 7.2, -1.3, 2.1, 0.95, '#618b41'], [-0.5, 6.8, 1.4, 2.1, 0.95, '#648e44'],
      [1.7, 5.4, 0.8, 2.0, 1.0, '#5c853d'], [-1.9, 5.2, 0.4, 2.0, 1.0, '#5e873f'], [0.4, 4.6, -2.1, 1.9, 1.0, '#577f3a'], [0.2, 3.0, 2.3, 1.9, 1.0, '#5a823c'], [2.6, 2.4, -0.7, 1.8, 1.0, '#527a37'], [-2.6, 2.3, -0.9, 1.8, 1.0, '#547b38'], [-1.4, 1.0, 2.6, 1.6, 0.8, '#4e7434'], [1.9, 0.9, 2.4, 1.6, 0.8, '#507635'], [0, 1.0, -2.8, 1.6, 0.8, '#4c7133']],
  },
  vines: {
    wood: () => [],
    from: -0.4, to: 1.9,
    tufts: [[0, 0.5, 0, 1.6, 0.66, '#6c9646'], [1.7, 0.3, 0.6, 1.35, 0.62, '#648d41'], [-1.6, 0.35, 0.4, 1.4, 0.62, '#679043'], [0.4, 0.25, -1.6, 1.3, 0.6, '#5d853c'], [-0.6, 0.25, 1.6, 1.3, 0.6, '#5f873e'], [0.7, 0.95, 0.3, 0.9, 0.7, '#74a04c']],
  },
  // The edge of a hardwood forest: broad leaves from the ground up, with no trunk to be seen
  thicket: {
    wood: () => [],
    from: -0.3, to: 8.4,
    afar: [[0, 6.3, 0, 2.5, 0.9, '#6d924f'], [2.5, 4.4, 0.7, 2.5, 0.95, '#62874a'], [-2.6, 4.5, -0.6, 2.6, 0.95, '#668b4a'], [0.2, 3.2, 2.2, 2.4, 0.95, '#577c40'], [-0.2, 3.0, -2.2, 2.4, 0.95, '#547940'], [2.9, 1.5, -0.4, 2.2, 0.85, '#4d6f39'], [-3.0, 1.5, 0.5, 2.2, 0.85, '#4e703a']],
    tufts: [[0, 6.5, 0, 2.3, 0.86, '#6f9450'], [2.3, 5.1, 0.4, 2.2, 0.84, '#64894a'], [-2.3, 5.3, -0.3, 2.3, 0.84, '#698e4b'], [0.3, 4.3, 1.8, 2.1, 0.84, '#5f8445'], [3.4, 3.1, 0.3, 1.9, 0.82, '#587c40'], [-3.5, 3.2, 0.1, 1.95, 0.82, '#5b8042'],
      [0, 2.6, 2.4, 2.0, 0.82, '#54783d'], [1.9, 1.4, 2.1, 1.8, 0.8, '#4e7039'], [-2.0, 1.5, 2.0, 1.85, 0.8, '#50733b'], [4.0, 1.0, 0.1, 1.5, 0.78, '#4c6d38'], [-4.0, 1.0, -0.1, 1.55, 0.78, '#4d6e38'], [0, 2.4, -2.3, 2.3, 0.84, '#527540'], [0.1, 0.6, 3.1, 1.25, 0.7, '#6a7f47']],
  },
  // A young loblolly in its row, green to the ground
  sapling: {
    wood: () => [bark(0.13, 0.05, 6.2, '#6d5444', 5)],
    from: 0.2, to: 7.4,
    afar: [[0.15, 1.0, 0.1, 1.5, 0.75, '#4c673c'], [-0.1, 2.7, 0, 1.25, 0.9, '#557443'], [0.1, 4.4, 0, 0.88, 1.2, '#61834b'], [0, 6.0, 0, 0.45, 1.8, '#75975a']],
    tufts: [[0.7, 0.8, 0.25, 1.0, 0.7, '#4d683d'], [-0.65, 1.0, -0.3, 1.05, 0.7, '#4a653b'], [0.05, 1.9, 0.6, 1.0, 0.7, '#527041'], [0.45, 2.7, -0.4, 0.95, 0.72, '#557443'], [-0.5, 3.2, 0.2, 0.92, 0.75, '#577745'], [0.3, 4.1, 0.2, 0.8, 0.85, '#5e7f49'], [-0.15, 4.9, -0.15, 0.68, 1.0, '#66884e'], [0, 6.1, 0, 0.42, 1.8, '#75975a']],
  },
  // Red maple, as it stands in Tennessee in October
  maple: {
    wood: () => [bark(0.4, 0.22, 5.4, '#6a5c50'), limb([0, 3, 0], [1.5, 5.2, 0.6], 0.13, '#5f5248'), limb([0, 3.2, 0], [-1.4, 5.4, -0.6], 0.13, '#5f5248')],
    from: 3, to: 9.6,
    tufts: [[0, 8.3, 0, 1.75, 0.85, '#c8502f'], [1.5, 7.0, 0.7, 1.85, 0.8, '#bd4429'], [-1.6, 7.1, -0.3, 1.9, 0.8, '#c44a2b'], [0.2, 6.8, -1.6, 1.7, 0.8, '#b53d26'], [-0.3, 6.5, 1.7, 1.75, 0.78, '#c04a2a'],
      [2.5, 5.4, -0.4, 1.45, 0.75, '#a93823'], [-2.6, 5.3, 0.6, 1.5, 0.75, '#ad3b24'], [0.9, 4.9, 2.2, 1.35, 0.72, '#a23522'], [-0.8, 4.9, -2.2, 1.35, 0.72, '#a43622'], [0, 5.7, 0.1, 2.2, 0.72, '#993220'], [1.0, 8.1, -0.8, 1.15, 0.85, '#cf5a33']],
  },
  // Scrub along the edge of the woods: wax myrtle, gallberry and dead stalks
  scrub: {
    wood: () => [limb([0.3, -0.1, 0.2], [0.75, 1.25, 0.4], 0.03, '#8a7458'), limb([-0.4, -0.1, -0.1], [-0.6, 1.1, -0.45], 0.03, '#8a7458')],
    from: -0.4, to: 1.3,
    tufts: [[0, 0.3, 0, 0.8, 0.7, '#6d7d4c'], [1.0, 0.22, 0.3, 0.62, 0.62, '#7d8552'], [-0.95, 0.25, 0.1, 0.66, 0.66, '#667647'], [0.2, 0.18, 0.95, 0.55, 0.6, '#8a8855'], [-0.35, 0.2, -0.85, 0.6, 0.62, '#717f4d'], [0.35, 0.72, -0.1, 0.42, 0.9, '#75864f']],
  },
};

function grow({ wood, tufts, from, to }, fine, loose) {
  const light = (p) => { const t = Math.max(0, Math.min(1, (p.y - from) / (to - from))); return 0.66 + 0.46 * t; };
  const rnd = random(77);
  return sharing(mergeGeometries([...wood(), ...tufts.map((t) => tuft(t, t[5], rnd() * 20, fine, light)), ...(loose ? tufts.map((t) => sprays(t, t[5], rnd, loose, light)) : [])]));
}

const LOOSE = { scrub: 6, bush: 6, vines: 6, sapling: 5, thicket: 6 }; // sprays on each tuft
/** Up close, and far off without the loose leaves. */
export const TREES = Object.fromEntries(Object.entries(KINDS).map(([kind, spec]) => [kind, () => grow(spec, 0, LOOSE[kind] ?? 8)]));
export const FAR_TREES = Object.fromEntries(Object.entries(KINDS).map(([kind, spec]) => [kind, () => grow({
  ...spec, wood: () => (kind === 'scrub' || kind === 'sapling' ? [] : spec.wood().slice(0, kind === 'myrtle' ? 3 : 1)), tufts: spec.afar ?? spec.tufts.map(([x, y, z, r, ...rest]) => [x, y, z, r * 1.08, ...rest]),
}, 0, 0)]));

/** Leaves and bark. Light shows between the leaves at the edge of each tuft, and a low sun behind a tree comes through them. */
export function foliage({ extend = null, side = THREE.DoubleSide } = {}) {
  const material = new THREE.MeshLambertMaterial({ vertexColors: true, map: leafMap(), side });
  material.onBeforeCompile = (shader) => {
    extend?.(shader);
    Object.assign(shader.uniforms, sunlight);
    shader.fragmentShader = shader.fragmentShader.replace('#include <common>', '#include <common>\nuniform vec3 sunWay, sunTint;\nuniform float through;').replace('#include <map_fragment>', `
      vec3 leaf = texture2D(map, vMapUv).rgb;
      if (vColor.a > 1.5) { if (leaf.g < 0.02 + 0.3 * pow(vColor.a - 2.0, 1.5)) discard; }
      else if (vColor.a > 0.5 && abs(dot(normalize(vNormal), normalize(vViewPosition))) < smoothstep(0.36, 0.1, leaf.g) * 0.8) discard;
      diffuseColor.rgb *= vColor.a > 0.5 ? (0.045 + leaf * 4.3) : leaf * 4.2;`)
      .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
        if (through > 0.0 && vColor.a > 0.5) {
          vec3 sun = (viewMatrix * vec4(sunWay, 0.0)).xyz;
          vec3 toEye = normalize(vViewPosition);
          float behind = max(0.0, -dot(toEye, sun)); // the tree stands against the light
          float thin = 1.0 - abs(dot(normal, toEye)); // the edge of a tuft
          float passes = 0.3 * max(0.0, 0.4 - dot(normal, sun)) + behind * behind * (0.4 + 2.4 * thin * thin);
          totalEmissiveRadiance += (diffuseColor.rgb + 0.012) * sunTint * (through * passes * (0.5 + 2.6 * leaf.g));
        }`);
  };
  material.customProgramCacheKey = () => `leaves ${!!extend}`;
  return material;
}
