// The loading screen: honest about how far along it is, and gone at the end.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

const page = readFileSync(new URL('../index.html', import.meta.url), 'utf8');
const node = () => ({ style: {}, set: {}, setAttribute(k, v) { this.set[k] = v; }, classList: { names: new Set(), add(n) { this.names.add(n); }, remove(n) { this.names.delete(n); } }, remove() { this.gone = true; } });
const nodes = { loading: node(), 'loading-text': node(), 'loading-bar': node() };
globalThis.document = { getElementById: (id) => (nodes[id]?.gone ? null : nodes[id] ?? null), documentElement: node() };
globalThis.requestAnimationFrame = () => {}; // a page out of sight never draws
const { inParts, loaded, loading } = await import('../src/boot.js');

test('a builder runs to its end part by part, and the bar only goes forward', async () => {
  const bars = [];
  function* steps() { for (const [text, share] of [['One', 0], ['Two', 0.5], ['Three', 0.9]]) { yield [text, share]; bars.push([nodes['loading-text'].textContent, nodes['loading-bar'].style.transform]); } return 'built'; }
  assert.equal(await inParts(steps(), 0.2, 0.6), 'built');
  assert.deepEqual(bars, [['One', 'scaleX(0.2)'], ['Two', 'scaleX(0.4)'], ['Three', 'scaleX(0.56)']]);
  assert.equal(nodes.loading.set['aria-valuenow'], 56);
});

test('it goes away once, and later calls do no harm', async () => {
  loaded();
  assert.ok(nodes.loading.classList.names.has('done'));
  await new Promise((r) => { setTimeout(r, 500); });
  assert.ok(nodes.loading.gone);
  loaded();
  await loading('late', 1);
});

test('it comes first in the page, works without the style sheet, and every launch picture is there', () => {
  assert.ok(page.indexOf('html.loading') < page.indexOf('rel="stylesheet"'));
  assert.ok(page.indexOf('id="loading"') < page.indexOf('id="view"'));
  const pictures = [...page.matchAll(/apple-touch-startup-image" href="\.\/([^"]+)" media="\(device-width: (\d+)px\) and \(device-height: (\d+)px\) and \(-webkit-device-pixel-ratio: (\d)\)/g)];
  assert.equal(pictures.length, 11);
  for (const [, file, w, h, r] of pictures) {
    const png = readFileSync(new URL(`../public/${file}`, import.meta.url));
    assert.deepEqual([png.readUInt32BE(16), png.readUInt32BE(20)], [w * r, h * r], file);
  }
});
