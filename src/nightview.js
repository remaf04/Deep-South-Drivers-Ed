// What night looks like: the student's headlights, surfaces that reflect them, glowing lamps, stars and the moon.
// By day none of this is drawn, and the shaders skip it.
import * as THREE from 'three';
import { canvasTexture } from './pictures.js';

/** Shared by every shader that knows about the night. */
export const night = {
  night: { value: 0 }, // 0 day, 1 night
  beamPos: { value: new THREE.Vector3() },
  beamDir: { value: new THREE.Vector3(1, 0, 0) },
  beamReach: { value: 0 }, // m; 0 with the headlights off
};

/** Shared by every shader that takes the sun itself into account: see sky.js. */
export const sunlight = {
  sunWay: { value: new THREE.Vector3(-0.53, 0.75, 0.4) }, // towards it
  sunTint: { value: new THREE.Color('#ffdca0') },
  through: { value: 0 }, // how much of it comes through leaves: 1 with the sun low in a clear sky
  sheen: { value: 0 }, // how much of it shines on paint and sheet metal: 0 behind clouds and at night
};

const watchers = [];
/** Run now and whenever it turns day or night: fn(isNight). */
export function whenNight(fn) { watchers.push(fn); fn(night.night.value > 0); }
export function setNight(on) {
  if (on === night.night.value > 0) return;
  night.night.value = on ? 1 : 0;
  for (const fn of watchers) fn(on);
}
export const isNight = () => night.night.value > 0;

// ---------------------------------------------------------------- headlights

/** Reflected light carries farther than the beams light the road. */
const BEAM = `
  uniform float night, beamReach;
  uniform vec3 beamPos, beamDir;
  float beamAt(vec3 p) {
    if (beamReach <= 0.0) return 0.0;
    vec3 d = p - beamPos;
    float far = length(d);
    return smoothstep(0.84, 0.97, dot(d, beamDir) / max(far, 0.1)) * (1.0 - smoothstep(beamReach * 0.6, beamReach * 1.7, far));
  }`;
const HERE = '(cameraPosition - vViewPosition * mat3(viewMatrix))'; // a fragment's place in the world

// At night the student's spotlight (decay 0) lights the road as headlights do: far along the ground, which an
// ordinary lamp barely grazes, and with low beams cut off above the hood.
const SPOT = 'getSpotLightInfo( spotLight, geometryPosition, directLight );';
if (!THREE.ShaderChunk.lights_fragment_begin.includes(SPOT)) throw new Error('three.js changed its spotlights');
THREE.ShaderChunk.lights_fragment_begin = THREE.ShaderChunk.lights_fragment_begin.replace(SPOT, `${SPOT}
		if ( spotLight.decay < 0.5 && directLight.visible ) {
			vec3 worldUp = viewMatrix[ 1 ].xyz;
			float rise = dot( spotLight.direction - directLight.direction, worldUp );
			float cut = spotLight.distance < 100.0 ? 1.0 - smoothstep( 0.03, 0.1, rise ) : 1.0;
			directLight.color *= cut * ( 0.3 + 0.7 * exp( - length( spotLight.position - geometryPosition ) / 26.0 ) );
			directLight.direction = normalize( directLight.direction + 0.8 * geometryNormal * smoothstep( - 0.1, 0.02, dot( geometryNormal, directLight.direction ) ) );
		}`);

/** Signs, paint, cones and vests: semi-gloss in the sun, bright in the headlights, dim outside them. Any emissive colour is for the day. */
export function reflective(material, gain = 0.9) {
  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, night, sunlight, { gain: { value: gain } });
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>\n${BEAM}\nuniform float gain, sheen;\nuniform vec3 sunWay, sunTint;`)
      .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
        if (night > 0.0) totalEmissiveRadiance = diffuseColor.rgb * (0.015 + gain * beamAt(${HERE}));
        else if (sheen > 0.0) {
          vec3 halfway = normalize(normalize(vViewPosition) + (viewMatrix * vec4(sunWay, 0.0)).xyz);
          totalEmissiveRadiance += sunTint * (0.16 * sheen * pow(max(dot(normal, halfway), 0.0), 36.0));
        }`);
  };
  return material;
}

/** The same for the painted lines on a road, for a shader of its own: [declarations, statement]. */
export const PAINT = [BEAM, `if (night > 0.0) gl_FragColor.rgb += diffuseColor.rgb * smoothstep(0.3, 0.6, max(diffuseColor.r, diffuseColor.g)) * 0.5 * beamAt(${HERE});`];

// ---------------------------------------------------------------- what can bloom

/**
 * 1 while the frame is drawn for light that blooms (see post.js), else 0. Lamps then leave the frame's alpha, which nothing
 * else uses, below 1 where they shine; so one drawing gives both the picture and where its lights are.
 */
export const lampMark = { value: 0 };
const glassLamps = new Set();
export function markLamps(on) {
  lampMark.value = on ? 1 : 0;
  for (const m of glassLamps) m.blendDstAlpha = on ? THREE.OneMinusSrcAlphaFactor : THREE.OneFactor;
}

/** A material that shines of itself: all over, or as far as it has emissive light. */
export function glowing(material) {
  const [before, key] = [material.onBeforeCompile, material.customProgramCacheKey()];
  const share = material.emissive ? 'min(1.0, 1.5 * max(totalEmissiveRadiance.r, max(totalEmissiveRadiance.g, totalEmissiveRadiance.b)))' : '1.0';
  material.onBeforeCompile = (shader, renderer) => {
    before.call(material, shader, renderer);
    Object.assign(shader.uniforms, { lampMark });
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nuniform float lampMark;')
      .replace('#include <opaque_fragment>', `#include <opaque_fragment>\n#ifdef OPAQUE\ngl_FragColor.a = 1.0 - lampMark * ${share};\n#endif`);
  };
  material.customProgramCacheKey = () => `glowing ${key}`;
  return material;
}

/** The same for a lit glass that something shows through. */
export function glowingGlass(material) {
  Object.assign(material, { blending: THREE.CustomBlending, blendSrc: THREE.SrcAlphaFactor, blendDst: THREE.OneMinusSrcAlphaFactor, blendSrcAlpha: THREE.ZeroFactor, blendDstAlpha: THREE.OneFactor });
  glassLamps.add(material);
  material.addEventListener('dispose', () => glassLamps.delete(material));
  return material;
}

/** Additive blending that adds light and leaves such marks as they are. */
export const ADDED = { blending: THREE.CustomBlending, blendSrc: THREE.SrcAlphaFactor, blendDst: THREE.OneFactor, blendSrcAlpha: THREE.ZeroFactor, blendDstAlpha: THREE.OneFactor };

// ---------------------------------------------------------------- lit windows

/** Swap a mesh's material for one with light in it while it is dark. make() runs the first time. index: in a list of materials. */
export function litAtNight(mesh, make, index = null) {
  const day = index === null ? mesh.material : mesh.material[index];
  let lit = null;
  whenNight((on) => {
    const material = on ? lit ??= make(day) : day;
    if (index === null) mesh.material = material; else mesh.material[index] = material;
  });
}

// ---------------------------------------------------------------- glows

const MOST = 700;
const color = new THREE.Color();

/** Soft lights drawn in one go: fill it each frame with add(), then finish(). */
export class Glows {
  constructor(scene) {
    const g = new THREE.BufferGeometry();
    const attribute = (name, size) => {
      const a = new THREE.BufferAttribute(new Float32Array(MOST * size), size).setUsage(THREE.DynamicDrawUsage);
      g.setAttribute(name, a);
      return a.array;
    };
    this.at = attribute('position', 3);
    this.tint = attribute('tint', 3);
    this.face = attribute('face', 3);
    this.size = attribute('size', 1);
    this.airy = new Uint8Array(MOST); // the halos among them
    this.mist = 0; // 0 dry air .. 1 pouring rain, which scatters more light
    this.uniforms = { tall: { value: 500 } };
    const material = new THREE.ShaderMaterial({
      uniforms: this.uniforms, transparent: true, depthWrite: false, ...ADDED,
      vertexShader: `
        attribute vec3 tint, face;
        attribute float size;
        uniform float tall;
        varying vec3 vTint;
        void main() {
          vec4 mv = viewMatrix * vec4(position, 1.0);
          float far = length(mv.xyz);
          float turned = dot(face, face) > 0.0 ? smoothstep(0.0, 0.35, dot(face, (cameraPosition - position) / far)) : 1.0;
          vTint = tint * turned * exp(-far / 420.0);
          float pixels = size * tall * projectionMatrix[1][1] / far;
          vTint *= min(1.0, pixels / 3.0 + 0.35);
          gl_PointSize = turned > 0.0 ? clamp(pixels, 3.0, 220.0) : 0.0;
          mv.xyz *= 1.0 - min(0.5, 0.45 / far); // just in front of the lamp it belongs to
          gl_Position = turned > 0.0 ? projectionMatrix * mv : vec4(2.0, 2.0, 2.0, 1.0);
        }`,
      fragmentShader: `
        varying vec3 vTint;
        void main() {
          float r = length(gl_PointCoord - 0.5) * 2.0;
          float soft = max(0.0, 1.0 - r);
          gl_FragColor = vec4(vTint * (soft * soft * 0.7 + smoothstep(0.3, 0.05, r)), 1.0);
          #include <colorspace_fragment>
        }`,
    });
    this.points = new THREE.Points(g, material);
    this.points.frustumCulled = false;
    this.points.renderOrder = 5;
    this.points.userData.moves = true;
    const size = new THREE.Vector2();
    this.points.onBeforeRender = (renderer) => { // the mirrors are smaller than the screen
      this.uniforms.tall.value = (renderer.getRenderTarget()?.height ?? renderer.getDrawingBufferSize(size).y) / 2;
      material.uniformsNeedUpdate = true;
    };
    whenNight((on) => { this.points.visible = on; });
    scene.add(this.points);
    this.count = 0;
  }

  /** size: m across; power: brightness; fx, fz: the way it shines, or left out for all round. */
  add(x, y, z, tint, size, power = 1, fx = 0, fz = 0) {
    if (this.count >= MOST) return;
    const i = this.count++;
    this.airy[i] = 0;
    color.set(tint);
    this.at.set([x, y, z], i * 3);
    this.tint.set([color.r * power, color.g * power, color.b * power], i * 3);
    this.face.set([fx, 0, fz], i * 3);
    this.size[i] = size;
  }

  /** The faint light in the air round a lamp that stands somewhere. size, power: the lamp's own. */
  halo(x, y, z, tint, size, power) {
    if (this.count >= MOST) return;
    this.add(x, y, z, tint, size * (2.6 + 1.6 * this.mist), power * (0.11 + 0.2 * this.mist));
    this.airy[this.count - 1] = 1;
  }

  /** wet: 0..1. On a wet road each light also shows as a soft patch between it and the eye. ground: m. */
  finish(eye, wet, ground) {
    if (wet > 0.1) {
      for (let i = 0, n = this.count; i < n && this.count < MOST; i++) {
        const [x, y, z] = this.at.subarray(i * 3, i * 3 + 3);
        const up = y - ground;
        if (this.airy[i] || up < 0.3 || Math.hypot(x - eye.x, z - eye.z) > 130) continue;
        const t = (eye.y - ground) / (eye.y - ground + up);
        const k = this.count++;
        this.at.set([eye.x + (x - eye.x) * t, ground + 0.12, eye.z + (z - eye.z) * t], k * 3);
        this.tint.set(this.tint.subarray(i * 3, i * 3 + 3).map((v) => v * 0.22 * wet), k * 3);
        this.face.copyWithin(k * 3, i * 3, i * 3 + 3);
        this.size[k] = this.size[i] * 1.1;
      }
    }
    const { geometry } = this.points;
    geometry.setDrawRange(0, this.count);
    for (const name of ['position', 'tint', 'face', 'size']) {
      const a = geometry.attributes[name];
      a.clearUpdateRanges();
      a.addUpdateRange(0, this.count * a.itemSize);
      a.needsUpdate = true;
    }
    this.count = 0;
  }
}

/** Pools of light on the ground, drawn only at night: [{ x, y, z, r }]. */
export function lightPools(scene, spots, tint = '#ffd9a0', strength = 0.13) {
  const map = canvasTexture(128, 128, (ctx) => {
    const g = ctx.createRadialGradient(64, 64, 0, 64, 64, 64);
    g.addColorStop(0, '#fff');
    g.addColorStop(0.4, '#8a8a8a');
    g.addColorStop(1, '#000');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 128, 128);
  });
  map.colorSpace = THREE.NoColorSpace;
  const material = new THREE.MeshBasicMaterial({
    map, color: new THREE.Color(tint).multiplyScalar(strength), ...ADDED, transparent: true, depthWrite: false, fog: false,
    polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4,
  });
  const mesh = new THREE.InstancedMesh(new THREE.PlaneGeometry(2, 2).rotateX(-Math.PI / 2), material, spots.length);
  const m = new THREE.Matrix4();
  const [turn, up, normal, at, size] = [new THREE.Quaternion(), new THREE.Vector3(0, 1, 0), new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()];
  spots.forEach(({ x, y, z, r, rise = [0, 0] }, i) => { // rise: how steep the ground is towards +x and +z
    turn.setFromUnitVectors(up, normal.set(-rise[0], 1, -rise[1]).normalize());
    mesh.setMatrixAt(i, m.compose(at.set(x, y, z), turn, size.set(r, 1, r)));
  });
  mesh.computeBoundingSphere();
  whenNight((on) => { mesh.visible = on; });
  scene.add(mesh);
}

// ---------------------------------------------------------------- light in the air

/**
 * What the headlights light up in the air ahead: one box round both beams, whose shader adds up the light along each
 * line of sight in a few steps. It hangs between the lamps; high: m from the ground to them, apart: m from the middle to each.
 * Returns the mesh, with set(reach in m, high beams or not, how thick the air is).
 */
export function lightBeams({ high, apart }) {
  const uniforms = { reach: { value: 60 }, level: { value: 0 }, thick: { value: 0 }, lamps: { value: new THREE.Vector2(high, apart) } };
  const material = new THREE.ShaderMaterial({
    uniforms, transparent: true, depthWrite: false, ...ADDED,
    vertexShader: `
      uniform float reach;
      uniform vec2 lamps;
      varying vec3 vAt, vEye;
      void main() {
        float x = position.x * reach;
        vAt = vec3(x, position.y * (0.3 + 0.12 * x), position.z * (lamps.y + 0.35 + 0.3 * x));
        vEye = (inverse(modelMatrix) * vec4(cameraPosition, 1.0)).xyz;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(vAt, 1.0);
      }`,
    fragmentShader: `
      uniform float reach, level, thick;
      uniform vec2 lamps;
      varying vec3 vAt, vEye;
      void main() {
        vec3 way = normalize(vAt - vEye);
        float far = reach; // to where the line of sight leaves the beams or meets the ground
        if (way.x < 0.0) far = min(far, -vAt.x / way.x);
        if (way.y < 0.0) far = min(far, (vAt.y + lamps.x) / -way.y);
        float light = 0.0;
        for (int i = 0; i < 5; i++) {
          float t = (float(i) + 0.5) / 5.0;
          vec3 p = vAt + way * far * t * t;
          float wide = 0.14 + 0.13 * p.x, tall = 0.12 + 0.05 * p.x;
          vec2 side = (vec2(p.z) + vec2(lamps.y, -lamps.y)) / wide;
          float up = (p.y + (1.0 - level) * 0.035 * p.x) / tall;
          light += t * (exp(-side.x * side.x) + exp(-side.y * side.y)) * exp(-up * up - p.x / (0.33 * reach)) * smoothstep(reach, reach * 0.6, p.x) / (1.0 + 0.14 * p.x);
        }
        light *= 1.4 * far * thick;
        light /= 1.0 + light / (0.012 + 0.35 * thick); // looking along the beams, the road and its lines stay in sight
        gl_FragColor = vec4(vec3(1.0, 0.93, 0.79) * light, 1.0);
        #include <colorspace_fragment>
      }`,
  });
  const mesh = new THREE.Mesh(new THREE.BoxGeometry(1, 2, 2).translate(0.5, 0, 0), material);
  mesh.frustumCulled = false; // the shader gives it its size
  mesh.renderOrder = 4;
  mesh.set = (reach, up, thick) => {
    uniforms.reach.value = reach;
    uniforms.level.value = up ? 1 : 0;
    uniforms.thick.value = thick;
    mesh.visible = thick > 0;
  };
  return mesh;
}

// ---------------------------------------------------------------- the sky

export const MOON = new THREE.Vector3(-60, 34, 45).normalize(); // towards it

/** Stars and a moon that stay as far away as ever. Returns update(position, cloud). */
export function buildStars(scene) {
  const group = new THREE.Group();
  const at = [];
  const shade = [];
  let seed = 12345;
  const rnd = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
  for (let i = 0; i < 900; i++) {
    const up = 0.03 + rnd() * 0.97;
    const a = rnd() * Math.PI * 2;
    const flat = Math.sqrt(1 - up * up);
    at.push(Math.cos(a) * flat * 900, up * 900, Math.sin(a) * flat * 900);
    const b = (0.25 + 0.75 * rnd() ** 3) * Math.min(1, 0.3 + up * 3);
    shade.push(b * (0.85 + rnd() * 0.15), b * 0.93, b);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(at, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(shade, 3));
  const stars = new THREE.Points(g, new THREE.PointsMaterial({ size: 2.2, sizeAttenuation: false, vertexColors: true, transparent: true, depthWrite: false, fog: false, ...ADDED }));
  stars.frustumCulled = false;
  const map = canvasTexture(256, 256, (ctx) => {
    const halo = ctx.createRadialGradient(128, 128, 30, 128, 128, 128);
    halo.addColorStop(0, 'rgba(190,210,255,0.55)');
    halo.addColorStop(0.3, 'rgba(150,175,230,0.16)');
    halo.addColorStop(1, 'rgba(150,175,230,0)');
    ctx.fillStyle = halo;
    ctx.fillRect(0, 0, 256, 256);
    ctx.fillStyle = '#f3f1e4';
    ctx.beginPath();
    ctx.arc(128, 128, 34, 0, 7);
    ctx.fill();
    ctx.fillStyle = 'rgba(150,152,150,0.45)';
    for (const [x, y, r] of [[116, 116, 9], [138, 124, 6], [122, 142, 7], [144, 144, 4], [132, 106, 4]]) { ctx.beginPath(); ctx.arc(x, y, r, 0, 7); ctx.fill(); }
  });
  const moon = new THREE.Sprite(new THREE.SpriteMaterial({ map, transparent: true, depthWrite: false, fog: false }));
  moon.position.copy(MOON).multiplyScalar(880);
  moon.scale.setScalar(150);
  group.add(stars, moon);
  for (const o of group.children) o.renderOrder = -4;
  scene.add(group);
  let shown = true;
  const update = (position, cloud) => {
    group.visible = isNight() && cloud < 0.98;
    if (!group.visible) return;
    group.position.copy(position);
    stars.visible = shown;
    stars.material.opacity = moon.material.opacity = 1 - cloud;
  };
  return { update, set shown(on) { shown = on; } };
}
