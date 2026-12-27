// Pictures drawn in the browser. An iPhone may wipe a canvas that waits too long, so each picture goes to the graphics
// chip as soon as it is finished, not when it first comes into sight, and its canvas gives back its memory.
import * as THREE from 'three';

let renderer = null;
const waiting = new Set(); // finished, but not yet handed over
const pictures = new Set(); // all that are in use

/** Give it the renderer once, before anything is drawn. Without one (in the tests) pictures stay on their canvases. */
export function setUpPictures(webgl) {
  renderer = webgl;
  // A phone may throw everything away while another app is in front: draw it all again.
  renderer.domElement.addEventListener('webglcontextrestored', () => { for (const p of pictures) { p.paint(); send(p); } });
}

function send({ texture, canvas, once }) {
  renderer.initTexture(texture);
  if (once) canvas.width = canvas.height = 0;
}

/**
 * Keep an eye on a picture. paint: draws it all over again. once: it never changes, so its canvas can go.
 * It is sent at the next handOver(), so that its wrapping and colors can still be set until then.
 */
export function look(texture, canvas, paint, once = false) {
  const p = { texture, canvas, paint, once };
  pictures.add(p);
  waiting.add(p);
  texture.addEventListener('dispose', () => { pictures.delete(p); waiting.delete(p); });
  return texture;
}

/** Hand over what is finished. Costs nothing when nothing waits. */
export function handOver() {
  if (!renderer || !waiting.size) return;
  for (const p of waiting) send(p);
  waiting.clear();
}

/** The pixels of a picture from canvasTexture(), whether or not it was handed over: { data, width, height }. */
export function pixelsOf(texture) {
  const { image } = texture;
  if (image.data) return image;
  const p = [...pictures].find((o) => o.texture === texture);
  const gone = !image.width;
  if (gone) p.paint();
  const pixels = image.getContext('2d').getImageData(0, 0, image.width, image.height);
  if (gone) image.width = image.height = 0;
  return pixels;
}

/** A picture that stays as it is. draw(ctx, w, h) */
export function canvasTexture(w, h, draw) {
  const canvas = document.createElement('canvas');
  const paint = () => {
    canvas.width = w;
    canvas.height = h;
    draw(canvas.getContext('2d'), w, h);
  };
  paint();
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 16;
  return look(texture, canvas, paint, true);
}
