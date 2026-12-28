// The menu's tabs, and Quick Drive: the car, the road and the place to start from, with weather, time of day and camera.
import { STATE_NAMES, stateAt } from './network.js';
import { CLASS_NAMES, titleOf, VEHICLES, vehicleOf } from './garage.js';
import { TIMES } from './daylight.js';
import { DOWNTOWN, ROADS, SKIES, START } from './quickdrive.js';
import { VIEWS } from './views.js';

export const STATE_COLORS = { MS: '#8fc1ff', AL: '#ff9b7a', TN: '#ffd84d', GA: '#a4e27c' };
const KINDS = { pickup: 'Pickup', sedan: 'Sedan', suv: 'Compact SUV' };

const $ = (id) => document.getElementById(id);
const make = (tag, props = {}, ...children) => {
  const node = Object.assign(document.createElement(tag), props);
  node.append(...children);
  return node;
};
const miles = (n) => `${n.toFixed(1)} mi`;

/** An SVG shape inside another. */
export function draw(parent, name, attributes, text) {
  const node = document.createElementNS('http://www.w3.org/2000/svg', name);
  for (const [k, v] of Object.entries(attributes)) node.setAttribute(k, v);
  if (text) node.textContent = text;
  parent.append(node);
  return node;
}

/** The roads' real centerlines, split wherever one crosses a state line: [{ road, state, d }]. */
export function centerlines(net, roads = net.route) {
  const paths = [];
  for (const road of roads) {
    let run = null;
    for (const p of road.points.filter((q, i) => i % 5 === 0 && (!road.accel || q.s > road.accel.from))) {
      const at = `${p.x.toFixed(0)} ${p.z.toFixed(0)}`;
      const state = stateAt(p.x, p.z);
      if (run?.state !== state) {
        const last = paths.at(-1)?.last; // joined to the piece before it
        run = { road: road.id, state, d: last ? `M${last}L${at}` : `M${at}` };
        paths.push(run);
      } else run.d += `L${at}`;
      run.last = at;
    }
  }
  return paths;
}
export const MAP_BOX = '-150 -2150 3350 2320';
const WIDE_BOX = '-150 -2150 4990 2320'; // with the way into Atlanta
export function nameStates(map) {
  for (const [state, x, y] of [['MS', 760, -360], ['AL', 1010, -1180], ['TN', 2230, -1660], ['GA', 2070, -480]]) draw(map, 'text', { x, y }, STATE_NAMES[state]);
}

/** Buttons of which one is on: a click or the arrow keys choose. */
function tabs(list, choose) {
  const all = [...list.querySelectorAll('[role="tab"]')];
  list.addEventListener('click', (e) => { const tab = e.target.closest('[role="tab"]'); if (tab) choose(tab); });
  list.addEventListener('keydown', (e) => {
    const step = { ArrowRight: 1, ArrowLeft: -1 }[e.key];
    if (!step) return;
    e.preventDefault();
    const next = all[(all.indexOf(e.target.closest('[role="tab"]')) + step + all.length) % all.length];
    next.focus();
    choose(next);
  });
  return (chosen) => all.forEach((tab) => {
    const on = tab === chosen;
    tab.setAttribute('aria-selected', on);
    tab.tabIndex = on ? 0 : -1;
    $(tab.getAttribute('aria-controls')).hidden = !on;
  });
}

export class Menu {
  /** onTab: another page is open, and what is behind the menu may change. */
  constructor({ net, quick, settings, onTab }) {
    Object.assign(this, { net, quick, settings });
    this.root = $('menu');
    const markTab = tabs($('tabs'), (tab) => { this.open(tab.dataset.tab); onTab(); });
    const markStep = tabs($('steps'), (tab) => this.step(tab.dataset.step));
    this.open = (tab) => {
      this.tab = this.root.dataset.tab = tab;
      if (tab === 'settings') $('tab-settings').append($('settings-body'));
      markTab($(`go-${tab}`));
      $(`tab-${tab}`).scrollTop = 0;
    };
    this.step = (step) => {
      this.at = step;
      markStep($(`go-${step}`));
      $(`step-${step}`).scrollTop = 0;
      this.reveal();
    };
    this.buildCars();
    this.buildRoads();
    this.buildPlaces();
    for (const [id, name, choices] of [['pick-weather', 'weather', SKIES], ['pick-time', 'time', Object.fromEntries(Object.entries(TIMES).map(([k, t]) => [k, t.name]))], ['pick-view', 'view', VIEWS]]) {
      $(id).append(...Object.entries(choices).map(([value, text]) => make('option', { value, textContent: text })));
      $(id).addEventListener('change', () => settings.set(name, $(id).value));
    }
    this.open('drive');
    this.step('car');
  }

  /** Waiting for pictures of the cars? */
  get showsCars() { return !this.root.hidden && this.tab === 'drive' && this.at === 'car'; }

  /** The chosen one into sight, where a step's list scrolls by itself. */
  reveal() {
    const step = $(`step-${this.at}`);
    const chosen = step.querySelector('input:checked')?.closest('label').getBoundingClientRect();
    if (!chosen) return;
    const { top, bottom } = step.getBoundingClientRect();
    step.scrollTop += Math.max(0, chosen.bottom + 6 - bottom) || Math.min(0, chosen.top - 6 - top);
  }

  // -------------------------------------------------------------- car

  buildCars() {
    const list = $('quick-cars');
    for (const kind of Object.keys(CLASS_NAMES)) {
      for (const v of VEHICLES.filter((o) => o.class === kind)) {
        const radio = make('input', { type: 'radio', name: 'quick-car', value: v.slug });
        list.append(make('label', {}, radio, make('span', {}, make('i', { className: 'photo' }), make('b', { textContent: titleOf(v) }), make('small', { textContent: KINDS[kind] }))));
      }
    }
    list.addEventListener('change', ({ target }) => this.settings.set('vehicle', target.value));
  }

  /** A picture that has just been taken. */
  picture(slug, canvas) { $('quick-cars').querySelector(`[value="${slug}"] + span .photo`).replaceChildren(canvas); }

  /** Names the artists of the loaded cars. */
  credit(models) {
    if (!models.length) return;
    $('credits-models').textContent = 'These cars, when you drive them, are models by other artists:';
    const link = ({ name, url }) => (url ? make('a', { href: url, textContent: name, target: '_blank', rel: 'noopener' }) : name);
    const list = make('ul');
    for (const { title, author, license, source, changes } of models) {
      list.append(make('li', {}, make('b', {}, link({ name: title, url: source })), make('span', {}, 'by ', link(author), '. License: ', link(license), '.', changes ? ` Changes: ${changes}.` : '')));
    }
    $('credits-models').after(list);
    if (models.some((m) => m.license.name.includes('NC'))) {
      list.after(make('p', { textContent: 'Models under CC BY-NC-SA are not for commercial use. That is also the license of the versions changed for this game.' }));
    }
  }

  // -------------------------------------------------------------- road

  /** Another road or direction; the place stays if it is on the way. */
  choose(road, heading) { this.settings.setAll(this.quick.settle({ road, heading, place: this.settings.values.place })); }

  buildRoads() {
    const map = $('quick-map');
    map.setAttribute('viewBox', WIDE_BOX);
    const more = this.net.roads.filter((r) => (r.city && !r.stub) || r.type === 'freeway' || r.beside);
    const listed = (road) => (ROADS[road] ? road : this.net.road[road].city ? DOWNTOWN.road : 'atl-connector');
    this.lines = [...centerlines(this.net), ...centerlines(this.net, more).map((o) => ({ ...o, road: listed(o.road) }))].map(({ road, state, d }) => ({ road, node: draw(map, 'path', { d, stroke: STATE_COLORS[state], 'data-road': road }) }));
    nameStates(map);
    draw(map, 'text', { x: 4220, y: -150 }, 'Atlanta');
    this.pin = draw(map, 'path', { class: 'pin', d: 'M-95 -70L95 0L-95 70L-45 0Z' });
    map.addEventListener('click', ({ target }) => {
      const { road } = target.dataset;
      if (ROADS[road]) this.choose(road, 1);
    });
    const list = $('quick-roads');
    for (const [road, [name]] of Object.entries(ROADS)) {
      const ways = this.quick.ways.filter((w) => w.road === road);
      list.append(make('div', {}, make('b', { textContent: name }), make('small', { textContent: miles(ways[0].miles) }), ...ways.map((w) => {
        const radio = make('input', { type: 'radio', name: 'quick-way', value: `${w.road} ${w.heading}` });
        radio.setAttribute('aria-label', `${w.name}, to ${w.to}`);
        return make('label', {}, radio, make('span', { textContent: w.side }));
      })));
    }
    list.addEventListener('change', ({ target }) => {
      const [road, heading] = target.value.split(' ');
      this.choose(road, +heading);
    });
  }

  // -------------------------------------------------------------- start

  buildPlaces() {
    const [list, find] = [$('quick-places'), $('find-place')];
    list.addEventListener('change', ({ target }) => {
      const { road, heading, id } = this.listed[target.value];
      this.settings.setAll({ road, heading, place: id });
    });
    find.addEventListener('input', () => this.drawPlaces());
  }

  drawPlaces() {
    const { road, heading, place } = this.settings.values;
    const list = $('quick-places');
    const words = $('find-place').value;
    const key = `${road} ${heading} ${words}`;
    if (this.key !== key) {
      this.key = key;
      const kept = list.contains(document.activeElement);
      this.listed = this.quick.search(words, road, heading);
      if (!words.trim() && road !== DOWNTOWN.road) this.listed.unshift(this.quick.along(DOWNTOWN.road, DOWNTOWN.heading).find((p) => p.id === DOWNTOWN.place)); // straight into town from anywhere
      list.replaceChildren(...this.listed.map((p, i) => make('label', {}, make('input', { type: 'radio', name: 'quick-place', value: i }), make('span', { className: p.stop ? 'stop' : p.id === START ? '' : 'sight' },
        make('b', { textContent: p.name }), make('i', { textContent: p.id === DOWNTOWN.place ? 'Downtown' : miles(p.miles) }), ...(words.trim() ? [make('small', { textContent: `On ${this.quick.way(p.road, p.heading).name}` })] : [])))));
      $('no-place').hidden = this.listed.length > 0;
      this.mark(place, road);
      if (kept) list.querySelector('input:checked')?.focus({ preventScroll: true });
    } else this.mark(place, road);
  }

  mark(place, road) { [...$('quick-places').querySelectorAll('input')].forEach((input, i) => { input.checked = this.listed[i].id === place && this.listed[i].road === road; }); }

  // -------------------------------------------------------------- what is set

  update() {
    const { quick, settings: { values } } = this;
    const { road, heading, place } = quick.settle(values);
    const way = quick.way(road, heading);
    const from = quick.along(road, heading).find((p) => p.id === place);
    const car = titleOf(vehicleOf(values.vehicle));
    for (const radio of $('quick-cars').querySelectorAll('input')) radio.checked = radio.value === values.vehicle;
    for (const radio of $('quick-roads').querySelectorAll('input')) radio.checked = radio.value === `${road} ${heading}`;
    for (const { road: id, node } of this.lines) node.classList.toggle('dim', id !== road);
    this.drawPlaces();
    const p = this.net.sample(this.net.road[road], heading > 0 ? from.miles * 1609.34 : this.net.road[road].length - from.miles * 1609.34);
    this.pin.setAttribute('transform', `translate(${p.x.toFixed(0)} ${p.z.toFixed(0)}) rotate(${((Math.atan2(p.dz * heading, p.dx * heading) * 180) / Math.PI).toFixed(0)})`);
    $('way-note').textContent = `${way.name}: from ${way.from} to ${way.to}, ${miles(way.miles)}`;
    $('pick-car').textContent = car;
    $('pick-road').textContent = way.name;
    $('pick-place').textContent = from.name;
    for (const [id, value] of [['pick-weather', values.weather], ['pick-time', values.time], ['pick-view', values.view]]) $(id).value = value;
    $('sum-way').textContent = place === DOWNTOWN.place ? `Downtown Atlanta, ${way.name}` : place === START ? `${way.name}, from the start` : `${way.name}, from ${from.name}`;
    $('sum-rest').textContent = [car, TIMES[values.time].name, values.weather === 'changing' ? 'Changing weather' : SKIES[values.weather]].join(' · ');
    $('sum-view').textContent = ` · ${VIEWS[values.view]} view`;
  }
}
