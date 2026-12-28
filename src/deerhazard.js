// Draws every deer: those that step into the road (hazards.js decides when) and the herds that graze by it (deer.js). All of
// them are copies of two shapes, whose bones are bent in the vertex shader, so that a herd is one draw call.
import * as THREE from 'three';
import { coatOf, DEER_CONFIG, Herds, OUT } from './deer.js';
import { eyeShine } from './night.js';
import { night, whenNight } from './nightview.js';

const MOST = 36;
const [NECK, HEAD, TAIL, HIP, KNEE, RUMP, HOCK] = [[0.34, 0.76], [0.56, 1.13], [-0.6, 0.8], [0.3, 0.62], [0.3, 0.33], [-0.42, 0.66], [-0.5, 0.36]];
const BONE = { body: 0, neck: 1, head: 2, tail: 3, foreLeft: 4, foreRight: 5, hindLeft: 6, hindRight: 7 }; // + 4 below the knee

/** Rings [x, y, half height, half width] joined to a closed, many-sided tube. paint(share round it, 0 at the bottom; which ring): color. */
function tube(out, rings, sides, bone, paint, z = 0) {
  const at = ([x, y, h, w], k) => { const a = (k / sides) * 2 * Math.PI; return [x, y - Math.cos(a) * h, z + Math.sin(a) * w]; };
  const put = (color, ...points) => { for (const p of points) { out.position.push(...p); out.bone.push(bone); const c = new THREE.Color(color); out.color.push(c.r, c.g, c.b); } };
  for (let i = 0; i + 1 < rings.length; i++) for (let k = 0; k < sides; k++) {
    const middle = Math.min(k + 0.5, sides - k - 0.5) / sides; // 0 bottom .. 0.5 top
    const [a, b, c, d] = [at(rings[i], k), at(rings[i + 1], k), at(rings[i + 1], k + 1), at(rings[i], k + 1)];
    put(paint(middle * 2, i), a, b, c, a, c, d);
  }
  for (const [ring, turned] of [[rings[0], true], [rings.at(-1), false]]) for (let k = 1; k + 1 < sides; k++) {
    const [a, b, c] = [at(ring, 0), at(ring, k), at(ring, k + 1)];
    put(paint(0.5, turned ? 0 : rings.length - 2), ...(turned ? [a, b, c] : [a, c, b]));
  }
}

/** One animal, nose towards +x, standing on y 0. */
function animal(buck, coat) {
  const { white, nose, hoof, antler } = DEER_CONFIG;
  const { back, side, leg, face } = DEER_CONFIG.coats[coat];
  const out = { position: [], color: [], bone: [] };
  const hide = (round) => (round < 0.3 ? white : round > 0.78 ? back : side);
  tube(out, [[-0.645, 0.74, 0.05, 0.045], [-0.6, 0.735, 0.115, 0.095], [-0.49, 0.725, 0.165, 0.135], [-0.3, 0.7, 0.17, 0.145], [-0.08, 0.68, 0.155, 0.142], [0.14, 0.675, 0.185, 0.142], [0.3, 0.7, 0.175, 0.115], [0.4, 0.75, 0.125, 0.085], [0.46, 0.79, 0.06, 0.05]], 10, BONE.body,
    (round, i) => (i === 0 ? white : hide(round)));
  tube(out, [[0.3, 0.77, 0.14, 0.09], [0.46, 0.94, 0.095, 0.062], [0.57, 1.12, 0.07, 0.05]], 8, BONE.neck, (round, i) => (i === 1 && round < 0.3 ? white : round > 0.8 ? back : side));
  tube(out, [[0.5, 1.15, 0.055, 0.045], [0.58, 1.165, 0.075, 0.062], [0.68, 1.145, 0.066, 0.053], [0.78, 1.105, 0.043, 0.036], [0.845, 1.08, 0.033, 0.03]], 8, BONE.head, (round, i) => (round < 0.3 || (i === 3 && round < 0.7) ? white : i > 2 ? back : face));
  tube(out, [[0.84, 1.085, 0.03, 0.028], [0.868, 1.08, 0.02, 0.02]], 6, BONE.head, () => nose);
  const flat = (bone, color, ...p) => { for (const q of p) { out.position.push(...q); out.bone.push(bone); const c = new THREE.Color(color); out.color.push(c.r, c.g, c.b); } };
  for (const s of [-1, 1]) {
    tube(out, [[0.655, 1.172, 0.012, 0.004], [0.672, 1.172, 0.012, 0.004]], 4, BONE.head, () => nose, s * 0.057); // an eye
    // Ears like leaves, dark behind and white within
    const [root, low, high, tip] = [[0.55, 1.2, s * 0.045], [0.565, 1.225, s * 0.13], [0.53, 1.31, s * 0.075], [0.535, 1.335, s * 0.17]];
    const behind = (p) => [p[0] - 0.012, p[1], p[2]];
    const [front, rear] = s > 0 ? [[root, low, tip, root, tip, high], [root, tip, low, root, high, tip]] : [[root, tip, low, root, high, tip], [root, low, tip, root, tip, high]];
    // seen from the front +z is to the left, so that the order of the corners swaps with the side
    flat(BONE.head, white, ...(s > 0 ? rear : front).map((p) => [...p]));
    flat(BONE.head, face, ...(s > 0 ? front : rear).map(behind));
    if (buck) { // a main beam that curves forward, with three points on it
      const beam = [[0.57, 1.21, 0.035], [0.5, 1.33, 0.12], [0.55, 1.45, 0.19], [0.68, 1.5, 0.17]].map(([x, y, z]) => [x, y, z * s]);
      const stick = (a, b, r) => {
        const long = Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]);
        const g = new THREE.CylinderGeometry(r * 0.6, r, long, 4).translate(0, long / 2, 0).toNonIndexed();
        g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), new THREE.Vector3(b[0] - a[0], b[1] - a[1], b[2] - a[2]).divideScalar(long))).translate(...a);
        const p = g.attributes.position;
        flat(BONE.head, antler, ...Array.from({ length: p.count }, (_, i) => [p.getX(i), p.getY(i), p.getZ(i)]));
      };
      for (let i = 0; i < 3; i++) stick(beam[i], beam[i + 1], 0.016 - i * 0.003);
      for (const [from, up] of [[0, [0.04, 0.09, 0]], [1, [0.05, 0.15, 0.01]], [2, [0.03, 0.15, -0.01]]]) stick(beam[from], beam[from].map((v, i) => v + up[i] * (i === 2 ? s : 1)), 0.01);
    }
  }
  // Tail: brown outside, white underneath and at its edges
  const T = [[-0.6, 0.82, 0.03], [-0.66, 0.7, 0.055], [-0.655, 0.55, 0.012]];
  for (const [i, j] of [[0, 1], [1, 2]]) {
    const [a, b, c, d] = [[T[i][0], T[i][1], T[i][2]], [T[i][0], T[i][1], -T[i][2]], [T[j][0], T[j][1], -T[j][2]], [T[j][0], T[j][1], T[j][2]]];
    flat(BONE.tail, back, a, b, c, a, c, d);
    const inside = (p, wide = 1.5) => [p[0] + 0.012, p[1] - (j === 2 ? 0.02 : 0), p[2] * wide];
    flat(BONE.tail, white, ...[a, c, b, a, d, c].map((p) => inside(p)));
    flat(BONE.tail, white, ...[a, b, c, a, c, d].map((p) => inside(p))); // its edges show from behind
  }
  for (const [upper, z] of [['foreLeft', -0.075], ['foreRight', 0.075], ['hindLeft', -0.08], ['hindRight', 0.08]]) {
    const fore = upper.startsWith('fore');
    const top = fore ? [[0.32, 0.8, 0.05, 0.035], [0.3, 0.64, 0.08, 0.052], [0.3, 0.48, 0.036, 0.03], [0.3, 0.33, 0.023, 0.021]] : [[-0.42, 0.84, 0.06, 0.045], [-0.41, 0.68, 0.115, 0.066], [-0.44, 0.52, 0.055, 0.04], [-0.5, 0.36, 0.025, 0.022]];
    const low = fore ? [[0.3, 0.35, 0.022, 0.02], [0.295, 0.08, 0.014, 0.014], [0.315, 0.05, 0.02, 0.018]] : [[-0.5, 0.38, 0.026, 0.022], [-0.46, 0.08, 0.015, 0.014], [-0.44, 0.05, 0.02, 0.018]];
    limb(out, top, BONE[upper], z, (inner) => (inner ? white : fore ? leg : side));
    limb(out, low, BONE[upper] + 4, z, () => leg);
    limb(out, [low[2], [low[2][0] + 0.02, 0, 0.026, 0.02]], BONE[upper] + 4, z, () => hoof);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(out.position, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(out.color, 3));
  g.setAttribute('bone', new THREE.Float32BufferAttribute(out.bone, 1));
  g.computeVertexNormals();
  return g;
}

/** Rings [x, y, half length, half width] lying flat, from the top down: a leg. paint(on the inner side): color. */
function limb(out, rings, bone, z, paint) {
  const sides = 5;
  const at = ([x, y, l, w], k) => { const a = (k / sides) * 2 * Math.PI; return [x + Math.cos(a) * l, y, z + Math.sin(a) * w]; };
  for (let i = 0; i + 1 < rings.length; i++) for (let k = 0; k < sides; k++) {
    const [a, b, c, d] = [at(rings[i + 1], k), at(rings[i], k), at(rings[i], k + 1), at(rings[i + 1], k + 1)];
    const color = new THREE.Color(paint(Math.sin(((k + 0.5) / sides) * 2 * Math.PI) * z < -0.03));
    for (const p of [a, b, c, a, c, d]) { out.position.push(...p); out.bone.push(bone); out.color.push(color.r, color.g, color.b); }
  }
}

const vec = ([x, y]) => `vec2(${x.toFixed(3)}, ${y.toFixed(3)})`;
/** pose: head down 0..1, where it is in its stride, how much it runs 0..1, tail up 0..1; glance: rad to its right. */
const BONES = `
  attribute float bone, glance;
  attribute vec4 pose;
  vec3 bend(vec3 p, vec2 at, float a) {
    float s = sin(a), c = cos(a);
    p.xy -= at;
    return vec3(at.x + c * p.x - s * p.y, at.y + s * p.x + c * p.y, p.z);
  }
  vec3 posed(vec3 p) {
    float down = pose.x, f = pose.y, run = pose.z, flag = pose.w;
    if (bone > 0.5 && bone < 2.5) {
      if (bone > 1.5) p = bend(p, ${vec(HEAD)}, 1.05 * down + 0.12 * run);
      float s = sin(glance), c = cos(glance), x = p.x - ${NECK[0].toFixed(3)};
      p = mix(p, vec3(${NECK[0].toFixed(3)} + c * x - s * p.z, p.y, s * x + c * p.z), bone > 1.5 ? 1.0 : 0.7);
      p = bend(p, ${vec(NECK)}, -2.0 * down - 0.34 * run - 0.12 * run * sin(f + 0.6));
    } else if (bone > 2.5 && bone < 3.5) {
      p = bend(p, ${vec(TAIL)}, -2.55 * flag + 0.22 * flag * sin(f * 1.7) + 0.25 * (1.0 - flag) * down * max(0.0, sin(f * 3.0)));
    } else if (bone > 3.5) {
      bool low = bone > 7.5;
      float n = low ? bone - 4.0 : bone;
      bool fore = n < 5.5;
      float lag = (n == 4.0 || n == 6.0) ? 0.0 : 0.45;
      float g = f - lag + (fore ? 2.3 : 0.0);
      if (low) p = bend(p, fore ? ${vec(KNEE)} : ${vec(HOCK)}, run * (fore ? -1.25 : 0.8) * max(0.0, cos(g)) + (fore ? 0.0 : -0.25 * run));
      p = bend(p, fore ? ${vec(HIP)} : ${vec(RUMP)}, run * (0.12 + 0.82 * sin(g)) + (fore ? down * (n == 4.0 ? 0.22 : -0.16) : 0.0));
    }
    p = bend(p, vec2(0.0, 0.62), run * 0.13 * cos(f + 0.4));
    p.y -= bone < 3.5 ? 0.05 * down * smoothstep(-0.2, 0.4, position.x) : 0.0;
    return p;
  }`;
const bony = (material) => {
  material.onBeforeCompile = (shader) => {
    shader.vertexShader = shader.vertexShader.replace('#include <common>', `#include <common>\n${BONES}`).replace('#include <begin_vertex>', 'vec3 transformed = posed(position);');
  };
  material.customProgramCacheKey = () => 'deer';
  return material;
};

/**
 * Returns { update(hazards, alpha, dt, car, time), glow(glows) }. trees: what stands in the woods, [{ x, z }]; car: where
 * the student's is, { x, z, speed }; time: 'noon', 'dim' or 'night'.
 */
export function createDeerHazard(scene, net, trees, month = new Date().getMonth()) {
  const coat = coatOf(month);
  const material = bony(new THREE.MeshLambertMaterial({ vertexColors: true, flatShading: true }));
  whenNight((on) => material.color.setScalar(on ? 1.9 : 1)); // a pale shape once the beams reach it
  const shade = bony(new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking }));
  const kinds = [false, true].map((buck) => {
    const g = animal(buck, coat);
    const pose = new THREE.InstancedBufferAttribute(new Float32Array(MOST * 4), 4).setUsage(THREE.DynamicDrawUsage);
    const glance = new THREE.InstancedBufferAttribute(new Float32Array(MOST), 1).setUsage(THREE.DynamicDrawUsage);
    g.setAttribute('pose', pose);
    g.setAttribute('glance', glance);
    const mesh = new THREE.InstancedMesh(g, material, MOST);
    mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    mesh.customDepthMaterial = shade;
    mesh.castShadow = true;
    mesh.frustumCulled = false;
    mesh.userData.moves = true;
    mesh.visible = false;
    scene.add(mesh);
    return { mesh, pose, glance };
  });
  const herds = new Herds(net, trees);
  const [matrix, turn, euler, at, size] = [new THREE.Matrix4(), new THREE.Quaternion(), new THREE.Euler(0, 0, 0, 'YXZ'), new THREE.Vector3(), new THREE.Vector3()];
  const strides = [0, 0, 0, 0];
  const eyes = [];
  let clock = 0;
  const put = (buck, x, y, z, heading, scale, [graze, phase, run, flag], glance = 0, down = false) => {
    const kind = kinds[buck ? 1 : 0];
    const n = kind.mesh.count;
    if (n >= MOST) return;
    const up = down ? 0.16 : run * DEER_CONFIG.hop * scale * Math.max(0, Math.sin(phase + 0.9)) ** 1.4;
    kind.mesh.setMatrixAt(n, matrix.compose(at.set(x, y + up, z), turn.setFromEuler(euler.set(down ? Math.PI / 2 : 0, -heading, 0)), size.setScalar(scale)));
    kind.pose.setXYZW(n, graze, phase % (Math.PI * 2 * 17 * 10), run, flag);
    kind.glance.setX(n, glance);
    kind.mesh.count = n + 1;
    if (!down) {
      const a = heading + glance;
      const [fx, fz] = [Math.cos(a), Math.sin(a)];
      const ahead = 0.62 - graze * 0.1;
      eyes.push([x + fx * ahead * scale, y + up + (1.17 - graze * 0.75) * scale, z + fz * ahead * scale, fx, fz, scale]);
    }
  };
  return {
    herds,
    update({ deer, crossing }, alpha, dt, car, time = 'noon') {
      clock += dt;
      eyes.length = 0;
      for (const { mesh } of kinds) mesh.count = 0;
      deer.forEach((d, i) => {
        const mix = (k) => d.prev[k] + (d[k] - d.prev[k]) * alpha;
        const run = Math.min(1, d.v / 6.5);
        strides[i] = (strides[i] ?? 0) + (d.v * dt * 2 * Math.PI) / (1.5 + 0.16 * d.v);
        const [x, z] = [mix('x'), mix('z')];
        const still = !d.v && d.along > 0 && !crossing?.struck; // caught in the headlights: it stares at the car
        const to = car ? Math.atan2(car.z - z, car.x - x) - d.heading : 0;
        const side = Math.atan2(Math.sin(to), Math.cos(to));
        put(d.buck, x, mix('y'), z, d.heading, d.size, [0, strides[i], run, still ? 0.45 : run], still ? Math.max(-1.35, Math.min(1.35, side)) : 0, !!crossing?.struck);
      });
      if (car) for (const d of herds.update(dt, car, OUT[time])) {
        d.stride = d.v > 0.1 ? (d.stride ?? 0) + (d.v * dt * 2 * Math.PI) / (1.5 + 0.16 * d.v) : clock + d.phase;
        put(d.buck, d.px, net.getTerrainHeight(d.px, d.pz), d.pz, d.heading, d.size, [d.graze, d.stride, d.run, d.flag], d.glance);
      }
      for (const { mesh, pose, glance } of kinds) {
        mesh.visible = mesh.count > 0;
        if (mesh.visible) mesh.instanceMatrix.needsUpdate = pose.needsUpdate = glance.needsUpdate = true;
      }
    },
    /** Two eyes for each animal, as far as the headlights find them. */
    glow(glows) {
      const pos = night.beamPos.value;
      for (const [x, y, z, fx, fz, s] of eyes) {
        const shine = eyeShine(x - pos.x, z - pos.z, night.beamDir.value, night.beamReach.value);
        if (shine) for (const side of [-0.06, 0.06]) glows.add(x - fz * side * s, y, z + fx * side * s, '#c8ff8a', 0.7, shine * 2);
      }
    },
  };
}
