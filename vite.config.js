import { createHash } from 'node:crypto';
import { existsSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { join, sep } from 'node:path';
import { defineConfig } from 'vite';
import { sortClips } from './src/audio/recordings.js';
import { VEHICLES } from './src/garage.js';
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
        .filter((f) => f.isFile() && f.name !== 'sw.js' && !f.name.startsWith('draco_') && !f.parentPath.endsWith('launch')) // Draco: only for compressed models; iPhones keep the launch pictures themselves
        .map((f) => join(f.parentPath, f.name).slice(join(dir, sep).length).split(sep).join('/'))
        .sort();
      const source = readFileSync(join(root, 'src/sw.js'), 'utf8');
      const hash = createHash('sha256').update(source);
      for (const f of files) hash.update(f).update(readFileSync(join(dir, f)));
      const isModel = (f) => f.endsWith('.glb') || (f.startsWith('audio/') && f.endsWith('.mp3')); // kept once its car has been driven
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
 * 'virtual:models' names the vehicles of src/vehicles.config.js whose .glb file is there, and its artist. Without any, the loader is left out of the
 * build and nothing is asked for that is not there.
 */
function vehicleModels() {
  const ID = 'virtual:models';
  let folder;
  let root;
  return {
    name: 'vehicle-models',
    configResolved(config) { root = config.publicDir; folder = join(root, 'models'); },
    resolveId(id) { return id === ID ? `\0${ID}` : null; },
    load(id) {
      if (id !== `\0${ID}`) return null;
      const there = VEHICLES.filter((v) => existsSync(join(root, v.filePath)));
      for (const f of existsSync(folder) ? readdirSync(folder) : []) {
        if (f.endsWith('.glb') && !there.some((v) => v.filePath === `models/${f}`)) this.warn(`public/models/${f} has no entry in src/vehicles.config.js`);
      }
      const models = there.map((v) => describe(v.slug, readFileSync(join(root, v.filePath)))).sort((a, b) => (a.slug < b.slug ? -1 : 1));
      return `export const models = ${JSON.stringify(models)};\nexport const loader = ${models.length ? "() => import('/src/glb.js')" : 'null'};`;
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

/** 'virtual:recordings' says which real recordings are in public/audio, by vehicle: { 'ford-f150': ['idle', 'accel'] }. */
function vehicleRecordings() {
  const ID = 'virtual:recordings';
  let folder;
  return {
    name: 'vehicle-recordings',
    configResolved(config) { folder = join(config.publicDir, 'audio'); },
    resolveId(id) { return id === ID ? `\0${ID}` : null; },
    load(id) {
      if (id !== `\0${ID}`) return null;
      const files = !existsSync(folder) ? [] : readdirSync(folder, { recursive: true, withFileTypes: true })
        .filter((f) => f.isFile() && !f.name.startsWith('.')).map((f) => join(f.parentPath, f.name).slice(join(folder, sep).length).split(sep).join('/'));
      const { there, strange } = sortClips(files, VEHICLES.map((v) => v.slug));
      for (const f of strange) this.warn(`public/audio/${f} is not played: it should be <vehicle>/idle.mp3, accel.mp3, engine_mid.mp3 or horn.mp3`);
      return `export default ${JSON.stringify(there)};`;
    },
    configureServer(server) {
      const changed = (file) => {
        if (!file.startsWith(folder)) return;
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
  build: { chunkSizeWarningLimit: 1900 }, // three.js is most of the bundle
  plugins: [vehicleModels(), vehicleRecordings(), offlineCopy()],
});
