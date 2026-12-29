// What stands round the student, seen in the puddles of a wet road: the world from below its surface, drawn once more, small,
// and looked up by the road's own shader (see roadway() in surfaces.js). Without it puddles show a plain picture of the sky.
import * as THREE from 'three';
import { puddle } from './surfaces.js';
import { seesAll } from './layers.js';

export const POOLS_FROM = 0.35; // how wet a road is when the first puddles stand on it
const SHARE = { fine: 0.5, phone: 0.4 }; // of the screen's height and width
const [NEAR, AHEAD] = [4, 34]; // m before the eye: the water's level goes through the road at these two
const LAND = 260; // m to the farthest hillside that shows in a puddle
const ABOVE = 0.06; // m over the water, below which nothing is drawn: the road itself, and what lies on it

/** The road as a plane, for reflections: through the ground at two places before the eye. */
export function levelAt(eye, ahead, height, spot, normal) {
  const [x, z] = [ahead.x, ahead.z];
  const [near, far] = [NEAR, AHEAD].map((d) => height(eye.x + x * d, eye.z + z * d));
  const slope = (far - near) / (AHEAD - NEAR);
  spot.set(eye.x + x * NEAR, near, eye.z + z * NEAR);
  return normal.set(-slope * x, 1, -slope * z).normalize();
}

/** Is any corner of the top of a box higher than the water there, by more than a curb? */
function rises({ min, max }, normal, spot) {
  for (const x of [min.x, max.x]) for (const z of [min.z, max.z]) if ((x - spot.x) * normal.x + (max.y - spot.y) * normal.y + (z - spot.z) * normal.z > 0.6) return true;
  return false;
}

/** The pieces of land in a scene, with the box round each. */
function landOf(scene) {
  scene.updateMatrixWorld();
  const list = [];
  const add = (mesh) => { if (mesh.isMesh && mesh.material.userData?.ground) list.push({ mesh, box: new THREE.Box3().setFromObject(mesh) }); };
  scene.traverse((o) => { if (!o.parent?.all) add(o); });
  for (const group of scene.children) group.all?.forEach(add); // also what is too far off to be in the scene now
  return list;
}

export class Puddles {
  constructor(renderer, phone) {
    Object.assign(this, { renderer, phone, share: phone ? SHARE.phone : SHARE.fine, off: false, turn: 0, grounds: new WeakMap() });
    this.target = new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType });
    this.camera = seesAll(new THREE.PerspectiveCamera());
    this.camera.matrixAutoUpdate = true;
    Object.assign(this, { size: new THREE.Vector2(), ahead: new THREE.Vector3(), normal: new THREE.Vector3(), spot: new THREE.Vector3(), eye: new THREE.Vector3(), aim: new THREE.Vector3(), up: new THREE.Vector3() });
    Object.assign(this, { plane: new THREE.Plane(), clip: new THREE.Vector4(), corner: new THREE.Vector4() });
    puddle.mirrorMap.value = this.target.texture;
  }

  /** For good: a phone that can't keep up has better uses for its time. */
  stop() {
    if (this.off) return false;
    this.off = true;
    puddle.mirrorOn.value = 0;
    this.target.dispose();
    return true;
  }

  /** Just before the frame itself is drawn. hide: what is not to show in the water. height(x, z): of the road, m. */
  update(scene, view, { wet, rain, dt, height, hide }) {
    puddle.mirrorOn.value = 0;
    if (this.off) return;
    // Once for every place, even when dry: its shaders are then ready, and the first puddle holds nobody up
    const first = !this.grounds.has(scene);
    if (!first && wet <= POOLS_FROM) return;
    if (first) this.grounds.set(scene, landOf(scene));
    puddle.rainfall.value = rain;
    puddle.clock.value = (puddle.clock.value + dt) % 600;
    if (first || !this.phone || this.turn++ % 2 === 0) { if (!this.draw(scene, view, height, hide)) return; }
    puddle.mirrorOn.value = wet > POOLS_FROM ? 1 : 0;
  }

  /** After it: nothing else that shows a road sees it from here. */
  rest() { puddle.mirrorOn.value = 0; }

  draw(scene, view, height, hide) {
    const { renderer, target, camera, size, ahead, normal, spot, eye, aim, up, plane, clip, corner } = this;
    view.updateWorldMatrix(true, false);
    eye.setFromMatrixPosition(view.matrixWorld);
    view.getWorldDirection(ahead).setY(0).normalize();
    levelAt(eye, ahead, height, spot, normal);
    const over = aim.subVectors(eye, spot).dot(normal);
    if (over < 0.2) { this.turn = 0; return false; }

    renderer.getDrawingBufferSize(size).multiplyScalar(this.share).floor();
    if (target.width !== size.x || target.height !== size.y) target.setSize(size.x, size.y);

    // The eye as far below the water as it is above, looking up as steeply as it looks down
    view.getWorldDirection(aim).reflect(normal);
    up.set(0, 1, 0).transformDirection(view.matrixWorld).reflect(normal);
    camera.position.copy(eye).addScaledVector(normal, -2 * over);
    camera.up.copy(up);
    camera.lookAt(aim.add(camera.position));
    camera.updateMatrixWorld();
    camera.near = view.near;
    camera.far = view.far;
    camera.projectionMatrix.copy(view.projectionMatrix);
    puddle.mirrorWay.value.set(0.5, 0, 0, 0.5, 0, 0.5, 0, 0.5, 0, 0, 0.5, 0.5, 0, 0, 0, 1).multiply(camera.projectionMatrix).multiply(camera.matrixWorldInverse);
    puddle.mirrorSpot.value.copy(spot);
    puddle.mirrorUp.value.copy(normal);

    // Its near plane lies on the water, so that nothing below gets into the picture (Lengyel, Oblique View Frustum)
    plane.setFromNormalAndCoplanarPoint(normal, aim.copy(spot).addScaledVector(normal, ABOVE)).applyMatrix4(camera.matrixWorldInverse);
    clip.set(plane.normal.x, plane.normal.y, plane.normal.z, plane.constant);
    const { elements: p } = camera.projectionMatrix;
    corner.set((Math.sign(clip.x) + p[8]) / p[0], (Math.sign(clip.y) + p[9]) / p[5], -1, (1 + p[10]) / p[14]);
    clip.multiplyScalar(2 / clip.dot(corner));
    [p[2], p[6], p[10], p[14]] = [clip.x, clip.y, clip.z + 1, clip.w];
    camera.projectionMatrixInverse.copy(camera.projectionMatrix).invert();

    // Of the land only what rises over the water close by can show in it
    for (const { mesh, box } of this.grounds.get(scene)) if (box.distanceToPoint(eye) > LAND || !rises(box, normal, spot)) hide.push(mesh);
    const shown = hide.map((o) => o.visible);
    for (const o of hide) o.visible = false;
    for (const m of puddle.roads) m.visible = false; // a road can't show in itself
    const { autoUpdate, needsUpdate } = renderer.shadowMap;
    renderer.shadowMap.autoUpdate = renderer.shadowMap.needsUpdate = false; // the shadows of the last frame will do
    renderer.setRenderTarget(target);
    renderer.render(scene, camera);
    renderer.setRenderTarget(null);
    Object.assign(renderer.shadowMap, { autoUpdate, needsUpdate });
    for (const m of puddle.roads) m.visible = true;
    hide.forEach((o, i) => { o.visible = shown[i]; });
    return true;
  }
}
