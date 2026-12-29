// Several shapes of one material that keep their own places and still move, turn and vanish, drawn all at once: each corner
// knows which piece it belongs to, and the graphics chip looks up where that is.
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

const MOST = 12; // pieces
const NOTHING = new THREE.Matrix4().set(0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0);
const HEAD = `#include <common>\nattribute float piece;\nuniform mat4 pieces[${MOST}];`;

/** Teaches a material where the pieces are. What else it does to position and normal still gets each piece's own. */
export function rigged(material) {
  const before = material.onBeforeCompile;
  const uniform = { value: Array.from({ length: MOST }, () => new THREE.Matrix4()) };
  material.userData.pieces = uniform;
  material.onBeforeCompile = (shader, renderer) => {
    before.call(material, shader, renderer);
    shader.uniforms.pieces = uniform;
    shader.vertexShader = shader.vertexShader.replace('#include <common>', HEAD)
      .replace('#include <beginnormal_vertex>', 'vec3 objectNormal = mat3( pieces[ int( piece ) ] ) * normal;')
      .replace('#include <begin_vertex>', 'vec3 transformed = ( pieces[ int( piece ) ] * vec4( position, 1.0 ) ).xyz;');
  };
  const { customProgramCacheKey } = material;
  const key = customProgramCacheKey.call({ onBeforeCompile: before }); // by default the text of what it does before compiling
  material.customProgramCacheKey = () => `rig|${key}`;
  return material;
}

/**
 * Draws all of these meshes, somewhere below group, as one that is added to it. They stay where they are in the tree, to be
 * moved, turned and hidden as before, but have no shape of their own any more. material: from rigged(), the same for all.
 */
export function rig(group, meshes, material) {
  if (meshes.length > MOST) throw new Error(`a rig has at most ${MOST} pieces`);
  const geometry = mergeGeometries(meshes.map(({ geometry: g }, i) => {
    const flat = g.index ? g.toNonIndexed() : g;
    return flat.setAttribute('piece', new THREE.Float32BufferAttribute(new Float32Array(flat.attributes.position.count).fill(i), 1));
  }));
  const whole = new THREE.Mesh(geometry, material);
  whole.frustumCulled = false; // it is all round the driver, and what turns would need new bounds
  for (const mesh of meshes) {
    mesh.geometry = new THREE.BufferGeometry();
    mesh.layers.mask = 0;
  }
  whole.userData.rig = meshes;
  const back = new THREE.Matrix4();
  const { value } = material.userData.pieces;
  whole.onBeforeRender = () => {
    back.copy(whole.matrixWorld).invert();
    meshes.forEach((mesh, i) => {
      if (shows(mesh, group)) value[i].multiplyMatrices(back, mesh.matrixWorld);
      else value[i].copy(NOTHING);
    });
  };
  group.add(whole);
  return whole;
}

/** Is it visible, as far up as group? */
function shows(mesh, group) {
  for (let o = mesh; o && o !== group; o = o.parent) if (!o.visible) return false;
  return true;
}
