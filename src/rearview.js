// The reverse camera: a wide view from the back of the car for the dashboard screen, with lines that
// show where the car is about to go. It is drawn only while the car is in reverse.
import * as THREE from 'three';
import { CAR } from './garage.js';
import { isNight, night } from './nightview.js';
import { seesAll } from './layers.js';

const DEG = Math.PI / 180;
export const FOOT = 0.3048;
export const SCREEN = { width: 0.26, height: 0.15 }; // m, the dashboard screen
const SHAPE = SCREEN.width / SCREEN.height;
/** The lens, in m from the middle of the car and above the road. */
const LENS = { get x() { return -CAR.front + 0.03; }, y: 1, down: 36 * DEG, across: 116 * DEG };
const TAN = [Math.tan(LENS.across / 2), Math.tan(LENS.across / 2) / SHAPE];
/** How far each line is behind the bumper. */
export const LINES = [{ at: 1.5 * FOOT, color: '#ff3b30' }, { at: 3 * FOOT, color: '#ffc21a' }, { at: 10 * FOOT, color: '#3ddc6a' }];

/** Where a bumper corner is after backing up by s metres. side: -1 left, 1 right; steer: rad at the front wheels, right positive. */
export function backPath(steer, side, s) {
  const [x, z] = [-CAR.front, side * CAR.half];
  const curve = Math.tan(steer) / CAR.wheelbase; // 1 / radius of the turn
  if (Math.abs(curve) < 1e-4) return { x: x - s, z };
  const axle = -CAR.wheelbase / 2;
  const a = -s * curve;
  const [dx, dz] = [x - axle, z - 1 / curve];
  return { x: axle + dx * Math.cos(a) - dz * Math.sin(a), z: 1 / curve + dx * Math.sin(a) + dz * Math.cos(a) };
}

/** A point on the road in the picture: 0..1 from its left and top edges, mirrored as the driver sees it. */
export function onScreen({ x, z }) {
  const back = LENS.x - x;
  const ahead = back * Math.cos(LENS.down) + LENS.y * Math.sin(LENS.down);
  const up = back * Math.sin(LENS.down) - LENS.y * Math.cos(LENS.down);
  if (ahead < 0.05) return null;
  return { u: 0.5 + z / ahead / TAN[0] / 2, v: 0.5 - up / ahead / TAN[1] / 2 };
}

/** A flat panel with rounded corners. */
export function rounded(w, h, r) {
  const s = new THREE.Shape();
  const [a, b] = [w / 2, h / 2];
  s.moveTo(-a + r, -b).lineTo(a - r, -b).quadraticCurveTo(a, -b, a, -b + r).lineTo(a, b - r).quadraticCurveTo(a, b, a - r, b)
    .lineTo(-a + r, b).quadraticCurveTo(-a, b, -a, b - r).lineTo(-a, -b + r).quadraticCurveTo(-a, -b, -a + r, -b);
  return s;
}
export function glassPane(w, h, r) {
  const g = new THREE.ShapeGeometry(rounded(w, h, r), 5);
  const { position, uv } = g.attributes;
  for (let i = 0; i < uv.count; i++) uv.setXY(i, position.getX(i) / w + 0.5, position.getY(i) / h + 0.5);
  return g;
}

export class RearCamera {
  /** few: a phone, which draws it every second frame. */
  constructor(few) {
    this.few = few;
    this.turn = 0;
    this.size = few ? [384, 222] : [520, 300];
    this.target = new THREE.WebGLRenderTarget(...this.size, { samples: 4, type: THREE.HalfFloatType });
    this.camera = seesAll(new THREE.PerspectiveCamera((2 * Math.atan(TAN[1])) / DEG, SHAPE, 0.1, 500));
    const canvas = document.createElement('canvas');
    canvas.width = 780;
    canvas.height = 450;
    this.ctx = canvas.getContext('2d');
    this.lines = new THREE.CanvasTexture(canvas);
    this.lines.colorSpace = THREE.SRGBColorSpace;
    this.drawn = null;
    this.drops = Array.from({ length: 9 }, () => [Math.random(), Math.random() * 0.8, 9 + Math.random() * 17]);
    this.aim = new THREE.Vector3();
  }

  /** The picture and its lines as two panels, for the dashboard or for a phone's screen. */
  panels(w, h, r, options = {}) {
    const material = (map, more) => new THREE.MeshBasicMaterial({ map, fog: false, side: THREE.DoubleSide, ...more, ...options });
    const picture = new THREE.Mesh(glassPane(w, h, r), material(this.target.texture));
    picture.scale.x = -1; // mirrored, so the car's left is on the left
    const over = new THREE.Mesh(glassPane(w, h, r), material(this.lines, { transparent: true, toneMapped: false }));
    over.position.z = 0.0008;
    return [picture, over];
  }

  /** A softer picture, for a phone that cannot keep up. False once it is as soft as it gets. */
  soften() {
    if (this.size[0] < 250) return false;
    this.size = this.size.map((n) => Math.round(n * 0.75));
    this.target.setSize(...this.size);
    return true;
  }

  drawLines(steer, rain) {
    const { ctx } = this;
    const { width: W, height: H } = ctx.canvas;
    const at = (side, s) => { const p = onScreen(backPath(steer, side, s)); return [p.u * W, p.v * H]; };
    ctx.clearRect(0, 0, W, H);
    ctx.lineCap = ctx.lineJoin = 'round';
    const stroke = (points, color, width) => {
      ctx.beginPath();
      points.forEach(([x, y], i) => ctx[i ? 'lineTo' : 'moveTo'](x, y));
      ctx.strokeStyle = '#0009';
      ctx.lineWidth = width + 5;
      ctx.stroke();
      ctx.strokeStyle = color;
      ctx.lineWidth = width;
      ctx.stroke();
    };
    let from = 0.12;
    for (const { at: to, color } of LINES) {
      for (const side of [-1, 1]) stroke(Array.from({ length: 13 }, (_, i) => at(side, from + ((to - from) * i) / 12)), color, 8);
      from = to;
    }
    for (const { at: s, color } of LINES) stroke([at(-1, s), at(1, s)], color, 7);
    // The car's own bumper along the bottom
    ctx.beginPath();
    ctx.moveTo(0, H);
    ctx.lineTo(0, H * 0.965);
    ctx.quadraticCurveTo(W / 2, H * 0.895, W, H * 0.965);
    ctx.lineTo(W, H);
    ctx.fillStyle = isNight() ? '#4a4d50' : '#c9ccc9';
    ctx.fill();
    ctx.strokeStyle = '#17191b';
    ctx.lineWidth = 6;
    ctx.stroke();
    if (rain) {
      for (const [x, y, r] of this.drops) {
        ctx.beginPath();
        ctx.ellipse(x * W, y * H, r, r * 1.15, 0, 0, 2 * Math.PI);
        ctx.fillStyle = '#dfe8ee50';
        ctx.fill();
        ctx.beginPath();
        ctx.arc(x * W - r * 0.3, y * H - r * 0.4, r * 0.25, 0, 2 * Math.PI);
        ctx.fillStyle = '#ffffff90';
        ctx.fill();
      }
    }
    this.lines.needsUpdate = true;
  }

  /** car: the model's root; hide: what the lens must not see; beam: the headlight, lent to the reverse lights for this picture. */
  update(renderer, scene, { car, steer, rain, far, hide, beam }) {
    const key = `${CAR.slug}|${Math.round(steer * 150)}|${rain > 0.05}|${isNight()}`;
    if (key !== this.drawn) { this.drawn = key; this.drawLines(steer, rain > 0.05); }
    if (this.few && this.turn++ % 2) return;
    const { camera } = this;
    if (camera.far !== far) { camera.far = far; camera.updateProjectionMatrix(); }
    const place = (v, x, y, z) => v.set(x, y - CAR.rideHeight, z).applyQuaternion(car.quaternion).add(car.position);
    place(camera.position, LENS.x, LENS.y, 0);
    camera.up.set(0, 1, 0).applyQuaternion(car.quaternion);
    camera.lookAt(place(this.aim, LENS.x - Math.cos(LENS.down), LENS.y - Math.sin(LENS.down), 0));

    const shown = hide.map((o) => o.visible);
    for (const o of hide) o.visible = false;
    const { autoUpdate } = renderer.shadowMap;
    renderer.shadowMap.autoUpdate = false;
    let restore = null;
    if (isNight()) {
      const { intensity, distance, angle, penumbra, decay } = beam;
      const old = [beam.position.clone(), beam.target.position.clone(), night.beamPos.value.clone(), night.beamDir.value.clone(), night.beamReach.value];
      restore = () => {
        Object.assign(beam, { intensity, distance, angle, penumbra, decay });
        beam.position.copy(old[0]);
        beam.target.position.copy(old[1]);
        night.beamPos.value.copy(old[2]);
        night.beamDir.value.copy(old[3]);
        night.beamReach.value = old[4];
      };
      Object.assign(beam, { intensity: 4.5, distance: 101, angle: 1.25, penumbra: 0.6, decay: 0 });
      place(beam.position, -CAR.front - 0.02, 0.85, 0);
      place(beam.target.position, -CAR.front - 10, -1.5, 0);
      night.beamPos.value.copy(beam.position);
      night.beamDir.value.subVectors(beam.target.position, beam.position).normalize();
      night.beamReach.value = 12;
    }
    renderer.setRenderTarget(this.target);
    renderer.render(scene, camera);
    renderer.setRenderTarget(null);
    restore?.();
    renderer.shadowMap.autoUpdate = autoUpdate;
    hide.forEach((o, i) => { o.visible = shown[i]; });
  }
}
