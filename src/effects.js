// Draws the moving parts of the hazards: rain, storm clouds, deer, flaggers, cones and the railroad.
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { CrossingView } from './railroad.js';
import { eyeShine } from './night.js';
import { night, PAINT, reflective, whenNight } from './nightview.js';

const lambert = (color, extra) => new THREE.MeshLambertMaterial({ color, ...extra });

/** Merge simple shapes into one vertex-coloured geometry: [[geometry, colour], ...]. */
function painted(parts) {
  return mergeGeometries(parts.map(([g, color]) => {
    const flat = g.index ? g.toNonIndexed() : g;
    const c = new THREE.Color(color);
    const data = new Float32Array(flat.attributes.position.count * 3);
    for (let i = 0; i < data.length; i += 3) data.set([c.r, c.g, c.b], i);
    flat.setAttribute('color', new THREE.BufferAttribute(data, 3));
    flat.deleteAttribute('uv');
    return flat;
  }));
}
const box = (w, h, d, x, y, z, tilt = 0) => new THREE.BoxGeometry(w, h, d).rotateZ(tilt).translate(x, y, z);

// ---------------------------------------------------------------- rain

const RAIN = { count: 2600, box: [34, 18, 34], fall: 11 };

/** Streaks in a box that follows the camera; each drop wraps round so the rain never ends. */
function buildRain(scene) {
  const seeds = new Float32Array(RAIN.count * 6);
  const tail = new Float32Array(RAIN.count * 2);
  for (let i = 0; i < RAIN.count; i++) {
    const p = [Math.random(), Math.random(), Math.random()];
    seeds.set([...p, ...p], i * 6);
    tail[i * 2 + 1] = 1;
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(seeds, 3));
  g.setAttribute('tail', new THREE.BufferAttribute(tail, 1));
  const uniforms = { drift: { value: new THREE.Vector3() }, streak: { value: new THREE.Vector3() }, amount: { value: 0 }, size: { value: new THREE.Vector3(...RAIN.box) }, ...night };
  const material = new THREE.ShaderMaterial({
    uniforms, transparent: true, depthWrite: false,
    vertexShader: `
      attribute float tail;
      uniform vec3 drift, streak, size;
      varying float fade;
      ${PAINT[0]}
      void main() {
        vec3 p = mod(position * size + drift - cameraPosition, size) - size * 0.5;
        float away = length(p.xz);
        fade = smoothstep(1.2, 3.0, away) * (1.0 - smoothstep(12.0, 17.0, away)) * (1.0 - tail * 0.8);
        if (night > 0.0) fade *= 0.16 + 1.3 * beamAt(cameraPosition + p); // it shows in the beams
        gl_Position = projectionMatrix * viewMatrix * vec4(cameraPosition + p + streak * tail, 1.0);
      }`,
    fragmentShader: `
      uniform float amount;
      varying float fade;
      void main() { gl_FragColor = vec4(0.82, 0.88, 0.93, fade * amount * 0.55); }`,
  });
  const lines = new THREE.LineSegments(g, material);
  lines.frustumCulled = false;
  lines.visible = false;
  scene.add(lines);
  const wind = new THREE.Vector3(1.6, -RAIN.fall, 0.8);
  return (rain, dt, velocity) => {
    lines.visible = rain > 0.01;
    uniforms.amount.value = rain;
    uniforms.drift.value.addScaledVector(wind, dt);
    // Seen from a moving car the drops slant towards you.
    uniforms.streak.value.copy(velocity).sub(wind).multiplyScalar(0.035);
  };
}

// ---------------------------------------------------------------- deer

function buildDeer(buck) {
  const coat = '#8a5f3a';
  const pale = '#e9dfcb';
  const parts = [
    [box(1.05, 0.46, 0.34, 0, 0.98, 0), coat],
    [box(0.9, 0.08, 0.26, 0, 0.74, 0), pale],
    [box(0.55, 0.22, 0.2, 0.68, 1.3, 0, 0.95), coat],
    [box(0.36, 0.2, 0.18, 0.98, 1.56, 0, -0.2), coat],
    [box(0.08, 0.1, 0.12, 1.17, 1.51, 0, -0.2), '#1d1713'],
    [box(0.1, 0.22, 0.2, -0.56, 1.08, 0, -0.3), pale],
    [box(0.05, 0.16, 0.07, 0.84, 1.72, -0.11, 0.4), coat],
    [box(0.05, 0.16, 0.07, 0.84, 1.72, 0.11, 0.4), coat],
  ];
  if (buck) {
    for (const z of [-1, 1]) {
      parts.push([box(0.04, 0.4, 0.04, 0.84, 1.88, z * 0.13, 0.35), '#cbb48e'], [box(0.26, 0.04, 0.04, 0.88, 1.98, z * 0.18, 0.4), '#cbb48e']);
    }
  }
  return painted(parts);
}

class DeerView {
  constructor(scene) {
    this.material = lambert('#ffffff', { vertexColors: true, flatShading: true });
    whenNight((on) => this.material.color.setScalar(on ? 1.9 : 1)); // a pale shape once the beams reach it
    const leg = painted([[box(0.09, 0.78, 0.09, 0, -0.39, 0), '#6f4a2c']]);
    this.herd = [true, false].map((buck) => {
      const group = new THREE.Group();
      const body = new THREE.Mesh(buildDeer(buck), this.material);
      const legs = [[0.42, 0.12], [0.42, -0.12], [-0.42, 0.12], [-0.42, -0.12]].map(([x, z]) => {
        const mesh = new THREE.Mesh(leg, this.material);
        mesh.position.set(x, 0.8, z);
        return mesh;
      });
      group.add(body, ...legs);
      group.traverse((m) => { m.castShadow = true; });
      group.rotation.order = 'YXZ';
      group.visible = false;
      scene.add(group);
      return { group, body, legs, stride: 0 };
    });
  }

  /** Two eyes for each animal, as far as the headlights find them. */
  glow(glows) {
    for (const { group } of this.herd) {
      if (!group.visible || group.rotation.x) continue;
      const { x, y, z } = group.position;
      const pos = night.beamPos.value;
      const shine = eyeShine(x - pos.x, z - pos.z, night.beamDir.value, night.beamReach.value);
      if (!shine) continue;
      const s = group.scale.x;
      const [fx, fz] = [Math.cos(group.rotation.y), -Math.sin(group.rotation.y)];
      for (const side of [-0.11, 0.11]) glows.add(x + (fx * 1.1 - fz * side) * s, y + 1.6 * s, z + (fz * 1.1 + fx * side) * s, '#c8ff8a', 1, shine * 2);
    }
  }

  update({ deer, crossing }, alpha, dt) {
    this.herd.forEach((view, i) => {
      const d = deer[i];
      view.group.visible = !!d;
      if (!d) return;
      const mix = (k) => d.prev[k] + (d[k] - d.prev[k]) * alpha;
      view.stride += d.v * dt * 2.6;
      const hop = d.v > 0 ? Math.abs(Math.sin(view.stride)) * 0.14 : 0;
      view.group.position.set(mix('x'), mix('y') + hop, mix('z'));
      view.group.scale.setScalar(d.size);
      view.group.rotation.set(crossing?.struck ? Math.PI / 2 : 0, -d.heading, 0);
      view.legs.forEach((leg, k) => { leg.rotation.z = d.v > 0 ? Math.sin(view.stride + (k % 3 ? Math.PI : 0)) * 0.6 : 0; });
    });
  }
}

// ---------------------------------------------------------------- work zones

function paddleFace(text, fill, sides, turn) {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 256;
  const ctx = canvas.getContext('2d');
  for (const [color, r] of [[text === 'STOP' ? '#fff' : '#111', 127], [fill, 118]]) {
    ctx.fillStyle = color;
    ctx.beginPath();
    for (let i = 0; i < sides; i++) ctx.lineTo(128 + Math.cos(turn + (i / sides) * Math.PI * 2) * r, 128 + Math.sin(turn + (i / sides) * Math.PI * 2) * r);
    ctx.fill();
  }
  ctx.fillStyle = text === 'STOP' ? '#fff' : '#111';
  ctx.font = '700 78px Arial, Helvetica, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(text, 128, 134, 210);
  const map = new THREE.CanvasTexture(canvas);
  map.colorSpace = THREE.SRGBColorSpace;
  const material = lambert('#ffffff', { map, alphaTest: 0.5, emissive: '#ffffff', emissiveMap: map, emissiveIntensity: 0.25 });
  whenNight((on) => { material.emissiveIntensity = on ? 0.9 : 0.25; }); // lit from inside
  return material;
}

/** A traffic cone and its material. */
export function coneModel() {
  return {
    cone: painted([
      [new THREE.BoxGeometry(0.4, 0.04, 0.4).translate(0, 0.02, 0), '#1c1c1c'],
      [new THREE.CylinderGeometry(0.12, 0.16, 0.24, 12).translate(0, 0.16, 0), '#ff6a13'],
      [new THREE.CylinderGeometry(0.085, 0.12, 0.2, 12).translate(0, 0.38, 0), '#f6f6f2'],
      [new THREE.CylinderGeometry(0.035, 0.085, 0.24, 12).translate(0, 0.6, 0), '#ff6a13'],
    ]),
    orange: reflective(lambert('#ffffff', { vertexColors: true, emissive: '#3a1400' }), 0.7),
  };
}

class WorkView {
  constructor(scene, net, cones) {
    const person = painted([
      [box(0.2, 0.8, 0.17, 0, 0.42, -0.11), '#27364a'], [box(0.2, 0.8, 0.17, 0, 0.42, 0.11), '#27364a'],
      [box(0.27, 0.62, 0.46, 0, 1.12, 0), '#ff6a13'], [box(0.285, 0.07, 0.47, 0, 1.05, 0), '#e6ff5a'],
      [box(0.285, 0.55, 0.06, 0, 1.13, -0.13), '#e6ff5a'], [box(0.285, 0.55, 0.06, 0, 1.13, 0.13), '#e6ff5a'],
      [box(0.13, 0.55, 0.12, 0.05, 1.15, -0.3), '#ff6a13'], [box(0.42, 0.12, 0.12, 0.2, 1.3, 0.3), '#ff6a13'],
      [new THREE.SphereGeometry(0.13, 10, 8).translate(0, 1.6, 0), '#b98a66'],
      [new THREE.SphereGeometry(0.155, 10, 6, 0, Math.PI * 2, 0, Math.PI / 2).translate(0, 1.62, 0), '#ffffff'],
      [box(0.4, 0.03, 0.32, 0.03, 1.63, 0), '#ffffff'],
    ]);
    const material = reflective(lambert('#ffffff', { vertexColors: true }), 0.7);
    const stop = paddleFace('STOP', '#b5121b', 8, Math.PI / 8);
    const slow = paddleFace('SLOW', '#ff8a1c', 4, 0);
    const pole = new THREE.CylinderGeometry(0.02, 0.02, 2.1, 6).translate(0, 1.05, 0);
    const face = new THREE.PlaneGeometry(0.72, 0.72);

    this.flaggers = net.workZones.flatMap((zone) => [[zone.line, 1], [zone.back, -1]].flatMap(([s, dir]) => {
      if (s === null) return [];
      const at = flaggerSpot(net, zone.road, s, dir);
      const group = new THREE.Group();
      group.position.set(at.x, net.height(at.x, at.z), at.z);
      group.rotation.y = -Math.atan2(-at.dz, -at.dx); // looks at oncoming drivers
      const body = new THREE.Mesh(person, material);
      body.castShadow = true;
      const paddle = new THREE.Group();
      const a = new THREE.Mesh(face, stop);
      const b = new THREE.Mesh(face, slow);
      a.position.set(0.02, 2.25, 0);
      a.rotation.y = Math.PI / 2;
      b.position.set(-0.02, 2.25, 0);
      b.rotation.y = -Math.PI / 2;
      paddle.add(new THREE.Mesh(pole, lambert('#d8d8d8')), a, b);
      paddle.position.set(0.42, 0, 0.3);
      group.add(body, paddle);
      group.userData.still = { x: at.x, z: at.z, r: 2 };
      scene.add(group);
      return [{ zone, dir, paddle, group, angle: Math.PI }];
    }));

    // One instanced mesh for each work zone, so that far ones are not drawn
    const { cone, orange } = coneModel();
    this.rows = net.workZones.map((zone) => {
      const own = cones.filter((c) => c.zone === zone.id);
      const mesh = new THREE.InstancedMesh(cone, orange, own.length);
      const middle = net.sample(zone.road, (zone.taper + zone.end) / 2);
      const r = (zone.end - zone.taper) / 2 + 12;
      mesh.castShadow = true;
      mesh.boundingSphere = new THREE.Sphere(new THREE.Vector3(middle.x, middle.h, middle.z), r); // with room for flying cones
      mesh.userData.still = { x: middle.x, z: middle.z, r };
      scene.add(mesh);
      return { mesh, cones: own };
    });
    this.cones = cones;
    this.matrix = new THREE.Matrix4();
    this.turn = new THREE.Euler();
    this.moving = true;
  }

  glow(glows, eye) {
    for (const { zone, dir, group } of this.flaggers) {
      const { x, y, z } = group.position;
      if (Math.hypot(x - eye.x, z - eye.z) < 420) glows.add(x, y + 2.25, z, zone.go === dir ? '#ff9a2c' : '#ff4a3c', 1.7, 0.45);
    }
  }

  update(dt) {
    for (const f of this.flaggers) {
      const target = f.zone.go === f.dir ? Math.PI : 0;
      f.angle += Math.sign(target - f.angle) * Math.min(Math.abs(target - f.angle), dt * 7);
      f.paddle.rotation.y = f.angle;
    }
    const moving = this.cones.some((c) => c.hit);
    if (!moving && !this.moving) return;
    this.moving = moving; // one last pass after a reset stands them all up again
    for (const { mesh, cones } of this.rows) {
      cones.forEach((c, i) => {
        this.matrix.makeRotationFromEuler(this.turn.set(c.tilt, 0, 0)).setPosition(c.x, c.y, c.z);
        mesh.setMatrixAt(i, this.matrix);
      });
      mesh.instanceMatrix.needsUpdate = true;
    }
  }
}

/** Where a flagger stands: on the shoulder's edge beside the stop line. */
export function flaggerSpot(net, road, s, dir) {
  const p = net.sample(road, s);
  const lat = dir * (road.paved + 0.95);
  return { x: p.x - p.dz * lat, z: p.z + p.dx * lat, dx: p.dx * dir, dz: p.dz * dir };
}

export class Effects {
  constructor(scene, net, hazards) {
    this.hazards = hazards;
    this.rain = buildRain(scene);
    this.deer = new DeerView(scene);
    this.work = new WorkView(scene, net, hazards.cones);
    this.crossing = new CrossingView(scene, net);
  }

  glow(glows, eye) {
    this.deer.glow(glows);
    this.work.glow(glows, eye);
    this.crossing.glow(glows);
  }

  /** velocity: the car's, as a THREE.Vector3; dt is 0 while paused. */
  update(alpha, dt, velocity) {
    this.rain(this.hazards.weather.rain, dt, velocity);
    this.deer.update(this.hazards, alpha, dt);
    this.work.update(dt || 1);
    this.crossing.update(this.hazards, alpha, dt);
  }
}
