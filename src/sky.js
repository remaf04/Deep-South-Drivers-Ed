// The sky of every place to drive: a dome with fair-weather clouds and a storm ceiling, the haze on the horizon,
// the sun or the moon, and the picture of all that which shows in paint, glass, chrome and wet asphalt.
import * as THREE from 'three';
import { TIMES } from './daylight.js';
import { buildStars, MOON, setNight, sunlight } from './nightview.js';
import { castShadows } from './shadows.js';
import { wet } from './surfaces.js';

export const VIEW_DISTANCE = 950;

// The last touch to every color, inside the tone mapping, so that it costs no pass of its own: greens give way to olive,
// and what is bright turns a little warm.
const TONED = 'color = ACESOutputMat * color;';
const GRADED = `${TONED}
	color = saturate( color );
	float greener = max( 0.0, color.g - max( color.r, color.b ) );
	color += greener * vec3( 0.2, - 0.24, - 0.05 );
	color *= mix( vec3( 1.0 ), vec3( 1.03, 1.0, 0.945 ), smoothstep( 0.08, 0.75, color.g ) );`;
const toning = THREE.ShaderChunk.tonemapping_pars_fragment;
if (!toning.includes(TONED)) throw new Error('three.js changed its tone mapping');
if (!toning.includes('greener')) THREE.ShaderChunk.tonemapping_pars_fragment = toning.replace(TONED, GRADED);

// Fair weather, by the time of day; and what a storm makes of it
const FAIR = Object.fromEntries(Object.entries(TIMES).map(([id, t]) => [id, { ...t, id, fog: new THREE.Color(t.fog), way: t.way ? new THREE.Vector3(...t.way) : null }]));
const STORM = { fog: new THREE.Color('#6d777d'), near: 40, far: 430, sun: 0.35, sky: 1.3, exposure: 1.1, shine: 1, cabin: [0.5, 0.53, 0.56] };
const DARK_STORM = { fog: new THREE.Color('#0a0f17'), near: 30, far: 400, sun: 0.05, sky: 0.5, exposure: 1.6, shine: 0.8, cabin: [0.09, 0.1, 0.12] };

const CLEAR = { tint: [1, 1, 1], near: 1, far: 1 };
const tint = new THREE.Color();

let clock = FAIR.noon;
/** What time it is, in every place to drive: a key of TIMES. */
export function setTime(id) {
  clock = FAIR[id];
  if (!clock.night) {
    shared.sunWay.value.copy(clock.way).normalize();
    shared.sunTint.value.set(clock.glare);
    shared.cloudTint.value.set(clock.clouds);
  }
  shared.low.value = clock.low ? 1 : 0;
  setNight(clock.night);
}
/** Dark enough for others to have their lights on: at night, and with the sun low. */
export const isDim = () => clock.night || clock.low;
/** The light inside the student's car, into a color. cloud: 0..1. */
export function cabinLight(color, cloud = 0) {
  const [fair, foul] = [clock.cabin, (clock.night ? DARK_STORM : STORM).cabin];
  return color.setRGB(...fair.map((v, i) => v + (foul[i] - v) * cloud));
}

const NOISE = `
  float hash(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
  float noise(vec2 p) {
    vec2 i = floor(p), f = fract(p);
    f = f * f * (3.0 - 2.0 * f);
    return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y);
  }
  float layers(vec2 p) {
    float sum = 0.0, share = 0.5;
    for (int i = 0; i < 6; i++) { sum += noise(p) * share; p = mat2(1.6, 1.2, -1.2, 1.6) * p + 7.3; share *= 0.5; }
    return sum;
  }`;

/** All the clouds there are, drawn once: across, the way round; up, the root of the height. Red: cumulus; green: the light on it; blue: the storm; alpha: thin high cloud. */
const BAKE = `
  varying vec2 vUv;
  ${NOISE}
  void main() {
    float up = vUv.y * vUv.y * 90.0; // degrees above the horizon
    float round = vUv.x * 360.0;
    float body = 0.0, light = 0.0;
    // Rows of cumulus, from far and small to near and large, each over the ones behind it
    for (int row = 0; row < 4; row++) {
      float r = float(row);
      float base = row == 0 ? 3.5 : row == 1 ? 8.0 : row == 2 ? 16.0 : 33.0;
      float across = row == 0 ? 12.0 : row == 1 ? 24.0 : row == 2 ? 40.0 : 60.0; // degrees from one to the next: 360 divides by each
      for (int side = -1; side <= 1; side++) {
        float cell = floor(round / across) + float(side);
        float id = mod(cell, 360.0 / across) + r * 57.0;
        if (hash(vec2(id, 3.7)) < 0.32) continue;
        vec2 size = across * vec2(0.3 + 0.3 * hash(vec2(id, 9.1)), 0.13 + 0.12 * hash(vec2(id, 5.3)));
        vec2 at = vec2(round - (cell + 0.5 + 0.5 * (hash(vec2(id, 1.9)) - 0.5)) * across, up - base - across * 0.12 * hash(vec2(id, 7.7)));
        vec2 d = at / size;
        if (d.y < 0.0) d.y *= 3.4; // flat underneath
        vec2 q = at / across * 7.0 + id * 3.1;
        float puff = layers(q);
        float thick = 1.0 - length(d) + (puff - 0.5) * 1.7;
        float mine = smoothstep(0.02, 0.34, thick);
        float shade = clamp(0.42 + 0.5 * d.y + (layers(q + vec2(0.35, -0.45)) - puff) * -2.2 - 0.1 * thick, 0.0, 1.0);
        light = mix(light, shade, mine);
        body = max(body, mine);
      }
    }
    float a = radians(round), e = radians(up);
    vec2 plane = vec2(cos(a), sin(a)) * cos(e) / (sin(e) + 0.16); // a flat ceiling
    float roll = layers(plane * 0.9 + 1.4 * vec2(layers(plane * 0.7 + 3.0), layers(plane * 0.7 + 9.0)));
    float storm = smoothstep(0.22, 0.78, roll);
    float thin = smoothstep(0.52, 0.85, layers(plane * vec2(0.5, 2.1) + 20.0)) * 0.55;
    gl_FragColor = vec4(body, light, storm, thin);
  }`;

const DOME = [`
  varying vec3 vWay;
  varying float vRound;
  void main() {
    vWay = position;
    vRound = uv.x;
    gl_Position = (projectionMatrix * vec4(mat3(viewMatrix) * position, 1.0)).xyww; // behind everything, wherever the camera is
  }`, `
  uniform sampler2D cloudMap;
  uniform vec3 haze, high, middle, sunWay, sunTint, cloudTint, below;
  uniform float storm, dark, ground, flash, low, town;
  varying vec3 vWay;
  varying float vRound;
  void main() {
    vec3 way = normalize(vWay);
    float up = max(way.y, 0.0);
    vec4 cloud = texture2D(cloudMap, vec2(vRound, sqrt(asin(min(up, 1.0)) / 1.5708)));
    float sun = max(dot(way, sunWay), 0.0);
    vec3 fair = mix(haze, middle, smoothstep(0.0, 0.26, up));
    fair = mix(fair, high, smoothstep(0.12, 0.85, up));
    float day = 1.0 - dark;
    fair = mix(fair, vec3(0.95, 0.95, 0.93) * cloudTint, cloud.a * smoothstep(0.1, 0.4, up) * day);
    fair += sunTint * day * (0.28 * pow(sun, 6.0) + 0.5 * pow(sun, 90.0) + 14.0 * smoothstep(0.9994, 0.9998, sun) * (1.0 - ground));
    if (low > 0.0) { // a low sun sets the haze on fire below it, and the far side a little too
      float toward = 0.5 + 0.5 * dot(normalize(way.xz + 1e-5), normalize(sunWay.xz));
      fair += sunTint * (exp(-up * 7.0) * (0.07 + 0.3 * toward * toward * toward));
    }
    vec3 cumulus = mix(vec3(0.42, 0.48, 0.57), vec3(1.12, 1.08, 1.02), cloud.g) * cloudTint + 0.2 * sunTint * pow(sun, 8.0);
    cumulus = mix(haze, cumulus, smoothstep(0.02, 0.24, up)); // far ones stand in the haze
    fair = mix(fair, cumulus, cloud.r * smoothstep(0.015, 0.06, up) * day);
    vec3 heavy = mix(vec3(0.045, 0.056, 0.068), vec3(0.3, 0.33, 0.35), cloud.b) * (1.0 - 0.955 * dark);
    heavy += flash * (0.25 + 0.75 * cloud.b) * vec3(0.55, 0.6, 0.72); // lightning, behind the clouds
    heavy = mix(haze, heavy, smoothstep(0.0, 0.2, up));
    vec3 color = mix(fair, heavy, storm);
    if (ground > 0.0) { // what stands round a car: pale pavement, then grass, and a dark line of trees against the sky
      const float crowns = 0.055; // level: uneven ones show as spikes in the lacquer of a car
      vec3 low = mix(below * 1.1, below * vec3(2.3, 2.0, 2.6), smoothstep(-0.12, -0.4, way.y));
      color = mix(color, mix(below * vec3(0.4, 0.45, 0.4), low, smoothstep(0.0, -0.05, way.y)) * (1.0 - 0.6 * storm), 1.0 - smoothstep(crowns - 0.035, crowns + 0.035, way.y));
      if (dark > 0.0) { // lit windows and lamps: a few far ones in the country, walls of them in town
        vec2 at = vec2(vRound * 140.0, way.y * mix(26.0, 13.0, town));
        float on = step(mix(0.955, 0.6, town), fract(sin(dot(floor(at), vec2(12.9898, 78.233))) * 43758.5453));
        vec2 pane = smoothstep(0.0, 0.25, fract(at)) * smoothstep(1.0, 0.75, fract(at));
        color += vec3(1.0, 0.72, 0.4) * on * pane.x * pane.y * smoothstep(0.0, 0.02, way.y) * (1.0 - smoothstep(mix(0.05, 0.3, town), mix(0.09, 0.55, town), way.y)) * mix(0.7, 1.1, town);
      }
    }
    gl_FragColor = vec4(color, 1.0);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }`];

sunlight.sunWay.value.copy(FAIR.noon.way).normalize();
/** What all the domes share; the renderer fills in the clouds. */
const shared = { cloudMap: { value: null }, low: { value: 0 }, sunWay: sunlight.sunWay, sunTint: sunlight.sunTint, cloudTint: { value: new THREE.Color(TIMES.noon.clouds) }, below: { value: new THREE.Color('#4d5340') } };
const domeShape = () => new THREE.SphereGeometry(1, 64, 32);
const domeMaterial = (uniforms) => new THREE.ShaderMaterial({ uniforms, vertexShader: DOME[0], fragmentShader: DOME[1], side: THREE.DoubleSide, depthWrite: false, fog: false });

let renderer = null;
const reflections = {}; // by the time of day, and 'storm': what shows in shiny things

/** Give it the renderer once, before the first frame. Without one (in the tests) there is no sky to see. */
export function setUpSky(webgl) {
  renderer = webgl;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  drawClouds();
  // A phone may throw away what was drawn while another app was in front.
  renderer.domElement.addEventListener('webglcontextrestored', () => {
    for (const key of Object.keys(reflections)) delete reflections[key];
    drawClouds();
  });
}

function drawClouds() {
  const target = new THREE.WebGLRenderTarget(2048, 1024, { depthBuffer: false, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter, wrapS: THREE.RepeatWrapping });
  const material = new THREE.ShaderMaterial({ vertexShader: 'varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }', fragmentShader: BAKE, depthTest: false, blending: THREE.NoBlending });
  const plate = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), material);
  plate.frustumCulled = false;
  const scene = new THREE.Scene();
  scene.add(plate);
  renderer.setRenderTarget(target);
  renderer.render(scene, new THREE.Camera());
  renderer.setRenderTarget(null);
  plate.geometry.dispose();
  material.dispose();
  shared.cloudMap.value?.dispose();
  shared.cloudMap.value = target.texture;
}

const STORM_BRIGHT = 0.24; // about how much light its picture gives, as in TIMES, so that one can stand in for the other halfway

/** The picture of the sky for shiny things: at this time of day, or 'storm'. town: among lit buildings, at night. */
function reflection(key, town = false) {
  const name = town ? `${key} town` : key;
  if (reflections[name]) return reflections[name];
  const { night: dark, blues: [high, middle], fog } = clock;
  const scene = new THREE.Scene();
  const value = (v) => ({ value: v });
  const dome = new THREE.Mesh(domeShape(), domeMaterial({
    ...shared, haze: value(key === 'storm' ? STORM.fog : fog), high: value(new THREE.Color(high)), middle: value(new THREE.Color(middle)),
    storm: value(key === 'storm' ? 1 : 0), dark: value(dark ? 1 : 0), ground: value(1), town: value(town ? 1 : 0), flash: value(0), below: value(new THREE.Color(dark ? '#06080b' : '#4d5340')),
  }));
  dome.frustumCulled = false;
  scene.add(dome);
  const maker = new THREE.PMREMGenerator(renderer);
  reflections[name] = maker.fromScene(scene).texture;
  maker.dispose();
  dome.geometry.dispose();
  dome.material.dispose();
  return reflections[name];
}

/** Draw what the coming drive will need, so that no storm has to wait for it. */
export function readySky() {
  if (!renderer) return;
  for (const key of clock.night ? [clock.id] : [clock.id, 'storm']) reflection(key);
}

/** Sky, haze, clouds, and the sun or the moon. lit: streetlights brighten the night. air(position): how the haze differs there, see airAt() in biomes.js. Returns update(position, { cloud, wet, flash }). */
export function buildSky(scene, { lit = false, air = null } = {}) {
  const uniforms = {
    ...shared, haze: { value: FAIR.noon.fog.clone() }, high: { value: new THREE.Color() }, middle: { value: new THREE.Color() },
    storm: { value: 0 }, dark: { value: 0 }, ground: { value: 0 }, town: { value: 0 }, flash: { value: 0 },
  };
  const dome = new THREE.Mesh(domeShape(), domeMaterial(uniforms));
  dome.frustumCulled = false;
  dome.renderOrder = 90; // after all that is solid, so that only the open sky is drawn
  scene.add(dome);
  const stars = buildStars(scene);
  scene.fog = new THREE.Fog(FAIR.noon.fog, FAIR.noon.near, FAIR.noon.far);
  uniforms.haze.value = scene.fog.color;
  const skylight = new THREE.HemisphereLight('#d8ecff', '#7d8a55', FAIR.noon.sky);
  scene.add(skylight);
  const sun = new THREE.DirectionalLight('#fff1d6', FAIR.noon.sun);
  const shine = castShadows(sun);
  scene.add(sun, sun.target);
  const moonlit = lit ? ['#d9cfc4', '#6f6a66', '#a9bfff'] : ['#8fa9e0', '#39456a', '#a9bfff'];
  const moonWay = MOON.clone().multiplyScalar(110);
  let shown = null;
  const follow = () => { // another time of day
    shown = clock;
    const { night: on, hues = moonlit, blues: [high, middle] } = clock;
    const [above, below, disc] = hues;
    skylight.color.set(above);
    skylight.groundColor.set(below);
    sun.color.set(disc);
    sun.shadow.intensity = on ? 0 : 1; // the moon's would not be worth their price
    uniforms.high.value.set(high);
    uniforms.middle.value.set(middle);
    uniforms.dark.value = on ? 1 : 0;
  };

  const update = (position, { cloud, wet: soaked, flash = 0 }) => {
    if (shown !== clock) follow();
    const dark = clock.night;
    const [fair, foul] = [clock, dark ? DARK_STORM : STORM];
    const mix = (key) => fair[key] + (foul[key] - fair[key]) * cloud;
    const here = air?.(position) ?? CLEAR;
    scene.fog.color.copy(fair.fog).multiply(tint.setRGB(...here.tint)).lerp(foul.fog, cloud);
    scene.fog.near = mix('near') * here.near;
    scene.fog.far = Math.min(VIEW_DISTANCE, mix('far') * here.far);
    sun.intensity = mix('sun');
    skylight.intensity = mix('sky') * (lit && dark ? 1.7 : 1) + flash * (dark ? 0.9 : 1.5);
    uniforms.flash.value = flash;
    uniforms.storm.value = cloud;
    wet.value = soaked;
    sunlight.through.value = dark ? 0 : (clock.low ? 1 : 0.35) * (1 - cloud);
    sunlight.sheen.value = dark ? 0 : 1 - cloud;
    shine(dark ? moonWay : clock.way, position);
    stars.update(position, cloud);
    if (!renderer) return;
    renderer.toneMappingExposure = mix('exposure');
    const key = dark || cloud < 0.5 ? clock.id : 'storm';
    scene.environment = reflection(key, lit && dark);
    // The two pictures change places halfway, when both are made as bright as each other.
    scene.environmentIntensity = mix('shine') * (dark ? 1 : (clock.bright + (STORM_BRIGHT - clock.bright) * cloud) / (key === 'storm' ? STORM_BRIGHT : clock.bright));
  };
  return { update, stars };
}
