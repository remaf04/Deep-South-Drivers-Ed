// Rooms behind the windows downtown: none is built. For every point of a pane the shader follows the eye's ray on into a
// box and colors it by what it meets there, so that floor, ceiling and walls shift as the student drives past.
import * as THREE from 'three';

/** GLSL for the vertex shader: [declarations, statement]. Scenery stands where its positions say. */
export const LOOKING = ['varying vec3 vRay;\nvarying vec3 vOut;', 'vRay = position - cameraPosition;\nvOut = normal;'];

/**
 * roomAt(p, lo, hi, deep, hit): p: m on the pane; lo, hi: the room's corners on the same scale; deep: m to its back wall.
 * Gives what the ray meets: 0 back wall, 1 side wall, 2 floor, 3 ceiling; hit: where, with z the way in as a share of deep.
 */
export const ROOM = `
  ${LOOKING[0]}
  int roomAt(vec2 p, vec2 lo, vec2 hi, float deep, out vec3 hit) {
    vec3 n = normalize(vOut);
    vec3 ray = vec3(dot(vRay, vec3(n.z, 0.0, -n.x)), vRay.y, max(-dot(vRay, n), 0.001));
    vec2 t = (mix(lo, hi, step(0.0, ray.xy)) - p) / (ray.xy + (step(0.0, ray.xy) * 2.0 - 1.0) * 0.0001);
    float back = deep / ray.z;
    float first = min(back, min(t.x, t.y));
    hit = vec3(p + ray.xy * first, ray.z * first / deep);
    return first == back ? 0 : first == t.x ? 1 : ray.y > 0.0 ? 3 : 2;
  }
  /** Of a line half as wide as wide, seen from here, in a coordinate that runs along at. */
  float bar(float at, float wide) { float soft = fwidth(at); return 1.0 - smoothstep(wide, wide + soft, abs(at)); }`;

/** Upstairs: one window of a bay. pane: its left, bottom, width and height as shares of the bay of 4 by 3.5 m. */
const BAY = [4, 3.5];
export const PANES = [[30 / 128, 30 / 112, 68 / 128, 60 / 112], [14 / 128, 30 / 112, 42 / 128, 60 / 112], [72 / 128, 30 / 112, 42 / 128, 60 / 112]];
const vec = (list) => `vec${list.length}(${list.map((n) => n.toFixed(6)).join(', ')})`;

/**
 * For streetwork(), once wall holds the picture of the bay and shines its light: puts a room behind the glass of both.
 * night: a call that gives the light at a place of the bays, at. Far off, where a pane is a few pixels, the picture is left alone.
 */
export const upstairsRooms = (night) => `{
  vec2 inBay = fract(vSheet);
  vec4 pane = wearing == 2 ? ${vec(PANES[0])} : inBay.x < 0.5 ? ${vec(PANES[1])} : ${vec(PANES[2])};
  vec2 q = (inBay - pane.xy) / pane.zw;
  vec2 fine = fwidth(vSheet) / pane.zw;
  float near = 1.0 - smoothstep(0.06, 0.14, max(fine.x, fine.y));
  if (near > 0.0 && q.x > 0.0 && q.x < 1.0 && q.y > 0.0 && q.y < 1.0) {
    vec2 size = pane.zw * ${vec(BAY)};
    vec2 own = floor(vSheet) + vec2(pane.x * 7.0, vOut.x * 3.0 + vOut.z * 5.0) + floor(vWall.x / 4.0) * 0.37;
    float luck = fract(sin(dot(own, vec2(12.9898, 78.233))) * 43758.5453);
    vec3 hit;
    int what = roomAt(q * size, vec2(-0.45, -0.75), size + vec2(0.45, 0.35), 2.6, hit);
    vec3 paper = mix(vec3(0.62, 0.50, 0.38), vec3(0.42, 0.50, 0.52), luck);
    vec3 seen = paper;
    if (what == 0) { // shelves, or a picture on the wall
      vec2 b = hit.xy - size * 0.5;
      if (luck < 0.5) seen *= 1.0 - 0.5 * step(fract(hit.y * 2.2), 0.62) * step(abs(b.x), 0.75) * (0.55 + 0.45 * fract(sin(floor(hit.x * 9.0) + floor(hit.y * 2.2) * 7.0) * 437.5));
      else seen = mix(seen, luck < 0.75 ? vec3(0.16, 0.24, 0.27) : vec3(0.45, 0.2, 0.13), step(abs(b.x), 0.5) * step(abs(b.y - 0.1), 0.34));
    } else if (what == 2) seen = vec3(0.30, 0.19, 0.12);
    else if (what == 3) seen = vec3(0.78, 0.75, 0.68);
    else seen *= 0.82;
    float edge = mix(0.12, 0.34, q.y * q.y); // of the curtains
    float cloth = 1.0 - smoothstep(edge, edge + 0.02 + fine.x, min(q.x, 1.0 - q.x));
    float blind = step(0.72, fract(luck * 13.0)) * step(1.0 - 0.6 * fract(luck * 29.0), q.y);
    float slats = 0.8 + 0.2 * step(0.35, fract(q.y * 22.0));
    float glazing = max(bar((q.x - 0.5) * size.x, 0.055), bar((q.y - 0.54) * size.y, 0.045));
    vec3 day = mix(seen * mix(0.8, 0.3, hit.z), vec3(0.45, 0.58, 0.66), 0.12 + 0.45 * q.y * q.y); // little light gets in, and the sky lies on the glass
    day = mix(day, vec3(0.70, 0.64, 0.53) * slats, blind);
    day /= mix(vec3(1.0), max(diffuseColor.rgb, 0.2), 0.7); // the color of the bricks is not that of the glass
    day = mix(day, wall, max(cloth, glazing) * (1.0 - blind * (1.0 - glazing)));
    wall = mix(wall, day * mix(0.72, 1.0, smoothstep(0.93, 0.90, q.y)), near);
    if (darkness > 0.0) {
      vec3 lamp = ${night('floor(vSheet) + pane.xy + pane.zw * vec2(0.25, 0.25)')};
      vec3 lit = lamp * (0.08 + 0.95 * seen) * mix(0.7, 1.15, hit.z) * (what == 3 ? 1.1 : 1.0);
      lit = mix(lit, lamp * 0.62 * slats, blind);
      lit = mix(lit, lamp * vec3(0.55, 0.42, 0.3), cloth * (1.0 - blind));
      shines = mix(shines, lit * (1.0 - glazing), near);
    }
  }
}`;

const [WINDOW, DEEP] = [[0.3, 0.52, 0.3], 2.4]; // m that a shop goes on beside, under and over its window; and to its back wall

/** Gives each quad of a mesh of windows its size (0 for one that keeps its picture) and its place in the picture. */
export function measureWindows(geometry, isRoom) {
  const { position, uv } = geometry.attributes;
  const [size, rect] = [new Float32Array(position.count * 4), new Float32Array(position.count * 4)];
  const corner = (i) => new THREE.Vector3().fromBufferAttribute(position, i);
  for (let i = 0; i < position.count; i += 4) {
    const [w, h] = [corner(i).distanceTo(corner(i + 1)), corner(i).distanceTo(corner(i + 3))];
    const place = [uv.getX(i), uv.getY(i), uv.getX(i + 2), uv.getY(i + 2)];
    const room = isRoom(place);
    for (let k = 0; k < 4; k++) {
      if (room) size.set([w, h, k === 1 || k === 2 ? w : 0, k > 1 ? h : 0], (i + k) * 4);
      rect.set(place, (i + k) * 4);
    }
  }
  geometry.setAttribute('pane', new THREE.BufferAttribute(size, 4)); // [w, h, x, y], m
  geometry.setAttribute('rect', new THREE.BufferAttribute(rect, 4));
}

/** Lets a material of shop windows show rooms, with its picture on their back walls. key: 'map' by day, or 'emissiveMap'. */
export function shopRooms(material, key) {
  const before = material.onBeforeCompile;
  const [chunk, coords] = key === 'map' ? ['#include <map_fragment>', 'vMapUv'] : ['#include <emissivemap_fragment>', 'vEmissiveMapUv'];
  const night = key !== 'map';
  material.onBeforeCompile = (shader, renderer) => {
    before.call(material, shader, renderer);
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', `#include <common>\nattribute vec4 pane, rect;\nvarying vec4 vPane;\nvarying vec4 vRect;\n${LOOKING[0]}`)
      .replace('#include <begin_vertex>', `#include <begin_vertex>\nvPane = pane;\nvRect = rect;\n${LOOKING[1]}`);
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>\nvarying vec4 vPane;\nvarying vec4 vRect;\n${ROOM}`)
      .replace(chunk, `
        vec4 seen = texture2D(${key}, ${coords});
        if (vPane.x > 0.0) {
          vec2 lo = vec2(${(-WINDOW[0]).toFixed(2)}, ${(-WINDOW[1]).toFixed(2)});
          vec2 hi = vPane.xy + vec2(${WINDOW[0].toFixed(2)}, ${WINDOW[2].toFixed(2)});
          vec3 hit;
          int what = roomAt(vPane.zw, lo, hi, ${DEEP.toFixed(1)}, hit);
          vec2 grain = (vRect.zw - vRect.xy) / vPane.xy;
          vec2 inset = (vRect.zw - vRect.xy) * 0.012;
          vec3 paper = textureLod(${key}, mix(vRect.xy, vRect.zw, vec2(0.03, 0.97)), 1.0).rgb;
          if (what == 0) seen.rgb = textureGrad(${key}, clamp(mix(vRect.xy, vRect.zw, (hit.xy - lo) / (hi - lo)), vRect.xy + inset, vRect.zw - inset), dFdx(vPane.zw) * grain, dFdy(vPane.zw) * grain).rgb;
          else if (what == 1) seen.rgb = paper * vec3(0.80, 0.74, 0.68);
          else if (what == 2) seen.rgb = paper * vec3(0.55, 0.40, 0.29) * (0.9 + 0.1 * step(0.08, fract(hit.x * 2.5)));
          else seen.rgb = paper * mix(0.9, 1.25, step(abs(fract(hit.x * 0.7) - 0.5), 0.16) * step(abs(hit.z - 0.5), 0.12));
          seen.rgb *= ${night ? 'mix(0.8, 1.05, hit.z)' : 'mix(0.95, 0.5, hit.z)'}; // lamps inside at night, the street's light by day
          vec2 rim = min(vPane.zw, vPane.xy - vPane.zw);
          float frame = max(max(bar(rim.x, 0.055), bar(rim.y, 0.055)), max(bar(vPane.z - vPane.x * 0.5, 0.022), bar(vPane.w - vPane.y * 0.78, 0.022)));
          seen.rgb = mix(seen.rgb, ${night ? 'vec3(0.0)' : 'vec3(0.79, 0.72, 0.58)'}, frame);
        }
        ${night ? 'totalEmissiveRadiance *= seen.rgb;' : 'diffuseColor *= seen;'}`);
  };
  material.customProgramCacheKey = () => `rooms ${key} ${before}`;
  return material;
}
