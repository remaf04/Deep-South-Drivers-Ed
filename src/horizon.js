// Far silhouettes that haze over with distance: a moon rocket in northern Alabama and Atlanta's skyline. Farther away
// than the camera reaches they are drawn nearer and as much smaller, which looks the same.
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { frameOf, takePicture, textures } from './impostors.js';
import { box, pole, tint } from './kit.js';
import { night } from './nightview.js';
import { canvasTexture, lambert, random } from './surfaces.js';

const NEAREST = 700; // m from the camera at which something farther away is drawn
const SEEN = 1750;
const PICTURE_FROM = 360; // m beyond which the rocket is a picture of itself, taken from SIDES sides
const SIDES = 16;

/** Lit by its surroundings, but hazed by its true distance. The alpha of the vertex colors is its own light at night. picture: see pictureOf(). */
function hazy(options, haze, picture = null) {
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

/** [east, north, width, depth, height, top] from the middle of town. */
const TOWERS = [
  [-6, 0, 46, 46, 212, 'spire'], [58, 24, 40, 40, 168, 'crown'], [-66, 12, 36, 36, 176, 'round'], [112, -10, 44, 40, 150, 'step'], [-122, 6, 42, 38, 140, 'point'],
  [30, -34, 40, 34, 118, ''], [-36, -38, 44, 34, 104, 'step'], [86, 46, 34, 34, 132, ''], [-96, 44, 38, 34, 112, ''], [150, 26, 38, 38, 104, 'crown'], [-160, 28, 40, 36, 96, ''],
  [186, -4, 42, 40, 78, ''], [-196, 6, 44, 40, 70, ''], [226, 24, 50, 40, 52, ''], [-236, 30, 50, 40, 48, ''], [10, 52, 50, 36, 90, ''], [132, -44, 50, 34, 62, ''], [-140, -40, 54, 34, 58, ''], [66, -48, 40, 30, 72, ''], [-82, -50, 44, 30, 68, ''],
];

function skyline() {
  const parts = [];
  const rnd = random(75);
  const tones = ['#8d9aa6', '#a39d93', '#7f8c99', '#b0a596', '#94857b', '#8ea3ad'];
  const add = (g, color, lit, scale) => { // the facade's cells are 24 m wide and 28 m high; scale 0: no windows
    const t = tint(g, color, lit);
    const { position, normal, uv } = t.attributes;
    const shift = [Math.floor(rnd() * 8) / 8, Math.floor(rnd() * 8) / 8];
    for (let i = 0; i < uv.count; i++) {
      if (!scale || Math.abs(normal.getY(i)) > 0.6) { uv.setXY(i, 0.004, 0.004); continue; }
      uv.setXY(i, shift[0] + (Math.abs(normal.getX(i)) > 0.7 ? position.getZ(i) : position.getX(i)) / 96, shift[1] + position.getY(i) / 112);
    }
    parts.push(t);
  };
  TOWERS.forEach(([e, n, w, d, h, top], i) => {
    const color = tones[i % tones.length];
    const [x, z] = [e, -n];
    if (top === 'round') { add(pole(w / 2, w / 2, h, x, 0, z, 24), color, 0, 1); add(pole(w / 2 + 1, w / 2 + 1, 6, x, h - 10, z, 24), '#ffd9a0', 0.8, 0); return; }
    add(box(w, h, d, x, h / 2, z), color, 0, 1);
    if (top === 'spire') { // a gold lattice pyramid under a lit spire
      add(new THREE.CylinderGeometry(w * 0.07, w * 0.62, 46, 4, 1).rotateY(Math.PI / 4).translate(x, h + 23, z), '#d9a23f', 1, 0);
      add(pole(2.2, 0.4, 38, x, h + 45, z, 6), '#ffe3a0', 1, 0);
      add(box(w * 1.01, 3, d * 1.01, x, h - 2, z), '#ffd98a', 0.9, 0);
    }
    if (top === 'crown') { add(box(w * 0.7, 14, d * 0.7, x, h + 7, z), color, 0, 1); add(box(w * 0.72, 2.5, d * 0.72, x, h + 14, z), '#dff0ff', 0.8, 0); add(pole(0.8, 0.3, 26, x, h + 14, z, 5), '#c9ced2', 0.2, 0); }
    if (top === 'step') { add(box(w * 0.66, 18, d * 0.66, x, h + 9, z), color, 0, 1); add(box(w * 0.36, 12, d * 0.36, x, h + 24, z), color, 0, 1); }
    if (top === 'point') add(new THREE.ConeGeometry(w * 0.7, 34, 4).rotateY(Math.PI / 4).translate(x, h + 17, z), '#7d6a5e', 0.25, 0);
  });
  return mergeGeometries(parts);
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

  const cells = (lit) => canvasTexture(512, 512, (ctx, w, h) => { // 4 by 4 storeys of windows, tile upon tile
    const rnd = random(9);
    ctx.fillStyle = lit ? '#000' : '#fff'; ctx.fillRect(0, 0, w, h);
    for (let y = 0; y < 32; y++) for (let x = 0; x < 32; x++) {
      if (y === 31 && x === 0) continue; // the corner that plain walls take their color from
      if (lit) { if (rnd() < 0.6) continue; ctx.fillStyle = ['#ffd694', '#ffe9bf', '#cfe2ff', '#ffc670'][Math.floor(rnd() * 4)]; ctx.globalAlpha = 0.35 + rnd() * 0.65; } else ctx.fillStyle = ['#5d6c7b', '#6b7b8a', '#53616f'][(x * 7 + y * 3) % 3];
      ctx.fillRect(x * 16 + 3, y * 16 + 3, 10, 9);
      ctx.globalAlpha = 1;
    }
  });
  const [day, dark] = [cells(false), cells(true)];
  for (const map of [day, dark]) map.wrapS = map.wrapT = THREE.RepeatWrapping;
  add(3190, -60, 0, skyline(), { map: day, emissive: '#ffffff', emissiveMap: dark }, [[-6, 294, 0, '#ff3b2a', 5], [58, 206, -24, '#ff3b2a', 4], [-66, 178, -12, '#ff3b2a', 3], [150, 142, -26, '#ff3b2a', 3]]);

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
