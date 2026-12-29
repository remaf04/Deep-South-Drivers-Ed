// Wires the simulation together: input, fixed-step loop, cameras and rendering.
import * as THREE from 'three';
import { keepModel, setUpInstall } from './install.js';
import { CAR, Vehicle, TurnSignals, Glance, HeadSpring, STEP } from './physics.js';
import { Recovery, RECOVERY } from './recovery.js';
import { DEFAULT, useVehicle, vehicleOf, VEHICLES } from './garage.js';
import { RoadNetwork, STATE_NAMES, stateAt } from './network.js';
import { CityNetwork, CityHazards } from './city.js';
import { onStrip } from './countryside.js';
import { buildDowntown, DowntownEffects } from './downtown.js';
import { LotHazards, LotNetwork, LotTraffic, LotTrip, lotScenario } from './lot.js';
import { buildLot, LotEffects } from './lotview.js';
import { skillOf, SkillLog, SKILLS, skillScenario, YardHazards, YardNetwork, YardTraffic, YardTrip } from './yard.js';
import { buildYard, YardEffects } from './yardview.js';
import { SightMarks } from './sightview.js';
import { Guide } from './tips.js';
import { readyBodies } from './bodyshop.js';
import { Checkup, resultOf } from './checkup.js';
import { CheckupCard } from './checkupview.js';
import { breathe, inParts, loaded, loading } from './boot.js';
import { checkScenario, DmvHazards, DmvNetwork, DmvTraffic, dmvScenario } from './dmv.js';
import { buildDmv } from './dmvview.js';
import { buildScenarios, cityScenario, Trip } from './route.js';
import { worldInParts } from './world.js';
import { buildScenery } from './scenery.js';
import { buildStops } from './stopsview.js';
import { STALL } from './stops.js';
import { CruiseTrip, cruiseScenario, LOT_LIMIT } from './cruise.js';
import { DOWNTOWN, QuickDrive, Sky } from './quickdrive.js';
import { nextHour, TIMES } from './daylight.js';
import { BEHIND, FOV, mount, nextView, Orbit, rush, viewFor, VIEWS } from './views.js';
import { handOver, setUpPictures } from './pictures.js';
import { isDim, readySky, setTime, setUpSky, VIEW_DISTANCE } from './sky.js';
import { Exam, PASS_SCORE, unfixed, violations } from './rules.js';
import { CHAPTERS, Story } from './story.js';
import { Recorder } from './replay.js';
import { Practice, practicePlan } from './practice.js';
import { feedback } from './feedback.js';
import { Portraits } from './portraits.js';
import { UI } from './ui.js';
import { Settings } from './settings.js';
import { Narrator, Speaker } from './voice.js';
import { Traffic } from './traffic.js';
import { Hazards } from './hazards.js';
import { Effects } from './effects.js';
import { inUse, TrafficView, useBody, useSculpted } from './vehicles.js';
import { warmUp } from './warm.js';
import { CarModel } from './car.js';
import { EYE } from './cabin.js';
import { isSlow, Sharpness } from './load.js';
import { CENTER_SHAPE, Mirrors } from './mirrors.js';
import { blurAt, Post } from './post.js';
import { Puddles } from './puddles.js';
import { measure, picture } from './screen.js';
import { seesAll } from './layers.js';
import { restShadows, setUpShadows } from './shadows.js';
import { setUpSwipes } from './swipe.js';
import { glassPane, RearCamera, SCREEN } from './rearview.js';
import { Sound } from './audio.js';
import { hit, nextStation, Tuner } from './tuner.js';
import { NightWatch } from './night.js';
import { Glows, isNight } from './nightview.js';
import { loader, models } from 'virtual:models';
import recordings from 'virtual:recordings';

const renderer = new THREE.WebGLRenderer({ canvas: document.getElementById('view'), antialias: true, stencil: true });
const phone = matchMedia('(pointer: coarse)').matches;
renderer.setPixelRatio(Math.min(devicePixelRatio, phone ? 1.5 : 2)); // phones: fewer pixels, steadier frame rate
setUpShadows(renderer, phone);
setUpSky(renderer);
setUpPictures(renderer);

/** The places to drive: the four-state route, downtown, the parking lot and the DMV's streets, each with its own scene. */
function buildLevel(net, build, HazardsType, EffectsType, TrafficType = Traffic, scene = new THREE.Scene()) {
  const world = build(scene, net);
  const traffic = new TrafficType(net);
  const hazards = new HazardsType(net, traffic);
  return { net, scene, world, traffic, hazards, trafficView: new TrafficView(scene), effects: new EffectsType(scene, net, hazards, world.beacons, world.solids), glows: world.glow ? new Glows(scene) : null, watch: new NightWatch(net), fits: CAR.slug };
}
const bodiesFirst = readyBodies(CAR.slug); // on their way while the map is drawn
// This one while the loading screen shows; the others when they are first picked
await loading('Drawing the map', 0.08);
const [roads, ground] = [new RoadNetwork(), new THREE.Scene()];
const scenery = await inParts(worldInParts(ground, roads, buildStops, buildScenery), 0.12, 0.78);
const country = buildLevel(roads, () => scenery, Hazards, Effects, Traffic, ground);
await loading('Washing the car', 0.8);
await bodiesFirst((share) => loading('Washing the car', 0.8 + 0.06 * share));
const cityNet = new CityNetwork();
let downtown = null; // built the first time it is picked
let lot = null;
let dmv = null;
let yard = null; // the Skills page's
if (phone) country.traffic.most = 36;
let here = country;
let { net, scene, world, traffic, trafficView, hazards, effects, glows, watch } = country;

const car = new Vehicle(net.height);
const recovery = new Recovery();
car.onCollision = ({ what, id }, impact = 9) => {
  if (!running || crash !== null || car.grace > 0) return;
  if (what === 'a parked car' && hazards.parking && car.mph < TAP_SPEED) { exam.tap(); return; }
  const other = traffic.cars.find((c) => c.id === id);
  if (other) other.crashed = true;
  hazards.strike(id);
  if (exam.free && !trip.scenario.skill) { // the drive goes on from wherever the car ends up
    if (!recovery.hit(impact)) { if (impact > 0.8) sound.crash(0.12 * impact); return; }
    if (!wreck) sound.crash();
    wreck = { kind: 'stop', text: `You hit ${what}`, left: 4 };
    clean = 0;
    return;
  }
  crash = CRASH_TIME;
  sound.crash();
  if (trip.scenario.skill) { wreck = null; hazards.hit(what); }
  exam.collision(what);
};
const model = new CarModel();
const camera = seesAll(new THREE.PerspectiveCamera(60, 1, 0.15, VIEW_DISTANCE));

function enter(level) {
  here = level;
  ({ net, scene, world, traffic, trafficView, hazards, effects, glows, watch } = level);
  scene.add(model.root, model.beam, model.beam.target, camera);
  car.height = net.height;
  car.softness = net.softness ? (x, z) => net.softness(x, z) : null;
  if (level.fits !== CAR.slug) { // parking spaces go by the size of the car
    level.fits = CAR.slug;
    net.fit?.();
    world.fit?.();
  }
  car.setSolids(world.solids);
  car.syncTraffic([]);
}
enter(country);

const sound = new Sound({ recordings, voices: phone ? 2 : 3 });
document.getElementById('credits-recordings').hidden = !Object.keys(recordings).length;
const signals = new TurnSignals((tick) => sound.relay(tick));
const recorder = new Recorder();
const newExam = () => new Exam((event) => {
  if (!practice) event.shot = { ...recorder.shoot({ net, traffic, hazards, trip }, playerNow()), scenario: trip.scenario, vehicle: CAR.slug }; // for the scorecard
  ui.deduction(event);
  countMistakes();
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
const graded = newExam();
const rehearsal = newExam(); // for practice from the scorecard, which never counts
rehearsal.coaching = true;
for (const examiner of [graded, rehearsal]) examiner.onTip = () => sound.nudge();
let exam = graded;
const scenarios = [...buildScenarios(country.net), cityScenario(cityNet), lotScenario(), dmvScenario(), checkScenario()];
const glance = new Glance();
const store = (() => { try { return localStorage; } catch { return null; } })(); // it can be switched off
const story = new Story(store);
const skillLog = new SkillLog(store);
let ready = false;
let garageOpen = false; // once everything that hangs in the car is there
const settings = new Settings(store, applySettings);
const tuner = new Tuner(); // which page the dashboard screen shows
const speaker = new Speaker(undefined, () => applySettings());
const narrator = new Narrator(speaker, (on) => sound.duck(on));
const quick = new QuickDrive(country.net);
const ui = new UI({ net, scenarios, quick, story, settings, onSettings: () => { sound.start(); speaker.findVoice(); }, onTestVoice: testVoice, onStart: startExam, onStory: startStory, onCruise: () => startExam(cruiseScenario(quick.start(settings.values))), onFrenzy: () => startExam({ ...cruiseScenario(quick.start(settings.values)), name: 'Traffic Frenzy', frenzy: true }), skills: SKILLS, skillsGot: skillLog.got, onSkill: startSkill, onTab: applySettings, onGarageClosed: () => { if (paused === 'garage') keepDriving(); }, onAgain: again, onNext: onward, onMenu: menu, onPractice: (entry) => (story.active ? goBack(entry) : startPractice(entry)), practiceName: (entry) => (story.active ? !entry.fixed && 'Go back and fix it' : practicePlan(entry) && 'Practice this'), onCommand: command, glance, view: renderer.domElement });
const pictured = models.filter((m) => m.picture);
const portraits = new Portraits(renderer, (slug, canvas) => ui.pages.picture(slug, canvas));
for (const { slug, picture } of pictured) ui.pages.picture(slug, Object.assign(new Image(), { src: picture, alt: '' }));
ui.pages.credit(models);
let running = false;
let paused = null; // 'part' between two places in Story Mode, 'drive' in the middle of one, 'garage' while another car is chosen
ready = true;
applySettings();
const TAP_SPEED = 5; // mph; slower than this, a parked car's bumper is only bumped
const CRASH_TIME = 1.6; // s of aftermath before the scorecard
let practice = null; // one mistake from the scorecard, driven again
let left = null; // Story Mode: the drive as it was when the student went back to a mistake
let report = null; // the scorecard to come back to: { scenario, show }
let crash = null;
let wreck = null; // Free Cruise says what was hit, and goes on
let advice = null; // hazard warning on show
let trip = null;
const guide = new Guide(); // tips before a maneuver
let hint = null; // the one on show
let clean = 0; // m without a crash in Traffic Frenzy
let limit = 55;
let lightsOn = false; // headlights, and wipers that start by themselves in rain
let highBeams = false;
let wipers = false; // switched on by hand: they sweep, rain or not, lights or not
let parkBrake = false;
let defrost = false;
/** The examiner's safety check, while it goes on; the car cannot move until it is over. */
const checking = () => (running && hazards.check?.active ? hazards.check : null);

function toggleLights() {
  if (!running || crash !== null) return;
  lightsOn = !lightsOn;
  highBeams = false;
  sound.relay(lightsOn);
}

/** High or low, once the headlights are on. */
function toggleBeams() {
  if (!lightsOn) return;
  highBeams = !highBeams;
  sound.relay(highBeams);
}

/** Another time of day, for whatever is on the screen. */
function turnTo(time) {
  setTime(time);
  readySky();
  restShadows(renderer, TIMES[time].night);
}

/** Settings take effect at once, even in the middle of a drive. */
function applySettings() {
  if (!ready) return; // voices can turn up before the rest is there
  const { values, steering } = settings;
  sound.setVolume(values.sounds);
  sound.tune(values.radio);
  speaker.volume = values.speech;
  narrator.setOn(values.voice && !!speaker.voice && !sound.muted);
  car.keySteering = steering.keys;
  ui.touch.wheel.curve = steering.curve;
  if (!running && !paused && ui.inMenu) { // the menu shows the choices
    turnTo(menuTime());
    show(values.vehicle);
    sound.drive(vehicleOf(values.vehicle));
    if (here === country) {
      const { weather } = hazards;
      if (ui.tab === 'drive') new Sky(values.weather).settle(weather);
      else Object.assign(weather, { cloud: 0, wet: 0 });
      Object.assign(weather, { rain: 0, raining: false, flash: 0 }); // nothing moves behind the menu
    }
  }
  if (paused === 'garage') show(values.vehicle);
  ui.drawSettings(speaker);
}

/** Behind the menu it is the time chosen on the page that is open. */
function menuTime() {
  const { time, night } = settings.values;
  const wanted = ui.tab === 'drive' ? time : ui.tab === 'tests' && night ? 'night' : 'noon';
  return TIMES[wanted].night && !glows ? 'noon' : wanted;
}

// ---------------------------------------------------------------- the student's vehicle

/** The sculpted bodies that were not there in time, one after the other, the student's own first; the drawn ones stand in for them. And everybody's portrait. */
async function fetchBodies() {
  for (const slug of [CAR.slug, ...VEHICLES.map((v) => v.slug).filter((other) => other !== CAR.slug)]) {
    try {
      const late = !inUse(slug);
      await useSculpted(slug);
      if (late && slug === CAR.slug && !models.some((m) => m.slug === slug)) redraw();
    } catch (error) {
      console.warn(`the drawn ${slug} stays`, error); // offline, perhaps
    }
    if (!pictured.some((m) => m.slug === slug)) portraits.add(slug);
  }
}

const fetched = new Set();
/** The finer body of a vehicle that has a file in public/models, the first time it is chosen. */
function fetchBody(slug) {
  if (fetched.has(slug) || !models.some((m) => m.slug === slug)) return;
  fetched.add(slug);
  const url = `${import.meta.env.BASE_URL}${vehicleOf(slug).filePath}`;
  loader().then(({ loadBody }) => loadBody(url, slug)).then((body) => {
    useBody(slug, body);
    keepModel(url);
    if (slug === CAR.slug) redraw();
  }).catch((error) => {
    fetched.delete(slug); // offline, perhaps: try again next time
    console.warn(`${vehicleOf(slug).filePath} could not be used; the drawn ${slug} stays`, error);
  });
}

/** Everything that is made to its measure: the physics, the model and what hangs in it. */
function ride(slug) {
  sound.drive(vehicleOf(slug));
  if (CAR.slug === slug) return;
  useVehicle(slug);
  car.fit();
  mirrors.fit();
  sights.fit();
  redraw();
  fetchBody(slug);
}

/** The car's model again, for another vehicle or another body. */
function redraw() {
  mirrors.root.removeFromParent();
  sights.root.removeFromParent();
  model.inside.rear.remove(...rearPanels);
  model.fit();
  model.interior.add(mirrors.root, sights.root);
  model.inside.rear.add(...rearPanels);
}

/** Another vehicle on the same spot, behind the menu. */
function show(slug) {
  if (!garageOpen || CAR.slug === slug) return;
  const { x, z } = car.body.position;
  const { x: dx, z: dz } = car.forward;
  ride(slug);
  enter(here);
  car.reset(x, z, dx, dz);
}

/** Story Mode is always in the school's sedan; a mistake is practiced in the car that made it. */
const vehicleNow = () => (practice ? practice.entry.shot?.vehicle ?? settings.values.vehicle : story.active ? DEFAULT : settings.values.vehicle);

function testVoice() {
  if (!settings.values.voice) return;
  speaker.stop();
  speaker.say('In 500 feet, turn left at the stop sign');
}

function placeCar(pose) {
  car.reset(pose.x, pose.z, pose.dx, pose.dz);
  car.grace = 0;
  recovery.clear();
  signals.cancel();
  glance.reset();
  ui.touch.setGear('D');
  exam.clearApproach();
  recorder.reset();
  narrator.reset();
  chaseYaw = null;
  traffic.clearAround(pose.x, pose.z); // never drop the student onto another car
  car.syncTraffic([...traffic.cars, ...hazards.movers]);
}

function finish() {
  running = false;
  narrator.reset();
  if (practice) { endPractice(); return; }
  if (trip.scenario.skill) { endSkill(); return; }
  if (story.active) finishPart(); else showReport();
  // For whatever chains the tests together
  dispatchEvent(new CustomEvent('examfinished', { detail: { id: trip.scenario.id, passed: !exam.failed, score: exam.score } }));
}

/** The scorecard, kept as it is now so that it can come back after some practice. */
function showReport(chapter) {
  const { scenario, results } = trip;
  const kept = { scenario, results: results?.map((r) => ({ ...r })) };
  report = { scenario, show: () => ui.showScorecard(graded, kept, chapter) };
  report.show();
}

// ---------------------------------------------------------------- practice

/** Drive one deduction from the scorecard again. */
function startPractice(entry) {
  const plan = practicePlan(entry, !!left);
  if (!plan) return;
  practice = new Practice(entry, plan);
  exam = rehearsal;
  setUp(plan.check ? scenarios.find((s) => s.id === 'CHECK') : entry.shot.scenario, plan);
}

function endPractice() {
  practice.judge(exam);
  if (left) { endFix(); return; }
  const { what, todo } = feedback(practice.entry.message);
  const [title, text] = {
    right: ['Got it', 'You did it right this time.'],
    wrong: ['Not yet', todo],
    untried: ['It did not come up', `Try again. ${todo}`],
  }[practice.outcome];
  ui.showPause(exam, { brief: true, practice: true, kind: `Practice: ${what}`, title, text, next: 'Try Again', menu: 'Back to Scorecard' });
}

function backToReport() {
  running = false;
  paused = null;
  practice = null;
  exam = graded;
  report.show();
  ui.restoreCard();
}

// ---------------------------------------------------------------- Story Mode: back to a mistake, to make it right

const mistakesNow = () => (story.active && !practice ? unfixed(graded.log).length : 0);
/** The score can be tapped once something was lost. */
function countMistakes() { ui.countMistakes(mistakesNow()); }

/** The score was tapped: what cost points so far. */
function showMistakes() {
  if (!mistakesNow()) return;
  running = false;
  paused = 'drive';
  narrator.hush();
  ui.showMistakes(exam, { kind: `Chapter ${story.active.chapter + 1}: ${CHAPTERS[story.active.chapter].name}`, next: 'Keep Driving' });
}

/** To shortly before one mistake. The drive waits where it is, also when it was over. */
function goBack(entry) {
  const { x, z } = car.body.position;
  left ??= { trip, hazards, memory: hazards.keep(), over: trip.finished || !!hazards.done, x, z, lightsOn, highBeams, wipers, defrost, parkBrake };
  startPractice(entry);
  ui.say(feedback(entry.message).todo, 5000);
}

/** The second go is over. Done right, it gives the points back. */
function endFix() {
  const { entry, outcome } = practice;
  const { what, todo } = feedback(entry.message);
  practice.fixed = outcome === 'right';
  const back = practice.fixed && graded.makeRight(entry);
  if (practice.fixed && hazards === left.hazards) hazards.mend?.(left.memory, entry);
  const goesOn = !graded.failed && !left.over;
  const on = goesOn ? 'Keep Driving' : 'Back to Report';
  const points = (n) => `${n} point${n === 1 ? '' : 's'}`;
  const [title, text] = {
    right: ['Made right', `${back ? `You get ${points(back)} back.` : 'Your bonus points are back.'} ${goesOn ? 'You go on from where you were.' : graded.score < PASS_SCORE ? `${PASS_SCORE} is needed to drive on.` : ''}`],
    wrong: ['Not yet', todo],
    untried: ['It did not come up', `Try again. ${todo}`],
  }[outcome];
  ui.showPause(graded, { brief: true, practice: !practice.fixed, kind: what, title, text, ...(practice.fixed ? { next: on } : { next: 'Try Again', menu: on }) });
}

/** From a mistake to where the student was: on the road, or at the report. */
function comeBack() {
  const { fixed } = practice;
  running = false;
  paused = practice = null;
  exam = graded;
  ({ trip } = left);
  if (!graded.failed && !left.over) {
    const kept = left;
    left = null;
    setUp(trip.scenario, null, false, kept);
  } else if (fixed) { // the report again, with the new score
    left.hazards.start?.(trip.scenario);
    left.hazards.restore(left.memory);
    finishPart();
  } else {
    report.show();
    ui.restoreCard();
  }
}

// ---------------------------------------------------------------- skills

/** Imagine this: the situation and its tip, before the car can move. */
function startSkill(id) {
  startExam(skillScenario(id));
  simulate(); // once, so that the signs behind the card are right
  running = false;
  paused = 'drive';
  narrator.hush();
  const { name, scene, tip } = skillOf(id);
  ui.showPause(exam, { brief: true, practice: true, kind: `Skill ${SKILLS.findIndex((s) => s.id === id) + 1} of ${SKILLS.length}`, title: name, text: `${scene}\n\n${tip()[cockpit ? 'inside' : 'outside']}`, next: 'Start', settings: true, menu: 'Back to Skills' });
}

function endSkill() {
  paused = 'skill';
  const { skill: id } = trip.scenario;
  const { right, note } = hazards.drills.outcome;
  if (right) { skillLog.add(id); ui.drawSkills(); }
  const number = SKILLS.findIndex((s) => s.id === id);
  const more = right && number < SKILLS.length - 1;
  ui.showPause(exam, { brief: true, practice: true, kind: `Skill ${number + 1} of ${SKILLS.length}: ${skillOf(id).name}`, title: right ? 'Got it' : 'Not yet', text: right ? note : `${note}\n\n${skillOf(id).tip()[cockpit ? 'inside' : 'outside']}`, next: more ? 'Next Skill' : 'Try Again', again: more ? 'Try Again' : null, menu: 'Back to Skills' });
}

// ---------------------------------------------------------------- story mode

const chapterScenario = () => scenarios.find((s) => s.id === story.scenario);
const LEAVE = 'Return to Menu';

function startStory() {
  story.start();
  startExam(chapterScenario());
}

/** The end of one drive in a chapter: the next place, or the examiner's report. */
function finishPart() {
  const { chapter } = story.active;
  const number = `Chapter ${chapter + 1}`;
  const passed = !exam.failed;
  if (passed && story.upcoming) {
    const { name } = scenarios.find((s) => s.id === story.upcoming);
    paused = 'part';
    ui.showPause(exam, { brief: true, kind: `${number}: ${CHAPTERS[chapter].name}`, title: `Next: ${name}`, text: `${trip.scenario.name} is done. Your score comes with you.`, next: 'Continue', menu: LEAVE });
    return;
  }
  const single = !!story.sessionRun;
  story.record(passed, { score: exam.score, violations: unfixed(exam.log).length, fixed: violations(exam.log).filter((e) => e.fixed).length, practice: exam.coach.on });
  const last = chapter === CHAPTERS.length - 1;
  showReport({
    kind: 'Examiner Chapter Report', name: CHAPTERS[chapter].name, title: `${number} ${passed ? 'passed' : 'failed'}`,
    text: [!passed && `Go back and fix ${exam.log.some((e) => e.kind === 'collision' && !e.fixed) ? 'it' : 'deductions'} below to drive on.`, !passed && single && 'This ends your single-sitting run.'].filter(Boolean).join(' '),
    next: last ? story.graduation && 'See your license' : story.cleared && `Continue to Chapter ${chapter + 2}`, again: 'Retry Chapter', menu: LEAVE,
  });
}

function again() {
  if (paused === 'skill') { startSkill(trip.scenario.skill); return; }
  if (!story.active) { startExam(report.scenario); return; }
  story.retry();
  startExam(chapterScenario());
}

/** The card's main button in Story Mode. */
function onward() {
  if (paused === 'drive') { keepDriving(); return; }
  if (practice?.fixed) { comeBack(); return; }
  if (practice) { startPractice(practice.entry); return; }
  if (paused === 'skill') {
    const at = SKILLS.findIndex((s) => s.id === trip.scenario.skill);
    startSkill(SKILLS[hazards.drills.outcome.right && at < SKILLS.length - 1 ? at + 1 : at].id);
    return;
  }
  if (paused === 'part') {
    story.nextPart();
    startExam(chapterScenario(), true);
  } else if (story.graduation) ui.showLicense(story.graduation);
  else {
    story.nextChapter();
    startExam(chapterScenario());
  }
}

/** Stop the clock, with a way to the settings. The card says what leaving would mean. */
function pauseDrive() {
  running = false;
  paused = 'drive';
  narrator.hush();
  const [kind, text] = left ? ['Making it right', 'If you leave, the points stay lost for now.']
    : practice ? ['Practice', 'Leaving takes you back to your scorecard.']
    : story.active ? [`Chapter ${story.active.chapter + 1}: ${CHAPTERS[story.active.chapter].name}`, `If you leave, you start this chapter again next time.${story.sessionRun ? ' Your single-sitting run would end.' : ''}`]
      : [trip.scenario.name, trip.scenario.skill ? skillOf(trip.scenario.skill).tip()[cockpit ? 'inside' : 'outside'] : exam.free ? 'Leaving takes you back to the menu. Your car and the time of day stay as they are.' : 'Leaving ends this test.'];
  ui.showPause(exam, { brief: true, practice: !!practice || exam.free, kind, title: 'Paused', text, next: 'Keep Driving', settings: true, menu: 'Leave' });
}

/** Parked at a stop: another car, or another time of day. Both are remembered, as on the menu. */
function swapVehicle() {
  running = false;
  paused = 'garage';
  narrator.hush();
  ui.openGarage();
}

function turnTime() {
  const time = nextHour(settings.values.time);
  settings.set('time', time);
  turnTo(time);
  ui.darken(isNight());
  if (!isNight()) highBeams = false;
}

function keepDriving() {
  paused = null;
  ui.resume();
  frameView();
  running = true;
}

/** goingOn: a chapter's next part, on the same score. */
function startExam(scenario, goingOn = false) {
  const { night, time } = settings.values;
  if (scenario.free) scenario = { ...scenario, time, night: TIMES[time].night };
  else if (!story.active && ui.inMenu && night && !scenario.level) scenario = { ...scenario, name: `${scenario.name} at Night`, night: true };
  practice = left = null;
  exam = graded;
  exam.free = !!scenario.free;
  exam.coaching = ui.coaching && !scenario.skill;
  setUp(scenario, null, goingOn);
}

/** Put the student at the start of a test, or where a practice plan says. kept: where goBack() left a drive, to go on there. */
function setUp(scenario, plan, goingOn = false, kept = null) {
  sound.start();
  speaker.unlock();
  turnTo(scenario.time ?? (scenario.night ? 'night' : 'noon'));
  ride(vehicleNow());
  if (scenario.park) enter(downtown ??= buildLevel(cityNet, buildDowntown, CityHazards, DowntownEffects));
  else if (scenario.level === 'dmv') enter(dmv ??= buildLevel(new DmvNetwork(), buildDmv, DmvHazards, LotEffects, DmvTraffic));
  else if (scenario.level === 'yard') enter(yard ??= buildLevel(new YardNetwork(), buildYard, YardHazards, YardEffects, YardTraffic));
  else if (scenario.level === 'lot') enter(lot ??= buildLevel(new LotNetwork(), buildLot, LotHazards, LotEffects, LotTraffic));
  else enter(country);
  paused = null;
  if (goingOn) exam.nextPart(); else if (!kept) exam.restart();
  if (kept) hazards.start?.(scenario);
  else trip = scenario.skill ? new YardTrip(hazards, scenario) : scenario.free ? new CruiseTrip(net, scenario) : scenario.level ? new LotTrip(hazards, scenario) : new Trip(net, scenario);
  crash = wreck = advice = null;
  net.lights.reset();
  tuner.reset();
  lightsOn = !!plan && !!scenario.night && practice.kind !== 'dark'; // a practice starts with them on
  highBeams = defrost = wipers = false;
  parkBrake = !!hazards.check; // the DMV's car is handed over parked
  if (kept) ({ lightsOn, highBeams, wipers, defrost, parkBrake } = kept);
  if (plan?.start) Object.assign(trip, plan.start);
  let pose = plan?.start ? net.lanePose(trip.road, trip.s) : kept && !scenario.level ? trip.resetPose(kept.x, kept.z) : trip.startPose;
  if (here === country) traffic.rush = !!scenario.frenzy;
  clean = 0;
  hint = null;
  guide.reset();
  traffic.populate(pose);
  placeCar(pose);
  hazards.endless = !!scenario.free;
  hazards.sky = scenario.free && !scenario.skill ? new Sky(settings.values.weather) : null;
  hazards.dim = isDim();
  hazards.reset(scenario.free && !scenario.skill ? null : { road: trip.road.id, s: trip.s });
  if (plan) {
    if (plan.start) traffic.clearAround(pose.x, pose.z, 100); // the car starts from rest, on a road that may be fast
    if (plan.step !== undefined) {
      parkBrake = false;
      pose = hazards.rehearse(plan.step);
      placeCar(pose);
    }
    practice.stage({ hazards });
  }
  if (kept) {
    if (!scenario.level) traffic.clearAround(pose.x, pose.z, 100);
    pose = hazards.restore(kept.memory);
    if (pose) placeCar(pose);
  }
  car.setGrip(hazards.grip);
  ui.startExam(scenario, exam.score, !!plan, left && practice.entry.points);
  countMistakes();
  orbit.reset();
  chooseView(); // and the signs have moved into place
  running = true;
}

/** The scorecard's or the license's last button. */
function menu() { if (left && practice) comeBack(); else if (practice) backToReport(); else openMenu(); }

function openMenu() {
  running = false;
  paused = left = null;
  narrator.reset();
  story.leave();
  ui.showMenu();
  chooseView();
  applySettings();
}

// ---------------------------------------------------------------- input

const keys = new Set();
const held = (...codes) => (codes.some((c) => keys.has(c)) ? 1 : 0);
const DRIVING_KEYS = new Set(['KeyW', 'KeyA', 'KeyS', 'KeyD', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight']);

addEventListener('keydown', (e) => {
  if (e.ctrlKey || e.metaKey || e.altKey) return;
  if (!running && e.target.matches?.('[type="search"], select')) return; // typing in the menu
  if (DRIVING_KEYS.has(e.code)) {
    keys.add(e.code);
    if (running) e.preventDefault();
    return;
  }
  if (e.repeat) return;
  if (checking() && CHECK_KEYS[e.code]) { command(CHECK_KEYS[e.code]); return; }
  if (e.code === 'Escape' && !running) {
    if (checkupCard.isOpen) checkupCard.end(); else if (ui.inSettings) ui.closeSettings(); else if (ui.inGarage) ui.closeGarage(); else if (paused === 'drive') keepDriving();
    return;
  }
  if (LOOK_KEYS[e.code]) glance.press(LOOK_KEYS[e.code]);
  if (e.code === 'KeyF') settings.set('fps', !settings.values.fps);
  if (e.code === 'KeyM') nextVolume();
  command(COMMAND_KEYS[e.code]);
});

const COMMAND_KEYS = { KeyQ: 'left', KeyE: 'right', KeyH: 'lights', KeyK: 'wipers', KeyN: 'beams', KeyC: 'camera', KeyR: 'reset', Escape: 'menu', KeyG: 'horn', KeyJ: 'hazards', KeyV: 'defrost', KeyP: 'park', KeyB: 'cabin', KeyT: 'radio', KeyL: 'mistakes', Digit1: 'swap', Digit2: 'daytime' }; // the last two only while parked at a stop
const CHECK_KEYS = { KeyX: 'hazards', Digit1: 'hand-left', Digit2: 'hand-right', Digit3: 'hand-stop' }; // only during the safety check
const LOOK_KEYS = { KeyZ: 'left', KeyX: 'right' }; // held, not tapped
const GEAR_SPEED = 0.3; // m/s; the shifter is locked while the car rolls faster

/** One-shot controls, from a key or an on-screen button. */
function command(name) {
  if (!name || !running || crash !== null) return;
  if (name === 'drawer') { ui.toggleDrawer(); return; }
  if (name === 'sound') { ui.keepDrawer(); nextVolume(); return; }
  if (checking() && !['camera', 'menu', 'radio', 'wipers', 'mistakes'].includes(name)) { inspect(name); return; }
  ui.keepDrawer();
  if (name === 'horn') sound.horn();
  if (name === 'radio') tuneTo(nextStation(settings.values.radio));
  if (name === 'hazards') signals.toggleHazard();
  if (name === 'defrost') toggleDefrost();
  if (name === 'wipers') toggleWipers();
  if (name === 'park') togglePark();
  if (name === 'left' || name === 'right') signals.toggle(name);
  if (name === 'lights') toggleLights();
  if (name === 'beams') toggleBeams();
  if (name === 'gear') ui.touch.shift(Math.abs(car.speed) < GEAR_SPEED);
  if (name === 'camera') {
    settings.set('view', nextView(settings.values.view, exam.free));
    chooseView();
    ui.say(`${VIEWS[camView]} view`);
  }
  if (name === 'reset') resetToRoad();
  if (name === 'swap' && trip.parked) swapVehicle();
  if (name === 'daytime' && trip.parked) turnTime();
  if (name === 'menu') pauseDrive();
  if (name === 'mistakes') showMistakes();
}
/** Sound at full, quiet or off, on top of the volume in the settings. */
function nextVolume() {
  ui.drawSound(sound.next());
  applySettings(); // the examiner is silent as well when all is off
}

/** Another station, or none; the dashboard screen shows it for a moment. */
function tuneTo(station) {
  settings.set('radio', station);
  tuner.peek();
}

/** What a point of the window has on the dashboard screen: a tab, a preset, or null. */
const finger = new THREE.Raycaster();
function onDashboard({ clientX, clientY }) {
  if (!cockpit || !running || crash !== null || car.reversing) return null; // the camera's picture covers it
  finger.setFromCamera(new THREE.Vector2((clientX / innerWidth) * 2 - 1, 1 - (clientY / picture.height) * 2), camera);
  const [touched] = finger.intersectObject(model.inside.screen.mesh);
  return touched ? hit(touched.uv.x, 1 - touched.uv.y, tuner.page) : null;
}
const TAP = { time: 500, way: 12 }; // ms and px; a longer or wider touch turns the view instead
const { domElement: view } = renderer;
view.addEventListener('pointerdown', (e) => {
  const target = onDashboard(e);
  if (!target) return;
  const done = (up) => {
    if (up.pointerId !== e.pointerId) return;
    for (const type of ['pointerup', 'pointercancel']) removeEventListener(type, done);
    if (up.type !== 'pointerup' || up.timeStamp - e.timeStamp > TAP.time || Math.hypot(up.clientX - e.clientX, up.clientY - e.clientY) > TAP.way) return;
    if (target.page) tuner.choose(target.page);
    else { tuner.choose('radio'); settings.set('radio', target.station); }
  };
  for (const type of ['pointerup', 'pointercancel']) addEventListener(type, done);
});
view.addEventListener('pointermove', (e) => { if (e.pointerType === 'mouse') view.style.cursor = onDashboard(e) ? 'pointer' : ''; });

function toggleDefrost() { defrost = !defrost; sound.relay(defrost); }
function toggleWipers() { wipers = !wipers; sound.relay(wipers); }
function togglePark() { parkBrake = !parkBrake; sound.relay(!parkBrake); }

/** A control used during the safety check: only what the examiner is asking for does anything. */
function inspect(name) {
  const check = checking();
  if (name === 'gear') ui.touch.shift(false);
  if (name === 'skip') {
    const skipped = check.skip();
    if (skipped) { exam.skipCheck(skipped); endStep(); }
    return;
  }
  const { mistakes } = check;
  if (!check.show(name)) {
    if (check.mistakes > mistakes) sound.chime();
    return;
  }
  if (name === 'left' || name === 'right') signals.toggle(name);
  if (name === 'hazards') signals.toggleHazard();
  if (name === 'lights') toggleLights();
  else if (name === 'horn') sound.horn();
  else if (name === 'defrost') toggleDefrost();
  else if (name === 'park') togglePark();
  else sound.relay(true);
}

/** A step of the check is over: everything back to how it was, ready for the next. */
function endStep() {
  signals.cancel();
  lightsOn = defrost = false;
  if (checking()) return;
  if (hazards.check.clean && !practice) { exam.ready(); ui.praise(exam.earned); sound.nudge(); }
  ui.toggleDrawer(false);
}

addEventListener('keyup', (e) => {
  keys.delete(e.code);
  if (LOOK_KEYS[e.code]) glance.release(LOOK_KEYS[e.code]);
});
document.addEventListener('visibilitychange', () => { if (document.hidden) { narrator.hush(); sound.sleep(); } else sound.wake(); });
for (const type of ['pointerup', 'touchend', 'click', 'keydown']) addEventListener(type, () => sound.start(), { passive: true }); // the first tap or key lets it play; a phone may want another after a call
addEventListener('blur', () => {
  keys.clear();
  for (const side of Object.values(LOOK_KEYS)) glance.release(side);
});

// ---------------------------------------------------------------- simulation

function playerNow() {
  const { x, z } = car.body.position;
  const f = car.forward;
  return { x, z, dx: f.x, dz: f.z, speed: car.speed };
}

const fromEar = new THREE.Vector3();
/** Where another car is from the camera, for the ear: right, up, back. */
const toEar = ({ x, y, z }) => camera.worldToLocal(fromEar.set(x, y + 0.8, z));

/** Back in the right lane, upright and at rest, with the wreck gone; for a moment other cars pass through. Only when the driver asks. */
function resetToRoad() {
  const { x, z } = car.body.position;
  if (exam.free) hazards.clearWreck?.();
  wreck = advice = null;
  placeCar(trip.resetPose(x, z, car.forward));
  car.grace = RECOVERY.grace;
}

function simulate() {
  const input = {
    gas: held('KeyW', 'ArrowUp'),
    brake: held('KeyS', 'ArrowDown'),
    steer: held('KeyD', 'ArrowRight') - held('KeyA', 'ArrowLeft'),
  };
  ui.touch.apply(input, STEP); // the keys win where both are used
  input.easy = !!hazards.easy && !hazards.firm;
  input.park = parkBrake;
  const check = checking();
  if (check) {
    if (input.brake) inspect('brake');
    if (check.update(STEP)) endStep();
    Object.assign(input, { gas: 0, pedal: true, gear: 'D', park: true }); // the brake lights work; nothing else does
  }
  const stuck = parkBrake && input.gas > 0 && !check;
  const { steer } = input;
  const wrecked = crash !== null;
  car.step(wrecked ? { gas: 0, brake: 0.6, steer: 0 } : recovery.stun ? { ...input, gas: 0 } : input);
  const f = car.forward;
  const place = net.locate(car.body.position.x, car.body.position.z, f);
  limit = place?.limit ?? limit; // the last posted limit holds through intersections
  net.lights.update(STEP, net, place, traffic.occupiedBays);
  const { x, z } = car.body.position;
  const player = { x, z, dx: f.x, dz: f.z, speed: car.speed, place, signal: signals.side, look: glance.side, parkBrake };
  recorder.step = hazards.drills?.index ?? null;
  recorder.update(STEP, player);
  hazards.update(STEP, player);
  car.setGrip(hazards.grip);
  traffic.update(STEP, player);
  car.syncTraffic([...traffic.cars, ...hazards.movers]);
  if (wrecked) {
    crash -= STEP;
    const { velocity } = car.body;
    if (crash <= 0 && (Math.hypot(velocity.x, velocity.z) < 0.6 || crash < -3)) finish(); // the scorecard waits until all has come to rest
    return;
  }
  glance.behind(cockpit && car.reversing);
  trip.update(place, player, STEP);
  const pulledIn = !!trip.stop;
  if (pulledIn) limit = LOT_LIMIT;
  const { velocity } = car.body;
  if (!trip.scenario.level) recovery.update(STEP, { speed: Math.hypot(velocity.x, velocity.z), up: car.upright, offRoad: !place && !pulledIn });
  if (wreck && (wreck.left -= STEP) <= 0) wreck = null;
  // Grade before the stalk can auto-cancel, so a completed turn still counts as signaled.
  exam.update(STEP, {
    mph: car.mph,
    speed: car.speed,
    gas: car.throttle,
    brake: car.brake,
    limit,
    signal: signals.side,
    look: glance.side,
    camera: cockpit && car.reversing,
    place,
    pulledIn,
    where: net.region ?? STATE_NAMES[stateAt(x, z)],
    headlights: lightsOn,
    wipers,
    night: isNight() ? { high: highBeams, town: !!net.bay, cars: watch.update(STEP, player, traffic.cars, lightsOn && highBeams) } : null,
    plan: trip.plan(place),
    alarm: advice?.kind === 'stop' || !!advice?.urgent,
    ...hazards.report(),
  });
  advice = check ? null : hazards.advice(place, limit, car.mph);
  if (trip.lost) advice = { kind: 'work', text: 'No road near here. Go back to a lane (R)' };
  else if (car.mud > 0.12 && advice?.kind !== 'stop') advice = { kind: 'work', text: 'Thick mud and brush. Turn back to the road' };
  if (stuck && advice?.kind !== 'stop') advice = { kind: 'work', text: 'Release the parking brake (P)' };
  if (trip.scenario.frenzy) {
    clean += Math.abs(car.speed) * STEP;
    const wary = traffic.wary();
    if (wary && advice?.kind !== 'stop') advice = wary;
  }
  const { skill } = trip.scenario;
  hint = guide.update(STEP, { player, place, cars: traffic.cars, net, hazards, trip, drills: skill ? null : hazards.drills }, { on: settings.values.tips && !skill && !check && (exam.free || exam.coaching), busy: parkBrake || !!exam.coach.tip || advice?.kind === 'stop' || !!advice?.urgent, inside: cockpit });
  signals.update(STEP, Math.atan2(f.z, f.x), steer, input.wheel ? ui.touch.wheel.centered : undefined);
  if (!running || crash !== null) return;
  if (practice ? practice.update(STEP, { exam, trip, hazards, net, place, speed: car.speed }) : trip.finished || hazards.done) finish();
}

// ---------------------------------------------------------------- cameras

let camView = 'chase';
let cockpit = false;
let rehearsing = false; // the view from the seat, behind the loading screen
const orbit = new Orbit();
let chaseYaw = null;
let parkView = 0;

const mirrors = new Mirrors(phone);
const puddles = new Puddles(renderer, phone);
const post = new Post(renderer, phone);
const sights = new SightMarks();
model.interior.add(mirrors.root, sights.root);

// A phone held upright is too narrow to show the mirror at the top of the windshield, so the same
// picture also hangs below the signs.
const mirror = new THREE.Group();
const PANE = [0.4, 0.4 / CENTER_SHAPE];
const pane = ([w, h], options) => {
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ fog: false, transparent: true, depthTest: false, depthWrite: false, ...options }));
  mesh.renderOrder = 10 + mirror.children.length; // over the inside of the car
  mirror.add(mesh);
  return mesh;
};
const FRAME = pane([0.428, PANE[1] + 0.018], { color: '#0e1012' }).geometry.parameters;
pane(PANE, { map: mirrors.all.center.target.texture }).scale.x = -1;
pane(PANE, { map: mirrors.all.center.frame });
camera.add(mirror);

// The reverse camera on the dashboard, and larger at the top of a phone, whose buttons cover part of it
const rear = new RearCamera(phone);
const rearPanels = rear.panels(SCREEN.width, SCREEN.height, 0.008);
model.inside.rear.add(...rearPanels);
const bigRear = new THREE.Group();
{
  const h = 0.4 / (SCREEN.width / SCREEN.height);
  const flat = { transparent: true, depthTest: false, depthWrite: false };
  const edge = new THREE.Mesh(glassPane(0.414, h + 0.014, 0.018), new THREE.MeshBasicMaterial({ color: '#0e1012', fog: false, ...flat }));
  bigRear.add(edge, ...rear.panels(0.4, h, 0.012, flat));
  bigRear.children.forEach((mesh, i) => { mesh.renderOrder = 20 + i; mesh.position.z = 0; });
  bigRear.visible = false;
  camera.add(bigRear);
}
/** Hang it where nothing else is: beside a phone's messages held sideways, under its cards held upright. */
function placeRear() {
  const { left, right, top } = ui.rearSlot();
  const px = picture.height / (2 * Math.tan(THREE.MathUtils.degToRad(camera.fov / 2)) * 0.6); // it hangs 0.6 m from the eye
  const width = right - left;
  bigRear.scale.setScalar(width / (0.414 * px));
  const tall = width * (SCREEN.height / SCREEN.width);
  bigRear.position.set(((left + right - innerWidth) / 2) / px, (picture.height / 2 - top - tall / 2) / px, -0.6);
}
let rearPlaced = 0; // frames until it is placed again: the cards above it change
let upright = false;

const pitch = new HeadSpring();
const roll = new HeadSpring();

/** The camera that was chosen, or the one to stand in for it: behind the menu there is only the chase view. */
function chooseView() {
  camView = rehearsing ? 'cockpit' : ui.inMenu ? 'chase' : viewFor(settings.values.view, !!trip?.scenario.free);
  cockpit = camView === 'cockpit';
  model.setCockpit(cockpit);
  document.body.classList.toggle('cockpit', cockpit);
  document.body.classList.toggle('orbit', camView === 'orbit');
  orbit.letGo();
  chaseYaw = null;
  frameView();
}

// Orbit: a drag on the open view turns it, the mouse wheel and two fingers bring it closer
view.addEventListener('pointerdown', (e) => { if (camView === 'orbit' && running) orbit.press(e.pointerId, e.clientX, e.clientY); });
addEventListener('pointermove', (e) => orbit.drag(e.pointerId, e.clientX, e.clientY, Math.max(innerWidth, picture.height)));
for (const type of ['pointerup', 'pointercancel']) addEventListener(type, (e) => orbit.release(e.pointerId));
view.addEventListener('wheel', (e) => { if (camView === 'orbit' && running) orbit.zoom(Math.exp(Math.min(120, Math.max(-120, e.deltaY)) * 0.0012)); }, { passive: true });

function resize() {
  measure();
  renderer.setSize(innerWidth, picture.height, false);
  frameView();
}

const AIM = 0.05; // the driver looks this far (slope) below level
let still = 60; // degrees: the field of view of this window and camera with the car standing
let rushing = 0; // and how many more there are at speed
const hung = { scale: 1, x: 0, y: 0 }; // the hanging mirror at that field of view

/** Shows as many degrees more as the speed asks for. The hanging mirror stays as large and where it is on the screen. */
function widen() {
  camera.fov = still + rushing;
  camera.updateProjectionMatrix();
  const { degToRad } = THREE.MathUtils;
  const k = Math.tan(degToRad(camera.fov / 2)) / Math.tan(degToRad(still / 2));
  mirror.scale.setScalar(hung.scale * k);
  mirror.position.set(hung.x * k, hung.y * k, -0.6);
}

/** Field of view, and where the hanging mirror goes, for this window and camera. */
function frameView() {
  camera.aspect = innerWidth / picture.height;
  // A phone held upright needs a taller view to keep both lanes in sight.
  const sides = THREE.MathUtils.degToRad(25);
  still = Math.min(82, Math.max(FOV[camView], THREE.MathUtils.radToDeg(2 * Math.atan(Math.tan(sides) / camera.aspect))));
  const half = Math.tan(THREE.MathUtils.degToRad(still / 2));
  // It hangs 0.6 m from the eye.
  const px = picture.height / (2 * half * 0.6);
  const slot = ui.mirrorSlot();
  upright = !!slot.upright;
  const top = half * (1 - (2 * slot.top) / picture.height); // slope at the lower edge of the signs
  const width = Math.min(0.428 * px, slot.upright ? Infinity : innerWidth * 0.34, slot.right - slot.left);
  const scale = width / (0.428 * px);
  const middle = (FRAME.height / 2 + 0.003) * scale;
  Object.assign(hung, { scale, x: ((slot.left + slot.right - innerWidth) / 2) / px, y: top * 0.6 - middle });
  widen();
  ui.placeGlances(width, slot.top + middle * px); // the look buttons
  ui.clearMirror(cockpit && upright ? 2 * middle * px + 4 : 0);
}
addEventListener('resize', resize);
// Some phones report the new size only a moment after they say they were turned.
addEventListener('orientationchange', () => { resize(); requestAnimationFrame(resize); setTimeout(resize, 600); });
resize();

const target = new THREE.Vector3();
const forward = new THREE.Vector3();
const sideways = new THREE.Vector3();
const head = new THREE.Quaternion();
const tilt = new THREE.Euler(0, 0, 0, 'YZX');

let turntable = null; // rad round the car, while one is being chosen beside it

/**
 * The chosen car from all sides, clear of the list on the right of a wide window. At a stop there are walls, pumps and
 * other cars around it: there the view swings to and fro where it is open.
 */
function showroom(dt, stop) {
  const { position } = model.root;
  turntable ??= Math.atan2(forward.z, forward.x) + 0.6;
  turntable += dt * 0.25;
  let angle = turntable;
  if (stop) {
    const aisle = stop.local(position.x, position.z).o < STALL.from;
    const [x, z] = aisle ? [stop.ax, stop.az] : [-stop.ox, -stop.oz];
    angle = Math.atan2(z, x) + Math.sin(turntable * 1.3) * (aisle ? 0.3 : 0.8);
  }
  const covered = ui.garageWidth;
  camera.setViewOffset(innerWidth, picture.height, covered / 2, 0, innerWidth, picture.height);
  const away = 8.5 * Math.max(1, 1.1 / ((innerWidth - covered) / picture.height));
  camera.up.set(0, 1, 0);
  camera.position.set(position.x + Math.cos(angle) * away, position.y + 1.3, position.z + Math.sin(angle) * away);
  camera.lookAt(position.x, position.y + 0.1, position.z);
}

function updateCamera(dt) {
  const wanted = running ? rush(camView, Math.abs(car.mph)) : 0;
  if (Math.abs(wanted - rushing) > 0.02) { rushing += (wanted - rushing) * (1 - Math.exp(-1.5 * dt)); widen(); }
  const { position, quaternion } = model.root;
  forward.set(1, 0, 0).applyQuaternion(quaternion);
  if (ui.garageWidth && !rehearsing) { showroom(dt, paused === 'garage' && trip.stop); return; }
  if (turntable !== null) { turntable = null; camera.clearViewOffset(); }
  if (cockpit || camView === 'hood' || camView === 'bumper') {
    // Turns are followed at once; pitch and roll on a spring, so bumps do not shake the horizon.
    sideways.set(0, 0, 1).applyQuaternion(quaternion);
    tilt.set(roll.follow(Math.asin(-sideways.y), dt), Math.atan2(-forward.z, forward.x), pitch.follow(Math.asin(forward.y), dt));
    head.setFromEuler(tilt);
    if (cockpit) camera.position.copy(EYE);
    else {
      const { x, y, z } = mount(camView, glance.angle);
      camera.position.set(x, y - CAR.rideHeight, z);
    }
    camera.position.applyQuaternion(quaternion).add(position);
    camera.up.set(0, 1, 0).applyQuaternion(head);
    camera.lookAt(target.set(1, 0, 0).applyQuaternion(head).addScaledVector(camera.up, -AIM).multiplyScalar(10).add(camera.position));
    camera.rotateOnWorldAxis(camera.up, glance.angle); // keeps the horizon level
    return;
  }
  // Chase view trails the car's heading slightly so turns read clearly.
  const yaw = Math.atan2(forward.z, forward.x);
  if (chaseYaw === null) chaseYaw = yaw;
  const d = yaw - chaseYaw;
  chaseYaw += Math.atan2(Math.sin(d), Math.cos(d)) * (1 - Math.exp(-5 * dt));
  if (camView === 'orbit') {
    const { x, y, z } = orbit.at(chaseYaw);
    camera.up.set(0, 1, 0);
    camera.position.set(position.x + x, 0, position.z + z);
    camera.position.y = Math.max(position.y + y, net.height(camera.position.x, camera.position.z) + 0.5);
    camera.lookAt(position.x, position.y + 0.35, position.z);
    return;
  }
  const { back, up, ahead, below } = BEHIND[camView];
  const x = Math.cos(chaseYaw);
  const z = Math.sin(chaseYaw);
  camera.up.set(0, 1, 0);
  // Rise for the parking test so the space and both bumpers are in view.
  parkView += ((hazards.parking || hazards.overhead ? 1 : 0) - parkView) * (1 - Math.exp(-3 * dt));
  const cx = position.x - x * back;
  const cz = position.z - z * back;
  camera.position.set(cx, Math.max(position.y + up + parkView * 5.5, net.height(cx, cz) + 1.2), cz);
  // Low aim keeps the car above the HUD; following the pitch keeps hills in view.
  const reach = ahead - parkView * 4;
  camera.lookAt(position.x + x * reach, position.y - below + forward.y * ahead, position.z + z * reach);
  camera.rotateOnWorldAxis(camera.up, glance.angle); // keeps the horizon level
}

// ---------------------------------------------------------------- frame loop

// A phone that cannot keep up does without some of the finest things, and draws fewer pixels if that helps.
const load = { time: 0, frames: 0 };
const sharpness = new Sharpness(renderer.getPixelRatio(), Math.min(1, devicePixelRatio));
function easeLoad(dt) {
  if (!phone || !running || dt > 0.25) return; // a pause is not a slow frame
  load.time += dt;
  load.frames++;
  if (load.time < 3) return;
  const fps = load.frames / load.time;
  const slow = isSlow(fps);
  if (slow && hazards.weather.wet > 0 && puddles.stop()); // what shows in puddles is the first to go
  else if (slow && cockpit && car.reversing && rear.soften()); // the camera's picture first
  else if (slow && isNight() && spare < 3) { puddles.stop(); lowerDetail(++spare); }
  else {
    const ratio = sharpness.look(fps);
    if (ratio !== renderer.getPixelRatio()) renderer.setPixelRatio(ratio);
  }
  Object.assign(load, { time: 0, frames: 0 });
}

/** What night can do without on a slow phone, one step at a time; never the road or the hazards. */
let spare = 0;
function lowerDetail(step) {
  if (step === 1) mirrors.rest = true;
  if (step === 2) { model.plain = true; for (const level of [country, downtown]) if (level) level.world.stars.shown = false; }
}

/** Every lamp in sight, once the scene has moved to this frame. */
function drawGlows() {
  if (!isNight() || !glows) return;
  glows.mist = hazards.weather.rain;
  world.glow(glows, camera.position);
  trafficView.glow(glows, camera.position, (id) => watch.flashes(id));
  effects.glow(glows, camera.position);
  glows.finish(camera.position, spare < 3 ? hazards.weather.wet : 0, model.root.position.y - CAR.rideHeight);
}

/** The next instruction with the distance from where the car is drawn, between two physics steps. */
function instructionNow() {
  const drawn = model.root.position;
  const { x, z } = car.body.position;
  if (checking()) return { move: 'park', text: 'Safety check', feet: null };
  return trip.instructionAt(drawn.x - x, drawn.z - z);
}

const MIRROR_LOOK = 0.12; // rad: further round, the real mirror comes into view

let last = performance.now();
let accumulator = 0;
const velocity = new THREE.Vector3();

function frame(now) {
  ui.countFrame(now);
  if (checkup) { last = now; checkSpeed(); return; }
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
  draw(now, dt);
}

/** One picture, dt s after the last one. */
function draw(now, dt) {
  const alpha = running ? accumulator / STEP : 1;
  const moved = running ? dt : 0;
  const { weather } = hazards;
  model.update(car, signals, alpha, moved, lightsOn, weather, lightsOn && highBeams, !!checking(), wipers);
  trafficView.update(without.has('cars') ? [] : traffic.cars, alpha, moved, weather.cloud > 0.5 || isDim(), model.root.position);
  updateCamera(dt);
  world.update(model.root.position, weather);
  effects.update(alpha, moved, velocity.copy(car.body.velocity), model.root, camera.position);
  drawGlows();
  sound.update({ dt, car, running, inside: cockpit, rain: weather.rain, strip: running && Math.abs(car.speed) > 2 ? onStrip(net, car.body.position.x, car.body.position.z) : 0, crossing: hazards.noise(model.root.position.x, model.root.position.z), night: isNight(), traffic: { cars: traffic.cars, ear: camera.position, toEar } });
  if (hazards.clap) { sound.thunder(hazards.clap); hazards.clap = 0; }
  if (Math.abs(car.speed) > 1) ui.shutDrawer(now);
  const instruction = running ? instructionNow() : null;
  ui.update({ mph: car.mph, limit, tolerance: hazards.tolerance ?? 5, signals, lightsOn, wipers, wiping: model.wiping, wipersNote: model.wiping && !(cockpit && car.reversing), highBeams, parkBrake, defrost, check: checking(), recover: running && crash === null ? recovery.offer : null, stop: running && crash === null && trip.parked ? trip.stop : null, advice: running ? wreck ?? advice : null, tip: running ? exam.coach.tip ?? hint : null, instruction });
  if (running && trip.scenario.frenzy) ui.tally(`${(clean / 1609.34).toFixed(1)} mi without a crash`);
  sights.show(!cockpit || !running || car.reversing && !hint ? [] : trip.scenario.skill ? skillOf(trip.scenario.skill).marks : hint?.marks);

  if (running && crash === null) narrator.update(dt, { instruction: trip.instruction, place: trip.leg ?? hazards.drills?.index, course: !!trip.scenario.level, mph: car.mph, advice, tip: advice?.kind === 'stop' || advice?.urgent ? null : exam.coach.tip ?? hint, check: checking() });

  mirror.visible = cockpit && upright && running && Math.abs(glance.angle) < MIRROR_LOOK;
  const backing = cockpit && running && car.reversing;
  bigRear.visible = backing && ui.touching && Math.abs(glance.angle) < MIRROR_LOOK;
  if (bigRear.visible && !(rearPlaced++ % 15)) placeRear();
  if (!backing) rearPlaced = 0;
  mirrors.backing = backing;
  if (running && !backing) tuner.update(dt);
  handOver();
  if (cockpit) {
    model.inside.update(dt, { car, signals, lightsOn, parkBrake, defrost, instruction, cloud: weather.cloud, high: highBeams, rear: backing, page: tuner.page, station: settings.values.radio, arms: settings.values.arms });
    camera.updateMatrixWorld();
    const far = weather.cloud ? VIEW_DISTANCE : 500; // reach the storm clouds
    if (!without.has('mirrors')) mirrors.update(renderer, scene, camera, model.root, far, [model.root, mirror, bigRear], mirror.visible);
    if (backing && (bigRear.visible || mirrors.seen({ mount: model.inside.rear }, camera))) rear.update(renderer, scene, { car: model.root, steer: car.steerAngle, rain: weather.rain, far, hide: [model.root, mirror, bigRear], beam: model.beam });
  }
  if (ui.pages.showsCars) portraits.update(scene.environment);
  puddles.update(scene, camera, { wet: weather.wet, rain: weather.rain, dt: moved, height: (x, z) => net.height(x, z), hide: [mirror, bigRear, effects.rain?.lines, cockpit ? model.root : null].filter(Boolean) });
  const { blur, bloom } = settings.values;
  const shine = bloom && !without.has('bloom');
  post.before({ blur: blur && running ? blurAt(car.mph) * Math.max(0, Math.cos(glance.angle)) : 0, bloom: shine, inside: cockpit ? [model.root, mirror, bigRear] : null });
  renderer.render(scene, camera);
  post.after();
  puddles.rest();
}

// ---------------------------------------------------------------- the performance check

const without = new Set(); // what it leaves out just now
let checkup = null;
let wrapUp = null; // puts everything back
const checkupCard = new CheckupCard({ onStart: startCheckup, onEnd: () => { if (checkup) endCheckup(); } });

/** From the seat, wherever the drive has been paused; from the menu, on a street in Atlanta, where there is the most to do. */
function startCheckup() {
  if (checkup || running) return;
  const ratio = renderer.getPixelRatio();
  const { x, z } = car.body.position;
  const { x: dx, z: dz } = car.forward;
  const level = here;
  const visiting = !paused;
  if (visiting) {
    enter(country);
    const street = net.lanePose(net.road[DOWNTOWN.road], 60, 1);
    traffic.populate(street);
    car.reset(street.x, street.z, street.dx, street.dz);
  }
  rehearsing = true;
  chooseView();
  mirrors.age = 0; // one in every picture, as in a drive that needs all the power there is
  const sun = scene.getObjectsByProperty('isDirectionalLight', true).find((light) => light.castShadow);
  const { shadowMap } = renderer;
  const leave = (id, name) => ({ id, name, off: () => without.add(id), on: () => without.delete(id) });
  const parts = [
    leave('mirrors', 'Mirrors'),
    ...(isNight() || !sun ? [] : [{ id: 'shadows', name: 'Shadows', off: () => { sun.shadow.intensity = 0; shadowMap.autoUpdate = false; }, on: () => { sun.shadow.intensity = 1; shadowMap.autoUpdate = true; } }]),
    { id: 'sharp', name: 'Sharpness (half the pixels)', off: () => renderer.setPixelRatio(ratio * Math.SQRT1_2), on: () => renderer.setPixelRatio(ratio) },
    leave('cars', 'Other cars'),
    ...(settings.values.bloom ? [leave('bloom', 'Light Bloom')] : []),
  ];
  const gl = renderer.getContext();
  const pixel = new Uint8Array(4);
  checkup = new Checkup(parts, { draw: () => draw(last, 0), sync: () => gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, pixel) });
  wrapUp = () => {
    mirrors.age = null;
    rehearsing = false;
    if (visiting) {
      enter(level);
      if (level === country) traffic.populate({ x, z, dx, dz });
      car.reset(x, z, dx, dz);
    }
    chooseView();
  };
  checkupCard.open(visiting ? 'in Atlanta' : 'where you paused');
}

/** In place of a frame. */
function checkSpeed() {
  checkup.step();
  if (!checkup.done) { checkupCard.show(checkup.progress, checkup.part); return; }
  const { width, height } = renderer.domElement;
  const { results } = checkup;
  endCheckup();
  checkupCard.tell(resultOf(results), `Drawn at ${width} by ${height} pixels.`);
}

function endCheckup() {
  checkup.stop();
  checkup = null;
  wrapUp();
}

// ---------------------------------------------------------------- the first pictures

/**
 * A few pictures from the seat that nobody sees. A graphics chip gets each kind of surface ready the first time it draws it, and
 * would do so for the whole cockpit and what is in the mirrors at the moment the first drive starts.
 */
async function rehearse() {
  rehearsing = true;
  chooseView();
  for (let i = 0; i < 4; i++) await breathe(); // the view ahead, and a mirror in each
  rehearsing = false;
  chooseView();
}

/** Show the menu when the first picture is there, and its cars too if they do not take long. */
async function liftScreen() {
  await rehearse();
  await loading('Turning the key', 0.96);
  for (const since = performance.now(); portraits.taken < 6 && performance.now() - since < 2000;) await loading('Turning the key', 0.96 + (0.04 * portraits.taken) / 6);
  loaded();
  warmUp(renderer, scene, camera, [null, mirrors.all.center.target], () => running); // what else there is along the roads
}

await loading('Checking the mirrors', 0.88);
traffic.populate(new Trip(net, scenarios[0]).startPose);
placeCar(new Trip(net, scenarios[0]).startPose);
garageOpen = true;
show(settings.values.vehicle);
fetchBodies();
fetchBody(CAR.slug);
for (const v of VEHICLES) if (v.isTraffic) fetchBody(v.slug); // others drive it too
ui.showMenu();
chooseView();
await loading('Turning the key', 0.94);
renderer.setAnimationLoop(frame);
liftScreen(); // not awaited: the car bodies are files of their own, which wait for this one to end
setUpInstall({ isDriving: () => running });
setUpSwipes();

if (import.meta.env.DEV) window.sim = { recovery, run(seconds) { for (let t = 0; t < seconds && running; t += STEP) simulate(); }, get effects() { return effects; }, orbit, turnTo, chooseView, get view() { return camView; }, stateAt, vehicleSpec: () => CAR, eye: () => EYE, rear, bigRear, story, model, camera, mirrors, puddles, post, get scene() { return scene; }, car, get exam() { return exam; }, get beams() { return [lightsOn, highBeams]; }, tuner, setDetail: lowerDetail, get practice() { return practice; }, recorder, narrator, speaker, settings, signals, renderer, sound, scenarios, glance, get net() { return net; }, get traffic() { return traffic; }, get hazards() { return hazards; }, get trip() { return trip; } }; // console debugging
