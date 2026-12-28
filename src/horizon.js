// Far silhouettes that haze over with distance: here a moon rocket in northern Alabama; Atlanta is in atlanta.js. Farther
// away than the camera reaches they are drawn nearer and as much smaller, which looks the same.
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { frameOf, takePicture, textures } from './impostors.js';
import { box, pole, tint } from './kit.js';
import { night } from './nightview.js';
import { lambert } from './surfaces.js';

const NEAREST = 700; // m from the camera at which something farther away is drawn
const SEEN = 1750;
const PICTURE_FROM = 360; // m beyond which the rocket is a picture of itself, taken from SIDES sides
const SIDES = 16;

/** Lit by its surroundings, but hazed by its true distance. The alpha of the vertex colors is its own light at night. picture: see pictureOf(). */
export function hazy(options, haze, picture = null) {
  const material = lambert('#ffffff', { vertexColors: !picture, fog: false, ...options });
  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, { night: night.night, haze: haze.amount, hazeTone: haze.tone });
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nuniform float night, haze;\nuniform vec3 hazeTone;')
      .replace('#include <color_fragment>', picture ? 'vec4 vColor = texture2D(bumps, vMapUv);' : 'diffuseColor.rgb *= vColor.rgb;')
      .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\ntotalEmissiveRadiance = mix(vec3(0.0), diffuseColor.rgb * vColor.a * 1.5 + totalEmissiveRadiance, night);')
      .replace('#include <opaque_fragment>', 'outgoingLight = mix(outgoingLight, hazeTone + 0.25 * night * totalEmissiveRadiance, haze);\n#include <opaque_fragment>');
    if (!picture) return;
    Object.assign(shader.uniforms, picture);
    shader.fragmentShader = shader.fragmentShader.replace('uniform float night', 'uniform sampler2D bumps;\nuniform vec2 spin;\nuniform float night').replace('#include <normal_fragment_maps>', `
      vec3 bump = vColor.xyz * 2.0 - 1.0;
      normal = normalize((viewMatrix * vec4(spin.x * bump.x + spin.y * bump.z, bump.y, spin.x * bump.z - spin.y * bump.x, 0.0)).xyz);`);
  };
  if (picture) material.customProgramCacheKey = () => 'hazy picture';
  return material;
}

/** 110 m of moon rocket on a stand. */
function rocket() {
  const parts = [];
  const [white, black] = ['#eef0ee', '#1d1f22'];
  const add = (color, lit, ...g) => parts.push(...g.map((o) => { const t = tint(o, color, lit); t.deleteAttribute('uv'); return t; }));
  const stage = (r0, r1, y, h) => add(white, 0.5, pole(r0, r1, h, 0, y, 0, 32));
  const quarter = (r, y, h, shift = 0) => { for (let k = 0; k < 2; k++) add(black, 0.1, new THREE.CylinderGeometry(r + 0.06, r + 0.06, h, 10, 1, true, k * Math.PI + shift, Math.PI / 2).translate(0, y + h / 2, 0)); };
  stage(5.05, 5.05, 4, 42); quarter(5.05, 5, 8.5); quarter(5.05, 13.5, 6, Math.PI / 2); quarter(5.05, 30, 8);
  add(black, 0.1, pole(5.12, 5.12, 2.4, 0, 43.6, 0, 32));
  stage(5.05, 5.05, 46, 25); add(black, 0.1, pole(5.12, 5.12, 1.5, 0, 48, 0, 32)); quarter(5.05, 60, 5, 0.8);
  add(black, 0.1, pole(5.05, 3.35, 5.6, 0, 71, 0, 32));
  stage(3.32, 3.32, 76.6, 13.5); quarter(3.32, 77, 5); add(black, 0.1, pole(3.4, 3.4, 0.9, 0, 90, 0, 32));
  stage(3.32, 1.98, 91, 8.5); add('#cfd4d6', 0.5, pole(1.96, 1.96, 7.2, 0, 99.5, 0, 24)); stage(1.98, 0.4, 106.7, 3.4);
  add('#b9372c', 0.5, pole(0.34, 0.3, 7, 0, 110, 0, 8)); add(white, 0.5, pole(0.3, 0.02, 1.6, 0, 117, 0, 8));
  for (let k = 0; k < 4; k++) {
    const a = (k * Math.PI) / 2 + Math.PI / 4;
    add('#8d9294', 0.2, pole(1.9, 0.9, 5, Math.cos(a) * 3.3, 0.6, Math.sin(a) * 3.3, 14));
    add(white, 0.5, new THREE.CylinderGeometry(0.8, 2.2, 8.5, 12).translate(Math.cos(a) * 5, 8.2, Math.sin(a) * 5));
    add(white, 0.5, box(3.6, 4.6, 0.3, 7.2, 6.6, 0).rotateY(-a));
  }
  for (const y of [22, 52, 82]) add('#a83028', 0.35, box(0.9, 7, 0.12, 0, y, (y > 76 ? 3.32 : 5.05) + 0.05), box(0.9, 7, 0.12, 0, y, -(y > 76 ? 3.32 : 5.05) - 0.05)); // letters, from here only stripes
  add('#a9a598', 0.3, pole(13, 13, 2.4, 0, -1.6, 0, 24)); // the slab
  add('#6f777b', 0.25, box(1.6, 60, 1.6, -9.5, 30, 0), ...[14, 30, 46, 58].map((y) => box(5, 0.8, 0.9, -7, y, 0)));
  return mergeGeometries(parts);
}

/** Pictures of g from SIDES sides on one plane. Returns { plane, map, uniforms, turn(angle): show the side for a viewer at that angle }. */
function pictureOf(g) {
  const [w, h] = [96, 384];
  const [tones, shapes] = [new Uint8Array(w * SIDES * h * 4), new Uint8Array(w * SIDES * h * 4)];
  const frame = frameOf(g);
  const paint = (c, u, v, facing, out) => { [out[0], out[1], out[2], out[3]] = c; return true; };
  for (let k = 0; k < SIDES; k++) takePicture(g, (k / SIDES) * 2 * Math.PI, frame, [k * w, 0, w, h], w * SIDES, tones, shapes, paint);
  const [map, bumps] = textures(tones, shapes, w * SIDES, h);
  map.repeat.set(1 / SIDES, 1);
  const uniforms = { bumps: { value: bumps }, spin: { value: new THREE.Vector2(1, 0) } };
  const plane = new THREE.PlaneGeometry(frame.half * 2, frame.high - frame.low).translate(0, (frame.high + frame.low) / 2, 0);
  return { plane, map, uniforms, turn(angle) {
    const side = Math.round((angle / (2 * Math.PI)) * SIDES);
    map.offset.x = (((side % SIDES) + SIDES) % SIDES) / SIDES;
    return (side / SIDES) * 2 * Math.PI; // the angle it was taken from
  } };
}

/** Returns { update(eye, fogColor, storm), glow(glows) }. */
export function buildHorizon(scene, net) {
  const list = [];
  const add = (x, z, y, geometry, options, lamps, turn = 0) => {
    const haze = { amount: { value: 0 }, tone: { value: new THREE.Color() } };
    const mesh = new THREE.Mesh(geometry, hazy(options, haze));
    mesh.frustumCulled = false;
    mesh.userData.moves = true;
    mesh.rotation.y = turn;
    scene.add(mesh);
    const o = { mesh, haze, x, y, z, lamps, turn };
    list.push(o);
    return o;
  };
  const site = net.land.sites.find((o) => o.id === 'rocket');
  const shape = rocket();
  const far = add(site.x, site.z, net.getTerrainHeight(site.x, site.z), shape, {}, [[0, 119, 0, '#ff3b2a', 4], [-9.5, 61, 0, '#ff3b2a', 3]], 0.4);
  const picture = pictureOf(shape);
  far.picture = new THREE.Mesh(picture.plane, hazy({ map: picture.map, alphaTest: 0.5 }, far.haze, picture.uniforms));
  far.picture.frustumCulled = false;
  far.picture.userData.moves = true;
  scene.add(far.picture);

  let eye = null;
  return {
    update(position, fog, storm) {
      eye = position;
      for (const o of list) {
        const [dx, dz] = [o.x - position.x, o.z - position.z];
        const away = Math.hypot(dx, dz);
        o.seen = away < SEEN && storm < 0.97;
        o.mesh.visible = o.seen && !(o.picture && away > PICTURE_FROM);
        if (o.picture) o.picture.visible = o.seen && !o.mesh.visible;
        if (!o.seen) continue;
        o.k = Math.min(1, NEAREST / away);
        o.mesh.position.set(position.x + dx * o.k, position.y + (o.y - position.y) * o.k, position.z + dz * o.k);
        o.mesh.scale.setScalar(o.k);
        if (o.picture?.visible) {
          const angle = Math.atan2(-dz, -dx); // where the viewer is, seen from it
          o.picture.position.copy(o.mesh.position);
          o.picture.scale.copy(o.mesh.scale);
          o.picture.rotation.y = Math.PI / 2 - angle;
          const spin = picture.turn(angle + o.turn) - angle;
          picture.uniforms.spin.value.set(Math.cos(spin), Math.sin(spin));
        }
        const t = Math.min(1, Math.max(0, (away - 120) / 1500));
        o.haze.amount.value = Math.max(0.62 * t ** 0.7 + 0.28 * Math.max(0, (away - 1450) / 300), storm);
        o.haze.tone.value.copy(fog);
      }
    },
    glow(glows) {
      if (eye) for (const o of list) {
        if (!o.seen) continue;
        const [c, s] = [Math.cos(o.mesh.rotation.y), Math.sin(o.mesh.rotation.y)];
        for (const [x, y, z, color, size] of o.lamps) glows.add(o.mesh.position.x + (x * c + z * s) * o.k, o.mesh.position.y + y * o.k, o.mesh.position.z + (-x * s + z * c) * o.k, color, size * o.k, 0.9);
      }
    },
  };
}
