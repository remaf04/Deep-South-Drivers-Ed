import { createHash } from 'node:crypto';
import { readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { join, sep } from 'node:path';
import { defineConfig } from 'vite';

/** Writes dist/sw.js with the list of every built file, and a version that changes when any of them does. */
function offlineCopy() {
  let root;
  return {
    name: 'offline-copy',
    apply: 'build',
    configResolved(config) { root = config.root; },
    writeBundle({ dir }) {
      const files = readdirSync(dir, { recursive: true, withFileTypes: true })
        .filter((f) => f.isFile() && f.name !== 'sw.js')
        .map((f) => join(f.parentPath, f.name).slice(join(dir, sep).length).split(sep).join('/'))
        .sort();
      const source = readFileSync(join(root, 'src/sw.js'), 'utf8');
      const hash = createHash('sha256').update(source);
      for (const f of files) hash.update(f).update(readFileSync(join(dir, f)));
      const list = files.map((f) => (f === 'index.html' ? './' : `./${f}`));
      writeFileSync(join(dir, 'sw.js'), source
        .replace('__VERSION__', hash.digest('hex').slice(0, 12))
        .replace("['__FILES__']", JSON.stringify(list)));
    },
  };
}

export default defineConfig({
  base: './',
  build: { chunkSizeWarningLimit: 1200 }, // three.js is most of the bundle
  plugins: [offlineCopy()],
});
