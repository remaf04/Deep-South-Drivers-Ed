// HUD, examiner feedback toasts, the scenario menu and the exam scorecard.
import { PASS_SCORE, PER_SECOND, POINTS, violations } from './rules.js';
import { CHAPTERS, summary } from './story.js';
import { wheelSteer } from './physics.js';
import { CHECKS } from './predrive.js';
import { feedback } from './feedback.js';
import { drawShot } from './picture.js';
import { CLASS_NAMES, titleOf, VEHICLES, vehicleOf } from './garage.js';
import { outlineOf } from './looks.js';
import { stationOf } from './songs.js';
import { nextHour, TIMES } from './daylight.js';
import { centerlines, draw, MAP_BOX, Menu, nameStates, STATE_COLORS } from './menu.js';

const $ = (id) => document.getElementById(id);
const TOAST_MS = 6000;
const TIP_MS = 8000;
const DRAWER_MS = 4000; // the drawer shuts itself this long after the last button, once the car moves
const TIP_KEY = 'rotate-tip-dismissed';
const EXAM_KEY = 'coaching-off';
// Storage can be switched off, in private windows for instance
const remember = (key) => { try { localStorage.setItem(key, '1'); } catch { /* it will show again */ } };
const forget = (key) => { try { localStorage.removeItem(key); } catch { /* nothing was kept */ } };
const remembered = (key) => { try { return localStorage.getItem(key) !== null; } catch { return false; } };
const MAJOR = 8; // points: from here on a deduction is shown in red

export const ICONS = {
  straight: 'M20 36V6M10 16 20 6l10 10',
  left: 'M28 36V20a6 6 0 0 0-6-6H7M16 5 7 14l9 9',
  right: 'M12 36V20a6 6 0 0 1 6-6h15M24 5l9 9-9 9',
  merge: 'M14 36V6M5 15l9-9 9 9M32 36c0-9-6-13-16-16',
  park: 'M12 36V5h10a9 9 0 0 1 0 18H12',
  reverse: 'M20 4v30M10 24l10 10 10-10',
  back: 'M28 36V16a9 9 0 0 0-18 0v10M3 19l7 8 7-8',
};
/** The driver's window with the left arm out of it, for each signal. */
const ARMS = { 'hand-left': ['M34 31H78', 'Arm straight out'], 'hand-right': ['M34 31H58V7', 'Arm bent up'], 'hand-stop': ['M34 31H58V55', 'Arm bent down'] };
/** Why the way back to the road is offered: see recovery.js. */
const RECOVER = { crash: 'That was a crash', flipped: 'The car has flipped', stuck: 'Stuck off the road?' };
const CONTROLS = [
  ['W S', 'gas, brake'], ['A D', 'steer'], ['Q E', 'turn signals'], ['Z X', 'hold to check blind spots'], ['H', 'lights, and wipers in rain'], ['K', 'wipers only'], ['N', 'high beams'], ['G', 'horn'], ['L', 'what cost points, in Story Mode'], ['J', 'hazard lights'], ['V', 'defroster'], ['P', 'parking brake'], ['C', 'camera'], ['R', 'back to lane'], ['T', 'radio'], ['M', 'sound: full, quiet, off'], ['F', 'frame rate'], ['Esc', 'menu'],
];

/** Miles from 1,000 feet up, then every foot down to 0: [number, unit]. */
export function distance(feet) {
  return feet >= 1000 ? [(feet / 5280).toFixed(2), 'mi'] : [String(Math.floor(Math.max(0, feet))), 'ft'];
}

/** A vehicle from the side, all to one scale. */
function silhouette(svg, v) {
  const { top, bed = [], tail, sill, nose, side } = outlineOf(v);
  const at = (points) => `M${points.map(([x, y]) => `${x.toFixed(2)} ${(-y).toFixed(2)}`).join('L')}Z`;
  svg.setAttribute('viewBox', '-3 -2.05 6 2.1');
  svg.innerHTML = `<path d="${at([...top, ...bed, ...tail, ...[...sill].reverse(), ...[...nose].reverse()])}"/>
    <path class="glass" d="${side.panes.map(at).join('')}"/>${[-v.axle, v.axle].map((x) => `<circle cx="${x}" cy="${-v.wheelRadius}" r="${v.wheelRadius + 0.05}"/><circle class="hub" cx="${x}" cy="${-v.wheelRadius}" r="${v.wheelRadius * 0.62}"/>`).join('')}`;
  return svg;
}

// ---------------------------------------------------------------- touch controls

const WHEEL_LOCK = 135; // degrees each way
const WHEEL_RETURN = 0.07; // s, time constant of the self-centering
const HUB = 0.16; // of the wheel's size; angles this close to the center mean nothing

/** Follows a finger round the wheel. Points are relative to the wheel's center, in wheel sizes. */
export class SteeringWheel {
  constructor() { this.release(); this.angle = 0; this.curve = undefined; } // curve: from the settings

  get steer() { return wheelSteer(this.angle / WHEEL_LOCK, this.curve); }

  /** Within 15° of center the blinkers may cancel. */
  get centered() { return wheelSteer(15 / WHEEL_LOCK, this.curve); }

  get locked() { return Math.abs(this.angle) > WHEEL_LOCK - 0.5; }

  release() { this.held = false; this.last = null; }

  /** Turn by however far the finger has gone round since the last point. */
  drag(x, y) {
    this.held = true;
    if (Math.hypot(x, y) < HUB) { this.last = null; return; } // passing over the hub must not spin it
    const at = (Math.atan2(y, x) * 180) / Math.PI;
    if (this.last !== null) {
      const moved = ((at - this.last + 540) % 360) - 180;
      this.angle = Math.min(WHEEL_LOCK, Math.max(-WHEEL_LOCK, this.angle + moved));
    }
    this.last = at;
  }

  step(dt) {
    if (this.held || !this.angle) return;
    this.angle *= Math.exp(-dt / WHEEL_RETURN);
    if (Math.abs(this.angle) < 0.5) this.angle = 0;
  }
}

const LEVER_END = 8; // px at each end of a track that read as exactly 0 and 1 (--end in the CSS)
const LEVER_NUDGE = 0.05; // of the track; a smaller move does not wake a lever that was put to 0

/** Spring-loaded lever: value 0..1 is where on its track the thumb is, 0 at the bottom. */
export class Lever {
  constructor() { this.release(); }

  release() { this.value = this.shift = 0; this.asleep = null; this.moved = false; }

  /** at: height of the thumb on the track, 0..1 or beyond its ends. */
  drag(at) {
    if (this.moved) { this.shift = this.value - at; this.moved = false; }
    if (this.asleep !== null) {
      if (Math.abs(at - this.asleep) < LEVER_NUDGE) return;
      this.asleep = null;
    }
    this.at = at;
    this.value = Math.min(1, Math.max(0, at + this.shift));
  }

  /** The track moved under the thumb: keep the value, and go on from there without a jump. */
  regrip() { this.moved = true; }

  /** Drop to 0 until the thumb moves on or lifts. */
  sleep() { if (this.value) this.asleep = this.at; this.value = 0; }
}

/**
 * The on-screen wheel, throttle, brake and buttons. Every finger owns the control it
 * landed on until it lifts, so no finger can disturb another one's control.
 */
class TouchControls {
  constructor(pad, onCommand, view, glance) {
    this.pad = pad;
    this.glance = glance;
    const part = (name) => pad.querySelector(`[data-control="${name}"]`);
    this.parts = { wheel: part('wheel'), gas: part('gas'), brake: part('brake') };
    this.rim = this.parts.wheel.querySelector('g');
    this.wheel = new SteeringWheel();
    this.lever = new Lever(); // the gas
    this.brakeLever = new Lever();
    this.boxes = {}; // where each control was at the last touch
    this.fingers = new Map(); // pointerId -> 'wheel' | 'gas' | 'brake' | 'look'
    this.shifter = pad.querySelector('[data-command="gear"]');
    this.setGear('D');

    pad.addEventListener('pointerdown', (e) => {
      const target = e.target.closest('[data-control], [data-command]');
      if (!target) return;
      e.preventDefault();
      const { command, control } = target.dataset;
      if (command) { onCommand(command); return; }
      if ([...this.fingers.values()].includes(control)) return; // one finger per control
      this.fingers.set(e.pointerId, control);
      delete this.boxes[control]; // a new touch: where the control was before does not matter
      this.drag(control, e);
      this.draw();
    });
    // Open road and sky: a finger there turns the view. The panels over it let touches through.
    view.addEventListener('pointerdown', (e) => {
      if (e.pointerType === 'mouse' || document.body.classList.contains('orbit') || [...this.fingers.values()].includes('look')) return;
      this.fingers.set(e.pointerId, 'look');
      this.drag('look', e);
    });
    view.addEventListener('touchstart', (e) => e.preventDefault(), { passive: false });
    addEventListener('resize', () => glance.regrip());
    addEventListener('pointermove', (e) => {
      const control = this.fingers.get(e.pointerId);
      if (!control) return;
      // Fast circles need every point in between, or a half turn could read as going back.
      const points = e.getCoalescedEvents?.() ?? [];
      for (const p of points.length ? points : [e]) this.drag(control, p);
      this.draw();
    });
    const lift = (e) => {
      const control = this.fingers.get(e.pointerId);
      if (!control) return;
      this.fingers.delete(e.pointerId);
      if (control === 'wheel') this.wheel.release();
      if (control === 'gas') this.lever.release();
      if (control === 'brake') this.brakeLever.release();
      if (control === 'look') glance.letGo();
      this.draw();
    };
    for (const type of ['pointerup', 'pointercancel']) addEventListener(type, lift);
    for (const type of ['blur', 'pagehide']) addEventListener(type, () => this.release());
    document.addEventListener('visibilitychange', () => this.release());
    for (const type of ['contextmenu', 'touchstart', 'dblclick']) pad.addEventListener(type, (e) => e.preventDefault(), { passive: false });

    // Shown on phones and tablets at once, elsewhere from the first touch until a key is pressed.
    const show = (on) => {
      if (document.body.classList.contains('touch') === on) return;
      document.body.classList.toggle('touch', on);
      dispatchEvent(new Event('resize')); // the layout changed
    };
    show(matchMedia('(pointer: coarse)').matches);
    addEventListener('pointerdown', (e) => { if (e.pointerType === 'touch') show(true); }, true);
    addEventListener('keydown', () => { if (!matchMedia('(pointer: coarse)').matches) show(false); });
    this.draw();
  }

  drag(control, { clientX, clientY }) {
    if (control === 'look') { this.glance.drag(clientX / innerWidth); return; }
    const box = this.parts[control].getBoundingClientRect();
    const was = this.boxes[control];
    if (was && ['left', 'top', 'width', 'height'].some((k) => was[k] !== box[k])) this.regrip(control);
    this.boxes[control] = box;
    if (control === 'wheel') this.wheel.drag((clientX - box.left) / box.width - 0.5, (clientY - box.top) / box.height - 0.5);
    else (control === 'gas' ? this.lever : this.brakeLever).drag((box.bottom - LEVER_END - clientY) / (box.height - 2 * LEVER_END));
  }

  /** The control moved under the finger, as when the phone is turned: carry on from here without a jump. */
  regrip(control) {
    if (control === 'wheel') this.wheel.last = null;
    else (control === 'gas' ? this.lever : this.brakeLever).regrip();
  }

  /** 'D' or 'R': which way the throttle lever drives. */
  setGear(gear) {
    if (gear !== this.gear) this.lever.sleep(); // a thumb still on the gas must move before the car goes the other way
    this.gear = gear;
    this.shifter.dataset.gear = gear;
    this.shifter.setAttribute('aria-label', gear === 'D' ? 'Gear: Drive. Tap for Reverse' : 'Gear: Reverse. Tap for Drive');
    this.draw();
  }

  /** Change over, or shake the button when the car is still rolling. */
  shift(allowed) {
    if (allowed) this.setGear(this.gear === 'D' ? 'R' : 'D');
    else this.shifter.animate?.([0, -4, 4, -3, 0].map((x) => ({ transform: `translateX(${x}px)` })), 220);
  }

  /** Everything let go and centered at once: the drive is over or the page lost focus. */
  release() {
    this.fingers.clear();
    this.wheel.release();
    this.wheel.angle = 0;
    this.lever.release();
    this.brakeLever.release();
    this.glance.letGo();
    this.draw();
  }

  /** Add the touch controls to one step's input. Keys already pressed are left alone. */
  apply(input, dt) {
    if (this.wheel.angle && !this.wheel.held) { this.wheel.step(dt); this.draw(); }
    if (!input.steer && (this.wheel.angle || this.wheel.held)) { input.steer = this.wheel.steer; input.wheel = true; }
    const keyed = input.gas || input.brake;
    if (!input.gas && this.lever.value) { input.gas = this.lever.value; input.lever = true; }
    const braking = this.brakeLever.value > 0;
    if (!input.brake && braking) { input.brake = this.brakeLever.value; input.pedal = true; }
    // The lever goes the way the gear says, and the brake never backs the car up.
    if (!keyed && (this.gear === 'R' || this.lever.value || braking)) input.gear = this.gear;
  }

  draw() {
    const { wheel, gas, brake } = this.parts;
    const down = new Set(this.fingers.values());
    this.rim.setAttribute('transform', `rotate(${this.wheel.angle.toFixed(1)})`);
    gas.style.setProperty('--gas', this.lever.value.toFixed(3));
    brake.style.setProperty('--brake', this.brakeLever.value.toFixed(3));
    brake.setAttribute('aria-valuenow', Math.round(this.brakeLever.value * 100));
    wheel.setAttribute('aria-valuenow', Math.round(this.wheel.angle));
    gas.setAttribute('aria-valuenow', Math.round(this.lever.value * 100));
    wheel.classList.toggle('down', down.has('wheel'));
    wheel.classList.toggle('lock-left', this.wheel.locked && this.wheel.angle < 0);
    wheel.classList.toggle('lock-right', this.wheel.locked && this.wheel.angle > 0);
    gas.classList.toggle('down', down.has('gas'));
    brake.classList.toggle('down', down.has('brake'));
  }
}

export class UI {
  constructor({ net, scenarios, quick, story, settings, onTab, onStart, onStory, onCruise, onFrenzy, skills, skillsGot, onSkill, onGarageClosed, onAgain, onNext, onMenu, onPractice, practiceName, onCommand, onSettings, onTestVoice, glance, view }) {
    Object.assign(this, { onPractice, practiceName, onGarageClosed, settings });
    this.story = story;
    this.el = Object.fromEntries(
      ['mistakes', 'mistakes-name', 'score', 'fill', 'status', 'exam', 'toasts', 'left', 'right', 'mph', 'speed', 'posted', 'nav', 'nav-icon', 'nav-text', 'nav-feet', 'nav-number', 'nav-unit', 'advice', 'wipers', 'coach', 'coach-text', 'coach-keys', 'coach-bar', 'coach-name', 'coaching', 'lights', 'wipe', 'wipers-how', 'touch', 'tip', 'tip-close', 'cluster', 'glances', 'feedback', 'fps', 'check', 'check-title', 'check-count', 'check-ask', 'check-items', 'check-skip', 'stop', 'stop-name', 'stop-about', 'stop-swap', 'stop-car', 'stop-now', 'stop-then', 'rehearsal', 'cruise-go', 'frenzy-go', 'skills',
        'recover', 'recover-why', 'menu', 'map', 'scenarios', 'controls', 'card', 'card-title', 'card-text', 'card-score', 'card-stats', 'card-skills', 'card-log-title', 'card-log', 'card-kind', 'card-total', 'next', 'again', 'to-menu', 'pause-settings', 'settings', 'settings-body', 'said', 'set-voice', 'voice-note', 'test-voice', 'set-sounds', 'set-speech', 'set-fps', 'set-blur', 'set-bloom', 'set-arms', 'set-tips', 'reset-settings', 'close-settings', 'daytime', 'beam', 'radio', 'radio-name', 'volume', 'station', 'garage', 'garage-list', 'open-garage', 'close-garage', 'car-name',
        'story-go', 'story-chapters', 'story-over', 'license', 'license-grade', 'license-facts', 'license-badge', 'license-chapters', 'license-menu'].map((id) => [id, $(id)]));
    this.toasts = new Map(); // kind -> live toast, so repeats update in place
    this.shown = {};
    this.el.next.addEventListener('click', () => onNext());
    this.el.again.addEventListener('click', () => onAgain());
    this.el['license-menu'].addEventListener('click', onMenu);
    this.el['story-go'].addEventListener('click', () => { if (story.finished) this.showLicense(story.license); else onStory(); });
    this.el['story-over'].addEventListener('click', () => {
      if (!this.sure) { this.sure = true; this.drawStory(); return; } // the first tap only asks
      story.startOver();
      onStory();
    });
    this.el['to-menu'].addEventListener('click', onMenu);
    this.el.lights.addEventListener('click', () => { onCommand('lights'); this.el.lights.blur(); }); // keep the keyboard for driving
    this.el.volume.addEventListener('click', () => { onCommand('sound'); this.el.volume.blur(); });
    this.el.radio.addEventListener('click', () => { onCommand('radio'); this.el.radio.blur(); });
    this.touch = new TouchControls(this.el.touch, onCommand, view, glance);
    this.el.glances.addEventListener('pointerdown', (e) => {
      const button = e.target.closest('button');
      if (!button) return;
      e.preventDefault(); // keep the keyboard for driving
      const side = button.dataset.look;
      glance.press(side);
      const done = () => { for (const type of ['pointerup', 'pointercancel', 'blur']) removeEventListener(type, done); glance.release(side); };
      for (const type of ['pointerup', 'pointercancel', 'blur']) addEventListener(type, done);
    });
    this.el.check.addEventListener('click', (e) => {
      const button = e.target.closest('button');
      if (!button) return;
      button.blur(); // keep the keyboard for driving
      onCommand(button.dataset.command);
    });
    this.el.stop.addEventListener('click', (e) => {
      const button = e.target.closest('button');
      if (!button) return;
      button.blur(); // keep the keyboard for driving
      onCommand(button.dataset.command);
    });
    this.el['cruise-go'].addEventListener('click', () => onCruise());
    this.el['frenzy-go'].addEventListener('click', () => onFrenzy());
    this.skillsGot = skillsGot;
    this.buildSkills(skills, onSkill);
    this.el.mistakes.addEventListener('click', () => { this.el.mistakes.blur(); onCommand('mistakes'); });
    this.el.recover.addEventListener('click', () => { onCommand('reset'); this.el.recover.blur(); });
    this.el.wipe.addEventListener('click', () => { onCommand('wipers'); this.el.wipe.blur(); });
    this.drawer = this.el.touch.querySelector('#touch-drawer');
    this.frames = { count: 0, since: 0 };
    this.watchSettings(onSettings, onTestVoice);
    this.el.coaching.checked = !remembered(EXAM_KEY);
    this.el.coaching.addEventListener('change', () => (this.coaching ? forget : remember)(EXAM_KEY));
    this.el['tip-close'].addEventListener('click', () => { this.el.tip.hidden = true; remember(TIP_KEY); });
    this.el.daytime.addEventListener('change', ({ target }) => settings.set('night', target.value === 'night'));
    this.buildMenu(net, scenarios, onStart);
    this.buildGarage();
    this.pages = new Menu({ net, quick, settings, onTab });
  }

  /** The page of the menu that is open. */
  get tab() { return this.pages.tab; }

  get inMenu() { return !this.el.menu.hidden; }

  /** Practice Mode: tips before deductions. */
  get coaching() { return this.el.coaching.checked; }

  get touching() { return document.body.classList.contains('touch'); }

  /**
   * Where the mirror may go, in px: under the signs a touch screen has across the top, between left
   * and right. Held sideways it stays clear of the messages at the side; held upright it goes right of
   * the examiner's cards.
   */
  mirrorSlot() {
    const signs = this.el.cluster.getBoundingClientRect();
    if (!this.touching || signs.top > innerHeight / 4) return { top: 0, left: 0, right: innerWidth };
    const top = signs.bottom + 6;
    if (innerWidth < innerHeight) return { top, left: $('side').getBoundingClientRect().right + 8, right: innerWidth - 10, upright: true };
    const half = Math.max(35, this.el.feedback.getBoundingClientRect().left - innerWidth / 2 - 8);
    return { top, left: innerWidth / 2 - half, right: innerWidth / 2 + half };
  }

  /** Where a phone shows the reverse camera, in px. */
  rearSlot() {
    const signs = this.el.cluster.getBoundingClientRect();
    if (innerWidth < innerHeight) {
      const right = innerWidth - 10;
      return { top: Math.max($('side').getBoundingClientRect().bottom, signs.bottom) + 8, left: right - Math.min(330, innerWidth * 0.64), right };
    }
    const { left, right } = this.mirrorSlot();
    const half = Math.min((right - left) / 2, innerWidth * 0.17, innerHeight * 0.37);
    return { top: signs.top > innerHeight / 4 ? 10 : signs.bottom + 6, left: innerWidth / 2 - half, right: innerWidth / 2 + half };
  }

  /** px of the messages' column that the mirror takes. */
  clearMirror(height) { document.body.style.setProperty('--mirror-room', `${Math.round(height)}px`); }

  /** The mirror's width and the height of its middle, in px; the glance buttons stand on either side. */
  placeGlances(width, middle) {
    this.el.glances.style.setProperty('--mirror', `${Math.round(width)}px`);
    this.el.glances.style.setProperty('--middle', `${Math.round(middle)}px`);
  }

  // -------------------------------------------------------------- settings

  watchSettings(onSettings, onTestVoice) {
    const { el, settings } = this;
    const on = (id, type, act) => el[id].addEventListener(type, act);
    on('pause-settings', 'click', () => this.openSettings('pause-settings', onSettings));
    document.getElementById('go-settings').addEventListener('click', onSettings);
    on('close-settings', 'click', () => this.closeSettings());
    on('test-voice', 'click', onTestVoice);
    on('reset-settings', 'click', () => settings.reset());
    on('set-voice', 'change', () => settings.set('voice', el['set-voice'].checked));
    for (const name of ['fps', 'blur', 'bloom', 'arms', 'tips']) on(`set-${name}`, 'change', () => settings.set(name, el[`set-${name}`].checked));
    for (const name of ['sounds', 'speech']) {
      on(`set-${name}`, 'input', () => settings.set(name, el[`set-${name}`].value / 100));
    }
    on('set-speech', 'change', onTestVoice); // hear the new volume
    on('settings-body', 'change', ({ target }) => { if (target.type === 'radio') settings.set(target.name, target.value); });
  }

  get inSettings() { return !this.el.settings.hidden; }

  openSettings(from, onOpen) {
    this.settingsFrom = from;
    onOpen();
    this.el.settings.querySelector('header').after(this.el['settings-body']);
    this.el.settings.hidden = false;
    this.el.settings.firstElementChild.scrollTop = 0;
    this.el['close-settings'].focus({ preventScroll: true });
  }

  closeSettings() {
    this.el.settings.hidden = true;
    this.el[this.settingsFrom].focus({ preventScroll: true });
  }

  // -------------------------------------------------------------- garage

  buildGarage() {
    const { el, settings } = this;
    for (const [kind, title] of Object.entries(CLASS_NAMES)) {
      const group = document.createElement('fieldset');
      const legend = document.createElement('legend');
      legend.textContent = title;
      group.append(legend);
      for (const v of VEHICLES.filter((o) => o.class === kind)) {
        const label = document.createElement('label');
        const radio = Object.assign(document.createElement('input'), { type: 'radio', name: 'vehicle', value: v.slug });
        const card = document.createElement('span');
        const [name, size, blurb] = [document.createElement('b'), document.createElement('i'), document.createElement('small')];
        name.textContent = titleOf(v);
        size.textContent = `${Math.floor(v.length / 0.3048)} ft ${Math.round((v.length / 0.0254) % 12)} in long`;
        blurb.textContent = v.blurb;
        card.append(silhouette(document.createElementNS('http://www.w3.org/2000/svg', 'svg'), v), name, size, blurb);
        label.append(radio, card);
        group.append(label);
      }
      el['garage-list'].append(group);
    }
    el['garage-list'].addEventListener('change', ({ target }) => settings.set('vehicle', target.value));
    el['open-garage'].addEventListener('click', () => this.openGarage());
    el['close-garage'].addEventListener('click', () => this.closeGarage());
  }

  openGarage() {
    this.touch.release();
    document.body.classList.remove('driving'); // fingers scroll again; resume() puts it back
    this.el.garage.hidden = false;
    const chosen = this.el['garage-list'].querySelector(':checked');
    chosen.focus({ preventScroll: true });
    chosen.closest('label').scrollIntoView({ block: 'center' });
  }

  get inGarage() { return !this.el.garage.hidden; }

  /** px that the list covers beside the car, in a window wide enough for both; otherwise 0. */
  get garageWidth() { return this.inGarage && innerWidth >= 900 ? this.el.garage.firstElementChild.getBoundingClientRect().width + 16 : 0; }

  closeGarage() {
    this.el.garage.hidden = true;
    if (this.inMenu) this.el['open-garage'].focus({ preventScroll: true }); else this.onGarageClosed();
  }

  /** Show what is set. voice: { available, missing }. */
  drawSettings({ missing }) {
    const { el, settings: { values } } = this;
    el['set-voice'].checked = values.voice && !missing;
    el['set-voice'].disabled = missing;
    el['test-voice'].disabled = el['set-speech'].disabled = missing || !values.voice;
    el['voice-note'].textContent = missing ? 'This device has no English voice. Every direction is also on the screen.' : 'Reads directions, warnings and coaching tips aloud.';
    for (const name of ['sounds', 'speech']) {
      el[`set-${name}`].value = Math.round(values[name] * 100);
      el[`set-${name}`].nextElementSibling.textContent = `${Math.round(values[name] * 100)}%`;
    }
    for (const radio of el['settings-body'].querySelectorAll('[type="radio"]')) radio.checked = values[radio.name] === radio.value;
    for (const radio of el.daytime.querySelectorAll('input')) radio.checked = values.night === (radio.value === 'night');
    for (const radio of el['garage-list'].querySelectorAll('input')) radio.checked = values.vehicle === radio.value;
    el['car-name'].textContent = el['stop-car'].textContent = titleOf(vehicleOf(values.vehicle));
    el['stop-now'].textContent = `It is ${TIMES[values.time].name.toLowerCase()}`;
    el['stop-then'].textContent = `Turn to ${TIMES[nextHour(values.time)].name.toLowerCase()}`;
    silhouette(el['open-garage'].querySelector('svg'), vehicleOf(values.vehicle));
    const station = stationOf(values.radio);
    el['radio-name'].textContent = el.station.textContent = station?.name ?? 'Radio off';
    for (const button of [el.radio, el.touch.querySelector('[data-command="radio"]')]) {
      button.setAttribute('aria-pressed', !!station);
      button.setAttribute('aria-label', `Radio: ${station?.name ?? 'off'}. Next station${button === el.radio ? ' (T)' : ''}`);
    }
    el.scenarios.classList.toggle('night', values.night);
    this.pages.update();
    for (const name of ['fps', 'blur', 'bloom', 'arms', 'tips']) el[`set-${name}`].checked = values[name];
    el.fps.hidden = !values.fps;
    if (document.body.classList.toggle('large', values.text === 'large') !== this.large) {
      this.large = values.text === 'large';
      dispatchEvent(new Event('resize')); // the layout changed
    }
  }

  /** Sound at 'full', 'quiet' or 'off': the waves of the loudspeaker say which. */
  drawSound({ name }) {
    for (const button of [this.el.volume, this.el.touch.querySelector('[data-command="sound"]')]) {
      button.dataset.sound = name;
      button.setAttribute('aria-label', `Sound: ${name}${button === this.el.volume ? ' (M)' : ''}`);
    }
    this.say(`Sound: ${name}`);
  }

  /** Average over half a second. */
  countFrame(now) {
    const f = this.frames;
    f.count++;
    if (now - f.since < 500) return;
    if (!this.el.fps.hidden) this.el.fps.textContent = `${Math.round((f.count * 1000) / (now - f.since))} FPS`;
    this.frames = { count: 0, since: now };
  }

  /** Suggest turning the phone; the stylesheet shows it only on a phone held upright. */
  showTip() {
    clearTimeout(this.tipTimer);
    this.el.tip.hidden = remembered(TIP_KEY);
    this.tipTimer = setTimeout(() => { this.el.tip.hidden = true; }, TIP_MS);
  }

  // -------------------------------------------------------------- menu

  /** The situations of the Skills page, each a button. */
  buildSkills(skills, onSkill) {
    this.el.skills.append(...skills.map(({ id, name, blurb }, i) => {
      const button = document.createElement('button');
      button.type = 'button';
      button.dataset.skill = id;
      for (const [tag, text] of [['i', i + 1], ['b', name], ['small', blurb], ['span', '']]) button.append(Object.assign(document.createElement(tag), { textContent: text }));
      button.addEventListener('click', () => onSkill(id));
      const li = document.createElement('li');
      li.append(button);
      return li;
    }));
    this.drawSkills();
  }

  /** A mark on those that have been done right. */
  drawSkills() {
    for (const button of this.el.skills.querySelectorAll('button')) {
      const got = this.skillsGot.has(button.dataset.skill);
      button.classList.toggle('got', got);
      button.lastElementChild.textContent = got ? 'Done' : '';
    }
  }

  buildMenu(net, scenarios, onStart) {
    const { map, scenarios: list, controls } = this.el;
    map.setAttribute('viewBox', MAP_BOX);
    const drawn = centerlines(net).map(({ state, d }) => ({ state, node: draw(map, 'path', { d, stroke: STATE_COLORS[state] }) }));
    nameStates(map);
    const highlight = (id) => {
      for (const { state, node } of drawn) node.classList.toggle('dim', id !== 'ALL' && id !== state);
    };

    for (const scenario of scenarios) {
      const button = document.createElement('button');
      if (scenario.level) button.className = 'daytime';
      for (const [tag, text] of [['b', scenario.name], ['span', scenario.miles ? `${scenario.miles.toFixed(1)} mi` : 'Drill'], ['small', scenario.blurb]]) {
        const node = document.createElement(tag);
        node.textContent = text;
        button.append(node);
      }
      button.addEventListener('click', () => onStart(scenario));
      button.addEventListener('pointerenter', () => highlight(scenario.state ?? scenario.id));
      button.addEventListener('focus', () => highlight(scenario.state ?? scenario.id));
      button.addEventListener('pointerleave', () => highlight('ALL'));
      const li = document.createElement('li');
      li.append(button);
      list.append(li);
    }
    for (const [keys, label] of CONTROLS) {
      const span = document.createElement('span');
      for (const key of keys.split(' ')) {
        const kbd = document.createElement('kbd');
        kbd.textContent = key;
        span.append(kbd, ' ');
      }
      span.append(label);
      controls.append(span, ' ');
    }
  }

  showMenu() {
    this.touch.release();
    document.body.classList.remove('driving', 'checking', 'practice', 'cruise');
    this.el.check.hidden = true;
    this.drawStop(null);
    this.el.card.hidden = this.el.license.hidden = true;
    this.el.menu.hidden = false;
    this.el.nav.style.display = 'none';
    this.sure = false;
    this.drawStory();
    this.pages.open(this.tab); // the settings may have been taken to the pause card
    this.pages.reveal();
    $({ drive: 'cruise-go', story: 'story-go' }[this.tab] ?? `go-${this.tab}`).focus({ preventScroll: true });
  }

  /** Story Mode's place at the top of the menu: where it stands and the best score of each chapter. */
  drawStory() {
    const { el, story } = this;
    const { next, best, finished, license } = story;
    const [title, note] = el['story-go'].children;
    if (finished) {
      const { average, letter } = summary(license);
      title.textContent = 'Story Mode: view your license';
      note.textContent = `Graduated with ${letter}, ${average}${license.sitting ? ', in one sitting' : ''}`;
    } else {
      title.textContent = next ? `Continue Story: Chapter ${next + 1}` : 'Story Mode (6-Chapter Progression)';
      note.textContent = next ? `${CHAPTERS[next].name}. ${next} of ${CHAPTERS.length} chapters passed` : 'From student to licensed driver, starting in the parking lot';
    }
    rows(el['story-chapters'], CHAPTERS.map((c, i) => [['b', i + 1], ['span', c.name], ['i', best[i] ? `Best ${best[i].score}` : '–']]), 'li');
    [...el['story-chapters'].children].forEach((li, i) => { li.className = i < next ? 'passed' : i === next ? 'now' : ''; });
    el['story-over'].hidden = !next;
    el['story-over'].textContent = this.sure ? 'Yes, back to Chapter 1 (best scores stay)' : 'Start over';
  }

  /** The end of the story, or a look back at it from the menu. */
  showLicense(license) {
    const { el } = this;
    const { average, letter, violations: total, fixed, mode, sitting } = summary(license);
    el['license-grade'].children[0].textContent = letter;
    el['license-grade'].children[1].textContent = `${average} average`;
    rows(el['license-facts'], [['Status', 'Licensed'], ['Total violations', fixed ? `${total}, and ${fixed} made right` : total], ['Driven in', mode]].map(([k, v]) => [['dt', k], ['dd', v]]), 'div');
    el['license-badge'].hidden = !sitting;
    rows(el['license-chapters'], CHAPTERS.map((c, i) => {
      const { score, violations: n } = license.records[i];
      return [['b', i + 1], ['span', c.name], ['small', n === 1 ? '1 violation' : n ? `${n} violations` : 'No violations'], ['i', score]];
    }), 'li');
    el.card.hidden = el.menu.hidden = true;
    el.license.hidden = false;
    el.license.scrollTop = 0;
    el['license-menu'].focus({ preventScroll: true });
  }

  /** score: what the student has left, when a chapter goes on in another place. */
  /** worth: the points to win back at a mistake in Story Mode. */
  startExam(scenario, score = 100, practice = false, worth = 0) {
    document.body.classList.toggle('practice', practice || !!scenario.free); // no score on show
    document.body.classList.toggle('cruise', !!scenario.free);
    const [title, note] = worth ? ['MAKE IT RIGHT', `For ${worth} pt${worth === 1 ? '' : 's'}`] : scenario.skill ? ['SKILLS PRACTICE', scenario.name] : scenario.frenzy ? ['TRAFFIC FRENZY', 'No crash yet'] : scenario.free ? ['FREE CRUISE', 'No score, just drive'] : ['PRACTICE', 'Does not count'];
    this.el.rehearsal.children[0].textContent = title;
    this.el.rehearsal.children[1].textContent = note;
    this.darken(!!scenario.night);
    this.practice = practice;
    this.el['check-skip'].textContent = `Skip this step${practice ? '' : ' (-2 pts)'}`;
    document.body.classList.add('driving');
    this.showTip();
    this.el.card.hidden = this.el.menu.hidden = true;
    this.el.nav.style.display = '';
    document.activeElement?.blur();
    this.el.toasts.replaceChildren();
    this.toasts.clear();
    this.major = false;
    this.setScore(score, false);
    this.countMistakes(0);
    this.toggleDrawer(scenario.level === 'dmv');
    delete this.shown.check;
    delete this.shown.tally;
  }

  /** Story Mode: how many mistakes still cost points. From one on, the score opens them. */
  countMistakes(n) {
    this.el.mistakes.hidden = !n;
    this.el['mistakes-name'].textContent = `See what cost points: ${n} mistake${n === 1 ? '' : 's'} (L)`;
    this.el.exam.classList.toggle('open', !!n);
  }

  /** Under the title of a drive without a score: how it is going. */
  tally(text) { this.set('tally', text, (v) => { this.el.rehearsal.children[1].textContent = v; }); }

  /** A word that goes by itself: which camera it is now. */
  say(text, time = 1600) {
    const { said } = this.el;
    said.textContent = text;
    said.hidden = false;
    clearTimeout(this.saying);
    this.saying = setTimeout(() => { said.hidden = true; }, time);
  }

  /** Night has a few buttons of its own. */
  darken(on) {
    if (document.body.classList.toggle('night', on) !== this.dark) dispatchEvent(new Event('resize')); // the layout changed
    this.dark = on;
  }

  /** Parked at a stop, or null: what can be done there. */
  drawStop(stop) {
    const { el } = this;
    this.set('stop', stop?.id ?? '', () => {
      el.stop.hidden = !stop;
      document.body.classList.toggle('parked', !!stop);
      if (!stop) return;
      el['stop-name'].textContent = stop.name;
      el['stop-about'].textContent = stop.about;
    });
  }

  // -------------------------------------------------------------- safety check

  toggleDrawer(open = !this.drawer.classList.contains('open')) {
    this.drawer.classList.toggle('open', open);
    this.drawer.firstElementChild.setAttribute('aria-expanded', open);
    this.keepDrawer();
  }

  keepDrawer() { this.drawerUsed = performance.now(); }

  /** Out of the way again while driving. */
  shutDrawer(now) { if (this.drawer.classList.contains('open') && now - this.drawerUsed > DRAWER_MS) this.toggleDrawer(false); }

  /** The examiner's checklist, or null when there is none. */
  drawCheck(check) {
    const { el } = this;
    this.set('check', check ? `${check.index}|${[...check.shown].length}|${check.wrong}|${check.mistakes}` : '', () => {
      el.check.hidden = !check;
      document.body.classList.toggle('checking', !!check);
      const wanted = check && !check.complete ? check.step.items.filter((i) => !check.shown.has(i.id)).map((i) => i.id) : [];
      for (const button of this.drawer.querySelectorAll('.more')) {
        const { command } = button.dataset;
        button.classList.toggle('wanted', wanted.includes(command) || (command === 'cabin' && check?.step.id === 'cabin' && wanted.length > 0));
      }
      if (!check) return;
      const { step, asked } = check;
      el['check-title'].textContent = step.name;
      el['check-count'].textContent = `Step ${check.index + 1} of ${CHECKS.length}`;
      el['check-ask'].replaceChildren(`${check.wrong ? 'Not that one. ' : ''}${step.ask}${asked ? ' a ' : '.'}`, ...(asked ? [Object.assign(document.createElement('b'), { textContent: asked.name.toLowerCase() })] : []));
      const arms = step.id === 'hands';
      el['check-items'].className = arms ? 'arms' : '';
      el['check-items'].replaceChildren(...step.items.map((item, i) => {
        const button = Object.assign(document.createElement('button'), { type: 'button', tabIndex: -1 });
        button.dataset.command = item.id;
        const kbd = Object.assign(document.createElement('kbd'), { textContent: arms ? i + 1 : item.key });
        if (arms) {
          const [arm, label] = ARMS[item.id];
          button.setAttribute('aria-label', label);
          button.classList.toggle('wrong', check.wrong === item.id);
          button.innerHTML = `<svg viewBox="0 0 88 62" aria-hidden="true"><path d="M2 60V24L14 5h22v55z" fill="#8c1f24"/><path d="M8 27 17 10h14v17z" fill="#cfe0e6"/><path d="${arm}" fill="none" stroke="#14181a" stroke-width="10" stroke-linecap="round" stroke-linejoin="round"/><path d="${arm}" fill="none" stroke="#e2a77c" stroke-width="7" stroke-linecap="round" stroke-linejoin="round"/></svg>`;
          button.append(kbd);
        } else {
          button.append(kbd, item.name);
          button.classList.toggle('shown', check.shown.has(item.id));
        }
        return button;
      }));
      el['check-skip'].hidden = check.complete;
    });
  }

  /** A green message: the readiness bonus. */
  praise(points) {
    const li = document.createElement('li');
    li.className = 'good';
    li.append(Object.assign(document.createElement('b'), { textContent: `+${points} pts: ` }), 'Ready to drive. The bonus covers your first mistakes.');
    this.el.toasts.prepend(li);
    setTimeout(() => { li.classList.add('out'); setTimeout(() => li.remove(), 500); }, TOAST_MS);
  }

  // -------------------------------------------------------------- HUD

  /** Only touch the DOM when a value changes. */
  set(key, value, apply) {
    if (this.shown[key] === value) return;
    this.shown[key] = value;
    apply(value);
  }

  update({ mph, limit, tolerance = 5, signals, instruction, advice, tip, lightsOn, wipers = false, wiping = false, wipersNote = wiping, highBeams = false, parkBrake = false, defrost = false, check = null, recover = null, stop = null }) {
    const { el } = this;
    this.drawCheck(check);
    this.drawStop(stop);
    this.set('recover', recover, (v) => { el.recover.classList.toggle('shown', !!v); el.recover.tabIndex = v ? 0 : -1; el.recover.setAttribute('aria-hidden', !v); if (v) el['recover-why'].textContent = RECOVER[v]; });
    for (const [name, on] of [['park', parkBrake], ['defrost', defrost], ['wipers', wipers], ['hazards', signals.hazard]]) {
      this.set(`on-${name}`, on, (v) => this.drawer.querySelector(`[data-command="${name}"]`).setAttribute('aria-pressed', v));
    }
    this.set('mph', mph < 0.5 ? 0 : Math.max(1, Math.round(mph)), (v) => { el.mph.textContent = v; });
    this.set('limit', limit, (v) => { el.posted.textContent = v; });
    this.set('over', mph > limit + tolerance, (v) => el.speed.classList.toggle('over', v));
    for (const side of ['left', 'right']) {
      this.set(side, signals.glows(side), (v) => {
        el[side].classList.toggle('lit', v);
        el.touch.querySelector(`[data-command="${side}"]`).classList.toggle('lit', v);
      });
    }
    this.set('lights', lightsOn, (v) => {
      el.lights.setAttribute('aria-pressed', v);
      el.touch.querySelector('[data-command="lights"]').setAttribute('aria-pressed', v);
    });
    this.set('wiping', wiping, (v) => el.wipe.classList.toggle('wiping', v));
    this.set('wipe', wipers, (v) => { el.wipe.setAttribute('aria-pressed', v); el['wipers-how'].textContent = v ? 'On' : 'Auto'; });
    this.set('wipers', wipersNote, (v) => { el.wipers.hidden = !v; }); // the reverse camera's picture needs the room
    this.set('beams', lightsOn && highBeams, (v) => {
      el.beam.classList.toggle('lit', v);
      el.touch.querySelector('[data-command="beams"]').setAttribute('aria-pressed', v);
    });
    const urgent = advice?.kind === 'stop' || advice?.urgent;
    if (urgent) tip = null; // it waits, and so does its countdown
    if (tip) advice = null; // one message at a time
    this.set('coach', tip?.text ?? '', (v) => { el['coach-text'].textContent = v; el.coach.hidden = !v; });
    this.set('coach-keys', tip?.keys.join(' ') ?? '', (v) => {
      el['coach-keys'].replaceChildren(...v.split(' ').filter(Boolean).map((key) => Object.assign(document.createElement('kbd'), { textContent: key })));
    });
    this.set('coach-tone', tip?.tone ?? '', (v) => { el.coach.className = v; el['coach-name'].textContent = v === 'aim' ? 'Tip:' : 'Coach:'; });
    if (tip) el['coach-bar'].style.transform = `scaleX(${Math.max(0, tip.left / tip.seconds).toFixed(3)})`;
    this.set('advice', this.touching ? (advice?.text ?? '').replace(/ \([A-Z]\)/, '') : advice?.text ?? '', (v) => { el.advice.textContent = v; el.advice.hidden = !v; });
    this.set('advice-kind', advice?.kind ?? '', (v) => { el.advice.className = v; });
    if (!instruction) return;
    this.set('move', instruction.move, (v) => {
      el['nav-icon'].firstElementChild.setAttribute('d', ICONS[v] ?? ICONS.back);
      el.nav.classList.toggle('warn', v === 'back');
    });
    this.set('nav', instruction.text, (v) => { el['nav-text'].textContent = v; });
    const [number, unit] = instruction.feet === null ? ['', ''] : distance(instruction.feet);
    this.set('feet', number, (v) => { el['nav-number'].textContent = v; el['nav-feet'].hidden = !v; });
    this.set('unit', unit, (v) => { el['nav-unit'].textContent = v; });
  }

  setScore(score, failed) {
    this.el.score.textContent = score;
    this.el.fill.style.width = `${score}%`;
    this.el.exam.classList.toggle('failed', failed);
    this.el.status.textContent = failed ? 'Failed.'
      : this.major ? `Major violation. ${PASS_SCORE} needed.` : `Passing. ${PASS_SCORE} needed.`;
  }

  deduction({ kind, points, message, soaked = 0, score, failed }) {
    const major = points >= MAJOR;
    if (major) this.major = true;
    if (!this.practice) this.setScore(score, failed);
    let toast = this.toasts.get(kind);
    if (!toast || !PER_SECOND.includes(kind)) { // continuous speeding adds up in one toast
      const li = document.createElement('li');
      li.classList.toggle('major', major);
      li.append(document.createElement('b'), document.createTextNode(''));
      this.el.toasts.prepend(li);
      toast = { li, total: 0 };
      this.toasts.set(kind, toast);
      while (this.el.toasts.children.length > 5) this.el.toasts.lastChild.remove();
    }
    toast.total += points;
    toast.li.firstChild.textContent = this.practice ? `Costs ${toast.total} in a test: ` : `-${toast.total} pts: `;
    toast.li.lastChild.textContent = soaked ? `${message}. Your bonus covers ${soaked === points ? 'it' : soaked}.` : message;
    clearTimeout(toast.timer);
    const { li } = toast;
    toast.timer = setTimeout(() => {
      li.classList.add('out');
      if (this.toasts.get(kind)?.li === li) this.toasts.delete(kind);
      setTimeout(() => li.remove(), 500);
    }, TOAST_MS);
  }

  /** The examiner's sheet: result, trip figures, each skill tested, every deduction. */
  /** chapter: what Story Mode puts on it: { kind, title, text, next, again, menu }. */
  showScorecard(exam, trip, chapter = null) {
    const { el } = this;
    const log = exam.log.filter((e) => !e.fixed);
    this.openCard({ kind: 'Exam scorecard', again: 'Retake this test', menu: 'Choose another test', ...chapter });
    const passed = !exam.failed;
    const crashed = log.some((e) => e.kind === 'collision');
    el.card.classList.toggle('failed', !passed);
    el['card-title'].textContent = chapter?.title ?? (passed ? 'Passed' : 'Failed');
    el['card-text'].textContent = `${chapter?.name ?? trip.scenario.name}, ${exam.coach.on ? 'Practice Mode' : 'Exam Mode'}. ${passed ? (exam.log.length ? `You finished ${trip.scenario.finished ?? 'the route'}.` : 'A perfect drive.')
      : crashed ? 'A collision ends the exam at once.' : `The score fell below ${PASS_SCORE}.`}${chapter?.text ? ` ${chapter.text}` : ''}`;
    el['card-score'].textContent = exam.score;

    rows(el['card-stats'], [
      ['Time', clock(exam.time)],
      ['Distance', `${(exam.distance / 1609.34).toFixed(1)} mi`],
      ['Average', `${Math.round(exam.time ? (exam.distance / exam.time) * 2.236936 : 0)} mph`],
      ['Top speed', `${Math.round(exam.topSpeed)} mph`],
    ].map(([k, v]) => [['dt', k], ['dd', v]]), 'div');

    const lost = (kind) => log.filter((e) => e.kind === kind).reduce((sum, e) => sum + e.points, 0);
    const times = (n) => (n === 1 ? 'once' : `${n} times`);
    const { yields, stops, lights, turns, lanes, trucks, deer, storms, flaggers, walkers, redTurns, schools, vans, parking, looks, fourWays, trains, arrows, curves, dims } = exam.tally;
    const { followed, missed } = exam.coach;
    const tips = followed + missed;
    const count = (kind) => log.filter((e) => e.kind === kind).length;
    const over = log.filter((e) => e.kind === 'speeding').length; // one entry per second
    const of = ({ done, right }, what) => (done ? `${right} of ${done} ${what}` : 'Not tested on this drive');
    const signals = { done: turns.done + lanes.done, right: turns.right + lanes.right };
    const tipRow = ['Coach tips', exam.coach.on ? tips ? `Followed ${followed} of ${tips} coach tip${tips === 1 ? '' : 's'}` : 'None needed' : 'Off in Exam Mode', 0];
    const share = Math.round((100 * exam.night.high) / Math.max(1, exam.night.metres));
    const beams = trip.scenario.park ? (lost('beams') ? 'High beams on lit streets' : 'Low beams in town') : `${dims.done ? `Dimmed for ${dims.right} of ${dims.done} car${dims.done === 1 ? '' : 's'}` : 'No cars to dim for'}, high beams ${share}% of the way`;
    const crashRow = ['Collisions', lost('collision') ? log.find((e) => e.kind === 'collision').message.replace('Collision with', 'Hit') : 'No contact', lost('collision')];
    const drills = trip.results?.map(({ name, note, state }, i) => [`${i + 1}. ${name}`, note, state ?? '–']) ?? [];
    const bonusRow = ['Readiness bonus', exam.earned ? `+${exam.earned} for a clean safety check, ${exam.earned - exam.bonus} used` : 'Only for a safety check without skips or mistakes', 0];
    rows(el['card-skills'], (trip.scenario.only ? [...drills, bonusRow] : trip.scenario.level === 'dmv' ? [
      ...drills,
      bonusRow,
      ['Safety check', count('check') ? `Skipped ${count('check')} step${count('check') === 1 ? '' : 's'}` : 'No steps skipped', lost('check')],
      ['Full stops', of(stops, 'full stops'), lost('stop')],
      ['Turn signals', of(turns, 'signaled early'), lost('signal')],
      ['Looking back', of(looks, 'looks while backing up'), lost('look')],
      ['Yielding', yields.done ? of(yields, 'yields made') : 'No one in the way', lost('yield') + lost('turn')],
      ['Speed limit', over ? `Over the limit for ${over} s` : 'Kept to 25 mph', lost('speeding')],
      ['Lane position', lost('lane') ? `Left the lane ${times(count('lane'))}` : 'Stayed in lane', lost('lane')],
      ['Curbs', count('curb') ? `Touched ${times(count('curb'))}` : 'No contact', lost('curb')],
      ['Maneuvers', lost('line') + lost('legs') + lost('pullover') + lost('bumper') ? 'Some were not done cleanly' : 'No faults', lost('line') + lost('legs') + lost('pullover') + lost('bumper')],
      tipRow, crashRow,
    ] : trip.results ? [
      // The drills say Done or Missed; the points are counted once, by skill.
      ...drills,
      ['Full stops', of(stops, 'full stops'), lost('stop') + lost('bar')],
      ['Turn signals', of(turns, 'signaled early'), lost('signal')],
      ['Looking back', of(looks, 'looks before backing up'), lost('look')],
      ['Yielding', yields.done ? of(yields, 'yields made') : 'No one in the way', lost('lotyield')],
      ['Pedal control', count('jerk') ? `Jerky ${times(count('jerk'))}` : 'Smooth', lost('jerk')],
      ['Lot speed', count('lotspeed') ? `Over the limit ${times(count('lotspeed'))}` : 'Kept to 15 mph', lost('lotspeed')],
      ['Cones and curbs', lost('cone') + lost('curb') ? `Touched or missed ${times(count('cone') + count('curb'))}` : 'No contact', lost('cone') + lost('curb')],
      ['Staying on course', lost('line') + lost('cut') ? 'Left the line or crossed stalls' : 'Kept to the line and the aisles', lost('line') + lost('cut')],
      tipRow, crashRow,
    ] : [
      ['Speed limits', over ? `Over the limit for ${over} s` : 'Kept to the limit', lost('speeding')],
      ['Stop signs', of(stops, 'full stops'), lost('stop')],
      ['Traffic lights', of(lights, 'obeyed'), lost('red')],
      ['Turn signals', of(signals, 'signaled'), lost('signal')],
      ['Blind spots', of(looks, 'checked'), lost('look')],
      ['Lane position', lost('lane') ? `Left the lane ${lost('lane') === POINTS.lane ? 'once' : `${lost('lane') / POINTS.lane} times`}` : 'Stayed in lane', lost('lane')],
      // Hazards are listed only where the drive had them.
      ...[
        ['4-way stops', of(fourWays, 'turns waited for'), lost('turn'), fourWays.done],
        ['Flashing arrows', of(arrows, 'yields made'), lost('arrow'), arrows.done],
        ['Railroad crossing', of(trains, 'stops for a train'), lost('rail'), trains.done],
        ['Sharp curves', of(curves, 'at a safe speed'), lost('curve'), curves.done],
        ['Log trucks', trucks.done ? of(trucks, 'passed properly') : 'Unsafe passing or following', lost('tailgate') + lost('pass'), trucks.done],
        ['Deer crossings', of(deer, 'handled in lane'), 0, deer.done],
        ['Rain', lost('weather') ? 'Lights late or speed too high' : 'Lights on, speed down', lost('weather'), storms.done],
        ['Headlights', lost('dark') ? 'Turned on late' : 'On in the dark', lost('dark'), trip.scenario.night],
        ['Beam use', beams, lost('dim') + lost('beams'), trip.scenario.night],
        ['Work zones', lost('cone') ? `${of(flaggers, 'paddles obeyed')}, hit cones` : of(flaggers, 'paddles obeyed'), lost('paddle') + lost('cone'), flaggers.done],
        ['Crosswalks', `${walkers.done ? of(walkers, 'yields made') : 'No one in the way'}${count('block') ? ', blocked at a red' : ''}`, lost('yield') + lost('block'), walkers.done],
        ['Turns on red', of(redTurns, 'legal'), lost('redturn'), redTurns.done],
        ['One-way streets', `Wrong way ${count('wrongway') === 1 ? 'once' : `${count('wrongway')} times`}`, lost('wrongway'), 0],
        ['School zone', count('school') ? `Over 20 mph for ${count('school')} s` : 'Kept to 20 mph', lost('school'), schools.done],
        ['Delivery vans', of(vans, 'passed with a signal'), 0, vans.done],
        ['Parallel parking', parking.right ? 'Parked in the space' : 'Not parked', lost('park'), parking.done],
      ].filter(([, , points, met]) => points || met).map((row) => row.slice(0, 3)),
      tipRow, crashRow,
    ]).map(([name, note, points]) => [['b', name], ['span', note], ['i', typeof points === 'string' ? points : points ? `-${points}` : '0', points && points !== 'Done' && points !== '–' ? 'lost' : '']]), 'li');

    const entries = violations(exam.log);
    el['card-log-title'].hidden = !entries.length;
    this.drawLog(entries);

    el.card.firstElementChild.scrollTop = 0;
    el[chapter?.next ? 'next' : passed ? 'to-menu' : 'again'].focus({ preventScroll: true });
  }

  /** Every deduction, each a button that opens its picture and advice. */
  drawLog(entries) {
    this.openEntry = null;
    this.el['card-log'].replaceChildren(...entries.map((entry) => {
      const li = document.createElement('li');
      li.classList.toggle('fixed', !!entry.fixed);
      const button = Object.assign(document.createElement('button'), { type: 'button' });
      button.setAttribute('aria-expanded', 'false');
      for (const [tag, text] of [['time', clock(entry.time)], ['span', `${entry.message} (${entry.where})`], ['i', entry.fixed ? 'Fixed' : `-${entry.points}`]]) button.append(Object.assign(document.createElement(tag), { textContent: text }));
      button.addEventListener('click', () => this.toggleEntry(li, entry));
      li.append(button);
      return li;
    }));
  }

  /** Open one deduction, and shut the one that was open. */
  toggleEntry(li, entry) {
    const was = this.openEntry;
    if (was) {
      was.querySelector('.replay').remove();
      was.firstElementChild.setAttribute('aria-expanded', 'false');
      this.openEntry = null;
    }
    if (was === li) return;
    const make = (tag, props) => Object.assign(document.createElement(tag), props);
    const { what, todo } = feedback(entry.message);
    const words = make('div');
    words.append(make('p', { textContent: what }), make('p', { textContent: todo, className: 'todo' }));
    const box = make('div', { className: 'replay' });
    let legend = null;
    if (entry.shot && entry.kind !== 'check') {
      const canvas = make('canvas', { width: 1120, height: 980 });
      canvas.setAttribute('role', 'img');
      canvas.setAttribute('aria-label', `The scene from above. ${what}`);
      drawShot(canvas, entry.shot);
      box.append(canvas);
      const key = make('small', { className: 'key' });
      key.append(make('i'), 'Your path ', make('i', { className: 'spot' }), 'Where it happened');
      legend = key;
    } else box.classList.add('plain');
    const again = this.practiceName(entry);
    if (again) {
      const go = make('button', { type: 'button', className: 'go', textContent: again });
      go.addEventListener('click', () => {
        const all = [...this.el['card-log'].children];
        this.practiced = { at: all.indexOf(li), scroll: this.el.card.firstElementChild.scrollTop };
        this.onPractice(entry);
      });
      words.append(go);
    }
    if (legend) words.append(legend);
    box.append(words);
    li.append(box);
    li.firstElementChild.setAttribute('aria-expanded', 'true');
    this.openEntry = li;
    li.scrollIntoView({ block: 'nearest' });
  }

  /** Story Mode, in the middle of a drive: what cost points so far, the latest first and open. */
  showMistakes(exam, card) {
    const { el } = this;
    this.openCard({ title: 'What cost you points', ...card });
    el.card.classList.remove('failed');
    el.card.classList.add('mistakes');
    el['card-title'].textContent = 'What cost you points';
    el['card-text'].textContent = 'Go back to a mistake and do it right to get its points back.';
    el['card-score'].textContent = exam.score;
    el['card-log-title'].hidden = false;
    const entries = violations(exam.log).reverse();
    this.drawLog(entries);
    el['card-log'].children[entries.findIndex((e) => !e.fixed)].firstElementChild.click();
    el.card.firstElementChild.scrollTop = 0;
    el.next.focus({ preventScroll: true });
  }

  /** Back from practice: the scorecard as it was left, with the same deduction open. */
  restoreCard() {
    const { at, scroll } = this.practiced;
    this.el['card-log'].children[at].firstElementChild.click();
    this.el.card.firstElementChild.scrollTop = scroll;
    this.el['card-log'].children[at].querySelector('.go')?.focus({ preventScroll: true });
  }

  /** A pause in a chapter: { kind, title, text, next, menu }, without a scorecard. */
  showPause(exam, pause) {
    const { el } = this;
    this.openCard(pause);
    el.card.classList.remove('failed');
    el['card-title'].textContent = pause.title;
    el['card-text'].textContent = pause.text;
    el['card-score'].textContent = exam.score;
    el.next.focus({ preventScroll: true });
  }

  /** The card with its buttons; those without a label stay away. */
  openCard({ kind, next, again, menu, title, brief = false, practice = false, settings = false }) {
    const { el } = this;
    this.touch.release();
    document.body.classList.remove('driving', 'checking');
    el.check.hidden = true;
    el.card.classList.remove('mistakes');
    el.card.classList.toggle('brief', brief);
    el.card.classList.toggle('practiced', practice);
    el['card-kind'].textContent = kind;
    for (const [id, label] of [['next', next], ['again', again], ['to-menu', menu]]) {
      el[id].hidden = !label;
      el[id].textContent = label ?? '';
    }
    el['pause-settings'].hidden = !settings;
    el.card.classList.toggle('one', [next, again, menu, settings].filter(Boolean).length === 1);
    el.card.classList.toggle('three', !!(next && (again || settings) && menu));
    el.card.classList.toggle('chapter', !!title);
    el.card.hidden = false;
  }

  /** Back to the road after a pause. */
  resume() {
    document.body.classList.add('driving');
    this.el.card.hidden = true;
    document.activeElement?.blur();
    delete this.shown.check; // the safety check comes back if it was open
  }
}

const clock = (t) => `${Math.floor(t / 60)}:${String(Math.floor(t % 60)).padStart(2, '0')}`;

/** Replace a list's contents; each row is [[tag, text, class]]. */
function rows(parent, data, tag) {
  parent.replaceChildren(...data.map((cells) => {
    const row = document.createElement(tag);
    for (const [name, text, className] of cells) {
      const cell = document.createElement(name);
      cell.textContent = text;
      if (className) cell.className = className;
      row.append(cell);
    }
    return row;
  }));
}
