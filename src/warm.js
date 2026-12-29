// The programs of the graphics chip. three.js has one made the first time that something is drawn, and the picture stands still
// until it is there: along a road, whenever something new comes into view. Here they are made ahead of time, a few in each frame.
import { breathe } from './boot.js';

const SLICE = 5; // ms a frame

/** One mesh for each program that a scene may need: those with the same material and the same kind of shape share it. */
export function samples(scene) {
  const known = new Set();
  const list = [];
  scene.traverse((o) => {
    if (!(o.isMesh || o.isPoints || o.isLine || o.isSprite) || !o.material || !o.layers.mask) return;
    const kind = `${o.isInstancedMesh ? `many${o.instanceColor ? ' colored' : ''}` : ''}${o.isSkinnedMesh ? 'bones' : ''}${o.receiveShadow}|${Object.keys(o.geometry.attributes)}`;
    const keys = [o.material].flat().map((m) => `${m.uuid}|${kind}`).filter((key) => !known.has(key));
    if (keys.length) list.push(o);
    for (const key of keys) known.add(key);
  });
  return list;
}

/** Has them made, for each of these targets (null: the screen), unless busy() says to stop. */
export async function warmUp(renderer, scene, camera, targets, busy = () => false) {
  const list = samples(scene);
  for (const target of targets) {
    for (let i = 0; i < list.length;) {
      await breathe();
      if (busy()) return;
      const before = renderer.getRenderTarget();
      renderer.setRenderTarget(target);
      for (const since = performance.now(); i < list.length && performance.now() - since < SLICE; i++) {
        const one = list[i];
        renderer.compile({ traverse: (visit) => visit(one), traverseVisible() {} }, camera, scene);
      }
      renderer.setRenderTarget(before);
    }
  }
}
