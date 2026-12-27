// The rearview mirror and both side mirrors: cameras that look back, drawn to small textures.
import * as THREE from 'three';
import { toCreasedNormals } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { isNight } from './nightview.js';
import { CAR } from './physics.js';
import { EYE, wide } from './cabin.js';
import { glassPane, rounded } from './rearview.js';

const DEG = Math.PI / 180;
const FAR = 500; // m

// eye: where the picture is taken; at: the glass. Both from the ground up in a sedan; fit() moves them with the driver.
// The pictures are flipped, so what is on the car's left is on the left of each mirror.
const MIRRORS = {
  center: { eye: [-0.8, 1.3, 0], at: [0.285, 1.318, 0], size: [0.24, 0.07], pixels: [256, 128], across: 58, out: 0, down: 0 },
  left: { eye: [0.65, 0.98, -1.02], at: [0.7, 0.98, -1.02], size: [0.18, 0.12], pixels: [160, 128], across: 45, out: -18, down: 4 },
  right: { eye: [0.65, 0.98, 1.02], at: [0.7, 0.98, 1.02], size: [0.18, 0.12], pixels: [160, 128], across: 45, out: 18, down: 4 },
};
export const CENTER_SHAPE = MIRRORS.center.size[0] / MIRRORS.center.size[1];

function picture(width, height, draw) {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  draw(canvas.getContext('2d'));
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}

/** The car's own back window and headrests, which frame the view in the center mirror. */
const rearWindow = () => picture(1024, 300, (ctx) => {
  ctx.fillStyle = '#1d2124';
  ctx.beginPath();
  ctx.rect(0, 0, 1024, 300);
  ctx.moveTo(88, 8);
  ctx.lineTo(936, 8);
  ctx.quadraticCurveTo(958, 8, 966, 30);
  ctx.lineTo(1010, 256);
  ctx.quadraticCurveTo(1014, 282, 992, 282);
  ctx.lineTo(32, 282);
  ctx.quadraticCurveTo(10, 282, 14, 256);
  ctx.lineTo(58, 30);
  ctx.quadraticCurveTo(66, 8, 88, 8);
  ctx.fill('evenodd');
  for (const x of [210, 694]) { ctx.beginPath(); ctx.roundRect(x, 206, 120, 110, 24); ctx.fill(); }
});

/** The flank of the car along the inner edge of a side mirror. */
const flank = (inner) => picture(160, 108, (ctx) => {
  if (inner < 0) { ctx.translate(160, 0); ctx.scale(-1, 1); } // drawn for a car on the right of the picture
  ctx.fillStyle = '#22282d';
  ctx.beginPath(); ctx.moveTo(147, 44); ctx.lineTo(160, 18); ctx.lineTo(160, 58); ctx.lineTo(146, 48); ctx.fill();
  ctx.fillStyle = '#e4e6e3';
  ctx.beginPath(); ctx.moveTo(146, 47); ctx.lineTo(160, 56); ctx.lineTo(160, 108); ctx.lineTo(152, 108); ctx.lineTo(145, 62); ctx.fill();
});

/** What holds the glass: thin at its edge, and rounded off behind. */
function housing(w, h, r, deep) {
  const lip = 0.003;
  const g = new THREE.ExtrudeGeometry(rounded(w + lip, h + lip, r), { depth: deep - 0.006, steps: 4, bevelEnabled: true, bevelThickness: 0.003, bevelSize: 0.0025, bevelSegments: 2, curveSegments: 6 }).translate(0, 0, -deep + 0.002);
  const p = g.attributes.position;
  for (let i = 0; i < p.count; i++) { const t = Math.min(1, Math.max(0, -p.getZ(i) / deep)); p.setXY(i, p.getX(i) * (1 - 0.35 * t * t), p.getY(i) * (1 - 0.4 * t * t)); }
  return toCreasedNormals(g, 0.7);
}

export class Mirrors {
  /** few: a phone, which draws at most one mirror a frame. */
  constructor(few) {
    this.few = few;
    this.turn = 0;
    this.root = new THREE.Group(); // goes into the car, from the ground up
    const plastic = new THREE.MeshStandardMaterial({ color: '#1b1e21', roughness: 0.45 });
    this.all = Object.fromEntries(Object.entries(MIRRORS).map(([name, spec]) => {
      const [w, h] = spec.size;
      const target = new THREE.WebGLRenderTarget(...spec.pixels, { samples: 4, type: THREE.HalfFloatType });
      const tall = 2 * Math.atan(Math.tan((spec.across / 2) * DEG) / (w / h)) / DEG;
      const camera = new THREE.PerspectiveCamera(tall, w / h, 0.5, FAR);
      const frame = name === 'center' ? rearWindow() : flank(Math.sign(-spec.at[2]));
      const mount = new THREE.Group();
      const bend = name === 'center' ? 0.018 : 0.026; // of the corners
      const glass = new THREE.Mesh(glassPane(w, h, bend), new THREE.MeshBasicMaterial({ map: target.texture, fog: false }));
      glass.scale.x = -1;
      const over = new THREE.Mesh(glassPane(w, h, bend), new THREE.MeshBasicMaterial({ map: frame, transparent: true, fog: false }));
      over.position.z = 0.001;
      const shell = new THREE.Mesh(housing(w, h, bend, name === 'center' ? 0.02 : 0.06), plastic);
      mount.add(shell, glass, over);
      this.root.add(mount);
      return [name, { spec, target, camera, frame, mount, eye: new THREE.Vector3(), aim: new THREE.Vector3() }];
    }));
    // The stalk that holds the center mirror to the windshield header
    this.stalk = new THREE.Mesh(new THREE.CylinderGeometry(0.006, 0.009, 0.06, 12), plastic);
    this.root.add(this.stalk);
    this.point = new THREE.Vector3();
    this.rest = false; // draw them a third as often
    this.waited = 0;
    this.backing = false;
    this.fit();
  }

  /** Moves the mirrors to where the vehicle has them. */
  fit() {
    const { ahead, seatHeight, rideHeight } = CAR;
    for (const { spec, mount, eye, aim } of Object.values(this.all)) {
      const place = (v, [x, y, z]) => v.set(x + ahead, y + seatHeight, z * wide());
      place(mount.position, spec.at);
      place(eye, spec.eye).y -= rideHeight;
      // The glass faces halfway between the driver and what it shows.
      aim.set(-Math.cos(spec.out * DEG), 0, Math.sin(spec.out * DEG));
      const driver = new THREE.Vector3(EYE.x, EYE.y + rideHeight, EYE.z).sub(mount.position).normalize();
      const normal = driver.add(aim).setY(0).normalize();
      mount.quaternion.setFromRotationMatrix(new THREE.Matrix4().lookAt(normal, new THREE.Vector3(), new THREE.Vector3(0, 1, 0)));
      aim.y = -Math.tan(spec.down * DEG);
    }
    this.stalk.position.set(0.305 + ahead, 1.365 + seatHeight, 0);
  }

  /** Is this mirror's glass on the screen? */
  seen(mirror, view) {
    const p = mirror.mount.getWorldPosition(this.point).project(view);
    return Math.abs(p.x) < 1.2 && Math.abs(p.y) < 1.2 && Math.abs(p.z) < 1;
  }

  /** Redraw the mirrors that are due. pinned: the center one is also shown on the screen itself. */
  update(renderer, scene, view, car, far, hide, pinned) {
    // Less often on a slow phone at night, and while the reverse camera is drawn too
    if (((this.rest && isNight()) || this.backing) && ++this.waited % 3) return;
    this.turn++;
    const { center, left, right } = this.all;
    const sides = [left, right].filter((m) => this.seen(m, view));
    const side = this.turn % 2 ? sides[(this.turn >> 1) % sides.length] : null; // side mirrors: every second frame
    const middle = (pinned || this.seen(center, view)) && !(this.few && this.turn % 2) ? center : null;
    const due = [middle, side].filter(Boolean);
    if (!due.length) return;
    const shown = hide.map((o) => o.visible);
    for (const o of hide) o.visible = false;
    const { autoUpdate } = renderer.shadowMap;
    renderer.shadowMap.autoUpdate = false; // the shadows of the last frame will do
    for (const mirror of due) {
      const { camera, target, eye, aim } = mirror;
      if (camera.far !== far) { camera.far = far; camera.updateProjectionMatrix(); }
      camera.position.copy(eye).applyQuaternion(car.quaternion).add(car.position);
      camera.up.set(0, 1, 0).applyQuaternion(car.quaternion);
      camera.lookAt(this.point.copy(aim).applyQuaternion(car.quaternion).add(camera.position));
      renderer.setRenderTarget(target);
      renderer.render(scene, camera);
    }
    renderer.setRenderTarget(null);
    renderer.shadowMap.autoUpdate = autoUpdate;
    hide.forEach((o, i) => { o.visible = shown[i]; });
  }
}
