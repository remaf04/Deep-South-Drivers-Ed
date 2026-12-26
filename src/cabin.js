// The inside of the student's car, seen from the driver's seat on the left.
// Model axes: +x forward, +y up from the ground, +z right.
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { CAR, MPH } from './physics.js';
import { ICONS } from './ui.js';
import { isNight } from './nightview.js';
import { glassPane, rounded, SCREEN } from './rearview.js';
import { bar, paint } from './vehicles.js';

export const SEAT = -0.38;
const EYE_HEIGHT = 1.18;
/** How much wider the cab is than the one that the sizes below are for. */
export const wide = () => CAR.width / 1.8;
/** The driver's eye, from the chassis origin. It moves with the vehicle. */
export const EYE = { get x() { return -0.22 + CAR.ahead; }, get y() { return EYE_HEIGHT + CAR.lift - CAR.rideHeight; }, get z() { return SEAT * wide(); } };

// The room is drawn for a sedan 1.8 m wide, and then moved up, forward and out to fit.
// The windshield runs from the back edge of the hood up to the header.
export const GLASS = { foot: [0.955, 0.765], top: [0.3, 1.36] };

const SHELL = '#f4f5f2', SOFT = '#3a3e43', DARK = '#17191b', FRAME = '#4a4e52', METAL = '#a9b0b5';
/** Seats, dashboard and headliner of each class. */
const TRIM = {
  sedan: { cloth: '#5b6068', edge: '#454a51', dash: '#2b2e32', lining: '#b3afa6' },
  suv: { cloth: '#8a8478', edge: '#5f5a51', dash: '#33363a', lining: '#c2beb4' },
  pickup: { cloth: '#7a5f49', edge: '#4d3d31', dash: '#292a2c', lining: '#a5a199' },
};
export const SCREEN_TURN = (18 * Math.PI) / 180; // the center screen, toward the driver
const DIAL = { max: 120, sweep: 1.5 * Math.PI, start: 1.25 * Math.PI };


/** Side profile, extruded across the car. */
function slab(points, width, z = 0) {
  const shape = points instanceof THREE.Shape ? points : new THREE.Shape(points.map(([x, y]) => new THREE.Vector2(x, y)));
  return new THREE.ExtrudeGeometry(shape, { depth: width, bevelEnabled: false }).translate(0, 0, z - width / 2);
}

const block = (w, h, d, x, y, z) => new THREE.BoxGeometry(w, h, d).translate(x, y, z);

/** A soft-edged pad of width w (across), height h and depth d, leaning back by lean. */
function pad(w, h, d, x, y, z, lean = 0) {
  const r = Math.min(w, h) * 0.22;
  const s = new THREE.Shape();
  const [a, b] = [w / 2 - 0.015, h / 2 - 0.015];
  s.moveTo(-a + r, -b).lineTo(a - r, -b).quadraticCurveTo(a, -b, a, -b + r).lineTo(a, b - r).quadraticCurveTo(a, b, a - r, b)
    .lineTo(-a + r, b).quadraticCurveTo(-a, b, -a, b - r).lineTo(-a, -b + r).quadraticCurveTo(-a, -b, -a + r, -b);
  return new THREE.ExtrudeGeometry(s, { depth: d - 0.03, bevelSize: 0.015, bevelThickness: 0.015, bevelSegments: 2, curveSegments: 4 })
    .translate(0, 0, 0.015 - d / 2).rotateY(Math.PI / 2).rotateZ(lean).translate(x, y, z);
}

// Inside the car the light is soft and even, whatever the sun and the ground outside do.
const inside = new THREE.MeshBasicMaterial({ vertexColors: true, fog: false });
inside.userData.shared = true; // by one vehicle after another

function merged(parts, material = inside) {
  const geometry = mergeGeometries(parts.map(([g, color]) => paint(g, color)));
  if (material === inside) {
    const { normal, color } = geometry.attributes;
    for (let i = 0; i < color.count; i++) {
      const light = 0.78 + 0.2 * normal.getY(i) + 0.1 * normal.getX(i) + 0.05 * normal.getZ(i);
      color.setXYZ(i, color.getX(i) * light, color.getY(i) * light, color.getZ(i) * light);
    }
  }
  return new THREE.Mesh(geometry, material);
}

/** A picture drawn on a canvas, as a glowing panel. */
function panel(w, h, px, draw, round = 0) {
  const canvas = document.createElement('canvas');
  canvas.width = px;
  canvas.height = Math.round((px * h) / w);
  const ctx = canvas.getContext('2d');
  draw(ctx, canvas.width, canvas.height);
  const map = new THREE.CanvasTexture(canvas);
  map.colorSpace = THREE.SRGBColorSpace;
  const mesh = new THREE.Mesh(round ? glassPane(w, h, round) : new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ map, toneMapped: false }));
  return { mesh, redraw: (again) => { again(ctx, canvas.width, canvas.height); map.needsUpdate = true; } };
}

/** A group whose +z faces back along the car, leaning back by lean; a negative yaw turns it to the driver's side. */
function facing(x, y, z, lean, yaw = 0) {
  const group = new THREE.Group();
  group.position.set(x, y, z);
  group.rotation.set(-lean, -Math.PI / 2 + yaw, 0, 'YXZ');
  return group;
}

export class Cabin {
  constructor() {
    this.root = new THREE.Group();
    this.room = new THREE.Group();
    this.room.position.set(CAR.ahead, CAR.lift, 0);
    this.root.add(this.room);
    this.wide = wide();
    this.trim = TRIM[CAR.class];
    const parts = [...this.bodywork(), ...this.doors(), ...this.dashboard(), ...this.seats()];
    for (const [g] of parts) g.scale(1, 1, this.wide);
    const lit = () => new THREE.MeshLambertMaterial({ vertexColors: true });
    const shell = ([, color]) => color === SHELL;
    this.room.add(merged(parts.filter((part) => !shell(part))), merged(parts.filter(shell), lit()));
    this.root.add(merged(this.outside(), lit()));
    // One plain block throws the car's shadow.
    const shadow = new THREE.Mesh(block(CAR.length * 0.67, 1.05, CAR.width - 0.1, CAR.ahead - 0.3, 0.8 + CAR.lift, 0), new THREE.MeshBasicMaterial({ colorWrite: false, depthWrite: false }));
    shadow.castShadow = true;
    this.root.add(shadow);
    this.buildGauges();
    this.buildScreen();
    this.buildWheel();
    this.buildShifter();
  }

  /** The car's own bodywork in sight from the seat: hood, and whatever is behind the back seat. */
  outside() {
    const { front: L, half, width: W, axle, wheelRadius, class: kind, ahead, lift, ridges, shape: { sill, hood, deck, cabin } } = CAR;
    const foot = [0.93 + ahead, 0.79 + lift];
    // The nose is a little lower than the real one, so that in the middle of a lane both lane
    // lines run just outside its front corners. From a higher seat more of the hood shows.
    const eye = [EYE.x, EYE.y + CAR.rideHeight];
    const nose = [L - 0.05, Math.min(hood[0], eye[1] - { sedan: 0.252, suv: 0.235, pickup: 0.215 }[kind] * (L - 0.05 - eye[0]))];
    const middle = [foot[0] + (nose[0] - foot[0]) * 0.53, foot[1] - (foot[1] - nose[1]) * 0.386];
    const arch = wheelRadius + 0.07;
    const side = new THREE.Shape();
    side.moveTo(foot[0], sill).lineTo(axle - arch, sill).absarc(axle, wheelRadius, arch, Math.PI, 0, true)
      .lineTo(nose[0], sill).lineTo(L, nose[1] - 0.09).lineTo(...nose).lineTo(...middle).lineTo(...foot);
    const round = (g) => { // off towards the bumper
      const { position } = g.attributes;
      for (let i = 0; i < position.count; i++) {
        const t = Math.max(0, (position.getX(i) - foot[0]) / (L - foot[0]));
        position.setZ(i, position.getZ(i) * (1 - 0.07 * t * t));
      }
      g.computeVertexNormals();
      return g;
    };
    const parts = [[round(slab(side, W)), SHELL]];
    for (const [w, across, h] of ridges) {
      const ridge = [[foot[0], foot[1] - 0.04], [foot[0], foot[1] + 0.004], [middle[0], middle[1] + h], [nose[0] - 0.12, nose[1] + h * 0.5], [nose[0] - 0.02, nose[1] - 0.04], [middle[0], middle[1] - 0.04]];
      for (const s of across ? [-1, 1] : [0]) parts.push([round(slab(ridge, w, s * across)), SHELL]);
    }
    if (kind === 'pickup') {
      const back = cabin[0][0] - 0.03;
      const wall = [[back, sill], [back, deck[0]], [-L, deck[1]], [-L, sill]];
      parts.push(
        ...[-1, 1].map((s) => [slab(wall, 0.09, s * (half - 0.045)), SHELL]),
        [block(0.07, deck[1] - sill, W - 0.1, -L + 0.035, (deck[1] + sill) / 2, 0), SHELL], // tailgate
        [block(back + L, 0.03, W - 0.18, (back - L) / 2, wheelRadius + arch + 0.04, 0), DARK],
      );
    } else if (kind === 'sedan') {
      const back = -1.79 + ahead;
      parts.push([slab([[-L, deck[1] - 0.3], [-L + 0.05, sill], [back, sill], [back, 0.915 + lift], [-L + 0.05, deck[1] - 0.04]], W), SHELL]);
    }
    return parts;
  }

  bodywork() {
    const { class: kind } = CAR;
    const flank = [[-1.8, 0.28], [-0.98, 0.28], [-0.98, 0.88], [-1.6, 0.92], [-1.8, 0.915]];
    const parts = [
      // The two rear corners, with the back seat between them
      ...[-1, 1].map((side) => [slab(flank, 0.06, side * 0.87), SHELL]),
      [block(1.95, 0.04, 1.64, 0, 0.28, 0), DARK], // floor
      [block(0.4, 0.62, 1.72, -1.6, 0.6, 0), SOFT], // behind the rear seat
      [block(1.7, 0.035, 1.46, -0.5, 1.4, 0), this.trim.lining], // headliner
      [bar([0.3, 1.385, -0.74], [0.3, 1.385, 0.74], 0.05, 0.07), FRAME], // windshield header
      [block(0.3, 0.02, 0.42, 0.13, 1.375, SEAT - 0.02), this.trim.lining], // sun visors, folded up
      [block(0.3, 0.02, 0.42, 0.13, 1.375, -SEAT + 0.02), this.trim.lining],
      [bar([-1.34, 1.385, -0.72], [-1.34, 1.385, 0.72], 0.06, 0.06), FRAME],
    ];
    if (kind === 'sedan') parts.push([block(0.62, 0.05, 1.6, -1.55, 0.93, 0), SOFT]); // shelf behind the rear seat
    if (kind === 'suv') { // the cargo area, with its own windows, up to the tailgate
      const end = -CAR.front + 0.12 - CAR.ahead;
      const top = CAR.shape.cabin[1][0] - CAR.ahead;
      parts.push(
        [block(-1.34 - top, 0.035, 1.46, (top - 1.34) / 2, 1.4, 0), this.trim.lining],
        [block(-1.8 - end, 0.04, 1.6, (end - 1.8) / 2, 0.6, 0), SOFT],
        [block(0.07, 0.6, 1.66, end, 0.62, 0), SOFT],
        [bar([top, 1.385, -0.72], [top, 1.385, 0.72], 0.06, 0.08), FRAME],
        ...[-1, 1].flatMap((side) => [
          [slab([[-1.78, 0.28], [-1.78, 0.93], [end, 0.9], [end, 0.28]], 0.06, side * 0.84), SHELL],
          [bar([-1.34, 1.385, side * 0.715], [top, 1.385, side * 0.715], 0.05, 0.06), FRAME],
          [bar([top, 1.4, side * 0.715], [end, 0.9, side * 0.8], 0.16, 0.06), FRAME],
        ]),
      );
    }
    return parts;
  }

  doors() {
    return [-1, 1].flatMap((side) => {
      const at = (x, y, z) => [x, y, side * z];
      return [
        [slab([[-0.98, 0.28], [0.95, 0.28], [0.95, 0.74], [0.3, 0.83], [-0.98, 0.84]], 0.06, side * 0.87), SHELL],
        [slab([[-0.98, 0.28], [0.95, 0.28], [0.95, 0.795], [0.3, 0.9], [-0.98, 0.91]], 0.06, side * 0.82), SOFT],
        [block(0.62, 0.05, 0.09, -0.12, 0.66, side * 0.76), this.trim.dash], // armrest
        [slab([[-1.8, 0.28], [-0.96, 0.28], [-0.96, 0.91], [-1.8, 0.945]], 0.06, side * 0.81), SOFT], // beside the rear seat
        [block(0.42, 0.05, 0.09, -0.75, 0.66, side * 0.76), this.trim.dash],
        [block(0.12, 0.025, 0.02, 0.24, 0.77, side * 0.785), METAL], // handle
        [block(0.5, 0.16, 0.02, 0.1, 0.45, side * 0.785), this.trim.dash], // door pocket
        [bar(at(0.95, 0.77, 0.83), at(0.3, 1.39, 0.715), 0.05, 0.05), FRAME], // windshield pillar
        [bar(at(0.33, 1.385, 0.715), at(-1.36, 1.385, 0.715), 0.05, 0.06), FRAME], // over the windows
        [bar(at(-0.38, 0.88, 0.83), at(-0.38, 1.4, 0.715), 0.13, 0.06), FRAME], // between the doors
        [bar(at(-0.38, 1.3, 0.715), at(-0.38, 0.9, 0.8), 0.045, 0.015), DARK], // seat belt
        [bar(at(-0.98, 0.88, 0.83), at(-0.98, 1.4, 0.715), 0.06, 0.05), FRAME],
        [bar(at(-1.34, 1.4, 0.715), at(-1.75, 0.92, 0.8), 0.14, 0.06), FRAME],
        [bar(at(0.72, 0.83, 0.85), at(0.72, 0.935, 0.98), 0.045, 0.03), DARK], // arm of the side mirror
      ];
    });
  }

  dashboard() {
    return [
      [slab([[0.955, 0.28], [0.955, 0.795], [0.66, 0.835], [0.57, 0.825], [0.53, 0.78], [0.525, 0.72], [0.55, 0.62], [0.68, 0.5], [0.8, 0.42], [0.8, 0.28]], 1.6), this.trim.dash],
      [slab([[0.531, 0.745], [0.521, 0.745], [0.516, 0.725], [0.527, 0.72]], 1.56), METAL], // trim line
      ...[-0.7, 0.27, 0.7].map((z) => [block(0.03, 0.05, z === 0.27 ? 0.1 : 0.12, 0.525, 0.785, z), DARK]), // vents
      [block(0.03, 0.12, 0.42, 0.545, 0.655, 0.42), SOFT], // glove box
      // Hood and sides of the instrument binnacle
      [slab([[0.68, 0.82], [0.66, 0.905], [0.48, 0.915], [0.475, 0.9], [0.6, 0.885], [0.6, 0.82]], 0.4, SEAT), SOFT],
      [block(0.13, 0.1, 0.015, 0.545, 0.855, SEAT - 0.195), SOFT],
      [block(0.13, 0.1, 0.015, 0.545, 0.855, SEAT + 0.195), SOFT],
      [block(0.09, 0.1, 0.38, 0.575, 0.85, SEAT), DARK],
      // Center stack and console
      [slab([[0.6, 0.79], [0.53, 0.77], [0.36, 0.56], [0.36, 0.28], [0.7, 0.28]], 0.28, 0.01), SOFT],
      [slab([[0.4, 0.28], [0.4, 0.56], [0.0, 0.53], [-0.2, 0.53], [-0.22, 0.6], [-0.62, 0.6], [-0.62, 0.28]], 0.22), SOFT],
      [pad(0.2, 0.38, 0.05, -0.42, 0.615, 0, Math.PI / 2), this.trim.dash], // armrest
      [block(0.2, 0.012, 0.13, 0.13, 0.548, 0), DARK], // shifter gate
      [new THREE.CylinderGeometry(0.036, 0.036, 0.012, 14).translate(-0.08, 0.534, 0), DARK], // cup holder
    ];
  }

  seats() {
    const seat = (z) => [
      [pad(0.5, 0.52, 0.13, -0.2, 0.5, z, Math.PI / 2 - 0.08), this.trim.cloth],
      [pad(0.5, 0.62, 0.12, -0.55, 0.79, z, 0.3), this.trim.cloth],
      ...[-1, 1].flatMap((side) => [
        [pad(0.1, 0.5, 0.09, -0.19, 0.545, z + side * 0.21, Math.PI / 2 - 0.08), this.trim.edge], // bolsters
        [pad(0.1, 0.52, 0.1, -0.5, 0.79, z + side * 0.21, 0.3), this.trim.edge],
        [bar([-0.645, 1.05, z + side * 0.06], [-0.67, 1.13, z + side * 0.06], 0.012, 0.012), METAL],
      ]),
      [pad(0.27, 0.17, 0.1, -0.67, 1.18, z, 0.18), this.trim.edge], // headrest
    ];
    return [
      ...seat(-SEAT),
      [pad(1.4, 0.55, 0.14, -1.24, 0.72, 0, 0.25), this.trim.cloth], // rear bench
      [block(0.5, 0.2, 1.4, -1.02, 0.42, 0), this.trim.cloth],
      ...[-0.42, 0.42].map((z) => [pad(0.26, 0.15, 0.08, -1.36, 1.04, z, 0.15), this.trim.edge]),
    ];
  }

  buildGauges() {
    const [w, h] = [0.35, 0.095];
    const face = facing(0.522, 0.852, SEAT * this.wide, 0.2);
    const centers = [118, 394];
    const { mesh } = panel(w, h, 512, (ctx, W, H) => {
      ctx.fillStyle = '#0a0e12';
      ctx.fillRect(0, 0, W, H);
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      centers.forEach((x, dial) => {
        const y = H / 2 + 6;
        const steps = dial ? 8 : 6;
        ctx.strokeStyle = '#4fb6ff';
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.arc(x, y, 62, 0.75 * Math.PI, 0.25 * Math.PI);
        ctx.stroke();
        for (let i = 0; i <= steps * 2; i++) {
          const a = 0.75 * Math.PI + (i / (steps * 2)) * DIAL.sweep;
          const red = dial && i > 12;
          ctx.strokeStyle = red ? '#ff4b3e' : '#eaf4fb';
          ctx.lineWidth = i % 2 ? 2 : 4;
          ctx.beginPath();
          ctx.moveTo(x + Math.cos(a) * 60, y + Math.sin(a) * 60);
          ctx.lineTo(x + Math.cos(a) * (i % 2 ? 54 : 50), y + Math.sin(a) * (i % 2 ? 54 : 50));
          ctx.stroke();
          if (i % 2) continue;
          ctx.fillStyle = red ? '#ff4b3e' : '#eaf4fb';
          ctx.font = '700 15px Arial, Helvetica, sans-serif';
          ctx.fillText(dial ? i / 2 : (i / 2) * 20, x + Math.cos(a) * 38, y + Math.sin(a) * 38);
        }
        ctx.fillStyle = '#8fa6b5';
        ctx.font = '700 12px Arial, Helvetica, sans-serif';
        ctx.fillText(dial ? 'x1000' : 'MPH', x, y + 34);
      });
    });
    face.add(mesh);
    const height = 512 * (h / w);
    const at = (px, py, z = 0.003) => new THREE.Vector3((px / 512 - 0.5) * w, (0.5 - py / height) * h, z);
    const glow = (color) => new THREE.MeshBasicMaterial({ color, toneMapped: false });
    this.needles = centers.map((px) => {
      const needle = new THREE.Mesh(mergeGeometries([new THREE.BoxGeometry(0.0022, 0.044, 0.001).translate(0, 0.017, 0), new THREE.CylinderGeometry(0.005, 0.005, 0.002, 12).rotateX(Math.PI / 2).toNonIndexed()].map((g) => (g.index ? g.toNonIndexed() : g))), glow('#ff7a2f'));
      needle.position.copy(at(px, height / 2 + 6));
      face.add(needle);
      return needle;
    });
    const arrow = (dir) => new THREE.ShapeGeometry(new THREE.Shape([[1, 0], [0, 1], [0, 0.4], [-1, 0.4], [-1, -0.4], [0, -0.4], [0, -1]].map(([x, y]) => new THREE.Vector2(x * 0.009, y * 0.009)))).rotateZ(dir < 0 ? Math.PI : 0);
    const lamp = (geometry, color, px, py) => { const m = new THREE.Mesh(geometry, glow(color)); m.position.copy(at(px, py)); face.add(m); return m; };
    this.lamps = {
      left: lamp(arrow(-1), '#3dfc7a', 226, 40),
      right: lamp(arrow(1), '#3dfc7a', 286, 40),
      lights: lamp(new THREE.CircleGeometry(0.007, 14), '#3dfc7a', 256, 100),
      // The high beams' symbol: a lamp and its level rays
      high: lamp(mergeGeometries([
        new THREE.CircleGeometry(0.0075, 14, -Math.PI / 2, Math.PI).translate(0.002, 0, 0),
        ...[-1, 0, 1].map((i) => new THREE.PlaneGeometry(0.009, 0.0016).translate(-0.0055, i * 0.0045, 0)),
      ]), '#3f8cff', 256, 72),
      park: lamp(new THREE.CircleGeometry(0.007, 14), '#ff3b30', 232, 128),
      defrost: lamp(new THREE.CircleGeometry(0.007, 14), '#ffb020', 280, 128),
    };
    this.dials = [0, 0]; // shown so far, 0..1
    this.room.add(face);
  }

  buildScreen() {
    const { width: w, height: h } = SCREEN;
    const stand = facing(0.487, 0.842, 0.02, 0.18, -SCREEN_TURN);
    const plate = (grow, depth, z) => new THREE.ExtrudeGeometry(rounded(w + grow, h + grow, 0.012 + grow / 3), { depth, bevelEnabled: false, curveSegments: 5 }).translate(0, 0, z - depth);
    // A thin dark frame, in a housing that runs back into the dashboard
    stand.add(merged([[plate(0.014, 0.016, -0.001), DARK], [plate(0.026, 0.07, -0.012), this.trim.dash]]));
    this.screen = panel(w, h, 520, () => {}, 0.008);
    this.shown = null;
    this.rear = new THREE.Group(); // the reverse camera's picture, over the directions
    this.rear.position.z = 0.001;
    this.rear.visible = false;
    stand.add(this.screen.mesh, this.rear);
    this.room.add(stand);
  }

  /** The center screen repeats the next instruction. */
  showRoute(instruction) {
    const key = instruction ? `${instruction.move}|${instruction.text}` : '';
    if (key === this.shown) return;
    this.shown = key;
    this.screen.redraw((ctx, W, H) => {
      ctx.fillStyle = '#10304a';
      ctx.fillRect(0, 0, W, H);
      ctx.fillStyle = '#0b2233';
      ctx.fillRect(0, H - 40, W, 40);
      ctx.fillStyle = '#9fc4dc';
      ctx.font = '600 21px Arial, Helvetica, sans-serif';
      ctx.textBaseline = 'middle';
      ctx.fillText("Driver's Ed", 18, H - 19);
      if (!instruction) return;
      ctx.save();
      ctx.translate(18, (H - 40) / 2 - 76);
      ctx.scale(3.8, 3.8);
      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = 4.5;
      ctx.lineCap = ctx.lineJoin = 'round';
      ctx.stroke(new Path2D(ICONS[instruction.move] ?? ICONS.back));
      ctx.restore();
      ctx.fillStyle = '#ffffff';
      ctx.font = '700 41px Arial, Helvetica, sans-serif';
      const lines = [''];
      for (const word of instruction.text.split(' ')) {
        if (ctx.measureText(`${lines.at(-1)} ${word}`).width > W - 206) lines.push(word); else lines[lines.length - 1] += ` ${word}`;
      }
      lines.slice(0, 4).forEach((line, i, all) => ctx.fillText(line.trim(), 190, (H - 40) / 2 + (i - (all.length - 1) / 2) * 46, W - 204));
    });
  }

  buildWheel() {
    const mount = facing(0.32, 0.8, SEAT * this.wide, 0.4);
    this.wheel = merged([
      [new THREE.TorusGeometry(0.17, 0.0155, 10, 40), DARK],
      ...[-1, 1].map((side) => [block(0.11, 0.032, 0.014, side * 0.105, 0.002, -0.006), SOFT]),
      ...[-1, 1].map((side) => [block(0.05, 0.012, 0.016, side * 0.105, 0.002, -0.002), METAL]),
      [block(0.036, 0.11, 0.014, 0, -0.105, -0.006), SOFT],
      [new THREE.CylinderGeometry(0.058, 0.066, 0.034, 20).rotateX(Math.PI / 2), SOFT],
      [new THREE.CylinderGeometry(0.02, 0.02, 0.038, 16).rotateX(Math.PI / 2), METAL],
    ]);
    const column = merged([
      [new THREE.CylinderGeometry(0.034, 0.05, 0.26, 14).rotateX(Math.PI / 2).translate(0, 0, -0.15), this.trim.dash],
      [new THREE.CylinderGeometry(0.006, 0.006, 0.15, 8).rotateZ(Math.PI / 2 - 0.2).translate(-0.1, 0.02, -0.055), DARK], // blinker stalk
      [new THREE.CylinderGeometry(0.006, 0.006, 0.15, 8).rotateZ(Math.PI / 2 + 0.2).translate(0.1, 0.02, -0.055), DARK], // wiper stalk
    ]);
    mount.add(this.wheel, column);
    this.room.add(mount);
  }

  buildShifter() {
    this.shifter = merged([
      [new THREE.CylinderGeometry(0.007, 0.009, 0.12, 10).translate(0, 0.06, 0), METAL],
      [new THREE.CylinderGeometry(0.012, 0.034, 0.04, 12).translate(0, 0.015, 0), DARK],
      [new THREE.SphereGeometry(0.024, 14, 10).scale(1.15, 1, 1).translate(0, 0.13, 0), DARK],
    ]);
    this.shifter.position.set(0.12, 0.55, 0);
    this.room.add(this.shifter);
  }

  /** cloud: 0..1, how dark the storm makes it. */
  update(dt, { car, signals, lightsOn, parkBrake, defrost, instruction, cloud, high = false, rear = false }) {
    this.rear.visible = rear;
    inside.color.setScalar(isNight() ? 0.16 : 1 - 0.45 * cloud);
    this.wheel.rotation.z = -car.steerAngle * 6 - car.steer * 0.35;
    const ease = 1 - Math.exp(-10 * dt);
    [car.mph / DIAL.max, revs(car) / 8].forEach((value, i) => {
      this.dials[i] += (Math.min(1, value) - this.dials[i]) * ease;
      this.needles[i].rotation.z = DIAL.start - this.dials[i] * DIAL.sweep - Math.PI / 2;
    });
    this.lamps.left.visible = signals.glows('left');
    this.lamps.right.visible = signals.glows('right');
    this.lamps.lights.visible = lightsOn;
    this.lamps.high.visible = high;
    this.lamps.park.visible = parkBrake;
    this.lamps.defrost.visible = defrost;
    this.shifter.rotation.z += ((car.reversing ? -0.3 : 0.2) - this.shifter.rotation.z) * ease;
    this.showRoute(instruction);
  }
}

/** Engine speed in thousands: an automatic gearbox changing up as the car gathers speed. */
function revs(car) {
  const gears = [0, 16, 30, 46, 68, 130];
  const v = Math.abs(car.speed) * MPH;
  const g = Math.max(1, gears.findIndex((top) => v < top));
  return 0.8 + (g === 1 ? v / 16 : 0.35 + 0.65 * ((v - gears[g - 1]) / (gears[g] - gears[g - 1]))) * 2 + car.throttle * 0.7;
}
