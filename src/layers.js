// Which camera sees what. A thing is on layer 0, where everybody does, unless one of these says otherwise.
export const LAYER = {
  copy: 1, // the shadows that were drawn before: only the sun's map, see shadows.js
  stands: 2, // seen by all, but its shadow is only drawn now and then
  casts: 3, // a shape for shadows, which nobody sees
  shade: 6, // a shape for shadows that moves
  close: 4, // too fine for a mirror of 256 pixels
  mirrored: 5, // stands in for something fine in the mirrors
};

/** Every camera that looks at a level needs this. mirror: one with a small picture. */
export function seesAll(camera, mirror = false) {
  camera.layers.enable(LAYER.stands);
  camera.layers.enable(mirror ? LAYER.mirrored : LAYER.close);
  return camera;
}

/** Not for the mirrors. */
export const onlyClose = (object) => { object.layers.set(LAYER.close); return object; };
