// Wires the simulation together: input, fixed-step loop, cameras and rendering.
import * as THREE from 'three';
import { setUpInstall } from './install.js';
import { Vehicle, TurnSignals, Glance, STEP } from './physics.js';
import { RoadNetwork, STATE_NAMES, stateAt } from './network.js';
import { CityNetwork, CityHazards } from './city.js';
import { buildDowntown, DowntownEffects } from './downtown.js';
import { buildScenarios, cityScenario, Trip } from './route.js';
import { buildWorld, VIEW_DISTANCE } from './world.js';
import { Exam } from './rules.js';
import { UI, WHEEL_CENTERED } from './ui.js';
import { Traffic } from './traffic.js';
import { Hazards } from './hazards.js';
import { Effects } from './effects.js';
import { TrafficView } from './vehicles.js';
import { CarModel } from './car.js';
import { Sound } from './audio.js';

const renderer = new THREE.WebGLRenderer({ canvas: document.getElementById('view'), antialias: true });
const phone = matchMedia('(pointer: coarse)').matches;
renderer.setPixelRatio(Math.min(devicePixelRatio, phone ? 1.5 : 2)); // phones: fewer pixels, steadier frame rate
renderer.shadowMap.enabled = true;

/** The two places to drive: the four-state route and downtown, each with its own scene. */
function buildLevel(net, build, HazardsType, EffectsType) {
  const scene = new THREE.Scene();
  const world = build(scene, net);
  const traffic = new Traffic(net);
  const hazards = new HazardsType(net, traffic);
  return { net, scene, world, traffic, hazards, trafficView: new TrafficView(scene), effects: new EffectsType(scene, net, hazards, world.beacons) };
}
const country = buildLevel(new RoadNetwork(), buildWorld, Hazards, Effects);
const cityNet = new CityNetwork();
let downtown = null; // built the first time it is picked
let { net, scene, world, traffic, trafficView, hazards, effects } = country;

const car = new Vehicle(net.height);
car.onCollision = ({ what, id }) => {
  if (!running || crash !== null) return;
  if (what === 'a parked car' && hazards.parking && car.mph < TAP_SPEED) { exam.tap(); return; }
  const other = traffic.cars.find((c) => c.id === id);
  if (other) other.crashed = true;
  hazards.strike(id);
  crash = CRASH_TIME;
  sound.crash();
  exam.collision(what);
};
const model = new CarModel();
const camera = new THREE.PerspectiveCamera(60, 1, 0.15, VIEW_DISTANCE);

function enter(level) {
  ({ net, scene, world, traffic, trafficView, hazards, effects } = level);
  scene.add(model.root, model.beam, model.beam.target, camera);
  car.height = net.height;
  car.setSolids(world.solids);
  car.syncTraffic([]);
}
enter(country);

const sound = new Sound();
const signals = new TurnSignals((tick) => sound.relay(tick));
const exam = new Exam((event) => {
  ui.deduction(event);
  sound.chime();
  if (event.failed) {
    if (crash === null) finish(); // a crash plays out for a moment first
  }
}, (side, place) => {
  // The blinker stays on beside a log truck, and goes off back in the lane.
  if (net.road[place.road].lanes === 1) {
    if (side === 'right') signals.laneChanged(signals.side);
    return;
  }
  // Keep the blinker on for a turn bay or a turn that is coming up.
  const turning = place.toStopLine <= 120 && trip.instruction.move === side;
  if (place.lane !== -1 && !turning) signals.laneChanged(side);
});
exam.onTip = () => sound.nudge();
const scenarios = [...buildScenarios(country.net), cityScenario(cityNet)];
const glance = new Glance();
const ui = new UI({ net, scenarios, onStart: startExam, onMenu: openMenu, onCommand: command, glance, view: renderer.domElement });
let running = false;
const TAP_SPEED = 5; // mph; slower than this, a parked car's bumper is only bumped
const CRASH_TIME = 1.6; // s of aftermath before the scorecard
let crash = null;
let advice = null; // hazard warning on show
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
  glance.reset();
  ui.touch.setGear('D');
  exam.clearApproach();
  chaseYaw = null;
  traffic.clearAround(pose.x, pose.z); // never drop the student onto another car
  car.syncTraffic([...traffic.cars, ...hazards.movers]);
}

function finish() {
  running = false;
  ui.showScorecard(exam, trip);
}

function startExam(scenario) {
  sound.start();
  if (scenario.park) enter(downtown ??= buildLevel(cityNet, buildDowntown, CityHazards, DowntownEffects));
  else enter(country);
  exam.coaching = ui.coaching;
  exam.restart();
  trip = new Trip(net, scenario);
  crash = null;
  advice = null;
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
  if (LOOK_KEYS[e.code]) glance.press(LOOK_KEYS[e.code]);
  if (e.code === 'KeyF') ui.toggleFps();
  if (e.code === 'KeyM') sound.setMuted(!sound.muted);
  command(COMMAND_KEYS[e.code]);
});

const COMMAND_KEYS = { KeyQ: 'left', KeyE: 'right', KeyH: 'lights', KeyC: 'camera', KeyR: 'reset', Escape: 'menu' };
const LOOK_KEYS = { KeyZ: 'left', KeyX: 'right' }; // held, not tapped
const GEAR_SPEED = 0.3; // m/s; the shifter is locked while the car rolls faster

/** One-shot controls, from a key or an on-screen button. */
function command(name) {
  if (!running || crash !== null) return;
  if (name === 'left' || name === 'right') signals.toggle(name);
  if (name === 'lights') toggleLights();
  if (name === 'gear') ui.touch.shift(Math.abs(car.speed) < GEAR_SPEED);
  if (name === 'camera') setCockpit(!cockpit);
  if (name === 'reset') placeCar(trip.resetPose(car.body.position.x, car.body.position.z));
  if (name === 'menu') openMenu();
}
addEventListener('keyup', (e) => {
  keys.delete(e.code);
  if (LOOK_KEYS[e.code]) glance.release(LOOK_KEYS[e.code]);
});
addEventListener('blur', () => {
  keys.clear();
  for (const side of Object.values(LOOK_KEYS)) glance.release(side);
});

// ---------------------------------------------------------------- simulation

function simulate() {
  const input = {
    gas: held('KeyW', 'ArrowUp'),
    brake: held('KeyS', 'ArrowDown'),
    steer: held('KeyD', 'ArrowRight') - held('KeyA', 'ArrowLeft'),
  };
  ui.touch.apply(input, STEP); // the keys win where both are used
  const { steer } = input;
  const wrecked = crash !== null;
  car.step(wrecked ? { gas: 0, brake: 1, steer: 0 } : input);
  const f = car.forward;
  const place = net.locate(car.body.position.x, car.body.position.z, f);
  limit = place?.limit ?? limit; // the last posted limit holds through intersections
  net.lights.update(STEP, net, place, traffic.occupiedBays);
  const { x, z } = car.body.position;
  const player = { x, z, dx: f.x, dz: f.z, speed: car.speed, place };
  hazards.update(STEP, player);
  car.setGrip(hazards.grip);
  traffic.update(STEP, player);
  car.syncTraffic([...traffic.cars, ...hazards.movers]);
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
    look: glance.side,
    place,
    where: STATE_NAMES[stateAt(x, z)],
    headlights: lightsOn,
    plan: trip.plan(place),
    alarm: advice?.kind === 'stop' || !!advice?.urgent,
    ...hazards.report(),
  });
  advice = hazards.advice(place, limit, car.mph);
  signals.update(STEP, Math.atan2(f.z, f.x), steer, input.wheel ? WHEEL_CENTERED : undefined);
  if ((trip.finished || hazards.done) && running && crash === null) finish();
}

// ---------------------------------------------------------------- cameras

let cockpit = false;
let chaseYaw = null;
let parkView = 0;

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
  // A phone held upright needs a taller view to keep both lanes in sight.
  const sides = THREE.MathUtils.degToRad(25);
  camera.fov = Math.min(82, Math.max(60, THREE.MathUtils.radToDeg(2 * Math.atan(Math.tan(sides) / camera.aspect))));
  camera.updateProjectionMatrix();
  // Pin the mirror to the top centre of the screen at any window shape.
  const halfHeight = Math.tan(THREE.MathUtils.degToRad(camera.fov / 2)) * 0.6;
  const px = innerHeight / (2 * halfHeight);
  // Held sideways, the phone's side messages need room beside it.
  const room = ui.strip ? ui.mirrorRoom : Infinity;
  const scale = Math.min(1, (halfHeight * camera.aspect * 2 * 0.34) / 0.428, room / (0.428 * px));
  mirror.scale.setScalar(scale);
  ui.placeGlances(0.428 * scale * px, ui.strip + 0.075 * scale * px); // either side of the mirror
  mirror.position.set(0, halfHeight * (1 - (2 * ui.strip) / innerHeight) - 0.075 * scale, -0.6); // below the touch strip
}
addEventListener('resize', resize);
// Some phones report the new size only a moment after they say they were turned.
addEventListener('orientationchange', () => { resize(); requestAnimationFrame(resize); });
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
    camera.rotateOnWorldAxis(camera.up, glance.angle); // keeps the horizon level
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
  // Rise for the parking test so the space and both bumpers are in view.
  parkView += ((hazards.parking ? 1 : 0) - parkView) * (1 - Math.exp(-3 * dt));
  const cx = position.x - x * 7.5;
  const cz = position.z - z * 7.5;
  camera.position.set(cx, Math.max(position.y + 2.45 + parkView * 5.5, net.height(cx, cz) + 1.2), cz);
  // Low aim keeps the car above the HUD; following the pitch keeps hills in view.
  const reach = 5 - parkView * 4;
  camera.lookAt(position.x + x * reach, position.y - 0.25 + forward.y * 5, position.z + z * reach);
  camera.rotateOnWorldAxis(camera.up, glance.angle); // keeps the horizon level
}

// ---------------------------------------------------------------- frame loop

// A phone that cannot keep up draws fewer pixels rather than fewer frames.
const load = { time: 0, frames: 0 };
function easeLoad(dt) {
  if (!phone || !running || dt > 0.25) return; // a pause is not a slow frame
  load.time += dt;
  load.frames++;
  if (load.time < 3) return;
  const ratio = renderer.getPixelRatio();
  if (load.frames / load.time < 52 && ratio > 1) renderer.setPixelRatio(Math.max(1, ratio - 0.25));
  Object.assign(load, { time: 0, frames: 0 });
}

/** The next instruction with the distance from where the car is drawn, between two physics steps. */
function instructionNow() {
  const drawn = model.root.position;
  const { x, z } = car.body.position;
  return trip.instructionAt(drawn.x - x, drawn.z - z);
}

let last = performance.now();
let accumulator = 0;
const velocity = new THREE.Vector3();

function frame(now) {
  ui.countFrame(now);
  easeLoad((now - last) / 1000);
  const dt = Math.min(0.1, Math.max(0, (now - last) / 1000)); // a stalled tab does not fast-forward
  last = now;
  if (running) {
    glance.update(dt, crash !== null); // every frame, to stay under the finger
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
  sound.update(car.speed, car.throttle, running, weather.rain, hazards.noise(model.root.position.x, model.root.position.z));
  ui.update({ mph: car.mph, limit, signals, lightsOn, advice: running ? advice : null, tip: running ? exam.coach.tip : null, instruction: running ? instructionNow() : null });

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
setUpInstall({ isDriving: () => running });

if (import.meta.env.DEV) window.sim = { car, exam, signals, renderer, sound, scenarios, glance, get net() { return net; }, get traffic() { return traffic; }, get hazards() { return hazards; }, get trip() { return trip; } }; // console debugging
