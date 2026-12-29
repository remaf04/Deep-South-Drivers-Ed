// The student's car, whichever of the ten it is: its bodywork, working lamps and a dashboard.
// Model axes match the physics chassis: +x forward, +y up, +z right.
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { shareAll } from './corners.js';
import { sidesOf } from './batching.js';
import { paint } from './bodies.js';
import { REACH } from './night.js';
import { ADDED, glowing, glowingGlass, isNight, lightBeams, night } from './nightview.js';
import { Cabin, GLASS } from './cabin.js';
import { CAR } from './physics.js';
import { canvasTexture } from './pictures.js';
import { lampwork, lenswork, paintwork, shade, shadePlane, trimwork } from './surfaces.js';
import { buildBody, lampBoxes, lampShape } from './coachwork.js';
import { windshieldOf } from './looks.js';
import { modelLamps, skinLamps } from './modellamps.js';
import { isSculpted, sculptedOwn } from './sculpted.js';
import { bodyOf, caliper, smooth, wheel } from './vehicles.js';
import { DRIVER_WIPERS, OUTSIDE_WIPERS, PIVOT_Y, swingLimit } from './wipers.js';
import { LAYER } from './layers.js';
import { rig, rigged } from './rig.js';

const mat = (color, extra) => new THREE.MeshLambertMaterial({ color, ...extra });

const PAINT = '#e9ebe8';
const LIT = 1.8; // how brightly a lamp of a loaded model shines
const NOTHING = new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute([], 3)).setAttribute('normal', new THREE.Float32BufferAttribute([], 3));

/** Where the lamps of a loaded model are, like lampBoxes() in coachwork.js, for their glow. One mesh often holds both sides. */
const spotsOf = (list) => list.flatMap(({ geometry }) => {
  geometry.computeBoundingBox();
  const { min, max } = geometry.boundingBox;
  const { position } = geometry.attributes;
  const both = min.z < -0.3 && max.z > 0.3;
  return (both ? [min.z, max.z] : [0]).map((edge) => { // of a pair, only what is well out to its side
    const box = new THREE.Box3();
    const p = new THREE.Vector3();
    for (let i = 0; i < position.count; i++) if (p.fromBufferAttribute(position, i).z * Math.sign(edge) >= Math.abs(edge) * 0.5) box.expandByPoint(p);
    const { x, y, z } = box.getCenter(new THREE.Vector3());
    return Object.assign([0, 0, 0.3, x > 0 ? box.max.x - 0.1 : box.min.x + 0.1, y, z], { geometry: NOTHING });
  });
});

/** Two wipers and the raindrops they clear, on a windshield plane. */
class Windshield {
  /** foot: base of the glass; lean: unit vector up the glass, both in the x-y plane of the car; wide: how much wider the cab is than a sedan's; face: 1 seen from the seat, -1 from outside. */
  constructor(foot, lean, wipers, { half, drops, tall = 0.92, wide = 1, face = 1 }) {
    const { pivots, reach, rest } = wipers;
    this.rest = rest; // angle of the parked arms
    this.swing = swingLimit(wipers.glass, wipers) - rest;
    this.root = new THREE.Group();
    this.root.position.set(foot[0], foot[1], 0);
    // Local x runs to the car's right, y up the glass.
    this.root.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(
      new THREE.Vector3(0, 0, 1), new THREE.Vector3(lean[0], lean[1], 0), new THREE.Vector3(-lean[1], lean[0], 0)));
    this.reach = reach;
    const rubber = rigged(mat('#ffffff', { vertexColors: true }));
    const pieces = [];
    this.arms = pivots.map((x) => {
      const arm = new THREE.Group();
      arm.position.set(x * wide, PIVOT_Y, 0.015 * face);
      const blade = new THREE.Mesh(new THREE.BoxGeometry(reach * 0.72, 0.022, 0.012).translate(reach * 0.64, 0, 0), rubber);
      const rod = new THREE.Mesh(new THREE.BoxGeometry(reach * 0.62, 0.012, 0.012).translate(reach * 0.31, 0, 0.012 * face), rubber);
      for (const [mesh, color] of [[blade, '#0d0f10'], [rod, '#17191b']]) { mesh.geometry = paint(mesh.geometry, color); pieces.push(mesh); }
      arm.add(blade, rod);
      this.root.add(arm);
      return arm;
    });
    rig(this.root, pieces, rubber);
    this.phase = 0;
    this.angle = 0;
    this.drops = Array.from({ length: drops }, () => ({ x: (Math.random() * 2 - 1) * half * wide, y: 0.04 + Math.random() * (tall - 0.04), size: 0, full: 0.002 + Math.random() * 0.0045 }));
    if (drops) {
      this.mesh = new THREE.InstancedMesh(new THREE.CircleGeometry(1, 7), new THREE.MeshBasicMaterial({
        color: '#dfe8ee', transparent: true, opacity: 0.5, depthWrite: false, side: THREE.DoubleSide, fog: false, forceSinglePass: true,
      }), drops);
      this.mesh.frustumCulled = this.mesh.visible = false;
      this.root.add(this.mesh);
      this.matrix = new THREE.Matrix4();
    }
  }

  update(dt, on, rain) {
    const before = this.angle;
    // Finish the sweep before parking.
    if (on || this.phase > 0) this.phase += dt / 1.25;
    if (this.phase >= 1) this.phase = on ? this.phase % 1 : 0;
    this.angle = this.rest + (0.5 - 0.5 * Math.cos(this.phase * Math.PI * 2)) * this.swing;
    for (const arm of this.arms) arm.rotation.z = this.angle;
    if (!this.mesh) return;
    const low = Math.min(before, this.angle) - 0.03;
    const high = Math.max(before, this.angle) + 0.03;
    this.mesh.visible = false;
    this.drops.forEach((drop, i) => {
      if (rain > 0.05) { if (!drop.size && Math.random() < dt * rain * 0.9) drop.size = drop.full; } else if (Math.random() < dt * 0.25) drop.size = 0;
      if (drop.size && high - low > 0.061) {
        for (const { position: p } of this.arms) {
          const r = Math.hypot(drop.x - p.x, drop.y - p.y);
          const a = Math.atan2(drop.y - p.y, drop.x - p.x);
          if (r > this.reach * 0.26 && r < this.reach && a > low && a < high) drop.size = 0;
        }
      }
      if (drop.size) this.mesh.visible = true;
      this.mesh.setMatrixAt(i, this.matrix.makeScale(drop.size, drop.size * 1.25, 1).setPosition(drop.x, drop.y, 0));
    });
    this.mesh.instanceMatrix.needsUpdate = true;
  }
}

/** The boxes' own colors, as one mesh. */
const merged = (parts, material) => {
  const mesh = new THREE.Mesh(smooth(parts), material);
  mesh.castShadow = true;
  return mesh;
};

/** Frees what a vehicle was drawn with, but not what the next one shares. */
function discard(group, keep) {
  group.traverse((o) => {
    if (!o.isSprite) o.geometry?.dispose(); // sprites all share one
    for (const m of [o.material ?? []].flat()) {
      if (m.userData.shared) continue;
      if (m.map && !keep.includes(m.map) && !m.map.userData.shared) m.map.dispose();
      m.dispose();
    }
    o.shadow?.dispose();
    if (o.isInstancedMesh) o.dispose();
  });
}

export class CarModel {
  constructor() {
    this.root = new THREE.Group();
    this.nextQuaternion = new THREE.Quaternion();
    // The beam is a scene light, kept lit at zero so switching it never rebuilds shaders.
    this.beam = new THREE.SpotLight('#fff3d6', 0, 75, 0.42, 0.7, 1);
    this.glow = this.glowTexture();
    this.cockpit = false;
    this.driver = { value: new THREE.Vector2(7, 0) }; // the student, as others see them through the glass
    this.fit();
  }

  /** Draws the vehicle that CAR is now. Take anything of your own out of it first. */
  fit() {
    if (this.body) { discard(this.root, [this.glow]); this.root.clear(); }
    const { front: L, wheelRadius: r, axle } = CAR;
    const custom = bodyOf(CAR.slug);
    const made = !custom && isSculpted(CAR.slug) ? sculptedOwn(CAR) : null;
    const body = new THREE.Group();
    this.body = body;
    body.position.y = -CAR.rideHeight; // model is drawn from the ground up
    this.root.add(body);
    this.nose = new THREE.Group(); // outer bodywork that the driver's own view replaces
    this.cabin = new THREE.Group(); // hidden from the driver's seat too
    body.add(this.nose, this.cabin);

    const shaded = (mesh) => Object.assign(mesh, { castShadow: CAR.castShadow, receiveShadow: CAR.receiveShadow });
    // Every car of the school is white, with the sign on its roof; those put together from panels have a green stripe too.
    const parts = buildBody(CAR);
    const [coat, shades] = [paintwork(PAINT), trimwork({}, this.driver)];
    if (custom) {
      for (const { geometry, material, tinted } of custom.parts) {
        const own = () => Object.assign(material.clone(), tinted ? { color: new THREE.Color(PAINT) } : {}); // as its maker had it
        this.nose.add(shaded(new THREE.Mesh(geometry.clone(), tinted && CAR.lacquer ? paintwork(PAINT) : own())));
      }
    } else if (made) {
      const solid = (g, material) => Object.assign(new THREE.Mesh(g, material), { castShadow: true });
      this.nose.add(solid(made.shell, paintwork(PAINT, { vertexColors: true })), solid(made.fixed, shades), new THREE.Mesh(made.cover, lenswork()));
      this.cabin.add(solid(made.windows, shades));
    } else {
      this.nose.add(merged(parts.painted, coat), merged(parts.trim, shades));
      this.cabin.add(merged(parts.windows, shades));
      this.nose.add(new THREE.Mesh(mergeGeometries(parts.covers), lenswork()));
      const stripe = new THREE.Mesh(parts.stripe(0.13, 0.09), paintwork('#1f5c3d')); // of the driving school
      this.nose.add(stripe);
    }
    body.add(new THREE.Mesh(shadePlane(CAR.length, CAR.width), shade()));
    this.cabin.add(this.roofSign(parts.door - 0.05, parts.roof + 0.12));

    // Lamps. Each has an unlit and a lit material that we swap between; of a drawn body its own parts light up.
    const lamp = (off, on, kind) => (!custom ? { off: shades, on: lampwork(kind, on) } : { off: mat(off), on: glowing(new THREE.MeshBasicMaterial({ color: on, toneMapped: false })) });
    const red = lamp('#6b1014', '#ff2418', 'brake');
    const amber = lamp('#6a1c12', '#ffa412', 'turn'); // unlit, one at the back is as dark as the tail lamp around it, and one at the front clear
    const clear = { off: custom ? mat('#aaa294') : shades, on: amber.on };
    const white = lamp('#8d9296', '#ffffff', made ? 'clear' : 'head');
    const head = lamp('#dfe5e8', '#ffffff', 'head');
    const tail = custom ? new THREE.MeshBasicMaterial({ color: '#a01812' }) : lampwork('brake', '#b51a13', true);
    const glassy = custom?.lamps; // the lamps of the model itself light up
    if (glassy) {
      for (const [m, opacity] of [[red.on, 0.8], [amber.on, 0.9], [white.on, 0.75], [head.on, 0.55], [tail, 0.6]]) {
        Object.assign(m, { transparent: true, opacity, depthWrite: false, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -3 });
        if (m !== tail) glowingGlass(m);
      }
    }
    /** The lamps that a loaded model has itself: each kind with materials of its own, so that one never lights another. */
    const lights = custom?.lights ?? {};
    const own = (list = []) => {
      const materials = new Map();
      const glows = [];
      for (const { geometry, material, glow } of list) {
        if (!materials.has(material)) materials.set(material, glowing(material.clone()));
        const mesh = shaded(new THREE.Mesh(geometry.clone(), materials.get(material)));
        this.nose.add(mesh);
        if (glow) { mesh.castShadow = mesh.receiveShadow = mesh.visible = false; glows.push(mesh); } // only there while it shines
      }
      return (on, dim) => {
        for (const m of materials.values()) m.emissiveIntensity = on ? LIT : dim ? LIT * 0.3 : 0;
        for (const mesh of glows) mesh.visible = on || dim;
      };
    };
    /** Lamps that always light up together, as one mesh. halos: how large each one's glow is. mine: from own(). */
    const add = (type, parent, all, halos, kind, mine = null) => {
      const mesh = new THREE.Mesh(mergeGeometries(all.map((at) => { const g = at.geometry ?? lampShape(CAR, at, kind); const flat = g.index ? g.toNonIndexed() : g; if (custom) flat.deleteAttribute('uv').deleteAttribute('color'); return flat; })), type.off);
      parent.add(mesh);
      mesh.visible = !custom; // a loaded model has lamps of its own, which these light up
      const shine = new THREE.SpriteMaterial({ map: this.glow, color: type.on.userData.glow ?? type.on.color, ...ADDED, depthWrite: false, opacity: 0.75 });
      const sprites = all.flatMap((at, i) => {
        if (at.none) return [];
        const [, , d, x, y, z] = at;
        const sprite = new THREE.Sprite(shine);
        sprite.position.set(x + Math.sign(x) * 0.12, y, z);
        sprite.scale.set(halos(i) + Math.max(0, d - 0.5), halos(i), 1);
        sprite.visible = false;
        parent.add(sprite);
        return [sprite];
      });
      return (on, dim = false, rest = null) => { // dim: a tail light; rest: of a turn signal in between, which shines along with the lamp it is in
        mesh.material = on ? type.on : dim ? tail : (!custom && rest) || type.off;
        mesh.visible = !custom || on || dim;
        for (const sprite of sprites) sprite.visible = on || dim;
        shine.opacity = on ? 0.75 : 0.3;
        mine?.(on, dim);
      };
    };
    const lamps = glassy ? modelLamps(custom, CAR) : custom ? skinLamps(custom, lampBoxes(CAR)) : made?.lamps ?? lampBoxes(CAR);
    const stops = lights.brake ?? lights.tail; // without brake lights of their own, the tail lights get brighter
    for (const [kind, list] of [['brake', stops], ['reverse', lights.reverse], ['head', lights.head]]) if (list) lamps[kind] = spotsOf(list);
    for (const side of ['left', 'right']) if (lights[side]) lamps[side] = lamps[side].map((at, i) => spotsOf(lights[side]).find(([, , , x]) => (i ? x > 0 : x < 0)) ?? at); // the back, the front
    this.brakeLamps = [add(red, body, lamps.brake, (i) => (i < 2 ? 0.95 : 0.5), undefined, own(stops))];
    if (!stops) this.brakeLamps.push(add(red, this.cabin, [lamps.high], () => 0.5, 'high'));
    this.tailLamps = own(lights.brake && lights.tail);
    this.reverseLamps = [add(white, body, lamps.reverse, () => 0.4, undefined, own(lights.reverse))];
    // At night they light the road behind the car a little
    this.reverseGlow = new THREE.Mesh(new THREE.PlaneGeometry(7, 5).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({
      map: this.glow, color: '#6d6f70', transparent: true, ...ADDED, depthWrite: false, fog: false, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4,
    }));
    this.reverseGlow.position.set(-L - 2.35, 0.05, 0);
    this.reverseGlow.visible = false;
    body.add(this.reverseGlow);
    this.blinkers = Object.fromEntries(['left', 'right'].map((side) => [side, [add(amber, body, [lamps[side][0]], () => 0.75, undefined, own(lights[side])), add(clear, this.nose, [lamps[side][1]], () => 0.7)]]));
    this.headLamps = [add(head, this.nose, lamps.head, (i) => (i < 2 ? 1.1 : 0.45), 'head', own(lights.head))];

    this.shining = { head: head.on, brake: red.on, tail };

    this.lampHeight = lampBoxes(CAR).head[1][4];
    const [, , , , high, apart] = lamps.head.find(([, , , , , z]) => z > 0) ?? lampBoxes(CAR).head[1];
    this.beams = lightBeams({ high, apart });
    this.beams.position.set(L, high, 0);
    body.add(this.beams);

    // Wheels hang from the chassis; the suspension moves them each frame.
    this.wheels = [0, 1, 2, 3].map((i) => {
      const steer = new THREE.Group();
      const spin = new THREE.Group();
      if (custom?.wheels) {
        for (const [group, list] of [[spin, custom.wheels[i]], [steer, custom.calipers?.[i] ?? []]]) { // calipers steer, but don't turn
          for (const { geometry, material } of list) group.add(shaded(new THREE.Mesh(geometry.clone(), material.clone())));
        }
      } else if (!custom) {
        const side = i % 2 ? 1 : -1;
        const mesh = new THREE.Mesh(made ? made.wheel(side) : smooth([wheel(CAR, r, 0.24, side)]), shades);
        mesh.castShadow = true;
        spin.add(mesh);
        steer.add(new THREE.Mesh(made ? made.caliper(side) : caliper(r, 0.24, side), shades));
      }
      steer.add(spin);
      steer.position.set(i < 2 ? axle : -axle, 0, (i % 2 ? 1 : -1) * (CAR.track / 2));
      this.root.add(steer);
      return { steer, spin };
    });

    const { top, foot } = windshieldOf(CAR);
    const slope = Math.hypot(top[0] - foot[0], top[1] - foot[1]);
    const lean = [(top[0] - foot[0]) / slope, (top[1] - foot[1]) / slope];
    this.glass = new Windshield([foot[0] + lean[1] * 0.012, foot[1] - lean[0] * 0.012], lean, OUTSIDE_WIPERS, { half: 0.7, drops: 0, face: -1 });
    this.glass.root.visible = !custom;
    this.cabin.add(this.glass.root);
    // What the driver sees from the seat, in place of the cabin and the nose
    this.inside = new Cabin();
    this.interior = this.inside.root;
    const [x, y] = GLASS.foot;
    const up = [GLASS.top[0] - x, GLASS.top[1] - y];
    const length = Math.hypot(...up);
    this.view = new Windshield(GLASS.foot, up.map((v) => v / length), DRIVER_WIPERS, { half: 0.74, drops: 420, tall: length - 0.04, wide: this.inside.wide });
    this.inside.room.add(this.view.root);
    body.add(this.interior);
    shareAll(this.root);
    this.setCockpit(this.cockpit);
  }

  roofSign(x, y) {
    const map = canvasTexture(512, 128, (ctx, w, h) => {
      ctx.fillStyle = '#ffd21f';
      ctx.fillRect(0, 0, w, h);
      ctx.fillStyle = '#111';
      ctx.font = '700 66px Arial, Helvetica, sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText('STUDENT DRIVER', 256, 68, 480);
    });
    const face = mat('#ffffff', { map, emissive: '#ffffff', emissiveMap: map, emissiveIntensity: 0.45 });
    const edge = mat('#ffd21f', { emissive: '#6b5500' });
    const block = new THREE.BoxGeometry(0.16, 0.24, 0.96);
    const sign = new THREE.Mesh(mergeGeometries([sidesOf(block, [0, 1]), sidesOf(block, [2, 3, 4, 5])], true), [face, edge]);
    sign.position.set(x, y, 0);
    sign.castShadow = true;
    return sign;
  }

  glowTexture() {
    const map = canvasTexture(64, 64, (ctx) => {
      const g = ctx.createRadialGradient(32, 32, 0, 32, 32, 32);
      g.addColorStop(0, 'rgba(255,255,255,0.9)');
      g.addColorStop(0.35, 'rgba(255,255,255,0.3)');
      g.addColorStop(1, 'rgba(255,255,255,0)');
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, 64, 64);
    });
    map.colorSpace = THREE.NoColorSpace;
    return map;
  }

  setCockpit(on) {
    this.cockpit = on;
    this.cabin.visible = !on;
    this.nose.visible = !on;
    this.interior.visible = on;
    for (const { steer } of this.wheels) steer.traverse((o) => o.layers.set(on ? LAYER.shade : 0)); // under the hood and behind the doors
  }

  /** alpha blends between the last two physics steps. weather: { rain, cloud }. */
  update(car, signals, alpha, dt, lightsOn, weather, high = false, showing = false, wipers = false) {
    const { body, prevPosition: p, prevQuaternion: q } = car;
    this.root.position.set(
      p.x + (body.position.x - p.x) * alpha,
      p.y + (body.position.y - p.y) * alpha,
      p.z + (body.position.z - p.z) * alpha);
    // three.js slerp needs a real THREE.Quaternion, not cannon's look-alike
    const { x, y, z, w } = body.quaternion;
    this.root.quaternion.set(q.x, q.y, q.z, q.w).slerp(this.nextQuaternion.set(x, y, z, w), alpha);

    this.wheels.forEach(({ steer, spin }, i) => {
      const info = car.vehicle.wheelInfos[i];
      steer.position.y = info.suspensionLength ? info.chassisConnectionPointLocal.y - info.suspensionLength : CAR.wheelRadius - CAR.rideHeight; // at rest, before the first step
      steer.rotation.y = i < 2 ? -car.steerAngle : 0;
      this.driver.value.y = car.steerAngle * 3;
      spin.rotation.z = -car.wheelSpin;
    });
    // With the headlights on, the wipers are automatic: they sweep while it rains, and 4 seconds more to clear the glass.
    // Switched on by themselves (K), they sweep until they are switched off.
    this.wet = weather.rain > 0.02 ? 4 : Math.max(0, (this.wet ?? 0) - dt);
    this.wiping = wipers || (lightsOn && (showing || this.wet > 0));
    this.glass.update(dt, this.wiping, 0);
    this.view.update(dt, this.wiping, weather.rain);
    for (const set of this.headLamps) set(lightsOn);
    const dark = isNight();
    const reach = REACH[high ? 'high' : 'low'];
    this.beam.intensity = !lightsOn ? 0 : dark ? (high ? 10 : 8) : 26 + weather.cloud * 22;
    Object.assign(this.beam, dark ? { decay: 0, distance: reach, angle: 0.62, penumbra: 0.85 } : { decay: 1, distance: 75, angle: 0.42, penumbra: 0.7 });
    // They show in the air at night, and by day only under storm clouds; rain scatters the most.
    this.beams.set(dark ? reach : 30, high, !lightsOn || (dark && this.plain) ? 0 : dark ? 0.05 + 0.09 * weather.rain : 0.01 * weather.cloud + 0.03 * weather.rain);
    this.root.updateMatrixWorld();
    // Taller cars aim their lamps lower, so all reach equally far down the road.
    this.beam.position.set(CAR.front - 0.15, this.lampHeight + 0.1 - CAR.rideHeight, 0).applyMatrix4(this.root.matrixWorld);
    this.beam.target.position.set(CAR.front + 19.75, (dark && high ? 0.7 : -0.2) - CAR.rideHeight, 0).applyMatrix4(this.root.matrixWorld);
    night.beamPos.value.copy(this.beam.position);
    night.beamDir.value.subVectors(this.beam.target.position, this.beam.position).normalize();
    night.beamReach.value = lightsOn ? reach : 0;

    for (const set of this.brakeLamps) set(car.braking, dark && lightsOn);
    this.tailLamps(false, dark && lightsOn);
    for (const set of this.reverseLamps) set(car.reversing);
    this.reverseGlow.visible = dark && car.reversing;
    for (const side of ['left', 'right']) {
      this.blinkers[side].forEach((set, i) => set(signals.glows(side), false, i ? lightsOn && this.shining.head : car.braking ? this.shining.brake : dark && lightsOn && this.shining.tail));
    }
  }
}
