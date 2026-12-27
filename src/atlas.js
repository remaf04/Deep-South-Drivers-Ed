// Many small pictures on a few big ones, so that whatever wears them can be drawn in one go.
import { canvasTexture } from './surfaces.js';

const MARGIN = 16; // px that each picture's edge goes on round it, so that nothing of its neighbors shows from far off
const LARGEST = 4096; // px: what every phone takes

/**
 * Where to put boxes of [w, h] on pages of at most limit x limit, tallest first, in rows.
 * Returns { spots: [{ page, x, y }] in the order of boxes, pages: [[w, h]] }.
 */
export function pack(boxes, { margin = MARGIN, limit = LARGEST } = {}) {
  const spots = [];
  const pages = [];
  const area = boxes.reduce((sum, [w, h]) => sum + (w + 2 * margin) * (h + 2 * margin), 0);
  const widest = Math.max(...boxes.map(([w]) => w + 2 * margin));
  const wide = Math.min(limit, Math.max(widest, 2 ** Math.ceil(Math.log2(Math.sqrt(area)))));
  let [x, y, row] = [0, 0, 0];
  for (const i of boxes.map((_, k) => k).sort((a, b) => boxes[b][1] - boxes[a][1] || a - b)) {
    const [w, h] = boxes[i].map((n) => n + 2 * margin);
    if (w > wide || h > limit) throw new Error(`Too big for an atlas: ${boxes[i]}`);
    if (x + w > wide) { [x, y] = [0, y + row]; row = 0; }
    if (!pages.length || y + h > limit) { pages.push([0, 0]); [x, y, row] = [0, 0, 0]; }
    const page = pages.at(-1);
    spots[i] = { page: pages.length - 1, x: x + margin, y: y + margin };
    [x, row] = [x + w, Math.max(row, h)];
    [page[0], page[1]] = [Math.max(page[0], x), Math.max(page[1], y + h)];
  }
  return { spots, pages };
}

/** Pictures { w, h (px), draw(ctx, w, h) } on as few textures as they fit on. Returns [{ map, uv: [u0, v0, u1, v1], page }] and their maps. */
export function atlas(pictures) {
  const { spots, pages } = pack(pictures.map(({ w, h }) => [w, h]));
  const small = document.createElement('canvas'); // each is drawn here first: copying from the big one itself is slow
  const pen = small.getContext('2d');
  const maps = pages.map(([W, H], page) => canvasTexture(W, H, (ctx) => pictures.forEach(({ w, h, draw }, i) => {
    const { x, y } = spots[i];
    if (spots[i].page !== page) return;
    small.width = w; // this also wipes it
    small.height = h;
    draw(pen, w, h);
    const M = MARGIN;
    for (const [sx, sw, dx, dw] of [[0, 1, -M, M], [0, w, 0, w], [w - 1, 1, w, M]]) { // its outermost pixels go on over the margin
      for (const [sy, sh, dy, dh] of [[0, 1, -M, M], [0, h, 0, h], [h - 1, 1, h, M]]) ctx.drawImage(small, sx, sy, sw, sh, x + dx, y + dy, dw, dh);
    }
  })));
  return { maps, faces: spots.map(({ page, x, y }, i) => {
    const [W, H] = pages[page];
    return { page, uv: [x / W, 1 - (y + pictures[i].h) / H, (x + pictures[i].w) / W, 1 - y / H] };
  }) };
}
