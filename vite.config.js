import { createHash } from 'node:crypto';
import { existsSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { join, sep } from 'node:path';
import { defineConfig } from 'vite';
import { describe } from './src/modelfile.js';

/** Writes dist/sw.js with the list of every built file, and a version that changes when any of them does. */
function offlineCopy() {
  let root;
  return {
    name: 'offline-copy',
    apply: 'build',
    configResolved(config) { root = config.root; },
    writeBundle({ dir }) {
      const files = readdirSync(dir, { recursive: true, withFileTypes: true })
        .filter((f) => f.isFile() && f.name !== 'sw.js' && !f.name.startsWith('draco_')) // Draco: only for compressed models
        .map((f) => join(f.parentPath, f.name).slice(join(dir, sep).length).split(sep).join('/'))
        .sort();
      const source = readFileSync(join(root, 'src/sw.js'), 'utf8');
      const hash = createHash('sha256').update(source);
      for (const f of files) hash.update(f).update(readFileSync(join(dir, f)));
      const isModel = (f) => f.endsWith('.glb');
      const list = files.filter((f) => !isModel(f)).map((f) => (f === 'index.html' ? './' : `./${f}`));
      const models = Object.fromEntries(files.filter(isModel).map((f) => [`./${f}`, createHash('sha256').update(readFileSync(join(dir, f))).digest('hex').slice(0, 12)]));
      writeFileSync(join(dir, 'sw.js'), source
        .replace('__VERSION__', hash.digest('hex').slice(0, 12))
        .replace("['__FILES__']", JSON.stringify(list))
        .replace("{ __MODELS__: '' }", JSON.stringify(models)));
    },
  };
}

/**
 * 'virtual:models' names the .glb files in public/models and their artists. Without any, the loader is left out of the
 * build and nothing is asked for that is not there.
 */
function vehicleModels() {
  const ID = 'virtual:models';
  let folder;
  return {
    name: 'vehicle-models',
    configResolved(config) { folder = join(config.publicDir, 'models'); },
    resolveId(id) { return id === ID ? `\0${ID}` : null; },
    load(id) {
      if (id !== `\0${ID}`) return null;
      const slugs = existsSync(folder) ? readdirSync(folder).filter((f) => f.endsWith('.glb')).map((f) => f.slice(0, -4)).sort() : [];
      const models = slugs.map((slug) => describe(slug, readFileSync(join(folder, `${slug}.glb`))));
      return `export const models = ${JSON.stringify(models)};\nexport const loader = ${slugs.length ? "() => import('/src/glb.js')" : 'null'};`;
    },
    configureServer(server) {
      const changed = (file) => {
        if (!file.startsWith(folder) || !file.endsWith('.glb')) return;
        const module = server.moduleGraph.getModuleById(`\0${ID}`);
        if (module) server.moduleGraph.invalidateModule(module);
        server.ws.send({ type: 'full-reload' });
      };
      for (const type of ['add', 'unlink', 'change']) server.watcher.on(type, changed);
    },
  };
}

export default defineConfig({
  base: './',
  build: { chunkSizeWarningLimit: 1300 }, // three.js is most of the bundle
  plugins: [vehicleModels(), offlineCopy()],
});
