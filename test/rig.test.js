import assert from 'node:assert/strict';
import test from 'node:test';
import * as THREE from 'three';
import { rig, rigged } from '../src/rig.js';

test('pieces drawn at once stay where their meshes are, follow them, and vanish with them', () => {
  const material = rigged(new THREE.MeshBasicMaterial());
  const car = new THREE.Group();
  const group = new THREE.Group();
  const mount = new THREE.Group();
  car.position.set(5000, 20, -3000);
  car.add(group.add(mount));
  mount.position.set(1, 2, 3);
  const [still, wheel] = [0, 1].map(() => new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), material));
  mount.add(still, wheel);
  const whole = rig(group, [still, wheel], material);
  const { piece, position } = whole.geometry.attributes;
  assert.equal(position.count, 72);
  assert.equal(piece.getX(0) + piece.getX(71), 1);
  const where = (i, at = [0, 0, 1]) => new THREE.Vector3(...at).applyMatrix4(material.userData.pieces.value[i]).toArray().map((v) => +v.toFixed(6));
  const draw = () => { car.updateMatrixWorld(true); whole.onBeforeRender(); };
  draw();
  assert.deepEqual(where(0), [1, 2, 4]);
  wheel.rotation.y = Math.PI / 2;
  draw();
  assert.deepEqual([where(0), where(1)], [[1, 2, 4], [2, 2, 3]]);
  mount.visible = false;
  draw();
  assert.ok(material.userData.pieces.value.slice(0, 2).every((m) => m.elements.every((v) => v === 0)));
  assert.equal(still.layers.mask, 0);

  const shader = { uniforms: {}, vertexShader: THREE.ShaderLib.lambert.vertexShader, fragmentShader: '' };
  material.onBeforeCompile(shader);
  assert.equal(shader.uniforms.pieces, material.userData.pieces);
  assert.ok(shader.vertexShader.includes('pieces[ int( piece ) ] * vec4( position') && shader.vertexShader.includes('mat3( pieces['));
});
