// Turns a .glb file from public/models into the body of the student's car. Loaded only when there is such a file.
// glTF cars face +Z with +Y up; ours face +x. Size and place come from the garage, not from the file.
import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { DRACOLoader } from 'three/examples/jsm/loaders/DRACOLoader.js';
import { vehicleOf } from './garage.js';

const loader = new GLTFLoader().setDRACOLoader(new DRACOLoader())
  // Pictures inside the file as plain images: a page with strict rules may not fetch() them
  .register((parser) => { parser.textureLoader = new THREE.TextureLoader(parser.options.manager); return { name: 'plain-images' }; });
const PAINTED = /paint|body/i; // materials that take the car's color
const WHEEL = /wheel|tire|tyre|rim/i;

/** Its own colors and pictures, in a material that the sky shows in as it does in our cars. */
function plain(m) {
  const { color, map, vertexColors, transparent, opacity, alphaTest, side, emissive, emissiveMap, metalness = 0, name } = m;
  const material = new THREE.MeshStandardMaterial({ roughness: Math.max(0.15, m.roughness ?? 0.6), metalness: map ? 0 : Math.min(0.6, metalness), map, vertexColors, transparent, opacity, alphaTest, side, emissiveMap, name });
  if (color) material.color.copy(color);
  if (emissive) material.emissive.copy(emissive);
  if (metalness > 0.5 && !map && Math.max(material.color.r, material.color.g, material.color.b) < 0.05) material.color.set('#8d9499');
  return material;
}

const named = (o, root) => { for (let p = o; p && p !== root; p = p.parent) if (WHEEL.test(p.name)) return true; return false; };

/** { parts, wheels }: every part but the wheels, or all if wheels is null; and front left, front right, rear left, rear right, round their hubs. */
export function shape(scene, slug) {
  const { length, axle, track, wheelRadius } = vehicleOf(slug);
  scene.updateMatrixWorld(true);
  const box = new THREE.Box3().setFromObject(scene, true);
  const size = box.getSize(new THREE.Vector3());
  const sideways = size.x > size.z * 1.2; // some files face +X already
  const fit = new THREE.Matrix4().makeRotationY(sideways ? 0 : Math.PI / 2)
    .premultiply(new THREE.Matrix4().makeScale(...Array(3).fill(length / (sideways ? size.x : size.z))));
  const placed = box.clone().applyMatrix4(fit);
  const middle = placed.getCenter(new THREE.Vector3());
  fit.premultiply(new THREE.Matrix4().makeTranslation(-middle.x, -placed.min.y, -middle.z));

  const materials = new Map();
  const all = [];
  scene.traverse((o) => {
    if (!o.isMesh) return;
    let g = o.geometry.clone();
    if (Array.isArray(o.material)) g.groups.length = 0;
    const source = Array.isArray(o.material) ? o.material[0] : o.material;
    if (!g.attributes.normal) g.computeVertexNormals();
    g = g.applyMatrix4(new THREE.Matrix4().multiplyMatrices(fit, o.matrixWorld));
    if (!materials.has(source)) materials.set(source, plain(source));
    all.push({ geometry: g, material: materials.get(source), tinted: PAINTED.test(source.name), wheel: named(o, scene) });
  });

  // Wheels turn if there are parts for each of the four
  const wheels = [[], [], [], []];
  const rest = [];
  for (const part of all) {
    part.geometry.computeBoundingBox();
    const c = part.geometry.boundingBox.getCenter(new THREE.Vector3());
    const near = Math.abs(Math.abs(c.x) - axle) < 0.5 && Math.abs(Math.abs(c.z) - track / 2) < 0.4 && Math.abs(c.y - wheelRadius) < 0.3;
    if (part.wheel && near) wheels[(c.x > 0 ? 0 : 2) + (c.z > 0 ? 1 : 0)].push(part); else rest.push(part);
  }
  if (!wheels.every((w) => w.length)) return { parts: all, wheels: null };
  return {
    parts: rest,
    wheels: wheels.map((parts) => {
      const hub = parts.reduce((b, p) => b.union(p.geometry.boundingBox), new THREE.Box3()).getCenter(new THREE.Vector3());
      return parts.map((p) => ({ ...p, geometry: p.geometry.clone().translate(-hub.x, -hub.y, -hub.z) }));
    }),
  };
}

export async function loadBody(url, slug) {
  const { scene, asset } = await loader.loadAsync(url);
  return { ...shape(scene, slug), lamps: asset.extras?.lamps ?? null };
}
