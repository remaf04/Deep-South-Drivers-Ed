// Loads a vehicle's .glb file and makes it into a body for the game, see modelshape.js. Fetched only when there is such a file.
import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { DRACOLoader } from 'three/examples/jsm/loaders/DRACOLoader.js';
import { vehicleOf } from './garage.js';
import { readModel } from './modelshape.js';

const loader = new GLTFLoader().setDRACOLoader(new DRACOLoader())
  // Pictures inside the file as plain images: a page with strict rules may not fetch() them
  .register((parser) => { parser.textureLoader = new THREE.TextureLoader(parser.options.manager); return { name: 'plain-images' }; });

/** See readModel(). What the model lacks goes to the console, and the rest of it is used. */
export async function loadBody(url, slug) {
  const { scene, asset } = await loader.loadAsync(url);
  const body = readModel(scene, vehicleOf(slug), { lamps: asset.extras?.lamps ?? null });
  for (const text of body.warnings) console.warn(`${url}: ${text}`);
  return body;
}
