// Wires the simulation together: input, fixed-step loop, cameras and rendering.
import * as THREE from 'three';
import { Vehicle, TurnSignals, STEP } from './physics.js';
import { RoadNetwork, STATE_NAMES, stateAt } from './network.js';
import { buildScenarios, Trip } from './route.js';
import { buildWorld, VIEW_DISTANCE } from './world.js';
import { Exam } from './rules.js';
import { UI } from './ui.js';
import { Traffic } from './traffic.js';
import { Hazards } from './hazards.js';
import { Effects } from './effects.js';
import { TrafficView } from './vehicles.js';
import { CarModel } from './car.js';
import { Sound } from './audio.js';

const renderer = new THREE.WebGLRenderer({ canvas: document.getElementById('view'), antialias: true });
renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
renderer.shadowMap.enabled = true;

const scene = new THREE.Scene();
const net = new RoadNetwork();
const world = buildWorld(scene, net);

const car = new Vehicle(net.height);
const traffic = new Traffic(net);
const trafficView = new TrafficView(scene);
const hazards = new Hazards(net, traffic);
const effects = new Effects(scene, net, hazards);
car.setSolids(world.solids);
car.onCollision = ({ what, id }) => {
  if (!running || crash !== null) return;
  const other = traffic.cars.find((c) => c.id === id);
  if (other) other.crashed = true;
  if (what === 'a deer' && hazards.crossing) hazards.crossing.struck = true;
  crash = CRASH_TIME;
  sound.crash();
  exam.collision(what);
};
const model = new CarModel();
scene.add(model.root, model.beam, model.beam.target);

const sound = new Sound();
const signals = new TurnSignals((tick) => sound.relay(tick));
const exam = new Exam((event) => {
  ui.deduction(event);
  sound.chime();
  if (event.failed) {
    if (crash === null) finish(); // a crash plays out for a moment first
  }
}, (side, place) => {
  // Keep the blinker on for a turn bay or a turn that is coming up.
  if (place.lane !== -1 && place.toStopLine > 120) signals.laneChanged(side);
});
const scenarios = buildScenarios(net);
const ui = new UI({ net, scenarios, onStart: startExam, onMenu: openMenu, onLights: toggleLights });
let running = false;
const CRASH_TIME = 1.6; // s of aftermath before the scorecard
let crash = null;
let trip = null;
let limit = 55;
let lightsOn = false; // headlights and wipers together

function toggleLights() {
  if (!running || crash !== null) return;
  lightsOn = !lightsOn;
  sound.relay(lightsOn);
}

function placeCar(pose) {
  car.reset(pose.x, pose.z, pose.dx, pose.dz);
  signals.cancel();
  exam.clearApproach();
  chaseYaw = null;
  traffic.clearAround(pose.x, pose.z); // never drop the student onto another car
  car.syncTraffic([...traffic.cars, ...hazards.deer]);
}

function finish() {
  running = false;
  ui.showScorecard(exam, trip);
}

function startExam(scenario) {
  sound.start();
  exam.restart();
  trip = new Trip(net, scenario);
  crash = null;
  net.lights.reset();
  lightsOn = false;
  traffic.populate(trip.startPose);
  placeCar(trip.startPose);
  hazards.reset({ road: trip.road.id, s: trip.s });
  car.setGrip(1);
  ui.startExam(scenario);
  running = true;
}

function openMenu() {
  running = false;
  ui.showMenu();
}

// ---------------------------------------------------------------- input

const keys = new Set();
const held = (...codes) => (codes.some((c) => keys.has(c)) ? 1 : 0);
const DRIVING_KEYS = new Set(['KeyW', 'KeyA', 'KeyS', 'KeyD', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight']);

addEventListener('keydown', (e) => {
  if (e.ctrlKey || e.metaKey || e.altKey) return;
  if (DRIVING_KEYS.has(e.code)) {
    keys.add(e.code);
    if (running) e.preventDefault();
    return;
  }
  if (e.repeat) return;
  if (e.code === 'KeyM') sound.setMuted(!sound.muted);
  if (!running || crash !== null) return;
  if (e.code === 'KeyQ') signals.toggle('left');
  if (e.code === 'KeyE') signals.toggle('right');
  if (e.code === 'KeyH') toggleLights();
  if (e.code === 'KeyC') setCockpit(!cockpit);
  if (e.code === 'KeyR') placeCar(trip.resetPose(car.body.position.x, car.body.position.z));
  if (e.code === 'Escape') openMenu();
});
addEventListener('keyup', (e) => keys.delete(e.code));
addEventListener('blur', () => keys.clear());

// ---------------------------------------------------------------- simulation

let advice = null;

function simulate() {
  const steer = held('KeyD', 'ArrowRight') - held('KeyA', 'ArrowLeft');
  const wrecked = crash !== null;
  car.step(wrecked ? { gas: 0, brake: 1, steer: 0 } : { gas: held('KeyW', 'ArrowUp'), brake: held('KeyS', 'ArrowDown'), steer });
  const f = car.forward;
  const place = net.locate(car.body.position.x, car.body.position.z, f);
  limit = place?.limit ?? limit; // the last posted limit holds through intersections
  net.lights.update(STEP, net, place, traffic.occupiedBays);
  const { x, z } = car.body.position;
  const player = { x, z, dx: f.x, dz: f.z, speed: car.speed, place };
  hazards.update(STEP, player);
  car.setGrip(hazards.grip);
  traffic.update(STEP, player);
  car.syncTraffic([...traffic.cars, ...hazards.deer]);
  if (wrecked) {
    crash -= STEP;
    if (crash <= 0) finish();
    return;
  }
  trip.update(place);
  // Grade before the stalk can auto-cancel, so a completed turn still counts as signaled.
  exam.update(STEP, {
    mph: car.mph,
    limit,
    signal: signals.side,
    place,
    where: STATE_NAMES[stateAt(x, z)],
    headlights: lightsOn,
    ...hazards.report(),
  });
  advice = hazards.advice(place, limit, car.mph);
  signals.update(STEP, Math.atan2(f.z, f.x), steer);
  if (trip.finished && running && crash === null) finish();
}

// ---------------------------------------------------------------- cameras

const camera = new THREE.PerspectiveCamera(60, 1, 0.15, VIEW_DISTANCE);
scene.add(camera);
let cockpit = false;
let chaseYaw = null;

// Rearview mirror: a rear-facing camera drawn to a texture, shown flipped.
const mirrorTarget = new THREE.WebGLRenderTarget(768, 192, { samples: 4, type: THREE.HalfFloatType });
mirrorTarget.texture.wrapS = THREE.RepeatWrapping;
mirrorTarget.texture.repeat.x = -1;
const mirrorCamera = new THREE.PerspectiveCamera(17, 4, 0.5, 500);
const mirror = new THREE.Group();
mirror.add(
  new THREE.Mesh(new THREE.PlaneGeometry(0.428, 0.118), new THREE.MeshBasicMaterial({ color: '#15181a', fog: false })),
  new THREE.Mesh(new THREE.PlaneGeometry(0.4, 0.1), new THREE.MeshBasicMaterial({ map: mirrorTarget.texture, fog: false })),
);
mirror.children[1].position.z = 0.002;
camera.add(mirror);

function setCockpit(on) {
  cockpit = on;
  model.setCockpit(on);
  mirror.visible = on;
  chaseYaw = null;
}
setCockpit(false);

function resize() {
  renderer.setSize(innerWidth, innerHeight, false);
  camera.aspect = innerWidth / innerHeight;
  camera.updateProjectionMatrix();
  // Pin the mirror to the top centre of the screen at any window shape.
  const halfHeight = Math.tan(THREE.MathUtils.degToRad(camera.fov / 2)) * 0.6;
  const scale = Math.min(1, (halfHeight * camera.aspect * 2 * 0.34) / 0.428);
  mirror.scale.setScalar(scale);
  mirror.position.set(0, halfHeight - 0.075 * scale, -0.6);
}
addEventListener('resize', resize);
resize();

const EYE = new THREE.Vector3(-0.22, 0.7, -0.38); // driver's seat, left side
const MIRROR_EYE = new THREE.Vector3(-0.8, 0.75, 0);
const target = new THREE.Vector3();
const forward = new THREE.Vector3();

function updateCamera(dt) {
  const { position, quaternion } = model.root;
  forward.set(1, 0, 0).applyQuaternion(quaternion);
  if (cockpit) {
    camera.position.copy(EYE).applyQuaternion(quaternion).add(position);
    camera.up.set(0, 1, 0).applyQuaternion(quaternion);
    camera.lookAt(target.copy(camera.position).addScaledVector(forward, 10).addScaledVector(camera.up, -0.5));
    mirrorCamera.position.copy(MIRROR_EYE).applyQuaternion(quaternion).add(position);
    mirrorCamera.up.copy(camera.up);
    mirrorCamera.lookAt(target.copy(mirrorCamera.position).addScaledVector(forward, -10));
    return;
  }
  // Chase view trails the car's heading slightly so turns read clearly.
  const yaw = Math.atan2(forward.z, forward.x);
  if (chaseYaw === null) chaseYaw = yaw;
  const d = yaw - chaseYaw;
  chaseYaw += Math.atan2(Math.sin(d), Math.cos(d)) * (1 - Math.exp(-5 * dt));
  const x = Math.cos(chaseYaw);
  const z = Math.sin(chaseYaw);
  camera.up.set(0, 1, 0);
  const cx = position.x - x * 7.5;
  const cz = position.z - z * 7.5;
  camera.position.set(cx, Math.max(position.y + 2.45, net.height(cx, cz) + 1.2), cz);
  // Low aim keeps the car above the HUD; following the pitch keeps hills in view.
  camera.lookAt(position.x + x * 5, position.y - 0.25 + forward.y * 5, position.z + z * 5);
}

// ---------------------------------------------------------------- frame loop

let last = performance.now();
let accumulator = 0;
const velocity = new THREE.Vector3();

function frame(now) {
  const dt = Math.min(0.1, Math.max(0, (now - last) / 1000)); // a stalled tab does not fast-forward
  last = now;
  if (running) {
    accumulator += dt;
    while (accumulator >= STEP && running) {
      simulate();
      accumulator -= STEP;
    }
  } else {
    accumulator = 0;
  }

  const alpha = running ? accumulator / STEP : 1;
  const moved = running ? dt : 0;
  const { weather } = hazards;
  model.update(car, signals, alpha, moved, lightsOn, weather);
  trafficView.update(traffic.cars, alpha, moved, weather.cloud > 0.5);
  updateCamera(dt);
  world.update(model.root.position, weather);
  effects.update(alpha, moved, velocity.copy(car.body.velocity));
  sound.update(car.speed, car.throttle, running, weather.rain);
  ui.update({ mph: car.mph, limit, signals, lightsOn, advice: running ? advice : null, instruction: running ? trip.instruction : null });

  if (cockpit) {
    const far = hazards.weather.cloud ? VIEW_DISTANCE : 500; // reach the storm clouds
    if (mirrorCamera.far !== far) { mirrorCamera.far = far; mirrorCamera.updateProjectionMatrix(); }
    model.root.visible = mirror.visible = false; // look out of the rear window
    renderer.setRenderTarget(mirrorTarget);
    renderer.render(scene, mirrorCamera);
    renderer.setRenderTarget(null);
    model.root.visible = mirror.visible = true;
  }
  renderer.render(scene, camera);
}

traffic.populate(new Trip(net, scenarios[0]).startPose);
placeCar(new Trip(net, scenarios[0]).startPose);
ui.showMenu();
renderer.setAnimationLoop(frame);

if (import.meta.env.DEV) window.sim = { car, exam, signals, net, renderer, sound, scenarios, traffic, hazards, get trip() { return trip; } }; // console debugging
