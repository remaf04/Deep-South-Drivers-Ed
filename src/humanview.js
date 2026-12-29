// Draws the people of human.js: one smooth low-poly body with every hairstyle and thing they may carry, bent at its joints in
// the shader. Any number of them takes one draw, and one for the soft dark under their feet.
import * as THREE from 'three';
import { BODY, bitsOf, createHumanCharacter, EXTRAS } from './human.js';
import { reflective, whenNight } from './nightview.js';
import { footShade } from './surfaces.js';

export const LIMBS = 60; // m within which people move at the full rate
const TICK = 1 / 15; // s between two poses beyond that

/** What a corner is colored by. */
const SLOT = { skin: 0, top: 1, bottom: 2, hair: 3, shoes: 4, accent: 5, dark: 6, light: 7, forearm: 8, shin: 9, sole: 10 };
const CHAIN = { trunk: 0, armL: 1, armR: 2, legL: 3, legR: 4 };
const bit = (name) => (name ? EXTRAS.indexOf(name) + 1 : 0);

/** Collects rings of corners into one shape. */
class Figure {
  constructor() { Object.assign(this, { position: [], bone: [], part: [], index: [] }); }

  /**
   * A skin over rings [{ at: [x, y, z], a, b, w: [3 weights] }], a and b: half axes along x (or y, for rings that stand)
   * and z. square: 2 is an ellipse, more is boxier. caps: close the first and the last one.
   */
  loft(rings, sides, chain, slot, { only = null, square = 2, caps = [true, true], stands = false } = {}) {
    const start = this.position.length / 3;
    const push = (p, w) => { this.position.push(...p); this.bone.push(chain, ...w); this.part.push(slot, bit(only)); };
    for (const { at: [x, y, z], a, b, w = [0, 0, 0] } of rings) for (let i = 0; i < sides; i++) {
      const t = ((i + 0.5) / sides) * Math.PI * 2;
      const round = (v) => Math.sign(v) * Math.abs(v) ** (2 / square);
      const [u, v] = [round(Math.cos(t)) * a, round(Math.sin(t)) * b];
      push(stands ? [x, y + u, z + v] : [x + u, y, z + v], w);
    }
    const at = (r, i) => start + r * sides + (i % sides);
    const [from, to] = [rings[0].at, rings.at(-1).at];
    const inside = stands ? to[0] > from[0] : to[1] < from[1]; // which way the rings run says which side is out
    const face = (a, b, c) => this.index.push(a, ...(inside ? [c, b] : [b, c]));
    for (let r = 0; r + 1 < rings.length; r++) for (let i = 0; i < sides; i++) {
      const [a, b, c, d] = [at(r, i), at(r, i + 1), at(r + 1, i + 1), at(r + 1, i)];
      face(a, d, b);
      face(b, d, c);
    }
    [[0, caps[0]], [rings.length - 1, caps[1]]].forEach(([r, closed], end) => {
      if (closed) for (let i = 1; i + 1 < sides; i++) face(at(r, 0), ...(end ? [at(r, i + 1), at(r, i)] : [at(r, i), at(r, i + 1)]));
    });
    return this;
  }

  done() {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.position, 3));
    g.setAttribute('bone', new THREE.Float32BufferAttribute(this.bone, 4));
    g.setAttribute('part', new THREE.Float32BufferAttribute(this.part, 2));
    g.setIndex(this.index);
    g.computeVertexNormals();
    return g;
  }
}

/** Everybody, standing at y 0 and looking along +x, in all their clothes at once. */
export function humanGeometry() {
  const f = new Figure();
  const ring = (y, a, b, w, x = 0, z = 0) => ({ at: [x, y, z], a, b, w });
  const spine = (y) => [Math.min(1, Math.max(0, (y - 0.93) / 0.2)), 0, 0];
  const T = CHAIN.trunk;
  // From the hips to the neck. The shirt hangs a little over the trousers, and its shoulders slope.
  f.loft([ring(0.79, 0.05, 0.05), ring(0.84, 0.098, 0.14), ring(0.93, 0.106, 0.152)].map((r) => ({ ...r, w: [0, 0, 0] })), 8, T, SLOT.bottom, { square: 2.3, caps: [true, false] });
  f.loft([[0.868, 0.122, 0.172], [1.03, 0.106, 0.149], [1.17, 0.112, 0.16, 0.005], [1.3, 0.12, 0.18, 0.008], [1.375, 0.1, 0.19, 0], [1.435, 0.07, 0.12, -0.008], [1.468, 0.058, 0.064, -0.006]].map(([y, a, b, x]) => ring(y, a, b, spine(y), x)), 9, T, SLOT.top, { square: 2.35, caps: [false, false] });
  f.loft([ring(1.44, 0.05, 0.05, [1, 0, 0], -0.008), ring(1.53, 0.05, 0.048, [1, 0.8, 0], 0.002)], 6, T, SLOT.skin, { caps: [false, false] });
  // The head: chin, jaw, cheeks, brow and crown; a nose; the ears are under most hair
  const H = [1, 1, 0];
  f.loft([[1.488, 0.03, 0.026, 0.045], [1.505, 0.058, 0.046, 0.028], [1.55, 0.086, 0.063, 0.012], [1.605, 0.097, 0.073, 0.004], [1.66, 0.099, 0.075, 0], [1.7, 0.078, 0.06, -0.002], [1.72, 0.036, 0.03, -0.004]].map(([y, a, b, x]) => ring(y, a, b, H, x)), 8, T, SLOT.skin, { square: 2.15 });
  f.loft([{ at: [0.095, 1.565, 0], a: 0.014, b: 0.013, w: H }, { at: [0.118, 1.572, 0], a: 0.006, b: 0.008, w: H }], 4, T, SLOT.skin, { stands: true, caps: [false, true] });
  for (const z of [-0.029, 0.029]) f.loft([{ at: [0.082, 1.607, z], a: 0.011, b: 0.013, w: H }, { at: [0.0965, 1.607, z], a: 0.008, b: 0.01, w: H }], 4, T, SLOT.dark, { stands: true, caps: [false, true] });

  for (const [arm, leg, side] of [[CHAIN.armL, CHAIN.legL, -1], [CHAIN.armR, CHAIN.legR, 1]]) {
    const z = side * BODY.shoulders;
    const A = (y, a, b, x = 0, elbow = y < 1.09 ? 1 : y > 1.14 ? 0 : 0.5) => ({ at: [x, y, z + side * (y > 1.4 ? -0.03 : y > 1.38 ? -0.01 : 0)], a, b, w: [1, elbow, 0] });
    f.loft([A(1.416, 0.018, 0.012), A(1.39, 0.046, 0.034), A(1.32, 0.052, 0.043), A(1.2, 0.049, 0.043)], 6, arm, SLOT.top, { caps: [true, true] });
    f.loft([A(1.21, 0.039, 0.036), A(1.115, 0.036, 0.034), A(0.875, 0.025, 0.027)], 6, arm, SLOT.forearm, { caps: [false, false] });
    // A hand: palm, fingers, and a thumb in front
    f.loft([A(0.89, 0.022, 0.018), A(0.84, 0.04, 0.019, 0.004), A(0.78, 0.036, 0.016, 0.004), A(0.705, 0.018, 0.01, 0.01)], 5, arm, SLOT.skin, { caps: [false, true] });
    f.loft([A(0.855, 0.013, 0.012, 0.034), A(0.79, 0.009, 0.009, 0.052)], 3, arm, SLOT.skin, { caps: [false, true] });

    const L = (y, a, b, x = 0, knee = y < 0.45 ? 1 : y > 0.51 ? 0 : 0.5, ankle = 0) => ({ at: [x, y, side * (BODY.legs - (y > 0.8 ? 0.008 : 0) - (y < 0.3 ? 0.006 : 0))], a, b, w: [y > 0.88 ? 0.5 : 1, knee, ankle] });
    f.loft([L(0.91, 0.08, 0.06), L(0.8, 0.09, 0.076), L(0.43, 0.06, 0.055)], 7, leg, SLOT.bottom, { caps: [false, false] });
    f.loft([L(0.52, 0.055, 0.05, 0.002), L(0.43, 0.054, 0.05, -0.004), L(0.34, 0.056, 0.051, -0.014), L(0.09, 0.046, 0.043, -0.01)], 7, leg, SLOT.shin, { caps: [false, true] });
    f.loft([L(0.13, 0.034, 0.032, -0.01), L(0.07, 0.036, 0.032, -0.01, 1, 0.5)], 5, leg, SLOT.skin, { caps: [false, false] });
    // A shoe, from heel to toe, on its sole
    const S = (x, y, a, b) => ({ at: [x, y, side * (BODY.legs - 0.004)], a, b, w: [1, 1, 1] });
    f.loft([S(-0.082, 0.052, 0.04, 0.034), S(0.02, 0.054, 0.048, 0.042), S(0.1, 0.037, 0.03, 0.047), S(0.172, 0.027, 0.018, 0.028)], 6, leg, SLOT.shoes, { stands: true, square: 2.8 });
    f.loft([S(-0.086, 0.01, 0.01, 0.034), S(0.1, 0.01, 0.01, 0.05), S(0.178, 0.013, 0.01, 0.03)], 4, leg, SLOT.sole, { stands: true, square: 4 });
  }

  // Hair
  const cap = (list, only, slot = SLOT.hair, sides = 8, caps = [false, true]) => f.loft(list.map(([y, a, b, x]) => ring(y, a, b, H, x)), sides, T, slot, { only, square: 2.1, caps });
  cap([[1.56, 0.05, 0.072, -0.055], [1.625, 0.078, 0.083, -0.029], [1.668, 0.103, 0.084, -0.008], [1.712, 0.088, 0.07, -0.006], [1.738, 0.045, 0.038, -0.008]], 'short');
  cap([[1.39, 0.03, 0.075, -0.085], [1.47, 0.045, 0.094, -0.07], [1.58, 0.066, 0.094, -0.046], [1.66, 0.1, 0.088, -0.014], [1.7, 0.092, 0.076, -0.01]], 'long', SLOT.hair, 8, [true, false]);
  cap([[1.53, 0.05, 0.075, -0.07], [1.6, 0.095, 0.112, -0.045], [1.68, 0.128, 0.122, -0.018], [1.75, 0.105, 0.1, -0.015], [1.79, 0.05, 0.05, -0.015]], 'curly', SLOT.hair, 8, [true, true]);
  cap([[1.63, 0.015, 0.015, -0.12], [1.66, 0.042, 0.042, -0.12], [1.7, 0.042, 0.042, -0.118], [1.73, 0.015, 0.015, -0.115]], 'bun', SLOT.hair, 6, [true, true]);
  // Hats
  cap([[1.655, 0.112, 0.089, -0.002], [1.7, 0.106, 0.084, -0.004], [1.745, 0.068, 0.055, -0.006], [1.757, 0.02, 0.016, -0.006]], 'cap', SLOT.accent);
  cap([[1.654, 0.07, 0.066, 0.115], [1.664, 0.066, 0.062, 0.112]], 'cap', SLOT.accent, 8, [true, true]);
  cap([[1.655, 0.15, 0.122, 0.01], [1.667, 0.148, 0.12, 0.01], [1.669, 0.122, 0.105, 0], [1.73, 0.108, 0.094, 0], [1.782, 0.06, 0.054, 0], [1.79, 0.02, 0.018, 0]], 'hardhat', SLOT.light, 10, [true, true]);
  // A vest with two reflecting bands, a shirt collar, a pack, a briefcase and a phone
  const over = (y, k) => { const t = (list) => { let i = 0; while (i + 2 < list.length && y > list[i + 1][0]) i++; const [p, q] = [list[i], list[i + 1]]; const u = (y - p[0]) / (q[0] - p[0]); return [p[1] + (q[1] - p[1]) * u, p[2] + (q[2] - p[2]) * u]; }; const [a, b] = t([[0.868, 0.122, 0.172], [1.03, 0.106, 0.149], [1.17, 0.112, 0.16], [1.3, 0.12, 0.18], [1.375, 0.1, 0.19], [1.435, 0.07, 0.12]]); return ring(y, a + k, b + k * 0.8, spine(y), 0.005); };
  f.loft([0.9, 1.04, 1.18, 1.3, 1.385, 1.43].map((y) => over(y, 0.013)), 10, T, SLOT.accent, { only: 'vest', square: 2.35, caps: [false, false] });
  for (const y of [1.02, 1.17]) f.loft([over(y, 0.018), over(y + 0.05, 0.018)], 10, T, SLOT.light, { only: 'vest', square: 2.35, caps: [false, false] });
  f.loft([ring(1.44, 0.078, 0.082, [1, 0, 0], -0.004), ring(1.492, 0.06, 0.062, [1, 0.3, 0], -0.01)], 8, T, SLOT.top, { only: 'collar', caps: [false, false] });
  const W = [1, 0, 0];
  f.loft([ring(1.02, 0.05, 0.11, W, -0.175), ring(1.07, 0.075, 0.135, W, -0.18), ring(1.3, 0.07, 0.13, W, -0.175), ring(1.4, 0.035, 0.09, W, -0.15)], 8, T, SLOT.accent, { only: 'backpack', square: 3.5 });
  for (const z of [-0.105, 0.105]) f.loft([[1.08, 0.108], [1.28, 0.131], [1.4, 0.092], [1.435, 0.02], [1.38, -0.11]].map(([y, x], i) => ({ at: [x, y, z], a: i === 3 ? 0.012 : 0.008, b: 0.02, w: W })), 4, T, SLOT.accent, { only: 'backpack', square: 4 });
  const hand = [1, 1, 0], z = BODY.shoulders;
  f.loft([{ at: [0.005, 0.42, z], a: 0.19, b: 0.045, w: hand }, { at: [0.005, 0.69, z], a: 0.19, b: 0.045, w: hand }], 4, CHAIN.armR, SLOT.accent, { only: 'briefcase', square: 60 });
  f.loft([{ at: [0.045, 0.72, z - 0.026], a: 0.036, b: 0.005, w: hand }, { at: [0.045, 0.86, z - 0.026], a: 0.036, b: 0.005, w: hand }], 4, CHAIN.armR, SLOT.dark, { only: 'phone', square: 60 });
  return f.done();
}

const n = (v) => v.toFixed(4);
const POSED = `
  attribute vec4 bone, legs, arms, trunk, turns, paint, kit;
  attribute vec2 part;
  void hinge(inout vec2 p, inout vec2 q, vec2 at, float a) {
    float s = sin(a), c = cos(a);
    p -= at;
    p = at + vec2(c * p.x - s * p.y, s * p.x + c * p.y);
    q = vec2(c * q.x - s * q.y, s * q.x + c * q.y);
  }
  void posed(inout vec3 p, inout vec3 q) {
    int own = int(kit.z + 0.5), only = int(part.y + 0.5), chain = int(bone.x + 0.5);
    if (only > 0 && ((own >> (only - 1)) & 1) == 0) { p = vec3(0.0, 1.0, 0.0); return; }
    float figure = float(own >> 16) / 3.0 - 1.0; // broad shoulders .. broad hips
    float up = p.y;
    if (chain == 0) {
      if (up < 1.45) p.z *= 1.0 + figure * mix(0.055, -0.075, smoothstep(0.95, 1.3, up));
      p.x += 0.006 * kit.w * smoothstep(1.05, 1.25, up) * (1.0 - smoothstep(1.35, 1.46, up)) * step(0.0, p.x);
      hinge(p.xy, q.xy, vec2(-0.01, ${n(BODY.neck + 0.04)}), -trunk.w * bone.z);
      hinge(p.xz, q.xz, vec2(0.0), turns.x * bone.z);
    } else if (chain < 3) {
      bool left = chain == 1;
      float side = left ? -1.0 : 1.0;
      p.z -= side * figure * 0.015;
      hinge(p.xy, q.xy, vec2(0.0, ${n(BODY.elbow)}), (left ? arms.z : arms.w) * bone.z);
      hinge(p.xy, q.xy, vec2(0.0, ${n(BODY.shoulder)}), (left ? arms.x : arms.y) * bone.y);
      hinge(p.zy, q.zy, vec2(side * ${n(BODY.shoulders - 0.01)}, ${n(BODY.shoulder)}), side * (left ? turns.y : turns.z));
    } else {
      bool left = chain == 3;
      hinge(p.xy, q.xy, vec2(-0.01, ${n(BODY.ankle)}), (left ? trunk.x : trunk.y) * bone.w);
      hinge(p.xy, q.xy, vec2(0.0, ${n(BODY.knee)}), -(left ? legs.z : legs.w) * bone.z);
      hinge(p.xy, q.xy, vec2(0.0, ${n(BODY.hip)}), (left ? legs.x : legs.y) * bone.y);
    }
    if (chain < 3) {
      float spine = chain == 0 ? bone.y : 1.0;
      hinge(p.xz, q.xz, vec2(0.0), (arms.y - arms.x) * -0.13 * spine * (chain == 0 ? 1.0 - bone.z : 1.0)); // the chest turns against the hips, the head doesn't
      hinge(p.xy, q.xy, vec2(0.0, ${n(BODY.waist)}), -trunk.z * spine);
      p.z += turns.w * (1.0 - 0.6 * spine);
    } else p.z += turns.w * clamp(up / 0.9, 0.0, 1.0);
  }
  vec3 tone(float packed) {
    vec3 c = vec3(floor(packed / 65536.0), mod(floor(packed / 256.0), 256.0), mod(packed, 256.0)) / 255.0;
    return pow(c, vec3(2.2));
  }
  vec3 worn() {
    int slot = int(part.x + 0.5), own = int(kit.z + 0.5);
    if (slot == 8) slot = ((own >> ${EXTRAS.indexOf('sleeves')}) & 1) == 1 ? 1 : 0;
    if (slot == 9) slot = ((own >> ${EXTRAS.indexOf('trousers')}) & 1) == 1 ? 2 : 0;
    return slot == 0 ? tone(paint.x) : slot == 1 ? tone(paint.y) : slot == 2 ? tone(paint.z) : slot == 3 ? tone(paint.w) : slot == 4 ? tone(kit.x) : slot == 5 ? tone(kit.y)
      : slot == 6 ? vec3(0.012) : slot == 7 ? vec3(0.82, 0.82, 0.78) : vec3(0.35, 0.34, 0.32);
  }`;

/** kind: 'lit' by the scene, 'inside' the cabin with a soft light of its own, or a 'shadow'. */
const bodied = (material, kind = 'lit') => {
  const [lit, shade] = [kind === 'lit', kind === 'shadow'];
  const { onBeforeCompile, customProgramCacheKey: key } = material;
  material.onBeforeCompile = (shader, renderer) => {
    onBeforeCompile.call(material, shader, renderer);
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', `#include <common>\n${POSED}\n${shade ? '' : 'varying vec3 vWorn;'}`)
      .replace('#include <beginnormal_vertex>', !lit ? '#include <beginnormal_vertex>' : 'vec3 objectNormal = normal, stance = position;\nposed(stance, objectNormal);\nvWorn = worn();')
      .replace('#include <begin_vertex>', shade ? 'vec3 transformed = position, aside = vec3(0.0);\nposed(transformed, aside);' : lit ? 'vec3 transformed = stance;' : 'vec3 transformed = position, aside = normal;\nposed(transformed, aside);\naside = normalize(aside);\nvWorn = worn() * (0.62 + 0.38 * aside.y - 0.12 * aside.x + 0.1 * abs(aside.z));');
    if (!shade) {
      shader.fragmentShader = shader.fragmentShader
        .replace('#include <common>', '#include <common>\nvarying vec3 vWorn;')
        .replace('#include <color_fragment>', '#include <color_fragment>\ndiffuseColor.rgb *= vWorn;');
    }
  };
  material.customProgramCacheKey = () => `people ${kind} ${key.call(material)}`;
  return material;
};

const packed = new Map();
const pack = (hex) => { if (!packed.has(hex)) packed.set(hex, parseInt(hex.slice(1), 16)); return packed.get(hex); };
let shape = null;
const FIELDS = ['legs', 'arms', 'trunk', 'turns', 'paint', 'kit'];

/** Any number of characters in two draws: between begin() and end(), add() all of them. */
const SEEN_AFAR = ['short', 'long', 'curly', 'cap', 'sleeves', 'trousers'];
/** The faces whose corners fit. */
function facesOf({ index }, fits) {
  const faces = [];
  for (let i = 0; i < index.count; i += 3) if (fits(index.getX(i))) faces.push(index.getX(i), index.getX(i + 1), index.getX(i + 2));
  return faces;
}
const AFAR = new Set([0, ...SEEN_AFAR.map(bit)]);
const FACES = {
  all: (g) => g.index,
  /** Everybody's body, and what still shows from across a square. */
  afar: (g) => facesOf(g, (i) => AFAR.has(g.attributes.part.getY(i))),
  /** What someone sees of themselves when they sit: trunk and legs. */
  own: (g) => facesOf(g, (i) => { const { bone, part } = g.attributes; const chain = bone.getX(i); return part.getY(i) === 0 && (chain > 2 || (chain === 0 && bone.getZ(i) === 0)); }),
};

export class Crowd {
  /** inside: the student in the cabin, where nothing is lit by the scene and no shadow falls. faces: how much of everybody is drawn, see FACES. */
  constructor(scene, most = 24, { inside = false, shadows = !inside, faces = inside ? 'own' : 'all' } = {}) {
    shape ??= humanGeometry();
    this.index = FACES[faces](shape);
    this.scene = scene;
    this.shadows = shadows;
    this.material = inside ? bodied(new THREE.MeshBasicMaterial({ fog: false }), 'inside') : bodied(reflective(new THREE.MeshLambertMaterial({ color: '#ffffff' }), 0.25));
    if (!inside) whenNight((on) => this.material.color.setScalar(on ? 1.7 : 1)); // never lost in the dark
    this.depth = bodied(new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking }), 'shadow');
    this.eye = new THREE.Vector3();
    this.pose = new THREE.Object3D();
    this.pose.rotation.order = 'YXZ';
    this.flat = new THREE.Matrix4();
    this.make(most);
  }

  make(room) {
    for (const mesh of [this.mesh, this.feet]) { mesh?.removeFromParent(); mesh?.dispose(); }
    const g = new THREE.BufferGeometry();
    for (const [name, attribute] of Object.entries(shape.attributes)) g.setAttribute(name, attribute);
    g.setIndex(this.index);
    this.fields = FIELDS.map((name) => {
      const field = new THREE.InstancedBufferAttribute(new Float32Array(room * 4), 4).setUsage(THREE.DynamicDrawUsage);
      g.setAttribute(name, field);
      return field;
    });
    const plain = (mesh) => { mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage); mesh.frustumCulled = false; mesh.userData.moves = true; mesh.count = 0; this.scene.add(mesh); return mesh; };
    this.mesh = plain(new THREE.InstancedMesh(g, this.material, room));
    this.mesh.castShadow = this.shadows;
    this.mesh.customDepthMaterial = this.depth;
    this.feet = this.shadows ? plain(new THREE.InstancedMesh(new THREE.PlaneGeometry(2, 2).rotateX(-Math.PI / 2), footShade(), room)) : null;
    this.room = room;
  }

  begin(eye) {
    this.eye.copy(eye);
    this.mesh.count = 0;
    if (this.feet) this.feet.count = 0;
  }

  /** Moves a character on by dt and draws it standing at x, y, z. doing: see HumanCharacter.update(); lies: it was knocked over. */
  add(person, x, y, z, heading, dt, doing, lies = false) {
    if (this.mesh.count >= this.room) return;
    const away = Math.hypot(x - this.eye.x, z - this.eye.z);
    if (away > 260) return;
    person.lag += dt;
    if (away < LIMBS || person.lag >= TICK) { person.update(person.lag, doing); person.lag = 0; } // far off, fewer poses do
    const i = this.mesh.count++;
    const { a, look, drop } = person;
    const { pose } = this;
    const size = look.height;
    pose.position.set(x, y + (lies ? 0.13 : -drop * size), z);
    pose.rotation.set(0, -heading, lies ? Math.PI / 2 : 0);
    pose.scale.set(size * look.build, size, size * look.build);
    pose.updateMatrix();
    this.mesh.setMatrixAt(i, pose.matrix);
    const [legs, arms, trunk, turns, paint, kit] = this.fields;
    legs.setXYZW(i, a.hipL, a.hipR, a.kneeL, a.kneeR);
    arms.setXYZW(i, a.shoulderL, a.shoulderR, a.elbowL, a.elbowR);
    trunk.setXYZW(i, a.ankleL, a.ankleR, a.lean, a.nod);
    turns.setXYZW(i, a.yaw, a.outL, a.outR, a.sway);
    look.bits ??= bitsOf(look.extras) + look.figure * 65536;
    paint.setXYZW(i, pack(look.skin), pack(look.top), pack(look.bottom), pack(look.hair));
    kit.setXYZW(i, pack(look.shoes), pack(look.accent), look.bits, a.breath);
    if (this.feet && away < 90) this.feet.setMatrixAt(this.feet.count++, this.flat.makeScale(lies ? 1 : 0.5, 1, 0.5).setPosition(x, y + 0.03, z));
  }

  end() {
    this.mesh.visible = this.mesh.count > 0;
    this.mesh.instanceMatrix.needsUpdate = true;
    for (const field of this.fields) field.needsUpdate = true;
    if (this.feet) { this.feet.visible = this.feet.count > 0; this.feet.instanceMatrix.needsUpdate = true; }
  }
}

const [CLOTHED, REACH] = [38, 135]; // m within which a townsperson has everything on them and a shadow, and beyond which they are not drawn

/** The people of a town: each keeps the same looks, walks as fast as they move and keeps an eye on the student's car. See walkers.js. */
export class Townsfolk {
  constructor(scene, most, options) {
    this.crowd = new Crowd(scene, most, options);
    this.afar = new Crowd(scene, most, { ...options, shadows: false, faces: 'afar' });
    this.looks = new Map(); // id -> who they are
  }

  draw(peds, alpha, dt, eye) {
    const { looks } = this;
    this.crowd.begin(eye);
    this.afar.begin(eye);
    for (const p of peds) {
      if (!looks.has(p.id)) looks.set(p.id, createHumanCharacter({ role: p.role ?? 'pedestrian', pose: p.cart ? 'push' : 'stand', seed: looks.size + 3 }));
      const [x, z] = [p.prev.x + (p.x - p.prev.x) * alpha, p.prev.z + (p.z - p.prev.z) * alpha];
      const away = Math.hypot(x - eye.x, z - eye.z);
      if (away > REACH) continue;
      const crowd = away < CLOTHED ? this.crowd : this.afar;
      const to = p.watch ? Math.atan2(p.watch.z - z, p.watch.x - x) - p.heading : null; // they keep an eye on the student's car
      crowd.add(looks.get(p.id), x, p.y, z, p.heading, dt, { speed: p.v, checks: !!p.checks, watch: to === null ? null : Math.atan2(Math.sin(to), Math.cos(to)) }, !!p.struck);
    }
    this.crowd.end();
    this.afar.end();
  }
}
