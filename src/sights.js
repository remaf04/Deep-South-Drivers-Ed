// Draws the sights beside the roads: state monuments, a juke joint, grain silos, waffle diners, a boiled-peanuts
// stand, a painted barn, a neon guitar, a courthouse square and a water tower like a peach.
import * as THREE from 'three';
import { Lettering, beam, box, cutout, pole, Sight, tint } from './kit.js';
import { STATE_NAMES } from './network.js';
import { signText, WELCOME } from './world.js';
import { random } from './surfaces.js';

const WARM = '#ffd89a';
const HAND = '"Brush Script MT", "Segoe Script", "Comic Sans MS", cursive';
const script = (ctx, words, x, y, size, max, font = HAND) => { ctx.font = `700 ${size}px ${font}`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText(words, x, y, max); };

/** Lettering the way glass tubes glow: a colored haze round a pale core. */
function neon(ctx, words, x, y, size, max, color, font) {
  ctx.save();
  ctx.shadowColor = color; ctx.shadowBlur = size * 0.35;
  ctx.fillStyle = color;
  for (let i = 0; i < 2; i++) script(ctx, words, x, y, size, max, font);
  ctx.shadowBlur = 0;
  ctx.fillStyle = '#f4fbff'; ctx.globalAlpha = 0.55;
  script(ctx, words, x, y, size, max, font);
  ctx.restore();
}

const blocks = (words, across) => (ctx, w, h) => { // black letters on yellow blocks
  ctx.clearRect(0, 0, w, h);
  const [cw, ch] = [w / across, h / Math.ceil(words.length / across)];
  [...words].forEach((c, i) => {
    if (c === ' ') return;
    const [x, y] = [(i % across) * cw, Math.floor(i / across) * ch];
    ctx.fillStyle = '#f7c600'; ctx.fillRect(x + cw * 0.05, y + ch * 0.04, cw * 0.9, ch * 0.92);
    ctx.fillStyle = '#14110a'; script(ctx, c, x + cw / 2, y + ch * 0.55, ch * 0.78, cw * 0.72, 'Arial, Helvetica, sans-serif');
  });
};

const PIECES = {
  ...Object.fromEntries(Object.entries(WELCOME).map(([state, { fill, motto, art }]) => [state, [768, 330, (ctx, w, h) => {
    ctx.fillStyle = fill; ctx.fillRect(0, 0, w, h);
    ctx.strokeStyle = '#f2e6c8'; ctx.lineWidth = 6; ctx.strokeRect(12, 12, w - 24, h - 24);
    art(ctx, w * 0.155, h * 0.5, h * 0.29);
    ctx.fillStyle = '#fff';
    signText(ctx, 'Welcome to', w * 0.63, h * 0.22, h * 0.17, w * 0.6);
    signText(ctx, STATE_NAMES[state], w * 0.63, h * 0.49, h * 0.31, w * 0.66);
    signText(ctx, motto, w * 0.63, h * 0.78, h * 0.15, w * 0.66);
  }]])),
  rock: [1024, 208, (ctx, w, h) => { ctx.fillStyle = '#17181a'; ctx.fillRect(0, 0, w, h); ctx.fillStyle = '#f6f3ea'; signText(ctx, 'SEE ROCK CITY', w / 2, h * 0.55, h * 0.86, w * 0.94); }],
  blues: [512, 224, (ctx, w, h) => {
    ctx.fillStyle = '#0a0d18'; ctx.fillRect(0, 0, w, h);
    ctx.strokeStyle = '#ff4f86'; ctx.shadowColor = '#ff4f86'; ctx.shadowBlur = 16; ctx.lineWidth = 6; ctx.beginPath(); ctx.roundRect(18, 18, w - 36, h - 36, 26); ctx.stroke(); ctx.shadowBlur = 0;
    neon(ctx, 'Blues', w * 0.5, h * 0.44, h * 0.62, w * 0.8, '#2f8dff');
    neon(ctx, 'LIVE TONIGHT', w * 0.5, h * 0.79, h * 0.15, w * 0.7, '#ff4f86', 'Arial, sans-serif');
  }],
  juke: [768, 96, (ctx, w, h) => { ctx.fillStyle = '#d9cba8'; ctx.fillRect(0, 0, w, h); ctx.fillStyle = '#7b2016'; script(ctx, "Miss Pearl's Juke Joint", w / 2, h * 0.54, h * 0.7, w * 0.94); }],
  front: [512, 128, (ctx, w, h) => { // the windows of a diner
    ctx.fillStyle = '#ffdf9b'; ctx.fillRect(0, 0, w, h);
    const rnd = random(4);
    for (let i = 0; i < 10; i++) { const x = 16 + i * 50; ctx.fillStyle = '#fff3cd'; ctx.beginPath(); ctx.arc(x + 14, 24, 10, 0, 7); ctx.fill(); ctx.fillStyle = ['#8a2e22', '#5b3a22', '#3f5a66', '#a8642c'][i % 4]; if (rnd() < 0.7) { ctx.beginPath(); ctx.roundRect(x, 66, 26, 44, 9); ctx.fill(); ctx.fillStyle = '#6a452f'; ctx.beginPath(); ctx.arc(x + 13, 58, 9, 0, 7); ctx.fill(); } }
    ctx.fillStyle = '#6b2c20'; ctx.fillRect(0, 100, w, 28);
    ctx.fillStyle = '#3b3430'; for (let x = 0; x <= w; x += 64) ctx.fillRect(x - 3, 0, 6, h);
  }],
  waffle: [1024, 86, blocks('WAFFLE DINER', 12)],
  pylon: [512, 176, blocks('WAFFLEDINER ', 6)],
  peanuts: [512, 256, (ctx, w, h) => { ctx.fillStyle = '#f3ecd6'; ctx.fillRect(0, 0, w, h); ctx.fillStyle = '#b3261c'; script(ctx, 'BOILED', w / 2, h * 0.22, h * 0.32, w * 0.92, 'Impact, "Arial Black", Arial, sans-serif'); script(ctx, 'P-NUTS', w / 2, h * 0.56, h * 0.36, w * 0.92, 'Impact, "Arial Black", Arial, sans-serif'); ctx.fillStyle = '#1f4a2c'; script(ctx, 'hot & salty · $4 a bag', w / 2, h * 0.86, h * 0.14, w * 0.9); }],
  clock: [192, 192, (ctx, w) => {
    const r = w / 2;
    ctx.clearRect(0, 0, w, w);
    ctx.fillStyle = '#2c2a26'; ctx.beginPath(); ctx.arc(r, r, r - 1, 0, 7); ctx.fill();
    ctx.fillStyle = '#fdf3d2'; ctx.beginPath(); ctx.arc(r, r, r * 0.9, 0, 7); ctx.fill();
    ctx.strokeStyle = '#1b1916'; ctx.lineCap = 'round';
    for (let i = 0; i < 12; i++) { const a = (i * Math.PI) / 6; ctx.lineWidth = i % 3 ? 4 : 8; ctx.beginPath(); ctx.moveTo(r + Math.cos(a) * r * 0.8, r + Math.sin(a) * r * 0.8); ctx.lineTo(r + Math.cos(a) * r * 0.66, r + Math.sin(a) * r * 0.66); ctx.stroke(); }
    ctx.lineWidth = 9; ctx.beginPath(); ctx.moveTo(r, r); ctx.lineTo(r + r * 0.4, r - r * 0.22); ctx.stroke();
    ctx.lineWidth = 6; ctx.beginPath(); ctx.moveTo(r, r); ctx.lineTo(r - r * 0.36, r - r * 0.6); ctx.stroke();
  }],
  court: [1024, 80, (ctx, w, h) => { ctx.fillStyle = '#efe7d6'; ctx.fillRect(0, 0, w, h); ctx.fillStyle = '#4a4238'; script(ctx, 'PEACH COUNTY COURTHOUSE', w / 2, h * 0.55, h * 0.66, w * 0.92, 'Georgia, "Times New Roman", serif'); }],
  window: [128, 224, (ctx, w, h) => { ctx.fillStyle = '#efe7d6'; ctx.fillRect(0, 0, w, h); ctx.fillStyle = '#ffd68c'; ctx.fillRect(14, 14, w - 28, h - 34); ctx.fillStyle = 'rgba(70,84,96,0.55)'; ctx.fillRect(14, 14, w - 28, h - 34); ctx.fillStyle = '#efe7d6'; ctx.fillRect(w / 2 - 4, 14, 8, h - 34); for (const y of [0.36, 0.62]) ctx.fillRect(14, h * y, w - 28, 7); }],
  music: [768, 150, (ctx, w, h) => { ctx.fillStyle = '#12101c'; ctx.fillRect(0, 0, w, h); neon(ctx, 'MUSIC CITY', w / 2, h * 0.4, h * 0.6, w * 0.92, '#ffb42e', 'Impact, "Arial Black", Arial, sans-serif'); neon(ctx, 'NASHVILLE · NEXT EXITS', w / 2, h * 0.82, h * 0.2, w * 0.86, '#43e0ff', 'Arial, sans-serif'); }],
};

/** Highest and lowest ground under a building of that size. */
function ground(net, { x, z, yaw }, w, d) {
  const all = [[-1, -1], [1, -1], [-1, 1], [1, 1], [0, 0]].map(([a, b]) => net.getTerrainHeight(x + ((a * w) / 2) * Math.cos(yaw) + ((b * d) / 2) * Math.sin(yaw), z - ((a * w) / 2) * Math.sin(yaw) + ((b * d) / 2) * Math.cos(yaw)));
  return { top: Math.max(...all), low: Math.min(...all) };
}
/** A frame for a site whose floor is just over the highest ground under it, and a footing down to the lowest. */
function stand(net, site, w, d, color = '#9a948a') {
  const { top, low } = ground(net, site, w, d);
  const b = new Sight({ ...site, y: top + 0.08 });
  b.wall('stone', color, box(w + 0.3, top - low + 0.9, d + 0.3, 0, -(top - low + 0.9) / 2, 0));
  return b;
}
const gable = (w, rise, d, y) => cutout([[-w / 2, y], [w / 2, y], [0, y + rise]], d).translate(0, 0, -d / 2);

// ---------------------------------------------------------------- one after another

const STONES = { MS: ['brick', '#93503c', '#e6dcc6'], AL: ['brick', '#a0482f', '#e9ddc4'], TN: ['stone', '#8d8475', '#d8cdb6'], GA: ['brick', '#a85a3e', '#f0e6d0'] };
const BLOOMS = { MS: '#fbf6ea', AL: '#d8436b', TN: '#7d55a8', GA: '#ef8f5a' };

function monument(sheet, state, at) {
  const [laid, wall, cap] = STONES[state];
  const b = new Sight(at);
  b.wall(laid, wall, box(7.4, 1.7, 0.9, 0, 0.35, 0), box(0.95, 5, 1.05, -3.75, 1.9, 0), box(0.95, 5, 1.05, 3.75, 1.9, 0));
  b.add(cap, box(7.8, 0.18, 1.15, 0, 1.24, 0), box(1.2, 0.2, 1.3, -3.75, 4.5, 0), box(1.2, 0.2, 1.3, 3.75, 4.5, 0), box(6.6, 0.24, 0.6, 0, 4.36, 0));
  b.add('#5a4c3c', box(6.6, 3, 0.3, 0, 2.8, -0.08));
  b.letter(sheet, sheet.plate(state, 6.5, 2.8, 0, 2.8, 0.12, 0.62));
  const rnd = random(state.charCodeAt(0));
  for (let i = 0; i < 26; i++) { // a flower bed
    const [x, z] = [-3.6 + (i / 25) * 7.2, 0.85 + rnd() * 0.7];
    b.add('#5f7a3f', new THREE.IcosahedronGeometry(0.24 + rnd() * 0.12, 0).translate(x, -0.12, z));
    b.glow(BLOOMS[state], 0.12, new THREE.IcosahedronGeometry(0.1 + rnd() * 0.05, 0).translate(x + 0.1, 0.12 + rnd() * 0.1, z + 0.08), new THREE.IcosahedronGeometry(0.1, 0).translate(x - 0.1, 0.1, z + 0.16));
  }
  for (const k of [-1, 1]) { b.add('#33373a', box(0.3, 0.22, 0.2, k * 1.8, 0.02, 1.9)); b.lamp(k * 1.8, 0.2, 1.8, '#fff0c8', 0.6, 0.7); }
  b.pool(0, 0.06, 1.6, 4.2);
  b.solid(-1.9, 0, 1.95, 0.5, 'a welcome sign'); b.solid(1.9, 0, 1.95, 0.5, 'a welcome sign');
  return b;
}

const BUILD = {
  juke(net, site, sheet) {
    const b = stand(net, site, 11.4, 8.4, '#7c7264');
    b.wall('planks', '#6f6656', box(11, 3.3, 8, 0, 1.65, 0));
    b.wall('planks', '#7a6a50', cutout([[-5.5, 3.3], [5.5, 3.3], [0, 5.7]], 0.12).translate(0, 0, 3.94), cutout([[-5.5, 3.3], [5.5, 3.3], [0, 5.7]], 0.12).translate(0, 0, -4.06));
    for (const k of [-1, 1]) b.add(k > 0 ? '#8a5038' : '#7d4a36', new THREE.BoxGeometry(6.6, 0.09, 9.4).rotateZ(-k * Math.atan2(2.4, 5.5)).translate(k * 2.95, 4.52, 0)); // rusty tin
    b.add('#6d4a38', new THREE.BoxGeometry(10.6, 0.08, 2.9).rotateX(0.17).translate(0, 2.95, 5.3));
    for (const x of [-5, -1.8, 1.8, 5]) b.add('#5c4a38', box(0.16, 2.9, 0.16, x, 1.4, 6.5));
    b.add('#6b5a46', box(10.8, 0.24, 2.8, 0, 0, 5.4));
    b.add('#7a3a28', box(1.1, 2.2, 0.08, 0, 1.2, 4.05));
    for (const x of [-3.3, 3.3]) { b.add('#d8c9a5', box(1.6, 1.4, 0.06, x, 1.75, 4.02)); b.glow('#e8a548', 0.8, box(1.35, 1.15, 0.08, x, 1.75, 4.03)); b.add('#4a3b2c', box(0.07, 1.2, 0.1, x, 1.75, 4.06), box(1.4, 0.07, 0.1, x, 1.75, 4.06)); }
    b.letter(sheet, sheet.plate('juke', 6.8, 0.85, 0, 3.95, 4.12, 0.3));
    // The sign on a post by the road, and a bottle tree
    b.add('#5c5f62', pole(0.13, 0.11, 6, 7.6, -0.8, 6.6));
    for (const k of [-1, 1]) b.letter(sheet, sheet.plate('blues', 3.6, 1.6, 7.6, 4.7, 6.6 + 0, 1, k * (Math.PI / 2) - 0.0).translate(k * 0.14, 0, 0));
    b.add('#15161c', box(0.2, 1.7, 3.7, 7.6, 4.7, 6.6));
    b.letter(sheet, sheet.plate('blues', 2.7, 1.18, 0, 4.98, 4.14, 1));
    b.lamp(7.6, 4.7, 6.6, '#3f8dff', 3.4, 0.7); b.lamp(0, 5, 4.6, '#3f8dff', 2.6, 0.6, [0, 1]);
    b.pool(3, -0.05, 9, 8);
    b.add('#4f4033', pole(0.09, 0.05, 3, -7.4, -0.5, 5.5));
    for (let i = 0; i < 11; i++) { const [a, y] = [i * 2.1, 0.9 + (i % 5) * 0.34]; const tip = [-7.4 + Math.cos(a) * 0.75, y + 0.35, 5.5 + Math.sin(a) * 0.75]; b.add('#4f4033', beam([-7.4, y, 5.5], tip, 0.04)); b.glow(['#2f62d0', '#3aa0c8', '#2f62d0', '#4f9a5b'][i % 4], 0.4, pole(0.07, 0.05, 0.32, tip[0], tip[1], tip[2], 6)); }
    for (let i = 0; i <= 14; i++) { const x = -5 + (i * 10) / 14; b.glow(['#ffcf6a', '#ff6a5a', '#7ad0ff'][i % 3], 1, new THREE.IcosahedronGeometry(0.07, 0).translate(x, 2.75 - 0.14 * Math.sin((i / 14) * Math.PI * 4) ** 2, 6.62)); if (i % 2) b.lamp(x, 2.7, 6.6, ['#ffcf6a', '#ff6a5a', '#7ad0ff'][i % 3], 0.45, 0.6); }
    b.solid(0, 1.2, 5.6, 5.4, 'the juke joint', 4); b.solid(7.6, 6.6, 0.15, 0.15, 'a sign', 6);
    return b;
  },

  silos(net, site) {
    const b = stand(net, site, 30, 12, '#a49d90');
    const bin = (x, z, r, h) => {
      b.add('#c3c8c8', new THREE.CylinderGeometry(r, r, h, 24, 1, true).translate(x, h / 2, z));
      for (let y = 0.8; y < h; y += 0.8) b.add('#a2a9aa', new THREE.CylinderGeometry(r + 0.045, r + 0.045, 0.1, 24, 1, true).translate(x, y, z));
      b.add('#b3baba', new THREE.ConeGeometry(r + 0.25, r * 0.62, 24).translate(x, h + r * 0.31, z), pole(0.4, 0.4, 0.5, x, h + r * 0.55, z));
      b.add('#8d9394', box(0.5, h, 0.12, x, h / 2, z + r + 0.1));
      b.solid(x, z, r * 0.85, r * 0.85, 'a grain silo', h);
    };
    bin(-10.5, 0, 4.6, 11); bin(-0.4, 0, 4.6, 11); bin(9.2, -0.6, 3.7, 9);
    // The leg that lifts the grain, with spouts to each bin
    b.add('#8f8a80', box(0.9, 21, 0.9, -5.4, 10, -4.6), box(2, 1.6, 1.6, -5.4, 21, -4.6));
    for (const [x, z, y] of [[-10.5, 0, 13.9], [-0.4, 0, 13.9], [9.2, -0.6, 11.4]]) b.add('#9aa0a0', beam([-5.4, 20.2, -4.6], [x, y, z], 0.32));
    b.wall('siding', '#a5a49c', box(5.4, 3.6, 5, 15, 1.8, 0)); b.add('#7c3328', gable(6, 1.5, 5.6, 3.6).translate(15, 0, 0));
    b.lamp(-5.4, 22.4, -4.6, '#ff3b2a', 1.4, 0.9); b.lamp(12.2, 3.9, 2.7, WARM, 1.6, 0.8); b.pool(12, 0.05, 5, 8);
    return b;
  },

  waffle(net, site, sheet) {
    const b = stand(net, site, 18.4, 9.6, '#b9b2a4');
    const { road } = site;
    b.wall('brick', '#8d4632', box(17.6, 0.95, 8.8, 0, 0.48, 0));
    b.wall('brick', '#8d4632', box(0.9, 3.2, 8.8, -8.35, 1.6, 0), box(4.2, 3.2, 8.8, 6.7, 1.6, 0), box(17.6, 3.2, 0.5, 0, 1.6, -4.1));
    b.letter(sheet, sheet.plate('front', 12.4, 1.75, -1.7, 1.84, 4.36, 0.95), sheet.face('front', [[-8.82, 0.95, -3], [-8.82, 0.95, 4], [-8.82, 2.7, 4], [-8.82, 2.7, -3]], 0.95));
    b.add('#33302c', box(16.8, 2.2, 8, 0, 1.9, -0.1), box(1.2, 2.35, 0.08, 3.6, 1.2, 4.42)).glow('#ffe6ae', 0.7, box(0.9, 1.9, 0.1, 3.6, 1.3, 4.43));
    b.glow('#f2c200', 0.5, box(18.3, 1.25, 9.5, 0, 3.45, 0)).add('#f4efe2', box(18.4, 0.12, 9.6, 0, 4.12, 0)).add('#8c8a84', box(1.8, 0.8, 1.5, -3, 4.5, -1.5), box(1.4, 0.7, 1.2, 3, 4.4, -2));
    b.letter(sheet, sheet.plate('waffle', 12.6, 1.05, 0, 3.45, 4.8, 1));
    // The tall sign by the road
    const [px, pz] = [-10.5, 11.2];
    const base = net.getTerrainHeight(b.world(px, pz).x, b.world(px, pz).z) - b.y - 0.3;
    for (const k of [-0.9, 0.9]) b.add('#6b6f72', pole(0.13, 0.13, 7.4 - base, px, base, pz + k));
    b.add('#26221c', box(0.24, 2.4, 5.9, px, 8, pz));
    for (const k of [-1, 1]) b.letter(sheet, sheet.plate('pylon', 5.7, 2.1, px + k * 0.16, 8, pz, 1, k * (Math.PI / 2)));
    b.lamp(px, 8, pz, '#ffcf3a', 4.6, 0.5);
    b.solid(px, pz, 0.2, 1.1, 'a sign', 8);
    b.pool(-1.5, 0.06, 8, 9);
    b.solid(0, 0, 8.8, 4.4, 'a building', 4);
    b.lot = { road, s0: site.s - 14, s1: site.s + 14, side: site.side, near: road.paved + 5.4, far: road.paved + site.out - 4.4 };
    return b;
  },

  peanuts(net, site, sheet) {
    const b = stand(net, site, 4.6, 3.4, '#8a7a64');
    for (const [x, z] of [[-2, -1.3], [2, -1.3], [-2, 1.4], [2, 1.4]]) b.add('#8c7455', box(0.12, 2.7, 0.12, x, 1.3, z));
    b.wall('planks', '#a5835a', box(4.1, 1, 0.1, 0, 0.6, 1.4), box(0.1, 1, 2.6, -2, 0.6, 0), box(0.1, 1, 2.6, 2, 0.6, 0), box(4.1, 2.5, 0.08, 0, 1.25, -1.35));
    b.add('#c9b083', box(4.4, 0.08, 0.7, 0, 1.14, 1.5));
    for (let i = 0; i < 8; i++) b.add(i % 2 ? '#f2ecdc' : '#b3261c', new THREE.BoxGeometry(0.62, 0.06, 3.9).rotateX(0.12).translate(-2.17 + i * 0.62, 2.78, 0.2)); // a striped awning
    b.letter(sheet, sheet.plate('peanuts', 3.4, 1.7, 0, 3.75, 0.6, 0.5)).add('#8c7455', box(3.5, 1.8, 0.06, 0, 3.75, 0.55), box(0.1, 1.4, 0.1, -1.2, 3, 0.5), box(0.1, 1.4, 0.1, 1.2, 3, 0.5));
    b.add('#3a3d40', pole(0.42, 0.46, 0.7, 3.4, 0.35, 0.9), box(0.9, 0.35, 0.9, 3.4, 0.15, 0.9)).add('#a1a8aa', pole(0.4, 0.42, 0.5, -0.9, 1.18, 1.35)).add('#c99a5a', pole(0.34, 0.34, 0.06, -0.9, 1.66, 1.35));
    b.add('#c99a5a', ...[0.3, 0.75, 1.2].map((x) => pole(0.13, 0.17, 0.4, x, 1.18, 1.45, 7)));
    b.add('#d9dde0', new THREE.CylinderGeometry(0.17, 0.2, 0.62, 8).translate(1.1, 1.35, -0.4)); b.add('#7a4a30', new THREE.SphereGeometry(0.17, 10, 8).translate(1.1, 1.82, -0.4)); b.add('#c9b27a', pole(0.34, 0.34, 0.04, 1.1, 1.92, -0.4), pole(0.17, 0.15, 0.17, 1.1, 1.94, -0.4)); // the man who sells them
    b.glow('#ffe0a0', 1, new THREE.IcosahedronGeometry(0.11, 0).translate(0, 2.45, 0.3)); b.lamp(0, 2.45, 0.3, WARM, 1.2, 0.8); b.pool(0, 0.02, 2.2, 5);
    b.solid(0, 0, 2.1, 1.5, 'the peanut stand', 3);
    return b;
  },

  barn(net, site, sheet) {
    const b = stand(net, { ...site, yaw: Math.atan2(site.z - site.eye.z, site.eye.x - site.x) }, 17, 17, '#8b8171'); // one side of the roof to whoever comes
    b.wall('planks', '#7f2d22', box(16, 5.4, 16, 0, 2.7, 0));
    const [half, y0, knee, y1, top] = [8.7, 5, 5.5, 10.2, 12.6];
    const end = [[-half, y0], [half, y0], [knee, y1], [0, top], [-knee, y1]];
    b.wall('planks', '#7f2d22', cutout(end.map(([x, y]) => [x * 0.96, y]), 16).translate(0, 0, -8));
    const deep = 8.7;
    for (const k of [-1, 1]) {
      const lower = [[k * half, y0 - 0.1, k * deep], [k * half, y0 - 0.1, -k * deep], [k * knee, y1, -k * deep], [k * knee, y1, k * deep]];
      b.letter(sheet, sheet.face('rock', lower, 0.42)); // painted for whoever comes along the road
      const under = lower.map(([x, y, z]) => [x - k * 0.12, y - 0.04, z]);
      const g = new THREE.BufferGeometry();
      const quad = (p) => [0, 2, 1, 0, 3, 2].flatMap((i) => p[i]);
      const cap = [[k * knee, y1, k * deep], [k * knee, y1, -k * deep], [0, top, -k * deep], [0, top, k * deep]];
      g.setAttribute('position', new THREE.Float32BufferAttribute([...quad(under), ...[0, 1, 2, 0, 2, 3].flatMap((i) => cap[i])], 3));
      g.computeVertexNormals();
      b.add('#1d1e20', g);
    }
    b.add('#f1ece0', box(4.8, 4.4, 0.1, 0, 2.2, 8.04)).add('#7f2d22', box(4.4, 4.1, 0.12, 0, 2.05, 8.05)).add('#f1ece0', beam([-2.2, 0.1, 8.14], [2.2, 4, 8.14], 0.2, 0.04), beam([2.2, 0.1, 8.14], [-2.2, 4, 8.14], 0.2, 0.04), box(2, 1.8, 0.1, 0, 7.6, 8.04), ...[-1, 1].map((k) => box(0.24, 5.2, 0.24, k * 8, 2.6, 8)));
    b.wall('stone', '#a49c8c', new THREE.CylinderGeometry(2.4, 2.4, 13, 18).translate(-12, 6, -3)); b.add('#c4c9c9', new THREE.SphereGeometry(2.45, 18, 8, 0, 7, 0, Math.PI / 2).translate(-12, 12.5, -3));
    b.lamp(0, 5.2, 8.4, WARM, 1.5, 0.8, [0, 1]); b.pool(0, 0.05, 11, 7);
    for (const k of [-1, 1]) { b.add('#3a3d3f', box(0.4, 0.4, 0.5, k * 12.6, 0.1, 0)); b.lamp(k * 12.6, 0.5, 0, '#fff0c8', 0.7, 0.6); }
    b.solid(0, 0, 8, 8, 'a barn', 8); b.solid(-12, -3, 2.1, 2.1, 'a grain silo', 12);
    return b;
  },

  guitar(net, site, sheet) {
    const base = net.getTerrainHeight(site.x, site.z);
    const b = new Sight({ ...site, y: base, yaw: Math.atan2(-site.dx, -site.dz) + 0.12 }); // towards whoever comes up the road
    const outline = (k = 1) => {
      const pts = [[0, 4.1], [1.25, 4.5], [1.95, 3.7], [1.45, 2.6], [1.5, 1.9], [2.6, 0.7], [2.5, -1], [1.2, -1.95], [0, -2.1], [-1.2, -1.95], [-2.5, -1], [-2.6, 0.7], [-1.5, 1.9], [-1.35, 2.7], [-1.6, 3.5], [-0.85, 4]];
      return new THREE.CatmullRomCurve3(pts.map(([x, y]) => new THREE.Vector3(x * k, 0.9 + (y - 0.9) * k, 0)), true);
    };
    const lift = (g) => g.rotateZ(-0.16).translate(-0.6, 8.6, 0);
    const flat = (k) => cutout(outline(k).getPoints(60).map((p) => [p.x, p.y]), 0.3);
    b.glow('#8f2414', 0.35, lift(flat(1))).glow('#e08a1e', 0.35, lift(flat(0.78).translate(0, 0, 0.05)));
    b.glow('#231712', 0, lift(new THREE.CylinderGeometry(0.62, 0.62, 0.06, 24).rotateX(Math.PI / 2).translate(0, 1.6, 0.4)));
    b.glow('#5a3520', 0.2, lift(box(0.62, 6.6, 0.24, 0, 7, 0.3)), lift(cutout([[-0.5, 10.2], [0.5, 10.2], [0.72, 12], [-0.72, 12]], 0.22).translate(0, 0, 0.2)));
    b.add('#dcd6c6', ...Array.from({ length: 9 }, (_, i) => lift(box(0.62, 0.05, 0.04, 0, 4.7 + i * 0.6, 0.44))));
    const tube = (curve, r, color, closed) => b.glow(color, 1, lift(new THREE.TubeGeometry(curve, closed ? 72 : 2, r, 5, closed).translate(0, 0, 0.45)));
    tube(outline(1.05), 0.085, '#ff4fa0', true); tube(outline(0.82), 0.06, '#ffd23f', true);
    for (const x of [-0.42, 0.42]) tube(new THREE.LineCurve3(new THREE.Vector3(x, 3.9, 0), new THREE.Vector3(x, 10.1, 0)), 0.06, '#3fe0ff', false);
    for (const x of [-0.18, 0, 0.18]) tube(new THREE.LineCurve3(new THREE.Vector3(x, -0.6, 0), new THREE.Vector3(x, 10.6, 0)), 0.025, '#eaf6ff', false);
    tube(new THREE.EllipseCurve(0, 1.6, 0.75, 0.75).getPoints ? new THREE.CatmullRomCurve3(new THREE.EllipseCurve(0, 1.6, 0.75, 0.75).getPoints(16).slice(0, 16).map((p) => new THREE.Vector3(p.x, p.y, 0)), true) : null, 0.05, '#3fe0ff', true);
    b.add('#4c5256', pole(0.3, 0.26, 9, -2.6, -1, -0.4), pole(0.3, 0.26, 9, 2.6, -1, -0.4), box(6.2, 0.4, 0.4, 0, 7.2, -0.3), box(0.4, 9, 0.35, 0, 12, -0.25));
    b.add('#191722', box(8.3, 1.8, 0.35, 0, 4.7, -0.1)).letter(sheet, sheet.plate('music', 8, 1.56, 0, 4.7, 0.12, 1));
    b.lamp(-0.5, 9.4, 0.8, '#ff5fae', 5.5, 0.42, [0, 1]); b.lamp(0.6, 15, 0.8, '#3fe0ff', 3.6, 0.42, [0, 1]); b.lamp(0, 4.7, 0.4, '#ffb42e', 5, 0.35, [0, 1]);
    for (const x of [-2.6, 2.6]) b.solid(x, -0.4, 0.32, 0.32, 'a billboard', 9);
    b.pool(0, 0.1, 4, 7);
    return b;
  },

  courthouse(net, site, sheet) {
    const b = stand(net, site, 27, 17, '#b0a898');
    b.wall('brick', '#96503a', box(26, 9.6, 14, 0, 4.8, -1), box(9, 12.4, 15, 0, 6.2, -1));
    b.add('#e9e0cc', box(26.5, 0.5, 14.5, 0, 9.7, -1), box(26.3, 0.3, 14.3, 0, 5, -1), box(9.5, 0.5, 15.5, 0, 12.4, -1));
    b.add('#55606a', gable(9.8, 2.2, 15.4, 12.6).translate(0, 0, -1));
    // Columns, steps and a pediment
    b.add('#efe7d6', box(12, 0.9, 4.4, 0, 7.9, 7.6), gable(12.4, 2.5, 4.6, 8.35).translate(0, 0, 7.6), ...[-4.9, -1.75, 1.75, 4.9].flatMap((x) => [pole(0.42, 0.36, 6.5, x, 0.95, 9, 16), box(1.05, 0.35, 1.05, x, 0.95, 9), box(1.05, 0.35, 1.05, x, 7.3, 9)]));
    b.wall('stone', '#cfc6b4', box(12.4, 0.95, 4.8, 0, 0.45, 7.7), ...[0, 1, 2, 3].map((i) => box(9, 0.95 - i * 0.22, 0.5, 0, (0.95 - i * 0.22) / 2, 10.3 + i * 0.5)));
    b.letter(sheet, sheet.plate('court', 9.6, 0.74, 0, 7.9, 9.84, 0.45));
    b.add('#4a2f20', box(2, 3.4, 0.12, 0, 2.6, 6.56));
    for (const x of [-11.4, -9, -6.6, 6.6, 9, 11.4]) for (const y of [2.8, 7.2]) b.letter(sheet, sheet.plate('window', 1.35, 2.4, x, y, 6.03, 0.75), sheet.plate('window', 1.35, 2.4, x, y, -8.03, 0.75, Math.PI));
    for (const k of [-1, 1]) for (const z of [-5.5, -1, 3.5]) for (const y of [2.8, 7.2]) b.letter(sheet, sheet.plate('window', 1.35, 2.4, k * 13.03, y, z, 0.75, k * (Math.PI / 2)));
    // The clock tower
    b.wall('brick', '#96503a', box(5.4, 7, 5.4, 0, 15.6, -1));
    b.add('#efe7d6', box(6, 0.5, 6, 0, 19.2, -1), box(5, 4.4, 5, 0, 21.6, -1), box(5.8, 0.5, 5.8, 0, 24, -1), ...[-1, 1].flatMap((i) => [-1, 1].map((k) => box(0.8, 4.6, 0.8, i * 2.4, 21.6, -1 + k * 2.4))));
    for (let k = 0; k < 4; k++) { const t = (k * Math.PI) / 2; b.letter(sheet, sheet.plate('clock', 3.1, 3.1, Math.sin(t) * 2.56, 21.6, -1 + Math.cos(t) * 2.56, 1, t)); }
    b.lamp(0, 21.6, 1.7, '#ffe7b0', 4.4, 0.55, [0, 1]); for (const k of [-1, 1]) b.lamp(k * 2.7, 21.6, -1, '#ffe7b0', 4.4, 0.55, [k, 0]);
    b.add('#efe7d6', ...Array.from({ length: 8 }, (_, i) => pole(0.2, 0.18, 2.6, Math.cos((i * Math.PI) / 4) * 1.9, 24.2, -1 + Math.sin((i * Math.PI) / 4) * 1.9, 8)), pole(2.3, 2.3, 0.35, 0, 26.7, -1, 20));
    b.glow('#c6913a', 0.45, new THREE.SphereGeometry(2.2, 20, 10, 0, 7, 0, Math.PI / 2).scale(1, 1.15, 1).translate(0, 27, -1)).add('#d8b04e', pole(0.12, 0.03, 2.6, 0, 29.4, -1, 6));
    b.lamp(0, 25.6, -1, WARM, 2.4, 0.7);
    // The square: walks, lamps, benches, a flag
    const drop = (x, z) => net.height(b.world(x, z).x, b.world(x, z).z) - b.y;
    const walk = (x0, z0, x1, z1, w) => { const n = Math.ceil(Math.hypot(x1 - x0, z1 - z0) / 4); for (let i = 0; i < n; i++) { const p = (t) => { const [x, z] = [x0 + (x1 - x0) * t, z0 + (z1 - z0) * t]; return [x, drop(x, z) - 0.06, z]; }; b.add('#c9bfae', beam(p(i / n), p((i + 1) / n), 0.3, w)); } };
    walk(0, 12, 0, 39.3, 4); walk(-24, 34.6, 24, 34.6, 2.6); walk(-22, 22, 22, 22, 2);
    for (const [x, z] of [[-3.6, 16], [3.6, 16], [-3.6, 28], [3.6, 28], [-18, 32], [18, 32]]) {
      const y = drop(x, z);
      b.add('#23282a', pole(0.1, 0.06, 3.6, x, y - 0.1, z, 8), pole(0.2, 0.16, 0.5, x, y - 0.1, z, 8)).glow('#fff0cc', 1, new THREE.SphereGeometry(0.26, 10, 8).translate(x, y + 3.75, z));
      b.lamp(x, y + 3.75, z, WARM, 1.7, 0.85); b.pool(x, y + 0.08, z, 6); b.solid(x, z, 0.12, 0.12, 'a lamp post', 4);
    }
    for (const x of [-9, 9]) { const y = drop(x, 24); b.add('#6f4a30', box(2.2, 0.09, 0.6, x, y + 0.5, 24), box(2.2, 0.6, 0.08, x, y + 0.9, 23.7)).add('#2b2f31', box(0.1, 0.5, 0.6, x - 0.9, y + 0.25, 24), box(0.1, 0.5, 0.6, x + 0.9, y + 0.25, 24)); }
    const y = drop(10, 15);
    b.add('#d5d9da', pole(0.09, 0.06, 11, 10, y, 15)).add('#b5232d', box(2, 0.9, 0.03, 11.1, y + 9.9, 15)).add('#f4f1e8', box(2, 0.28, 0.035, 11.1, y + 9.9, 15)).add('#28407a', box(0.85, 0.6, 0.04, 10.5, y + 10.05, 15));
    b.solid(0, -1, 13, 7, 'the courthouse', 10); b.solid(0, 8, 6.2, 3, 'the courthouse', 8);
    b.trees = [[-15, 17], [15, 18], [-12, 29], [13, 29], [-21, 25], [21, 26]].map(([x, z], i) => ({ ...b.world(x, z), y: b.y + drop(x, z) - 0.1, kind: i % 3 === 2 ? 'myrtle' : 'oak', scale: 0.72 + (i % 3) * 0.08, turn: i * 1.7, tint: 1 }));
    return b;
  },

  peach(net, site) {
    const b = new Sight({ ...site, y: net.getTerrainHeight(site.x, site.z), yaw: 0.5 });
    b.add('#e8e3d6', pole(3.4, 1.7, 5, 0, -1, 0, 24), pole(1.7, 1.5, 17, 0, 4, 0, 24), pole(1.5, 4.4, 4.2, 0, 21, 0, 24)).add('#5b6367', box(1.2, 2.3, 0.1, 0, 1, 3.05));
    const fruit = new THREE.SphereGeometry(7.6, 40, 28);
    const p = fruit.attributes.position;
    for (let i = 0; i < p.count; i++) { // the crease, and a dimple round the stem
      const [x, y, z] = [p.getX(i) / 7.6, p.getY(i) / 7.6, p.getZ(i) / 7.6];
      const crease = Math.exp(-((x / 0.16) ** 2)) * (z > -0.2 ? 1 : 0) * 0.09;
      const r = 1 - crease - 0.16 * Math.exp(-(((1 - y) / 0.13) ** 2)) + 0.05 * Math.exp(-(((1 + y) / 0.2) ** 2));
      p.setXYZ(i, x * 7.6 * r, y * 7.6 * r * 0.95, z * 7.6 * r);
    }
    fruit.computeVertexNormals();
    const flesh = tint(fruit, '#ffffff', 0.42);
    const [yellow, orange, blush, c] = ['#f3b04a', '#ee8436', '#c93c22'].map((h) => new THREE.Color(h)).concat(new THREE.Color());
    const at = flesh.attributes.position;
    for (let i = 0; i < at.count; i++) {
      const [x, y, z] = [at.getX(i) / 7.6, at.getY(i) / 7.6, at.getZ(i) / 7.6];
      const k = 0.5 + 0.3 * y + 0.35 * x + 0.12 * Math.sin(z * 5 + y * 3);
      c.copy(yellow).lerp(orange, Math.min(1, Math.max(0, k * 1.6))).lerp(blush, Math.min(1, Math.max(0, k * 1.7 - 0.75)));
      flesh.attributes.color.setXYZ(i, c.r, c.g, c.b);
    }
    flesh.deleteAttribute('uv');
    b.raw = flesh.translate(0, 31.6, 0);
    b.add('#6b4a2c', beam([0, 37, 0], [0.7, 40.4, 0.3], 0.6));
    const leaf = new THREE.SphereGeometry(1, 14, 8).scale(3.9, 0.22, 1.5);
    b.glow('#4f8a3c', 0.3, leaf.clone().rotateZ(-0.32).translate(4, 39.2, 0.6), leaf.rotateZ(0.42).rotateY(0.7).translate(-2.6, 39.2, 1.4));
    b.lamp(0, 41, 0, '#ff3b2a', 1.8, 0.9);
    for (let k = 0; k < 3; k++) { const a = (k * 2 * Math.PI) / 3; b.add('#33373a', box(0.6, 0.6, 0.6, Math.cos(a) * 9, 0.2, Math.sin(a) * 9)); b.lamp(Math.cos(a) * 9, 0.6, Math.sin(a) * 9, '#fff0c8', 1, 0.6); }
    b.solid(0, 0, 3, 3, 'the water tower', 20);
    return b;
  },
};
const REACH = { courthouse: 260, peach: 420, silos: 60, guitar: 60, barn: 60 }; // tall ones are seen from afar

/** All of them. trees: list to which the square's are added. Returns [sights, lots to pave]. */
export function buildSights(scene, net, solids, trees) {
  const sheet = new Lettering(PIECES);
  const list = net.land.sites.filter((o) => BUILD[o.id]).map((site) => {
    const b = BUILD[site.id](net, site, sheet);
    b.reach = REACH[site.id] ?? 20;
    trees.push(...(b.trees ?? []));
    return b;
  });
  for (const { state, from, road: id, s } of net.borders) { // where a state begins, on both sides of the road
    const road = net.road[id];
    for (const [dir, name] of road.oneWay ? [[1, state]] : [[1, state], [-1, from]]) {
      const p = net.sample(road, s);
      const lat = dir * ((dir > 0 ? net.pavedRight(road, s) : road.paved) + 5.6);
      const [x, z] = [p.x - p.dz * lat, p.z + p.dx * lat];
      const b = monument(sheet, name, { x, z, y: net.height(x, z), yaw: Math.atan2(-p.dx * dir, -p.dz * dir) });
      b.reach = 20;
      list.push(b);
    }
  }
  for (const b of list) {
    b.finish(scene, b.reach);
    if (b.raw) { // the peach's own colors
      const like = scene.children.findLast((o) => o.position.x === b.x && o.position.z === b.z && o.geometry.attributes.color?.itemSize === 4);
      const mesh = new THREE.Mesh(b.raw, like.material);
      mesh.position.copy(like.position);
      mesh.rotation.copy(like.rotation);
      mesh.castShadow = true;
      mesh.userData.still = like.userData.still;
      scene.add(mesh);
    }
    solids.push(...b.solids);
  }
  return [list, list.filter((b) => b.lot).map((b) => b.lot)];
}
