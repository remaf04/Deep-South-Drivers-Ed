// The student's car: procedural low-poly sedan with working lamps and a dashboard.
// Model axes match the physics chassis: +x forward, +y up, +z right.
import * as THREE from 'three';
import { REACH } from './night.js';
import { isNight, night } from './nightview.js';
import { Cabin, GLASS } from './cabin.js';
import { CAR } from './physics.js';
import { DRIVER_WIPERS, OUTSIDE_WIPERS, PIVOT_Y, swingLimit } from './wipers.js';

const mat = (color, extra) => new THREE.MeshLambertMaterial({ color, ...extra });

function extrude(shape, width) {
  return new THREE.ExtrudeGeometry(shape, { depth: width, bevelEnabled: false }).translate(0, 0, -width / 2);
}

function profile(points) {
  return new THREE.Shape(points.map(([x, y]) => new THREE.Vector2(x, y)));
}

/** Two wipers and the raindrops they clear, on a windshield plane. */
class Windshield {
  /** foot: base of the glass; lean: unit vector up the glass, both in the x-y plane of the car. */
  constructor(foot, lean, wipers, { half, drops, tall = 0.92 }) {
    const { pivots, reach, rest } = wipers;
    this.rest = rest; // angle of the parked arms
    this.swing = swingLimit(wipers.glass, wipers) - rest;
    this.root = new THREE.Group();
    this.root.position.set(foot[0], foot[1], 0);
    // Local x runs to the car's right, y up the glass.
    this.root.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(
      new THREE.Vector3(0, 0, 1), new THREE.Vector3(lean[0], lean[1], 0), new THREE.Vector3(-lean[1], lean[0], 0)));
    this.reach = reach;
    this.arms = pivots.map((x) => {
      const arm = new THREE.Group();
      arm.position.set(x, PIVOT_Y, 0.015);
      const blade = new THREE.Mesh(new THREE.BoxGeometry(reach * 0.72, 0.022, 0.012).translate(reach * 0.64, 0, 0), mat('#0d0f10'));
      const rod = new THREE.Mesh(new THREE.BoxGeometry(reach * 0.62, 0.012, 0.012).translate(reach * 0.31, 0, 0.012), mat('#17191b'));
      arm.add(blade, rod);
      this.root.add(arm);
      return arm;
    });
    this.phase = 0;
    this.angle = 0;
    this.drops = Array.from({ length: drops }, () => ({ x: (Math.random() * 2 - 1) * half, y: 0.04 + Math.random() * (tall - 0.04), size: 0, full: 0.002 + Math.random() * 0.0045 }));
    if (drops) {
      this.mesh = new THREE.InstancedMesh(new THREE.CircleGeometry(1, 7), new THREE.MeshBasicMaterial({
        color: '#dfe8ee', transparent: true, opacity: 0.5, depthWrite: false, side: THREE.DoubleSide, fog: false,
      }), drops);
      this.mesh.frustumCulled = false;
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

export class CarModel {
  constructor() {
    this.root = new THREE.Group();
    this.nextQuaternion = new THREE.Quaternion();
    const body = new THREE.Group();
    body.position.y = -CAR.rideHeight; // model is drawn from the ground up
    this.root.add(body);
    this.nose = new THREE.Group(); // outer bodywork that the driver's own view replaces
    body.add(this.nose);

    const paint = mat('#f4f5f2');
    const dark = mat('#1b1e21');
    const glass = mat('#26343d');
    const box = (parent, material, w, h, d, x, y, z) => {
      const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), material);
      mesh.position.set(x, y, z);
      mesh.castShadow = true;
      parent.add(mesh);
      return mesh;
    };

    // Lower body with wheel arches cut into the side profile
    const axle = CAR.wheelbase / 2;
    const side = new THREE.Shape();
    side.moveTo(-2.2, 0.28);
    side.lineTo(-axle - 0.4, 0.28);
    side.absarc(-axle, 0.33, 0.4, Math.PI, 0, true);
    side.lineTo(axle - 0.4, 0.28);
    side.absarc(axle, 0.33, 0.4, Math.PI, 0, true);
    side.lineTo(2.2, 0.28);
    side.lineTo(2.25, 0.62);
    side.lineTo(2.08, 0.78);
    side.lineTo(0.95, 0.95);
    side.lineTo(-1.6, 0.98);
    side.lineTo(-2.2, 0.94);
    side.lineTo(-2.25, 0.6);
    const shell = new THREE.Mesh(extrude(side, 1.8), paint);
    shell.castShadow = true;
    this.nose.add(shell);
    box(body, dark, 3.6, 0.3, 1.35, 0, 0.42, 0); // underbody, hides the arches' inside
    box(body, dark, 0.06, 0.16, 1.1, 2.24, 0.44, 0); // grille
    box(this.nose, mat('#1f5c3d'), 3.4, 0.1, 1.81, 0, 0.74, 0); // driving-school stripe

    // Cabin: hidden from the driver's seat
    this.cabin = new THREE.Group();
    body.add(this.cabin);
    const greenhouse = new THREE.Mesh(
      extrude(profile([[-1.72, 0.96], [-1.05, 1.42], [0.12, 1.42], [0.98, 0.94]]), 1.52), glass);
    greenhouse.castShadow = true;
    this.cabin.add(greenhouse);
    box(this.cabin, paint, 1.28, 0.06, 1.56, -0.46, 1.44, 0);
    for (const z of [-0.75, 0.75]) box(this.cabin, paint, 0.09, 0.46, 0.05, -0.42, 1.19, z);
    this.cabin.add(this.roofSign());

    // Lamps. Each has an unlit and a lit material that we swap between.
    const lamp = (off, on) => ({ off: mat(off), on: new THREE.MeshBasicMaterial({ color: on, toneMapped: false }) });
    const red = lamp('#6b1014', '#ff2418');
    const amber = lamp('#8a5312', '#ffa412');
    const white = lamp('#8d9296', '#ffffff');
    const glow = this.glowTexture();
    const tail = new THREE.MeshBasicMaterial({ color: '#a01812' });
    const add = (type, parent, w, h, d, x, y, z, halo) => {
      const mesh = box(parent, type.off, w, h, d, x, y, z);
      mesh.castShadow = false;
      const sprite = new THREE.Sprite(new THREE.SpriteMaterial({
        map: glow, color: type.on.color, blending: THREE.AdditiveBlending, depthWrite: false, opacity: 0.75,
      }));
      sprite.position.set(x + Math.sign(x) * 0.12, y, z);
      sprite.scale.setScalar(halo);
      sprite.visible = false;
      parent.add(sprite);
      return (on, dim = false) => { // dim: a tail light
        mesh.material = on ? type.on : dim ? tail : type.off;
        sprite.visible = on || dim;
        sprite.material.opacity = on ? 0.75 : 0.3;
      };
    };
    this.brakeLamps = [-0.62, 0.62].map((z) => add(red, body, 0.06, 0.17, 0.34, -2.24, 0.82, z, 0.95));
    this.brakeLamps.push(add(red, this.cabin, 0.05, 0.05, 0.4, -1.55, 1.1, 0, 0.5));
    this.reverseLamps = [-0.36, 0.36].map((z) => add(white, body, 0.06, 0.12, 0.14, -2.24, 0.82, z, 0.4));
    // At night they light the road behind the car a little
    this.reverseGlow = new THREE.Mesh(new THREE.PlaneGeometry(7, 5).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({
      map: this.glowTexture(), color: '#6d6f70', transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, fog: false, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4,
    }));
    this.reverseGlow.position.set(-4.6, 0.05, 0);
    this.reverseGlow.visible = false;
    body.add(this.reverseGlow);
    this.blinkers = Object.fromEntries([['left', -1], ['right', 1]].map(([name, sideSign]) => [name, [
      add(amber, body, 0.07, 0.17, 0.13, -2.23, 0.82, sideSign * 0.84, 0.75),
      add(amber, this.nose, 0.08, 0.1, 0.16, 2.18, 0.64, sideSign * 0.8, 0.7),
    ]]));
    for (const z of [-0.6, 0.6]) box(this.nose, mat('#eef3f5', { emissive: '#8f979c' }), 0.08, 0.13, 0.34, 2.17, 0.67, z);

    this.headLamps = [-0.6, 0.6].map((z) => add(white, this.nose, 0.05, 0.12, 0.32, 2.2, 0.67, z, 1.1));

    // The beam is a scene light, kept lit at zero so switching it never rebuilds shaders.
    this.beam = new THREE.SpotLight('#fff3d6', 0, 75, 0.42, 0.7, 1);
    const haze = new THREE.ConeGeometry(1.7, 13, 20, 1, true).translate(0, -6.5, 0).rotateZ(Math.PI / 2 - 0.045);
    const fade = [];
    for (let i = 0; i < haze.attributes.position.count; i++) fade.push(...Array(3).fill(Math.max(0, 1 - haze.attributes.position.getX(i) / 13)));
    haze.setAttribute('color', new THREE.Float32BufferAttribute(fade, 3));
    this.haze = new THREE.MeshBasicMaterial({ color: '#fff0cf', vertexColors: true, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, fog: false });
    this.cones = [-0.6, 0.6].map((z) => {
      const mesh = new THREE.Mesh(haze, this.haze);
      mesh.position.set(2.25, 0.67, z);
      body.add(mesh);
      return mesh;
    });

    // Wheels hang from the chassis; the suspension moves them each frame.
    const tire = new THREE.CylinderGeometry(CAR.wheelRadius, CAR.wheelRadius, 0.22, 20).rotateX(Math.PI / 2);
    const rim = new THREE.CylinderGeometry(0.2, 0.2, 0.23, 7).rotateX(Math.PI / 2);
    const rimMat = mat('#b9bec2', { flatShading: true });
    this.wheels = [0, 1, 2, 3].map((i) => {
      const steer = new THREE.Group();
      const spin = new THREE.Group();
      const t = new THREE.Mesh(tire, dark);
      t.castShadow = true;
      spin.add(t, new THREE.Mesh(rim, rimMat));
      for (let k = 0; k < 5; k++) { // spokes make the rotation visible
        const spoke = new THREE.Mesh(new THREE.BoxGeometry(0.035, 0.19, 0.235), dark);
        spoke.position.set(Math.sin(k * 1.2566) * 0.1, Math.cos(k * 1.2566) * 0.1, 0);
        spoke.rotation.z = -k * 1.2566;
        spin.add(spoke);
      }
      steer.add(spin);
      steer.position.set(i < 2 ? axle : -axle, 0, (i % 2 ? 1 : -1) * (CAR.track / 2));
      this.root.add(steer);
      return { steer, spin };
    });

    this.glass = new Windshield([0.985, 0.955], [-0.873, 0.487], OUTSIDE_WIPERS, { half: 0.7, drops: 0 });
    this.cabin.add(this.glass.root);
    // What the driver sees from the seat, in place of the cabin and the nose
    this.inside = new Cabin();
    this.interior = this.inside.root;
    const [x, y] = GLASS.foot;
    const up = [GLASS.top[0] - x, GLASS.top[1] - y];
    const length = Math.hypot(...up);
    this.view = new Windshield(GLASS.foot, up.map((v) => v / length), DRIVER_WIPERS, { half: 0.74, drops: 420, tall: length - 0.04 });
    this.interior.add(this.view.root);
    body.add(this.interior);
    this.setCockpit(false);
  }

  roofSign() {
    const canvas = document.createElement('canvas');
    canvas.width = 512;
    canvas.height = 128;
    const ctx = canvas.getContext('2d');
    ctx.fillStyle = '#ffd21f';
    ctx.fillRect(0, 0, 512, 128);
    ctx.fillStyle = '#111';
    ctx.font = '700 66px Arial, Helvetica, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('STUDENT DRIVER', 256, 68, 480);
    const map = new THREE.CanvasTexture(canvas);
    map.colorSpace = THREE.SRGBColorSpace;
    const face = mat('#ffffff', { map, emissive: '#ffffff', emissiveMap: map, emissiveIntensity: 0.45 });
    const edge = mat('#ffd21f', { emissive: '#6b5500' });
    const sign = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.24, 0.96), [face, face, edge, edge, edge, edge]);
    sign.position.set(-0.45, 1.6, 0);
    sign.castShadow = true;
    return sign;
  }

  glowTexture() {
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = 64;
    const ctx = canvas.getContext('2d');
    const g = ctx.createRadialGradient(32, 32, 0, 32, 32, 32);
    g.addColorStop(0, 'rgba(255,255,255,0.9)');
    g.addColorStop(0.35, 'rgba(255,255,255,0.3)');
    g.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 64, 64);
    return new THREE.CanvasTexture(canvas);
  }

  setCockpit(on) {
    this.cabin.visible = !on;
    this.nose.visible = !on;
    this.interior.visible = on;
  }

  /** alpha blends between the last two physics steps. weather: { rain, cloud }. */
  update(car, signals, alpha, dt, lightsOn, weather, high = false, showing = false) {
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
      steer.position.y = info.chassisConnectionPointLocal.y - info.suspensionLength;
      steer.rotation.y = i < 2 ? -car.steerAngle : 0;
      spin.rotation.z = -car.wheelSpin;
    });
    // H sets the wipers to automatic: they sweep while it rains, and 4 seconds more to clear the glass
    this.wet = weather.rain > 0.02 ? 4 : Math.max(0, (this.wet ?? 0) - dt);
    this.wiping = lightsOn && (showing || this.wet > 0);
    this.glass.update(dt, this.wiping, 0);
    this.view.update(dt, this.wiping, weather.rain);
    for (const set of this.headLamps) set(lightsOn);
    const dark = isNight();
    const reach = REACH[high ? 'high' : 'low'];
    this.beam.intensity = !lightsOn ? 0 : dark ? (high ? 10 : 8) : 26 + weather.cloud * 22;
    Object.assign(this.beam, dark ? { decay: 0, distance: reach, angle: 0.62, penumbra: 0.85 } : { decay: 1, distance: 75, angle: 0.42, penumbra: 0.7 });
    this.haze.opacity = 0.03 + weather.cloud * 0.05 + (high ? 0.02 : 0);
    for (const cone of this.cones) cone.visible = lightsOn && !(dark && this.plain);
    this.root.updateMatrixWorld();
    this.beam.position.set(2.1, 0.25, 0).applyMatrix4(this.root.matrixWorld);
    this.beam.target.position.set(22, dark && high ? 0.15 : -0.75, 0).applyMatrix4(this.root.matrixWorld);
    night.beamPos.value.copy(this.beam.position);
    night.beamDir.value.subVectors(this.beam.target.position, this.beam.position).normalize();
    night.beamReach.value = lightsOn ? reach : 0;

    for (const set of this.brakeLamps) set(car.braking, dark && lightsOn);
    for (const set of this.reverseLamps) set(car.reversing);
    this.reverseGlow.visible = dark && car.reversing;
    for (const side of ['left', 'right']) {
      for (const set of this.blinkers[side]) set(signals.glows(side));
    }
  }
}
