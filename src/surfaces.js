// What everything is made of: textures drawn in the browser (asphalt wear, grass, soil, leaves, steel)
// and the materials that use them.
import * as THREE from 'three';
import { LOOKING, ROOM, upstairsRooms } from './interiors.js';
import { lampMark, night, PAINT, sunlight } from './nightview.js';
import { canvasTexture } from './pictures.js';

// ---------------------------------------------------------------- helpers

export { canvasTexture };

// Seeded so the scenery is the same on every load.
export function random(seed) {
  let a = seed;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export const lambert = (color, extra) => new THREE.MeshLambertMaterial({ color, ...extra });
export const DECAL = { polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 };

/** Made the first time it is asked for, and the same one ever after. */
export function once(make) {
  let made;
  return () => (made ??= make());
}

/** Soft noise, 0..1, whose edges meet: size² values with features size / cells pixels across. */
function noise(size, cells, seed) {
  const rnd = random(seed);
  const lattice = Float32Array.from({ length: cells * cells }, rnd);
  const at = [];
  for (let i = 0; i < size; i++) {
    const v = (i / size) * cells;
    const a = Math.floor(v);
    const t = v - a;
    at.push([a, (a + 1) % cells, t * t * (3 - 2 * t)]);
  }
  const out = new Float32Array(size * size);
  for (let y = 0, i = 0; y < size; y++) {
    const [y0, y1, ty] = at[y];
    for (let x = 0; x < size; x++, i++) {
      const [x0, x1, tx] = at[x];
      const a = lattice[y0 * cells + x0] + (lattice[y0 * cells + x1] - lattice[y0 * cells + x0]) * tx;
      const b = lattice[y1 * cells + x0] + (lattice[y1 * cells + x1] - lattice[y1 * cells + x0]) * tx;
      out[i] = a + (b - a) * ty;
    }
  }
  return out;
}

/** Several sizes of it on top of one another, each half as strong as the last. */
function layered(size, cells, octaves, seed) {
  const sum = noise(size, cells, seed);
  let total = 1;
  for (let k = 1; k < octaves; k++) {
    const more = noise(size, cells * 2 ** k, seed + k);
    const share = 0.5 ** k;
    total += share;
    for (let i = 0; i < sum.length; i++) sum[i] += more[i] * share;
  }
  for (let i = 0; i < sum.length; i++) sum[i] /= total;
  return sum;
}

/** Fill a canvas pixel by pixel: shade(i) gives [r, g, b], 0..255. */
function fillPixels(ctx, size, shade) {
  const image = ctx.createImageData(size, size);
  const { data } = image;
  for (let i = 0; i < size * size; i++) {
    const c = shade(i);
    data[i * 4] = c[0];
    data[i * 4 + 1] = c[1];
    data[i * 4 + 2] = c[2];
    data[i * 4 + 3] = 255;
  }
  ctx.putImageData(image, 0, 0);
}

/** Draw something of radius r at (x, y), and again across each edge that it hangs over, so that the picture repeats without a seam. */
function wrapped(size, x, y, r, draw) {
  const across = (v) => (v < r ? [0, size] : v > size - r ? [0, -size] : [0]);
  for (const dx of across(x)) for (const dy of across(y)) draw(x + dx, y + dy);
}

function tiled(size, draw, data = false) {
  const map = canvasTexture(size, size, draw);
  map.wrapS = map.wrapT = THREE.RepeatWrapping;
  if (data) map.colorSpace = THREE.NoColorSpace;
  return map;
}

// ---------------------------------------------------------------- textures

/** Of every road at once, 40 m a side. Red: tar in the cracks. Green: patches, light and dark. Blue: the stones in it. */
const wearMap = once(() => tiled(1024, (ctx, size) => {
  const patches = layered(size, 5, 5, 31);
  const stones = noise(size, 340, 47);
  const fine = noise(size, 512, 53);
  const c = [0, 0, 0];
  fillPixels(ctx, size, (i) => {
    c[1] = 255 * Math.min(1, Math.max(0, (patches[i] - 0.5) * 1.9 + 0.5));
    c[2] = 255 * (stones[i] * 0.6 + fine[i] * 0.4);
    return c;
  });
  const rnd = random(9);
  ctx.globalCompositeOperation = 'lighter';
  for (let k = 0; k < 5; k++) { // where the road was dug up and filled in
    ctx.fillStyle = `rgb(0,${22 + rnd() * 26},0)`;
    ctx.fillRect(rnd() * size * 0.85, rnd() * size * 0.85, 30 + rnd() * 50, 40 + rnd() * 90);
  }
  ctx.lineCap = ctx.lineJoin = 'round';
  for (let k = 0; k < 30; k++) {
    let [x, y] = [rnd() * size, rnd() * size];
    let way = rnd() * Math.PI * 2;
    const steps = 8 + rnd() * 34;
    ctx.strokeStyle = `rgb(${90 + rnd() * 165},0,0)`;
    ctx.lineWidth = 1 + rnd() * 1.6;
    for (let n = 0; n < steps; n++) {
      way += (rnd() - 0.5) * 1.1;
      const [dx, dy] = [Math.cos(way) * 9, Math.sin(way) * 9];
      wrapped(size, x, y, 14, (px, py) => { ctx.beginPath(); ctx.moveTo(px, py); ctx.lineTo(px + dx, py + dy); ctx.stroke(); });
      x = (x + dx + size) % size;
      y = (y + dy + size) % size;
    }
  }
}, true));

// The next two are drawn round a middle gray, which leaves the color under them as it is.

/** Dry grass: blades of every shade, and straw between them. */
const grassMap = once(() => tiled(1024, (ctx, size) => {
  const tone = layered(size, 9, 5, 61);
  const c = [0, 0, 0];
  fillPixels(ctx, size, (i) => {
    const v = 72 + tone[i] * 92;
    c[0] = v * 1.02; c[1] = v; c[2] = v * 0.86;
    return c;
  });
  const rnd = random(4);
  ctx.lineCap = 'round';
  for (let k = 0; k < 15000; k++) {
    const [x, y] = [rnd() * size, rnd() * size];
    const light = tone[(Math.floor(y) * size + Math.floor(x))] * 90 + rnd() * 105;
    const straw = rnd() < 0.3;
    ctx.strokeStyle = straw ? `rgba(${light + 78},${light + 58},${light + 14},0.55)` : `rgba(${light + 14},${light + 26},${light - 6},0.6)`;
    ctx.lineWidth = 1 + rnd() * 1.6;
    const lean = (rnd() - 0.5) * 12;
    const tall = 5 + rnd() * 12;
    wrapped(size, x, y, 18, (px, py) => { ctx.beginPath(); ctx.moveTo(px, py); ctx.quadraticCurveTo(px + lean * 0.2, py - tall * 0.6, px + lean, py - tall); ctx.stroke(); });
  }
}));

/** Bare ground: dirt with small stones in it. */
const soilMap = once(() => tiled(1024, (ctx, size) => {
  const tone = layered(size, 7, 6, 83);
  const grit = noise(size, 400, 89);
  const c = [0, 0, 0];
  fillPixels(ctx, size, (i) => { c[0] = c[1] = c[2] = 74 + tone[i] * 74 + grit[i] * 34; return c; });
  const rnd = random(14);
  for (let k = 0; k < 5200; k++) {
    const [x, y] = [rnd() * size, rnd() * size];
    const r = 1.2 + rnd() ** 3 * 6;
    const v = 88 + rnd() * 110;
    const turn = rnd() * 3;
    wrapped(size, x, y, 10, (px, py) => {
      for (const [d, shade] of [[r * 0.35, 'rgba(30,26,22,0.4)'], [0, `rgb(${v},${v * 0.98},${v * 0.94})`]]) {
        ctx.fillStyle = shade;
        ctx.beginPath();
        ctx.ellipse(px + d, py + d, r, r * 0.7, turn, 0, 7);
        ctx.fill();
      }
    });
  }
}));

/** Leaves, for whole crowns at a time. Its alpha is where light gets through at their edges. */
export const leafMap = once(() => tiled(512, (ctx, size) => {
  const depth = layered(size, 7, 4, 17);
  const c = [0, 0, 0];
  fillPixels(ctx, size, (i) => { const v = 40 + depth[i] * 70; c[0] = v; c[1] = v; c[2] = v * 0.9; return c; });
  const rnd = random(6);
  for (let k = 0; k < 5200; k++) {
    const [x, y] = [rnd() * size, rnd() * size];
    const v = 58 + (k / 5200) * 96 + rnd() * 42;
    ctx.fillStyle = `rgb(${v * 0.98},${v},${v * 0.8})`;
    const turn = rnd() * 6;
    const r = 3 + rnd() * 5;
    wrapped(size, x, y, 10, (px, py) => { ctx.beginPath(); ctx.ellipse(px, py, r, r * 0.5, turn, 0, 7); ctx.fill(); });
  }
}));

/** The skin of a dashboard. */
export const grainMap = once(() => tiled(512, (ctx, size) => {
  const pores = noise(size, 170, 23);
  const fine = noise(size, 256, 29);
  const broad = layered(size, 6, 3, 37);
  const c = [0, 0, 0];
  fillPixels(ctx, size, (i) => {
    c[0] = c[1] = c[2] = 128 + (pores[i] - 0.5) * 74 + (fine[i] - 0.5) * 44 + (broad[i] - 0.5) * 26;
    return c;
  });
}, true));

/** Tilts a surface's normal to a height in metres, which any shader may work out for itself. It fades where it would only flicker. */
const RELIEF = `
  vec3 relief(vec3 n, vec3 toEye, float height) {
    height *= 1.0 - smoothstep(9.0, 34.0, toEye.z);
    vec3 sx = dFdx(-toEye), sy = dFdy(-toEye);
    vec3 r1 = cross(sy, n), r2 = cross(n, sx);
    float det = dot(sx, r1);
    vec3 slope = (dFdx(height) * r1 + dFdy(height) * r2) / max(abs(det), 1e-9);
    slope *= min(1.0, 0.55 / max(length(slope), 1e-6)); // no speck so steep that it turns black
    return normalize(n - sign(det) * slope);
  }`;

// ---------------------------------------------------------------- the road

/** Shared by every road surface: 0 dry .. 1 soaked. */
export const wet = { value: 0 };
/** What shows in the puddles, from puddles.js. roads: every surface that lies on the water's level, and so never shows itself. */
export const puddle = {
  mirrorMap: { value: null }, mirrorWay: { value: new THREE.Matrix4() }, mirrorOn: { value: 0 },
  mirrorSpot: { value: new THREE.Vector3() }, mirrorUp: { value: new THREE.Vector3(0, 1, 0) }, // the level of the water
  rainfall: { value: 0 }, clock: { value: 0 },
  roads: new Set(),
};
const { roads, ...puddleUniforms } = puddle;
// Rings where drops fall, in cells of 40 cm that each keep their own time
const RINGS = `
  vec2 rings(vec2 at) {
    vec2 cell = at * 2.5;
    vec2 id = mod(floor(cell), 211.0);
    float own = fract(sin(dot(id, vec2(12.9898, 78.233))) * 43758.5453);
    float age = fract(clock * 1.4 + own);
    vec2 d = fract(cell) - 0.35 - 0.3 * vec2(own, fract(own * 57.0));
    float far = length(d);
    return d / max(far, 0.01) * sin((far - 0.42 * age) * 45.0) * smoothstep(0.1, 0.0, abs(far - 0.42 * age)) * (1.0 - age);
  }`;

const SEEN = `
  if (mirrorOn > 0.0 && pool > 0.01 && vMirror.w > 0.0) { // what stands round here, instead of the sky alone
    float away = length(vViewPosition);
    float level = 1.0 - smoothstep(0.008, 0.03, abs(dot(vRoad - mirrorSpot, mirrorUp)) / away); // not where the road bends away from the water
    vec2 shake = (close.rg - 0.45) * 0.016;
    if (rainfall > 0.0 && away < 26.0) shake += rings(vRoad.xz) * 0.03 * min(1.0, rainfall * 1.5) * (1.0 - away / 26.0);
    vec3 seen = texture2D(mirrorMap, clamp(vMirror.xy / vMirror.w + shake * min(1.0, 7.0 / away), 0.002, 0.998)).rgb;
    float facing = clamp(dot((viewMatrix * vec4(mirrorUp, 0.0)).xyz, vViewPosition / away), 0.0, 1.0);
    reflectedLight.indirectSpecular = mix(reflectedLight.indirectSpecular, seen * (0.07 + 0.98 * pow(1.0 - facing, 4.0)), 0.65 * pool * level);
  }`;

/**
 * Asphalt: matte and sun-bleached, with stones, patches and tar in its cracks, and semi-gloss paint that has begun to flake. In the rain it
 * darkens and turns smooth, first of all in the hollows, until the sky shows in it. toned: the shape's attribute tone colors
 * the stones, not the paint.
 */
export function roadway({ toned = false, ...options } = {}) {
  const material = new THREE.MeshStandardMaterial({ roughness: 0.95, ...options });
  if (toned) material.defines.TONED = 1;
  roads.add(material);
  material.addEventListener('dispose', () => roads.delete(material));
  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, { wet, wearMap: { value: wearMap() } }, night, puddleUniforms);
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vRoad;\nvarying vec4 vMirror;\nuniform mat4 mirrorWay;\n#ifdef TONED\nattribute vec3 tone;\nvarying vec3 vTone;\n#endif')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvRoad = (modelMatrix * vec4(position, 1.0)).xyz;\nvMirror = mirrorWay * vec4(vRoad, 1.0);\n#ifdef TONED\nvTone = tone;\n#endif');
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>\n#ifdef TONED\nvarying vec3 vTone;\n#endif\nuniform float wet;\nuniform sampler2D wearMap, mirrorMap;\nuniform float mirrorOn, rainfall, clock;\nuniform vec3 mirrorSpot, mirrorUp;\nvarying vec3 vRoad;\nvarying vec4 vMirror;${PAINT[0]}${RELIEF}${RINGS}`)
      .replace('#include <roughnessmap_fragment>', `
        vec3 wear = texture2D(wearMap, vRoad.xz / 40.0).rgb;
        vec3 close = texture2D(wearMap, vRoad.zx / 5.3).rgb;
        vec3 painted = diffuseColor.rgb;
        float isPaint = smoothstep(0.32, 0.5, max(painted.r, painted.g));
        vec3 stones = mix(diffuseColor.rgb, vec3(0.125, 0.122, 0.118), isPaint) * (0.72 + 0.56 * close.b) * (0.7 + 0.6 * wear.g);
        #ifdef TONED
          stones *= vTone;
        #endif
        stones = mix(stones, vec3(0.012), wear.r * 0.75);
        float flaked = max(smoothstep(0.62, 0.8, close.b + (wear.g - 0.5) * 0.5), wear.r * 0.8);
        diffuseColor.rgb = mix(stones, painted * (0.84 + 0.18 * close.b), isPaint * (1.0 - 0.75 * flaked));
        float roughnessFactor = roughness - 0.2 * wear.r - 0.12 * close.b * wear.g;
        roughnessFactor = mix(roughnessFactor, 0.48, isPaint * (1.0 - flaked) * (1.0 - night)); // not by night: the moon would show in yellow lines and turn them white
        float height = 0.005 * close.b * (1.0 - 0.7 * isPaint) - 0.007 * wear.r + 0.012 * wear.g;
        float pool = 0.0;
        if (wet > 0.0) {
          float hollow = 0.45 * wear.g + 0.35 * texture2D(wearMap, vRoad.zx / 13.0).g + 0.2 * texture2D(wearMap, vRoad.xz / 151.0).g;
          pool = smoothstep(0.55, 0.73, hollow) * smoothstep(0.35, 1.0, wet) * (1.0 - 0.85 * isPaint); // the lines stay in sight
          diffuseColor.rgb *= 1.0 - wet * (0.46 + 0.2 * pool);
          roughnessFactor = mix(roughnessFactor, mix(0.5 + 0.16 * close.b + 0.3 * isPaint, 0.1, pool), wet);
        }`)
      .replace('#include <normal_fragment_maps>', '#include <normal_fragment_maps>\nnormal = relief(normal, vViewPosition, height * (1.0 - 0.7 * wet));')
      .replace('#include <lights_fragment_end>', '#include <lights_fragment_end>\nreflectedLight.directSpecular *= 1.0 - 0.85 * wet; // the sky shines in puddles, not the sun behind the clouds\n' + SEEN)
      .replace('#include <opaque_fragment>', `#include <opaque_fragment>\n${PAINT[1]}`);
  };
  return material;
}

// ---------------------------------------------------------------- the ground

/**
 * Grass and bare soil. The geometry's color is the grass's tone; its attribute soil is the bare ground's, with how much
 * of that shows, 0..1, in w. The two meet along ragged streaks.
 */
export function ground() {
  const material = lambert('#ffffff', { vertexColors: true });
  material.userData.ground = true;
  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, { wet, grassMap: { value: grassMap() }, soilMap: { value: soilMap() } });
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nattribute vec4 soil;\nvarying vec4 vSoil;\nvarying vec2 vGround;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvSoil = soil;\nvGround = (modelMatrix * vec4(position, 1.0)).xz;');
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nuniform float wet;\nuniform sampler2D grassMap, soilMap;\nvarying vec4 vSoil;\nvarying vec2 vGround;' + RELIEF)
      .replace('#include <color_fragment>', `
        vec3 blades = texture2D(grassMap, vGround / 6.0).rgb;
        vec3 broad = texture2D(grassMap, vGround.yx / 71.0).rgb;
        vec3 dirt = texture2D(soilMap, vGround / 4.5).rgb;
        float streak = texture2D(soilMap, vec2(vGround.x + vGround.y, vGround.x - vGround.y) / vec2(118.0, 31.0), 5.6).r; // blurred, or its stones would show as large as cars
        vec3 grass = vColor.rgb * blades * 4.4 * (0.55 + 2.1 * broad.g);
        vec3 bare = vSoil.rgb * dirt * 4.2 * (0.7 + 1.4 * broad.r);
        float shows = smoothstep(0.38, 0.62, vSoil.w + (streak - 0.215) * 2.6 + (blades.g - 0.2) * 0.5);
        shows *= smoothstep(0.02, 0.2, vSoil.w);
        float dry = smoothstep(0.2, 0.3, broad.r + (streak - 0.215) * 0.5); // sunburnt patches
        grass = mix(grass, vec3(dot(grass, vec3(0.42, 0.5, 0.08))) * vec3(1.16, 1.02, 0.66), 0.22 + 0.45 * dry);
        diffuseColor.rgb = mix(grass, bare, shows) * (1.0 - 0.3 * wet);
        float height = mix(0.034 * blades.g, 0.05 * dirt.r, shows);`)
      .replace('#include <normal_fragment_maps>', '#include <normal_fragment_maps>\nnormal = relief(normal, vViewPosition, height);');
  };
  return material;
}

/** A flat lawn or yard of one color, for the places without hills. */
export function lawn(color, extra = {}) {
  const material = lambert(color, extra);
  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, { grassMap: { value: grassMap() } });
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec2 vGround;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvGround = (modelMatrix * vec4(position, 1.0)).xz;');
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nuniform sampler2D grassMap;\nvarying vec2 vGround;')
      .replace('#include <color_fragment>', `#include <color_fragment>
        diffuseColor.rgb *= texture2D(grassMap, vGround / 6.0).rgb * 4.4 * (0.55 + 2.1 * texture2D(grassMap, vGround.yx / 71.0).g);`);
  };
  return material;
}

// ---------------------------------------------------------------- walls and roofs

/** What a wall is laid of: [across, up] in metres for one brick or board, how far its shades differ, and how dark its joints are. */
const LAID = { brick: [0.42, 0.14, 0.34, 0.45], siding: [40, 0.2, 0.05, 0.5], planks: [0.24, 40, 0.24, 0.5], stucco: [40, 40, 0, 0], stone: [0.95, 0.46, 0.42, 0.55] };

/** Where on a wall a fragment is, for LAYING: [declarations, statement] for the vertex shader. */
const PLACE = ['varying vec3 vWall;', 'vWall = vec3(abs(normal.x) > abs(normal.z) ? position.z : position.x, position.y, abs(normal.y));'];
/** Lays bricks or boards over diffuseColor, as laid says, where isWall is not 0. */
const LAYING = `if (isWall > 0.0) {
          vec2 q = vWall.xy / laid.xy;
          vec2 blur = fwidth(q);
          q.x += 0.5 * mod(floor(q.y), 2.0);
          vec2 edge = min(fract(q), 1.0 - fract(q)) * laid.xy; // metres to the next joint
          vec2 id = floor(q);
          float tone = fract(sin(dot(id, vec2(12.9898, 78.233))) * 43758.5453);
          float sharp = 1.0 - smoothstep(0.25, 0.75, max(blur.x, blur.y));
          float joint = (1.0 - smoothstep(0.004, 0.013, min(edge.x, edge.y))) * laid.w * sharp;
          float aged = texture2D(wearMap, vWall.xy / vec2(17.0, 29.0)).g;
          float stones = texture2D(wearMap, vWall.xy / 6.0).b;
          diffuseColor.rgb *= mix(1.0, (1.0 + (tone - 0.5) * laid.z * sharp) * (1.0 - joint) * (0.76 + 0.44 * aged) * (0.94 + 0.12 * stones), isWall);
        }`;

/**
 * A wall of brick, siding, planks, stone or stucco, streaked by the weather. With a map, only what is of the color wall in it
 * is laid that way, not its doors and windows. Walls run along the x or z axis of what they belong to.
 */
export function walls(kind, color, extra = {}, wall = null) {
  const material = lambert(color, extra);
  const [across, up, shades, joints] = LAID[kind];
  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, { wearMap: { value: wearMap() }, laid: { value: new THREE.Vector4(across, up, shades, joints) }, wallTone: { value: new THREE.Color(wall ?? '#000000') }, masked: { value: wall ? 1 : 0 } });
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', `#include <common>\n${PLACE[0]}`)
      .replace('#include <begin_vertex>', `#include <begin_vertex>\n${PLACE[1]}`);
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nuniform sampler2D wearMap;\nuniform vec4 laid;\nuniform vec3 wallTone;\nuniform float masked;\nvarying vec3 vWall;')
      .replace('#include <map_fragment>', '#include <map_fragment>\nfloat isWall = (1.0 - masked * smoothstep(0.02, 0.08, distance(diffuseColor.rgb, wallTone))) * step(vWall.z, 0.7);')
      .replace('#include <color_fragment>', `#include <color_fragment>
        ${LAYING}`);
  };
  return material;
}

/** What a face in a street of shops wears, for streetwork(). Tiles are a bay of a floor upstairs, in two styles. */
export const WEAR = { stucco: 0, brick: 1, tileA: 2, tileB: 3, sheet: 4 };

/**
 * Everything on a street of shops in one material and one picture, the trim sheet: walls, bricks, windows upstairs, awnings
 * and signs, told apart by the attribute wear. sheets: { day, dark } as uniforms, dark being what shines at night, and
 * tiles: [[u, v, w, h] by day, [u, v, w, h] at night, bays each way at night] of both styles, since those repeat.
 */
export function streetwork(sheets, tiles) {
  const material = lambert('#ffffff', { vertexColors: true });
  const rect = (r) => `vec4(${r.map((n) => n.toFixed(6)).join(', ')})`;
  const lights = (at) => `tile(dark, wearing == 2 ? ${rect(tiles[0][1])} : ${rect(tiles[1][1])}, (${at}) / ${tiles[0][2].toFixed(1)}).rgb`;
  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, { wearMap: { value: wearMap() }, day: sheets.day, dark: sheets.dark, darkness: sheets.darkness, lampMark });
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', `#include <common>\nattribute float wear;\nattribute vec2 sheetUv;\nvarying float vWear;\nvarying vec2 vSheet;\n${PLACE[0]}\n${LOOKING[0]}`)
      .replace('#include <begin_vertex>', `#include <begin_vertex>\nvWear = wear;\nvSheet = sheetUv;\n${PLACE[1]}\n${LOOKING[1]}`);
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>
        uniform sampler2D wearMap, day, dark;
        uniform float darkness, lampMark;
        varying float vWear;
        varying vec2 vSheet;
        ${PLACE[0]}
        ${ROOM}
        vec4 tile(sampler2D sheet, vec4 r, vec2 at) { return textureGrad(sheet, r.xy + fract(at) * r.zw, dFdx(at) * r.zw, dFdy(at) * r.zw); }`)
      .replace('#include <map_fragment>', `
        int wearing = int(vWear + 0.5);
        bool upstairs = wearing == 2 || wearing == 3;
        vec4 laid = wearing == 1 || upstairs ? vec4(${LAID.brick.join(', ')}) : vec4(40.0, 40.0, 0.0, 0.0);
        float isWall = step(vWall.z, 0.7);
        vec3 shines = vec3(0.0);
        if (upstairs) {
          vec3 wall = tile(day, wearing == 2 ? ${rect(tiles[0][0])} : ${rect(tiles[1][0])}, vSheet).rgb;
          isWall *= (1.0 - smoothstep(0.02, 0.08, distance(wall, vec3(1.0)))) * (1.0 - darkness);
          if (darkness > 0.0) shines = ${lights('vSheet')};
          ${upstairsRooms(lights)}
          diffuseColor.rgb *= wall;
        } else if (wearing == 4) {
          isWall = 0.0;
          diffuseColor.rgb *= texture2D(day, vSheet).rgb;
          if (darkness > 0.0) shines = texture2D(dark, vSheet).rgb;
        }`)
      .replace('#include <color_fragment>', `#include <color_fragment>\n${LAYING}`)
      .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\ntotalEmissiveRadiance += 0.8 * darkness * shines;')
      .replace('#include <opaque_fragment>', '#include <opaque_fragment>\nif (wearing == 4) gl_FragColor.a = 1.0 - lampMark * darkness * min(1.0, 1.5 * shines.r); // the signs');
  };
  return material;
}

// ---------------------------------------------------------------- vehicles

/**
 * How a vehicle's parts take the light, kept in the alpha of their vertex colors: matte rubber and plastic, satin plastic and
 * metal, chrome, glass, or the colored plastic of a lamp.
 */
export const FINISH = { matte: 0, satin: 0.3, chrome: 0.6, glass: 1, lens: 1.4 };

/** Car paint: a base with a little metal in it, and the lacquer over that, where the sky and the horizon show. */
const LACQUER = { clearcoat: 1, clearcoatRoughness: 0.06 };
const BASE = { roughness: 0.32, metalness: 0.18 };
const POLISHED = 'material.clearcoatF0 = vec3(0.1);'; // more of a mirror than plain lacquer, which this soft sky would leave dull
export function paintwork(color, extra = {}) {
  const material = new THREE.MeshPhysicalMaterial({ color, ...BASE, ...LACQUER, ...extra });
  material.onBeforeCompile = (shader) => {
    shader.fragmentShader = shader.fragmentShader.replace('#include <lights_physical_fragment>', `#include <lights_physical_fragment>\n${POLISHED}`);
  };
  return material;
}

/** Do cars of other drivers get the lacquer too? It is a second look at the sky for each pixel, too much for many phones. */
const lacquered = !globalThis.matchMedia?.('(pointer: coarse)').matches;

/**
 * What all the trim of vehicles shares. None of it has a picture: every part is a shape of its own. The uv of glass says what
 * cabin is behind it: see cabinCode() in coachwork.js.
 */
const TRIM_VERTEX = {
  common: `
    varying vec3 vPlace, vEye;
    varying vec2 vCabin, vDriver;`,
  /** After the uvs. at: the matrix that puts the vehicle into the world. */
  uv: (at) => `
    vCabin = vec2(0.0);
    vPlace = position;
    vEye = vec3(0.0);
    if (color.a > 0.9 && color.a < 1.1) {
      vCabin = uv;
      ${at ? `mat4 stands = ${at};
      vEye = transpose(mat3(stands)) * (cameraPosition - stands[3].xyz);` : ''}
    }`,
};
const TRIM_FRAGMENT = {
  common: `
    varying vec3 vPlace, vEye;
    varying vec2 vCabin, vDriver; // vDriver: who drives, 0 for nobody, and how far the wheel is turned
    /** How far along d from p the ellipsoid round at is, stretched to span along way; negative if it isn't met. */
    float orb(vec3 p, vec3 d, vec3 at, vec3 size, vec3 way, float span) {
      vec3 o = p - at, v = d;
      if (span > 0.0) { float a = dot(o, way), b = dot(v, way); o = (o - way * a) / size + way * a / span; v = (v - way * b) / size + way * b / span; } else { o /= size; v /= size; }
      float a = dot(v, v), b = dot(o, v), h = b * b - a * (dot(o, o) - 1.0);
      return h < 0.0 ? -1.0 : (-b - sqrt(h)) / a;
    }
    /** What shows behind the glass at p, looking along d: seats, a steering wheel and the windows on the far side. */
    vec3 cabinBehind(vec3 p, vec3 d) {
      float pickup = step(15.0, vCabin.x);
      float door = vCabin.x - 10.0 - 10.0 * pickup, roof = floor(vCabin.y) * 0.01, belt = fract(vCabin.y) * 4.0;
      vec3 wall = vec3(d.x > 0.0 ? door + 1.05 : door - mix(1.75, 1.15, pickup), d.y > 0.0 ? roof - 0.05 : belt - 0.4, sign(d.z) * 0.68);
      vec3 to = (wall - p) / (abs(d) + 1e-4) * sign(d);
      to = mix(to, vec3(9.0), lessThan(to, vec3(0.02)));
      float t = min(to.x, min(to.y, to.z));
      vec3 q = p + d * t;
      float open = smoothstep(belt + 0.03, belt + 0.06, q.y) * (1.0 - smoothstep(roof - 0.17, roof - 0.13, q.y));
      if (t == to.z) open *= smoothstep(0.05, 0.075, abs(q.x - door));
      else open *= 1.0 - smoothstep(0.55, 0.6, abs(q.z));
      vec3 seen = mix(vec3(0.016, 0.018, 0.02), vec3(0.085, 0.112, 0.115), open);
      if (d.x > 0.0) seen = mix(seen, vec3(0.035, 0.037, 0.04), step(q.y, belt + 0.03) * step(belt - 0.25, q.y) * step(to.x, t));
      vec3 pace = 1.0 / (d + vec3(1e-5));
      for (int i = 0; i < 8; i++) { // the backs of four seats, and the headrests on them
        bool head = (i & 2) == 0;
        float x = door + (i < 4 ? 0.1 : -0.78), z = (i & 1) == 0 ? -0.37 : 0.37, top = mix(belt, roof, 0.33);
        vec3 at = head ? vec3(x - 0.05, top + 0.05, z) : vec3(x, top - 0.35, z), size = head ? vec3(0.04, 0.075, 0.115) : vec3(0.06, 0.35, 0.235);
        vec3 one = (at - size - p) * pace, other = (at + size - p) * pace, near = min(one, other), far = max(one, other);
        float into = max(near.x, max(near.y, near.z));
        if (into > min(far.x, min(far.y, far.z)) || into < 0.0 || into > t) continue;
        vec3 o = (p + d * into - at) / size;
        if (max(0.0, o.y * (head ? 1.0 : 4.0) - (head ? 0.0 : 3.0)) + pow(abs(o.z), 5.0) > (head ? 1.45 : 1.3)) continue; // with round shoulders
        t = into;
        seen = vec3(0.03, 0.031, 0.033) * (0.8 + 0.3 * o.y + (head ? 0.25 : 0.0));
      }
      if (vDriver.x > 0.5) { // head, hair, shoulders, and both arms, bent at the elbow, up to the wheel
        vec3 any = fract(vDriver.x * vec3(0.618, 0.371, 0.837));
        vec3 skin = mix(vec3(0.045, 0.026, 0.017), vec3(0.2, 0.125, 0.09), any.x), shirt = 0.02 + 0.13 * any * any.zxy, hair = mix(vec3(0.012), vec3(0.09, 0.06, 0.03), any.z * any.y);
        float crown = min(roof - 0.16, belt + 0.42);
        vec3 head = vec3(door + 0.2, crown - 0.1, -0.37);
        for (int i = 0; i < 7; i++) {
          float side = (i & 1) == 1 ? -1.0 : 1.0;
          vec3 at = i == 0 ? head : i == 1 ? head + vec3(-0.022, 0.022, 0.0) : vec3(head.x + 0.03, head.y - 0.42, -0.37), way = vec3(0.0), size = i == 0 ? vec3(0.095, 0.125, 0.075) : i == 1 ? vec3(0.1, 0.12, 0.084) : vec3(0.12, 0.27, 0.22);
          float span = 0.0;
          if (i > 2) {
            float turn = clamp(vDriver.y, -0.35, 0.35) + side * 1.25;
            vec3 from = vec3(head.x + 0.05, head.y - 0.2, -0.37 + side * 0.18), to = vec3(door + 0.59, belt + 0.02 + 0.18 * cos(turn), -0.37 + 0.18 * sin(turn));
            vec3 elbow = mix(from, to, 0.45) + vec3(0.0, -0.13, side * 0.06);
            if (i < 5) to = elbow; else from = elbow;
            at = mix(from, to, 0.5);
            way = normalize(to - from);
            span = distance(from, to) * 0.56;
            size = vec3(i < 5 ? 0.047 : 0.036);
          }
          float hit = orb(p, d, at, size, way, span);
          if (hit < 0.0 || hit > t) continue;
          vec3 q = p + d * hit;
          if (i == 1 && q.x > head.x + 0.03 && q.y < head.y + 0.07) continue; // the face
          t = hit;
          seen = (i == 0 || (i > 4 && dot(q - at, way) > (any.y > 0.5 ? -0.3 : 0.6) * span) ? skin : i == 1 ? hair : shirt) * (0.7 + 0.5 * smoothstep(-1.0, 1.0, (q.y - at.y) / (i > 2 ? 0.05 : size.y)));
        }
      }
      float ring = (door + 0.62 - p.x) / (abs(d.x) + 1e-4) * sign(d.x);
      if (ring > 0.0 && ring < t) {
        float r = length((p + d * ring).yz - vec2(belt + 0.02, -0.37));
        seen = mix(seen, vec3(0.012), 1.0 - smoothstep(0.012, 0.018, abs(r - 0.18)));
      }
      return seen;
    }`,
  /** After the colors: finish says how it takes the light. */
  color: (deep) => `
    float finish = vColor.a;
    bool glass = finish > 0.8 && finish < 1.1, lens = finish > 1.3 && finish < 1.5, satin = finish > 0.2 && finish < 0.4;
    ${deep ? 'if (glass && vCabin.x > 5.0) diffuseColor.rgb = cabinBehind(vPlace, normalize(vPlace - vEye));' : ''}`,
  rough: 'glass ? 0.05 : lens ? 0.1 : satin ? 0.38 : finish > 0.4 ? 0.15 : 0.9',
  metal: 'satin ? 0.5 : finish > 0.4 && finish < 0.8 ? 0.95 : 0.0',
  shine: 'if (glass) material.specularColorBlended = vCabin.x > 5.0 ? vec3(0.1, 0.125, 0.125) : vec3(0.16); else if (lens) material.specularColorBlended = vec3(0.09);',
};

const NOBODY = { value: new THREE.Vector2() };
/** Everything on a vehicle that is not painted, colored by vertex. driver: a uniform that says who sits in it: see vDriver. */
export function trimwork(extra = {}, driver = null) {
  const material = new THREE.MeshStandardMaterial({ vertexColors: true, ...extra });
  material.onBeforeCompile = (shader) => {
    shader.uniforms.driver = driver ?? NOBODY;
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', `#include <common>\nuniform vec2 driver;\n${TRIM_VERTEX.common}`)
      .replace('#include <uv_vertex>', `vDriver = driver;\n${TRIM_VERTEX.uv('modelMatrix')}`);
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>\n${TRIM_FRAGMENT.common}`)
      .replace('#include <color_fragment>', `#include <color_fragment>\n${TRIM_FRAGMENT.color(true)}`)
      .replace('#include <roughnessmap_fragment>', `float roughnessFactor = ${TRIM_FRAGMENT.rough};`)
      .replace('#include <metalnessmap_fragment>', `float metalnessFactor = ${TRIM_FRAGMENT.metal};`)
      .replace('#include <lights_physical_fragment>', `#include <lights_physical_fragment>\n${TRIM_FRAGMENT.shine}`);
  };
  material.customProgramCacheKey = () => 'trimwork';
  return material;
}

/**
 * How the parts of a lit lamp shine, by their own color in diffuseColor: lenses and strips the brightest, the dark housing
 * hardly, and what has another color of its own (amber beside a headlight, a clear pane in a tail lamp) not at all.
 * lit(kind, seen): how much a point glows. kind: 0 a headlight, 1 a brake or tail lamp, 2 a turn signal, 3 a clear pane, all of which shines.
 */
const LAMPLIGHT = `
  float lit(float kind, vec3 seen) {
    float full = smoothstep(0.05, 0.4, dot(seen, vec3(0.2126, 0.7152, 0.0722)));
    float most = max(seen.r, 0.02), tone = clamp((seen.r - (kind < 0.5 ? seen.b : seen.g)) / most, 0.0, 1.0);
    return kind < 0.5 ? (0.015 + 0.985 * full) * (1.0 - smoothstep(0.3, 0.7, tone)) : kind < 1.5 ? (0.45 + 0.55 * smoothstep(0.14, 0.3, most * 0.4)) * smoothstep(0.2, 0.6, tone) : kind < 2.5 ? 0.12 + 0.88 * full : 1.0;
  }`;
/** Puts it into a shader. kind and glow: as lit() has them, kind below 0 for what does not shine; keeps: does it keep its color in any light? */
const shining = (shader, kind, glow, keeps, marks = keeps) => shader.fragmentShader
  .replace('#include <opaque_fragment>', `#include <opaque_fragment>
    float shines = ${kind} > -0.5 ? lit(${kind}, diffuseColor.rgb) : 0.0; // it needs no light
    gl_FragColor.rgb = mix(gl_FragColor.rgb, ${glow}, shines);
    if (${marks}) gl_FragColor.a = 1.0 - lampMark * shines;`)
  .replace('#include <tonemapping_fragment>', `#include <tonemapping_fragment>\nif (${keeps}) gl_FragColor.rgb = mix(gl_FragColor.rgb, ${glow}, shines);`);
const colorIn = (hex) => { const c = new THREE.Color(hex); return `vec3(${[c.r, c.g, c.b].map((v) => v.toFixed(5)).join(', ')})`; };
/** One kind of lamp of the student's car while it shines: see lit(). dim: a tail lamp, which the light of the day drowns. */
export function lampwork(kind, color, dim = false) {
  const material = trimwork();
  const { onBeforeCompile } = material;
  const tone = kind === 'head' ? '0.0' : kind === 'turn' ? '2.0' : kind === 'clear' ? '3.0' : '1.0';
  material.onBeforeCompile = (shader) => {
    onBeforeCompile(shader);
    Object.assign(shader.uniforms, { lampMark });
    shader.fragmentShader = shining(shader, tone, colorIn(color), String(!dim)).replace('#include <common>', `#include <common>\nuniform float lampMark;\n${LAMPLIGHT}`);
  };
  material.customProgramCacheKey = () => `lampwork ${kind} ${color}`;
  material.userData.glow = new THREE.Color(color);
  return material;
}

/** What a vertex of a whole vehicle belongs to, in the alpha of its color: a finish of its trim (up to 1), the paint, or a lamp. */
export const PART = { paint: 2, head: 3, brake: 4, left: 5, right: 6 };
export const SPARE_FROM = 80; // m beyond which a vehicle is drawn without its small parts

/**
 * A whole vehicle in one material: paint, trim and lamps, told apart by PART. For instanced vehicles, whose instance
 * color is their paint and whose attribute lamps says what is lit: [head, brake, left, right], 0 off, 1 on; a brake
 * lamp at 0.5 is a tail light. standing: for parked ones baked into one mesh instead, each vertex with the spot of its
 * vehicle; those nearer to eye than SPARE_FROM or farther than far are folded away.
 */
export function fleetwork(standing = null, fine = lacquered && !standing) {
  const material = fine ? new THREE.MeshPhysicalMaterial({ vertexColors: true, ...LACQUER }) : new THREE.MeshStandardMaterial({ vertexColors: true });
  const tint = colorIn;
  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, { lampMark }, standing ? { eye: standing.eye } : {});
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', `#include <common>\n${TRIM_VERTEX.common}\nvarying vec3 vGlow;\nvarying vec2 vLit;\n${standing ? 'attribute vec2 spot;\nuniform vec2 eye;' : 'attribute vec4 lamps, roll;\nattribute vec2 hub;\nvec2 rolled(vec2 p) { float s = sin(roll.x), c = cos(roll.x); return vec2(c * p.x + s * p.y, c * p.y - s * p.x); }'}`)
      .replace('#include <uv_vertex>', `vDriver = ${standing ? 'vec2(0.0)' : 'roll.zw'};\n${TRIM_VERTEX.uv(standing ? '' : 'modelMatrix * instanceMatrix')}${standing ? '' : '\nif (hub.y > 0.0) vPlace = vec3((position.xy - hub) / hub.y, roll.y);'}`)
      .replace('#include <color_vertex>', `
        vColor = color;
        vLit = vec2(-1.0, 0.0); // the kind of lamp that shines here, and whether it keeps its color in any light
        vGlow = vec3(0.0);
        ${standing ? '' : `if (color.a > 1.5 && color.a < 2.5) vColor.rgb = instanceColor * color.rgb; // white, or gray where its surroundings keep it dark
        else if (color.a > 2.5) {
          vColor.a = ${FINISH.lens};
          bool turns = color.a > 4.5, ahead = color.a < 3.5 || (turns && position.x > 0.0); // a turn signal at rest shines along with the lamp it is in
          if (turns && (color.a < 5.5 ? lamps.z : lamps.w) > 0.5) { vGlow = ${tint('#ffa412')}; vLit = vec2(2.0, 1.0); }
          else if (ahead) { if (lamps.x > 0.5) { vGlow = vec3(1.0); vLit = vec2(0.0, 0.0); } }
          else if (lamps.y > 0.75) { vGlow = ${tint('#ff2418')}; vLit = vec2(1.0, 1.0); }
          else if (lamps.y > 0.25) { vGlow = ${tint('#a81812')}; vLit = vec2(1.0, 0.0); }
        }`}`);
    if (!standing) {
      shader.vertexShader = shader.vertexShader
        .replace('#include <beginnormal_vertex>', '#include <beginnormal_vertex>\nif (hub.y > 0.0) objectNormal.xy = rolled(objectNormal.xy);')
        .replace('#include <begin_vertex>', '#include <begin_vertex>\nif (hub.y > 0.0) transformed.xy = hub + rolled(transformed.xy - hub);');
    }
    if (standing) shader.vertexShader = shader.vertexShader.replace('#include <begin_vertex>', `#include <begin_vertex>
        float gap = distance(spot, eye);
        if (gap < ${SPARE_FROM.toFixed(1)} || gap > ${standing.far.toFixed(1)}) transformed = vec3(spot.x, -100.0, spot.y);`);
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>\n${TRIM_FRAGMENT.common}\n${LAMPLIGHT}\nvarying vec3 vGlow;\nvarying vec2 vLit;\n${standing ? '' : 'varying float vRolls;\n'}uniform float lampMark;`)
      .replace('#include <color_fragment>', `#include <color_fragment>
        ${TRIM_FRAGMENT.color(!standing)}
        bool coat = finish > 1.5;
        ${standing ? '' : `if (vRolls > 0.5 && dot(vPlace.xy, vPlace.xy) < 0.5) { // spokes that turn fast run together
          diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.15) * (0.55 + dot(vPlace.xy, vPlace.xy)), vPlace.z * 0.8);
        }`}`)
      .replace('#include <roughnessmap_fragment>', `float roughnessFactor = coat ? ${fine ? BASE.roughness.toFixed(2) : '0.14'} : ${TRIM_FRAGMENT.rough};`)
      .replace('#include <metalnessmap_fragment>', `float metalnessFactor = coat ? ${fine ? BASE.metalness.toFixed(2) : '0.08'} : ${TRIM_FRAGMENT.metal};`)
      .replace('#include <lights_physical_fragment>', `#include <lights_physical_fragment>\nif (coat) { ${fine ? POLISHED : 'material.specularColorBlended += 0.085;'} } else { ${fine ? 'material.clearcoat = 0.0; ' : ''}${TRIM_FRAGMENT.shine} }`);
    if (!standing) shader.fragmentShader = shining(shader, 'vLit.x', 'vGlow', 'vLit.y > 0.5', 'vLit.y > 0.5 || vGlow.b > 0.9');
    if (!standing) shader.vertexShader = shader.vertexShader.replace('varying vec2 vLit;', 'varying vec2 vLit;\nvarying float vRolls;').replace('vCabin = vec2(0.0);', 'vCabin = vec2(0.0);\nvRolls = hub.y > 0.0 ? 1.0 : 0.0;');
  };
  material.customProgramCacheKey = () => `fleet ${standing?.far ?? ''} ${fine}`;
  return material;
}

/** The clear plastic over a headlight: nothing but what it mirrors, added to what is behind it. */
export const lenswork = once(() => Object.assign(new THREE.MeshStandardMaterial({
  color: '#000000', roughness: 0.06, metalness: 0, transparent: true, depthWrite: false, fog: false,
  blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor, blendSrcAlpha: THREE.ZeroFactor, blendDstAlpha: THREE.OneFactor,
}), { userData: { shared: true } }));

/** The dark that a car keeps under itself: soft, for a plane somewhat larger than the car. */
export const shade = once(() => lying(Object.assign(new THREE.MeshBasicMaterial({
  color: '#07080a', transparent: true, opacity: 0.88, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4,
  map: canvasTexture(128, 64, (ctx, w, h) => {
    const image = ctx.createImageData(w, h);
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        const out = (v, half) => Math.max(0, (Math.abs(v + 0.5 - half) / half - 0.62) / 0.38);
        const t = Math.max(0, 1 - Math.hypot(out(x, w / 2), out(y, h / 2)));
        image.data.set([255, 255, 255, 255 * t * t * (3 - 2 * t)], (y * w + x) * 4);
      }
    }
    ctx.putImageData(image, 0, 0);
  }),
}), { userData: { shared: true } })));
/** The plane for it: length and width are the car's. */
export const shadePlane = (length, width) => new THREE.PlaneGeometry(length * 1.2, width * 1.36).rotateX(-Math.PI / 2).translate(0, 0.035, 0);

// Where things meet the ground, less of the sky reaches: soft dark patches, for the price of a few triangles.
const lying = (material) => { roads.add(material); return material; };
const dusk = (map, opacity) => lying(Object.assign(new THREE.MeshBasicMaterial({ color: '#0a0a09', map, transparent: true, opacity, depthWrite: false, ...DECAL }), { userData: { shared: true } }));

/** Round the foot of a tree or a post: for a flat square with sides of 2, scaled to its reach in m. */
export const footShade = once(() => dusk(canvasTexture(64, 64, (ctx) => {
  const g = ctx.createRadialGradient(32, 32, 0, 32, 32, 32);
  for (const [r, a] of [[0, 1], [0.25, 0.82], [0.5, 0.4], [0.75, 0.12], [1, 0]]) g.addColorStop(r, `rgba(255,255,255,${a})`);
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 64, 64);
}), 0.62));

const across = once(() => canvasTexture(64, 64, (ctx, w, h) => {
  const image = ctx.createImageData(w, h);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const t = 1 - Math.abs((x + 0.5) / w - 0.5) * 2;
      const end = Math.min(1, Math.min(y, h - 1 - y) / 6);
      image.data.set([255, 255, 255, 255 * t * t * (3 - 2 * t) * end], (y * w + x) * 4);
    }
  }
  ctx.putImageData(image, 0, 0);
}));
/** Along a curb or a guardrail: u runs across, darkest at 0.5 and gone at 0 and 1; v fades out at 0 and 1. */
export const edgeShade = once(() => dusk(across(), 0.55));
/** Where the wheels have run: the same, fainter. */
export const wheelMarks = once(() => dusk(across(), 0.15));

// The sky lights matte surfaces through the hemisphere light, which knows about storms and the night;
// what the environment map adds is reflections alone.
const SKYLIGHT = 'irradiance += getIBLIrradiance( geometryNormal );';
const REFLECTED = `/* ${SKYLIGHT.slice(0, 14)} */`;
const chunk = THREE.ShaderChunk.lights_fragment_maps;
if (!chunk.includes(SKYLIGHT) && !chunk.includes(REFLECTED)) throw new Error('three.js changed its environment maps');
THREE.ShaderChunk.lights_fragment_maps = chunk.replace(SKYLIGHT, REFLECTED);
