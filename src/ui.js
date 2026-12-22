// HUD, examiner feedback toasts, the scenario menu and the exam scorecard.
import { PASS_SCORE, POINTS } from './rules.js';
import { STATE_NAMES, stateAt } from './network.js';

const $ = (id) => document.getElementById(id);
const TOAST_MS = 6000;

const ICONS = {
  straight: 'M20 36V6M10 16 20 6l10 10',
  left: 'M28 36V20a6 6 0 0 0-6-6H7M16 5 7 14l9 9',
  right: 'M12 36V20a6 6 0 0 1 6-6h15M24 5l9 9-9 9',
  merge: 'M14 36V6M5 15l9-9 9 9M32 36c0-9-6-13-16-16',
  back: 'M28 36V16a9 9 0 0 0-18 0v10M3 19l7 8 7-8',
};
const STATE_COLORS = { MS: '#8fc1ff', AL: '#ff9b7a', TN: '#ffd84d', GA: '#a4e27c' };
const CONTROLS = [
  ['W S', 'gas, brake'], ['A D', 'steer'], ['Q E', 'turn signals'], ['H', 'lights and wipers'], ['C', 'camera'], ['R', 'back to lane'], ['M', 'mute'], ['Esc', 'menu'],
];

function distance(feet) {
  if (feet > 1500) return `${(feet / 5280).toFixed(1)} mi`;
  return `${Math.round(Math.max(0, feet) / 50) * 50} ft`;
}

export class UI {
  constructor({ net, scenarios, onStart, onMenu, onLights }) {
    this.el = Object.fromEntries(
      ['score', 'fill', 'status', 'exam', 'toasts', 'left', 'right', 'mph', 'speed', 'posted', 'nav', 'nav-icon', 'nav-text', 'nav-feet', 'advice', 'lights',
        'menu', 'map', 'scenarios', 'controls', 'card', 'card-title', 'card-text', 'card-score', 'card-stats', 'card-skills', 'card-log-title', 'card-log', 'again', 'to-menu'].map((id) => [id, $(id)]));
    this.toasts = new Map(); // kind -> live toast, so repeats update in place
    this.shown = {};
    this.el.again.addEventListener('click', () => onStart(this.current));
    this.el['to-menu'].addEventListener('click', onMenu);
    this.el.lights.addEventListener('click', () => { onLights(); this.el.lights.blur(); }); // keep the keyboard for driving
    this.buildMenu(net, scenarios, onStart);
  }

  // -------------------------------------------------------------- menu

  buildMenu(net, scenarios, onStart) {
    const { map, scenarios: list, controls } = this.el;
    // The real centreline, split wherever it crosses a state line
    const paths = [];
    for (const road of net.route) {
      for (const p of road.points.filter((q, i) => i % 5 === 0 && (!road.accel || q.s > road.accel.from))) {
        const state = stateAt(p.x, p.z);
        if (paths.at(-1)?.state !== state) paths.push({ state, d: paths.length ? `M${paths.at(-1).last}` : '' });
        const run = paths.at(-1);
        run.last = `${p.x.toFixed(0)} ${p.z.toFixed(0)}`;
        run.d += `${run.d ? 'L' : 'M'}${run.last}`;
      }
    }
    const svg = (name, attributes, text) => {
      const node = document.createElementNS('http://www.w3.org/2000/svg', name);
      for (const [k, v] of Object.entries(attributes)) node.setAttribute(k, v);
      if (text) node.textContent = text;
      map.append(node);
      return node;
    };
    map.setAttribute('viewBox', '-150 -2150 3350 2320');
    const drawn = paths.map(({ state, d }) => ({ state, node: svg('path', { d, stroke: STATE_COLORS[state] }) }));
    for (const [state, x, z] of [['MS', 760, -360], ['AL', 1010, -1180], ['TN', 2230, -1660], ['GA', 2070, -480]]) {
      svg('text', { x, y: z }, STATE_NAMES[state]);
    }
    const highlight = (id) => {
      for (const { state, node } of drawn) node.classList.toggle('dim', id !== 'ALL' && id !== state);
    };

    for (const scenario of scenarios) {
      const button = document.createElement('button');
      for (const [tag, text] of [['b', scenario.name], ['span', `${scenario.miles.toFixed(1)} mi`], ['small', scenario.blurb]]) {
        const node = document.createElement(tag);
        node.textContent = text;
        button.append(node);
      }
      button.addEventListener('click', () => onStart(scenario));
      button.addEventListener('pointerenter', () => highlight(scenario.id));
      button.addEventListener('focus', () => highlight(scenario.id));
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
    this.el.card.hidden = true;
    this.el.menu.hidden = false;
    this.el.nav.style.display = 'none';
    this.el.scenarios.querySelector('button').focus();
  }

  startExam(scenario) {
    this.current = scenario;
    this.el.card.hidden = this.el.menu.hidden = true;
    this.el.nav.style.display = '';
    document.activeElement?.blur();
    this.el.toasts.replaceChildren();
    this.toasts.clear();
    this.critical = false;
    this.setScore(100, false);
  }

  // -------------------------------------------------------------- HUD

  /** Only touch the DOM when a value changes. */
  set(key, value, apply) {
    if (this.shown[key] === value) return;
    this.shown[key] = value;
    apply(value);
  }

  update({ mph, limit, signals, instruction, advice, lightsOn }) {
    const { el } = this;
    this.set('mph', mph < 0.5 ? 0 : Math.max(1, Math.round(mph)), (v) => { el.mph.textContent = v; });
    this.set('limit', limit, (v) => { el.posted.textContent = v; });
    this.set('over', mph > limit + 5, (v) => el.speed.classList.toggle('over', v));
    for (const side of ['left', 'right']) {
      this.set(side, signals.side === side && signals.lit, (v) => el[side].classList.toggle('lit', v));
    }
    this.set('lights', lightsOn, (v) => el.lights.setAttribute('aria-pressed', v));
    this.set('advice', advice?.text ?? '', (v) => { el.advice.textContent = v; el.advice.hidden = !v; });
    this.set('advice-kind', advice?.kind ?? '', (v) => { el.advice.className = v; });
    if (!instruction) return;
    this.set('move', instruction.move, (v) => {
      el['nav-icon'].firstElementChild.setAttribute('d', ICONS[v] ?? ICONS.back);
      el.nav.classList.toggle('warn', v === 'back');
    });
    this.set('nav', instruction.text, (v) => { el['nav-text'].textContent = v; });
    this.set('feet', instruction.feet === null ? '' : distance(instruction.feet), (v) => { el['nav-feet'].textContent = v; });
  }

  setScore(score, failed) {
    this.el.score.textContent = score;
    this.el.fill.style.width = `${score}%`;
    this.el.exam.classList.toggle('failed', failed);
    this.el.status.textContent = failed ? 'Failed.'
      : this.critical ? `Critical error. ${PASS_SCORE} needed.` : `Passing. ${PASS_SCORE} needed.`;
  }

  deduction({ kind, points, message, score, failed }) {
    const critical = kind === 'red' || kind === 'paddle';
    if (critical) this.critical = true;
    this.setScore(score, failed);
    let toast = this.toasts.get(kind);
    if (!toast || kind !== 'speeding') { // continuous speeding adds up in one toast
      const li = document.createElement('li');
      li.classList.toggle('critical', critical);
      li.append(document.createElement('b'), document.createTextNode(''));
      this.el.toasts.prepend(li);
      toast = { li, total: 0 };
      this.toasts.set(kind, toast);
      while (this.el.toasts.children.length > 5) this.el.toasts.lastChild.remove();
    }
    toast.total += points;
    toast.li.firstChild.textContent = `-${toast.total} pts: `;
    toast.li.lastChild.textContent = message;
    clearTimeout(toast.timer);
    const { li } = toast;
    toast.timer = setTimeout(() => {
      li.classList.add('out');
      if (this.toasts.get(kind)?.li === li) this.toasts.delete(kind);
      setTimeout(() => li.remove(), 500);
    }, TOAST_MS);
  }

  /** The examiner's sheet: result, trip figures, each skill tested, every deduction. */
  showScorecard(exam, trip) {
    const { el } = this;
    const passed = !exam.failed;
    const crashed = exam.log.some((e) => e.kind === 'collision');
    el.card.classList.toggle('failed', !passed);
    el['card-title'].textContent = passed ? 'Passed' : 'Failed';
    el['card-text'].textContent = `${trip.scenario.name}. ${passed ? (exam.log.length ? 'You finished the route.' : 'A perfect drive.')
      : crashed ? 'A collision ends the exam at once.' : `The score fell below ${PASS_SCORE}.`}`;
    el['card-score'].textContent = exam.score;

    const clock = (t) => `${Math.floor(t / 60)}:${String(Math.floor(t % 60)).padStart(2, '0')}`;
    rows(el['card-stats'], [
      ['Time', clock(exam.time)],
      ['Distance', `${(exam.distance / 1609.34).toFixed(1)} mi`],
      ['Average', `${Math.round(exam.time ? (exam.distance / exam.time) * 2.236936 : 0)} mph`],
      ['Top speed', `${Math.round(exam.topSpeed)} mph`],
    ].map(([k, v]) => [['dt', k], ['dd', v]]), 'div');

    const lost = (kind) => exam.log.filter((e) => e.kind === kind).reduce((sum, e) => sum + e.points, 0);
    const { stops, lights, turns, lanes, trucks, deer, storms, flaggers } = exam.tally;
    const over = exam.log.filter((e) => e.kind === 'speeding').length; // one entry per second
    const of = ({ done, right }, what) => (done ? `${right} of ${done} ${what}` : 'Not tested on this drive');
    const signals = { done: turns.done + lanes.done, right: turns.right + lanes.right };
    rows(el['card-skills'], [
      ['Speed limits', over ? `Over the limit for ${over} s` : 'Kept to the limit', lost('speeding')],
      ['Stop signs', of(stops, 'full stops'), lost('stop')],
      ['Traffic lights', of(lights, 'obeyed'), lost('red')],
      ['Turn signals', of(signals, 'signaled'), lost('signal')],
      ['Lane position', lost('lane') ? `Left the lane ${lost('lane') === POINTS.lane ? 'once' : `${lost('lane') / POINTS.lane} times`}` : 'Stayed in lane', lost('lane')],
      // Hazards are listed only where the drive had them.
      ...[
        ['Log trucks', trucks.done ? of(trucks, 'passed properly') : 'Unsafe passing or following', lost('tailgate') + lost('pass'), trucks.done],
        ['Deer crossings', of(deer, 'handled in lane'), 0, deer.done],
        ['Rain', lost('weather') ? 'Lights late or speed too high' : 'Lights on, speed down', lost('weather'), storms.done],
        ['Work zones', lost('cone') ? `${of(flaggers, 'paddles obeyed')}, hit cones` : of(flaggers, 'paddles obeyed'), lost('paddle') + lost('cone'), flaggers.done],
      ].filter(([, , points, met]) => points || met),
      ['Collisions', lost('collision') ? exam.log.at(-1).message.replace('Collision with', 'Hit') : 'No contact', lost('collision')],
    ].map(([name, note, points]) => [['b', name], ['span', note], ['i', points ? `-${points}` : '0', points ? 'lost' : '']]), 'li');

    // A long stretch of speeding is one line, not one per second.
    const entries = [];
    for (const e of exam.log) {
      const last = entries.at(-1);
      if (last && e.kind === 'speeding' && last.kind === 'speeding' && e.time - last.until < 2) {
        last.points += e.points;
        last.until = e.time;
        last.message = e.message;
      } else entries.push({ ...e, until: e.time });
    }
    el['card-log-title'].hidden = !entries.length;
    rows(el['card-log'], entries.map((e) => [['time', clock(e.time)], ['span', `${e.message} (${e.where})`], ['i', `-${e.points}`, 'lost']]), 'li');

    el.card.hidden = false;
    el.card.firstElementChild.scrollTop = 0;
    el[passed ? 'to-menu' : 'again'].focus({ preventScroll: true });
  }
}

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
