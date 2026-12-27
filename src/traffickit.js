// A loaded model as other drivers have it: one shape for fleetwork(), without pictures, calipers or anything inside.
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { GLASS, onWheels, paint } from './bodies.js';
import { lampBoxes, lampShape } from './coachwork.js';
import { modelLamps, skinLamps } from './modellamps.js';
import { isGlass } from './nodenames.js';

export const TRAFFIC_TRIANGLES = 32000; // more than that, a dozen times over, and a busy street is no longer smooth

const all = ({ parts, wheels, lights }) => [...parts, ...(wheels ?? []).flat(), ...Object.values(lights).flat()];
export const trianglesOf = (body) => all(body).reduce((n, { geometry: g }) => n + g.index.count / 3, 0);

/** The color of a picture as a whole */
function average(map) {
  if (!map?.image || typeof document === 'undefined') return new THREE.Color('#ffffff');
  const canvas = Object.assign(document.createElement('canvas'), { width: 1, height: 1 });
  const ctx = canvas.getContext('2d');
  ctx.drawImage(map.image, 0, 0, 1, 1);
  const [r, g, b] = ctx.getImageData(0, 0, 1, 1).data;
  return new THREE.Color().setRGB(r / 255, g / 255, b / 255, THREE.SRGBColorSpace);
}

const bare = (g) => { const own = g.index ? g.toNonIndexed() : g.clone(); for (const name of Object.keys(own.attributes)) if (name !== 'position' && name !== 'normal') own.deleteAttribute(name); if (!own.attributes.normal) own.computeVertexNormals(); return own; };

/** { shell, fixed, hubs, head, brake, left, right } like buildModel(). */
export function trafficShape(v, body) {
  const { parts, wheels, lights, lamps } = body;
  const colored = ({ geometry, material: m }) => {
    if (isGlass(m.name, m)) return paint(bare(geometry), GLASS);
    return paint(bare(geometry), `#${m.color.clone().multiply(average(m.map)).getHexString()}`, m.metalness > 0.4 ? 'chrome' : 'matte');
  };
  const turned = (wheels ?? []).flatMap((list, i) => list.map((p) => {
    const x = i < 2 ? v.axle : -v.axle;
    return { g: colored({ ...p, geometry: p.geometry.clone().translate(x, v.wheelRadius, ((i % 2 ? 1 : -1) * v.track) / 2) }), x, r: v.wheelRadius };
  }));
  const painted = parts.filter((p) => p.tinted);
  const places = lamps ? modelLamps(body, v) : skinLamps(body, lampBoxes(v));
  const lit = (list, kind) => mergeGeometries(list.map((at) => bare(at.geometry ?? lampShape(v, at, kind))));
  const own = (list) => (list?.some((l) => !l.glow) ? mergeGeometries(list.filter((l) => !l.glow).map((l) => bare(l.geometry))) : null);
  return {
    shell: mergeGeometries((painted.length ? painted : parts.slice(0, 1)).map((p) => bare(p.geometry))),
    ...onWheels(parts.filter((p) => (painted.length ? !p.tinted : p !== parts[0])).map(colored), turned),
    head: own(lights.head) ?? lit(places.head, 'head'),
    brake: own(lights.brake ?? lights.tail) ?? lit(places.brake, 'brake'),
    left: own(lights.left) ?? lit(places.left, 'turn'), right: own(lights.right) ?? lit(places.right, 'turn'),
  };
}
