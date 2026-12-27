// How the center screen looks in each make: its colors, and what fills the right of the directions page. On a phone
// the gear buttons lie over that side, so nothing that the student has to read goes there. src/tuner.js draws the rest.

export const PLAIN = { back: '#10304a', bar: '#081a27', lit: '#173f5e', key: '#24567a', accent: '#ffb020', dim: '#b4d2e4' };
const DARK = { ...PLAIN, back: '#0a0c0f', bar: '#15181c', lit: '#2a3037', key: '#2b3138', dim: '#c0c8cd' };

export const LOOKS = {
  accord: { ...DARK, accent: '#ff7a59', side: 'apps', tiles: ['#c93a46', '#3f9a57', '#c9942e', '#3f6fb5', '#2f7fc1', '#6d747b'] },
  civic: { ...DARK, lit: '#0f4a52', key: '#1d4047', accent: '#35c3cf', side: 'disc' },
  crv: { ...DARK, accent: '#ff7a59', side: 'apps', tiles: ['#c08a35', '#c93a46', '#3f9a57', '#2f7fc1', '#6d747b', '#b98a2c'] },
  rav4: { ...PLAIN, back: '#1b2440', bar: '#10162a', lit: '#34426e', key: '#34426e', accent: '#5fd0e6', side: 'map', land: '#b3c7bf', water: '#7fb0cf', roads: '#eef0ea', main: '#d9b44a' },
  camry: { ...PLAIN, back: '#161a20', bar: '#0d1014', lit: '#29313b', key: '#2d3743', accent: '#5aa9e0', side: 'map', land: '#c4bdb8', water: '#c4bdb8', roads: '#ece8e2', main: '#d2c23c' },
  corolla: { ...DARK, back: '#0d0f1a', lit: '#2d3a86', key: '#262d55', accent: '#6f86ff', side: 'menu', pick: 1 },
  equinox: { ...DARK, back: '#071013', lit: '#0d3d46', key: '#143a42', accent: '#2fc4c9', side: 'mast' },
  f150: { ...DARK, back: '#17151a', lit: '#5a1a22', key: '#4a2229', accent: '#ff5a5f', side: 'menu', pick: 0 },
  silverado: { ...DARK, back: '#081018', lit: '#0f4660', key: '#15435a', accent: '#39b7e6', side: 'mast', framed: true },
  ram: { ...DARK, back: '#101a3a', bar: '#080b16', lit: '#27376e', key: '#263566', accent: '#ff5147', side: 'dial' },
};

export const SIDE = 0.69; // of the width: where that part begins

const round = (ctx, x, y, w, h, r, color) => { ctx.fillStyle = color; ctx.beginPath(); ctx.roundRect(x, y, w, h, r); ctx.fill(); };
const line = (ctx, color, width, ...points) => {
  ctx.strokeStyle = color;
  ctx.lineWidth = width;
  ctx.beginPath();
  points.forEach(([x, y], i) => ctx[i ? 'lineTo' : 'moveTo'](x, y));
  ctx.stroke();
};
const ring = (ctx, color, width, x, y, r, from = 0, to = 2 * Math.PI) => { ctx.strokeStyle = color; ctx.lineWidth = width; ctx.beginPath(); ctx.arc(x, y, r, from, to); ctx.stroke(); };

/** Each draws in a box w wide and h high. */
const SIDES = {
  apps(ctx, w, h, { tiles }) {
    const [gap, a] = [14, Math.min((w - 14) / 2, (h - 28) / 3)];
    tiles.forEach((color, i) => {
      const [x, y] = [(i % 2) * (a + gap) + (w - 2 * a - gap) / 2, Math.floor(i / 2) * (a + gap) + (h - 3 * a - 2 * gap) / 2];
      round(ctx, x, y, a, a, 12, color);
      const [cx, cy, r] = [x + a / 2, y + a / 2, a * 0.22];
      if (i === 0) line(ctx, '#fff', 6, [cx - r, cy + r], [cx, cy - r], [cx + r, cy + r], [cx, cy + r * 0.4], [cx - r, cy + r]);
      else if (i === 1) ring(ctx, '#fff', 9, cx + r * 0.6, cy - r * 0.6, r * 1.3, Math.PI * 0.55, Math.PI * 0.98);
      else if (i === 2) { ring(ctx, '#fff', 6, cx, cy, r); round(ctx, cx - 4, cy - 4, 8, 8, 4, '#fff'); }
      else if (i === 3) for (const n of [0, 1, 2]) round(ctx, cx - r + n * r * 0.8, cy + r - (n + 1) * r * 0.6, r * 0.5, (n + 1) * r * 0.6, 2, '#fff');
      else if (i === 4) line(ctx, '#fff', 5, [cx - r * 0.7, cy - r * 0.6], [cx + r * 0.6, cy + r * 0.5], [cx, cy + r * 1.1], [cx, cy - r * 1.1], [cx + r * 0.6, cy - r * 0.5], [cx - r * 0.7, cy + r * 0.6]);
      else round(ctx, cx - r * 0.6, cy - r, r * 1.2, r * 2, 5, '#fff');
    });
  },
  map(ctx, w, h, { land, water, roads, main }) {
    round(ctx, 0, 0, w, h, 6, land);
    ctx.save();
    ctx.clip();
    line(ctx, water, 34, [-20, h * 0.16], [w * 0.4, h * 0.1], [w + 20, h * 0.27]);
    for (const [a, b] of [[[0, 0.45], [1, 0.36]], [[0, 0.8], [1, 0.7]], [[0.25, 0], [0.35, 1]], [[0.78, 0.2], [0.66, 1]]]) line(ctx, roads, 7, [a[0] * w, a[1] * h], [b[0] * w, b[1] * h]);
    line(ctx, main, 12, [w * 0.08, 0], [w * 0.52, h * 0.55], [w * 0.95, h]);
    ctx.restore();
    round(ctx, w * 0.52 - 11, h * 0.55 - 11, 22, 22, 11, '#d3262d');
    round(ctx, w * 0.52 - 4, h * 0.55 - 4, 8, 8, 4, '#fff');
  },
  menu(ctx, w, h, { lit, bar, accent, pick }) {
    for (let i = 0; i < 5; i++) {
      const [y, tall] = [(i * h) / 5 + 4, h / 5 - 8];
      round(ctx, 0, y, w, tall, 6, i === pick ? lit : bar);
      round(ctx, 14, y + tall / 2 - 9, 18, 18, i % 2 ? 9 : 3, i === pick ? accent : '#79828a');
      round(ctx, 46, y + tall / 2 - 4, w * [0.5, 0.36, 0.56, 0.42, 0.3][i], 8, 4, i === pick ? '#fff' : '#8a939a');
    }
  },
  disc(ctx, w, h, { accent, bar }) {
    const [x, y, r] = [w / 2, h * 0.4, Math.min(w, h) * 0.32];
    round(ctx, x - r, y - r, 2 * r, 2 * r, r, bar);
    for (const k of [1, 0.72, 0.44]) ring(ctx, '#77828a', 4, x, y, r * k);
    round(ctx, x - 9, y - 9, 18, 18, 9, accent);
    for (let i = 0; i < 3; i++) round(ctx, (i * w) / 3 + 5, h * 0.86, w / 3 - 10, h * 0.11, 5, i === 1 ? accent : '#2b3a40');
  },
  mast(ctx, w, h, { accent, lit, framed }) {
    const [x, top, foot] = [w / 2, h * 0.3, h * 0.78];
    if (framed) round(ctx, x - h * 0.36, h * 0.12, h * 0.72, h * 0.76, 26, lit);
    line(ctx, '#e4eef0', 6, [x - h * 0.12, foot], [x, top], [x + h * 0.12, foot]);
    line(ctx, '#e4eef0', 4, [x - h * 0.05, h * 0.5], [x + h * 0.085, h * 0.64], [x - h * 0.085, h * 0.64], [x + h * 0.05, h * 0.5]);
    for (const r of [0.1, 0.18]) for (const a of [0, Math.PI]) ring(ctx, accent, 6, x, top, h * r, a - 0.7, a + 0.7);
  },
  dial(ctx, w, h, { accent, lit }) {
    for (let i = 0; i < 4; i++) round(ctx, w - 22, h * (0.1 + i * 0.22), 24, 24, i % 2 ? 4 : 12, i % 2 ? '#c9ced8' : accent);
    const [x, y, r] = [w * 0.37, h * 0.46, Math.min(h * 0.24, w * 0.3)];
    ring(ctx, lit, 16, x, y, r, Math.PI * 0.75, Math.PI * 2.25);
    ring(ctx, '#aebcf0', 16, x, y, r, Math.PI * 0.75, Math.PI * 1.6);
    line(ctx, '#fff', 7, [x, y], [x + r * 0.25, y - r * 0.7]);
  },
};

/** The right side of the directions page. top and tall: where the page itself ends. */
export function drawSide(ctx, W, tall, look) {
  if (!look.side) return;
  const [x, edge] = [SIDE * W, 16];
  ctx.save();
  ctx.translate(x, edge);
  ctx.lineCap = ctx.lineJoin = 'round';
  SIDES[look.side](ctx, W - x - edge, tall - 2 * edge, look);
  ctx.restore();
}
