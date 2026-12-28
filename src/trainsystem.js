// Draws the freight train and its crossing. When any of it moves is decided in hazards.js; what the train is made of, in trains.js.
import * as THREE from 'three';
import { Mold } from './mold.js';
import { glowing, reflective } from './nightview.js';
import { CrossingView } from './railroad.js';
import { canvasTexture, lambert, random } from './surfaces.js';
import { TRACK } from './track.js';
import { TRAIN_CONFIG } from './trains.js';
import { signText } from './world.js';

const SIZE = [1024, 1024];
const ROOF = [15.4, 5.6]; // a hood runs from behind the cab to the radiators
/** Where everything is in the one picture that all cars share, in pixels. right: seen with the nose to the right. */
const CELLS = {
  'hood black right': [0, 0, 1024, 112], 'hood black left': [0, 112, 1024, 112], 'hood red right': [0, 224, 1024, 112], 'hood red left': [0, 336, 1024, 112],
  'cab black right': [0, 448, 128, 160], 'cab black left': [128, 448, 128, 160], 'cab red right': [256, 448, 128, 160], 'cab red left': [384, 448, 128, 160],
  'nose black': [512, 448, 128, 160], 'nose red': [640, 448, 128, 160], 'beak black': [768, 448, 128, 160], 'beak red': [896, 448, 128, 160],
  boxcar: [0, 608, 512, 144], hopper: [512, 608, 512, 144], container: [0, 752, 512, 128], tank: [512, 752, 512, 128],
  grille: [0, 880, 128, 128], ribs: [128, 880, 128, 128], board: [256, 880, 128, 64], doors: [384, 880, 128, 128], plain: [992, 992, 32, 32],
};
const NUMBER = { black: '7214', red: '8836' }; // made up, like everything written on them

function drawCells() {
  const rnd = random(70);
  return canvasTexture(...SIZE, (ctx, W, H) => {
    ctx.fillStyle = '#fff';
    ctx.fillRect(0, 0, W, H);
    const draw = (name, paint) => {
      const [x, y, w, h] = CELLS[name];
      ctx.save();
      ctx.beginPath(); ctx.rect(x, y, w, h); ctx.clip();
      ctx.translate(x, y);
      paint(w, h);
      ctx.restore();
    };
    const shape = (color, ...points) => { ctx.fillStyle = color; ctx.beginPath(); for (const p of points) ctx.lineTo(...p); ctx.fill(); };
    /** Dust thrown up from the track, and streaks from the roof. */
    const wear = (w, h, streaks, dust = 'rgba(120,98,72,', most = 0.4) => {
      const g = ctx.createLinearGradient(0, h * 0.45, 0, h);
      g.addColorStop(0, `${dust}0)`); g.addColorStop(1, `${dust}${most})`);
      ctx.fillStyle = g; ctx.fillRect(0, 0, w, h);
      for (let i = 0; i < streaks; i++) {
        const [x, long] = [rnd() * w, h * (0.2 + rnd() * 0.7)];
        const s = ctx.createLinearGradient(0, 0, 0, long);
        s.addColorStop(0, `rgba(40,30,22,${0.1 + rnd() * 0.22})`); s.addColorStop(1, 'rgba(40,30,22,0)');
        ctx.fillStyle = s; ctx.fillRect(x, 0, 1 + rnd() * 4, long);
      }
    };
    for (const [name, c] of Object.entries(TRAIN_CONFIG.liveries)) {
      for (const side of ['right', 'left']) {
        const mirror = (w) => { if (side === 'left') { ctx.translate(w, 0); ctx.scale(-1, 1); } };
        draw(`hood ${name} ${side}`, (w, h) => {
          ctx.fillStyle = c.hood; ctx.fillRect(0, 0, w, h);
          ctx.save();
          mirror(w); // drawn with the cab at the right end
          for (let x = 14; x < w; x += 35) { // engine room doors: seams, hinges and latches
            ctx.fillStyle = 'rgba(0,0,0,0.55)'; ctx.fillRect(x, 8, 2, h - 20);
            ctx.fillStyle = 'rgba(255,255,255,0.13)'; ctx.fillRect(x + 2, 8, 1, h - 20); ctx.fillRect(x + 27, h * 0.5, 4, 7);
          }
          ctx.fillStyle = 'rgba(255,255,255,0.10)'; ctx.fillRect(0, 4, w, 2);
          for (const [x, wide] of [[30, 150], [560, 90]]) for (let y = 14; y < 56; y += 6) { ctx.fillStyle = 'rgba(0,0,0,0.6)'; ctx.fillRect(x, y, wide, 3); ctx.fillStyle = 'rgba(255,255,255,0.12)'; ctx.fillRect(x, y + 3, wide, 1); }
          if (name === 'red') { // the cab's color runs back to a slanted band
            shape(c.stripe, [w - 268, h], [w - 200, 8], [w, 8], [w, h]);
            shape(c.cab, [w - 188, h], [w - 120, 0], [w, 0], [w, h]);
          } else for (let i = 0; i < 4; i++) shape(c.stripe, [w - 330 + i * 12, 24 + i * 17], [w - 180 + i * 12, 24 + i * 17], [w - 176 + i * 12, 33 + i * 17], [w - 326 + i * 12, 33 + i * 17]);
          ctx.fillStyle = c.sill; ctx.fillRect(0, h - 7, w, 7);
          ctx.restore();
          ctx.fillStyle = c.name;
          signText(ctx, 'DEEP SOUTH', w * (side === 'right' ? 0.42 : 0.58), h * 0.5, 50, 300);
          wear(w, h, 40);
        });
        draw(`cab ${name} ${side}`, (w, h) => {
          ctx.fillStyle = c.cab; ctx.fillRect(0, 0, w, h);
          ctx.save();
          mirror(w);
          for (const [x, wide] of [[14, 42], [64, 44]]) { ctx.fillStyle = '#0c0e10'; ctx.fillRect(x, 26, wide, 38); ctx.fillStyle = '#5d6e78'; ctx.fillRect(x + 4, 30, wide - 8, 30); }
          ctx.fillStyle = 'rgba(0,0,0,0.35)'; ctx.fillRect(0, 14, w, 2); ctx.fillRect(4, 20, 2, h - 30);
          ctx.fillStyle = c.sill; ctx.fillRect(0, h - 7, w, 7);
          ctx.restore();
          ctx.fillStyle = c.stripe;
          signText(ctx, NUMBER[name], w / 2, 92, 40, 100);
          wear(w, h, 6);
        });
      }
      draw(`nose ${name}`, (w, h) => { // its side; the front is at the right
        ctx.fillStyle = c.cab; ctx.fillRect(0, 0, w, h);
        if (name === 'black') for (let i = 0; i < 5; i++) { ctx.fillStyle = c.stripe; ctx.fillRect(18 + i * 8, 34 + i * 18, w, 9); }
        ctx.fillStyle = c.sill; ctx.fillRect(0, h - 9, w, 9);
        wear(w, h, 5);
      });
      draw(`beak ${name}`, (w, h) => { // its front
        ctx.fillStyle = c.cab; ctx.fillRect(0, 0, w, h);
        if (name === 'black') for (let i = 0; i < 5; i++) { ctx.fillStyle = c.stripe; ctx.fillRect(0, 34 + i * 18, w, 9); }
        else shape(c.stripe, [0, h], [0, h - 34], [w / 2, h - 78], [w, h - 34], [w, h], [w, h - 14], [w / 2, h - 58], [0, h - 14]);
        ctx.strokeStyle = 'rgba(0,0,0,0.5)'; ctx.lineWidth = 2; ctx.strokeRect(w * 0.1, 22, w * 0.3, h - 40);
        wear(w, h, 3);
      });
    }
    // The cars' own pictures are gray: each copy brings its color
    draw('boxcar', (w, h) => {
      for (let x = 0; x < w; x += 16) { ctx.fillStyle = 'rgba(0,0,0,0.3)'; ctx.fillRect(x, 0, 3, h); ctx.fillStyle = 'rgba(0,0,0,0.1)'; ctx.fillRect(x + 3, 0, 4, h); }
      ctx.fillStyle = '#c9c9c9'; ctx.fillRect(w * 0.4, 4, w * 0.2, h - 12);
      for (const x of [0.4, 0.5, 0.6]) { ctx.fillStyle = 'rgba(0,0,0,0.6)'; ctx.fillRect(w * x - 1, 4, 3, h - 12); }
      for (const x of [0.43, 0.47, 0.53, 0.57]) { ctx.fillStyle = 'rgba(0,0,0,0.42)'; ctx.fillRect(w * x, 6, 2, h - 16); }
      ctx.fillStyle = 'rgba(0,0,0,0.5)'; ctx.fillRect(w * 0.36, h - 10, w * 0.28, 4);
      ctx.fillStyle = 'rgba(255,255,255,0.95)';
      signText(ctx, 'DSL', w * 0.2, h * 0.36, 26, 90); signText(ctx, '40716', w * 0.2, h * 0.56, 22, 90);
      wear(w, h, 60);
    });
    draw('hopper', (w, h) => {
      for (const x of [0, 0.333, 0.666, 0.994]) { ctx.fillStyle = 'rgba(0,0,0,0.4)'; ctx.fillRect(w * x - 1, 0, 4, h); }
      ctx.fillStyle = 'rgba(0,0,0,0.25)'; ctx.fillRect(0, 7, w, 3); ctx.fillRect(0, h - 12, w, 4);
      ctx.fillStyle = 'rgba(30,30,30,0.9)';
      signText(ctx, 'DSL', w * 0.12, h * 0.3, 20, 80); signText(ctx, '58203', w * 0.12, h * 0.46, 18, 80);
      wear(w, h, 90, 'rgba(96,72,48,', 0.5);
    });
    draw('container', (w, h) => {
      for (let x = 0; x < w; x += 9) { ctx.fillStyle = 'rgba(0,0,0,0.24)'; ctx.fillRect(x, 6, 3, h - 12); ctx.fillStyle = 'rgba(255,255,255,0.5)'; ctx.fillRect(x + 4, 6, 1, h - 12); }
      ctx.fillStyle = 'rgba(0,0,0,0.35)'; for (const y of [0, h - 6]) ctx.fillRect(0, y, w, 6);
      for (const x of [0, w - 7]) ctx.fillRect(x, 0, 7, h);
      wear(w, h, 25, 'rgba(60,44,32,', 0.2);
    });
    draw('tank', (w, h) => {
      for (const x of [0.2, 0.4, 0.6, 0.8]) { ctx.fillStyle = 'rgba(0,0,0,0.22)'; ctx.fillRect(w * x, 0, 2, h); }
      ctx.fillStyle = 'rgba(70,48,30,0.4)'; ctx.fillRect(w * 0.485, 0, w * 0.03, h); // what was spilled at the hatch
      wear(w, h, 12, 'rgba(110,86,60,', 0.55);
    });
    draw('grille', (w, h) => { ctx.fillStyle = '#5a5c60'; ctx.fillRect(0, 0, w, h); for (let y = 0; y < h; y += 8) { ctx.fillStyle = '#1d1e20'; ctx.fillRect(0, y, w, 5); } });
    draw('ribs', (w, h) => { for (let y = 4; y < h; y += 18) { ctx.fillStyle = 'rgba(0,0,0,0.32)'; ctx.fillRect(0, y, w, 5); ctx.fillStyle = 'rgba(0,0,0,0.1)'; ctx.fillRect(0, y + 5, w, 5); } wear(w, h, 8); });
    draw('doors', (w, h) => { ctx.fillStyle = 'rgba(0,0,0,0.5)'; for (const x of [0.49, 0.18, 0.32, 0.66, 0.8]) ctx.fillRect(w * x, 4, 3, h - 8); });
    draw('board', (w, h) => { ctx.fillStyle = '#111'; signText(ctx, NUMBER.black, w / 2, h * 0.54, 50, 118); });
  });
}

/** Wheels, frames and springs, middles at x; axles: how far each is from the middle. */
function truck(m, x, axles, r) {
  for (const dx of axles) m.add(new THREE.CylinderGeometry(r, r, 1.62, 10).rotateX(Math.PI / 2).translate(x + dx, r, 0), '#4b4742');
  const half = Math.max(...axles) + 0.45;
  for (const side of [-1, 1]) {
    m.box(half * 2, 0.24, 0.16, x, r + 0.22, side * 0.98, '#37342f');
    for (const dx of axles) m.box(0.34, 0.42, 0.2, x + dx, r, side * 0.99, '#2b2926');
  }
  m.box(0.5, 0.4, 2.1, x, r + 0.35, 0, '#2b2926');
}

/** Ladders and the coupler at both ends, on a frame at height y. */
function ends(m, half, y, wide, tall, color) {
  for (const e of [-1, 1]) {
    m.box(0.9, 0.24, 0.3, e * (half + 0.1), 0.88, 0, '#3a322b');
    for (const side of [-1, 1]) {
      const [x, z] = [e * (half - 0.35), side * (wide / 2 + 0.05)];
      for (const dx of [-0.22, 0.22]) m.box(0.04, tall, 0.04, x + dx, y + tall / 2, z, color);
      for (let k = 0; k < 4; k++) m.box(0.44, 0.04, 0.04, x, y + 0.2 + (k * tall) / 4, z, color);
    }
  }
}

const outline = (half, low, high, chamfer = 0.3, drop = 0.28) => [[-half, low], [-half, high - drop], [-half + chamfer, high], [half - chamfer, high], [half, high - drop], [half, low]];

/** A six-axle road engine: wide nose and cab, long hood, flared radiators at the back. */
function engine(name) {
  const c = TRAIN_CONFIG.liveries[name];
  const { length, deck, wheel } = TRAIN_CONFIG.engine;
  const half = length / 2;
  const m = new Mold(CELLS, SIZE);
  for (const x of [-6.7, 6.7]) truck(m, x, [-2, 0, 2], wheel);
  // The tank between them, the frame, the walkway and the plow
  m.prism([[-1.35, 0.72], [-1.35, 1.35], [1.35, 1.35], [1.35, 0.72], [0.9, 0.32], [-0.9, 0.32]], -3.3, 3.3, c.frame);
  m.box(length - 0.9, 0.3, 3.05, 0, deck - 0.15, 0, c.frame);
  for (const side of [-1, 1]) m.box(length - 2.8, 0.13, 0.04, 0, deck - 0.12, side * 1.55, c.sill);
  for (const e of [-1, 1]) {
    m.prism([[-1.4, 0.25], [-1.4, 1.36], [1.4, 1.36], [1.4, 0.25]], e > 0 ? half - 0.55 : -half + 0.55 - 0.3, e > 0 ? half - 0.25 : -half + 0.55, c.frame);
    m.box(0.7, 0.3, 0.34, e * (half - 0.05), 0.9, 0, '#3a322b');
    for (const side of [-1, 1]) for (let k = 0; k < 4; k++) m.box(0.34, 0.05, 0.62, e * (half - 0.72 - k * 0.12), 0.42 + k * 0.32, side * 1.32, c.steps);
  }
  m.prism([[-1.4, 0.12], [-1.4, 0.9], [1.4, 0.9], [1.4, 0.12]], half - 0.3, half + 0.05, c.frame, { outline1: [[-0.5, 0.14], [-0.5, 0.5], [0.5, 0.5], [0.5, 0.14]] });
  // Long hood, with fans and the exhaust on it, and the radiators that lean out over it
  const back = -half + 1.0;
  m.prism(outline(0.98, deck, 4.35), back, 5.2, c.hood, { sides: { 0: [`hood ${name} left`, false], 4: [`hood ${name} right`, false] } });
  m.prism([[-0.98, 3.35], [-1.5, 3.95], [-1.42, 4.7], [1.42, 4.7], [1.5, 3.95], [0.98, 3.35]], back, back + 4.6, c.hood, { sides: { 1: ['grille'], 4: ['grille'] } });
  for (const x of [back + 0.9, back + 2.3, back + 3.7]) m.add(new THREE.CylinderGeometry(0.62, 0.62, 0.12, 14).translate(x, 4.74, 0), '#2d2f32');
  for (const x of [2.9, 4.2]) m.add(new THREE.CylinderGeometry(0.55, 0.55, 0.16, 14).translate(x, 4.4, 0), '#2d2f32');
  m.box(1.2, 0.3, 0.5, -0.6, 4.45, 0, '#2a2522');
  m.box(3.0, 1.5, 0.46, 3.4, deck + 0.75, -1.2, c.hood, { left: 'grille' });
  // Cab: sides with windows, two panes in front, number boards and the headlight over them
  const [x0, x1, top] = [5.2, 8.35, 4.62];
  m.prism(outline(1.52, deck, top, 0.34, 0.3), x0, x1 - 0.25, c.cab, { sides: { 0: [`cab ${name} left`], 4: [`cab ${name} right`] } });
  m.prism([[-1.52, deck], [-1.52, 3.3], [1.52, 3.3], [1.52, deck]], x1 - 0.25, x1, c.cab);
  for (const side of [-1, 1]) {
    const [near, far] = [side * 0.12, side * 1.3];
    const [r, l] = side > 0 ? [near, far] : [far, near]; // seen from the front, +z is to the left
    m.quad([x1 + 0.02, 3.34, l], [x1 + 0.02, 3.34, r], [x1 - 0.2, 3.96, r], [x1 - 0.2, 3.96, l], '#465661');
    m.quad([x1 - 0.17, 4.06, side > 0 ? 1.05 : -0.35], [x1 - 0.17, 4.06, side > 0 ? 0.35 : -1.05], [x1 - 0.22, 4.34, side > 0 ? 0.35 : -1.05], [x1 - 0.22, 4.34, side > 0 ? 1.05 : -0.35], '#fff8e2', 'board');
  }
  m.box(1.5, 0.12, 0.5, x0 + 1.5, top + 0.05, 0, '#2d2f32');
  // Nose
  const nose = half - 1.0;
  const [w0, w1] = [1.28, 1.02];
  const [hi, lo] = [3.3, deck];
  m.quad([x1, lo, w0], [nose, lo, w1], [nose - 0.35, hi - 0.12, w1], [x1, hi, w0], '#ffffff', `nose ${name}`);
  m.quad([nose, lo, -w1], [x1, lo, -w0], [x1, hi, -w0], [nose - 0.35, hi - 0.12, -w1], '#ffffff', `nose ${name}`, true);
  m.quad([nose, lo, w1], [nose, lo, -w1], [nose - 0.35, hi - 0.12, -w1], [nose - 0.35, hi - 0.12, w1], '#ffffff', `beak ${name}`);
  m.quad([x1, hi, w0], [nose - 0.35, hi - 0.12, w1], [nose - 0.35, hi - 0.12, -w1], [x1, hi, -w0], c.cab);
  // Handrails along the walkway, and the steep ones at the steps
  for (const side of [-1, 1]) {
    m.box(15.0, 0.05, 0.05, -2.6, deck + 1.02, side * 1.48, '#b9b7ae');
    for (let x = -10; x <= 4.8; x += 2.1) m.box(0.05, 1.0, 0.05, x, deck + 0.5, side * 1.48, '#b9b7ae');
    m.box(0.06, 1.7, 0.06, half - 0.62, deck + 0.5, side * 1.44, c.steps);
    m.box(0.06, 1.0, 0.06, half - 0.55, deck + 0.5, side * 0.7, c.steps);
    m.box(0.06, 0.06, 0.8, half - 0.58, deck + 1.0, side * 1.07, c.steps);
    m.box(0.2, 0.3, 0.3, half - 0.6, deck + 0.05, side * 0.98, '#2d2f32'); // a ditch light's housing
  }
  // The two faces with their own pictures carry their colors in them
  return bleach(m);
}

/** Faces that look at a picture with its own colors must not be tinted twice. */
function bleach(m) {
  const own = Object.entries(CELLS).filter(([name]) => /^(hood|cab|nose|beak)/.test(name)).map(([, o]) => o);
  for (let i = 0; i < m.uv.length / 2; i += 6) {
    const [u, v] = [(m.uv[i * 2] + m.uv[(i + 2) * 2]) / 2 * SIZE[0], (1 - (m.uv[i * 2 + 1] + m.uv[(i + 2) * 2 + 1]) / 2) * SIZE[1]];
    if (own.some(([x, y, w, h]) => u > x && u < x + w && v > y && v < y + h)) m.color.fill(1, i * 3, (i + 6) * 3);
  }
  return m.done();
}

const AXLES = [-0.89, 0.89];
const SMALL = 0.46; // m, a freight car's wheel

function boxcar() {
  const { length, high } = TRAIN_CONFIG.cargo.boxcar;
  const m = new Mold(CELLS, SIZE);
  const half = length / 2;
  for (const e of [-1, 1]) truck(m, e * (half - 2.3), AXLES, SMALL);
  m.box(length - 0.7, 0.26, 2.7, 0, 1.08, 0, '#3a3632');
  m.box(length - 0.8, high - 1.5, 3.0, 0, 1.2 + (high - 1.5) / 2, 0, '#ffffff', { right: 'boxcar', left: 'boxcar', front: 'ribs', back: 'ribs' });
  m.prism([[-1.52, high - 0.3], [-1.52, high - 0.22], [0, high], [1.52, high - 0.22], [1.52, high - 0.3]], -half + 0.35, half - 0.35, '#b9b7b2');
  ends(m, half - 0.4, 1.3, 3.0, 1.9, '#d8d6cf');
  return m.done();
}

function hopper() {
  const { length, high } = TRAIN_CONFIG.cargo.hopper;
  const m = new Mold(CELLS, SIZE);
  const half = length / 2;
  for (const e of [-1, 1]) truck(m, e * (half - 2.2), AXLES, SMALL);
  const tub = [[-1.5, 1.75], [-1.56, 2.6], [-1.42, 4.05], [-0.9, high - 0.2], [0.9, high - 0.2], [1.42, 4.05], [1.56, 2.6], [1.5, 1.75]];
  const shrunk = [[-1.4, 3.0], [-1.5, 3.05], [-1.42, 4.05], [-0.9, high - 0.2], [0.9, high - 0.2], [1.42, 4.05], [1.5, 3.05], [1.4, 3.0]];
  m.prism(tub, -half + 2.6, half - 2.6, '#ffffff', { ends: false, sides: { 1: ['hopper', false], 5: ['hopper', false] } });
  m.prism(tub, half - 2.6, half - 0.9, '#f0f0f0', { outline1: shrunk }); // the ends slope in over the wheels
  m.prism(shrunk, -half + 0.9, -half + 2.6, '#f0f0f0', { outline1: tub });
  for (const x of [-4.1, 0, 4.1]) { // three chutes
    for (const [a, b] of [[x - 1.9, x], [x, x + 1.9]]) {
      const [big, small] = [[[-1.4, 1.74], [-1.4, 1.76], [1.4, 1.76], [1.4, 1.74]], [[-0.4, 0.6], [-0.4, 1.76], [0.4, 1.76], [0.4, 0.6]]];
      m.prism(a < x ? big : small, a, b, '#cfcfcf', { outline1: a < x ? small : big });
    }
  }
  m.box(length - 2.2, 0.06, 0.7, 0, high - 0.1, 0, '#a9a69e');
  for (const x of [-5, -1.7, 1.7, 5]) m.add(new THREE.CylinderGeometry(0.36, 0.36, 0.12, 10).translate(x, high - 0.06, 0), '#8d8a83');
  for (const e of [-1, 1]) m.box(2.6, 0.24, 2.6, e * (half - 1.5), 1.2, 0, '#57534c');
  ends(m, half - 0.4, 1.3, 2.7, 2.2, '#8b8880');
  return m.done();
}

function tank() {
  const { length } = TRAIN_CONFIG.cargo.tank;
  const m = new Mold(CELLS, SIZE);
  const half = length / 2;
  for (const e of [-1, 1]) truck(m, e * (half - 2.1), AXLES, SMALL);
  const [r, y, long, sides] = [1.48, 2.78, half - 1.1, 16];
  const round = (s) => Array.from({ length: sides }, (_, k) => { const a = ((k + 0.5) / sides) * 2 * Math.PI; return [-Math.sin(a) * r * s, y - Math.cos(a) * r * s]; });
  m.prism(round(1), -long, long, '#ffffff', { ends: false });
  for (const [a, b, s0, s1] of [[long, long + 0.45, 1, 0.8], [long + 0.45, long + 0.66, 0.8, 0.35]]) {
    m.prism(round(s0), a, b, '#f4f4f4', { outline1: round(s1) });
    m.prism(round(s1), -b, -a, '#f4f4f4', { outline1: round(s0) });
  }
  m.box(length - 0.8, 0.22, 0.7, 0, 1.12, 0, '#4b4844');
  for (const e of [-1, 1]) { m.box(1.9, 0.7, 2.3, e * (half - 2.1), 1.5, 0, '#4b4844'); m.box(1.3, 0.12, 2.9, e * (half - 0.8), 1.24, 0, '#5b5751'); }
  m.add(new THREE.CylinderGeometry(0.5, 0.5, 0.5, 12).translate(0, 4.42, 0), '#dddddd');
  for (const side of [-1, 1]) { // the platform round the hatch, and the ladder up to it
    m.box(2.2, 0.05, 0.5, 0, 4.12, side * 0.95, '#8d8a83');
    m.box(2.2, 0.05, 0.05, 0, 4.95, side * 1.2, '#c9c6bd');
    for (const x of [-1.1, 0, 1.1]) m.box(0.05, 0.85, 0.05, x, 4.54, side * 1.2, '#c9c6bd');
    for (const x of [-0.25, 0.25]) m.box(0.05, 2.9, 0.05, x, 2.7, side * 1.56, '#c9c6bd');
    for (let k = 0; k < 7; k++) m.box(0.5, 0.04, 0.04, 0, 1.5 + k * 0.4, side * 1.56, '#c9c6bd');
    m.box(long * 2, 0.05, 0.05, 0, 1.95, side * 1.55, '#c9c6bd');
  }
  return m.done();
}

/** The low car that carries containers between its wheels. */
function well() {
  const { length } = TRAIN_CONFIG.cargo.well;
  const m = new Mold(CELLS, SIZE);
  const half = length / 2;
  for (const e of [-1, 1]) {
    truck(m, e * (half - 1.9), AXLES, SMALL);
    m.prism([[-1.35, 1.05], [-1.35, 1.4], [1.35, 1.4], [1.35, 1.05]], e > 0 ? half - 4.0 : -half + 0.5, e > 0 ? half - 0.5 : -half + 4.0, '#ffffff');
    m.box(0.9, 0.24, 0.3, e * (half - 0.1), 0.88, 0, '#3a322b');
  }
  for (const side of [-1, 1]) {
    m.box(length - 6.6, 1.05, 0.14, 0, 0.92, side * 1.42, '#ffffff');
    m.box(length - 6.4, 0.12, 0.26, 0, 1.46, side * 1.42, '#e2e2e2');
    for (let x = -6.6; x <= 6.7; x += 1.65) m.box(0.12, 1.0, 0.2, x, 0.92, side * 1.44, '#cccccc');
  }
  m.box(length - 6.6, 0.1, 2.8, 0, 0.42, 0, '#8a8a8a');
  return m.done();
}

/** One metre long, to be stretched. */
function container() {
  const { high, wide } = TRAIN_CONFIG.containers;
  return new Mold(CELLS, SIZE).box(1, high, wide, 0, high / 2, 0, '#ffffff', { right: 'container', left: 'container', front: 'doors', back: 'doors', top: 'container' }).done();
}

/**
 * Track-side view of everything on rails. Each kind of car is one instanced mesh, so that a train of any length costs at
 * most seven draw calls and nothing while there is none. Returns { update(hazards, alpha, dt), glow(glows) }.
 */
export function createTrainSystem(scene, net) {
  const crossing = new CrossingView(scene, net);
  const { rail } = net;
  const { engines, cars, lights, containers } = TRAIN_CONFIG;
  const material = reflective(lambert('#ffffff', { vertexColors: true, map: drawCells() }), 0.4);
  const many = (g, stuff, count) => {
    const mesh = new THREE.InstancedMesh(g, stuff, count);
    mesh.setColorAt(0, new THREE.Color()); // it has colors from the start, or its shader would be made twice
    mesh.count = 0;
    mesh.visible = false;
    mesh.frustumCulled = false; // it is somewhere along half a mile
    mesh.castShadow = stuff === material;
    mesh.userData.moves = true;
    scene.add(mesh);
    return mesh;
  };
  const shapes = {
    'engine black': many(engine('black'), material, engines), 'engine red': many(engine('red'), material, engines),
    boxcar: many(boxcar(), material, cars), hopper: many(hopper(), material, cars), tank: many(tank(), material, cars), well: many(well(), material, cars),
    box: many(container(), material, cars * 2),
  };
  const lamps = many(new THREE.CircleGeometry(1, 12).rotateY(Math.PI / 2), glowing(new THREE.MeshBasicMaterial({ color: '#ffffff', toneMapped: false })), 4);
  const nose = TRAIN_CONFIG.engine.length / 2;
  /** On the first engine: [ahead of its middle, up, to the right, radius, which ditch light]. */
  const LAMPS = [[nose - 2.98, 4.2, -0.13, 0.1, 0], [nose - 2.98, 4.2, 0.13, 0.1, 0], [nose - 0.49, 1.7, -0.98, 0.12, 1], [nose - 0.49, 1.7, 0.98, 0.12, 2]];
  const [matrix, at, turn, size, color] = [new THREE.Matrix4(), new THREE.Vector3(), new THREE.Quaternion(), new THREE.Vector3(), new THREE.Color()];
  const [axis, up] = [new THREE.Euler(), new THREE.Vector3()];
  let clock = 0;
  let shining = [];
  const put = (mesh, tone) => { mesh.setMatrixAt(mesh.count, matrix); mesh.setColorAt(mesh.count++, color.set(tone)); };
  return {
    update(hazards, alpha, dt) {
      crossing.update(hazards, alpha, dt);
      clock += dt;
      const { trainCars, horn } = hazards;
      const all = [...Object.values(shapes), lamps];
      if (!trainCars.length && !lamps.visible) return;
      for (const mesh of all) mesh.count = 0;
      shining = [];
      for (const c of trainCars) {
        const x = c.prev.x + (c.x - c.prev.x) * alpha;
        if (x - c.length / 2 < rail.west || x + c.length / 2 > rail.east) continue; // still out of the woods, where no track is
        turn.setFromEuler(axis.set(Math.sin(clock * 2.3 + c.index * 1.7) * 0.007, -c.heading, 0)); // they rock a little
        matrix.compose(at.set(x, c.y + TRACK.rail.over, c.z), turn, size.set(1, 1, 1));
        put(shapes[c.kind === 'engine' ? `engine ${c.livery}` : c.kind], c.tone);
        c.boxes.forEach(({ long, tone }, k) => {
          up.set(0, 0.47 + k * (containers.high + 0.03), 0).applyQuaternion(turn);
          matrix.compose(at.set(x + up.x, c.y + TRACK.rail.over + up.y, c.z + up.z), turn, size.set(long, 1, 1));
          put(shapes.box, tone);
        });
        if (c.index) continue;
        const flash = horn ? 1 + (Math.floor(clock * lights.blink * 2) % 2) : 0;
        const dir = Math.cos(c.heading);
        for (const [ahead, high, right, r, ditch] of LAMPS) {
          const on = !ditch || !flash || flash === ditch;
          matrix.compose(at.set(x + dir * ahead, c.y + TRACK.rail.over + high, c.z + dir * right), turn, size.set(1, r, r));
          put(lamps, !on ? '#3a3630' : ditch ? lights.ditch : lights.head);
          if (on) shining.push([at.x, at.y, at.z, ditch, dir]);
        }
      }
      for (const mesh of all) {
        mesh.visible = mesh.count > 0;
        mesh.instanceMatrix.needsUpdate = mesh.instanceColor.needsUpdate = mesh.visible;
      }
    },
    glow(glows) {
      crossing.glow(glows);
      for (const [x, y, z, ditch, dir] of shining) glows.add(x + dir * 0.1, y, z, ditch ? lights.ditch : lights.head, ditch ? 3 : 4.5, ditch ? 1 : 1.3, dir, 0);
    },
  };
}
