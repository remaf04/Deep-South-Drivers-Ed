// Draws the arms of arms.js in the cockpit: two sculpted arms in rolled-up sleeves, with fingers that close round the rim and
// a watch on the left wrist. One mesh in one draw; the graphics chip bends it at the elbows and wrists.
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { ARM, DriverArms, RIM } from './arms.js';

// An arm is modelled straight: x from the shoulder to the fingertips, y out through the back of the hand, z to the thumb.
const [ELBOW, WRIST] = [ARM.upper, ARM.upper + ARM.fore];
const [FAR, OUT, DOWN] = ARM.palm;
/** From the middle of the grip: towards the arm, out from the wheel, along the rim to the thumb. */
const held = (w, o, t) => [WRIST + FAR - w, o - (t * t) / (2 * RIM.r) - OUT, t + DOWN];

/** Skins over rings of corners. A ring: { at, a, b } with its middle and two half axes, and loose, the same for an open hand. */
class Skin {
  constructor() { Object.assign(this, { position: [], loosened: [], joint: [], color: [], index: [] }); }

  /** joint: (x) => [share of the forearm, share of the hand]. tint: a color, or one for each ring. */
  loft(rings, sides, { arm, joint, tint, caps = [false, true] }) {
    const start = this.position.length / 3;
    const corner = ({ at, a, b }, i) => {
      const t = ((i + 0.5) / sides) * Math.PI * 2;
      return at.map((v, k) => v + a[k] * Math.cos(t) + b[k] * Math.sin(t));
    };
    rings.forEach((ring, r) => {
      const color = new THREE.Color(Array.isArray(tint) ? tint[r] : tint);
      for (let i = 0; i < sides; i++) {
        const p = corner(ring, i);
        this.position.push(...p);
        this.loosened.push(...(ring.loose ? corner(ring.loose, i).map((v, k) => v - p[k]) : [0, 0, 0]));
        this.joint.push(arm, ...joint(ring.at[0]));
        this.color.push(color.r, color.g, color.b);
      }
    });
    const at = (r, i) => start + r * sides + (i % sides);
    for (let r = 0; r + 1 < rings.length; r++) for (let i = 0; i < sides; i++) this.index.push(at(r, i), at(r, i + 1), at(r + 1, i), at(r, i + 1), at(r + 1, i + 1), at(r + 1, i));
    const last = rings.length - 1;
    for (let i = 1; i + 1 < sides; i++) {
      if (caps[0]) this.index.push(at(0, 0), at(0, i + 1), at(0, i));
      if (caps[1]) this.index.push(at(last, 0), at(last, i), at(last, i + 1));
    }
  }

  /** right: the same arm in a mirror. */
  done(right) {
    const flip = (list) => list.map((v, i) => (i % 3 === 2 ? -v : v));
    const g = new THREE.BufferGeometry();
    const set = (name, list, n) => g.setAttribute(name, new THREE.Float32BufferAttribute(list, n));
    set('position', right ? flip(this.position) : this.position, 3);
    set('loosened', right ? flip(this.loosened) : this.loosened, 3);
    set('joint', this.joint, 3);
    set('color', this.color, 3);
    g.setIndex(right ? this.index.map((_, i, list) => list[i % 3 === 1 ? i + 1 : i % 3 === 2 ? i - 1 : i]) : this.index);
    g.computeVertexNormals();
    return g;
  }
}

const darker = (color, by) => `#${new THREE.Color(color).multiplyScalar(by).getHexString()}`;
const warmer = (color, by) => `#${new THREE.Color(color).multiply(new THREE.Color(1 + 0.12 * by, 1 - 0.1 * by, 1 - 0.14 * by)).getHexString()}`;

/** Fingers from the index (a little off the rim, for hands that hold it askew) to the little one: where along the rim, how long and how thick, and how far they close. */
const FINGERS = [[0.0285, 1, 0.98, 196], [0.0094, 1.06, 1, 206], [-0.0096, 1.02, 0.95, 200], [-0.0275, 0.9, 0.82, 186]];
/** Along a closed finger: how far round the tube, 0..1, from its middle, and how thick. Its knuckles stand out a little. */
const CLOSED = [[-0.07, 0.0305, 0.0101], [0.13, 0.0284, 0.0099], [0.36, 0.0276, 0.0099], [0.6, 0.0262, 0.0086], [0.82, 0.0257, 0.0082], [1, 0.0245, 0.0062]];

function armOf(arm, { skin, top }) {
  const s = new Skin();
  const bent = (x) => [THREE.MathUtils.smoothstep(x, ELBOW - 0.045, ELBOW + 0.045), 0];
  const wrist = (x) => [1, x > WRIST + 0.012 ? 1 : x > WRIST - 0.012 ? 0.5 : 0];
  const round = (x, a, b, y = 0, z = 0) => ({ at: [x, y, z], a: [0, a, 0], b: [0, 0, b] });
  // The sleeve, rolled up to below the elbow: a turned-up cuff in two folds
  const shade = darker(top, 0.8), pale = warmer(darker(top, 1.12), -0.3);
  s.loft([round(-0.05, 0.022, 0.024), round(-0.03, 0.05, 0.05), round(0.04, 0.059, 0.056), round(0.16, 0.054, 0.051), round(ELBOW - 0.035, 0.05, 0.05), round(ELBOW, 0.05, 0.05), round(ELBOW + 0.03, 0.05, 0.051), round(ELBOW + 0.055, 0.049, 0.051)], 9, { arm, joint: bent, tint: [top, top, top, top, shade, top, top, shade], caps: [true, false] });
  s.loft([round(ELBOW + 0.05, 0.05, 0.052), round(ELBOW + 0.053, 0.0555, 0.0575), round(ELBOW + 0.088, 0.0535, 0.0555), round(ELBOW + 0.092, 0.05, 0.052)], 9, { arm, joint: bent, tint: [shade, pale, pale, shade], caps: [false, false] });
  s.loft([round(ELBOW + 0.086, 0.0505, 0.0525), round(ELBOW + 0.089, 0.0525, 0.0545), round(ELBOW + 0.101, 0.051, 0.053), round(ELBOW + 0.103, 0.036, 0.038)], 9, { arm, joint: bent, tint: [shade, top, top, darker(top, 0.35)], caps: [false, false] });
  // Forearm, wrist and palm in one skin
  const palm = (w, o, t, thick, wide) => ({ at: held(w, o, t), a: [0, thick, 0], b: [0, 0, wide] });
  const hand = warmer(skin, 0.5);
  s.loft([round(ELBOW + 0.09, 0.042, 0.045), round(ELBOW + 0.13, 0.037, 0.042), round(ELBOW + 0.175, 0.0285, 0.035), round(ELBOW + 0.215, 0.0215, 0.0295), round(WRIST - 0.008, 0.0195, 0.0275), palm(0.072, 0.0095, -0.018, 0.0185, 0.0305), palm(0.046, 0.0185, -0.006, 0.0175, 0.0385), palm(0.018, 0.0285, 0.0005, 0.0128, 0.0432), palm(-0.006, 0.0312, 0.001, 0.0095, 0.0405)], 9,
    { arm, joint: wrist, tint: [darker(skin, 0.62), skin, skin, skin, skin, skin, hand, hand, warmer(skin, 0.9)] });
  const finger = () => [1, 1];
  for (const [t, long, thick, closes] of FINGERS) {
    const ring = ([share, from, r], open) => {
      const angle = (open ? 0.5 : 1) * closes * share * (Math.PI / 180);
      const [far, size] = [from + (t > 0.02 ? 0.0018 : 0) + (open ? 0.0035 + 0.006 * Math.max(0, share) * long : 0), r * thick];
      const middle = held(-far * Math.sin(angle), far * Math.cos(angle), t);
      return { at: middle, a: [size * Math.sin(angle), size * Math.cos(angle), 0], b: [0, 0, size * 0.98] };
    };
    s.loft(CLOSED.map((one) => ({ ...ring(one, false), loose: ring(one, true) })), 6, { arm, joint: finger, tint: [hand, warmer(skin, 1.1), hand, warmer(skin, 0.9), hand, warmer(skin, 1.4)] });
  }
  // The thumb, from the ball of the hand over the near side of the rim and up along it
  const thumb = [[0.066, 0.006, -0.014, 0.0165], [0.049, 0.004, 0.012, 0.0175], [0.0365, 0, 0.034, 0.0122], [0.032, -0.0025, 0.05, 0.0104], [0.0296, -0.002, 0.064, 0.0101], [0.0278, 0, 0.0755, 0.0058]];
  const joint = ([w, o, t, r], i, open) => {
    const [p, q] = [thumb[Math.max(0, i - 1)], thumb[Math.min(thumb.length - 1, i + 1)]];
    const way = new THREE.Vector3(...held(...q.slice(0, 3))).sub(new THREE.Vector3(...held(...p.slice(0, 3)))).normalize();
    const a = new THREE.Vector3(0, 1, 0).cross(way).normalize(), b = way.clone().cross(a);
    const lift = open ? i / 5 : 0;
    return { at: held(w + 0.011 * lift, o + 0.008 * lift, t - 0.004 * lift), a: a.multiplyScalar(r * 0.92).toArray(), b: b.multiplyScalar(r).toArray() };
  };
  s.loft(thumb.map((one, i) => ({ ...joint(one, i, false), loose: joint(one, i, true) })), 7, { arm, joint: finger, tint: [hand, hand, hand, warmer(skin, 1.1), hand, warmer(skin, 0.7)] });
  // Its nail
  const nail = (t, w, r, open) => ({ at: held(w + (open ? 0.0095 : 0), open ? 0.0065 : -0.001, t), a: [0, -r, 0], b: [0.0006, 0, 0.00005] });
  s.loft([[0.0585, 0.04, 0.004], [0.0615, 0.0402, 0.0062], [0.0705, 0.0382, 0.006], [0.0745, 0.0362, 0.0035]].map((one) => ({ ...nail(...one, false), loose: nail(...one, true) })), 4, { arm, joint: finger, tint: warmer(darker(skin, 1.22), 0.35) });
  if (arm === 0) watch(s);
  return s.done(arm === 1);
}

/** A plain wristwatch: a strap, a bright case on the back of the wrist, turned to the thumb a little, and a dark dial with two hands. */
function watch(s) {
  const [x, joint] = [WRIST - 0.034, () => [1, 0]];
  const strap = (at, by) => ({ at: [at, 0, 0], a: [0, 0.0222 + by, 0], b: [0, 0, 0.0302 + by] });
  s.loft([strap(x - 0.0095, -0.001), strap(x - 0.0088, 0.0026), strap(x + 0.0088, 0.0022), strap(x + 0.0095, -0.001)], 12, { arm: 0, joint, tint: ['#1b1512', '#3a2a20', '#3a2a20', '#1b1512'], caps: [false, false] });
  const [out, up] = [new THREE.Vector3(0, Math.cos(0.45), Math.sin(0.45)), new THREE.Vector3(0, -Math.sin(0.45), Math.cos(0.45))];
  const ring = (high, r) => ({ at: out.clone().multiplyScalar(high).setX(x).toArray(), a: [-r, 0, 0], b: up.clone().multiplyScalar(r).toArray() });
  s.loft([ring(0.022, 0.0165), ring(0.0275, 0.0185), ring(0.0318, 0.018), ring(0.0325, 0.0158)], 14, { arm: 0, joint, tint: ['#6e7377', '#aeb4b8', '#d4d8da', '#c3c8cb'], caps: [false, false] });
  s.loft([ring(0.0326, 0.0158), ring(0.0327, 0.0001)], 14, { arm: 0, joint, tint: '#10151b', caps: [false, false] });
  for (const [angle, long, wide] of [[0.9, 0.0085, 0.0011], [-0.75, 0.012, 0.0008]]) {
    const along = new THREE.Vector3(Math.cos(angle), 0, 0).addScaledVector(up, Math.sin(angle)), across = new THREE.Vector3(-Math.sin(angle), 0, 0).addScaledVector(up, Math.cos(angle));
    const tip = (k) => ({ at: out.clone().multiplyScalar(0.0331).setX(x).addScaledVector(along, k * long).toArray(), a: across.clone().multiplyScalar(wide).toArray(), b: out.clone().multiplyScalar(-0.0002).toArray() });
    s.loft([tip(-0.15), tip(1)], 3, { arm: 0, joint, tint: '#dfe3e5' });
  }
}

/** Both arms, straight, with what bends them: see BENT. look: { skin, top }. */
export const armsGeometry = (look) => mergeGeometries([armOf(0, look), armOf(1, look)]);

const n = (v) => v.toFixed(4);
const TWIST = [ELBOW + 0.05, ELBOW + 0.21]; // where between elbow and wrist the forearm turns
const BENT = `
  attribute vec3 joint, loosened; // which arm, the share of the forearm in it, and of the hand
  uniform mat4 limbs[6];
  uniform vec2 turns, loose;
  void bent(inout vec3 p, inout vec3 q) {
    int arm = int(joint.x + 0.5);
    p += loosened * (arm == 0 ? loose.x : loose.y);
    float turn = (arm == 0 ? turns.x : turns.y) * smoothstep(${n(TWIST[0])}, ${n(TWIST[1])}, p.x), s = sin(turn), c = cos(turn);
    vec4 fore = vec4(p.x, c * p.y - s * p.z, s * p.y + c * p.z, 1.0);
    vec3 way = vec3(q.x, c * q.y - s * q.z, s * q.y + c * q.z);
    mat4 A = limbs[arm * 3], B = limbs[arm * 3 + 1], C = limbs[arm * 3 + 2];
    vec3 at = mix(mix((A * vec4(p, 1.0)).xyz, (B * fore).xyz, joint.y), (C * vec4(p, 1.0)).xyz, joint.z);
    q = normalize(mix(mix(mat3(A) * q, mat3(B) * way, joint.y), mat3(C) * q, joint.z));
    p = at;
  }`;

/** The same for one corner, as [x, y, z]: for whoever wants to know where the skin is. */
export function cornerOf(geometry, arms, i, into = new THREE.Vector3()) {
  const { position, loosened, joint } = geometry.attributes;
  const arm = joint.getX(i);
  const p = new THREE.Vector3().fromBufferAttribute(position, i).addScaledVector(new THREE.Vector3().fromBufferAttribute(loosened, i), arms.loose[arm]);
  const turn = arms.turns[arm] * THREE.MathUtils.smoothstep(p.x, ...TWIST);
  const by = (k, v) => v.applyMatrix4(arms.pieces[arm * 3 + k]);
  const fore = by(1, p.clone().applyAxisAngle(new THREE.Vector3(1, 0, 0), turn));
  return into.copy(by(0, p.clone())).lerp(fore, joint.getY(i)).lerp(by(2, p.clone()), joint.getZ(i));
}

/** The arms in the room of a cabin. Their light is the cabin's own, soft and even: the material's color says how much. */
export class ArmsView {
  /** seat: from seated(); look: { skin, top }; z: the driver's middle. */
  constructor(room, seat, look, z) {
    this.arms = new DriverArms(seat);
    this.material = new THREE.MeshBasicMaterial({ vertexColors: true, fog: false });
    const uniforms = { limbs: { value: this.arms.pieces }, turns: { value: this.arms.turns }, loose: { value: this.arms.loose } };
    this.material.onBeforeCompile = (shader) => {
      Object.assign(shader.uniforms, uniforms);
      shader.vertexShader = shader.vertexShader
        .replace('#include <common>', `#include <common>\n${BENT}`)
        // Bright from the windshield and the sky above, dim from below; where a hand turns away it is a little redder
        .replace('#include <begin_vertex>', `vec3 transformed = position, facing = normal;
          bent(transformed, facing);
          float light = 0.6 + 0.4 * facing.y + 0.1 * abs(facing.z) + 0.1 * facing.x;
          vColor.rgb *= max(light, 0.16) * mix(vec3(1.0, 0.86, 0.8), vec3(1.0), smoothstep(0.2, 0.75, light));`);
    };
    this.material.customProgramCacheKey = () => 'driver arms';
    this.mesh = new THREE.Mesh(armsGeometry(look), this.material);
    this.mesh.frustumCulled = false; // it bends
    this.mesh.position.z = z;
    room.add(this.mesh);
  }

  /** wheel: rad that it is turned to the right. */
  update(wheel, light) {
    this.arms.solve(wheel);
    this.material.color.copy(light);
  }
}
