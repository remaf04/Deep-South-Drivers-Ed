// The sun's shadows: soft ones in a square round the student, drawn finer on a computer than on a phone, and not at all
// by night, when headlights and streetlights take over.
import * as THREE from 'three';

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

/** Makes the sun throw shadows. Returns follow(way, position): way leads to the sun, position is where the student is. */
export function castShadows(sun) {
  const { shadow } = sun;
  const { size, radius, bias, normalBias } = grade;
  sun.castShadow = true;
  shadow.mapSize.set(size, size);
  Object.assign(shadow, { radius, bias, normalBias });
  Object.assign(shadow.camera, { left: -REACH, right: REACH, top: REACH, bottom: -REACH, near: 1, far: 240 });
  const pixel = (2 * REACH) / size;
  const [across, up, toward, middle] = [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()];
  return (way, position) => {
    // The square moves by whole pixels of the map, or the edges of shadows would crawl along with the car.
    toward.copy(way).normalize();
    across.set(toward.z, 0, -toward.x).normalize();
    up.crossVectors(toward, across);
    const off = (axis) => { const at = position.dot(axis); return Math.round(at / pixel) * pixel - at; };
    middle.copy(position).addScaledVector(across, off(across)).addScaledVector(up, off(up));
    sun.position.copy(middle).add(way);
    sun.target.position.copy(middle);
    square = { middle, across, up };
  };
}
