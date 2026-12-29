// The inside of the student's car, seen from the driver's seat on the left.
// Model axes: +x forward, +y up from the ground, +z right.
import { BODY, createHumanCharacter } from './human.js';
import { Crowd } from './humanview.js';
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { CAR, MPH } from './physics.js';
import { look } from './pictures.js';
import { ICONS } from './ui.js';
import { isNight } from './nightview.js';
import { cabinLight } from './sky.js';
import { glassPane, rounded, SCREEN } from './rearview.js';
import { OFF } from './songs.js';
import { LOOKS } from './screens.js';
import { drawScreen } from './tuner.js';
import { bar, beveled, hoodOf, paint, tailOf } from './bodies.js';
import { grainMap, paintwork } from './surfaces.js';
import { COCKPITS } from './cockpits.js';
import { backrow, headrest } from './backrow.js';
import { lining } from './lining.js';
import { around, climate, console as middle, dashboard, selector, spokes, upholstery } from './dashboards.js';
import { smooth } from './vehicles.js';
import { LAYER } from './layers.js';
import { rig, rigged } from './rig.js';
import { RIM, seated } from './arms.js';
import { ArmsView } from './armsview.js';

export const SEAT = -0.38;
const EYE_HEIGHT = 1.18;
/** How much wider the cab is than the one that the sizes below are for. */
export const wide = () => CAR.width / 1.8;
/** The driver's eye, from the chassis origin. It moves with the vehicle. */
export const EYE = { get x() { return -0.22 + CAR.ahead; }, get y() { return EYE_HEIGHT + CAR.seatHeight - CAR.rideHeight; }, get z() { return SEAT * wide(); } };

// The room is drawn for a sedan 1.8 m wide, and then moved up, forward and out to fit.
// The windshield runs from the back edge of the hood up to the header.
export const GLASS = { foot: [0.955, 0.765], top: [0.3, 1.36] };

const SHELL = '#c3c8c9', /* in the full sun; the school's white */ SOFT = '#3a3e43', DARK = '#17191b', METAL = '#a9b0b5';
/** Seats, dashboard and headliner of each class, for a vehicle that src/cockpits.js doesn't have. */
const TRIM = {
  sedan: { cloth: '#5b6068', edge: '#454a51', dash: '#2b2e32', lining: '#b3afa6', pillar: '#a39d92' },
  suv: { cloth: '#8a8478', edge: '#5f5a51', dash: '#33363a', lining: '#c2beb4', pillar: '#b3ada0' },
  pickup: { cloth: '#7a5f49', edge: '#4d3d31', dash: '#292a2c', lining: '#a5a199', pillar: '#968f84' },
};
const DIAL = { max: 120, sweep: 1.5 * Math.PI, start: 1.25 * Math.PI };


/** Side profile, extruded across the car. */
function slab(points, width, z = 0) {
  const shape = points instanceof THREE.Shape ? points : new THREE.Shape(points.map(([x, y]) => new THREE.Vector2(x, y)));
  return new THREE.ExtrudeGeometry(shape, { depth: width, bevelEnabled: false }).translate(0, 0, z - width / 2);
}

/** A rounded post between two points: w along the car, d across it. */
function post(a, b, w, d) {
  const [from, to] = [new THREE.Vector3(...a), new THREE.Vector3(...b)];
  const line = to.clone().sub(from);
  const g = new THREE.CylinderGeometry(1, 1, line.length(), 14);
  const { position } = g.attributes;
  const full = (k) => Math.sign(k) * Math.abs(k) ** 0.7;
  for (let i = 0; i < position.count; i++) position.setXYZ(i, (full(position.getX(i)) * w) / 2, position.getY(i), (full(position.getZ(i)) * d) / 2);
  g.computeVertexNormals();
  return g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), line.normalize())).translate(...from.add(to).multiplyScalar(0.5).toArray());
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

// Inside the car the light is soft and even, whatever the sun and the ground outside do. Everything has a grain,
// and what is metal shines as if it stood between the bright windows and the dark floor.
const inside = new THREE.MeshBasicMaterial({ vertexColors: true, fog: false });
inside.userData.shared = true; // by one vehicle after another
inside.onBeforeCompile = (shader) => {
  shader.uniforms.grainMap = { value: grainMap() };
  shader.vertexShader = shader.vertexShader
    .replace('#include <common>', '#include <common>\nvarying vec3 vPlace, vFacing, vToward;')
    .replace('#include <begin_vertex>', `#include <begin_vertex>
      vPlace = position;
      vFacing = normal;
      vToward = cameraPosition - (modelMatrix * vec4(transformed, 1.0)).xyz;`);
  shader.fragmentShader = shader.fragmentShader
    .replace('#include <common>', '#include <common>\nuniform sampler2D grainMap;\nvarying vec3 vPlace, vFacing, vToward;')
    .replace('#include <color_fragment>', `#include <color_fragment>
      vec3 n = normalize(vFacing);
      vec3 share = abs(n) * abs(n);
      vec3 q = vPlace * 5.0;
      float grain = texture2D(grainMap, q.yz).r * share.x + texture2D(grainMap, q.xz).r * share.y + texture2D(grainMap, q.xy).r * share.z;
      if (vColor.a > 0.3) {
        float tilt = n.y + 0.35 * n.x + 0.25 * sin(vPlace.z * 9.0 + vPlace.x * 5.0);
        diffuseColor.rgb *= mix(0.42, 1.25, smoothstep(-0.7, 0.9, tilt)) * (0.94 + 0.12 * grain);
      } else {
        diffuseColor.rgb *= 0.44 + 1.12 * grain;
        float skim = 1.0 - abs(dot(n, normalize(vToward)));
        diffuseColor.rgb += 0.075 * skim * skim * skim * max(0.0, n.y + 0.3) * (0.3 + 1.4 * grain); // daylight along the tops, rough where the grain is deep
      }`);
};
rigged(inside);

/** deep: darker towards the floor, for parts drawn where they stand in the room. */
function merged(parts, { material = inside, deep = false } = {}) {
  const geometry = mergeGeometries(parts.map(([g, color, finish]) => paint(g, color, finish)));
  if (material === inside) {
    const { normal, color, position } = geometry.attributes;
    for (let i = 0; i < color.count; i++) {
      const sunk = deep ? 0.5 + 0.5 * THREE.MathUtils.smoothstep(position.getY(i), 0.3, 0.8) : 1;
      const light = sunk * (0.76 + 0.24 * normal.getY(i) - 0.1 * normal.getX(i) + 0.05 * normal.getZ(i));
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
  let last = draw;
  const paint = () => last(ctx, canvas.width, canvas.height);
  paint();
  const map = look(new THREE.CanvasTexture(canvas), canvas, paint);
  map.colorSpace = THREE.SRGBColorSpace;
  const mesh = new THREE.Mesh(round ? glassPane(w, h, round) : new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ map, toneMapped: false }));
  return { mesh, redraw: (again) => { last = again; paint(); map.needsUpdate = true; } };
}

/** A group whose +z faces back along the car, leaning back by lean; a negative yaw turns it to the driver's side. */
const crevice = new THREE.MeshBasicMaterial({ color: '#000000', vertexColors: true, transparent: true, depthWrite: false, fog: false, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1, forceSinglePass: true });
crevice.userData.shared = true;
rigged(crevice);
/** Where little light gets in: soft bands, each from a dark edge to a clear one: [[from, to, from, to] as points, how dark]. */
function crevices(bands) {
  const position = [];
  const color = [];
  for (const [[a, b, c, d], dark] of bands) { // a-b is the dark edge, c-d the clear one
    position.push(...a, ...b, ...d, ...a, ...d, ...c);
    for (const alpha of [dark, dark, 0, dark, 0, 0]) color.push(0, 0, 0, alpha);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(position, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(color, 4));
  return new THREE.Mesh(g, crevice);
}
/** The same along the inside (in < 0) or the outside of a frame of w by h. */
const framed = (w, h, z, by, dark) => [[-1, -1, 1, -1], [1, -1, 1, 1], [1, 1, -1, 1], [-1, 1, -1, -1]].map(([x0, y0, x1, y1]) => {
  const at = (x, y, grow) => [x * (w / 2 + grow), y * (h / 2 + grow), z];
  return [[at(x0, y0, 0), at(x1, y1, 0), at(x0, y0, by), at(x1, y1, by)], dark];
});

function facing(x, y, z, lean, yaw = 0) {
  const group = new THREE.Group();
  group.position.set(x, y, z);
  group.rotation.set(-lean, -Math.PI / 2 + yaw, 0, 'YXZ');
  return group;
}

/** Where the plain dashboard is dark. */
const PLAIN = [
  [[[0.5205, 0.718, -0.8], [0.5205, 0.718, 0.8], [0.546, 0.62, -0.8], [0.546, 0.62, 0.8]], 0.7], // below the lip of the dash
  [[[0.549, 0.6175, -0.8], [0.549, 0.6175, 0.8], [0.676, 0.4975, -0.8], [0.676, 0.4975, 0.8]], 0.45],
  [[[0.955, 0.7965, -0.8], [0.955, 0.7965, 0.8], [0.86, 0.8105, -0.8], [0.86, 0.8105, 0.8]], 0.6], // where it meets the glass
];

export class Cabin {
  constructor() {
    this.root = new THREE.Group();
    this.room = new THREE.Group();
    this.room.position.set(CAR.ahead, CAR.seatHeight, 0);
    this.root.add(this.room);
    this.wide = wide();
    this.layout = COCKPITS[CAR.slug] ?? null;
    this.trim = this.layout ? { ...this.layout.trim, dash: this.layout.trim.upper } : TRIM[CAR.class];
    const front = this.layout ? this.front() : { parts: this.dashboard(), bands: PLAIN };
    const parts = [...this.bodywork(), ...this.doors(), ...front.parts, ...this.seats()];
    for (const [g] of parts) g.scale(1, 1, this.wide);
    const coat = () => ({ material: paintwork('#ffffff', { vertexColors: true }) });
    const shell = ([, color]) => color === SHELL;
    const lined = merged(parts.filter((part) => !shell(part)), { deep: true });
    this.room.add(lined, merged(parts.filter(shell), coat()));
    const outside = merged(this.outside(), coat());
    outside.geometry = smooth([outside.geometry]);
    this.root.add(outside);
    // One plain block throws the car's shadow.
    const shadow = new THREE.Mesh(block(CAR.length * 0.67, 1.05, CAR.width - 0.1, CAR.ahead - 0.3, 0.8 + CAR.seatHeight, 0), new THREE.MeshBasicMaterial({ colorWrite: false, depthWrite: false }));
    shadow.castShadow = true;
    shadow.layers.set(LAYER.shade);
    this.root.add(shadow);
    const dark = crevices(front.bands.map(([points, dark]) => [points.map(([x, y, z]) => [x, y, z * this.wide]), dark]));
    this.room.add(dark);
    this.buildGauges();
    this.buildScreen();
    this.buildWheel();
    this.buildShifter();
    rig(this.room, [lined, this.wheel, this.column, this.bezel, this.stand, this.shifter], inside);
    rig(this.room, [dark, this.corners], crevice);
    // The student: trunk and legs, and the arms that hold the wheel
    const look = { height: 1, build: 1, figure: 3, skin: '#c69069', top: '#7e93ab', extras: ['trousers'] };
    this.seat = seated(CAR);
    this.arms = new ArmsView(this.room, this.seat, look, SEAT * this.wide);
    this.student = createHumanCharacter({ role: 'driver', pose: 'drive', seed: 7, look });
    this.people = new Crowd(this.room, 1, { inside: true });
  }

  /** The car's own bodywork in sight from the seat: hood, and whatever is behind the back seat. */
  outside() {
    const { front: L, width: W, wheelRadius, class: kind, ahead, seatHeight, shape: { hood, cabin } } = CAR;
    const foot = [0.93 + ahead, 0.79 + seatHeight];
    // The nose is a little lower than the real one, so that in the middle of a lane both lane
    // lines run just outside its front corners. From a higher seat more of the hood shows.
    const eye = [EYE.x, EYE.y + CAR.rideHeight];
    const nose = [L - 0.05, Math.min(hood[0], eye[1] - { sedan: 0.252, suv: 0.235, pickup: 0.215 }[kind] * (L - 0.05 - eye[0]))];
    const parts = hoodOf(CAR, nose[1], foot).map((g) => [g, SHELL]);
    if (kind === 'pickup') {
      parts.push(...tailOf(CAR, cabin[0][0] - 0.03).map((g) => [g, SHELL]), [block(cabin[0][0] - 0.1 + L, 0.03, W - 0.34, (cabin[0][0] - L) / 2, wheelRadius * 2 + 0.12, 0), DARK]);
    } else if (kind === 'sedan') parts.push(...tailOf(CAR, -1.79 + ahead).map((g) => [g, SHELL]));
    return parts;
  }

  bodywork() {
    const { class: kind } = CAR;
    const flank = [[-1.8, 0.28], [-0.98, 0.28], [-0.98, 0.88], [-1.6, 0.92], [-1.8, 0.915]];
    const parts = [
      // The two rear corners, with the back seat between them
      ...[-1, 1].map((side) => [slab(flank, 0.06, side * 0.87), SHELL]),
      [block(1.95, 0.04, 1.64, 0, 0.28, 0), DARK], // floor
      [block(0.36, 0.62, 1.72, -1.62, 0.6, 0), SOFT], // behind the rear seat
      ...lining({ trim: this.trim, roof: this.layout?.roof }, kind, { seat: SEAT }),
      [bar([-1.34, 1.385, -0.72], [-1.34, 1.385, 0.72], 0.06, 0.06), this.trim.pillar],
    ];
    if (kind === 'sedan') parts.push([block(0.46, 0.05, 1.6, -1.65, 0.93, 0), SOFT]); // shelf behind the rear seat
    if (kind === 'suv') { // the cargo area, with its own windows, up to the tailgate
      const end = -CAR.front + 0.12 - CAR.ahead;
      const top = CAR.shape.cabin[1][0] - CAR.ahead;
      parts.push(
        [block(-1.34 - top, 0.035, 1.46, (top - 1.34) / 2, 1.4, 0), this.trim.lining],
        [block(-1.8 - end, 0.04, 1.6, (end - 1.8) / 2, 0.6, 0), SOFT],
        [block(0.07, 0.6, 1.66, end, 0.62, 0), SOFT],
        [bar([top, 1.385, -0.72], [top, 1.385, 0.72], 0.06, 0.08), this.trim.pillar],
        ...[-1, 1].flatMap((side) => [
          [slab([[-1.78, 0.28], [-1.78, 0.93], [end, 0.9], [end, 0.28]], 0.06, side * 0.84), SHELL],
          [bar([-1.34, 1.385, side * 0.715], [top, 1.385, side * 0.715], 0.05, 0.06), this.trim.pillar],
          [bar([top, 1.4, side * 0.715], [end, 0.9, side * 0.8], 0.16, 0.06), this.trim.pillar],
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
        [slab([[-0.98, 0.28], [0.95, 0.28], [0.95, 0.795], [0.3, 0.9], [-0.98, 0.91]], 0.06, side * 0.82), this.trim.door ?? SOFT],
        [block(0.62, 0.05, 0.09, -0.12, 0.66, side * 0.76), this.trim.dash], // armrest
        [slab([[-1.8, 0.28], [-0.96, 0.28], [-0.96, 0.91], [-1.8, 0.945]], 0.06, side * 0.81), this.trim.door ?? SOFT], // beside the rear seat
        [block(0.42, 0.05, 0.09, -0.75, 0.66, side * 0.76), this.trim.dash],
        [block(0.12, 0.025, 0.02, 0.24, 0.77, side * 0.785), METAL], // handle
        [block(0.5, 0.16, 0.02, 0.1, 0.45, side * 0.785), this.trim.dash], // door pocket
        [slab([[-0.96, 0.865], [0.32, 0.857], [0.93, 0.763], [0.93, 0.758], [0.32, 0.852], [-0.96, 0.86]], 0.004, side * 0.788), METAL], // a bright line along it
        [slab([[-0.9, 0.58], [0.55, 0.58], [0.72, 0.68], [0.6, 0.735], [-0.9, 0.745]], 0.012, side * 0.786), this.trim.panel ?? this.trim.cloth], // its padded middle
        ...(this.layout?.seat?.stitch ? [[slab([[-0.9, 0.73], [0.59, 0.72], [0.59, 0.7235], [-0.9, 0.7335]], 0.0136, side * 0.786), this.layout.seat.stitch]] : []), // and its seam
        [new THREE.CylinderGeometry(0.072, 0.072, 0.012, 24).rotateX(Math.PI / 2).translate(0.62, 0.47, side * 0.788), '#0c0d0e'], // loudspeaker
        [new THREE.TorusGeometry(0.073, 0.004, 6, 24).translate(0.62, 0.47, side * 0.781), METAL],
        [post(at(0.968, 0.778, 0.826), at(0.318, 1.4, 0.708), 0.009, 0.009), DARK], // and its seal along the glass
      ];
    });
  }

  /** Dashboard, climate panel and console as src/cockpits.js has them for this car. */
  front() {
    const { parts, bands } = dashboard(this.layout);
    return { bands, parts: [...parts, ...climate(this.layout), ...middle(this.layout)] };
  }

  /** The plain one. */
  dashboard() {
    return [
      [slab([[0.955, 0.28], [0.955, 0.795], [0.66, 0.835], [0.57, 0.825], [0.53, 0.78], [0.525, 0.72], [0.55, 0.62], [0.68, 0.5], [0.8, 0.42], [0.8, 0.28]], 1.6), this.trim.dash],
      [slab([[0.531, 0.745], [0.521, 0.745], [0.516, 0.725], [0.527, 0.72]], 1.56), METAL], // trim line
      ...[-0.7, 0.27, 0.7].flatMap((z) => { // vents: a bright frame, a dark mouth and its blades
        const across = z === 0.27 ? 0.1 : 0.12;
        return [
          [beveled(0.016, 0.06, across + 0.01, 0.005).translate(0.533, 0.785, z), METAL], [block(0.02, 0.052, across + 0.002, 0.533, 0.785, z), '#050607'],
          ...[-0.015, 0, 0.015].map((y) => [block(0.022, 0.004, across, 0.533, 0.785 + y, z), '#25282b']),
          [block(0.026, 0.011, 0.008, 0.533, 0.785, z), METAL],
        ];
      }),
      [slab([[0.664, 0.8365], [0.575, 0.8275], [0.572, 0.83], [0.661, 0.839]], 1.6), '#1b1d20'], // the seam along its top
      [block(0.03, 0.12, 0.42, 0.545, 0.655, 0.42), SOFT], // glove box
      [beveled(0.1, 0.018, 1.62, 0.008).translate(0.985, 0.787, 0), '#1c1f22'], // the cowl below the windshield, and its slots
      ...[-0.55, -0.2, 0.2, 0.55].map((z) => [block(0.05, 0.004, 0.22, 0.99, 0.797, z), '#08090a']),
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
    const bolster = this.layout?.seat?.bolster;
    const seat = (z) => [
      [pad(0.5, 0.52, 0.13, -0.2, 0.5, z, Math.PI / 2 - 0.08), this.layout?.seat?.sit ?? this.trim.cloth],
      [pad(0.5, 0.62, 0.12, -0.55, 0.79, z, 0.3), this.trim.cloth],
      ...[-1, 1].flatMap((side) => [
        [pad(0.1, 0.5, 0.09, -0.19, 0.545, z + side * 0.21, Math.PI / 2 - 0.08), this.trim.edge], // bolsters
        [pad(0.1, 0.52, 0.1, -0.5, 0.79, z + side * 0.21, 0.3), this.trim.edge],
        [bar([-0.645, 1.05, z + side * 0.06], [-0.67, 1.13, z + side * 0.06], 0.012, 0.012), METAL],
      ]),
      [headrest(0.28, 0.18, 0.115).rotateZ(0.18).translate(-0.67, 1.18, z), bolster ? this.trim.cloth : this.trim.edge], // headrest
      ...(this.layout ? upholstery(this.layout, z, [[-0.2, 0.5, Math.PI / 2 - 0.08, 0.13], [-0.55, 0.79, 0.3, 0.12]]) : []),
    ];
    return [
      ...seat(-SEAT),
      ...backrow({ trim: this.trim, seat: this.layout?.seat, rear: this.layout?.rear }, CAR.class),
    ];
  }

  buildGauges() {
    const [w, h] = [0.35, 0.112];
    const [W, H] = [1280, 410]; // px
    const face = facing(0.51, 0.834, SEAT * this.wide, 0.4);
    this.bezel = merged([[w + 0.008, 0.004, 0, h / 2], [w + 0.008, 0.004, 0, -h / 2], [0.004, h, -w / 2, 0], [0.004, h, w / 2, 0]].map(([across, up, x, y]) => [block(across, up, 0.009, x, y, 0.002), METAL]));
    face.add(this.bezel);
    const at = (px, py, z = 0.003) => new THREE.Vector3((px / W - 0.5) * w, (0.5 - py / H) * h, z);
    const dials = [[262, 208], [W - 262, 208]];
    const R = 188;
    const { mesh } = panel(w, h, W, (ctx) => {
      const back = ctx.createLinearGradient(0, 0, 0, H);
      back.addColorStop(0, '#0b0d10');
      back.addColorStop(1, '#15181c');
      ctx.fillStyle = back;
      ctx.fillRect(0, 0, W, H);
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      dials.forEach(([x, y], dial) => {
        const ring = ctx.createLinearGradient(0, y - R, 0, y + R); // dark chrome, lit from above
        for (const [stop, color] of [[0, '#d5dadd'], [0.22, '#6d7478'], [0.5, '#2c3134'], [0.8, '#555c60'], [1, '#9aa2a6']]) ring.addColorStop(stop, color);
        const disc = ctx.createRadialGradient(x, y - 30, 10, x, y, R);
        disc.addColorStop(0, '#1d2328');
        disc.addColorStop(1, '#070809');
        for (const [r, fill] of [[R + 6, '#000'], [R + 2, ring], [R - 7, '#050607'], [R - 10, disc]]) {
          ctx.fillStyle = fill;
          ctx.beginPath();
          ctx.arc(x, y, r, 0, 7);
          ctx.fill();
        }
        const [steps, small] = dial ? [8, 5] : [6, 4];
        const angle = (t) => 0.75 * Math.PI + t * DIAL.sweep;
        const line = (a, from, to) => { ctx.beginPath(); ctx.moveTo(x + Math.cos(a) * from, y + Math.sin(a) * from); ctx.lineTo(x + Math.cos(a) * to, y + Math.sin(a) * to); ctx.stroke(); };
        if (dial) { // where the engine turns too fast
          ctx.strokeStyle = '#d8261c';
          ctx.lineWidth = 9;
          ctx.beginPath();
          ctx.arc(x, y, R - 19, angle(6.5 / 8), angle(1));
          ctx.stroke();
        }
        for (let i = 0; i <= steps * small; i++) {
          const long = i % small === 0;
          ctx.strokeStyle = dial && i / small >= 6.5 ? '#ff5a4d' : '#f4f7f8';
          ctx.lineWidth = long ? 6 : 2.5;
          line(angle(i / (steps * small)), R - 15, long ? R - 40 : R - 28);
          if (!long) continue;
          const a = angle(i / (steps * small));
          ctx.fillStyle = dial && i / small >= 7 ? '#ff5a4d' : '#f4f7f8';
          ctx.font = `700 ${dial ? 38 : 34}px Arial, Helvetica, sans-serif`;
          ctx.fillText(dial ? i / small : (i / small) * 20, x + Math.cos(a) * (R - 65), y + Math.sin(a) * (R - 63));
        }
        ctx.fillStyle = '#9fb0b8';
        ctx.font = '700 23px Arial, Helvetica, sans-serif';
        ctx.fillText(dial ? 'x1000 rpm' : 'MPH', x, y + 100);
      });
      const frame = ctx.createLinearGradient(0, 86, 0, 324); // round the display in the middle
      frame.addColorStop(0, '#565d61');
      frame.addColorStop(1, '#23272a');
      ctx.fillStyle = frame;
      ctx.beginPath();
      ctx.roundRect(W / 2 - 172, 86, 344, 238, 22);
      ctx.fill();
    });
    face.add(mesh);
    const shining = rigged(new THREE.MeshBasicMaterial({ vertexColors: true, toneMapped: false }));
    const glows = [];
    const glow = (geometry, color) => { const mesh = new THREE.Mesh(paint(geometry, color), shining); face.add(mesh); glows.push(mesh); return mesh; };
    // Red needles on dark caps
    const pointer = new THREE.Shape([[-0.0019, -0.003], [0.0019, -0.003], [0.0009, 0.041], [-0.0009, 0.041]].map(([x, y]) => new THREE.Vector2(x, y)));
    this.needles = dials.map(([x, y]) => {
      const needle = glow(new THREE.ShapeGeometry(pointer), '#ff2a1c');
      needle.position.copy(at(x, y));
      const cap = glow(new THREE.CircleGeometry(0.0068, 20), '#1a1d20');
      cap.position.copy(at(x, y, 0.004));
      return needle;
    });
    // The display between them: speed, unit and gear
    this.display = panel((320 / W) * w, (204 / H) * h, 320, () => {});
    this.display.mesh.position.copy(at(W / 2, 205, 0.001));
    this.displayed = null;
    face.add(this.display.mesh);
    const arrow = (dir) => new THREE.ShapeGeometry(new THREE.Shape([[1, 0], [0, 1], [0, 0.4], [-1, 0.4], [-1, -0.4], [0, -0.4], [0, -1]].map(([x, y]) => new THREE.Vector2(x * 0.008, y * 0.0068)))).rotateZ(dir < 0 ? Math.PI : 0);
    const lamp = (geometry, color, px, py) => { const m = glow(geometry, color); m.position.copy(at(px, py)); return m; };
    const mid = W / 2;
    this.lamps = {
      left: lamp(arrow(-1), '#3dfc7a', mid - 124, 46),
      right: lamp(arrow(1), '#3dfc7a', mid + 124, 46),
      lights: lamp(new THREE.CircleGeometry(0.0055, 14), '#3dfc7a', mid - 124, 362),
      // The high beams' symbol: a lamp and its level rays
      high: lamp(mergeGeometries([
        new THREE.CircleGeometry(0.0065, 14, -Math.PI / 2, Math.PI).translate(0.002, 0, 0),
        ...[-1, 0, 1].map((i) => new THREE.PlaneGeometry(0.008, 0.0014).translate(-0.005, i * 0.004, 0)),
      ]), '#3f8cff', mid, 46),
      park: lamp(new THREE.CircleGeometry(0.0055, 14), '#ff3b30', mid, 362),
      defrost: lamp(new THREE.CircleGeometry(0.0055, 14), '#ffb020', mid + 124, 362),
    };
    rig(face, glows, shining);
    this.dials = [0, 0]; // shown so far, 0..1
    this.room.add(face);
  }

  /** gear as on the lever, with the number that the gearbox has picked: D3, R or P. */
  showDisplay(mph, gear) {
    const key = `${mph}|${gear}|${isNight()}`;
    if (key === this.displayed) return;
    this.displayed = key;
    this.display.redraw((ctx, W, H) => {
      const dark = isNight();
      const back = ctx.createLinearGradient(0, 0, 0, H);
      back.addColorStop(0, dark ? '#1d2c26' : '#c9d6c4');
      back.addColorStop(1, dark ? '#13201b' : '#a9b9a6');
      ctx.fillStyle = back;
      ctx.fillRect(0, 0, W, H);
      ctx.fillStyle = dark ? '#a8e6c0' : '#10181a';
      ctx.textBaseline = 'alphabetic';
      ctx.textAlign = 'right';
      ctx.font = '700 132px Arial, Helvetica, sans-serif';
      ctx.fillText(mph, 196, 126);
      ctx.textAlign = 'left';
      ctx.font = '700 38px Arial, Helvetica, sans-serif';
      ctx.fillText('mph', 212, 124);
      ctx.fillRect(20, 144, W - 40, 3);
      ctx.font = '700 44px Arial, Helvetica, sans-serif';
      ['P', 'R', 'D'].forEach((g, i) => {
        const on = gear[0] === g;
        const x = 26 + i * 62;
        ctx.globalAlpha = on ? 1 : 0.35;
        ctx.fillText(g, x, 190);
        ctx.globalAlpha = 1;
      });
      ctx.textAlign = 'right';
      ctx.fillText(gear, W - 24, 190);
    });
  }

  buildScreen() {
    const { width: w, height: h } = SCREEN;
    const stand = facing(0.487, 0.842, 0.02, 0.18);
    const plate = (grow, depth, z) => new THREE.ExtrudeGeometry(rounded(w + grow, h + grow, 0.012 + grow / 3), { depth, bevelEnabled: false, curveSegments: 5 }).translate(0, 0, z - depth);
    // A thin dark frame, in a housing that runs back into the dashboard
    this.stand = merged(this.layout ? around(this.layout) : [[plate(0.014, 0.016, -0.001), '#08090a'], [plate(0.018, 0.012, -0.004), METAL], [plate(0.026, 0.07, -0.012), this.trim.dash]]);
    this.corners = crevices([...framed(w + 0.014, h + 0.014, -0.0008, this.layout ? 0.001 : 0.006, 0.8), ...(this.layout ? [] : framed(w + 0.026, h + 0.026, -0.0115, -0.012, 0.75))]);
    stand.add(this.stand, this.corners);
    this.screen = panel(w, h, 520, () => {}, 0.008);
    this.shown = null;
    this.rear = new THREE.Group(); // the reverse camera's picture, over whichever page is on
    this.rear.position.z = 0.001;
    this.rear.visible = false;
    stand.add(this.screen.mesh, this.rear);
    this.room.add(stand);
  }

  /** The center screen: the next instruction, or the radio. page and station as in src/tuner.js. */
  showScreen(instruction, page, station) {
    const key = `${page}|${station}|${page === 'route' && instruction ? `${instruction.move}|${instruction.text}` : ''}`;
    if (key === this.shown) return;
    this.shown = key;
    this.screen.redraw((ctx, W, H) => drawScreen(ctx, W, H, { page, station, instruction, icon: ICONS[instruction?.move] ?? ICONS.back, look: LOOKS[this.layout?.screen.look] }));
  }

  buildWheel() {
    const mount = facing(RIM.x, RIM.y, SEAT * this.wide, RIM.lean);
    this.wheel = merged([
      [new THREE.TorusGeometry(RIM.r, RIM.tube, 14, 64), '#1e2023'],
      ...[0.35, Math.PI - 0.95].map((a) => [new THREE.TorusGeometry(RIM.r, 0.0172, 14, 10, 0.6).rotateZ(a), '#26292c']), // grips
      ...Array.from({ length: 72 }, (_, i) => [ // the seam of its leather, stitch by stitch
        new THREE.BoxGeometry(0.0016, 0.0068, 0.0016).rotateZ(i % 2 ? 0.5 : -0.5).translate(0.1722, 0, 0.0073).rotateZ((i / 72) * Math.PI * 2), '#a8a49b']),
      ...(this.layout ? spokes(this.layout) : [
        ...[-1, 1].flatMap((side) => [
          [block(0.118, 0.034, 0.014, side * 0.117, 0.004, -0.006), '#2a2d31'],
          [new THREE.ExtrudeGeometry(new THREE.Shape([[0.062, -0.02], [0.17, -0.011], [0.17, -0.017], [0.062, -0.029]].map(([x, y]) => new THREE.Vector2(side * x, y))), { depth: 0.017, bevelEnabled: false }).translate(0, 0, -0.012), METAL], // bright blades under the spokes
          ...[0.092, 0.122].map((x) => [block(0.022, 0.016, 0.004, side * x, 0.006, 0.003), '#0d0e10']),
          ...[0.092, 0.122].map((x) => [block(0.009, 0.0024, 0.001, side * x, 0.006, 0.0056), '#c9ced1']),
        ]),
        ...[-1, 1].map((side) => [new THREE.BoxGeometry(0.014, 0.12, 0.014).rotateZ(side * 0.2).translate(side * 0.026, -0.116, -0.006), METAL]),
        [block(0.04, 0.12, 0.01, 0, -0.115, -0.008), '#2a2d31'],
        [pad(0.15, 0.115, 0.036, 0, 0, 0).rotateY(-Math.PI / 2), '#26292c'],
        [new THREE.TorusGeometry(0.0195, 0.0024, 8, 28).translate(0, 0.004, 0.0185), METAL],
        [new THREE.TorusGeometry(0.0095, 0.0018, 8, 20).translate(0, 0.004, 0.0185), METAL],
      ]),
    ]);
    this.column = merged([
      [new THREE.CylinderGeometry(0.034, 0.05, 0.26, 14).rotateX(Math.PI / 2).translate(0, 0, -0.15), this.trim.dash],
      [new THREE.CylinderGeometry(0.006, 0.006, 0.15, 8).rotateZ(Math.PI / 2 - 0.2).translate(-0.1, 0.02, -0.055), DARK], // blinker stalk
      // Wiper stalk. Where the gears are on the column, one stalk does it all.
      ...(this.layout?.gear === 'column' ? [] : [[new THREE.CylinderGeometry(0.006, 0.006, 0.15, 8).rotateZ(Math.PI / 2 + 0.2).translate(0.1, 0.02, -0.055), DARK]]),
    ]);
    mount.add(this.wheel, this.column);
    this.room.add(mount);
  }

  /** The gear selector. In D and in R it is turned by a different angle, around z in all kinds. */
  buildShifter() {
    const { at, parts, column, dial } = this.layout ? selector(this.layout) : { at: [0.12, 0.55, 0], parts: [
      [new THREE.CylinderGeometry(0.007, 0.009, 0.12, 10).translate(0, 0.06, 0), METAL],
      [new THREE.CylinderGeometry(0.012, 0.034, 0.04, 12).translate(0, 0.015, 0), DARK],
      [new THREE.SphereGeometry(0.024, 14, 10).scale(1.15, 1, 1).translate(0, 0.13, 0), DARK],
    ] };
    this.shifter = merged(parts);
    this.gears = column ? { D: -0.16, R: 0.12 } : dial ? { D: -0.75, R: 0.25 } : { D: 0.2, R: -0.3 };
    if (column) {
      this.shifter.position.set(...at);
      this.wheel.parent.add(this.shifter);
    } else if (dial) {
      this.shifter.position.set(...at);
      this.screen.mesh.parent.add(this.shifter);
    } else {
      this.shifter.position.set(at[0], at[1], at[2] * this.wide);
      this.room.add(this.shifter);
    }
  }

  /** cloud: 0..1, how dark the storm makes it. */
  update(dt, { car, signals, lightsOn, parkBrake, defrost, instruction, cloud, high = false, rear = false, page = 'route', station = OFF, arms = true }) {
    this.rear.visible = rear;
    cabinLight(inside.color, cloud);
    this.wheel.rotation.z = -car.steerAngle * 6 - car.steer * 0.35;
    this.people.material.color.copy(inside.color);
    this.arms.mesh.visible = arms;
    if (arms) this.arms.update(-this.wheel.rotation.z, inside.color);
    this.people.begin(this.people.eye);
    this.people.add(this.student, this.seat.hips[0], this.seat.hips[1] - BODY.hip, SEAT * this.wide, 0, dt, { lean: -this.seat.lean });
    this.people.end();
    const ease = 1 - Math.exp(-10 * dt);
    const { rpm, gear } = gearbox(car);
    this.showDisplay(Math.round(Math.abs(car.mph)), parkBrake && Math.abs(car.mph) < 1 ? 'P' : car.reversing ? 'R' : `D${gear}`);
    [car.mph / DIAL.max, rpm / 8].forEach((value, i) => {
      this.dials[i] += (Math.min(1, value) - this.dials[i]) * ease;
      this.needles[i].rotation.z = DIAL.start - this.dials[i] * DIAL.sweep - Math.PI / 2;
    });
    this.lamps.left.visible = signals.glows('left');
    this.lamps.right.visible = signals.glows('right');
    this.lamps.lights.visible = lightsOn;
    this.lamps.high.visible = high;
    this.lamps.park.visible = parkBrake;
    this.lamps.defrost.visible = defrost;
    this.shifter.rotation.z += ((car.reversing ? this.gears.R : this.gears.D) - this.shifter.rotation.z) * ease;
    this.showScreen(instruction, page, station);
  }
}

/** Engine speed in thousands, and the gear: an automatic gearbox changing up as the car gathers speed. */
function gearbox(car) {
  const gears = [0, 16, 30, 46, 68, 130];
  const v = Math.abs(car.speed) * MPH;
  const g = Math.max(1, gears.findIndex((top) => v < top));
  return { gear: g, rpm: 0.8 + (g === 1 ? v / 16 : 0.35 + 0.65 * ((v - gears[g - 1]) / (gears[g] - gears[g - 1]))) * 2 + car.throttle * 0.7 };
}
