// The sun's shadows: soft ones in a square round the student, drawn finer on a computer than on a phone, and not at all
// by night, when headlights and streetlights take over.
import * as THREE from 'three';
import { LAYER } from './layers.js';

export const REACH = 45; // m from the student to each side of the square
const RIM = 0.86; // from here to its edge, as a share of REACH, shadows fade, so that none of them ends in a line

/** size: of the shadow map, px; radius: how soft an edge is, px; the biases are for pixels of that size on the road. */
const FINE = { size: 2048, radius: 1.8, bias: -0.0001, normalBias: 0.035 };
const LIGHT = { size: 1024, radius: 1.1, bias: -0.0002, normalBias: 0.06 }; // a quarter of the pixels for a phone
let grade = FINE;

// Where the light has no shadows, nobody needs to look any up. And they fade towards the rim.
const START = 'float shadow = 1.0;';
const FOUND = 'return mix( 1.0, shadow, shadowIntensity );';
const chunk = THREE.ShaderChunk.shadowmap_pars_fragment;
if (!chunk.includes(START) || !chunk.includes(FOUND)) throw new Error('three.js changed its shadows');
if (!chunk.includes('vec2 rim')) {
  THREE.ShaderChunk.shadowmap_pars_fragment = chunk
    .replaceAll(START, `if ( shadowIntensity <= 0.0 ) return 1.0;\n\t\t\t${START}`)
    .replaceAll(FOUND, `vec2 rim = smoothstep( vec2( ${RIM.toFixed(2)} ), vec2( 1.0 ), abs( shadowCoord.xy * 2.0 - 1.0 ) );
			shadow = mix( shadow, 1.0, max( rim.x, rim.y ) );
			${FOUND}`);
}

/** Once, before anything is built. */
export function setUpShadows(renderer, phone) {
  grade = phone ? LIGHT : FINE;
  renderer.shadowMap.enabled = true;
  const { shadowMap } = renderer;
  const render = shadowMap.render?.bind(shadowMap);
  shadowMap.render = (lights, scene, camera) => {
    if (shadowMap.autoUpdate || shadowMap.needsUpdate) for (const { userData: { kept } } of lights) kept?.draw(shadowMap, render, scene, camera);
    render(lights, scene, camera);
  };
  renderer.shadowMap.type = THREE.PCFShadowMap; // the soft one: since three.js r182 PCFSoftShadowMap is only another name for it, with a warning
}

/** The shadow map is drawn anew for every frame by day. At night the last one stays as it is, unused. */
export function restShadows(renderer, night) {
  renderer.shadowMap.autoUpdate = !night;
  renderer.shadowMap.needsUpdate = !night;
}

let square = null; // the one of the sun that moved last: its middle, and which way its sides run
/** Can what stands at (x, y, z), m, and reaches this far round it, throw a shadow into the square? */
export function castsHere(x, y, z, round) {
  if (!square) return true;
  const { middle: m, across: a, up: u } = square;
  const [dx, dy, dz] = [x - m.x, y - m.y, z - m.z];
  return Math.abs(dx * a.x + dz * a.z) < REACH + round && Math.abs(dx * u.x + dy * u.y + dz * u.z) < REACH + round;
}

// What stands throws the same shadow in every frame. So those are drawn into a larger map of their own, which lasts until the
// square leaves it, and each frame starts with the piece of it that is in sight. Only what moves is drawn anew. Both maps have
// their pixels at the same places on the ground, so the outcome is the same as with all of it drawn at once.
const SPARE = 1 / 8; // of the square's width, more of it on each side
const PATIENCE = 400; // ms at least between two, if all that changes is how finely something is drawn
const DEEPER = 8; // m towards the sun or away from it before it is drawn again, too

const standing = new THREE.Layers();
standing.set(LAYER.stands);

const casting = new THREE.Layers(); // what the larger map shows
for (const layer of [LAYER.stands, LAYER.casts]) casting.enable(layer);
casting.disable(0);

const rolls = new WeakMap(); // scene -> { loose: what stands in it and throws a shadow, far: a Standing, by: Map from what is in that to its meshes }
const rollOf = (scene) => { if (!rolls.has(scene)) rolls.set(scene, { loose: [], far: null, by: new Map(), last: null, near: [] }); return rolls.get(scene); };
/** This throws the same shadow as long as its matrices, count, visible and place in the scene stay. */
export function stands(mesh, scene) {
  rollOf(scene).loose.push(mesh);
  mesh.layers.set(LAYER.stands);
}

/** Once all is built: finds what never moves, among the scene's own and in groups that stand as a whole. */
function callRoll(scene) {
  const roll = rollOf(scene);
  const counted = new Set(roll.loose);
  const is = (o, still) => o.isMesh && o.castShadow && !counted.has(o) && (o.userData.stays || (still || !o.matrixAutoUpdate) && !o.userData.moves);
  for (const o of scene.children) {
    if (is(o, false)) stands(o, scene);
    if (o.userData.town) for (const child of o.children) if (is(child, false)) stands(child, scene);
    if (!o.isStanding) continue;
    roll.far = o;
    for (const thing of o.all) {
      const mine = (thing.isGroup ? thing.children : [thing]).filter((mesh) => is(mesh, true));
      for (const mesh of mine) if (!mesh.layers.test(casting)) mesh.layers.set(LAYER.stands);
      if (mine.length) roll.by.set(thing, mine);
    }
  }
  return roll;
}

const hash = (n) => { n = Math.imul(n ^ (n >>> 16), 0x45d9f3b); return n ^ (n >>> 15); };
const MARGIN = 20; // m: how much higher or lower than the middle of the map a thing may stand
/** Can what stands at (x, z), m, and reaches this far round it, throw a shadow into this square? square: { middle, across, up, half }. */
const reaches = ({ middle: m, across: a, up: u, half }, x, z, round) => Math.abs((x - m.x) * a.x + (z - m.z) * a.z) < half + round && Math.abs((x - m.x) * u.x + (z - m.z) * u.z) < half + round + MARGIN * Math.abs(u.y);

const TALL = 15; // m round the foot of a copy
const sums = new WeakMap(); // mesh -> { version, count, place, sum }
/** Of copies that are filled in anew as the student drives along: which of them are in reach of the square, whatever their order. */
function sumOf(mesh, square) {
  const { instanceMatrix: { array, version }, count } = mesh;
  const old = sums.get(mesh);
  if (old && old.version === version && old.count === count && old.place === square.place) return old.sum;
  let sum = 0;
  for (let i = 12; i < count * 16; i += 16) if (reaches(square, array[i], array[i + 2], TALL)) sum = (sum + hash(Math.round(array[i] * 50) * 8191 + Math.round(array[i + 2] * 50))) | 0;
  sums.set(mesh, { version, count, place: square.place, sum });
  return sum;
}
const signOf = (o, square) => hash(!o.isInstancedMesh ? o.id * 4099 : o.userData.stays ? o.id * 4099 + sumOf(o, square) : o.id * 4099 + o.count * 31 + o.instanceMatrix.version);
/**
 * Two numbers that change when any of them does that can throw a shadow into the square: when one is hidden, shown or moved, and
 * when others are drawn, or the same ones with more or fewer corners, because the student has come nearer.
 */
export function stateOf(roll, square) {
  const { loose, far, by } = roll;
  let [state, near] = [0, 0];
  for (const o of loose) {
    if (!o.visible || !o.parent?.visible) continue;
    if (o.userData.stays) near = (near + signOf(o, square)) | 0; else state = (state + signOf(o, square)) | 0;
  }
  if (!far) return [state, near];
  if (roll.last !== far.last || roll.place !== square.place) { // they change hands only every few metres
    Object.assign(roll, { last: far.last, place: square.place });
    roll.near = far.children.filter((thing) => { const { still } = thing.userData; return by.has(thing) && (!still || reaches(square, still.x, still.z, still.r)); }).flatMap((thing) => by.get(thing));
  }
  for (const o of roll.near) if (o.visible) near = (near + signOf(o, square)) | 0;
  return [state, near];
}

/** Fills the whole map with what the larger one has there, moved by so many pixels. */
function copier(map) {
  const material = new THREE.ShaderMaterial({
    uniforms: { map: { value: map }, moved: { value: new THREE.Vector2() } }, side: THREE.DoubleSide,
    vertexShader: 'void main() { gl_Position = vec4( position.xy, 0.0, 1.0 ); }',
    fragmentShader: 'uniform highp sampler2D map;\nuniform vec2 moved;\nvoid main() { gl_FragColor = vec4( 1.0 ); gl_FragDepth = texelFetch( map, ivec2( gl_FragCoord.xy ) + ivec2( moved ), 0 ).r; }',
  });
  const mesh = new THREE.Mesh(new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 3, -1, 0, -1, 3, 0], 3)), material);
  mesh.customDepthMaterial = material;
  Object.assign(mesh, { castShadow: true, frustumCulled: false, matrixAutoUpdate: false });
  mesh.layers.set(LAYER.copy);
  return mesh;
}

/** The larger map: a sun of its own that is in no scene. */
class Keepsake {
  constructor(sun, size, spare) {
    const all = size + spare * 2;
    const half = (REACH * all) / size;
    this.sun = new THREE.DirectionalLight();
    const { shadow } = this.sun;
    shadow.mapSize.set(all, all);
    Object.assign(shadow.camera, { left: -half, right: half, top: half, bottom: -half, near: sun.shadow.camera.near, far: sun.shadow.camera.far });
    shadow.camera.updateProjectionMatrix();
    shadow.camera.layers = casting;
    const depth = new THREE.DepthTexture(all, all, THREE.UnsignedIntType);
    shadow.map = new THREE.WebGLRenderTarget(all, all, { depthTexture: depth, generateMipmaps: false }); // read pixel by pixel, not compared
    this.copy = copier(depth);
    this.copy.material.uniforms.moved.value.setScalar(spare);
    this.spare = spare;
    this.stale = true;
    this.state = this.near = null;
    this.drawn = 0;
    this.roll = null;
    this.square = { middle: new THREE.Vector3(), across: new THREE.Vector3(), up: new THREE.Vector3(), half, place: 0 };
  }

  /** Before the sun's own map: whatever in it is out of date. */
  draw(shadowMap, render, scene, camera) {
    if (!this.roll) {
      this.roll = callRoll(scene);
      scene.add(this.copy);
    }
    const [state, near] = stateOf(this.roll, this.square);
    const now = performance.now();
    if (!this.stale && state === this.state && (near === this.near || now - this.drawn < PATIENCE)) return;
    Object.assign(this, { state, near, drawn: now, stale: false });
    const { needsUpdate } = shadowMap;
    this.sun.updateMatrixWorld();
    this.sun.target.updateMatrixWorld();
    render([this.sun], scene, camera);
    shadowMap.needsUpdate = needsUpdate;
  }
}

/** Makes the sun throw shadows. Returns follow(way, position): way leads to the sun, position is where the student is. */
export function castShadows(sun) {
  const { shadow } = sun;
  const { size, radius, bias, normalBias } = grade;
  sun.castShadow = true;
  shadow.mapSize.set(size, size);
  Object.assign(shadow, { radius, bias, normalBias });
  Object.assign(shadow.camera, { left: -REACH, right: REACH, top: REACH, bottom: -REACH, near: 1, far: 240 });
  for (const layer of [LAYER.copy, LAYER.shade]) shadow.camera.layers.enable(layer);
  const spare = Math.round(size * SPARE);
  const kept = new Keepsake(sun, size, spare);
  sun.userData.kept = kept;
  const pixel = (2 * REACH) / size;
  const [across, up, toward, middle] = [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()];
  const at = { way: new THREE.Vector3(), a: 0, u: 0, deep: 0 }; // where the larger map is: pixels across and up, m toward
  const place = (light, a, u, way) => {
    middle.copy(across).multiplyScalar(a * pixel).addScaledVector(up, u * pixel).addScaledVector(toward, at.deep);
    light.position.copy(middle).add(way);
    light.target.position.copy(middle);
  };
  return (way, position) => {
    // The square moves by whole pixels of the map, or the edges of shadows would crawl along with the car.
    toward.copy(way).normalize();
    across.set(toward.z, 0, -toward.x).normalize();
    up.crossVectors(toward, across);
    const [a, u, deep] = [Math.round(position.dot(across) / pixel), Math.round(position.dot(up) / pixel), position.dot(toward)];
    if (!at.way.equals(way) || Math.abs(a - at.a) > spare || Math.abs(u - at.u) > spare || Math.abs(deep - at.deep) > DEEPER) {
      at.way.copy(way);
      Object.assign(at, { a, u, deep });
      kept.stale = true;
      place(kept.sun, a, u, way);
      Object.assign(kept.square, { place: kept.square.place + 1, middle: middle.clone(), across: across.clone(), up: up.clone() });
    }
    place(sun, a, u, way);
    kept.copy.material.uniforms.moved.value.set(a - at.a + spare, u - at.u + spare);
    square = { middle, across, up };
  };
}
