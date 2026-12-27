// The dashboard screen: a page of directions and a page for the radio, and which one is on show. The
// reverse camera lies over both. Draws on any canvas; it knows nothing of the car or the sound.
import { drawSide, PLAIN, SIDE } from './screens.js';
import { DIAL, OFF, stationOf } from './songs.js';

const SHOW = 5; // s that a new station stays on the screen before the directions come back
const TAB = 0.18; // of the screen's height, at the bottom
const KEYS = [0.52, 0.76]; // where the preset buttons begin and end, down the screen
const EDGE = 0.035; // of the width, on either side
const FONT = 'Arial, Helvetica, sans-serif';

/** What a finger at u, v (0..1 from the left and top edges) lands on: { page } or { station }, or null. */
export function hit(u, v, page) {
  if (u < 0 || u > 1 || v < 0 || v > 1) return null;
  if (v > 1 - TAB) return { page: u < 0.5 ? 'route' : 'radio' };
  if (page !== 'radio' || v < KEYS[0] - 0.03 || v > KEYS[1] + 0.03) return null; // a little room for a thumb
  const n = Math.floor(((u - EDGE) / (1 - 2 * EDGE)) * DIAL.length);
  return { station: DIAL[Math.max(0, Math.min(DIAL.length - 1, n))] };
}

/** Which page is on. The student chooses one; a new station shows itself for a moment. */
export class Tuner {
  constructor() { this.chosen = 'route'; this.left = 0; }

  get page() { return this.left > 0 ? 'radio' : this.chosen; }

  choose(page) { this.chosen = page; this.left = 0; }
  peek() { this.left = SHOW; }
  update(dt) { this.left = Math.max(0, this.left - dt); }
  reset() { this.choose('route'); }
}

/** The preset after this one; after the last, Off, it starts again. */
export const nextStation = (slug) => DIAL[(DIAL.indexOf(slug) + 1) % DIAL.length];

function box(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, r);
  ctx.fill();
}

/** The two tabs along the bottom. */
function drawTabs(ctx, W, H, page, station, look) {
  const top = H * (1 - TAB);
  ctx.fillStyle = look.bar;
  ctx.fillRect(0, top, W, H - top);
  ctx.font = `700 23px ${FONT}`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  for (const [i, [name, label]] of [['route', 'Directions'], ['radio', stationOf(station)?.name ?? 'Radio off']].entries()) {
    const on = name === page;
    if (on) { ctx.fillStyle = look.accent; ctx.fillRect((i * W) / 2, top, W / 2, 5); ctx.fillStyle = look.lit; ctx.fillRect((i * W) / 2, top + 5, W / 2, H - top - 5); }
    ctx.fillStyle = on ? '#ffffff' : look.dim;
    ctx.fillText(label, (i + 0.5) * (W / 2), top + (H - top) / 2 + 3, W / 2 - 20);
  }
  ctx.textAlign = 'left';
}

function drawRadio(ctx, W, H, station, look) {
  const now = stationOf(station);
  const edge = EDGE * W;
  ctx.fillStyle = now ? '#ffffff' : look.dim;
  ctx.textBaseline = 'middle';
  ctx.font = `700 51px ${FONT}`;
  ctx.fillText(now?.name ?? 'Radio off', edge, H * 0.19, W - 2 * edge);
  ctx.fillStyle = look.dim;
  ctx.font = `400 27px ${FONT}`;
  ctx.fillText(now?.style ?? 'Pick a station', edge, H * 0.37, W - 2 * edge);
  const wide = (W - 2 * edge) / DIAL.length;
  ctx.textAlign = 'center';
  ctx.font = `700 34px ${FONT}`;
  for (const [i, slug] of DIAL.entries()) {
    const on = slug === station;
    ctx.fillStyle = on ? look.accent : look.key;
    box(ctx, edge + i * wide + 4, KEYS[0] * H, wide - 8, (KEYS[1] - KEYS[0]) * H, 10);
    ctx.fillStyle = on ? '#14181a' : '#ffffff';
    ctx.fillText(slug === OFF ? 'Off' : i + 1, edge + (i + 0.5) * wide, ((KEYS[0] + KEYS[1]) / 2) * H + 2);
  }
  ctx.textAlign = 'left';
}

/** icon: the arrow of the instruction as an SVG path in a 40 x 40 square. */
function drawRoute(ctx, W, H, instruction, icon, look) {
  drawSide(ctx, W, H * (1 - TAB), look);
  if (!instruction) return;
  const right = look.side ? SIDE * W - 8 : W - 14;
  const middle = (H * (1 - TAB)) / 2;
  ctx.save();
  const big = look.side ? 3.1 : 3.8;
  ctx.translate(look.side ? 12 : 18, middle - 20 * big);
  ctx.scale(big, big);
  ctx.strokeStyle = '#ffffff';
  ctx.lineWidth = 4.5;
  ctx.lineCap = ctx.lineJoin = 'round';
  ctx.stroke(new Path2D(icon));
  ctx.restore();
  ctx.fillStyle = '#ffffff';
  ctx.textBaseline = 'middle';
  const left = look.side ? 142 : 190;
  let [size, lines] = [44, []];
  let fits = false;
  while (!fits && size > 26) { // as large as the room allows
    size -= 3;
    ctx.font = `700 ${size}px ${FONT}`;
    lines = [''];
    for (const word of instruction.text.split(' ')) {
      if (lines.at(-1) && ctx.measureText(`${lines.at(-1)} ${word}`).width > right - left) lines.push(word); else lines[lines.length - 1] = `${lines.at(-1)} ${word}`.trim();
    }
    fits = lines.length * size * 1.12 < H * 0.72 && lines.every((l) => ctx.measureText(l).width <= right - left);
  }
  lines.forEach((line, i, all) => ctx.fillText(line, left, middle + (i - (all.length - 1) / 2) * size * 1.12, right - left));
}

export function drawScreen(ctx, W, H, { page, station, instruction, icon, look = PLAIN }) {
  ctx.fillStyle = look.back;
  ctx.fillRect(0, 0, W, H);
  if (page === 'radio') drawRadio(ctx, W, H, station, look); else drawRoute(ctx, W, H, instruction, icon, look);
  drawTabs(ctx, W, H, page, station, look);
}
