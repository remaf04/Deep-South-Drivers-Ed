// Draws the moving parts of the hazards: rain, storm clouds, deer, flaggers, cones and the railroad.
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { CrossingView } from './railroad.js';
import { CAR } from './garage.js';
import { eyeShine } from './night.js';
import { night, PAINT, reflective, whenNight } from './nightview.js';
import { stateWeights } from './network.js';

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

// ---------------------------------------------------------------- spray

const PUFFS = 12; // behind each wheel
const SPRAYERS = 10; // cars that raise it at once, the nearest

/** The mist that tires throw up from a wet road. */
function buildSpray(scene) {
  const most = PUFFS * SPRAYERS * 2;
  const g = new THREE.BufferGeometry();
  const attribute = (name, size) => {
    const a = new THREE.BufferAttribute(new Float32Array(most * size), size).setUsage(THREE.DynamicDrawUsage);
    g.setAttribute(name, a);
    return a;
  };
  const at = attribute('position', 3);
  const look = attribute('look', 2); // size in metres, and how thick
  const material = new THREE.ShaderMaterial({
    uniforms: { tall: { value: 500 }, ...night }, transparent: true, depthWrite: false,
    vertexShader: `
      attribute vec2 look;
      uniform float tall;
      varying float thick;
      ${PAINT[0]}
      void main() {
        vec4 mv = viewMatrix * vec4(position, 1.0);
        float far = length(mv.xyz);
        thick = look.y * smoothstep(1.5, 5.0, far);
        if (night > 0.0) thick *= 0.12 + 0.8 * beamAt(position);
        gl_PointSize = min(200.0, look.x * tall * projectionMatrix[1][1] / far);
        gl_Position = projectionMatrix * mv;
      }`,
    fragmentShader: `
      varying float thick;
      void main() {
        float soft = max(0.0, 1.0 - length(gl_PointCoord - 0.5) * 2.0);
        gl_FragColor = vec4(0.8, 0.84, 0.87, thick * soft * soft);
      }`,
  });
  const points = new THREE.Points(g, material);
  points.frustumCulled = points.visible = false;
  points.userData.moves = true;
  const size = new THREE.Vector2();
  points.onBeforeRender = (renderer) => { material.uniforms.tall.value = (renderer.getRenderTarget()?.height ?? renderer.getDrawingBufferSize(size).y) / 2; };
  scene.add(points);
  let time = 0;
  /** cars: [{ x, y, z, fx, fz (forward), v, back (m to the rear wheels), half }], nearest first. */
  return (wet, dt, cars) => {
    time += dt;
    let n = 0;
    if (wet > 0.15) {
      for (const { x, y, z, fx, fz, v, back, half } of cars) {
        if (v < 6 || n >= most) continue;
        const strength = Math.min(1, (v - 6) / 16) * wet;
        for (const side of [-1, 1]) {
          for (let k = 0; k < PUFFS; k++, n++) {
            const age = (time * 1.9 + k / PUFFS + (side > 0 ? 0.04 : 0)) % 1;
            const shake = Math.sin((k * 12.9 + side) * 78.2 + Math.floor(time * 1.9 + k / PUFFS) * 3.7);
            const along = -back - age * (1.2 + v * 0.17);
            const across = side * half * 0.8 + shake * 0.28 * age;
            at.setXYZ(n, x + fx * along - fz * across, y + 0.12 + age * (0.6 + 0.25 * shake), z + fz * along + fx * across);
            look.setXY(n, 0.35 + age * 1.9, 0.34 * strength * (1 - age) * Math.min(1, age * 7));
          }
        }
      }
    }
    points.visible = n > 0;
    if (!n) return;
    g.setDrawRange(0, n);
    at.needsUpdate = look.needsUpdate = true;
  };
}

// ---------------------------------------------------------------- dust

/** Does a tire at (x, z) run on the loose gravel and dirt beside the pavement? */
export function onGravel(net, x, z) {
  const hits = net.near(x, z);
  if (!hits.length || hits.some((hit) => hit.out < 0.05 || net.land?.spanAt(hit.road, hit.s))) return false;
  return hits.some((hit) => hit.out < 4) && !net.stops?.some((stop) => stop.distance(x, z) < 0.3);
}

const CLOUDS = 40; // puffs in the air at once
const [TAN, CLAY] = [new THREE.Color('#dccbab'), new THREE.Color('#cf8a64')];

/** Small puffs where a tire drops onto the shoulder, and a thin trail while it runs there. Returns update(dt, car, dry): see wheels(). */
function buildDust(scene, net) {
  const g = new THREE.BufferGeometry();
  const at = new THREE.BufferAttribute(new Float32Array(CLOUDS * 3), 3).setUsage(THREE.DynamicDrawUsage);
  const look = new THREE.BufferAttribute(new Float32Array(CLOUDS * 2), 2).setUsage(THREE.DynamicDrawUsage); // size in m, and how thick
  g.setAttribute('position', at);
  g.setAttribute('look', look);
  const tint = { value: new THREE.Color() };
  const material = new THREE.ShaderMaterial({
    uniforms: { tall: { value: 500 }, tint, ...night }, transparent: true, depthWrite: false,
    vertexShader: `
      attribute vec2 look;
      uniform float tall;
      varying float thick, lit;
      ${PAINT[0]}
      void main() {
        vec4 mv = viewMatrix * vec4(position, 1.0);
        thick = look.y;
        lit = night > 0.0 ? 0.08 + 0.7 * beamAt(position) : 1.0;
        gl_PointSize = min(160.0, look.x * tall * projectionMatrix[1][1] / length(mv.xyz));
        gl_Position = projectionMatrix * mv;
      }`,
    fragmentShader: `
      uniform vec3 tint;
      varying float thick, lit;
      void main() {
        float soft = max(0.0, 1.0 - length(gl_PointCoord - 0.5) * 2.0);
        gl_FragColor = vec4(tint * lit, thick * soft * soft * (3.0 - 2.0 * soft));
        #include <colorspace_fragment>
      }`,
  });
  const points = new THREE.Points(g, material);
  points.frustumCulled = points.visible = false;
  points.userData.moves = true;
  const size = new THREE.Vector2();
  points.onBeforeRender = (renderer) => { material.uniforms.tall.value = (renderer.getRenderTarget()?.height ?? renderer.getDrawingBufferSize(size).y) / 2; };
  scene.add(points);
  const puffs = Array.from({ length: CLOUDS }, () => ({ age: 1, life: 1 }));
  const loose = [false, false, false, false];
  let next = 0;
  let due = 0;
  const raise = (x, y, z, { fx, fz, v }, strength) => {
    const any = () => Math.random() - 0.5;
    Object.assign(puffs[next], { x: x + any() * 0.3, y: y + 0.08, z: z + any() * 0.3, vx: fx * v * 0.4 + any() * 0.9, vy: 0.45 + Math.random() * 0.5, vz: fz * v * 0.4 + any() * 0.9, age: 0, life: 0.7 + Math.random() * 0.7, strength });
    next = (next + 1) % CLOUDS;
  };
  return (dt, car, dry) => {
    if (!dt) return;
    const { x, y, z, fx, fz, v, back, half } = car;
    due += dt * Math.min(16, v * 1.1);
    const trail = due >= 1;
    if (trail) due %= 1;
    for (let i = 0; i < 4; i++) {
      const [along, side] = [i < 2 ? back : -back, (i % 2 ? 1 : -1) * half * 0.85];
      const [wx, wz] = [x + fx * along - fz * side, z + fz * along + fx * side];
      const now = dry && v > 1.5 && onGravel(net, wx, wz);
      const strength = Math.min(1, v / 14);
      if (now && !loose[i]) for (let k = 0; k < 5; k++) raise(wx, y, wz, car, 0.75 * strength + 0.1);
      else if (now && trail && i > 1) raise(wx, y, wz, car, 0.75 * strength);
      loose[i] = now;
    }
    let n = 0;
    for (const p of puffs) {
      if ((p.age += dt / p.life) >= 1) continue;
      p.x += p.vx * dt; p.y += p.vy * dt; p.z += p.vz * dt;
      p.vx *= 1 - 2 * dt; p.vy *= 1 - 1.4 * dt; p.vz *= 1 - 2 * dt;
      at.setXYZ(n, p.x, p.y, p.z);
      look.setXY(n++, 0.7 + 2.4 * p.age, p.strength * (1 - p.age) * Math.min(1, p.age * 9));
    }
    points.visible = n > 0;
    if (!n) return;
    const { AL } = stateWeights(x, z); // red clay
    tint.value.copy(TAN).lerp(CLAY, AL);
    g.setDrawRange(0, n);
    at.needsUpdate = look.needsUpdate = true;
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

const ahead = new THREE.Vector3();

export class Effects {
  constructor(scene, net, hazards) {
    this.net = net;
    this.hazards = hazards;
    this.rain = buildRain(scene);
    this.spray = buildSpray(scene);
    this.dust = buildDust(scene, net);
    this.deer = new DeerView(scene);
    this.work = new WorkView(scene, net, hazards.cones);
    this.crossing = new CrossingView(scene, net);
  }

  glow(glows, eye) {
    this.deer.glow(glows);
    this.work.glow(glows, eye);
    this.crossing.glow(glows);
  }

  /** The student's car, as the spray and the dust need it. root: its model. */
  own(root, velocity) {
    const { x, y, z } = root.position;
    ahead.set(1, 0, 0).applyQuaternion(root.quaternion);
    return { x, y: y - CAR.rideHeight, z, fx: ahead.x, fz: ahead.z, v: velocity.length(), back: CAR.axle, half: CAR.half };
  }

  /** Whoever is near enough for their spray to be seen, the student first. */
  wheels(own) {
    const { x, z } = own;
    const others = this.hazards.traffic.cars
      .map((c) => ({ x: c.x, y: c.y, z: c.z, fx: Math.cos(c.heading), fz: Math.sin(c.heading), v: c.v, back: c.length * 0.3, half: c.width / 2, away: Math.hypot(c.x - x, c.z - z) }))
      .filter((c) => c.away < 90).sort((a, b) => a.away - b.away);
    return [own, ...others.slice(0, SPRAYERS - 1)];
  }

  /** velocity: the car's, as a THREE.Vector3; dt is 0 while paused; root: its model. */
  update(alpha, dt, velocity, root) {
    const { rain, wet } = this.hazards.weather;
    this.rain(rain && this.net.land?.under(root.position.x, root.position.z) ? 0 : rain, dt, velocity); // none under a roof
    const own = this.own(root, velocity);
    this.spray(wet, dt, wet > 0.15 ? this.wheels(own) : []);
    this.dust(dt, own, wet < 0.15);
    this.deer.update(this.hazards, alpha, dt);
    this.work.update(dt || 1);
    this.crossing.update(this.hazards, alpha, dt);
  }
}
