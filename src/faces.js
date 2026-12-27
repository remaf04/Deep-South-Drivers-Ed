// The faces of the ten vehicles: headlights, tail lamps, grilles, bumpers and wheels, drawn on one sheet that all of them
// share. coachwork.js cuts the shapes out of the skin; what shows in them comes from here, so that detail costs no corners.
// No logos or badges. Everything is drawn in metres, just as the outlines are: a front or a back as [z, y], one half, and a
// lamp on the flank as [x, y].
import { pack } from './atlas.js';
import { OUTLINES } from './outlines.js';
import { canvasTexture } from './pictures.js';

const SCALE = 320; // px per m
const WHEEL = 192; // px across a wheel
const MARGIN = 6; // px between pictures
const SWATCH = 16; // px of a plain color

// ---------------------------------------------------------------- the pen

const boxOf = (polygons) => { const all = polygons.flat(); const [a, b] = [0, 1].map((i) => all.map((p) => p[i])); return [Math.min(...a), Math.min(...b), Math.max(...a), Math.max(...b)]; };

/** Draws in metres, y up. */
class Pen {
  constructor(ctx) { this.ctx = ctx; }

  trace(points, closed = true) {
    const { ctx } = this;
    ctx.beginPath();
    points.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y)));
    if (closed) ctx.closePath();
  }
  fill(points, color) { this.trace(points); this.ctx.fillStyle = color; this.ctx.fill(); }
  line(points, wide, color, closed = false) {
    const { ctx } = this;
    this.trace(points, closed);
    Object.assign(ctx, { lineWidth: wide, strokeStyle: color, lineJoin: 'round', lineCap: 'round' });
    ctx.stroke();
  }
  rect(x0, y0, x1, y1, color) { this.fill([[x0, y0], [x1, y0], [x1, y1], [x0, y1]], color); }
  disc(x, y, r, color) { const { ctx } = this; ctx.beginPath(); ctx.arc(x, y, r, 0, 2 * Math.PI); ctx.fillStyle = color; ctx.fill(); }
  ring(x, y, r, wide, color) { const { ctx } = this; ctx.beginPath(); ctx.arc(x, y, r, 0, 2 * Math.PI); Object.assign(ctx, { lineWidth: wide, strokeStyle: color }); ctx.stroke(); }
  /** Colors from the bottom of a shape to its top. */
  rise([, y0, , y1], ...colors) { const g = this.ctx.createLinearGradient(0, y0, 0, y1); colors.forEach((c, i) => g.addColorStop(i / (colors.length - 1), c)); return g; }
  within(points, act) { const { ctx } = this; ctx.save(); this.trace(points); ctx.clip(); act(boxOf([points])); ctx.restore(); }
}

/** The part of an outline along its top or its bottom, from the smallest u to the largest. */
function edge(polygon, top) {
  const line = [...polygon];
  const [a, b] = [line.reduce((m, p, i) => (p[0] < line[m][0] ? i : m), 0), line.reduce((m, p, i) => (p[0] > line[m][0] ? i : m), 0)];
  const walk = (step) => { const out = []; for (let i = a; ; i = (i + step + line.length) % line.length) { out.push(line[i]); if (i === b) return out; } };
  const [p, q] = [walk(1), walk(-1)];
  const mean = (l) => l.reduce((s, [, y]) => s + y, 0) / l.length;
  return (mean(p) > mean(q)) === top ? p : q;
}
const moved = (line, dx, dy) => line.map(([x, y]) => [x + dx, y + dy]);

// ---------------------------------------------------------------- what the faces are made of

const OPEN = '#050607', SMOKE = '#12161a';
/** A hollow: dark, with the shadow of its upper edge in it and the light on its lower one. */
function hollow(p, shape, color = OPEN, act = () => {}) {
  p.line(shape, 0.016, color, true); // a little over its edge, so that no paint shows from afar
  p.fill(shape, color);
  p.within(shape, (box) => {
    act(box);
    p.line(shape, 0.05, 'rgba(0,0,0,0.3)', true);
    p.line(shape, 0.024, 'rgba(0,0,0,0.45)', true);
    p.line(moved(edge(shape, false), 0, 0.002), 0.007, 'rgba(150,160,168,0.5)');
  });
}
const metal = (p, shape, [low, middle, high] = ['#6d757b', '#d8dde0', '#a4abb0']) => {
  p.line(shape, 0.016, middle, true);
  p.within(shape, (box) => {
    p.fill(shape, p.rise(box, low, middle, high, '#eef1f3'));
    p.line(shape, 0.008, 'rgba(60,66,72,0.8)', true);
  });
};
const plastic = (p, shape, colors = ['#0f1112', '#1e2123', '#2b2e31']) => {
  p.line(shape, 0.016, colors[1], true);
  p.within(shape, (box) => { p.fill(shape, p.rise(box, ...colors)); p.line(edge(shape, true), 0.008, 'rgba(120,126,132,0.35)'); });
};

const honeycomb = (p, box, size = 0.034, color = '#4b5258') => {
  const [x0, y0, x1, y1] = box;
  const [w, h] = [size * 1.5, size * 0.88];
  for (let i = Math.floor(x0 / w); i * w < x1 + size; i++) { // from the middle of the car outward alike
    for (let y = y0 - h + (i % 2 ? h / 2 : 0); y < y1 + h; y += h) {
      const x = i * w;
      p.line(Array.from({ length: 6 }, (_, k) => [x + (size / 2) * Math.cos((k * Math.PI) / 3) * 1.06, y + (size / 2) * Math.sin((k * Math.PI) / 3) * 0.98]), 0.0055, color, true);
    }
  }
};
const mesh = (p, [x0, y0, x1, y1], size = 0.04, color = '#434a50') => {
  const tall = y1 - y0;
  for (let x = x0 - tall * 2; x < x1 + tall * 2; x += size) for (const way of [-1, 1]) p.line([[x, y0], [x + way * tall * 1.7, y1]], 0.006, color);
};
/** Bars across: dark ones with light on their upper edge, or chrome. */
const slats = (p, [x0, y0, x1, y1], count, color = '#33393e', wide = 0.4) => {
  const step = (y1 - y0) / count;
  for (let i = 0; i < count; i++) {
    const y = y0 + step * (i + 0.5);
    p.rect(x0 - 0.1, y - (step * wide) / 2, x1 + 0.1, y + (step * wide) / 2, color);
    p.rect(x0 - 0.1, y + (step * wide) / 2 - 0.004, x1 + 0.1, y + (step * wide) / 2, 'rgba(255,255,255,0.35)');
  }
};
const posts = (p, [x0, y0, x1, y1], step, color = '#23282c') => { for (let x = x0 + step / 2; x < x1; x += step) p.rect(x - 0.005, y0, x + 0.005, y1, color); };

/** The body of a headlight: a dark hollow behind clear plastic, with a silver rim along its foot. */
function housing(p, shape, act) {
  p.line(shape, 0.014, '#0a0c0e', true);
  p.within(shape, (box) => {
    p.fill(shape, p.rise(box, '#2a3138', '#171b20', '#0b0d10'));
    act(box);
    p.line(shape, 0.012, '#07090a', true);
    p.line(moved(edge(shape, true), 0, -0.008), 0.003, 'rgba(190,205,215,0.55)');
  });
}
function projector(p, x, y, r) {
  p.disc(x, y, r * 1.28, '#07090b');
  p.ring(x, y, r * 1.14, r * 0.2, '#b9c2c8');
  p.disc(x, y, r * 0.96, '#1b242c');
  p.disc(x, y, r * 0.82, '#5d7486');
  p.disc(x, y - r * 0.12, r * 0.6, '#c4d6e2');
  p.disc(x - r * 0.18, y + r * 0.3, r * 0.26, '#ffffff');
}
/** A square lens, as lamps of many small ones have. */
function cube(p, x, y, w, h = w) {
  p.rect(x - w / 2 - 0.006, y - h / 2 - 0.006, x + w / 2 + 0.006, y + h / 2 + 0.006, '#6f7a82');
  p.rect(x - w / 2, y - h / 2, x + w / 2, y + h / 2, '#93a8b6');
  p.rect(x - w * 0.36, y - h * 0.36, x + w * 0.36, y + h * 0.36, '#e6eff5');
}
const strip = (p, line, wide = 0.016) => { p.line(line, wide + 0.01, '#3b444b'); p.line(line, wide, '#f7fafc'); };
function bowl(p, x0, y0, x1, y1) { // a reflector
  p.rect(x0, y0, x1, y1, p.rise([0, y0, 0, y1], '#5a646b', '#aeb8be', '#dfe6ea'));
  for (let k = 1; k < 4; k++) p.rect(x0 + ((x1 - x0) * k) / 4 - 0.002, y0, x0 + ((x1 - x0) * k) / 4 + 0.002, y1, 'rgba(30,38,44,0.6)');
}
const amber = (p, shape) => { p.fill(shape, '#c96d14'); p.within(shape, ([x0, y0, x1, y1]) => { for (let y = y0; y < y1; y += 0.014) p.rect(x0, y, x1, y + 0.005, '#f0a040'); }); };

/** The body of a tail lamp: red plastic with fine ribs. */
function redGlass(p, shape, act = () => {}, [low, high] = ['#8a0c12', '#d01a20']) {
  p.line(shape, 0.014, '#14090a', true);
  p.within(shape, (box) => {
    p.fill(shape, p.rise(box, low, high, '#a01016'));
    for (let y = box[1]; y < box[3]; y += 0.016) p.rect(box[0], y, box[2], y + 0.004, 'rgba(60,0,4,0.35)');
    act(box);
    p.line(shape, 0.01, '#18080a', true);
    p.line(moved(edge(shape, true), 0, -0.009), 0.003, 'rgba(255,190,190,0.4)');
  });
}
const led = (p, line, wide = 0.018) => { p.line(line, wide + 0.014, '#4a070b'); p.line(line, wide, '#f0262a'); p.line(line, wide * 0.35, '#ff8a80'); };
const clear = (p, shape) => { p.fill(shape, '#c5ccd0'); p.within(shape, (box) => { p.fill(shape, p.rise(box, '#8f999f', '#e3e8ea', '#b5bec3')); for (let x = box[0]; x < box[2]; x += 0.018) p.rect(x, box[1], x + 0.003, box[3], 'rgba(90,100,106,0.5)'); }); };
const smoked = (p, shape) => { p.fill(shape, '#1c0709'); p.within(shape, (box) => p.fill(shape, p.rise(box, '#120506', '#3a0b0f', '#1a0608'))); };

/** A fog lamp in its pocket. */
const fog = (p, x, y, r = 0.034) => { p.disc(x, y, r * 1.35, '#24292d'); p.ring(x, y, r * 1.1, r * 0.2, '#8a949b'); p.disc(x, y, r, '#cfdbe2'); p.disc(x - r * 0.2, y + r * 0.25, r * 0.4, '#ffffff'); };
/** A plate of bare metal under the bumper, with dark grooves. */
const skid = (p, wide, y0, y1) => {
  const shape = [[-wide, y1], [wide, y1], [wide * 0.86, y0], [-wide * 0.86, y0]];
  p.fill(shape, p.rise([0, y0, 0, y1], '#737b81', '#b4bbc0', '#8d959a'));
  for (const z of [0.25, 0.6]) for (const s of [-1, 1]) p.rect(s * wide * z - 0.012, y0 + 0.015, s * wide * z + 0.012, y1 - 0.02, '#3a4045');
  p.line(shape, 0.006, '#15181a', true);
};
const plateFrame = (p, y) => { p.rect(-0.2, y - 0.105, 0.2, y + 0.1, '#0b0d0e'); p.rect(-0.182, y - 0.088, 0.182, y + 0.088, '#23272a'); };

// ---------------------------------------------------------------- one by one

/**
 * front and back: what is in their shapes, by the names in outlines.js, each a list like theirs; anything left out is drawn
 * plainly. headside and tailside: on the flank; what is not given goes on in the manner of its class.
 */
const FACES = {
  'ford-f150': {
    front: {
      head: [(p, s) => housing(p, s, () => { // a bracket of light round two lamps
        projector(p, 0.79, 1.13, 0.036); cube(p, 0.685, 1.145, 0.07, 0.046); cube(p, 0.79, 0.945, 0.075, 0.05);
        strip(p, [[0.59, 1.176], [0.846, 1.186], [0.85, 0.915], [0.745, 0.902]]);
        amber(p, [[0.872, 1.1], [0.9, 1.1], [0.9, 1.0], [0.872, 1.0]]);
      })],
      chrome: [(p, s) => { metal(p, s, ['#8b9399', '#e6eaec', '#b8bfc4']); p.line([[0, 1.0], [0.7, 1.0]], 0.006, '#7b848a'); }, (p, s) => { metal(p, s); p.rect(-1.1, 0.735, 1.1, 0.745, '#8b9399'); }],
      black: [(p, s) => hollow(p, s, OPEN, (b) => { slats(p, b, 3, '#8f979d', 0.3); posts(p, b, 0.09, '#5b6268'); }), (p, s) => hollow(p, s, OPEN, (b) => { slats(p, b, 3, '#8f979d', 0.3); posts(p, b, 0.09, '#5b6268'); }), (p, s) => hollow(p, s),
        (p, s) => hollow(p, s, OPEN, (b) => { slats(p, b, 3, '#23282c'); posts(p, b, 0.16, '#33393e'); }), (p, s) => hollow(p, s, '#0d0f11', () => fog(p, 0.705, 0.658, 0.036))],
      dark: [(p, s) => { plastic(p, s); skid(p, 0.36, 0.355, 0.425); }],
    },
    back: { // an upright bracket of light round a clear foot
      tail: [(p, s) => redGlass(p, s, () => { smoked(p, [[0.832, 1.17], [0.92, 1.17], [0.92, 1.02], [0.832, 1.02]]); led(p, [[0.835, 1.195], [0.93, 1.195], [0.93, 0.905]], 0.02); clear(p, [[0.814, 1.002], [0.895, 1.002], [0.895, 0.916], [0.814, 0.916]]); })],
      chrome: [(p, s) => metal(p, s)], dark: [(p, s) => { plastic(p, s); for (let z = 0.02; z < 0.95; z += 0.035) p.rect(z, 0.738, z + 0.014, 0.768, '#3a3f43'); plateFrame(p, 0.651); }],
      black: [(p, s) => hollow(p, s, '#0b0d0e', () => p.rect(-0.1, 1.3, 0.1, 1.345, '#c3c9cd'))],
    },
  },
  'chevrolet-silverado-1500': {
    front: { // two lamps, one above the other, between bars of chrome
      head: [[1.145, 0.034], [0.95, 0.036]].map(([y, r], i) => (p, s) => housing(p, s, () => {
        bowl(p, 0.665, y - 0.034, 0.735, y + 0.034); projector(p, 0.8, y, r);
        strip(p, i ? [[0.665, 0.992], [0.87, 0.992]] : [[0.665, 1.108], [0.87, 1.108]], 0.011);
        amber(p, [[0.914, y - 0.05], [0.94, y - 0.05], [0.94, y + 0.05], [0.914, y + 0.05]]);
      })),
      chrome: [(p, s) => { metal(p, s, ['#939ba1', '#eceff1', '#c0c7cb']); p.line([[0, 1.045], [0.96, 1.045]], 0.005, '#6d757b'); }, (p, s) => { metal(p, s); hollow(p, [[0.72, 0.71], [0.88, 0.71], [0.88, 0.6], [0.72, 0.6]], '#0d0f11', () => fog(p, 0.8, 0.655, 0.038)); }],
      black: [(p, s) => hollow(p, s, OPEN, (b) => slats(p, b, 3, '#c3c9cd', 0.3)), (p, s) => hollow(p, s, OPEN, (b) => slats(p, b, 3, '#c3c9cd', 0.3)), (p, s) => hollow(p, s, OPEN, (b) => { mesh(p, b, 0.05, '#2f353a'); }), (p, s) => hollow(p, s, OPEN, () => p.rect(0.38, 0.495, 0.5, 0.52, '#3f464b'))],
      dark: [(p, s) => { plastic(p, s); skid(p, 0.4, 0.32, 0.44); }],
    },
    back: { // two red squares with a clear one between
      tail: [(p, s) => redGlass(p, s, () => { for (const y of [1.235, 1.02]) { smoked(p, [[0.868, y - 0.06], [0.97, y - 0.06], [0.97, y + 0.06], [0.868, y + 0.06]]); led(p, [[0.884, y - 0.042], [0.958, y - 0.042], [0.958, y + 0.042], [0.884, y + 0.042], [0.884, y - 0.042]], 0.014); } clear(p, [[0.865, 1.155], [0.99, 1.155], [0.99, 1.1], [0.865, 1.1]]); })],
      chrome: [(p, s) => { metal(p, s); p.rect(-0.62, 0.73, 0.62, 0.765, '#1b1e20'); for (let z = -0.6; z < 0.6; z += 0.035) p.rect(z, 0.735, z + 0.014, 0.76, '#3a3f43'); plateFrame(p, 0.65); }],
      black: [(p, s) => hollow(p, s, '#0b0d0e', () => p.rect(-0.1, 1.235, 0.1, 1.28, '#2b3034'))],
    },
  },
  'ram-1500': {
    front: {
      head: [(p, s) => housing(p, s, () => { projector(p, 0.76, 1.03, 0.03); cube(p, 0.67, 1.045, 0.055, 0.042); cube(p, 0.85, 1.025, 0.05, 0.05); strip(p, [[0.625, 1.083], [0.915, 1.076], [0.922, 0.998]], 0.013); amber(p, [[0.948, 1.08], [0.98, 1.08], [0.98, 0.985], [0.948, 0.985]]); })],
      chrome: [(p, s) => metal(p, s, ['#8b9399', '#e6eaec', '#b8bfc4']), (p, s) => metal(p, s)],
      black: [(p, s) => hollow(p, s, OPEN, (b) => { honeycomb(p, b, 0.06, '#565e64'); p.rect(-0.6, 0.935, 0.6, 0.965, '#23282c'); }), (p, s) => hollow(p, s, OPEN, (b) => mesh(p, b, 0.045, '#33393e')), (p, s) => hollow(p, s, '#0d0f11', () => cube(p, 0.865, 0.583, 0.12, 0.034)), (p, s) => hollow(p, s, OPEN, () => p.rect(0.48, 0.462, 0.62, 0.485, '#3f464b'))],
      dark: [(p, s) => { plastic(p, s); skid(p, 0.34, 0.315, 0.4); }],
    },
    back: {
      tail: [(p, s) => redGlass(p, s, () => { smoked(p, [[0.87, 1.31], [0.96, 1.31], [0.975, 1.05], [0.875, 1.05]]); clear(p, [[0.88, 1.2], [0.96, 1.2], [0.965, 1.13], [0.88, 1.13]]); led(p, [[0.872, 1.325], [0.965, 1.322], [0.995, 1.025], [0.872, 1.018]], 0.018); })],
      chrome: [(p, s) => { metal(p, s); plateFrame(p, 0.659); }], dark: [(p, s) => { plastic(p, s); for (let z = -0.8; z < 0.8; z += 0.035) p.rect(z, 0.76, z + 0.014, 0.83, '#3a3f43'); }],
      black: [(p, s) => hollow(p, s, '#0b0d0e', () => p.rect(-0.09, 1.355, 0.09, 1.385, '#c3c9cd'))],
    },
  },
  'toyota-camry': {
    front: {
      head: [(p, s) => housing(p, s, () => { projector(p, 0.75, 0.728, 0.034); projector(p, 0.655, 0.7, 0.026); for (const k of [0, 1, 2]) strip(p, [[0.5 + k * 0.03, 0.615 + k * 0.024], [0.6 + k * 0.03, 0.65 + k * 0.024]], 0.008); strip(p, [[0.6, 0.632], [0.74, 0.683], [0.83, 0.71]], 0.009); amber(p, [[0.843, 0.77], [0.87, 0.77], [0.87, 0.725], [0.843, 0.725]]); })],
      black: [(p, s) => hollow(p, s, '#0a0c0d', (b) => { slats(p, b, 3, '#2b3035', 0.3); p.line(moved(edge(s, false), 0, 0.012), 0.014, '#8d969c'); }), (p, s) => hollow(p, s, OPEN, (b) => { mesh(p, b, 0.045); p.rect(-0.6, 0.4, 0.6, 0.418, '#2b3035'); }), (p, s) => hollow(p, s, '#0a0c0d', (b) => { mesh(p, b, 0.045, '#30363b'); p.rect(0.66, 0.262, 0.84, 0.29, '#dfe8ed'); })],
      dark: [(p, s) => { plastic(p, s); p.line(moved(edge(s, true), 0, -0.02), 0.012, '#aab2b7'); }],
    },
    back: {
      tail: [(p, s) => redGlass(p, s, () => { clear(p, [[0.47, 0.9], [0.74, 0.9], [0.72, 0.862], [0.45, 0.862]]); led(p, [[0.37, 0.9], [0.4, 0.915], [0.785, 0.912], [0.785, 0.83], [0.43, 0.82]], 0.014); })],
      dark: [(p, s) => { plastic(p, s); p.rect(-0.35, 0.27, 0.35, 0.285, '#3a4045'); }], black: [(p, s) => hollow(p, s)],
    },
  },
  'honda-civic': {
    front: { // slim, with upright fins of light
      head: [(p, s) => housing(p, s, () => { for (let k = 0; k < 8; k++) p.fill([[0.475 + k * 0.038, 0.63 + k * 0.004], [0.5 + k * 0.038, 0.632 + k * 0.004], [0.488 + k * 0.038, 0.7], [0.463 + k * 0.038, 0.7]], k % 2 ? '#b9c6ce' : '#eef4f7'); strip(p, [[0.42, 0.695], [0.49, 0.712], [0.79, 0.727]], 0.009); amber(p, [[0.822, 0.71], [0.86, 0.71], [0.86, 0.655], [0.822, 0.655]]); })],
      black: [(p, s) => hollow(p, s, '#0a0c0d', (b) => slats(p, b, 5, '#272c30', 0.4)), (p, s) => hollow(p, s, OPEN, (b) => honeycomb(p, b, 0.05, '#40474d')), (p, s) => hollow(p, s, '#0b0d0e', () => fog(p, 0.75, 0.385, 0.026))],
      dark: [(p, s) => plastic(p, s)],
    },
    back: { // a red hook over dark glass
      tail: [(p, s) => redGlass(p, s, () => { smoked(p, [[0.42, 0.835], [0.7, 0.835], [0.72, 0.775], [0.6, 0.77]]); led(p, [[0.3, 0.873], [0.4, 0.893], [0.765, 0.92], [0.785, 0.86], [0.752, 0.782]], 0.017); clear(p, [[0.6, 0.846], [0.71, 0.846], [0.71, 0.815], [0.6, 0.815]]); })],
      dark: [(p, s) => plastic(p, s)],
    },
  },
  'honda-accord': {
    front: { // a row of small lenses over a line of light, and a dark wing across
      head: [(p, s) => housing(p, s, () => { for (let k = 0; k < 6; k++) cube(p, 0.52 + k * 0.05, 0.624 + k * 0.012, 0.034, 0.034 + k * 0.002); strip(p, [[0.465, 0.578], [0.59, 0.588], [0.83, 0.684]], 0.012); amber(p, [[0.838, 0.725], [0.87, 0.725], [0.87, 0.68], [0.838, 0.68]]); })],
      black: [(p, s) => hollow(p, s, OPEN, (b) => { slats(p, b, 7, '#30363b', 0.42); p.rect(-0.5, 0.585, 0.5, 0.612, '#5d666c'); }), (p, s) => hollow(p, s, '#0b0d0e', () => { strip(p, [[0.6, 0.345], [0.79, 0.352]], 0.012); p.line([[0.56, 0.392], [0.83, 0.408]], 0.008, '#8d969c'); })],
      dark: [(p, s) => plastic(p, s)],
    },
    back: { // claws that reach in from the corner
      tail: [(p, s) => redGlass(p, s, () => { clear(p, [[0.46, 0.89], [0.69, 0.9], [0.69, 0.845], [0.54, 0.838]]); led(p, [[0.39, 0.918], [0.56, 0.925], [0.72, 0.922], [0.72, 0.82], [0.56, 0.78], [0.44, 0.746]], 0.019); led(p, [[0.8, 0.915], [0.81, 0.82], [0.765, 0.785]], 0.014); })],
      dark: [(p, s) => plastic(p, s), (p, s) => plastic(p, s)],
    },
  },
  'toyota-corolla': {
    front: { // a hook of light round the outer lamp
      head: [(p, s) => housing(p, s, () => { projector(p, 0.665, 0.693, 0.03); for (const k of [0, 1, 2]) cube(p, 0.43 + k * 0.066, 0.672 + k * 0.008, 0.036, 0.03); strip(p, [[0.74, 0.735], [0.738, 0.64], [0.668, 0.588]], 0.016); amber(p, [[0.757, 0.75], [0.79, 0.75], [0.79, 0.69], [0.757, 0.69]]); })],
      black: [(p, s) => hollow(p, s, OPEN, (b) => honeycomb(p, b, 0.044, '#454c52')), (p, s) => hollow(p, s, OPEN, (b) => { honeycomb(p, b, 0.044, '#33393e'); p.rect(0.6, 0.385, 0.79, 0.41, '#dfe8ed'); })],
      dark: [(p, s) => plastic(p, s), (p, s) => plastic(p, s)],
    },
    back: {
      tail: [(p, s) => redGlass(p, s, () => { clear(p, [[0.43, 0.885], [0.575, 0.905], [0.575, 0.852], [0.48, 0.852]]); led(p, [[-0.1, 0.926], [0.345, 0.926], [0.42, 0.942], [0.72, 0.952], [0.742, 0.905], [0.61, 0.85]], 0.012); })],
      dark: [(p, s) => plastic(p, s)], deep: [(p, s) => hollow(p, s, '#0a0c0d')],
    },
  },
  'toyota-rav4': {
    front: {
      head: [(p, s) => housing(p, s, () => { projector(p, 0.735, 0.955, 0.034); projector(p, 0.64, 0.935, 0.028); strip(p, [[0.5, 0.932], [0.63, 0.968], [0.79, 1.022]], 0.01); strip(p, [[0.55, 0.912], [0.715, 0.878]], 0.009); amber(p, [[0.8, 1.01], [0.83, 1.01], [0.83, 0.95], [0.8, 0.95]]); })],
      black: [(p, s) => { hollow(p, s, OPEN, (b) => honeycomb(p, b, 0.062, '#4b5258')); p.line(s.slice(1, 4), 0.014, '#aab2b7'); }, (p, s) => hollow(p, s), (p, s) => hollow(p, s, '#0b0d0e', () => strip(p, [[0.775, 0.725], [0.79, 0.62]], 0.014))],
      dark: [(p, s) => { plastic(p, s); skid(p, 0.42, 0.225, 0.32); }], deep: [(p, s) => hollow(p, s, OPEN, (b) => slats(p, b, 4, '#262b2f'))],
    },
    back: {
      tail: [(p, s) => redGlass(p, s, () => { clear(p, [[0.43, 1.148], [0.69, 1.148], [0.71, 1.105], [0.45, 1.108]]); led(p, [[0.35, 1.185], [0.39, 1.202], [0.715, 1.2], [0.77, 1.083], [0.45, 1.085]], 0.014); })],
      dark: [(p, s) => { plastic(p, s); skid(p, 0.36, 0.36, 0.44); }], deep: [(p, s) => hollow(p, s, '#0b0d0e')], black: [(p, s) => { hollow(p, s, '#0b0d0e'); p.rect(-0.4, 1.163, 0.4, 1.176, '#aab2b7'); }],
    },
  },
  'honda-cr-v': {
    front: { // five blocks of light under a bright brow
      head: [(p, s) => housing(p, s, () => { for (let k = 0; k < 5; k++) { p.fill([[0.52 + k * 0.05, 0.842 + k * 0.012], [0.556 + k * 0.05, 0.848 + k * 0.012], [0.556 + k * 0.05, 0.89 + k * 0.012], [0.52 + k * 0.05, 0.884 + k * 0.012]], '#e6eff5'); } strip(p, [[0.48, 0.872], [0.61, 0.908], [0.79, 0.965]], 0.012); amber(p, [[0.8, 0.95], [0.83, 0.95], [0.83, 0.9], [0.8, 0.9]]); })],
      black: [(p, s) => { hollow(p, s, OPEN, (b) => honeycomb(p, b, 0.072, '#454c52')); p.line(s.slice(2, 6), 0.01, '#8d969c'); }, (p, s) => hollow(p, s)],
      dark: [(p, s) => plastic(p, s)], deep: [(p, s) => hollow(p, s, OPEN, (b) => { slats(p, b, 3, '#262b2f'); })], chrome: [(p, s) => metal(p, s, ['#737b81', '#b4bbc0', '#8d959a'])],
    },
    back: { // up the pillar, and a hook inward at the foot
      tail: [(p, s) => redGlass(p, s, () => { clear(p, [[0.66, 1.145], [0.76, 1.13], [0.74, 1.085], [0.66, 1.09]]); smoked(p, [[0.36, 1.095], [0.62, 1.1], [0.62, 1.062], [0.36, 1.062]]); led(p, [[0.635, 1.42], [0.705, 1.18], [0.805, 1.11], [0.79, 1.05], [0.35, 1.052]], 0.016); }, ['#a01016', '#c8181e'])],
      dark: [(p, s) => plastic(p, s)], deep: [(p, s) => { hollow(p, s, '#0b0d0e'); skid(p, 0.3, 0.34, 0.4); }],
    },
  },
  'chevrolet-equinox': {
    front: {
      head: [(p, s) => housing(p, s, () => { projector(p, 0.71, 0.875, 0.036); projector(p, 0.605, 0.845, 0.03); strip(p, [[0.49, 0.782], [0.56, 0.772], [0.77, 0.848]], 0.012); amber(p, [[0.774, 0.93], [0.8, 0.93], [0.8, 0.86], [0.774, 0.86]]); })],
      chrome: [(p, s) => metal(p, s, ['#8b9399', '#eef1f3', '#b8bfc4'])],
      black: [(p, s) => hollow(p, s, OPEN, (b) => { slats(p, b, 4, '#c3c9cd', 0.24); }), (p, s) => hollow(p, s, '#0a0c0d', (b) => mesh(p, b, 0.03, '#33393e'))],
      dark: [(p, s) => { plastic(p, s); skid(p, 0.4, 0.23, 0.3); }], deep: [(p, s) => hollow(p, s, OPEN, (b) => { slats(p, b, 4, '#2b3035'); posts(p, b, 0.08, '#33393e'); })],
      fog: [(p, s) => { metal(p, s); hollow(p, s.map(([z, y]) => [0.768 + (z - 0.768) * 0.78, 0.53 + (y - 0.53) * 0.78]), '#0d0f11', () => fog(p, 0.77, 0.525, 0.03)); }],
    },
    back: {
      tail: [(p, s) => redGlass(p, s, () => { clear(p, [[0.47, 1.055], [0.6, 1.09], [0.59, 1.04], [0.49, 1.025]]); led(p, [[0.44, 1.045], [0.52, 1.1], [0.78, 1.132], [0.8, 1.03], [0.64, 1.025]], 0.014); })],
      dark: [(p, s) => plastic(p, s)], deep: [(p, s) => hollow(p, s, '#0b0d0e')], chrome: [(p, s) => metal(p, s)],
    },
  },
};

/** The lamp on the flank: the same glass going on, a line of light, and a sliver of amber at its end. */
function headside(p, shape) {
  const [x0, y0, x1, y1] = boxOf([shape]);
  const tall = y1 - y0 > (x1 - x0) * 0.6;
  housing(p, shape, () => {
    strip(p, moved(edge(shape, !tall), 0, tall ? 0.03 : -0.024), 0.01);
    const wide = tall ? 0.026 : 0.03;
    const at = tall ? x0 + 0.02 : x0 + (x1 - x0) * 0.2;
    const top = tall ? y1 - 0.06 : y1;
    amber(p, [[at, tall ? y0 + 0.06 : y0], [at + wide, tall ? y0 + 0.06 : y0], [at + wide, top], [at, top]]);
  });
}
function tailside(p, shape) {
  const [x0, y0, x1, y1] = boxOf([shape]);
  const tall = y1 - y0 > (x1 - x0);
  redGlass(p, shape, () => {
    if (tall) led(p, [[x0 + (x1 - x0) * 0.5, y1 - 0.03], [x0 + (x1 - x0) * 0.5, y0 + 0.03]], 0.016);
    else led(p, moved(edge(shape, true), 0, -0.03), 0.014);
    if (!tall) p.rect(x0 + (x1 - x0) * 0.66, y0, x0 + (x1 - x0) * 0.72, y1, '#5a070b');
  });
}

// ---------------------------------------------------------------- wheels

const [HUB, RIM] = [0.09, 0.7]; // where spokes begin and end, as shares of the wheel
/**
 * The spokes of a wheel in shares of its radius, each [[x, y] x 4]: at the hub from right to left, then at the rim from left to
 * right. spokes: [how many, how wide, how far a pair leans apart at the rim or 0 for single ones, how much wider at the rim].
 */
export function spokesOf([many, broad, lean, flare = 1]) {
  const out = [];
  for (let k = 0; k < many; k++) {
    for (const way of lean ? [-1, 1] : [0]) {
      const turn = (k / many) * 2 * Math.PI;
      const at = (tilt, up, side) => { const a = turn + tilt; return [side * Math.cos(a) - up * Math.sin(a), side * Math.sin(a) + up * Math.cos(a)]; };
      const [w0, w1] = [broad * 0.5 * (2 - flare), broad * 0.5 * flare];
      out.push([at(way * lean * 0.35, HUB, w0), at(way * lean * 0.35, HUB, -w0), at(way * lean, RIM, -w1), at(way * lean, RIM, w1)]);
    }
  }
  return out;
}
/** A whole wheel seen from its side, for vehicles too far off to have real spokes. */
function wheelFace(p, spokes, dark) {
  p.rect(-1.1, -1.1, 1.1, 1.1, '#141517');
  p.ring(0, 0, 0.86, 0.02, '#26282a');
  p.disc(0, 0, 0.73, '#c3c9cd');
  p.disc(0, 0, 0.665, '#0b0c0d');
  p.disc(0, 0, 0.5, '#565c61'); // the brake behind
  p.ring(0, 0, 0.3, 0.05, '#2b2f32');
  p.fill([[-0.56, 0.1], [-0.38, 0.06], [-0.3, 0.32], [-0.44, 0.42]], '#3a3f43');
  for (const spoke of spokes) {
    p.line(spoke, 0.03, '#1b1e20', true);
    p.fill(spoke, dark ? '#9aa2a7' : '#d3d8db');
    const mid = (i, j) => [(spoke[i][0] + spoke[j][0]) / 2, (spoke[i][1] + spoke[j][1]) / 2];
    p.line([mid(0, 1), mid(2, 3)], 0.012, '#eef1f3');
  }
  p.disc(0, 0, 0.17, dark ? '#8d959a' : '#c3c9cd');
  p.disc(0, 0, 0.1, '#2b2f32');
}
/** A piece of tread as wide as the tire: grooves round it and blocks across. */
function tread(ctx, w, h) {
  ctx.fillStyle = '#1b1c1d';
  ctx.fillRect(0, 0, w, h);
  ctx.fillStyle = '#060606';
  for (const x of [0.22, 0.42, 0.58, 0.78]) ctx.fillRect(x * w - 2, 0, 4, h);
  for (const [x, y] of [[0, 0.1], [0.24, 0.35], [0.6, 0.2], [0.8, 0.5], [0, 0.6], [0.24, 0.85], [0.6, 0.7], [0.44, 0.5]]) ctx.fillRect(x * w, y * h, w * 0.18, 3);
}

// ---------------------------------------------------------------- the sheet

/** Plain colors: for paint and trim, which have colors of their own, and for lamps without a picture. */
const COLORS = { white: '#ffffff', head: '#dfe6ea', brake: '#b3151b', turn: '#c96d14' };

let sheet = null;
/** Where everything is, worked out when it is first asked for: { size: [w, h], cells: name -> { box, x, y, w, h } }, box in metres. */
function layout() {
  if (sheet) return sheet;
  const cells = {};
  for (const [id, { front, back, side }] of Object.entries(OUTLINES)) {
    const all = (face) => Object.keys(FACES[id][face === front ? 'front' : 'back']).flatMap((k) => face[k] ?? []);
    for (const [name, box] of [['front', boxOf(all(front))], ['back', boxOf([...all(back), [[0, back.plate - 0.11], [0.2, back.plate + 0.11]]])], ['headside', boxOf([side.headside])], ['tailside', boxOf([side.tailside])]]) {
      const [x0, y0, x1, y1] = box.map((n, i) => n + (i < 2 ? -0.02 : 0.02));
      cells[`${id}|${name}`] = { box: [x0, y0, x1, y1], w: Math.ceil((x1 - x0) * SCALE), h: Math.ceil((y1 - y0) * SCALE) };
    }
    cells[`${id}|wheel`] = { box: [-1.04, -1.04, 1.04, 1.04], w: WHEEL, h: WHEEL };
  }
  cells.tread = { box: [0, 0, 1, 1], w: 64, h: 48 };
  for (const name of Object.keys(COLORS)) cells[name] = { box: [0, 0, 1, 1], w: SWATCH, h: SWATCH };
  const names = Object.keys(cells);
  const { spots, pages } = pack(names.map((n) => [cells[n].w, cells[n].h]), { margin: MARGIN });
  names.forEach((n, i) => Object.assign(cells[n], { x: spots[i].x, y: spots[i].y }));
  if (pages.length > 1) throw new Error('The faces of the vehicles do not fit on one sheet');
  sheet = { size: pages[0], cells };
  return sheet;
}

/** For a picture of the sheet: (a, b) in its own measures -> [u, v]. */
export function chartOf(name) {
  const { size: [W, H], cells } = layout();
  const { box: [x0, y0, x1, y1], x, y, w, h } = cells[name];
  return (a, b) => [(x + ((a - x0) / (x1 - x0)) * w) / W, 1 - (y + ((y1 - b) / (y1 - y0)) * h) / H];
}
/** The middle of a plain color, for every corner of what it is on. */
export const swatch = (name) => chartOf(name)(0.5, 0.5);

/** How a vehicle has its pictures: like the one whose outlines it takes. spokes: of its wheels; dark: the metal of them. */
let wheels = {};
export const setWheels = (looks) => { wheels = looks; };

let map = null;
/** The sheet itself, drawn once and shared by every material. */
export function facesMap() {
  if (map) return map;
  const { size: [W, H], cells } = layout();
  map = canvasTexture(W, H, (ctx) => {
    ctx.fillStyle = '#0b0c0d';
    ctx.fillRect(0, 0, W, H);
    for (const [name, { box: [x0, y0, x1, y1], x, y, w, h }] of Object.entries(cells)) {
      ctx.save();
      ctx.beginPath();
      ctx.rect(x - MARGIN + 1, y - MARGIN + 1, w + 2 * MARGIN - 2, h + 2 * MARGIN - 2);
      ctx.clip();
      const [id, part] = name.split('|');
      if (COLORS[name]) { ctx.fillStyle = COLORS[name]; ctx.fillRect(x - MARGIN, y - MARGIN, w + 2 * MARGIN, h + 2 * MARGIN); }
      else if (name === 'tread') { ctx.translate(x, y); tread(ctx, w, h); }
      else {
        const [sx, sy] = [w / (x1 - x0), h / (y1 - y0)];
        const draw = (way) => {
          ctx.save();
          ctx.transform(way * sx, 0, 0, -sy, x - x0 * sx, y + y1 * sy);
          paintCell(new Pen(ctx), id, part);
          ctx.restore();
        };
        if (part === 'front' || part === 'back') draw(-1); // what of the other half shows beyond the middle
        draw(1);
      }
      ctx.restore();
    }
  });
  map.anisotropy = 4; // sharp enough at a slant, and far cheaper than more on a street full of cars
  map.userData.shared = true;
  return map;
}

/** Both halves of a shape that reaches the middle, as one, so that no line runs down there. */
const entire = (shape) => (Math.abs(shape[0][0]) + Math.abs(shape.at(-1)[0]) < 0.02 ? [...shape, ...[...shape].reverse().map(([z, y]) => [-z, y])] : shape);
const ORDER = ['dark', 'chrome', 'black', 'deep', 'fog', 'head', 'tail'];
function paintCell(p, id, part) {
  const outline = OUTLINES[id];
  if (part === 'wheel') { const { spokes, dark } = wheels[id]; wheelFace(p, spokesOf(spokes), dark); return; }
  if (part === 'headside') { headside(p, outline.side.headside); return; }
  if (part === 'tailside') { tailside(p, outline.side.tailside); return; }
  for (const name of ORDER) (FACES[id][part][name] ?? []).forEach((draw, i) => { if (outline[part][name]?.[i]) draw(p, entire(outline[part][name][i])); });
  if (part === 'back' && !['ford-f150', 'chevrolet-silverado-1500', 'ram-1500'].includes(id)) plateFrame(p, outline.back.plate);
}

/** Which shapes of a face have a picture. */
export const pictured = (id, part) => new Set(Object.keys(FACES[id][part]));
