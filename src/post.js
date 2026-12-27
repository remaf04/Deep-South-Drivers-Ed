// Two looks that a player can switch on in Settings: motion blur towards the edges of the picture, and light that blooms.
// Both start from a copy of the finished frame, so that without them nothing changes and nothing is spent, and what they
// leave alone stays exactly as it was drawn.
import * as THREE from 'three';
import { FullScreenQuad } from 'three/examples/jsm/postprocessing/Pass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { markLamps } from './nightview.js';

const [FROM, FULL] = [30, 70]; // mph
export const SHARP = 0.6; // of the way from the middle of the picture to its edge: nothing nearer is ever blurred
const REACH = 0.075; // of the way to the vanishing point that the outermost pixels are smeared over at full speed
const INSIDE = 1; // in the stencil: the inside of the car

/** How much blur there is at a speed: none up to 30 mph, then gently more up to 70. */
export function blurAt(mph) {
  const t = Math.min(1, Math.max(0, (Math.abs(mph) - FROM) / (FULL - FROM)));
  return t * t * (3 - 2 * t);
}

const vertexShader = 'varying vec2 at;\nvoid main() { at = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }';
const over = { depthTest: false, depthWrite: false, toneMapped: false };
const BLOOM = { strength: 0.4, radius: 0.35, threshold: 0.6 };

export class Post {
  /** phone: bloom is drawn from half as many pixels each way. */
  constructor(renderer, phone) {
    Object.assign(this, { renderer, phone, size: new THREE.Vector2(), frame: null, bloom: null, quad: new FullScreenQuad() });
    const frame = { value: null };
    this.blur = new THREE.ShaderMaterial({
      uniforms: { frame, amount: { value: 0 }, middle: { value: new THREE.Vector2(0.5, 0.5) } }, transparent: true, ...over, vertexShader,
      fragmentShader: `
        uniform sampler2D frame;
        uniform float amount;
        uniform vec2 middle;
        varying vec2 at;
        void main() {
          float out_ = length((at - 0.5) * 2.0);
          float share = smoothstep(${SHARP.toFixed(2)}, 1.25, out_);
          if (share <= 0.0) discard;
          vec2 way = (middle - at) * ${REACH.toFixed(3)} * amount * share;
          float grain = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715)))); // hides the steps
          vec3 sum = vec3(0.0);
          for (int i = 0; i < 8; i++) sum += texture2D(frame, at + way * (float(i) + grain) / 8.0).rgb;
          gl_FragColor = vec4(sum / 8.0, min(1.0, share * 6.0) * min(1.0, amount * 8.0));
        }`,
    });
    Object.assign(this.blur, { stencilRef: INSIDE, stencilFunc: THREE.NotEqualStencilFunc });
    // The lamps alone: they are the pixels whose alpha the frame was left with below 1, see lampMark
    this.pick = new THREE.ShaderMaterial({
      uniforms: { frame }, ...over, vertexShader,
      fragmentShader: `
        uniform sampler2D frame;
        varying vec2 at;
        void main() {
          vec4 seen = texture2D(frame, at);
          gl_FragColor = vec4(pow(seen.rgb, vec3(2.2)) * 3.5 * clamp(1.0 - seen.a, 0.0, 1.0), 1.0);
        }`,
    });
    this.shine = new THREE.ShaderMaterial({
      uniforms: { light: { value: null } }, transparent: true, ...over, vertexShader,
      blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor, blendSrcAlpha: THREE.OneFactor, blendDstAlpha: THREE.ZeroFactor, // and the frame is opaque again
      fragmentShader: `
        uniform sampler2D light;
        varying vec2 at;
        void main() { gl_FragColor = vec4(pow(min(texture2D(light, at).rgb, vec3(1.0)), vec3(1.0 / 1.5)) * 0.75, 1.0); }`,
    });
  }

  /** Just before the frame is drawn. blur: 0..1; bloom: is it on? inside: the car round the driver's eyes, or null. */
  before({ blur, bloom, inside }) {
    this.now = { blur, bloom };
    markLamps(bloom);
    if (blur <= 0) return;
    this.blur.stencilWrite = !!inside;
    for (const root of inside ?? []) root.traverse(({ material }) => { if (material && !material.stencilWrite) mark(material); });
  }

  /** Just after. */
  after() {
    markLamps(false);
    const { renderer, size, quad, now: { blur, bloom } } = this;
    if (blur <= 0 && !bloom) return;
    renderer.getDrawingBufferSize(size);
    if (this.frame?.image.width !== size.x || this.frame.image.height !== size.y) {
      this.frame?.dispose();
      this.frame = new THREE.FramebufferTexture(size.x, size.y);
      this.frame.minFilter = this.frame.magFilter = THREE.LinearFilter;
      this.blur.uniforms.frame.value = this.frame;
      this.bloom?.sizeTo(size);
    }
    renderer.copyFramebufferToTexture(this.frame);
    const { autoClear } = renderer;
    renderer.autoClear = false;
    const draw = (material) => { quad.material = material; quad.render(renderer); };
    if (blur > 0) {
      this.blur.uniforms.amount.value = blur;
      draw(this.blur);
    }
    if (bloom) {
      const { lamps, pass } = this.bloom ??= this.build(size);
      renderer.setRenderTarget(lamps);
      draw(this.pick);
      pass.render(renderer, null, lamps, 0, false);
      renderer.setRenderTarget(null);
      this.shine.uniforms.light.value = pass.renderTargetsHorizontal[0].texture;
      draw(this.shine);
    }
    renderer.autoClear = autoClear;
  }

  build(size) {
    const lamps = new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType, depthBuffer: false });
    const pass = new UnrealBloomPass(size.clone(), BLOOM.strength, BLOOM.radius, BLOOM.threshold);
    const sizeTo = ({ x, y }) => {
      const share = this.phone ? 0.5 : 1;
      lamps.setSize(Math.max(1, Math.round((x * share) / 2)), Math.max(1, Math.round((y * share) / 2)));
      pass.setSize(Math.round(x * share), Math.round(y * share)); // it halves that itself
    };
    sizeTo(size);
    return { lamps, pass, sizeTo };
  }
}

/** Everything solid leaves its mark where the blur is to keep out; through the glass the road shows. */
function mark(material) {
  for (const m of [material].flat()) {
    if (m.stencilWrite || (m.transparent && m.depthTest) || m.colorWrite === false) continue;
    Object.assign(m, { stencilWrite: true, stencilRef: INSIDE, stencilFunc: THREE.AlwaysStencilFunc, stencilZPass: THREE.ReplaceStencilOp });
  }
}
