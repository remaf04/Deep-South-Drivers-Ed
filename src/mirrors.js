// The rearview mirror and both side mirrors: cameras that look back, drawn to small textures.
import * as THREE from 'three';
import { mergeGeometries, toCreasedNormals } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { isNight } from './nightview.js';
import { CAR } from './physics.js';
import { canvasTexture as picture } from './pictures.js';
import { EYE, wide } from './cabin.js';
import { mirrorsOf, sideMirror, sizeOf } from './mirrorshapes.js';
import { seesAll } from './layers.js';

const DEG = Math.PI / 180;
const FAR = 500; // m

// The center mirror: eye is where its picture is taken, at the glass. Both from the ground up in a sedan; fit() moves them
// with the driver. The pictures are flipped, so what is on the car's left is on the left of each mirror.
const CENTER = { eye: [-0.8, 1.3, 0], x: 0.285, across: 58 };
const AGE = 45; // ms: on a phone each picture is drawn again after this long, whatever the number of frames
const PIXELS = { center: [256, 128], left: [160, 128], right: [160, 128] };
export const CENTER_SHAPE = 0.24 / 0.07; // of the large copy for a phone held upright
const [PLASTIC, PAINT, CHROME] = ['#1b1e21', '#c3c8c9', '#a9b0b5']; // PAINT: the hood's, as seen from the seat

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

/**
 * What is always in a side mirror: the car's own flank along the inner edge, with the handle of the back door, and on
 * the right the words that the law asks for. level: how far down the glass the horizon is, 0..1.
 */
const flank = (right, [wide, high], level, spot) => {
  const [W, H] = [512, Math.round((512 * high) / wide)];
  return picture(W, H, (ctx) => {
    ctx.save();
    if (right) { ctx.translate(W, 0); ctx.scale(-1, 1); } // drawn for the left mirror, the car on the right of it
    const y = (v) => H * (level + v);
    const fill = (color, points) => { ctx.fillStyle = color; ctx.beginPath(); points.forEach(([x, v], i) => ctx[i ? 'lineTo' : 'moveTo'](W * x, y(v))); ctx.fill(); };
    fill('#22282d', [[0.912, -0.05], [0.95, -0.24], [1.01, -0.5], [1.01, 0.12], [0.908, 0.04]]); // windows
    fill('#9ea4a4', [[0.906, 0.04], [1.01, 0.12], [1.01, 0.9], [0.95, 0.9], [0.904, 0.3]]); // doors, in their own shade
    fill('#c9cdcb', [[0.906, 0.04], [1.01, 0.12], [1.01, 0.3], [0.905, 0.13]]);
    fill('#5d6365', [[0.945, 0.115], [0.99, 0.158], [0.99, 0.2], [0.945, 0.148]]);
    fill('#e9ebe8', [[0.943, 0.105], [0.992, 0.148], [0.992, 0.172], [0.943, 0.124]]);
    if (spot) { // the rounder glass in the outer corner, where its edge catches the light
      ctx.strokeStyle = 'rgba(20,24,27,0.75)';
      ctx.lineWidth = 5;
      ctx.beginPath();
      ctx.moveTo(0, H * 0.4);
      ctx.lineTo(W * 0.16, H * 0.4);
      ctx.quadraticCurveTo(W * 0.3, H * 0.4, W * 0.3, H * 0.24);
      ctx.lineTo(W * 0.3, 0);
      ctx.stroke();
    }
    ctx.restore();
    if (!right) return;
    ctx.fillStyle = 'rgba(245,247,248,0.7)';
    ctx.textAlign = 'center';
    ctx.font = `600 ${Math.round(W * 0.034)}px sans-serif`;
    ctx.fillText('OBJECTS IN MIRROR ARE', W * 0.55, H * 0.86);
    ctx.fillText('CLOSER THAN THEY APPEAR', W * 0.55, H * 0.925);
  });
};

/** A closed line through points, with its corners rounded off. */
function outline(points, r) {
  const shape = new THREE.Shape();
  const n = points.length;
  points.forEach(([x, y], i) => {
    const near = ([a, b]) => { const l = Math.hypot(a - x, b - y); const t = Math.min(r / l, 0.48); return [x + (a - x) * t, y + (b - y) * t]; };
    const [from, to] = [near(points[(i + n - 1) % n]), near(points[(i + 1) % n])];
    shape[i ? 'lineTo' : 'moveTo'](...from);
    shape.quadraticCurveTo(x, y, ...to);
  });
  shape.closePath();
  return shape;
}

/** The glass itself: a picture fills it from edge to edge, turned over if flipped. */
function pane(shape, [w, h], flipped) {
  const g = new THREE.ShapeGeometry(shape, 4);
  const { position, uv } = g.attributes;
  for (let i = 0; i < uv.count; i++) uv.setXY(i, (flipped ? -1 : 1) * position.getX(i) / w + 0.5, position.getY(i) / h + 0.5);
  return g;
}

/** What holds the glass: its outline drawn back through rings of [m behind the front, size], and closed at both ends. */
function housing(shape, rings, colorOf) {
  const line = shape.getPoints(3);
  if (line[0].distanceTo(line.at(-1)) < 1e-6) line.pop();
  if (THREE.ShapeUtils.area(line) < 0) line.reverse();
  const at = (p, [z, s]) => [p.x * s, p.y * s, -z];
  const spots = [];
  for (let i = 1; i < rings.length; i++) line.forEach((p, k) => {
    const q = line[(k + 1) % line.length];
    const [a, b, c, d] = [at(p, rings[i - 1]), at(q, rings[i - 1]), at(q, rings[i]), at(p, rings[i])];
    spots.push([a, c, b], [a, d, c]);
  });
  const end = rings.at(-1);
  line.forEach((p, k) => spots.push([at(p, end), [0, 0, -end[0] - 0.004], at(line[(k + 1) % line.length], end)]));
  const [front] = [new THREE.ShapeGeometry(outlineOf(line)).toNonIndexed().attributes.position];
  for (let i = 0; i < front.count; i += 3) spots.push([0, 1, 2].map((j) => [front.getX(i + j), front.getY(i + j), -rings[0][0]]));
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(spots.flat(2), 3));
  const smooth = toCreasedNormals(g, 0.75);
  const color = new THREE.Color();
  const colors = spots.flatMap((t) => { color.set(colorOf(...[1, 2].map((i) => t.reduce((sum, p) => sum + p[i], 0) / 3))); return [0, 1, 2].flatMap(() => color.toArray()); });
  smooth.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  return smooth;
}
const outlineOf = (line) => new THREE.Shape(line);

/** A plain shape in one color, ready to go with the others. */
function tinted(g, color) {
  const flat = g.index ? g.toNonIndexed() : g;
  flat.deleteAttribute('uv');
  const c = new THREE.Color(color);
  flat.setAttribute('color', new THREE.Float32BufferAttribute(Array.from({ length: flat.attributes.position.count }, () => c.toArray()).flat(), 3));
  return flat;
}

/** A rounded limb from a to b, [along the car, across it] thick at each end. */
function limb(a, b, thick, thin) {
  const [from, to] = [new THREE.Vector3(...a), new THREE.Vector3(...b)];
  const g = new THREE.CylinderGeometry(1, 1, 1, 14, 4, true).translate(0, 0.5, 0);
  const p = g.attributes.position;
  const full = (k) => Math.sign(k) * Math.abs(k) ** 0.75;
  for (let i = 0; i < p.count; i++) {
    const t = p.getY(i);
    const size = (k) => (thick[k] + (thin[k] - thick[k]) * t) / 2;
    p.setXYZ(i, from.x + (to.x - from.x) * t + full(p.getX(i)) * size(0), from.y + (to.y - from.y) * t, from.z + (to.z - from.z) * t + full(p.getZ(i)) * size(1));
  }
  g.computeVertexNormals();
  return tinted(g, PLASTIC);
}

/** Side profile, as wide across the car as this. */
const slab = (points, width) => tinted(new THREE.ExtrudeGeometry(new THREE.Shape(points.map(([x, y]) => new THREE.Vector2(x, y))), { depth: width, bevelEnabled: false }).translate(0, 0, -width / 2), PLASTIC);
/** Seen from behind, points of [across the car, up], this deep along it: with soft edges. */
function wedge(points, x0, x1) {
  const soft = 0.007;
  const g = new THREE.ExtrudeGeometry(new THREE.Shape(points.map(([z, y]) => new THREE.Vector2(-z, y))), { depth: x1 - x0 - soft * 2, bevelThickness: soft, bevelSize: soft, bevelOffset: -soft, bevelSegments: 2 });
  return tinted(g.translate(0, 0, x0 + soft).rotateY(Math.PI / 2), PLASTIC);
}
const block = (w, h, d, x, y, z, color) => tinted(new THREE.BoxGeometry(w, h, d).translate(x, y, z), color);

export class Mirrors {
  /** few: a phone, which draws at most one mirror a frame. */
  constructor(few) {
    this.few = few;
    this.turn = 0;
    this.root = new THREE.Group(); // goes into the car, from the ground up
    const plastic = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.42, side: THREE.DoubleSide });
    this.all = Object.fromEntries(Object.entries(PIXELS).map(([name, pixels]) => {
      const target = new THREE.WebGLRenderTarget(...pixels, { samples: 4, type: THREE.HalfFloatType });
      const mount = new THREE.Group();
      const glass = new THREE.Mesh(new THREE.BufferGeometry(), new THREE.MeshBasicMaterial({ map: target.texture, fog: false }));
      const over = new THREE.Mesh(glass.geometry, new THREE.MeshBasicMaterial({ transparent: true, fog: false }));
      over.position.z = 0.0012;
      mount.add(glass, over);
      this.root.add(mount);
      return [name, { name, drawn: -Infinity, target, camera: seesAll(new THREE.PerspectiveCamera(30, 1, 0.5, FAR), true), mount, glass, over, eye: new THREE.Vector3(), aim: new THREE.Vector3() }];
    }));
    this.all.center.frame = this.all.center.over.material.map = rearWindow();
    this.stand = new THREE.Mesh(new THREE.BufferGeometry(), plastic); // their housings and what holds them to the car, all of one plastic
    this.root.add(this.stand);
    this.point = new THREE.Vector3();
    this.rest = false; // draw them a third as often
    this.waited = 0;
    this.backing = false;
    this.age = null; // ms in place of AGE
    this.fit();
  }

  /** The mirrors of the vehicle, where it has them. */
  fit() {
    const { ahead, seatHeight, rideHeight } = CAR;
    const shapes = mirrorsOf();
    const side = sideMirror();
    const stand = [];
    for (const mirror of Object.values(this.all)) {
      const { name, camera, mount, glass, over, eye, aim } = mirror;
      const right = name === 'right';
      const spec = name === 'center' ? shapes.center : shapes.side;
      const flip = (points) => (right ? points.map(([x, y]) => [-x, y]).reverse() : points);
      const size = sizeOf(spec.glass);
      glass.geometry.dispose();
      let shell;
      const line = outline(flip(spec.glass), spec.round);
      glass.geometry = pane(line, size, true);
      over.geometry.dispose();
      over.geometry = pane(line, size);
      const out = name === 'center' ? 0 : side.out * (right ? 1 : -1);
      if (name === 'center') {
        mount.position.set(CENTER.x + ahead, spec.y + seatHeight, 0);
        eye.set(CENTER.eye[0] + ahead, CENTER.eye[1] + seatHeight - rideHeight, 0);
        camera.fov = (2 * Math.atan((Math.tan((CENTER.across / 2) * DEG) * size[1]) / size[0])) / DEG;
        aim.set(-1, 0, 0);
        const grow = (f) => spec.glass.map(([x, y]) => [x * (1 + (2 * f) / size[0]), y * (1 + (2 * f) / size[1])]);
        const rim = spec.frame || 0.0012;
        shell = housing(outline(grow(rim), spec.round + rim), [[spec.frame ? 0.001 : 0.0015, 1], [0.006, 1.012], [0.016, 0.97], [0.027, 0.84], [0.031, 0.6]], () => PLASTIC);
        stand.push(...this.hang(spec, size, ahead, seatHeight));
      } else {
        const z = side.z * (right ? 1 : -1);
        mount.position.set(side.x, side.y, z);
        eye.set(side.x - 0.05, side.y - rideHeight, z);
        camera.fov = side.tall;
        aim.set(-Math.cos(out * DEG), 0, Math.sin(out * DEG));
        shell = housing(outline(flip(spec.shell), spec.round * 1.4), [[0.002, 1], [0.008, 1.015], [0.03, 1.01], [0.06, 0.93], [0.085, 0.76], [0.1, 0.5]], (y, depth) => (depth > -(spec.dark ? 0.05 : 0.012) || (spec.lower && y < -0.012) ? PLASTIC : PAINT));
        over.material.map?.dispose();
        over.material.map = flank(right, size, 0.5 - Math.tan(side.down * DEG) / Math.tan((side.tall / 2) * DEG) / 2, spec.spot);
        over.material.needsUpdate = true;
        stand.push(...this.hold(spec, side, right ? 1 : -1, ahead, seatHeight));
      }
      camera.aspect = size[0] / size[1];
      camera.updateProjectionMatrix();
      // The glass faces halfway between the driver and what it shows.
      const driver = new THREE.Vector3(EYE.x, EYE.y + rideHeight, EYE.z).sub(mount.position).normalize();
      const normal = driver.add(aim).setY(0).normalize();
      mount.quaternion.setFromRotationMatrix(new THREE.Matrix4().lookAt(normal, new THREE.Vector3(), new THREE.Vector3(0, 1, 0)));
      mount.updateMatrix();
      mirror.housing = shell.applyMatrix4(mount.matrix); // where it is on the car
      stand.push(shell);
      aim.y = name === 'center' ? 0 : -Math.tan(side.down * DEG);
    }
    this.stand.geometry.dispose();
    this.stand.geometry = mergeGeometries(stand);
  }

  /** From the header of the windshield down to the center mirror: a cover on the glass for the sensors, and the joint. */
  hang({ pod, y, tab, buttons }, [, h], ahead, up) {
    const cover = slab([[0.292, 1.388], [0.345, 1.352], [0.395, 1.298], [0.365, 1.288], [0.3, 1.33], [0.272, 1.37]], pod);
    const parts = [cover, limb([0.35, 1.32, 0], [CENTER.x + 0.02, y + 0.006, 0], [0.024, 0.026], [0.018, 0.02])];
    const low = y - h / 2 - 0.007;
    if (buttons) {
      parts.push(block(0.014, 0.017, 0.074, CENTER.x + 0.008, low - 0.006, 0, PLASTIC));
      [CHROME, '#2f6fd0', '#c0392b'].forEach((color, i) => parts.push(block(0.004, 0.007, 0.012, CENTER.x + 0.0005, low - 0.006, (i - 1) * 0.022, color)));
    }
    if (tab) parts.push(block(0.012, 0.016, 0.022, CENTER.x + 0.012, low - (buttons ? 0.02 : 0.006), 0, '#101214'));
    return parts.map((g) => g.translate(ahead, up, 0));
  }

  /** A side mirror's short, broad foot on the door, or a pickup's thick, level arm. */
  hold({ foot, shell }, { x, y, z }, side, ahead, up) {
    const inner = Math.max(...shell.map((p) => p[0]));
    const low = Math.min(...shell.map((p) => p[1]));
    const door = 0.838 * wide();
    const belt = 0.87 + up;
    const at = ([across, high]) => [side * across, high];
    if (foot === 'arm') return [wedge([[door, belt - 0.05], [door, belt + 0.075], [z - inner * 0.55, y + low * 0.05], [z - inner * 0.55, y + low * 0.85]].map(at), x + 0.055, x + 0.15)];
    return [wedge([[door, belt - 0.07], [door, belt + 0.03], [z - inner * 0.62, y + low * 0.3], [z - inner * 0.05, y + low * 0.8], [z - inner * 0.15, y + low * 0.98]].map(at), x + 0.03, x + 0.1)];
  }

  /** Is this mirror's glass on the screen? */
  seen(mirror, view) {
    const p = mirror.mount.getWorldPosition(this.point).project(view);
    return Math.abs(p.x) < 1.2 && Math.abs(p.y) < 1.2 && Math.abs(p.z) < 1;
  }

  /** The one whose picture is the oldest, if it is older than age ms: [mirror] or []. */
  oldest(list, now, age) {
    const mirror = list.reduce((a, b) => (a && a.drawn <= b.drawn ? a : b), null);
    if (!mirror || now - mirror.drawn < age) return [];
    mirror.drawn = now;
    return [mirror];
  }

  /** Redraw the mirrors that are due. pinned: the center one is also shown on the screen itself. */
  update(renderer, scene, view, car, far, hide, pinned) {
    // Less often on a slow phone at night, and while the reverse camera is drawn too
    const spare = (this.rest && isNight()) || this.backing;
    if (!this.few && spare && ++this.waited % 3) return;
    this.turn++;
    const { center, left, right } = this.all;
    const sides = [left, right].filter((m) => this.seen(m, view));
    const side = this.turn % 2 ? sides[(this.turn >> 1) % sides.length] : null; // side mirrors: every second frame
    const middle = pinned || this.seen(center, view) ? center : null;
    const due = this.few ? this.oldest([middle, ...sides].filter(Boolean), performance.now(), this.age ?? (spare ? AGE * 3 : AGE)) : [middle, side].filter(Boolean);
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
